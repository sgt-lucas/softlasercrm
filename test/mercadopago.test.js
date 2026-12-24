// Testes da integração Mercado Pago com um "Mercado Pago de mentira" local (não acessa a internet).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import { lerConfig } from '../server/config.js';
import { criarApp } from '../server/app.js';
import { avisoAutentico, avisoFormatoAntigo, motivoRecusa, urlAviso, formatoGuardado } from '../server/mercadopago.js';

const H = { 'x-sl': '1' };
let apelidoMP = 'TESTCLINICA';
const TOKEN = 'TEST-1234567890123456789012345678901234';
let app, mock, admin, vendas, aplicadora;
const pagamentosMP = {};
const chamadas = [];

function cookieDe(res) {
  const c = res.headers['set-cookie'];
  return (Array.isArray(c) ? c : [c]).find((x) => x && x.startsWith('sl_sessao=')).split(';')[0];
}
const req = (method, url, cookie, payload) => app.inject({ method, url, payload, headers: { ...H, ...(cookie ? { cookie } : {}) } });

before(async () => {
  mock = http.createServer((rq, rs) => {
    let corpo = '';
    rq.on('data', (c) => { corpo += c; });
    rq.on('end', () => {
      const j = corpo ? JSON.parse(corpo) : null;
      chamadas.push({ m: rq.method, u: rq.url, j, auth: rq.headers.authorization });
      const ok = (o, s = 200) => { rs.writeHead(s, { 'content-type': 'application/json' }); rs.end(JSON.stringify(o)); };
      if (rq.headers.authorization !== `Bearer ${TOKEN}`) return ok({ message: 'invalid token' }, 401);
      const u = new URL(rq.url, 'http://x');
      if (u.pathname === '/users/me') return ok({ id: 1, nickname: apelidoMP });
      if (u.pathname === '/checkout/preferences') return ok({ id: 'pref-1', init_point: 'https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=pref-1' }, 201);
      if (u.pathname === '/v1/payments' && rq.method === 'POST') return ok({ id: 555, status: 'pending', point_of_interaction: { transaction_data: { qr_code: '000201PIX', qr_code_base64: 'iVBOR', ticket_url: 'https://mp/pix/555' } } }, 201);
      if (u.pathname === '/v1/payments/search') {
        const ref = u.searchParams.get('external_reference');
        return ok({ results: Object.values(pagamentosMP).filter((p) => p.external_reference === ref) });
      }
      if (u.pathname.startsWith('/v1/payments/')) {
        const p = pagamentosMP[u.pathname.split('/').pop()];
        return p ? ok(p) : ok({ message: 'not found' }, 404);
      }
      if (u.pathname === '/preapproval') return ok({ id: 'pre-9', init_point: 'https://mp/assinatura/pre-9', status: 'pending' }, 201);
      if (u.pathname.startsWith('/preapproval/')) return ok({ id: 'pre-9', status: 'cancelled' });
      if (u.pathname.startsWith('/authorized_payments/')) return ok({ id: 77, preapproval_id: 'pre-9', payment: { id: 902, status: 'approved' } });
      return ok({ message: 'rota desconhecida' }, 404);
    });
  });
  await new Promise((r) => mock.listen(0, '127.0.0.1', r));
  app = await criarApp(lerConfig({ databaseUrl: process.env.TEST_DATABASE_URL || '', dataDir: 'memory://', logger: false, publicUrl: 'https://crm.exemplo.com', mpBase: `http://127.0.0.1:${mock.address().port}`, codigoInstalacao: '' }));
  admin = cookieDe(await req('POST', '/api/configurar', null, { nome: 'Admin', login: 'admin', senha: 'umaSenhaBoa1' }));
  await req('PUT', '/api/dados/config/clinica', admin, {
    nome: 'Clínica Teste',
    contas: [{ id: 'ct1', nome: 'Mercado Pago', tipo: 'gateway' }],
    profissionais: [{ id: 'm1', nome: 'Vera', funcao: 'vendas', ativo: true }, { id: 'm2', nome: 'Ana', funcao: 'aplicadora', ativo: true }],
  });
  for (const [membroId, login] of [['m1', 'vera'], ['m2', 'ana']]) {
    const c = (await req('POST', '/api/admin/usuarios', admin, { membroId, login })).json();
    const ck = cookieDe(await req('POST', '/api/entrar', null, { login, senha: c.senhaTemporaria }));
    await req('POST', '/api/eu/senha', ck, { atual: c.senhaTemporaria, nova: 'senhaPessoal9' });
    if (login === 'vera') vendas = ck; else aplicadora = ck;
  }
  await req('PUT', '/api/dados/clientes/c1', admin, { nome: 'Joana Silva', email: 'joana@exemplo.com', cpf: '529.982.247-25' });
  await req('PUT', '/api/dados/vendas/v1', admin, { clienteId: 'c1', total: 600 });
  for (const [id, venc] of [['p1', '2026-12-10'], ['p2', '2027-01-10'], ['p3', '2027-02-10']]) {
    await req('PUT', `/api/dados/pagamentos/${id}`, admin, { clienteId: 'c1', vendaId: 'v1', valor: 200, status: 'pendente', vencimento: venc, formaPrevista: 'pix' });
  }
});
after(async () => { await app.close(); mock.close(); });

