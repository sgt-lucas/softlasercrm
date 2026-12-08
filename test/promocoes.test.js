// Promoções do site: desconto progressivo (mais de um pacote de 10 sessões), pacotes promocionais
// (combos), "a partir de" das avulsas e pacote vitalício fora do site. Preço sempre do servidor.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { lerConfig } from '../server/config.js';
import { criarApp } from '../server/app.js';
import { aplicarProgressivo, limparCombo, limparProgressivo } from '../server/promocoes.js';

const H = { 'x-sl': '1' };
const TOKEN = 'TEST-1234567890123456789012345678901234';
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
  pacotesModelo: [
    { id: 'pm1', nome: 'Axilas 10 sessões', areas: ['a1'], sessoes: 10, precoVista: 900, precoPrazo: 1000, maxParcelas: 10 },
    { id: 'pm2', nome: 'Buço 10 sessões', areas: ['a2'], sessoes: 10, precoVista: 600, precoPrazo: 700, maxParcelas: 10 },
    { id: 'pm3', nome: 'Buço 5 sessões', areas: ['a2'], sessoes: 5, precoVista: 350, precoPrazo: 350, maxParcelas: 5 },
    { id: 'pmv', nome: 'Axilas vitalício', areas: ['a1'], sessoes: 1, precoVista: 3000, vitalicio: true },
  ],
  site: { whatsapp: '(61) 99999-0000', antecedenciaHoras: 0 },
};
const compra = (itens, extra = {}) => ({ nome: 'Maria Souza', tel: '61999990001', email: 'maria@ex.com', cpf: '529.982.247-25', nasc: '1990-05-10', aceite: true, itens, ...extra });
const dados = async () => (await req('GET', '/api/dados', admin)).json().colecoes;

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

test('cálculo do progressivo e validação', () => {
  const prog = limparProgressivo({ ativo: true, pct: 10 }).progressivo;
  assert.deepEqual(prog, { ativo: true, pct: 10, minPacotes: 2, minSessoes: 10 });
  const itens = [{ tipo: 'pacote', sessoes: 10, valor: 900 }, { tipo: 'pacote', sessoes: 5, valor: 350 }, { tipo: 'area', sessoes: 1, valor: 80 }];
  assert.equal(aplicarProgressivo(prog, itens).desconto, 0, 'só um pacote de 10');
  const r = aplicarProgressivo(prog, [...itens, { tipo: 'pacote', sessoes: 10, valor: 600 }]);
  assert.equal(r.desconto, 150); assert.equal(r.itens[0].valor, 810); assert.equal(r.itens[0].valorTabela, 900); assert.equal(r.itens[1].valor, 350);
  assert.ok(limparProgressivo({ ativo: true, pct: 80 }).erro);
  assert.ok(!limparCombo({ nome: 'Combo', itens: ['pm1'], precoVista: 100 }, CONFIG.pacotesModelo).erro, 'promoção com 1 pacote é aceita');
  assert.ok(limparCombo({ nome: 'Combo', itens: [], precoVista: 100 }, CONFIG.pacotesModelo).erro, 'promoção sem pacote');
});

test('catálogo público: "a partir de 39,90", vitalício fora do site, progressivo e combo só quando ligados', async () => {
  let d = (await pub('GET', '/api/publico/site')).json();
  assert.equal(d.avulsaAPartirDe, 39.9);
  assert.ok(!d.pacotes.some((p) => p.id === 'pmv'), 'vitalício só se vende na clínica');
  assert.equal(d.progressivo, null); assert.deepEqual(d.combos, []);
  assert.equal((await req('PUT', '/api/dados/promocoes/progressivo', admin, { ativo: true, pct: 90 })).statusCode, 403, 'gravação direta bloqueada');
  assert.equal((await pub('PUT', '/api/promocoes/progressivo', { ativo: true, pct: 10 })).statusCode, 403);
  assert.equal((await req('PUT', '/api/promocoes/progressivo', admin, { ativo: true, pct: 10 })).statusCode, 200);
  const c = await req('POST', '/api/promocoes', admin, { nome: 'Combo Black Friday', selo: 'Black Friday', itens: ['pm1', 'pm2'], precoVista: 1200, precoPrazo: 1400, maxParcelas: 10 });
  assert.equal(c.statusCode, 200, c.body);
  await req('POST', '/api/promocoes', admin, { nome: 'Combo encerrado', itens: ['pm1', 'pm3'], precoVista: 1000, inicio: '2026-01-01', fim: '2026-01-31' });
  d = (await pub('GET', '/api/publico/site')).json();
  assert.deepEqual(d.progressivo, { pct: 10, minPacotes: 2, minSessoes: 10 });
  assert.equal(d.combos.length, 1, 'combo fora do período não aparece');
  assert.equal(d.combos[0].economia, 300);
  const html = (await app.inject({ method: 'GET', url: '/' })).body;
  assert.match(html, /a partir de<b>R\$\s?39,90/);
});

