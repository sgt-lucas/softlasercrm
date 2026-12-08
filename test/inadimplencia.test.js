// Inadimplência no cartão recorrente: marcação/suspensão automáticas, notificação e rescisão (cláusulas 11.1 a 11.9).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { lerConfig } from '../server/config.js';
import { criarApp } from '../server/app.js';
import { situacao, acerto, atualizado, regras, somarDias } from '../server/inadimplencia.js';

const hoje = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
const dia = (n) => somarDias(hoje, n);
const mes = (n) => dia(n * 30);

// ---------- contas puras ----------
test('regras: padrão 4 parcelas, 15 dias, 10%; valores fora da faixa voltam ao padrão', () => {
  assert.deepEqual(regras({}), { parcelas: 4, prazoDias: 15, multaPct: 10 });
  assert.deepEqual(regras({ inadParcelas: '3', inadPrazoDias: '10', inadMultaPct: '0' }), { parcelas: 3, prazoDias: 10, multaPct: 0 });
  assert.deepEqual(regras({ inadParcelas: '0', inadPrazoDias: 'x', inadMultaPct: '90' }), { parcelas: 4, prazoDias: 15, multaPct: 10 });
});

test('atualizado: 2% de multa + 1% ao mês por dia de atraso', () => {
  assert.equal(atualizado(100, '2026-01-10', '2026-01-10'), 100);
  assert.equal(atualizado(100, '2026-01-10', '2026-02-09'), 103); // 30 dias: 2 + 1
  assert.equal(atualizado(200, '2026-01-10', '2026-01-25'), 205); // 15 dias: 4 + 1
});

const CT = { contrato: { status: 'assinado', texto: '... 11.5. RESCISÃO POR INADIMPLEMENTO. Não regularizado ...' } };
const pg = (id, venc, extra = {}) => ({ id, vendaId: 'v1', valor: 100, status: 'pendente', vencimento: venc, formaPrevista: 'recorrente', ...extra });

test('situacao: só conta parcelas do recorrente, vencidas e em aberto; suspende a partir de 4', () => {
  const v = { id: 'v1', ...CT };
  const pags = [pg('a', mes(-4)), pg('b', mes(-3)), pg('c', mes(-2)), pg('d', dia(5)), pg('e', mes(-1), { formaPrevista: 'pix' }), pg('f', mes(-5), { status: 'pago' })];
  let s = situacao(v, pags, hoje);
  assert.equal(s.qtd, 3); assert.equal(s.suspensa, false);
  s = situacao(v, [...pags, pg('g', mes(-1))], hoje);
  assert.equal(s.qtd, 4); assert.equal(s.suspensa, true); assert.equal(s.valor, 400);
  assert.equal(s.podeRescindir, false, 'sem notificação não rescinde');
  assert.equal(situacao({ id: 'v1', status: 'cancelada', ...CT }, [...pags, pg('g', mes(-1))], hoje).suspensa, false);
  assert.equal(situacao(v, [...pags, pg('g', mes(-1))], hoje, { inadParcelas: 5 }).suspensa, false);
});

test('situacao: não retroativa: contrato antigo, migrado ou sem assinatura nunca é suspenso', () => {
  const pags = [pg('a', mes(-4)), pg('b', mes(-3)), pg('c', mes(-2)), pg('g', mes(-1))];
  assert.equal(situacao({ id: 'v1', contrato: { status: 'assinado', texto: 'contrato antigo sem a cláusula' } }, pags, hoje).suspensa, false);
  assert.equal(situacao({ id: 'v1', contrato: { status: 'pendente' } }, pags, hoje).suspensa, false);
  assert.equal(situacao({ id: 'v1', contrato: { status: 'assinado', migrado: true } }, pags, hoje).suspensa, false);
  assert.equal(situacao({ id: 'v1', ...CT }, pags, hoje).suspensa, true);
});

test('situacao: rescisão só depois do prazo de uma notificação desta inadimplência', () => {
  const pags = [pg('a', mes(-4)), pg('b', mes(-3)), pg('c', mes(-2)), pg('g', mes(-1))];
  const com = (em, prazoAte) => ({ id: 'v1', ...CT, inadimplencia: { notificacoes: [{ em: `${em}T12:00:00Z`, prazoAte }] } });
  assert.equal(situacao(com(dia(-3), dia(12)), pags, hoje).podeRescindir, false, 'dentro do prazo');
  assert.equal(situacao(com(dia(-20), dia(-5)), pags, hoje).podeRescindir, true, 'prazo vencido');
  assert.equal(situacao(com(mes(-6), mes(-5)), pags, hoje).notificacao, null, 'notificação antiga, de antes desta inadimplência, não vale');
});