test('sem credencial a cobrança explica o que falta', async () => {
  const r = await req('POST', '/api/pagamentos/p1/cobrar', vendas, { tipo: 'link' });
  assert.equal(r.statusCode, 409);
  assert.match(r.json().erro, /Access Token/);
});

test('só a administração salva a credencial, que nunca volta para a tela', async () => {
  assert.equal((await req('PUT', '/api/admin/mercadopago', vendas, { token: TOKEN })).statusCode, 403);
  assert.equal((await req('PUT', '/api/admin/mercadopago', admin, { token: 'abc' })).statusCode, 400);
  assert.equal((await req('PUT', '/api/admin/mercadopago', admin, { token: 'TEST-0000000000000000000000000000000000' })).statusCode, 502, 'token recusado pelo MP');
  assert.equal((await req('PUT', '/api/admin/mercadopago', admin, { token: TOKEN, webhookSegredo: 'segredo-aviso' })).statusCode, 200);
  const s = (await req('GET', '/api/admin/mercadopago', admin)).json();
  assert.equal(s.token.configurado, true);
  assert.equal(s.token.final, TOKEN.slice(-4));
  assert.ok(!JSON.stringify(s).includes(TOKEN));
  assert.equal(s.avisoUrl, 'https://crm.exemplo.com/api/webhooks/mercadopago');
  const { rows } = await app.db.query("select valor from segredos where chave = 'mp_token'");
  assert.ok(!rows[0].valor.includes(TOKEN), 'guardado cifrado');
  assert.equal((await req('POST', '/api/admin/mercadopago/testar', admin)).json().conta, 'TESTCLINICA');
});

test('gera link de pagamento e Pix; aplicadora não pode', async () => {
  apelidoMP = 'CLINICA'; // conta real: manda os dados da cliente ao MP
  assert.equal((await req('POST', '/api/pagamentos/p1/cobrar', aplicadora, { tipo: 'link' })).statusCode, 403);
  const l = await req('POST', '/api/pagamentos/p1/cobrar', vendas, { tipo: 'link' });
  assert.equal(l.statusCode, 200);
  assert.match(l.json().cobranca.url, /pref_id=pref-1/);
  const pref = chamadas.find((c) => c.u === '/checkout/preferences').j;
  assert.equal(pref.external_reference, 'pag:p1');
  assert.equal(pref.items[0].unit_price, 200);
  assert.equal(pref.notification_url, 'https://crm.exemplo.com/api/webhooks/mercadopago?source_news=webhooks', 'pede só os avisos assinados');
  const p = await req('POST', '/api/pagamentos/p2/cobrar', vendas, { tipo: 'pix' });
  assert.equal(p.statusCode, 200);
  assert.equal(p.json().cobranca.pixCopiaCola, '000201PIX');
  const pix = chamadas.find((c) => c.u === '/v1/payments' && c.m === 'POST').j;
  assert.equal(pix.payer.identification.number, '52998224725');
  assert.equal(pix.notification_url, 'https://crm.exemplo.com/api/webhooks/mercadopago?source_news=webhooks');
});

test('conta de teste do MP: link sai sem os dados reais da cliente', async () => {
  apelidoMP = 'TESTUSER123';
  chamadas.length = 0;
  await req('PUT', '/api/admin/mercadopago', admin, { token: TOKEN }); // novo token zera o cache
  const l = await req('POST', '/api/pagamentos/p2/cobrar', vendas, { tipo: 'link' });
  assert.equal(l.statusCode, 200);
  const pref = chamadas.find((c) => c.u === '/checkout/preferences').j;
  assert.equal(pref.payer, undefined);
  apelidoMP = 'TESTCLINICA';
});

