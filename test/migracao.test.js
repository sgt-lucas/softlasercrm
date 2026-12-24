// Testes da migração do sistema antigo, com planilhas inventadas (nenhum dado real).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import zlib from 'node:zlib';
import { lerConfig } from '../server/config.js';
import { criarApp } from '../server/app.js';
import { corrigirAplicadoras } from '../server/nomesAntigos.js';
import { dinheiro, dataISO, telChave, cpfValido, cpfLimpo, lerArquivo } from '../server/migracao.js';

let app, admin;
const H = { 'x-sl': '1' };
const req = (method, url, payload) => app.inject({ method, url, payload, headers: { ...H, cookie: admin } });

function xlsx(linhas, comDatas = []) {
  const ws = XLSX.utils.aoa_to_sheet(linhas, { cellDates: false });
  // Coloca datas de verdade (número com formato de data), como o Excel do sistema antigo faria.
  for (const ref of comDatas) { const c = ws[ref]; c.t = 'n'; c.z = 'dd/mm/yyyy'; }
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Relatório');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }).toString('base64');
}
const csv = (txt, enc = 'utf8') => Buffer.from(txt, enc).toString('base64');
const todos = async (col) => {
  return (await req('GET', '/api/dados')).json().colecoes[col] || [];
};

before(async () => {
  app = await criarApp(lerConfig({ databaseUrl: '', dataDir: 'memory://', logger: false }));
  const r = await app.inject({ method: 'POST', url: '/api/configurar', headers: H, payload: { nome: 'Admin', login: 'admin', senha: 'umaSenhaBoa1' } });
  admin = [].concat(r.headers['set-cookie']).find((c) => c.startsWith('sl_sessao=')).split(';')[0];
  await req('PUT', '/api/dados/config/clinica', {
    nome: 'Clínica Teste',
    areas: [{ id: 'a1', nome: 'Axila' }, { id: 'a2', nome: 'Buço' }, { id: 'a3', nome: 'Meia perna' }, { id: 'a4', nome: 'Perna' }],
    profissionais: [{ id: 'm1', nome: 'Vera Vendas', funcao: 'vendas', ativo: true }],
  });
  // Uma cliente já cadastrada no sistema novo, para testar a junção.
  await req('PUT', '/api/dados/clientes/c-existente', { nome: 'Maria Já Existe', tel: '(11) 98888-7777', criadoEm: '2026-11-01' });
});
after(async () => { await app.close(); });

test('conversões: dinheiro, datas, telefone e CPF', () => {
  assert.equal(dinheiro('R$ 1.234,56'), 1234.56);
  assert.equal(dinheiro('1.500'), 1500);
  assert.equal(dinheiro('99,9'), 99.9);
  assert.equal(dinheiro(250), 250);
  assert.equal(dinheiro('abc'), null);
  assert.equal(dataISO('05/03/1990'), '1990-03-05');
  assert.equal(dataISO('5/3/90'), '1990-03-05');
  assert.equal(dataISO(32937), '1990-03-05');
  assert.equal(dataISO('31/13/2020'), '');
  assert.equal(telChave('+55 (11) 98888-7777'), telChave('11 8888-7777'));
  assert.equal(cpfLimpo(1234567890), '01234567890');
  assert.ok(cpfValido('529.982.247-25'));
  assert.ok(!cpfValido('111.111.111-11'));
});

test('lê CSV em Latin-1 com ponto e vírgula', () => {
  const { linhas } = lerArquivo(Buffer.from('Nome;Cidade\nJoão;São Paulo\n', 'latin1'), 'x.csv');
  assert.deepEqual(linhas[1], ['João', 'São Paulo']);
});

const PLANILHA_CLIENTES = () => xlsx([
  ['Relatório de clientes'],
  ['Gerado em 29/11/2026'],
  [],
  ['Código', 'Nome', 'CPF', 'Data de nascimento', 'Celular', 'E-mail', 'Mídia', 'Cidade'],
  ['101', 'Ana Teste', '529.982.247-25', 32937, '(11) 97777-6666', 'ana@exemplo.com', 'Instagram', 'Campinas'],
  ['102', 'Maria Já Existe', '', '', '11988887777', '', 'Google', 'Santos'],
  ['103', 'Bia Sem Contato', '123.456.789-00', '', '', 'email-ruim', '', ''],
  ['104', '', '', '', '11911112222', '', '', ''],
  ['101', 'Ana Teste Repetida', '52998224725', '', '', '', '', ''],
  ['Total: 5'],
], ['D5']);

test('clientes: simulação não grava e acha cabeçalho, duplicadas e erros', async () => {
  const r = await req('POST', '/api/admin/migracao', { arquivo: PLANILHA_CLIENTES(), nome: 'clientes.xlsx', tipo: 'clientes' });
  assert.equal(r.statusCode, 200, r.body);
  const j = r.json();
  assert.equal(j.linhaCabecalho, 3);
  assert.equal(j.mapa.nome, 1);
  assert.equal(j.mapa.codigo, 0);
  assert.equal(j.mapa.nasc, 3);
  const rel = j.relatorio;
  assert.equal(rel.total, 5);
  assert.equal(rel.novos, 2, JSON.stringify(rel));
  assert.equal(rel.juntados, 1);
  assert.equal(rel.erros.length, 1);
  assert.equal(rel.erros[0].linha, 8);
  assert.ok(rel.avisos.some((a) => /CPF inválido/.test(a.motivo)));
  assert.ok(rel.avisos.some((a) => /Repetida/.test(a.motivo)));
  assert.equal((await todos('clientes')).length, 1, 'simulação não grava');
});

