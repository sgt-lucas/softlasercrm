// Testes dos módulos Equipe (RH) e Contabilidade: quem vê os dados da equipe, registro de jornada,
// ausências na agenda, ciência, pesquisa de clima anônima, mês fechado, comprovantes e pacote do contador.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { lerConfig } from '../server/config.js';
import { criarApp } from '../server/app.js';
import { crc32, montarZip } from '../server/zip.js';
import { marcasValidas, minutosTrabalhados } from '../server/routes/rh.js';

let app;
const H = { 'x-sl': '1' };
const cookieDe = (res) => { const c = res.headers['set-cookie']; return (Array.isArray(c) ? c : [c]).find((x) => x && x.startsWith('sl_sessao=')).split(';')[0]; };
const req = (method, url, cookie, payload) => app.inject({ method, url, payload, headers: { ...H, ...(cookie ? { cookie } : {}) } });
let admin, vendas, aplicadora, gerente;
const PDF = 'data:application/pdf;base64,' + Buffer.from('%PDF-1.4\n% teste\n').toString('base64');

before(async () => {
  app = await criarApp(lerConfig({ databaseUrl: process.env.TEST_DATABASE_URL || '', dataDir: 'memory://', logger: false, publicUrl: 'https://crm.exemplo.com' }));
  let r = await req('POST', '/api/configurar', null, { nome: 'Admin', login: 'admin', senha: 'umaSenhaBoa1' });
  admin = cookieDe(r);
  r = await req('PUT', '/api/dados/config/clinica', admin, {
    nome: 'Clínica Teste',
    profissionais: [
      { id: 'm1', nome: 'Vera Vendas', funcao: 'vendas', ativo: true },
      { id: 'm2', nome: 'Ana Aplicadora', funcao: 'aplicadora', ativo: true },
      { id: 'm3', nome: 'Gina Gerente', funcao: 'gerente', ativo: true },
    ],
  });
  assert.equal(r.statusCode, 200);
  for (const [membroId, login] of [['m1', 'vera'], ['m2', 'ana'], ['m3', 'gina']]) {
    const c = await req('POST', '/api/admin/usuarios', admin, { membroId, login });
    const e = await req('POST', '/api/entrar', null, { login, senha: c.json().senhaTemporaria });
    const ck = cookieDe(e);
    assert.equal((await req('POST', '/api/eu/senha', ck, { atual: c.json().senhaTemporaria, nova: 'senhaPessoal9' })).statusCode, 200);
    if (login === 'vera') vendas = ck; else if (login === 'ana') aplicadora = ck; else gerente = ck;
  }
});
after(async () => { await app.close(); });

test('zip: CRC confere com o do Node e o arquivo abre', () => {
  const b = Buffer.from('Soft Laser '.repeat(50));
  if (zlib.crc32) assert.equal(crc32(b), zlib.crc32(b));
  const z = montarZip([{ nome: 'a.txt', conteudo: b }, { nome: 'a.txt', conteudo: 'x' }]);
  assert.equal(z.readUInt32LE(0), 0x04034b50);
  assert.equal(z.readUInt32LE(z.length - 22), 0x06054b50);
  assert.equal(z.readUInt16LE(z.length - 12), 2);
  assert.ok(z.includes(Buffer.from('a (2).txt')), 'nome repetido ganha número');
});

test('jornada: sequência e minutos trabalhados', () => {
  assert.ok(marcasValidas([{ t: 'entrada', h: '08:00' }, { t: 'pausa', h: '12:00' }, { t: 'volta', h: '13:00' }, { t: 'saida', h: '17:00' }]));
  assert.ok(!marcasValidas([{ t: 'saida', h: '08:00' }]));
  assert.ok(!marcasValidas([{ t: 'entrada', h: '10:00' }, { t: 'saida', h: '09:00' }]));
  assert.equal(minutosTrabalhados([{ t: 'entrada', h: '08:00' }, { t: 'pausa', h: '12:00' }, { t: 'volta', h: '13:00' }, { t: 'saida', h: '17:00' }]), 480);
});