test('aviso com assinatura errada é recusado; aviso válido dá baixa consultando o MP', async () => {
  pagamentosMP['901'] = { id: 901, status: 'approved', external_reference: 'pag:p1', transaction_amount: 200, payment_type_id: 'pix', date_approved: '2026-12-05T10:00:00-03:00', transaction_details: { net_received_amount: 198.02 } };
  const corpo = { type: 'payment', data: { id: '901' } };
  const ruim = await app.inject({ method: 'POST', url: '/api/webhooks/mercadopago?data.id=901&type=payment', payload: corpo, headers: { 'x-signature': 'ts=1,v1=abc', 'x-request-id': 'r1' } });
  assert.equal(ruim.statusCode, 401);
  const ts = '1764400000';
  const v1 = crypto.createHmac('sha256', 'segredo-aviso').update(`id:901;request-id:r1;ts:${ts};`).digest('hex');
  const ok = await app.inject({ method: 'POST', url: '/api/webhooks/mercadopago?data.id=901&type=payment', payload: corpo, headers: { 'x-signature': `ts=${ts},v1=${v1}`, 'x-request-id': 'r1' } });
  assert.equal(ok.statusCode, 200);
  assert.equal(ok.json().pagamentoId, 'p1');
  const p1 = (await req('GET', '/api/dados', admin)).json().colecoes.pagamentos.find((x) => x.id === 'p1');
  assert.equal(p1.status, 'validado', 'baixa conferida na API do Mercado Pago já entra validada');
  assert.equal(p1.pagoEm, '2026-12-05');
  assert.equal(p1.forma, 'pix');
  assert.equal(p1.contaId, 'ct1');
  assert.equal(p1.taxaGateway, 1.98);
  assert.equal(p1.baixaAutomatica.cobrancaId, '901');
  // Repetir o aviso não muda nada.
  const de_novo = await app.inject({ method: 'POST', url: '/api/webhooks/mercadopago?data.id=901&type=payment', payload: corpo, headers: { 'x-signature': `ts=${ts},v1=${v1}`, 'x-request-id': 'r1' } });
  assert.match(de_novo.json().resultado, /já estava paga/);
  // "Simular notificação" do painel do MP manda um id que não existe: responde 200 sem dar baixa.
  const v2 = crypto.createHmac('sha256', 'segredo-aviso').update(`id:123456;request-id:r2;ts:${ts};`).digest('hex');
  const sim = await app.inject({ method: 'POST', url: '/api/webhooks/mercadopago?data.id=123456&type=payment', payload: { type: 'payment', data: { id: '123456' } }, headers: { 'x-signature': `ts=${ts},v1=${v2}`, 'x-request-id': 'r2' } });
  assert.equal(sim.statusCode, 200);
  assert.match(sim.json().resultado, /não encontrado/);
  // Teste do painel sem data.id na URL: o manifesto vai sem o id.
  const v3 = crypto.createHmac('sha256', 'segredo-aviso').update(`request-id:r3;ts:${ts};`).digest('hex');
  const t = await app.inject({ method: 'POST', url: '/api/webhooks/mercadopago', payload: { action: 'test.created', type: 'test', id: '123456', data: { id: '123456' } }, headers: { 'x-signature': `ts=${ts},v1=${v3}`, 'x-request-id': 'r3' } });
  assert.equal(t.statusCode, 200, t.body);
});

test('aviso no formato antigo (IPN) é ignorado com 200, sem consultar o MP nem dar baixa', async () => {
  // Pagamento aprovado de verdade: se o aviso antigo fosse processado, a parcela p2 baixaria.
  pagamentosMP['960'] = { id: 960, status: 'approved', external_reference: 'pag:p2', transaction_amount: 200, payment_type_id: 'pix', date_approved: '2026-12-06T10:00:00-03:00' };
  chamadas.length = 0;
  // O MP manda x-signature também no formato antigo, mas a chave secreta não serve para conferir.
  const cab = { 'x-signature': `ts=1764400000,v1=${'a'.repeat(64)}`, 'x-request-id': 'r9' };
  for (const [url, payload] of [
    ['/api/webhooks/mercadopago?id=960&topic=payment', { resource: '960', topic: 'payment' }],
    ['/api/webhooks/mercadopago?id=44344824471&topic=merchant_order', { resource: 'https://api.mercadolibre.com/merchant_orders/44344824471', topic: 'merchant_order' }],
    ['/api/webhooks/mercadopago?id=960&topic=payment', undefined],
  ]) {
    const r = await app.inject({ method: 'POST', url, payload, headers: cab });
    assert.equal(r.statusCode, 200, 'com 401 o MP repete o mesmo aviso por dias');
    assert.equal(r.json().ignorado, true);
  }
  assert.equal(chamadas.length, 0, 'não consulta o Mercado Pago por um aviso que não dá para conferir');
  const p2 = (await req('GET', '/api/dados', admin)).json().colecoes.pagamentos.find((x) => x.id === 'p2');
  assert.equal(p2.status, 'pendente');
  const ev = (await req('GET', '/api/admin/integracoes', admin)).json().eventos;
  assert.equal(ev[0].valido, false);
  assert.match(ev[0].resultado, /^ignorado.*formato antigo.*payment/);
  assert.match(ev[1].resultado, /merchant_order/);
  delete pagamentosMP['960'];
});