let loteClientes;
test('clientes: importa, junta sem apagar dados e é idempotente', async () => {
  const r = await req('POST', '/api/admin/migracao', { arquivo: PLANILHA_CLIENTES(), nome: 'clientes.xlsx', tipo: 'clientes', aplicar: true });
  assert.equal(r.statusCode, 200, r.body);
  loteClientes = r.json().lote;
  assert.ok(loteClientes);
  const cs = await todos('clientes');
  assert.equal(cs.length, 3);
  const ana = cs.find((c) => c.nome === 'Ana Teste');
  assert.equal(ana.nasc, '1990-03-05');
  assert.equal(ana.cpf, '529.982.247-25');
  assert.equal(ana.tel, '(11) 97777-6666');
  assert.equal(ana.codigoAntigo, '101');
  const maria = cs.find((c) => c.id === 'c-existente');
  assert.equal(maria.tel, '(11) 98888-7777');
  assert.equal(maria.origem, 'Google');
  assert.equal(maria.codigoAntigo, '102');
  assert.equal(maria.criadoEm, '2026-11-01');
  // Rodar de novo não duplica.
  const r2 = await req('POST', '/api/admin/migracao', { arquivo: PLANILHA_CLIENTES(), nome: 'clientes.xlsx', tipo: 'clientes' });
  assert.equal(r2.json().relatorio.novos, 0);
});

test('vendas: agrupa itens, liga à cliente, reconhece áreas e sessões feitas', async () => {
  const arq = csv([
    'Código Venda;Data;Cliente;CPF;Pacote;Sessões;Realizadas;Valor;Forma de pagamento;Vendedora;Situação',
    'V1;10/01/2026;Ana Teste;529.982.247-25;Axila 10 sessões;10;4;R$ 1.000,00;Cartão de crédito;Vera;Faturada',
    'V1;10/01/2026;Ana Teste;529.982.247-25;Meia perna;8;9;800,00;Cartão de crédito;Vera;Faturada',
    'V2;15/02/2026;Fulana Nova;;Buço;5;0;300;Pix;Fulano Ninguém;Faturada',
    'V3;20/02/2026;Maria Já Existe;;Pescoço;6;1;500;Pix;;Cancelada',
  ].join('\n'));
  let r = await req('POST', '/api/admin/migracao', { arquivo: arq, nome: 'vendas.csv', tipo: 'vendas' });
  let rel = r.json().relatorio;
  assert.equal(rel.erros.length, 1, JSON.stringify(rel.erros));
  assert.match(rel.erros[0].motivo, /Cliente não encontrada/);
  r = await req('POST', '/api/admin/migracao', { arquivo: arq, nome: 'vendas.csv', tipo: 'vendas', criarClientes: true, aplicar: true });
  rel = r.json().relatorio;
  assert.equal(rel.erros.length, 0);
  assert.equal(rel.novos, 3);
  const vendas = await todos('vendas');
  const v1 = vendas.find((v) => v.codigoAntigo === 'V1');
  assert.equal(v1.itens.length, 2);
  assert.equal(v1.total, 1800);
  assert.equal(v1.forma, 'credito');
  assert.equal(v1.tipoVenda, 'migracao');
  assert.equal(v1.contrato.status, 'assinado');
  const pks = (await todos('pacotes')).filter((p) => p.vendaId === v1.id);
  const axila = pks.find((p) => p.nome.startsWith('Axila'));
  assert.deepEqual(axila.areas, ['a1']);
  assert.equal(axila.jaRealizadas, 4);
  assert.equal(axila.vendedorId, 'm1');
  const meia = pks.find((p) => p.nome === 'Meia perna');
  assert.deepEqual(meia.areas, ['a3'], 'Meia perna não pode virar Perna');
  assert.equal(meia.jaRealizadas, 8);
  const v3 = vendas.find((v) => v.codigoAntigo === 'V3');
  assert.equal(v3.status, 'cancelada');
  assert.equal(v3.clienteId, 'c-existente');
  assert.ok(rel.avisos.some((a) => /Pescoço/.test(a.motivo)));
  assert.ok((await todos('clientes')).some((c) => c.nome === 'Fulana Nova'));
});

test('contas a receber: liga à venda e entende pago e em aberto', async () => {
  const arq = xlsx([
    ['Venda', 'Cliente', 'Parcela', 'Valor', 'Vencimento', 'Data pagamento', 'Situação', 'Forma'],
    ['V1', 'Ana Teste', '1/2', 900, 46032, 46032, 'Pago', 'Crédito'],
    ['V1', 'Ana Teste', '2/2', 900, 46063, '', 'Em aberto', 'Crédito'],
    ['', 'Ninguém Cadastrada', '1/1', 50, 46063, '', 'Em aberto', 'Pix'],
    ['V2', 'Fulana Nova', '1/1', 'trezentos', 46063, '', '', 'Pix'],
  ], ['E2', 'F2', 'E3', 'E4', 'E5']);
  const r = await req('POST', '/api/admin/migracao', { arquivo: arq, nome: 'receber.xlsx', tipo: 'receber', aplicar: true });
  assert.equal(r.statusCode, 200, r.body);
  const rel = r.json().relatorio;
  assert.equal(rel.novos, 2);
  assert.equal(rel.erros.length, 2);
  const pags = await todos('pagamentos');
  const p1 = pags.find((p) => p.parcela === '1/2');
  const v1 = (await todos('vendas')).find((v) => v.codigoAntigo === 'V1');
  assert.equal(p1.vendaId, v1.id);
  assert.equal(p1.status, 'validado');
  assert.equal(p1.pagoEm, '2026-01-10');
  assert.equal(p1.validadoEm, '2026-01-10');
  assert.equal(p1.forma, 'credito');
  assert.equal(pags.find((p) => p.parcela === '2/2').status, 'pendente');
});