test('compra com dois pacotes de 10: desconto progressivo cobrado e guardado na venda', async () => {
  const r = await pub('POST', '/api/publico/site/pedido', compra([{ tipo: 'pacote', id: 'pm1' }, { tipo: 'pacote', id: 'pm2' }, { tipo: 'area', id: 'a2' }]));
  assert.equal(r.statusCode, 200, r.body);
  assert.equal(prefs.at(-1).items.reduce((s, x) => s + x.unit_price, 0), 1430, '810 + 540 + 80');
  const ped = (await dados()).pedidosSite.find((p) => p.token === r.json().token);
  assert.equal(ped.subtotal, 1580); assert.equal(ped.desconto, 150);
  // Cupom não soma com o progressivo: só a avulsa poderia ganhar o cupom.
  await req('POST', '/api/cupons', admin, { codigo: 'SOPACOTE', tipo: 'pct', valor: 10, aplicaA: 'pacotes', limitePorCliente: 0 });
  const cp = await pub('POST', '/api/publico/site/cupom', { codigo: 'SOPACOTE', itens: [{ tipo: 'pacote', id: 'pm1' }, { tipo: 'pacote', id: 'pm2' }] }, '10.0.0.7');
  assert.equal(cp.statusCode, 400); assert.match(cp.json().erro, /não soma/);
});

test('compra de pacote promocional: cada pacote do combo vira um pacote da cliente, com o preço repartido', async () => {
  const cb = (await pub('GET', '/api/publico/site')).json().combos[0];
  const r = await pub('POST', '/api/publico/site/pedido', compra([{ tipo: 'combo', id: cb.id }], { cpf: '111.444.777-35', tel: '61999990002' }), '10.0.0.3');
  assert.equal(r.statusCode, 200, r.body);
  assert.equal(prefs.at(-1).items.reduce((s, x) => s + x.unit_price, 0), 1200);
  const ped = (await dados()).pedidosSite.find((p) => p.token === r.json().token);
  assert.equal(ped.itens.length, 2); assert.equal(ped.subtotal, 1500); assert.equal(ped.desconto, 300);
  pagamentosMP['7001'] = { id: 7001, status: 'approved', external_reference: `site:${ped.id}`, transaction_amount: 1200, payment_type_id: 'account_money', installments: 1, date_approved: new Date().toISOString() };
  await app.inject({ method: 'POST', url: '/api/webhooks/mercadopago', payload: { type: 'payment', data: { id: '7001' } } });
  const col = await dados();
  const v = col.vendas.find((x) => x.pedidoSiteId === ped.id);
  assert.equal(v.total, 1200); assert.match(v.obs, /Combo Black Friday/);
  const pk = col.pacotes.filter((p) => p.vendaId === v.id);
  assert.equal(pk.length, 2); assert.equal(Math.round(pk.reduce((s, p) => s + p.valor, 0) * 100) / 100, 1200);
  assert.ok(pk.every((p) => p.comboNome === 'Combo Black Friday'));
});

test('pacote vitalício: portal da cliente mostra sessões ilimitadas, uma marcada por vez', async () => {
  await req('PUT', '/api/dados/clientes/cV', admin, { nome: 'Vera Vital', tel: '(61) 98888-7777', cpf: '93541134780', nasc: '1985-01-01' });
  await req('PUT', '/api/dados/pacotes/pV', admin, { clienteId: 'cV', areas: ['a1'], sessoes: 1, valor: 3000, vitalicio: true, validade: '', nome: 'Axilas vitalício', status: 'ativo', jaRealizadas: 4, jaRealizadasArea: { a1: 2 } });
  const r = await app.resumoCliente('cV');
  assert.equal(r.pacotes.length, 1);
  assert.equal(r.pacotes[0].vitalicio, true); assert.equal(r.pacotes[0].feitas, 6, 'conta as feitas antes, com e sem área'); assert.equal(r.pacotes[0].disponiveis, 1); assert.equal(r.pacotes[0].vencido, false);
});
