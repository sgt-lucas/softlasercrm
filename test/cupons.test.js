// Cupons do site: desconto calculado no servidor, limites (total e por CPF), uso só no pagamento,
// bloqueio de quem tenta adivinhar códigos e gravação só pelas rotas próprias.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { lerConfig } from '../server/config.js';
import { criarApp } from '../server/app.js';
import { aplicarCupom, limparCupom, normalizarCodigo, gerarCodigo } from '../server/cupons.js';

const H = { 'x-sl': '1' };
const TOKEN = 'TEST-1234567890123456789012345678901234';
const CPF1 = '529.982.247-25'; const CPF2 = '111.444.777-35'; const CPF3 = '935.411.347-80';
let app, mock, admin;
const pagamentosMP = {}; const prefs = [];
const cookieDe = (res) => { const c = res.headers['set-cookie']; return (Array.isArray(c) ? c : [c]).find((x) => x && x.startsWith('sl_sessao=')).split(';')[0]; };
const req = (method, url, cookie, payload) => app.inject({ method, url, payload, headers: { ...H, ...(cookie ? { cookie } : {}) } });
const pub = (method, url, payload, ip = '10.0.0.1') => app.inject({ method, url, payload, remoteAddress: ip });
const aberto = { aberto: true, ini: '08:00', fim: '20:00' };
const CONFIG = {
  nome: 'Soft Laser', contas: [{ id: 'ct1', nome: 'Mercado Pago', tipo: 'gateway' }],
  profissionais: [{ id: 'm2', nome: 'Ana', funcao: 'aplicadora', ativo: true }], salas: [{ id: 's1', nome: 'Sala 1' }],
  horarios: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((i) => [i, aberto])),
  areas: [{ id: 'a1', nome: 'Axilas', preco: 120, duracao: 15 }, { id: 'a2', nome: 'Buço', preco: 80, duracao: 10 }],
  pacotesModelo: [{ id: 'pm1', nome: 'Axilas 10 sessões', areas: ['a1'], sessoes: 10, precoVista: 900, precoPrazo: 1000, maxParcelas: 10 }],
  site: { whatsapp: '(61) 99999-0000', antecedenciaHoras: 0 },
};
const compra = (cpf, extra = {}) => ({ nome: 'Maria Souza', tel: '61999990001', email: 'maria@ex.com', cpf, nasc: '1990-05-10', aceite: true, itens: [{ tipo: 'pacote', id: 'pm1' }, { tipo: 'area', id: 'a2' }], ...extra });

before(async () => {
  mock = http.createServer((rq, rs) => {
    let corpo = ''; rq.on('data', (c) => { corpo += c; });
    rq.on('end', () => {
      const ok = (o, s = 200) => { rs.writeHead(s, { 'content-type': 'application/json' }); rs.end(JSON.stringify(o)); };
      const u = new URL(rq.url, 'http://x');
      if (u.pathname === '/users/me') return ok({ id: 1, nickname: 'CLINICA' });
      if (u.pathname === '/checkout/preferences') { prefs.push(JSON.parse(corpo)); return ok({ id: `pref-${prefs.length}`, init_point: `https://mp/checkout?pref=${prefs.length}` }, 201); }
      if (u.pathname === '/v1/payments/search') return ok({ results: Object.values(pagamentosMP).filter((p) => p.external_reference === u.searchParams.get('external_reference')) });
      if (u.pathname.startsWith('/v1/payments/')) { const p = pagamentosMP[u.pathname.split('/').pop()]; return p ? ok(p) : ok({ message: 'not found' }, 404); }
      return ok({ message: 'rota desconhecida' }, 404);
    });
  });
  await new Promise((r) => mock.listen(0, '127.0.0.1', r));
  app = await criarApp(lerConfig({ databaseUrl: process.env.TEST_DATABASE_URL || '', dataDir: 'memory://', logger: false, publicUrl: 'https://softlaser.exemplo.com.br', mpBase: `http://127.0.0.1:${mock.address().port}`, codigoInstalacao: '' }));
  admin = cookieDe(await req('POST', '/api/configurar', null, { nome: 'Admin', login: 'admin', senha: 'umaSenhaBoa1' }));
  await req('PUT', '/api/dados/config/clinica', admin, CONFIG);
  await req('PUT', '/api/admin/mercadopago', admin, { token: TOKEN });
});
after(async () => { await app.close(); mock.close(); });