test('desfazer: clientes pede para desfazer vendas antes; depois devolve o estado anterior', async () => {
  let r = await req('POST', `/api/admin/migracao/lotes/${loteClientes}/desfazer`, {});
  assert.equal(r.statusCode, 409);
  const lotes = (await req('GET', '/api/admin/migracao/lotes')).json();
  assert.equal(lotes.length, 3);
  for (const l of lotes.filter((x) => x.tipo !== 'clientes')) assert.equal((await req('POST', `/api/admin/migracao/lotes/${l.id}/desfazer`, {})).statusCode, 200);
  r = await req('POST', `/api/admin/migracao/lotes/${loteClientes}/desfazer`, {});
  assert.equal(r.statusCode, 200, r.body);
  const cs = await todos('clientes');
  assert.equal(cs.length, 1);
  assert.equal(cs[0].id, 'c-existente');
  assert.equal(cs[0].origem, undefined, 'campo preenchido pela importação some ao desfazer');
  assert.equal((await todos('vendas')).length, 0);
  assert.equal((await todos('pagamentos')).length, 0);
});

test('só a administração usa a migração', async () => {
  const r = await app.inject({ method: 'POST', url: '/api/admin/migracao', headers: H, payload: {} });
  assert.equal(r.statusCode, 401);
});

test('leads: importa e marca como convertido quem já é cliente', async () => {
  await req('POST', '/api/admin/migracao', { arquivo: PLANILHA_CLIENTES(), nome: 'clientes.xlsx', tipo: 'clientes', aplicar: true });
  const arq = csv('Nome,Telefone,Origem,Status,Responsável,Data\nLeila Lead,11 95555-4444,Instagram,Em negociação,Vera,03/11/2026\nAna Teste,(11) 97777-6666,Google,Novo,,01/10/2026\n');
  const r = await req('POST', '/api/admin/migracao', { arquivo: arq, nome: 'leads.csv', tipo: 'leads', aplicar: true });
  assert.equal(r.statusCode, 200, r.body);
  const ls = await todos('leads');
  assert.equal(ls.length, 2);
  const leila = ls.find((l) => l.nome === 'Leila Lead');
  assert.equal(leila.etapa, 'andamento');
  assert.equal(leila.responsavelId, 'm1');
  assert.equal(leila.criadoEm, '2026-11-03');
  assert.equal(ls.find((l) => l.nome === 'Ana Teste').etapa, 'convertido');
});

test('vários arquivos da mesma lista são juntados, mesmo com colunas em outra ordem', async () => {
  const p1 = xlsx([['Relatório'], ['Nome', 'Celular', 'CPF'], ['Parte Um', '11 93333-1111', '']]);
  const p2 = csv('Celular;Nome\n11 93333-2222;Parte Dois\n11 93333-1111;Parte Um Repetida\n');
  const r = await req('POST', '/api/admin/migracao', { arquivos: [{ arquivo: p1, nome: 'pag1.xlsx' }, { arquivo: p2, nome: 'pag2.csv' }], tipo: 'clientes' });
  assert.equal(r.statusCode, 200, r.body);
  const rel = r.json().relatorio;
  assert.equal(rel.total, 3);
  assert.equal(rel.novos, 2);
  assert.ok(rel.avisos.some((a) => a.linha === 'pag2.csv, linha 3' && /Repetida/.test(a.motivo)));
  const ruim = await req('POST', '/api/admin/migracao', { arquivos: [{ arquivo: p1, nome: 'a.xlsx' }, { arquivo: csv('X;Y\n1;2\n'), nome: 'b.csv' }], tipo: 'clientes' });
  assert.equal(ruim.statusCode, 400);
});

test('agenda: junta áreas do mesmo horário, liga só os futuros ao pacote e não conta sessão feita duas vezes', async () => {
  await req('POST', '/api/admin/migracao', { arquivo: csv('Código Venda;Data;Cliente;Celular;Pacote;Sessões;Realizadas;Valor\nV9;10/01/2026;Ana Teste;(11) 97777-6666;Axila;10;3;500\n'), nome: 'v.csv', tipo: 'vendas', aplicar: true });
  const arq = csv([
    'Data Hora Inicio;Data Hora Fim;Cliente;Telefone;Servico;Status;Agenda;Codigo Venda',
    '2026-03-01T09:00:00;2026-03-01T09:20:00;Ana Teste;(11) 97777-6666;Axilas;Realizado;Vera Vendas;V9',
    '2026-03-01T09:00:00;2026-03-01T09:20:00;Ana Teste;(11) 97777-6666;Buço;Realizado;Vera Vendas;V9',
    '2099-05-02T14:00:00;2099-05-02T14:30:00;Ana Teste;(11) 97777-6666;Axilas;Agendado;Vera Vendas;V9',
    '2026-04-01T10:00:00;;Ana Teste;(11) 97777-6666;Axilas;Faltou;Outra Pessoa;V9',
  ].join('\n'));
  const r = await req('POST', '/api/admin/migracao', { arquivo: arq, nome: 'agenda.csv', tipo: 'agenda', aplicar: true });
  assert.equal(r.statusCode, 200, r.body);
  assert.equal(r.json().relatorio.novos, 3);
  const ags = await todos('agendamentos');
  const feito = ags.find((a) => a.data === '2026-03-01');
  assert.equal(feito.hora, '09:00');
  assert.equal(feito.duracao, 20);
  assert.deepEqual(feito.areas.sort(), ['a1', 'a2']);
  assert.equal(feito.status, 'realizado');
  assert.equal(feito.pacoteId, '', 'sessão feita não se liga ao pacote (já está em jaRealizadas)');
  assert.equal(feito.profissionalId, 'm1');
  const futuro = ags.find((a) => a.data === '2099-05-02');
  assert.ok(futuro.pacoteId.startsWith('mig-p-'));
  assert.equal(futuro.status, 'agendado');
  assert.equal(ags.find((a) => a.data === '2026-04-01').status, 'faltou');
});