test('dados pessoais da equipe: só RH (administração e gerência) vê; configurações não guardam mais', async () => {
  assert.equal((await req('PUT', '/api/dados/rhFichas/m2', gerente, { cpf: '123', salario: 2500, vinculo: 'clt' })).statusCode, 200);
  assert.equal((await req('PUT', '/api/dados/rhFichas/m2', vendas, { cpf: '1' })).statusCode, 403);
  const ap = (await req('GET', '/api/dados', aplicadora)).json();
  assert.equal(ap.colecoes.rhFichas.length, 0, 'aplicadora não lê fichas (nem a própria, com salário)');
  const ge = (await req('GET', '/api/dados', gerente)).json();
  assert.equal(ge.colecoes.rhFichas[0].salario, 2500);
  // Tela antiga mandando "dados" dentro das configurações: não fica gravado.
  const cfg = (await req('GET', '/api/dados', admin)).json().config;
  cfg.profissionais[0].dados = { cpf: '999' };
  assert.equal((await req('PUT', '/api/dados/config/clinica', admin, cfg)).statusCode, 200);
  const depois = (await req('GET', '/api/dados', vendas)).json().config;
  assert.ok(!depois.profissionais.some((p) => p.dados));
});

test('jornada: hora do servidor, ordem das marcações e cada pessoa vê só a sua', async () => {
  let r = await req('POST', '/api/rh/jornada', aplicadora, { tipo: 'saida' });
  assert.equal(r.statusCode, 409, 'não começa pela saída');
  r = await req('POST', '/api/rh/jornada', aplicadora, { tipo: 'entrada', h: '06:00' });
  assert.equal(r.statusCode, 200);
  assert.match(r.json().h, /^\d\d:\d\d$/);
  assert.equal((await req('POST', '/api/rh/jornada', aplicadora, { tipo: 'entrada' })).statusCode, 409);
  assert.equal((await req('POST', '/api/rh/jornada', admin, { tipo: 'entrada' })).statusCode, 400, 'login sem pessoa da equipe');
  const id = r.json().doc && Object.keys(r.json()).length ? null : null; void id;
  const ve = (await req('GET', '/api/dados', vendas)).json();
  assert.equal(ve.colecoes.rhJornada.length, 0);
  const ap = (await req('GET', '/api/dados', aplicadora)).json();
  assert.equal(ap.colecoes.rhJornada.length, 1);
  assert.equal((await req('PUT', `/api/dados/rhJornada/${ap.colecoes.rhJornada[0].id}`, aplicadora, { marcas: [] })).statusCode, 403, 'ninguém grava a jornada direto');
  // Ajuste pelo RH exige motivo e fica no histórico do registro.
  const dia = ap.colecoes.rhJornada[0].id;
  assert.equal((await req('PUT', `/api/rh/jornada/${dia}`, gerente, { marcas: [{ t: 'entrada', h: '08:00' }], motivo: 'x' })).statusCode, 400);
  r = await req('PUT', `/api/rh/jornada/${dia}`, gerente, { marcas: [{ t: 'entrada', h: '08:00' }, { t: 'saida', h: '17:00' }], motivo: 'Esqueceu de marcar a saída' });
  assert.equal(r.statusCode, 200);
  assert.equal(r.json().doc.ajustes.length, 1);
  assert.equal((await req('PUT', `/api/rh/jornada/${dia}`, aplicadora, { marcas: [], motivo: 'tentando ajustar' })).statusCode, 403);
});