test('a lista mostra o formato dos avisos já guardados, sem mostrar o conteúdo', async () => {
  // Linhas como as que a versão anterior gravou: corpo inteiro e "assinatura inválida".
  for (const corpo of [{ topic: 'merchant_order', resource: 'https://api.mercadolibre.com/merchant_orders/1' }, { type: 'payment', data: { id: '901' }, segredinho: 'conteudo-do-aviso' }, {}]) {
    await app.db.query("insert into webhook_eventos (provedor, valido, resultado, payload) values ('mercadopago', false, 'assinatura inválida', $1::jsonb)", [JSON.stringify(corpo)]);
  }
  const r = await req('GET', '/api/admin/integracoes', admin);
  assert.deepEqual(r.json().eventos.slice(0, 3).map((e) => e.formato), ['sem conteúdo', 'formato novo, payment', 'formato antigo, merchant_order']);
  assert.match(r.json().eventos[3].formato, /^formato antigo, payment$/, 'o resumo guardado pela versão nova também');
  assert.ok(!r.body.includes('conteudo-do-aviso') && !r.body.includes('merchant_orders/1'));
});

test('quem finge o formato antigo mandando o data.id na URL continua recusado', async () => {
  const cab = { 'x-signature': `ts=1764400000,v1=${'a'.repeat(64)}`, 'x-request-id': 'r9' };
  const r = await app.inject({ method: 'POST', url: '/api/webhooks/mercadopago?data.id=901&type=payment&topic=payment&id=901', payload: { type: 'payment', data: { id: '901' } }, headers: cab });
  assert.equal(r.statusCode, 401);
  const ev = (await req('GET', '/api/admin/integracoes', admin)).json().eventos[0];
  assert.match(ev.resultado, /assinatura secreta/);
  assert.ok(!ev.resultado.includes('segredo-aviso'), 'o registro nunca mostra a chave');
});

test('pagamento pendente não dá baixa; conferência manual acha o pago', async () => {
  pagamentosMP['950'] = { id: 950, status: 'pending', external_reference: 'pag:p2', transaction_amount: 200, payment_type_id: 'pix' };
  let r = (await req('POST', '/api/pagamentos/p2/conferir', vendas)).json();
  assert.equal(r.pago, false);
  pagamentosMP['950'].status = 'approved';
  r = (await req('POST', '/api/pagamentos/p2/conferir', vendas)).json();
  assert.equal(r.pago, true);
  assert.equal(r.pagamentoId, 'p2');
});

test('cobrança recorrente: cria assinatura e cada cobrança cai na parcela em aberto mais antiga', async () => {
  const r = await req('POST', '/api/vendas/v1/recorrente', vendas, {});
  assert.equal(r.statusCode, 200);
  assert.equal(r.json().recorrente.parcelas, 1);
  const pre = chamadas.find((c) => c.u === '/preapproval').j;
  assert.equal(pre.external_reference, 'venda:v1');
  assert.equal(pre.payer_email, 'joana@exemplo.com');
  assert.equal(pre.auto_recurring.transaction_amount, 200);
  assert.equal((await req('POST', '/api/vendas/v1/recorrente', vendas, {})).statusCode, 409, 'não duplica');
  pagamentosMP['902'] = { id: 902, status: 'approved', external_reference: 'venda:v1', transaction_amount: 200, payment_type_id: 'credit_card', date_approved: '2027-02-10T09:00:00-03:00' };
  const a = await app.inject({ method: 'POST', url: '/api/webhooks/mercadopago', payload: { type: 'subscription_authorized_payment', data: { id: '77' } }, headers: {} });
  assert.equal(a.statusCode, 401, 'com segredo configurado, aviso sem assinatura é recusado');
  await req('PUT', '/api/admin/mercadopago', admin, { webhookSegredo: '' });
  const b = await app.inject({ method: 'POST', url: '/api/webhooks/mercadopago', payload: { type: 'subscription_authorized_payment', data: { id: '77' } }, headers: {} });
  assert.equal(b.statusCode, 200);
  assert.equal(b.json().pagamentoId, 'p3');
  const p3 = (await req('GET', '/api/dados', admin)).json().colecoes.pagamentos.find((x) => x.id === 'p3');
  assert.equal(p3.status, 'validado');
  assert.equal(p3.forma, 'credito');
  const c = await req('POST', '/api/vendas/v1/recorrente/cancelar', vendas);
  assert.equal(c.statusCode, 200);
});

