// Funções trazidas do sistema antigo: arquivos da cliente, assinatura da sessão, resumo da venda,
// prontuário (receitas e declarações), outras entradas e comunicados para a equipe.
// Rodar com: npm test (banco em memória).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { lerConfig } from '../server/config.js';
import { criarApp } from '../server/app.js';

let app, admin, vendas, aplicadora;
const H = { 'x-sl': '1' };
const cookieDe = (res) => { const c = res.headers['set-cookie']; return (Array.isArray(c) ? c : [c]).find((x) => x && x.startsWith('sl_sessao=')).split(';')[0]; };
const req = (method, url, cookie, payload) => app.inject({ method, url, payload, headers: { ...H, ...(cookie ? { cookie } : {}) } });
const pdf = 'data:application/pdf;base64,' + Buffer.from('%PDF-1.4\n%teste\n').toString('base64');
const png = 'data:image/png;base64,' + Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]).toString('base64');

before(async () => {
  app = await criarApp(lerConfig({ databaseUrl: process.env.TEST_DATABASE_URL || '', dataDir: 'memory://', logger: false, publicUrl: 'https://crm.exemplo.com' }));
  let r = await req('POST', '/api/configurar', null, { nome: 'Admin', login: 'admin', senha: 'umaSenhaBoa1' });
  admin = cookieDe(r);
  await req('PUT', '/api/dados/config/clinica', admin, { nome: 'Clínica Teste', telefone: '6133334444', profissionais: [{ id: 'm1', nome: 'Vera Vendas', funcao: 'vendas', ativo: true }, { id: 'm2', nome: 'Ana Aplicadora', funcao: 'aplicadora', ativo: true }] });
  for (const [membroId, login] of [['m1', 'vera'], ['m2', 'ana']]) {
    const c = await req('POST', '/api/admin/usuarios', admin, { membroId, login });
    const e = await req('POST', '/api/entrar', null, { login, senha: c.json().senhaTemporaria });
    const ck = cookieDe(e);
    await req('POST', '/api/eu/senha', ck, { atual: c.json().senhaTemporaria, nova: 'senhaPessoal9' });
    if (login === 'vera') vendas = ck; else aplicadora = ck;
  }
  await req('PUT', '/api/dados/clientes/cA', admin, { nome: 'Joana Cliente Silva', cpf: '111.222.333-44', tel: '61999998888' });
  await req('PUT', '/api/dados/agendamentos/agA', admin, { clienteId: 'cA', data: '2026-12-01', hora: '10:00', status: 'agendado', tipo: 'sessao', areas: [] });
});
after(async () => { await app.close(); });

test('arquivos da cliente: tipo conferido, fora do carregamento, quem não tem clientes não vê', async () => {
  assert.equal((await req('POST', '/api/arquivos', vendas, { clienteId: 'cA', arquivo: 'data:application/pdf;base64,' + Buffer.from('<html>').toString('base64') })).statusCode, 400, 'PDF falso');
  assert.equal((await req('POST', '/api/arquivos', vendas, { clienteId: 'naoexiste', arquivo: pdf })).statusCode, 400);
  const r = await req('POST', '/api/arquivos', vendas, { clienteId: 'cA', arquivo: pdf, nome: 'exame <script>.pdf', pasta: 'Exames' });
  assert.equal(r.statusCode, 200, r.body);
  const id = r.json().id;
  const g = await req('GET', `/api/arquivos/${id}`, vendas);
  assert.equal(g.statusCode, 200);
  assert.equal(g.headers['content-type'], 'application/pdf');
  assert.equal(g.headers['x-content-type-options'], 'nosniff');
  const d = (await req('GET', '/api/dados', vendas)).json();
  const meta = d.colecoes.arquivos.find((x) => x.id === id);
  assert.equal(meta.pasta, 'Exames');
  assert.ok(!/[<>]/.test(meta.nome), 'nome sem HTML');
  assert.equal(d.colecoes.arquivosDados, undefined, 'conteúdo não vem no carregamento');
  assert.equal((await req('PUT', `/api/dados/arquivosDados/${id}`, vendas, { dados: 'x' })).statusCode, 403);
  assert.equal((await req('PATCH', `/api/arquivos/${id}`, vendas, { pasta: 'Termos' })).statusCode, 200);
  assert.equal((await req('GET', '/api/dados', admin)).json().colecoes.arquivos.find((x) => x.id === id).pasta, 'Termos');
  assert.equal((await req('DELETE', `/api/arquivos/${id}`, vendas)).statusCode, 200);
  assert.equal((await req('GET', `/api/arquivos/${id}`, vendas)).statusCode, 404);
});