test('ausência: bloqueia a agenda sem mostrar o motivo de saúde e avisa sessões marcadas', async () => {
  await req('PUT', '/api/dados/agendamentos/ag1', admin, { data: '2027-01-11', hora: '10:00', profissionalId: 'm2', status: 'agendado' });
  assert.equal((await req('POST', '/api/rh/ausencias', aplicadora, { membroId: 'm2', tipo: 'atestado', ini: '2027-01-11' })).statusCode, 403);
  const r = await req('POST', '/api/rh/ausencias', gerente, { membroId: 'm2', tipo: 'atestado', ini: '2027-01-11', fim: '2027-01-12', obs: 'CID não informar' });
  assert.equal(r.statusCode, 200);
  assert.equal(r.json().conflitos, 1);
  const ve = (await req('GET', '/api/dados', vendas)).json();
  const b = ve.colecoes.bloqueios.find((x) => x.ausenciaId === r.json().id);
  assert.equal(b.motivo, 'Ausência');
  assert.equal(b.profissionalId, 'm2');
  assert.equal(ve.colecoes.rhAusencias.length, 0, 'colega não vê a ausência da outra');
  const ap = (await req('GET', '/api/dados', aplicadora)).json();
  assert.equal(ap.colecoes.rhAusencias.length, 1, 'a própria pessoa vê');
  assert.equal((await req('DELETE', `/api/rh/ausencias/${r.json().id}`, gerente)).statusCode, 200);
  const ve2 = (await req('GET', '/api/dados', vendas)).json();
  assert.ok(!ve2.colecoes.bloqueios.some((x) => x.ausenciaId === r.json().id), 'apagar a ausência libera a agenda');
});

test('ciência: só a própria pessoa dá ciência na avaliação e na comissão dela', async () => {
  assert.equal((await req('PUT', '/api/dados/rhAvaliacoes/av1', gerente, { resp: 'm2', titulo: 'Avaliação 2º semestre', notas: {} })).statusCode, 200);
  assert.equal((await req('POST', '/api/rh/ciente', vendas, { col: 'rhAvaliacoes', id: 'av1' })).statusCode, 404);
  assert.equal((await req('POST', '/api/rh/ciente', aplicadora, { col: 'rhAvaliacoes', id: 'av1', acordo: false })).statusCode, 400, 'discordar pede explicação');
  assert.equal((await req('POST', '/api/rh/ciente', aplicadora, { col: 'rhAvaliacoes', id: 'av1' })).statusCode, 200);
  await req('PUT', '/api/dados/comissoes/2026-11_m1', admin, { periodo: '2026-11', membroId: 'm1', valorBase: 1000, pct: 5, valor: 50, status: 'fechado' });
  const mc = (await req('GET', '/api/rh/minhas-comissoes', vendas)).json();
  assert.equal(mc.length, 1);
  assert.equal(mc[0].valor, 50);
  assert.equal((await req('GET', '/api/rh/minhas-comissoes', aplicadora)).json().length, 0);
  assert.equal((await req('POST', '/api/rh/ciente', vendas, { col: 'comissoes', id: '2026-11_m1' })).statusCode, 200);
  assert.ok((await req('GET', '/api/rh/minhas-comissoes', vendas)).json()[0].ciencia.acordo);
});

test('pesquisa de clima: anônima, uma resposta por pessoa e resultado só com 3 ou mais', async () => {
  assert.equal((await req('PUT', '/api/dados/rhClima/pc1', aplicadora, { titulo: 'x' })).statusCode, 403);
  assert.equal((await req('PUT', '/api/dados/rhClima/pc1', gerente, { titulo: 'Clima dezembro', status: 'aberta', perguntas: ['Me sinto respeitada', 'A carga de trabalho é adequada'] })).statusCode, 200);
  assert.equal((await req('GET', '/api/rh/clima/pendentes', vendas)).json().length, 1);
  assert.equal((await req('POST', '/api/rh/clima/pc1/responder', vendas, { notas: [5] })).statusCode, 400);
  assert.equal((await req('POST', '/api/rh/clima/pc1/responder', vendas, { notas: [5, 2], comentario: 'tudo bem' })).statusCode, 200);
  assert.equal((await req('POST', '/api/rh/clima/pc1/responder', vendas, { notas: [5, 2] })).statusCode, 409);
  assert.equal((await req('GET', '/api/rh/clima/pendentes', vendas)).json().length, 0);
  assert.equal((await req('POST', '/api/rh/clima/pc1/responder', aplicadora, { notas: [4, 1] })).statusCode, 200);
  assert.equal((await req('GET', '/api/rh/clima/pc1/resultado', gerente)).json().poucas, true);
  assert.equal((await req('GET', '/api/rh/clima/pc1/resultado', vendas)).statusCode, 403);
  assert.equal((await req('POST', '/api/rh/clima/pc1/responder', gerente, { notas: [3, 3] })).statusCode, 200);
  const res = (await req('GET', '/api/rh/clima/pc1/resultado', gerente)).json();
  assert.equal(res.n, 3);
  assert.equal(res.perguntas[0].media, 4);
  assert.equal(res.perguntas[1].baixas, 2);
  const tudo = (await req('GET', '/api/dados', admin)).json();
  assert.ok(!('rhClimaRespostas' in tudo.colecoes) && !('rhClimaQuem' in tudo.colecoes), 'respostas soltas não vão nem para a administração');
});