test('parcela ou venda de outro canal (Afinz) não é cobrada pelo Mercado Pago', async () => {
  await req('PUT', '/api/dados/vendas/v2', admin, { clienteId: 'c1', total: 300, canal: 'afinz' });
  await req('PUT', '/api/dados/pagamentos/pa1', admin, { clienteId: 'c1', vendaId: 'v2', valor: 300, status: 'pendente', vencimento: '2026-12-20', canal: 'afinz' });
  const r = await req('POST', '/api/pagamentos/pa1/cobrar', vendas, { tipo: 'link' });
  assert.equal(r.statusCode, 409);
  assert.match(r.json().erro, /outro canal/);
  assert.equal((await req('POST', '/api/vendas/v2/recorrente', vendas, {})).statusCode, 409);
  // A baixa manual continua normal.
  assert.equal((await req('PATCH', '/api/dados/pagamentos/pa1', vendas, { status: 'pago', pagoEm: '2026-12-20', comprovante: 'AFZ-123' })).statusCode, 200);
});

test('validação da assinatura do aviso segue o modelo do Mercado Pago', () => {
  const v1 = crypto.createHmac('sha256', 's').update('id:abc123;request-id:req;ts:10;').digest('hex');
  assert.equal(avisoAutentico('s', { 'x-signature': `ts=10,v1=${v1}`, 'x-request-id': 'req' }, 'ABC123'), true);
  assert.equal(avisoAutentico('s', { 'x-signature': `ts=11,v1=${v1}`, 'x-request-id': 'req' }, 'ABC123'), false);
});

test('separa o aviso antigo (IPN) do aviso assinado', () => {
  assert.equal(avisoFormatoAntigo({ id: '1', topic: 'merchant_order' }, {}), true);
  assert.equal(avisoFormatoAntigo({}, { resource: '1', topic: 'payment' }), true);
  assert.equal(avisoFormatoAntigo({ source_news: 'webhooks', 'data.id': '1', type: 'payment' }, { type: 'payment', data: { id: '1' } }), false);
  assert.equal(avisoFormatoAntigo({ 'data.id': '1', topic: 'payment', id: '1' }, {}), false);
  assert.equal(avisoFormatoAntigo({}, { type: 'test', data: { id: '123456' } }), false, 'teste do painel sem data.id na URL');
  assert.equal(avisoFormatoAntigo(undefined, null), false);
});

test('o registro diz se é chave errada, aviso sem assinatura ou aviso sem data.id', () => {
  const cab = { 'x-signature': 'ts=1,v1=abc' };
  assert.match(motivoRecusa({}, '901', 'payment'), /sem assinatura/);
  assert.match(motivoRecusa(cab, '901', 'payment'), /assinatura secreta salva aqui.*diferente.*payment/);
  assert.match(motivoRecusa(cab, undefined, 'test'), /sem data\.id.*test/);
  assert.ok(!/[<>"]/.test(motivoRecusa(cab, '1', '<script>"x"')), 'tipo vindo de fora entra limpo');
});

test('endereço do aviso pede só o formato assinado', () => {
  assert.equal(urlAviso('https://x.com.br'), 'https://x.com.br/api/webhooks/mercadopago?source_news=webhooks');
});

test('formato do aviso guardado', () => {
  assert.equal(formatoGuardado({ tipo: 'payment' }), 'formato novo, payment');
  assert.equal(formatoGuardado({ topico: 'merchant_order' }), 'formato antigo, merchant_order');
  assert.equal(formatoGuardado({}), 'sem conteúdo');
});