test('cálculo: porcentagem, teto, mínimo, só pacotes e nunca abaixo de R$ 1,00', () => {
  const car = { itens: [{ tipo: 'pacote', valor: 900 }, { tipo: 'area', valor: 80 }] };
  const c = limparCupom({ codigo: 'natal10', tipo: 'pct', valor: 10 }).cupom;
  const r = aplicarCupom(c, car, 'vista', { hoje: '2026-12-07' });
  assert.equal(r.desconto, 98); assert.equal(r.total, 882);
  assert.equal(r.itens.reduce((s, x) => s + x.valor, 0), 882, 'a soma dos itens é o total cobrado');
  assert.equal(r.itens[0].valorTabela, 900);
  assert.equal(aplicarCupom({ ...c, descontoMax: 50 }, car, 'vista').desconto, 50);
  assert.match(aplicarCupom({ ...c, minimo: 2000 }, car, 'vista').erro, /a partir de/);
  const sóPac = aplicarCupom({ ...c, aplicaA: 'pacotes' }, car, 'vista');
  assert.equal(sóPac.desconto, 90); assert.equal(sóPac.itens[1].valor, 80);
  assert.equal(aplicarCupom({ ...c, tipo: 'valor', valor: 5000 }, car, 'vista').total, 1, 'mínimo de R$ 1,00');
  assert.match(aplicarCupom({ ...c, soVista: true }, car, 'parcelado').erro, /à vista/);
  assert.ok(aplicarCupom({ ...c, fim: '2026-12-01' }, car, 'vista', { hoje: '2026-12-07' }).erro, 'vencido');
  assert.ok(aplicarCupom({ ...c, ativo: false }, car, 'vista').erro, 'pausado');
  assert.ok(aplicarCupom({ ...c, limiteTotal: 2 }, car, 'vista', { ocupados: 2 }).erro, 'esgotado');
  assert.match(aplicarCupom(c, car, 'vista', { doCliente: 1 }).erro, /CPF/);
  assert.equal(normalizarCodigo(' natal 10 '), 'NATAL10');
  assert.match(gerarCodigo(), /^[A-HJ-NP-Z2-9]{8}$/);
  assert.ok(limparCupom({ codigo: 'ab', tipo: 'pct', valor: 10 }).erro, 'código curto');
  assert.ok(limparCupom({ codigo: 'ABCD', tipo: 'pct', valor: 95 }).erro, 'porcentagem acima de 90');
});

let cupomId;
test('só a equipe autorizada cria cupons; a coleção não aceita gravação direta', async () => {
  assert.equal((await pub('POST', '/api/cupons', { codigo: 'HACK50', tipo: 'pct', valor: 50 })).statusCode, 403, 'sem o cabeçalho do sistema');
  assert.equal((await app.inject({ method: 'POST', url: '/api/cupons', headers: H, payload: { codigo: 'HACK50', tipo: 'pct', valor: 50 } })).statusCode, 401, 'sem login');
  assert.equal((await req('PUT', '/api/dados/cupons/x1', admin, { codigo: 'HACK50', tipo: 'pct', valor: 90, usos: [] })).statusCode, 403, 'gravação direta bloqueada');
  const r = await req('POST', '/api/cupons', admin, { codigo: 'natal10', tipo: 'pct', valor: 10, limiteTotal: 2, limitePorCliente: 1 });
  assert.equal(r.statusCode, 200, r.body); cupomId = r.json().id;
  assert.equal((await req('POST', '/api/cupons', admin, { codigo: 'NATAL10', tipo: 'valor', valor: 5 })).statusCode, 409, 'código repetido');
  const l = (await req('GET', '/api/cupons', admin)).json();
  assert.equal(l.cupons[0].codigo, 'NATAL10'); assert.equal(l.podeGerir, true);
  assert.equal((await pub('GET', '/api/publico/site')).json().cupons, true, 'o site sabe que há cupom ativo, sem ver os códigos');
  assert.ok(!JSON.stringify((await pub('GET', '/api/publico/site')).json()).includes('NATAL10'));
});

test('"Mostrar no site": só o cupom marcado aparece no site, com mínimo e prazo; pausado, some', async () => {
  const r = await req('POST', '/api/cupons', admin, { codigo: 'estreia15', tipo: 'pct', valor: 15, minimo: 390, fim: '2099-12-31', divulgar: true });
  assert.equal(r.statusCode, 200, r.body); const id = r.json().id;
  const site = (await pub('GET', '/api/publico/site')).json();
  assert.deepEqual(site.cupomSite, { codigo: 'ESTREIA15', tipo: 'pct', valor: 15, minimo: 390, fim: '2099-12-31', soVista: false, aplicaA: 'tudo' });
  assert.ok(!JSON.stringify(site).includes('NATAL10'), 'os cupons não marcados continuam sem aparecer');
  assert.equal((await req('PUT', `/api/cupons/${id}`, admin, { codigo: 'ESTREIA15', tipo: 'pct', valor: 15, minimo: 390, fim: '2099-12-31', divulgar: true, ativo: false })).statusCode, 200);
  assert.equal((await pub('GET', '/api/publico/site')).json().cupomSite, null, 'pausado sai do site');
  assert.equal((await req('DELETE', `/api/cupons/${id}`, admin)).statusCode, 200);
});