test('documentos da equipe: RH anexa; a própria pessoa abre os dela; colega não', async () => {
  const r = await req('POST', '/api/rh/arquivos', gerente, { dono: { tipo: 'membro', id: 'm2' }, nome: 'contrato.pdf', pasta: 'Contrato', arquivo: PDF });
  assert.equal(r.statusCode, 200);
  assert.equal((await req('POST', '/api/rh/arquivos', aplicadora, { dono: { tipo: 'membro', id: 'm2' }, arquivo: PDF })).statusCode, 403);
  assert.equal((await req('GET', `/api/rh/arquivos/${r.json().id}`, aplicadora)).statusCode, 200);
  assert.equal((await req('GET', `/api/rh/arquivos/${r.json().id}`, vendas)).statusCode, 403);
  assert.equal((await req('POST', '/api/rh/arquivos', gerente, { dono: { tipo: 'membro', id: 'm2' }, arquivo: 'data:application/pdf;base64,' + Buffer.from('não é pdf').toString('base64') })).statusCode, 400);
});

test('mês fechado: trava recebimentos e despesas do mês; só a administração reabre', async () => {
  await req('PUT', '/api/dados/pagamentos/pg1', admin, { clienteId: '', valor: 300, status: 'pago', pagoEm: '2026-10-05', forma: 'pix' });
  let r = await req('POST', '/api/contab/meses/2026-10/fechar', gerente);
  assert.equal(r.statusCode, 409, 'recebimento sem conferência impede o fechamento');
  await req('PATCH', '/api/dados/pagamentos/pg1', admin, { status: 'validado' });
  await req('PUT', '/api/dados/despesas/d1', admin, { descricao: 'Aluguel outubro', categoria: 'Aluguel', valor: 1000, status: 'pago', pagoEm: '2026-10-10' });
  assert.equal((await req('POST', '/api/contab/meses/2026-10/fechar', vendas)).statusCode, 403);
  assert.equal((await req('POST', '/api/contab/meses/2099-01/fechar', gerente)).statusCode, 400, 'mês que não acabou');
  r = await req('POST', '/api/contab/meses/2026-10/fechar', gerente);
  assert.equal(r.statusCode, 200);
  assert.equal(r.json().doc.resumo.recebido, 300);
  assert.equal(r.json().doc.resumo.semComprovante, 1);
  assert.equal(r.json().doc.resumo.impostoEstimado, 18, '6% padrão');
  assert.equal((await req('PATCH', '/api/dados/pagamentos/pg1', admin, { valor: 1 })).statusCode, 423);
  assert.equal((await req('DELETE', '/api/dados/despesas/d1', admin)).statusCode, 423);
  assert.equal((await req('PUT', '/api/dados/receitas/r1', admin, { data: '2026-10-20', valor: 5 })).statusCode, 423, 'lançar com data no mês fechado');
  assert.equal((await req('PUT', '/api/dados/receitas/r2', admin, { data: '2026-11-20', valor: 5 })).statusCode, 200, 'mês aberto segue normal');
  assert.equal((await req('PATCH', '/api/dados/despesas/d1', admin, { pagoEm: '2026-11-01' })).statusCode, 423, 'tirar do mês fechado também não pode');
  assert.equal((await req('POST', '/api/contab/meses/2026-10/reabrir', gerente, { motivo: 'corrigir valor errado' })).statusCode, 403);
  assert.equal((await req('POST', '/api/contab/meses/2026-10/reabrir', admin, { motivo: 'curto' })).statusCode, 400);
  assert.equal((await req('POST', '/api/contab/meses/2026-10/reabrir', admin, { motivo: 'corrigir valor errado' })).statusCode, 200);
  assert.equal((await req('PATCH', '/api/dados/pagamentos/pg1', admin, { obs: 'ok' })).statusCode, 200);
});