test('agenda: sessão feita fica com quem realizou, e não com o nome da agenda nem com o primeiro nome igual', async () => {
  const cfg = (await req('GET', '/api/dados')).json().config;
  await req('PUT', '/api/dados/config/clinica', { ...cfg, profissionais: [...cfg.profissionais, { id: 'nova', nome: 'Ana Lima', funcao: 'aplicadora', ativo: true }, { id: 'antiga', nome: 'Bruna Alves', funcao: 'aplicadora', ativo: false }] });
  const linhas = (extra = []) => csv(['Data Hora Inicio;Cliente;Telefone;Servico;Status;Agenda;Realizado por',
    '2024-02-01T09:00:00;Ana Teste;(11) 97777-6666;Axilas;Realizado;Ana Lima;BRUNA ALVES',
    '2024-02-02T09:00:00;Ana Teste;(11) 97777-6666;Axilas;Realizado;Agenda 1;Ana Souza',
    '2099-02-03T09:00:00;Ana Teste;(11) 97777-6666;Axilas;Agendado;Ana Lima;', ...extra].join('\n'));
  const importar = async (arquivo) => { const r = await req('POST', '/api/admin/migracao', { arquivo, nome: 'agenda2.csv', tipo: 'agenda', aplicar: true }); assert.equal(r.statusCode, 200, r.body); };
  await importar(linhas());
  const achar = async (data) => (await todos('agendamentos')).find((a) => a.data === data);
  assert.equal((await achar('2024-02-01')).profissionalId, 'antiga');
  assert.equal((await achar('2024-02-02')).profissionalId, '', 'Ana Souza não é a Ana Lima');
  assert.equal((await achar('2099-02-03')).profissionalId, 'nova', 'horário marcado continua com a dona da agenda');

  // O nome que não bate aparece para a administração, com quem é a candidata.
  const r = (await req('GET', '/api/admin/migracao/nomes')).json();
  const p = r.pendentes.find((x) => x.nome === 'Ana Souza');
  assert.equal(p.sessoes, 1);
  assert.equal(p.sugestao, 'nova');

  // O pacote ligado à mão no sistema novo não se perde quando a agenda é importada de novo.
  const fut = await achar('2099-02-03');
  await req('PATCH', `/api/dados/agendamentos/${fut.id}`, { pacoteId: 'pk-mao', valor: null });
  // Ligar o nome vale para o que já veio e para as próximas importações.
  assert.equal((await req('POST', '/api/admin/migracao/nomes', { nome: 'Ana Souza', pessoa: 'antiga' })).json().alterados, 1);
  assert.equal((await achar('2024-02-02')).profissionalId, 'antiga');
  await importar(linhas(['2024-02-04T09:00:00;Ana Teste;(11) 97777-6666;Axilas;Realizado;Agenda 1;Ana Souza']));
  assert.equal((await achar('2024-02-04')).profissionalId, 'antiga');
  assert.equal((await achar('2099-02-03')).pacoteId, 'pk-mao');
  assert.ok(!(await req('GET', '/api/admin/migracao/nomes')).json().pendentes.some((x) => x.nome === 'Ana Souza'));
});

test('correção das sessões já importadas: troca só o que bate com o nome completo, guarda quem estava e dá para desfazer', async () => {
  const base = { tipo: 'sessao', clienteId: 'c-existente', hora: '09:00', status: 'realizado', areas: ['a1'], pacoteId: '', valor: 0, importado: true, registro: { em: '2023-07-01', obs: 'Sessão do sistema antigo' } };
  const por = (nome) => ({ ...base, data: '2023-07-01', profissionalId: 'nova', obs: `Realizado por: ${nome}\nCliente pediu horário cedo` });
  await req('PUT', '/api/dados/agendamentos/old1', por('Bruna Alves'));
  await req('PUT', '/api/dados/agendamentos/old2', por('Zuleica Ramos'));
  await req('PUT', '/api/dados/agendamentos/old3', { ...por('Bruna Alves'), registro: { em: '2026-12-20', obs: 'registrada aqui' } });
  const n = await corrigirAplicadoras(app.store, app.db, {});
  assert.equal(n, 1);
  const ver = async (id) => (await todos('agendamentos')).find((a) => a.id === id);
  assert.deepEqual([(await ver('old1')).profissionalId, (await ver('old1')).profissionalAntes], ['antiga', 'nova']);
  assert.equal((await ver('old2')).profissionalId, 'nova', 'nome que não bate espera a decisão');
  assert.equal((await ver('old3')).profissionalId, 'nova', 'sessão registrada no sistema novo não muda');
  assert.equal(await corrigirAplicadoras(app.store, app.db, {}), 0, 'roda uma vez só');

  await req('POST', '/api/admin/migracao/nomes', { nome: 'Zuleica Ramos', pessoa: 'fora' });
  assert.equal((await ver('old2')).profissionalId, '');
  assert.ok((await req('GET', '/api/admin/migracao/nomes')).json().corrigidas >= 2);
  await req('POST', '/api/admin/migracao/nomes/desfazer', {});
  assert.equal((await ver('old1')).profissionalId, 'nova');
  assert.equal((await ver('old2')).profissionalId, 'nova');
  assert.equal((await ver('old1')).profissionalAntes, undefined);
  assert.equal((await req('GET', '/api/admin/migracao/nomes')).json().corrigidas, 0);
});