test('acerto: sessões feitas pelo valor proporcional + multa sobre o resto; desconto da venda repartido', () => {
  const venda = { id: 'v1', total: 900 }; // pacotes somam 1000 (desconto de 100)
  const pacotes = [{ id: 'k1', vendaId: 'v1', valor: 600, sessoes: 10, jaRealizadas: 1 }, { id: 'k2', vendaId: 'v1', valor: 400, sessoes: 10 }];
  const ags = [{ pacoteId: 'k1', status: 'realizado' }, { pacoteId: 'k1', status: 'realizado' }, { pacoteId: 'k2', status: 'realizado' }, { pacoteId: 'k2', status: 'agendado' }];
  const pagamentos = [{ vendaId: 'v1', valor: 200, status: 'validado' }, { vendaId: 'v1', valor: 200, status: 'pendente' }];
  const r = acerto({ venda, pacotes, agendamentos: ags, pagamentos });
  // k1: 540 / 10 = 54 por sessão, 3 feitas = 162; k2: 360 / 10 = 36, 1 feita = 36
  assert.equal(r.usado, 198); assert.equal(r.naoFeito, 702); assert.equal(r.multa, 70.2);
  assert.equal(r.pago, 200); assert.equal(r.saldo, -68.2); assert.equal(r.cobrar, 68.2); assert.equal(r.devolver, 0);
  const sem = acerto({ venda, pacotes, agendamentos: ags, pagamentos: [{ vendaId: 'v1', valor: 500, status: 'pago' }], config: { inadMultaPct: 0 } });
  assert.equal(sem.devolver, 302);
  assert.equal(acerto({ venda, pacotes: [{ id: 'k3', vendaId: 'v1', vitalicio: true }], agendamentos: [], pagamentos }).manual, true);
});

// ---------- rotas ----------
const H = { 'x-sl': '1' };
let app, mock, admin, vendas, gerente;
const chamadasMP = [];
function cookieDe(res) {
  const c = res.headers['set-cookie'];
  return (Array.isArray(c) ? c : [c]).find((x) => x && x.startsWith('sl_sessao=')).split(';')[0];
}
const req = (method, url, cookie, payload) => app.inject({ method, url, payload, headers: { ...H, ...(cookie ? { cookie } : {}) } });
const get = async (col, id) => { const { id: _, ...d } = (await req('GET', '/api/dados', admin)).json().colecoes[col].find((x) => x.id === id) || {}; return d; };
const TOKEN = 'TEST-1234567890123456789012345678901234';
let mpFalha = false;