test('comprovante da despesa e pacote do contador', async () => {
  assert.equal((await req('POST', '/api/contab/comprovantes', vendas, { despesaId: 'd1', arquivo: PDF })).statusCode, 403);
  const r = await req('POST', '/api/contab/comprovantes', gerente, { despesaId: 'd1', nome: 'boleto aluguel.pdf', arquivo: PDF });
  assert.equal(r.statusCode, 200);
  assert.equal((await req('GET', '/api/contab/comprovantes/d1', gerente)).statusCode, 200);
  assert.equal((await req('GET', '/api/contab/pacote/2026-10', vendas)).statusCode, 403);
  const z = await req('GET', '/api/contab/pacote/2026-10', gerente);
  assert.equal(z.statusCode, 200);
  assert.equal(z.headers['content-type'], 'application/zip');
  const b = z.rawPayload;
  assert.equal(b.readUInt32LE(0), 0x04034b50);
  assert.ok(b.includes(Buffer.from('planilha-2026-10.xlsx')));
  assert.ok(b.includes(Buffer.from('comprovantes/2026-10-10-Aluguel outubro.pdf')));
  assert.ok(b.includes(Buffer.from('LEIA-ME.txt')));
  // Sem e-mail do contador, o envio explica o que falta.
  const e = await req('POST', '/api/contab/pacote/2026-10/enviar', gerente);
  assert.equal(e.statusCode, 409);
  // Apagar a despesa leva junto o comprovante.
  assert.equal((await req('DELETE', '/api/dados/despesas/d1', admin)).statusCode, 200);
  assert.equal((await req('GET', '/api/contab/comprovantes/d1', gerente)).statusCode, 404);
});

test('configuração da contabilidade e do RH: só quem tem o módulo', async () => {
  assert.equal((await req('PUT', '/api/dados/contabConfig/geral', gerente, { aliquota: 6, emailContador: 'contador@exemplo.com' })).statusCode, 200);
  assert.equal((await req('PUT', '/api/dados/contabConfig/geral', vendas, { aliquota: 1 })).statusCode, 403);
  assert.equal((await req('GET', '/api/dados', aplicadora)).json().colecoes.contabConfig.length, 0);
  assert.equal((await req('PUT', '/api/dados/contabMeses/2026-09', admin, { status: 'fechado' })).statusCode, 403, 'fechar só pela rota (com as conferências)');
});

test('mudança única: dados pessoais saem das configurações e vão para a ficha do RH', async () => {
  const { migrarDadosEquipe } = await import('../server/routes/rh.js');
  const docs = { config: { clinica: { profissionais: [{ id: 'x1', nome: 'A', dados: { cpf: '111', pix: 'a@b' } }, { id: 'x2', nome: 'B' }] } }, rhFichas: { x1: { cpf: 'já tinha' } } };
  const store = {
    config: () => docs.config.clinica,
    async gravar(col, id, fn) { docs[col] = docs[col] || {}; docs[col][id] = await fn(docs[col][id] || null); return docs[col][id]; },
  };
  assert.equal(await migrarDadosEquipe(store, {}), 1);
  assert.deepEqual(docs.rhFichas.x1, { cpf: 'já tinha', pix: 'a@b' }, 'não sobrescreve o que já está na ficha');
  assert.ok(!docs.config.clinica.profissionais.some((p) => 'dados' in p));
  assert.equal(await migrarDadosEquipe(store, {}), 0, 'roda uma vez só');
});