test('vendas: vendedora que não bate com ninguém fica guardada para decidir, sem ir para o primeiro nome igual', async () => {
  const arquivo = csv('Código Venda;Data;Cliente;Celular;Pacote;Sessões;Realizadas;Valor;Vendedor\nV77;10/01/2026;Ana Teste;(11) 97777-6666;Axila;10;3;500;Ana Moura\n');
  await req('POST', '/api/admin/migracao', { arquivo, nome: 'v77.csv', tipo: 'vendas', aplicar: true });
  const pk = async () => (await todos('pacotes')).find((p) => p.vendedorAntigo === 'Ana Moura');
  assert.equal((await pk()).vendedorId, '');
  assert.equal((await req('GET', '/api/admin/migracao/nomes')).json().pendentes.find((x) => x.nome === 'Ana Moura').vendas, 1);
  await req('POST', '/api/admin/migracao/nomes', { nome: 'Ana Moura', pessoa: 'm1' });
  assert.equal((await pk()).vendedorId, 'm1');
});

test('catálogo: cria e atualiza áreas, monta pacotes com várias áreas e as vendas usam o pacote', async () => {
  const arq = csv([
    'Tipo;Código;Nome;Áreas;Sessões;Preço;Preço parcelado;Duração (min);Ativo;Categoria',
    'Área;10;AXILA;;;R$ 90,00;R$ 95,00;10;Sim;Corporal',
    'Área;11;Virilha;;;120;130;15;Sim;Corporal',
    'Área;12;Virilha;;;80;80;15;Não;Corporal',
    'Área;13;AVALIAÇÃO;;;0;0;30;Sim;',
    'Pacote;50;Combo Axila e Virilha 10 sessões;AXILA + Virilha;;1.500,00;1.800,00;;Sim;',
  ].join('\n'));
  const sim = await req('POST', '/api/admin/migracao', { arquivo: arq, nome: 'catalogo.csv', tipo: 'catalogo' });
  assert.equal(sim.statusCode, 200, sim.body);
  let cfg = (await req('GET', '/api/dados')).json().config;
  assert.equal(cfg.areas.find((a) => a.id === 'a1').preco, undefined, 'simulação não grava');
  const r = await req('POST', '/api/admin/migracao', { arquivo: arq, nome: 'catalogo.csv', tipo: 'catalogo', aplicar: true });
  assert.equal(r.statusCode, 200, r.body);
  cfg = (await req('GET', '/api/dados')).json().config;
  assert.equal(cfg.areas.find((a) => a.id === 'a1').preco, 90);
  const vir = cfg.areas.filter((a) => a.nome === 'Virilha');
  assert.equal(vir.length, 1, 'repetida inativa fica de fora');
  assert.equal(vir[0].preco, 120);
  assert.ok(!cfg.areas.some((a) => /avalia/i.test(a.nome)));
  const pm = cfg.pacotesModelo.find((p) => p.nome.startsWith('Combo'));
  assert.deepEqual(pm.areas.sort(), ['a1', vir[0].id].sort());
  assert.equal(pm.sessoes, 10);
  assert.equal(pm.precoVista, 1500);
  assert.equal(pm.precoPrazo, 1800);
  const de2 = await req('POST', '/api/admin/migracao', { arquivo: arq, nome: 'catalogo.csv', tipo: 'catalogo', aplicar: true });
  assert.equal((await req('GET', '/api/dados')).json().config.pacotesModelo.filter((p) => p.nome.startsWith('Combo')).length, 1, 'idempotente');
  assert.equal(de2.statusCode, 200);
  await req('POST', '/api/admin/migracao', { arquivo: csv('Código Venda;Data;Cliente;Celular;Pacote;Sessões;Realizadas;Valor\nV77;10/01/2026;Bia Catálogo;(11) 96666-1234;Combo Axila e Virilha 10 sessões;10;0;1500\n'), nome: 'v.csv', tipo: 'vendas', criarClientes: true, aplicar: true });
  const pk = (await todos('pacotes')).find((p) => p.modeloId === pm.id);
  assert.ok(pk, 'venda ligada ao pacote do catálogo');
  assert.deepEqual(pk.areas.sort(), pm.areas.sort());
});