before(async () => {
  mock = http.createServer((rq, rs) => {
    let corpo = ''; rq.on('data', (c) => { corpo += c; });
    rq.on('end', () => {
      chamadasMP.push({ m: rq.method, u: rq.url, j: corpo ? JSON.parse(corpo) : null });
      rs.writeHead(mpFalha ? 500 : 200, { 'content-type': 'application/json' });
      rs.end(JSON.stringify(mpFalha ? { message: 'erro' } : rq.url === '/users/me' ? { id: 1, nickname: 'TESTCLINICA' } : { id: 'pre-9', status: 'cancelled' }));
    });
  });
  await new Promise((r) => mock.listen(0, '127.0.0.1', r));
  app = await criarApp(lerConfig({ databaseUrl: process.env.TEST_DATABASE_URL || '', dataDir: 'memory://', logger: false, publicUrl: 'https://crm.exemplo.com', mpBase: `http://127.0.0.1:${mock.address().port}`, codigoInstalacao: '' }));
  admin = cookieDe(await req('POST', '/api/configurar', null, { nome: 'Admin', login: 'admin', senha: 'umaSenhaBoa1' }));
  await req('PUT', '/api/dados/config/clinica', admin, {
    nome: 'Clínica Teste',
    profissionais: [{ id: 'm1', nome: 'Vera', funcao: 'vendas', ativo: true }, { id: 'm3', nome: 'Gil', funcao: 'gerente', ativo: true }],
    site: { agendamentoOnline: true },
  });
  for (const [membroId, login] of [['m1', 'vera'], ['m3', 'gil']]) {
    const c = (await req('POST', '/api/admin/usuarios', admin, { membroId, login })).json();
    const ck = cookieDe(await req('POST', '/api/entrar', null, { login, senha: c.senhaTemporaria }));
    await req('POST', '/api/eu/senha', ck, { atual: c.senhaTemporaria, nova: 'senhaPessoal9' });
    if (login === 'vera') vendas = ck; else gerente = ck;
  }
  assert.equal((await req('PUT', '/api/admin/mercadopago', admin, { token: TOKEN })).statusCode, 200);
  await req('PUT', '/api/dados/clientes/c1', admin, { nome: 'Joana Silva', tel: '61999990000', cpf: '529.982.247-25', nasc: '1990-05-01' });
  await req('PUT', '/api/dados/vendas/v1', admin, { clienteId: 'c1', total: 1000, canal: 'mercadopago', recorrente: { id: 'pre-9', status: 'authorized' }, ...CT });
  await req('PUT', '/api/dados/pacotes/k1', admin, { clienteId: 'c1', vendaId: 'v1', nome: 'Axilas', valor: 1000, sessoes: 10, areas: [] });
  await req('PUT', '/api/dados/agendamentos/a1', admin, { clienteId: 'c1', pacoteId: 'k1', data: mes(-5), hora: '10:00', status: 'realizado' });
  await req('PUT', '/api/dados/agendamentos/a2', admin, { clienteId: 'c1', pacoteId: 'k1', data: dia(10), hora: '10:00', status: 'agendado' });
  await req('PUT', '/api/dados/pagamentos/p0', admin, { clienteId: 'c1', vendaId: 'v1', valor: 100, status: 'validado', vencimento: mes(-5), formaPrevista: 'recorrente' });
  for (const [i, n] of [[1, -4], [2, -3], [3, -2]]) {
    await req('PUT', `/api/dados/pagamentos/p${i}`, admin, { clienteId: 'c1', vendaId: 'v1', valor: 100, status: 'pendente', vencimento: mes(n), formaPrevista: 'recorrente', parcela: `${i + 1}/10` });
  }
  await req('PUT', '/api/dados/pagamentos/p9', admin, { clienteId: 'c1', vendaId: 'v1', valor: 100, status: 'pendente', vencimento: dia(20), formaPrevista: 'recorrente', parcela: '10/10' });
});
after(async () => { await app.close(); mock.close(); });

test('notificar: recusa com menos de 4 parcelas vencidas', async () => {
  const r = await req('POST', '/api/vendas/v1/inadimplencia/notificar', vendas, {});
  assert.equal(r.statusCode, 409);
  assert.match(r.json().erro, /4 ou mais/);
});

test('site: com 4 parcelas vencidas a cliente não consegue marcar sessão sozinha', async () => {
  await req('PUT', '/api/dados/pagamentos/p4', admin, { clienteId: 'c1', vendaId: 'v1', valor: 100, status: 'pendente', vencimento: mes(-1), formaPrevista: 'recorrente', parcela: '5/10' });
  const ent = await req('POST', '/api/publico/site/cliente/entrar', null, { cpf: '52998224725', nasc: '1990-05-01' });
  assert.equal(ent.statusCode, 200);
  const r = await req('POST', '/api/publico/site/cliente/agendar', null, { token: ent.json().token, pacoteId: 'k1', data: dia(40), hora: '10:00' });
  assert.equal(r.statusCode, 409);
  assert.match(r.json().erro, /fale com a clínica/);
});

test('rescindir: exige perfil de administração/gerência e notificação prévia', async () => {
  assert.equal((await req('POST', '/api/vendas/v1/inadimplencia/rescindir', vendas, {})).statusCode, 403);
  const r = await req('POST', '/api/vendas/v1/inadimplencia/rescindir', gerente, {});
  assert.equal(r.statusCode, 409);
  assert.match(r.json().erro, /notificar/);
});

test('notificar: grava a notificação com prazo de 15 dias e devolve o texto para o WhatsApp', async () => {
  const r = await req('POST', '/api/vendas/v1/inadimplencia/notificar', vendas, {});
  assert.equal(r.statusCode, 200, r.body);
  const j = r.json();
  assert.equal(j.notificacao.prazoAte, dia(15));
  assert.deepEqual(j.notificacao.canais, ['whatsapp']);
  assert.equal(j.notificacao.qtd, 4);
  assert.equal(j.telefone, '61999990000');
  assert.match(j.texto, /4 parcelas em aberto/);
  assert.match(j.texto, /cláusula 11\.6/);
  assert.equal((await get('vendas', 'v1')).inadimplencia.notificacoes.length, 1);
});