test('assinatura da cliente na sessão: só PNG, quem registra sessão grava, fica fora do carregamento', async () => {
  assert.equal((await req('POST', '/api/assinaturas', aplicadora, { agendamentoId: 'agA', imagem: 'data:image/png;base64,' + Buffer.from('nada').toString('base64') })).statusCode, 400);
  assert.equal((await req('POST', '/api/assinaturas', aplicadora, { agendamentoId: 'naoexiste', imagem: png })).statusCode, 400);
  assert.equal((await req('POST', '/api/assinaturas', aplicadora, { agendamentoId: 'agA', imagem: png })).statusCode, 200);
  const g = await req('GET', '/api/assinaturas/agA', aplicadora);
  assert.equal(g.statusCode, 200);
  assert.equal(g.headers['content-type'], 'image/png');
  assert.equal((await req('GET', '/api/dados', admin)).json().colecoes.assinaturasSessao, undefined);
  const cp = (await req('GET', '/api/admin/backup', admin)).json();
  assert.ok(cp.colecoes.assinaturasSessao.some((x) => x.id === 'agA'), 'entra na cópia de segurança');
});

test('resumo da venda: link público mostra só o necessário e expira ao gerar outro', async () => {
  await req('PUT', '/api/dados/vendas/vA', admin, { clienteId: 'cA', data: '2026-12-01', total: 1200, subtotal: 1300, desconto: 100, status: 'ativa', contrato: { status: 'assinado' }, obs: 'observação interna' });
  await req('PUT', '/api/dados/pacotes/pA', admin, { clienteId: 'cA', vendaId: 'vA', nome: 'Axilas 10x', sessoes: 10, valor: 1200, status: 'ativo' });
  await req('PUT', '/api/dados/pagamentos/pgA', admin, { clienteId: 'cA', vendaId: 'vA', valor: 600, vencimento: '2026-12-01', status: 'pago', pagoEm: '2026-12-01', parcela: '1/2', forma: 'pix' });
  assert.equal((await req('POST', '/api/vendas/vA/resumo-link', aplicadora)).statusCode, 403, 'aplicadora não envia');
  const r = await req('POST', '/api/vendas/vA/resumo-link', vendas);
  assert.equal(r.statusCode, 200, r.body);
  const tk = r.json().url.split('/resumo/')[1];
  assert.ok(r.json().url.startsWith('https://crm.exemplo.com/resumo/'));
  const p = await app.inject({ method: 'GET', url: `/api/publico/resumo/${tk}` });
  assert.equal(p.statusCode, 200, p.body);
  const j = p.json();
  const txt = JSON.stringify(j);
  assert.equal(j.total, 1200);
  assert.ok(txt.includes('Joana') && !txt.includes('Silva'), 'só o primeiro nome');
  assert.ok(!txt.includes('111.222') && !txt.includes('observação interna') && !txt.includes('61999998888'), 'sem CPF, telefone nem observações');
  assert.equal(j.itens[0].nome, 'Axilas 10x');
  assert.equal(j.itens[0].valor, 1200, 'valor do item, como no resumo do sistema antigo');
  assert.equal(j.emDia, true);
  assert.equal(j.vendedor, '');
  assert.equal(j.parcelas[0].pago, true);
  const d = (await req('GET', '/api/dados', admin)).json();
  assert.ok(!JSON.stringify(d.colecoes.vendas.find((v) => v.id === 'vA')).includes(tk), 'o token não fica guardado, só o hash');
  const r2 = await req('POST', '/api/vendas/vA/resumo-link', vendas);
  assert.equal((await app.inject({ method: 'GET', url: `/api/publico/resumo/${tk}` })).statusCode, 404, 'link antigo desativado');
  assert.equal((await app.inject({ method: 'GET', url: `/api/publico/resumo/${r2.json().url.split('/resumo/')[1]}` })).statusCode, 200);
  assert.equal((await app.inject({ method: 'GET', url: '/api/publico/resumo/abc' })).statusCode, 404);
  const pg = await app.inject({ method: 'GET', url: `/resumo/${tk}` });
  assert.equal(pg.statusCode, 200);
  assert.match(String(pg.headers['x-robots-tag'] || '') + pg.body, /noindex/i, 'página não indexada');
});