test('vendas: venda sem pacote (cancelada) entra só como venda, com o valor total, e as parcelas se ligam a ela', async () => {
  const r = await req('POST', '/api/admin/migracao', { arquivo: csv('Código da venda;Data da venda;Cliente;Celular;Pacote;Sessões contratadas;Sessões realizadas;Valor do item;Situação\nV500;05/02/2025;Cida Cancelada;(11) 95555-4321;;;;800;Cancelado\n'), nome: 'v.csv', tipo: 'vendas', criarClientes: true, aplicar: true });
  assert.equal(r.statusCode, 200, r.body);
  const v = (await todos('vendas')).find((x) => x.codigoAntigo === 'V500');
  assert.equal(v.itens.length, 0);
  assert.equal(v.total, 800);
  assert.equal(v.status, 'cancelada');
  assert.ok(!(await todos('pacotes')).some((p) => p.vendaId === v.id));
  const p = await req('POST', '/api/admin/migracao', { arquivo: csv('Código da parcela;Código da venda;Cliente;Celular;Valor;Vencimento;Situação\nP1;V500;Cida Cancelada;(11) 95555-4321;400;05/03/2025;Pago\n'), nome: 'r.csv', tipo: 'receber', aplicar: true });
  assert.equal(p.statusCode, 200, p.body);
  assert.equal((await todos('pagamentos')).find((x) => x.vendaId === v.id)?.valor, 400);
});

test('equipe: cria colaboradoras (inclusive inativas), completa quem já existe e as vendas acham a vendedora', async () => {
  const arq = csv([
    'Código;Nome;Cargo;Realiza serviços;Ativo;Unidade;CPF;Celular;E-mail;Nascimento;Admissão',
    '7;Vera Vendas;Consultor;Não;Sim;Soft;;(11) 94444-0000;;;',
    '8;Walquíria Antiga;Consultor;Não;Não;(não está mais no cadastro);;;;;',
    '9;Gina Aplicadora;Profissional;Sim;Sim;Soft;;;gina@exemplo.com;;01/02/2024',
    ';ENCAIXE;Agenda extra;;Não;;;;;;',
  ].join('\n'));
  const r = await req('POST', '/api/admin/migracao', { arquivo: arq, nome: 'colaboradores.csv', tipo: 'equipe', aplicar: true });
  assert.equal(r.statusCode, 200, r.body);
  const eq = (await req('GET', '/api/dados')).json().config.profissionais;
  assert.equal(eq.filter((p) => p.nome === 'Vera Vendas').length, 1, 'não duplica quem já existe');
  assert.equal(eq.find((p) => p.nome === 'Vera Vendas').dados.tel, '(11) 94444-0000');
  const w = eq.find((p) => p.nome === 'Walquíria Antiga');
  assert.equal(w.ativo, false);
  assert.equal(w.funcao, 'vendas');
  assert.equal(eq.find((p) => p.nome === 'Gina Aplicadora').funcao, 'aplicadora');
  assert.equal(eq.find((p) => p.nome === 'Gina Aplicadora').dados.admissao, '2024-02-01');
  assert.equal(eq.find((p) => p.nome === 'ENCAIXE').funcao, 'agenda');
  const v = await req('POST', '/api/admin/migracao', { arquivo: csv('Código da venda;Data da venda;Cliente;Celular;Pacote;Sessões contratadas;Valor do item;Vendedora;Situação;Contrato assinado?;Termo de ciência assinado?\nV900;01/03/2025;Rita Pendente;(11) 93210-0000;Axila 10 sessões;10;900;WALQUÍRIA ANTIGA;Faturada;Não;Sim\nV901;01/03/2025;Rita Pendente;(11) 93210-0000;Buço;5;300;Vera Vendas;Faturada;Sim;Sim\n'), nome: 'v.csv', tipo: 'vendas', criarClientes: true, aplicar: true });
  assert.equal(v.statusCode, 200, v.body);
  assert.ok(!v.json().relatorio.avisos.some((a) => /não está na equipe/.test(a.motivo)), 'vendedora inativa é achada');
  const vs = await todos('vendas');
  const p = vs.find((x) => x.codigoAntigo === 'V900');
  assert.equal(p.contrato.status, 'pendente');
  assert.match(p.contrato.obs, /contrato/);
  assert.equal(vs.find((x) => x.codigoAntigo === 'V901').contrato.status, 'assinado');
  assert.equal((await todos('pacotes')).find((x) => x.vendaId === p.id).vendedorId, w.id);
});

test('contratos em PDF: liga à venda pelo número no nome do arquivo e só aceita PDF', async () => {
  await req('POST', '/api/admin/migracao', { arquivo: csv('Código da venda;Data da venda;Cliente;Celular;Pacote;Sessões contratadas;Valor do item\n16400;01/03/2025;Paula Pdf;(11) 93111-2222;Axila;10;900\n'), nome: 'v.csv', tipo: 'vendas', criarClientes: true, aplicar: true });
  const pdf = Buffer.from('%PDF-1.4\n% teste inventado\n%%EOF').toString('base64');
  const r = await req('POST', '/api/admin/migracao/contratos', { aplicar: true, arquivos: [
    { nome: 'venda-16400-contrato.pdf', arquivo: pdf },
    { nome: 'venda-16400-termo.pdf', arquivo: pdf },
    { nome: 'venda-99999-contrato.pdf', arquivo: pdf },
    { nome: 'venda-16400-falso.pdf', arquivo: Buffer.from('não é pdf').toString('base64') },
  ] });
  assert.equal(r.statusCode, 200, r.body);
  const j = r.json();
  assert.equal(j.ok, 2);
  assert.equal(j.semVenda.length, 1);
  assert.equal(j.invalidos.length, 1);
  const v = (await todos('vendas')).find((x) => x.codigoAntigo === '16400');
  assert.equal(v.contrato.arquivos.length, 2);
  const de2 = await req('POST', '/api/admin/migracao/contratos', { aplicar: true, arquivos: [{ nome: 'venda-16400-contrato.pdf', arquivo: pdf }] });
  assert.equal(de2.json().repetidos, 1);
  assert.equal((await todos('vendas')).find((x) => x.codigoAntigo === '16400').contrato.arquivos.length, 2, 'não duplica');
  const g = await app.inject({ method: 'GET', url: '/api/contratos-arquivos/' + v.contrato.arquivos[0].id, headers: { cookie: admin } });
  assert.equal(g.statusCode, 200);
  assert.equal(g.headers['content-type'], 'application/pdf');
  assert.ok((await req('GET', '/api/dados')).json().colecoes.contratosArquivos === undefined, 'PDFs não vêm no carregamento geral');
});