test('rescindir: dentro do prazo é recusado', async () => {
  const r = await req('POST', '/api/vendas/v1/inadimplencia/rescindir', gerente, {});
  assert.equal(r.statusCode, 409);
  assert.match(r.json().erro, /prazo/);
});

test('rescindir: depois do prazo; se o Mercado Pago falhar nada muda', async () => {
  const doc = await get('vendas', 'v1');
  doc.inadimplencia.notificacoes[0] = { ...doc.inadimplencia.notificacoes[0], em: `${dia(-20)}T12:00:00Z`, prazoAte: dia(-5) };
  assert.equal((await req('PUT', '/api/dados/vendas/v1', admin, doc)).statusCode, 200);
  mpFalha = true;
  const f = await req('POST', '/api/vendas/v1/inadimplencia/rescindir', gerente, {});
  mpFalha = false;
  assert.equal(f.statusCode, 502);
  assert.notEqual((await get('vendas', 'v1')).status, 'cancelada');
});

test('rescindir: cancela recorrência, parcelas, pacote e sessões futuras e gera a cobrança do acerto', async () => {
  chamadasMP.length = 0;
  const r = await req('POST', '/api/vendas/v1/inadimplencia/rescindir', gerente, { obs: 'Sem retorno da cliente.' });
  assert.equal(r.statusCode, 200, r.body);
  assert.ok(chamadasMP.some((c) => c.m === 'PUT' && c.u === '/preapproval/pre-9' && c.j.status === 'cancelled'));
  const ac = r.json().rescisao.acerto;
  // 1 sessão feita de 10 (R$100) + 10% de 900 = 190; pago 100 → cliente deve 90
  assert.equal(ac.usado, 100); assert.equal(ac.multa, 90); assert.equal(ac.cobrar, 90);
  const v = await get('vendas', 'v1');
  assert.equal(v.status, 'cancelada'); assert.equal(v.recorrente.status, 'cancelled'); assert.match(v.motivoCancel, /cláusula 11\.5/);
  for (const id of ['p1', 'p2', 'p3', 'p4', 'p9']) assert.equal((await get('pagamentos', id)).status, 'cancelado');
  assert.equal((await get('pagamentos', 'p0')).status, 'validado');
  assert.equal((await get('pacotes', 'k1')).status, 'cancelado');
  assert.equal((await get('agendamentos', 'a2')).status, 'cancelado');
  assert.equal((await get('agendamentos', 'a1')).status, 'realizado');
  const cob = await get('pagamentos', r.json().rescisao.cobrancaId);
  assert.equal(cob.valor, 90); assert.equal(cob.status, 'pendente'); assert.equal(cob.acertoRescisao, true);
  assert.equal((await req('POST', '/api/vendas/v1/inadimplencia/rescindir', gerente, {})).statusCode, 409, 'não rescinde duas vezes');
});

test('notificar: venda com contrato antigo (sem a cláusula) é recusada', async () => {
  await req('PUT', '/api/dados/vendas/v4', admin, { clienteId: 'c1', total: 400, contrato: { status: 'assinado', texto: 'modelo antigo' } });
  for (let i = 1; i <= 4; i++) await req('PUT', `/api/dados/pagamentos/q${i}`, admin, { clienteId: 'c1', vendaId: 'v4', valor: 100, status: 'pendente', vencimento: mes(-i), formaPrevista: 'recorrente' });
  const r = await req('POST', '/api/vendas/v4/inadimplencia/notificar', admin, {});
  assert.equal(r.statusCode, 409);
  assert.match(r.json().erro, /só vale para contratos novos/);
});

test('prévia: mostra a situação e o acerto; perfil sem cobranças não vê', async () => {
  await req('PUT', '/api/dados/vendas/v2', admin, { clienteId: 'c1', total: 500 });
  const r = await req('GET', '/api/vendas/v2/inadimplencia', gerente);
  assert.equal(r.statusCode, 200, r.body);
  assert.equal(r.json().suspensa, false);
  assert.equal(r.json().acerto.manual, true);
});

test('a equipe não consegue inventar notificação pela gravação comum da venda', async () => {
  await req('PUT', '/api/dados/vendas/v3', admin, { clienteId: 'c1', total: 100 });
  const forjada = { inadimplencia: { notificacoes: [{ em: '2026-01-01T12:00:00Z', prazoAte: '2026-01-16' }] } };
  await req('PATCH', '/api/dados/vendas/v3', vendas, forjada);
  await req('PUT', '/api/dados/vendas/v3', vendas, { clienteId: 'c1', total: 100, ...forjada });
  assert.equal((await get('vendas', 'v3')).inadimplencia, undefined);
});