test('conferir no carrinho: desconto do servidor; código errado repetido bloqueia o IP', async () => {
  const ok = await pub('POST', '/api/publico/site/cupom', { codigo: 'natal10', itens: [{ tipo: 'pacote', id: 'pm1', valor: 1 }] });
  assert.equal(ok.statusCode, 200, ok.body); assert.equal(ok.json().total, 810);
  for (let i = 0; i < 8; i++) assert.equal((await pub('POST', '/api/publico/site/cupom', { codigo: `ERRADO${i}`, itens: [{ tipo: 'area', id: 'a1' }] }, '10.9.9.9')).statusCode, 400);
  const bloq = await pub('POST', '/api/publico/site/cupom', { codigo: 'NATAL10', itens: [{ tipo: 'area', id: 'a1' }] }, '10.9.9.9');
  assert.equal(bloq.statusCode, 429, 'bloqueado mesmo acertando depois');
  assert.equal((await pub('POST', '/api/publico/site/pedido', compra(CPF1, { cupom: 'NATAL10' }), '10.9.9.9')).statusCode, 429);
});

let pedido1;
test('compra com cupom: o Mercado Pago cobra o valor com desconto e o limite por CPF vale já no pedido', async () => {
  const r = await pub('POST', '/api/publico/site/pedido', compra(CPF1, { cupom: 'natal10' }));
  assert.equal(r.statusCode, 200, r.body);
  const pref = prefs.at(-1);
  assert.equal(pref.items.reduce((s, x) => s + x.unit_price, 0), 882);
  const ped = (await req('GET', '/api/dados', admin)).json().colecoes.pedidosSite.find((p) => p.token === r.json().token);
  pedido1 = ped; assert.equal(ped.desconto, 98); assert.equal(ped.subtotal, 980); assert.equal(ped.cupom.codigo, 'NATAL10');
});

test('mesmo CPF não usa duas vezes; limite total conta quem está aguardando pagamento', async () => {
  const dup = await pub('POST', '/api/publico/site/pedido', compra(CPF1, { cupom: 'NATAL10' }), '10.0.0.2');
  assert.equal(dup.statusCode, 400); assert.match(dup.json().erro, /CPF/);
  assert.equal((await pub('POST', '/api/publico/site/pedido', compra(CPF2, { cupom: 'NATAL10', tel: '61999990002' }), '10.0.0.3')).statusCode, 200);
  const esgot = await pub('POST', '/api/publico/site/pedido', compra(CPF3, { cupom: 'NATAL10', tel: '61999990003' }), '10.0.0.4');
  assert.equal(esgot.statusCode, 400, 'limite de 2: dois pedidos aguardando já ocupam as vagas');
  assert.equal((await req('GET', '/api/cupons', admin)).json().cupons[0].aguardando, 2);
});

test('pagamento aprovado registra quem usou; a venda guarda subtotal, desconto e cupom', async () => {
  pagamentosMP['9001'] = { id: 9001, status: 'approved', external_reference: `site:${pedido1.id}`, transaction_amount: 882, payment_type_id: 'account_money', installments: 1, date_approved: new Date().toISOString() };
  await app.inject({ method: 'POST', url: '/api/webhooks/mercadopago', payload: { type: 'payment', data: { id: '9001' } } });
  await app.inject({ method: 'POST', url: '/api/webhooks/mercadopago', payload: { type: 'payment', data: { id: '9001' } } });
  const c = (await req('GET', '/api/cupons', admin)).json().cupons[0];
  assert.equal(c.usos.length, 1, 'conta uma vez só'); assert.equal(c.usos[0].desconto, 98); assert.equal(c.aguardando, 1);
  const col = (await req('GET', '/api/dados', admin)).json().colecoes;
  const v = col.vendas.find((x) => x.pedidoSiteId === pedido1.id);
  assert.equal(v.subtotal, 980); assert.equal(v.desconto, 98); assert.equal(v.total, 882); assert.equal(v.cupom, 'NATAL10');
  const pk = col.pacotes.filter((p) => p.vendaId === v.id);
  assert.equal(pk.reduce((s, p) => s + p.valor, 0), 882); assert.equal(pk.find((p) => p.modeloId === 'pm1').valorTabela, 900);
  // Depois de usado, o código não muda e o cupom não pode ser apagado.
  assert.equal((await req('PUT', `/api/cupons/${cupomId}`, admin, { ...c, codigo: 'OUTRO10' })).statusCode, 400);
  assert.equal((await req('DELETE', `/api/cupons/${cupomId}`, admin, {})).statusCode, 409);
  assert.equal((await req('PUT', `/api/cupons/${cupomId}`, admin, { ...c, ativo: false })).statusCode, 200, 'pausar pode');
  assert.equal((await pub('POST', '/api/publico/site/cupom', { codigo: 'NATAL10', itens: [{ tipo: 'area', id: 'a1' }] }, '10.0.0.8')).statusCode, 400, 'pausado não vale');
});