test('vendas: pacote vitalício do sistema antigo vira vitalício no CRM e reimportar mantém o ajuste por área', async () => {
  const planilha = csv('Código da venda;Data da venda;Cliente;Celular;Pacote;Sessões contratadas;Valor do item;Validade;Pacote vitalício?\nV700;01/04/2024;Vivi Vitalícia;(11) 94444-0000;Axila Vitalício;1;2000;01/04/2025;\nV701;01/04/2024;Vivi Vitalícia;(11) 94444-0000;Buço;10;500;01/04/2025;Sim\nV702;01/04/2024;Vivi Vitalícia;(11) 94444-0000;Meia perna;10;500;01/04/2025;Não\n');
  await req('POST', '/api/admin/migracao', { arquivo: planilha, nome: 'v.csv', tipo: 'vendas', criarClientes: true, aplicar: true });
  const vendas = await todos('vendas');
  const pac = (cod) => { const v = vendas.find((x) => x.codigoAntigo === cod); return v.itens[0].pacoteId; };
  let pks = await todos('pacotes');
  const p0 = pks.find((p) => p.id === pac('V700')), p1 = pks.find((p) => p.id === pac('V701')), p2 = pks.find((p) => p.id === pac('V702'));
  assert.equal(p0.vitalicio, true, 'pelo nome');
  assert.equal(p0.validade, '');
  assert.equal(p1.vitalicio, true, 'pela coluna');
  assert.equal(p2.vitalicio, undefined);
  assert.equal(p2.validade, '2025-04-01');
  // A equipe registra sessões feitas por área; reimportar a mesma planilha não pode apagar isso.
  await req('PUT', `/api/dados/pacotes/${p0.id}`, { ...p0, jaRealizadasArea: { a1: 7 } });
  await req('POST', '/api/admin/migracao', { arquivo: planilha, nome: 'v.csv', tipo: 'vendas', aplicar: true });
  pks = await todos('pacotes');
  assert.deepEqual(pks.find((p) => p.id === p0.id).jaRealizadasArea, { a1: 7 });
  assert.equal(pks.find((p) => p.id === p0.id).vitalicio, true);
});

test('contratos do sistema antigo ficam fora das cópias diárias e restaurar uma cópia não os apaga', async () => {
  const pdf = Buffer.from('%PDF-1.4 contrato de teste').toString('base64');
  const v = await req('POST', '/api/admin/migracao', { arquivo: csv('Código da venda;Data da venda;Cliente;Celular;Pacote;Sessões contratadas;Valor do item\n800;01/05/2025;Cora Contrato;(11) 92222-0000;Axila;10;900\n'), nome: 'v.csv', tipo: 'vendas', criarClientes: true, aplicar: true });
  assert.equal(v.statusCode, 200);
  assert.equal((await req('POST', '/api/admin/migracao/contratos', { arquivos: [{ nome: 'venda-800-contrato.pdf', arquivo: pdf }], aplicar: true })).json().ok, 1);
  const venda = (await todos('vendas')).find((x) => x.codigoAntigo === '800');
  const ctId = venda.contrato.arquivos[0].id;
  assert.equal((await req('GET', `/api/contratos-arquivos/${ctId}`)).statusCode, 200);
  const c = (await req('POST', '/api/admin/copias', {})).json();
  const conteudo = JSON.parse(zlib.gunzipSync((await req('GET', `/api/admin/copias/${c.id}`)).rawPayload).toString('utf8'));
  assert.equal(conteudo.colecoes.contratosArquivos, undefined, 'o PDF não entra na cópia');
  assert.ok(conteudo.colecoes.vendas.some((x) => x.codigoAntigo === '800'), 'a venda entra, com a lista dos arquivos');
  assert.equal((await req('POST', `/api/admin/copias/${c.id}/restaurar`, { confirmar: 'RESTAURAR' })).statusCode, 200);
  assert.equal((await req('GET', `/api/contratos-arquivos/${ctId}`)).statusCode, 200, 'restaurar não apaga o contrato');
});