test('permissões das coleções novas', async () => {
  // prontuário (receitas, declarações): quem tem anamnese
  assert.equal((await req('PUT', '/api/dados/prontuario/rx1', aplicadora, { clienteId: 'cA', tipo: 'receita', itens: [] })).statusCode, 200);
  assert.equal((await req('PUT', '/api/dados/prontuario/rx2', vendas, { clienteId: 'cA', tipo: 'receita' })).statusCode, 403);
  assert.equal(((await req('GET', '/api/dados', vendas)).json().colecoes.prontuario || []).length, 0, 'vendas não recebe o prontuário');
  // outras entradas: financeiro
  assert.equal((await req('PUT', '/api/dados/receitas/rc1', vendas, { valor: 100, data: '2026-12-01' })).statusCode, 403);
  assert.equal((await req('PUT', '/api/dados/receitas/rc1', admin, { valor: 100, data: '2026-12-01', categoria: 'Aporte de sócio' })).statusCode, 200);
  // comunicados: todos leem, só gestão escreve; leitura registrada não pode ser alterada
  assert.equal((await req('PUT', '/api/dados/comunicados/cm1', vendas, { titulo: 'x' })).statusCode, 403);
  assert.equal((await req('PUT', '/api/dados/comunicados/cm1', admin, { titulo: 'Reunião', texto: 'Sexta 9h', para: ['todos'] })).statusCode, 200);
  assert.equal((await req('GET', '/api/dados', aplicadora)).json().colecoes.comunicados.length, 1);
  assert.equal((await req('PUT', '/api/dados/comunicadosLidos/cm1-ana', aplicadora, { comunicadoId: 'cm1', userId: 'ana', em: '2026-12-01' })).statusCode, 200);
  assert.equal((await req('PUT', '/api/dados/comunicadosLidos/cm1-ana', aplicadora, { comunicadoId: 'cm1', userId: 'ana', em: '2027-01-01' })).statusCode, 403, 'não altera a leitura');
  assert.equal((await req('DELETE', '/api/dados/comunicadosLidos/cm1-ana', aplicadora)).statusCode, 403, 'não apaga a leitura');
});

test('LGPD: anonimizar apaga arquivos, assinaturas e prontuário da cliente', async () => {
  await req('PUT', '/api/dados/clientes/cZ', admin, { nome: 'Zélia Apagar', tel: '61911112222' });
  await req('PUT', '/api/dados/agendamentos/agZ', admin, { clienteId: 'cZ', data: '2026-12-01', hora: '11:00', status: 'realizado', tipo: 'sessao', areas: [] });
  const a = (await req('POST', '/api/arquivos', admin, { clienteId: 'cZ', arquivo: pdf })).json().id;
  await req('POST', '/api/assinaturas', admin, { agendamentoId: 'agZ', imagem: png });
  await req('PUT', '/api/dados/prontuario/pz1', admin, { clienteId: 'cZ', tipo: 'declaracao' });
  assert.equal((await req('POST', '/api/admin/lgpd/clientes/cZ/anonimizar', admin, { confirmar: 'ANONIMIZAR' })).statusCode, 200);
  assert.equal((await req('GET', `/api/arquivos/${a}`, admin)).statusCode, 404);
  assert.equal((await req('GET', '/api/assinaturas/agZ', admin)).statusCode, 404);
  const d = (await req('GET', '/api/dados', admin)).json();
  assert.ok(!d.colecoes.arquivos.some((x) => x.clienteId === 'cZ'));
  assert.ok(!(d.colecoes.prontuario || []).some((x) => x.clienteId === 'cZ'));
});