// Complemento do dia da virada: a equipe já trabalha no sistema novo e a planilha do sistema antigo
// é importada de novo. A reimportação atualiza o que veio do sistema antigo, sem desfazer o trabalho da equipe.
test('reimportar vendas mantém os PDFs anexados, o contrato assinado no sistema novo e as áreas escolhidas à mão', async () => {
  const planilha = csv('Código da venda;Data da venda;Cliente;Celular;Pacote;Sessões contratadas;Valor do item;Contrato assinado?\n9100;01/12/2026;Rosa Reimporta;(11) 91234-0000;Combo Desconhecido;10;900;Sim\n9101;02/12/2026;Rosa Reimporta;(11) 91234-0000;Axila;10;500;Não\n');
  await req('POST', '/api/admin/migracao', { arquivo: planilha, nome: 'v.csv', tipo: 'vendas', criarClientes: true, aplicar: true });
  const pdf = Buffer.from('%PDF-1.4 contrato de teste').toString('base64');
  assert.equal((await req('POST', '/api/admin/migracao/contratos', { arquivos: [{ nome: 'venda-9100-contrato.pdf', arquivo: pdf }], aplicar: true })).json().ok, 1);
  let vs = await todos('vendas');
  const v100 = vs.find((x) => x.codigoAntigo === '9100'), v101 = vs.find((x) => x.codigoAntigo === '9101');
  assert.equal(v101.contrato.status, 'pendente');
  // A equipe colhe a assinatura no sistema novo e escolhe as áreas do pacote que não bateu com o catálogo.
  await req('PUT', `/api/dados/vendas/${v101.id}`, { ...v101, contrato: { status: 'assinado', assinadoEm: '2026-12-24T10:00:00Z', por: 'Vera Vendas' } });
  const p100 = (await todos('pacotes')).find((p) => p.vendaId === v100.id);
  assert.deepEqual(p100.areas, []);
  await req('PUT', `/api/dados/pacotes/${p100.id}`, { ...p100, areas: ['a1', 'a2'] });

  const r = await req('POST', '/api/admin/migracao', { arquivo: planilha, nome: 'v.csv', tipo: 'vendas', aplicar: true });
  assert.equal(r.statusCode, 200, r.body);
  vs = await todos('vendas');
  assert.equal(vs.find((x) => x.id === v100.id).contrato.arquivos?.length, 1, 'o PDF continua na venda');
  const c101 = vs.find((x) => x.id === v101.id).contrato;
  assert.equal(c101.status, 'assinado', 'assinatura do sistema novo não volta para pendente');
  assert.equal(c101.assinadoEm, '2026-12-24T10:00:00Z');
  assert.deepEqual((await todos('pacotes')).find((p) => p.id === p100.id).areas, ['a1', 'a2'], 'áreas escolhidas à mão ficam');
});

test('reimportar contas a receber não desfaz pagamento já confirmado no sistema novo', async () => {
  await req('POST', '/api/admin/migracao', { arquivo: csv('Código da venda;Data da venda;Cliente;Celular;Pacote;Sessões contratadas;Valor do item\n9200;01/12/2026;Paula Parcela;(11) 91234-1111;Axila;10;600\n'), nome: 'v.csv', tipo: 'vendas', criarClientes: true, aplicar: true });
  const planilha = csv('Código da parcela;Código da venda;Cliente;Celular;Valor;Vencimento;Situação\nP9200;9200;Paula Parcela;(11) 91234-1111;300;20/12/2026;Em aberto\n');
  await req('POST', '/api/admin/migracao', { arquivo: planilha, nome: 'r.csv', tipo: 'receber', aplicar: true });
  const pg = (await todos('pagamentos')).find((x) => x.codigoAntigo === 'P9200');
  assert.equal(pg.status, 'pendente');
  await req('PUT', `/api/dados/pagamentos/${pg.id}`, { ...pg, status: 'validado', pagoEm: '2026-12-24', validadoEm: '2026-12-24', forma: 'pix', contaId: 'conta-x' });
  const r = await req('POST', '/api/admin/migracao', { arquivo: planilha, nome: 'r.csv', tipo: 'receber', aplicar: true });
  assert.equal(r.statusCode, 200, r.body);
  const depois = (await todos('pagamentos')).find((x) => x.id === pg.id);
  assert.equal(depois.status, 'validado');
  assert.equal(depois.pagoEm, '2026-12-24');
  assert.equal(depois.contaId, 'conta-x');
});

test('reimportar a agenda não apaga a sessão registrada no sistema novo', async () => {
  const planilha = csv('Data Hora Inicio;Cliente;Telefone;Servico;Status;Agenda\n2026-12-24T09:00:00;Paula Parcela;(11) 91234-1111;Axilas;Agendado;Vera Vendas\n');
  await req('POST', '/api/admin/migracao', { arquivo: planilha, nome: 'agenda.csv', tipo: 'agenda', aplicar: true });
  const ag = (await todos('agendamentos')).find((a) => a.data === '2026-12-24' && a.hora === '09:00');
  assert.equal(ag.status, 'agendado');
  const registro = { em: '2026-12-24', obs: 'Sessão feita no sistema novo', assinatura: true };
  await req('PUT', `/api/dados/agendamentos/${ag.id}`, { ...ag, status: 'realizado', registro });
  const r = await req('POST', '/api/admin/migracao', { arquivo: planilha, nome: 'agenda.csv', tipo: 'agenda', aplicar: true });
  assert.equal(r.statusCode, 200, r.body);
  const depois = (await todos('agendamentos')).find((a) => a.id === ag.id);
  assert.equal(depois.status, 'realizado');
  assert.deepEqual(depois.registro, registro);
  assert.equal(depois.criadoEm, ag.criadoEm, 'data de criação não muda a cada reimportação');
});
