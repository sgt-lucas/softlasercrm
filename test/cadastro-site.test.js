// "Cadastre-se e ganhe": cupom individual de uso único, lead no CRM com aceite e situação do cupom,
// regras de desconto (mínimo, combos, progressivo), conversão na compra e missão de contato em 24h.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { lerConfig } from '../server/config.js';
import { criarApp } from '../server/app.js';
import { agoraLocal, somarDias } from '../server/agenda.js';

const H = { 'x-sl': '1' };
const TOKEN = 'TEST-1234567890123456789012345678901234';
const CPF1 = '529.982.247-25'; const CPF2 = '111.444.777-35';
let app, mock, admin; const pagamentosMP = {};
const cookieDe = (res) => [res.headers['set-cookie']].flat().find((x) => x?.startsWith('sl_sessao=')).split(';')[0];
const req = (method, url, cookie, payload) => app.inject({ method, url, payload, headers: { ...H, ...(cookie ? { cookie } : {}) } });
let ipN = 0; const ip = () => `10.9.${Math.floor(++ipN / 250)}.${ipN % 250}`;
const pub = (method, url, payload, remoteAddress = ip()) => app.inject({ method, url, payload, remoteAddress });
const cadastrar = (extra = {}, de) => pub('POST', '/api/publico/site/cadastro', { nome: 'Bia Lima', tel: '(61) 98888-0001', aceite: true, ...extra }, de);
const leads = async (tel) => (await app.store.listar('leads')).map((r) => ({ id: r.id, ...r.data })).filter((l) => !tel || String(l.tel).replace(/\D/g, '') === tel);
const cupomDe = async (codigo) => (await req('GET', '/api/cupons', admin)).json().cupons.find((c) => c.codigo === codigo);
const conferir = (codigo, itens, de) => pub('POST', '/api/publico/site/cupom', { codigo, itens, forma: 'vista' }, de);
const comprar = (codigo, extra = {}) => pub('POST', '/api/publico/site/pedido', { nome: 'Bia Lima', tel: '61988880001', email: 'bia@ex.com', cpf: CPF1, nasc: '1990-05-10', aceite: true, itens: [{ tipo: 'pacote', id: 'pm1' }], cupom: codigo, ...extra });
const pagar = async (token) => {
  const p = (await app.store.listar('pedidosSite')).find((x) => x.data.token === token); const id = String(5000 + Object.keys(pagamentosMP).length);
  pagamentosMP[id] = { id: +id, status: 'approved', external_reference: `site:${p.id}`, transaction_amount: p.data.total, payment_method_id: 'pix', payment_type_id: 'bank_transfer', date_approved: new Date().toISOString(), installments: 1 };
  await app.rodadaPedidosSite();
};
const aberto = { aberto: true, ini: '08:00', fim: '20:00' };

before(async () => {
  mock = http.createServer((rq, rs) => {
    rq.resume(); rq.on('end', () => {
      const ok = (o, s = 200) => { rs.writeHead(s, { 'content-type': 'application/json' }); rs.end(JSON.stringify(o)); };
      const u = new URL(rq.url, 'http://x');
      if (u.pathname === '/users/me') return ok({ id: 1, nickname: 'CLINICA' });
      if (u.pathname === '/checkout/preferences') return ok({ id: 'pref', init_point: 'https://mp/x' }, 201);
      if (u.pathname === '/v1/payments/search') return ok({ results: Object.values(pagamentosMP).filter((p) => p.external_reference === u.searchParams.get('external_reference')) });
      return ok({}, 404);
    });
  });
  await new Promise((r) => mock.listen(0, '127.0.0.1', r));
  app = await criarApp(lerConfig({ databaseUrl: process.env.TEST_DATABASE_URL || '', dataDir: 'memory://', logger: false, publicUrl: 'https://softlaser.exemplo.com.br', mpBase: `http://127.0.0.1:${mock.address().port}`, codigoInstalacao: '' }));
  admin = cookieDe(await req('POST', '/api/configurar', null, { nome: 'Admin', login: 'admin', senha: 'umaSenhaBoa1' }));
  await req('PUT', '/api/dados/config/clinica', admin, {
    nome: 'Soft Laser', contas: [{ id: 'ct1', nome: 'MP', tipo: 'gateway' }], salas: [{ id: 's1', nome: 'Sala 1' }],
    profissionais: [{ id: 'v1', nome: 'Vera', funcao: 'vendas', ativo: true }], horarios: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((i) => [i, aberto])),
    areas: [{ id: 'a1', nome: 'Axilas', preco: 120, duracao: 15 }, { id: 'a2', nome: 'Buço', preco: 80, duracao: 10 }],
    pacotesModelo: [
      { id: 'pm1', nome: 'Axilas 10 sessões', areas: ['a1'], sessoes: 10, precoVista: 900, precoPrazo: 1000, maxParcelas: 10 },
      { id: 'pm2', nome: 'Buço 10 sessões', areas: ['a2'], sessoes: 10, precoVista: 400, precoPrazo: 400, maxParcelas: 10, promocional: true },
      { id: 'pm3', nome: 'Buço 5 sessões', areas: ['a2'], sessoes: 5, precoVista: 199, precoPrazo: 199, maxParcelas: 5, promocional: true },
    ], site: { whatsapp: '(61) 99999-0000' },
  });
});
after(async () => { await app.close(); mock.close(); });

test('a oferta só existe com o pagamento online ligado', async () => {
  assert.equal((await pub('GET', '/api/publico/site')).json().cadastro, null);
  assert.equal((await cadastrar()).statusCode, 403);
  await req('PUT', '/api/admin/mercadopago', admin, { token: TOKEN });
  const of = (await pub('GET', '/api/publico/site')).json().cadastro;
  assert.equal(of.pct, 15); assert.equal(of.minimo, 390); assert.equal(of.dias, 7);
});

test('nome, celular e aceite são obrigatórios; campo de robô não gera nada', async () => {
  for (const x of [{ nome: '1' }, { tel: '61 3333-4444' }, { tel: '61999999999' }, { tel: '00988880001' }, { aceite: false }, { aceite: 'sim' }, { empresa: 'x' }]) assert.equal((await cadastrar(x)).statusCode, 400, JSON.stringify(x));
  assert.equal((await leads()).length, 0);
});

let codigo;
test('o cadastro gera o cupom na hora e o lead com origem, data, aceite e situação', async () => {
  const r = await cadastrar({ utm: { source: 'instagram', campaign: 'natal' } });
  assert.equal(r.statusCode, 200, r.body);
  const j = r.json(); codigo = j.codigo; const hoje = agoraLocal().data;
  assert.match(codigo, /^SL15-[A-HJ-NP-Z2-9]{6}$/);
  assert.deepEqual(j, { ok: true, codigo, pct: 15, minimo: 390, fim: somarDias(hoje, 7) });
  const [l] = await leads('61988880001');
  assert.equal(l.origem, 'Cadastro do site'); assert.equal(l.criadoEm, hoje); assert.equal(l.proximoContato, hoje);
  assert.equal(l.campanha, 'natal'); assert.equal(l.cupomSite.codigo, codigo); assert.equal(l.cupomSite.usadoEm, undefined);
  assert.equal(l.consentimentos.marketing.aceito, true); assert.match(l.consentimentos.marketing.texto, /WhatsApp/);
  const c = await cupomDe(codigo);
  assert.equal(c.limiteTotal, 1); assert.equal(c.origem, 'cadastro'); assert.equal(c.leadId, l.id);
  assert.ok(!(await pub('GET', '/api/publico/site')).body.includes(codigo), 'o código não fica público');
});

test('o mesmo WhatsApp recebe o mesmo cupom, sem outro lead, mesmo com cadastros ao mesmo tempo', async () => {
  assert.equal((await cadastrar({ nome: 'Outra', tel: '+55 61 98888-0001' })).json().codigo, codigo);
  const rs = await Promise.all([1, 2, 3].map(() => cadastrar({ tel: '61988880009' })));
  assert.equal(new Set(rs.map((r) => r.json().codigo)).size, 1);
  assert.equal((await leads('61988880001')).length, 1); assert.equal((await leads('61988880009')).length, 1);
});

test('regras: mínimo de R$ 390, pacote promocional e combo valem, progressivo não soma', async () => {
  assert.equal((await conferir(codigo, [{ tipo: 'pacote', id: 'pm2' }])).json().desconto, 60);
  assert.match((await conferir(codigo, [{ tipo: 'pacote', id: 'pm3' }])).json().erro, /a partir de R\$ 390,00/);
  const cb = (await req('POST', '/api/promocoes', admin, { nome: 'Combo Verão', itens: ['pm1', 'pm2'], precoVista: 1000 })).json().id;
  const combo = [{ tipo: 'combo', id: cb }];
  assert.equal((await conferir(codigo, combo)).json().desconto, 150);
  await req('POST', '/api/cupons', admin, { codigo: 'COMUM15', tipo: 'pct', valor: 15, minimo: 390 });
  assert.match((await conferir('COMUM15', combo)).json().erro, /não soma/, 'cupom comum continua fora dos combos');
  await req('PUT', '/api/promocoes/progressivo', admin, { ativo: true, pct: 20 });
  const dois = [{ tipo: 'pacote', id: 'pm1' }, { tipo: 'pacote', id: 'pm2' }];
  for (const c of [codigo, 'COMUM15']) assert.match((await conferir(c, dois)).json().erro, /não soma/);
  await req('PUT', '/api/promocoes/progressivo', admin, { ativo: false });
});

test('uso único: dá para refazer a compra antes de pagar; depois de pago não vale mais e o lead converte', async () => {
  assert.equal((await comprar(codigo)).statusCode, 200);
  assert.equal((await comprar(codigo, { cpf: CPF2, tel: '61977770000', email: 'x@ex.com' })).statusCode, 400, 'outra pessoa não usa um cupom em uso');
  const r = await comprar(codigo); assert.equal(r.statusCode, 200, r.body);
  await pagar(r.json().token);
  const c = await cupomDe(codigo); assert.equal(c.usos.length, 1); assert.equal(c.usos[0].desconto, 135);
  const [l] = await leads('61988880001');
  assert.ok(l.cupomSite.usadoEm); assert.equal(l.etapa, 'convertido'); assert.ok(l.clienteId);
  assert.equal((await comprar(codigo)).statusCode, 400);
  assert.equal((await conferir(codigo, [{ tipo: 'pacote', id: 'pm1' }])).statusCode, 400);
  assert.equal((await cadastrar()).statusCode, 409, 'quem já usou não ganha outro');
});

test('cupom vencido não vale e não gera outro', async () => {
  const c = (await cadastrar({ tel: '61988880002' })).json().codigo; const d = await cupomDe(c);
  await app.store.gravar('cupons', d.id, (a) => ({ ...a, inicio: '2026-01-01', fim: somarDias(agoraLocal().data, -1) }), { usuario: { id: null, nome: 't' } });
  assert.equal((await conferir(c, [{ tipo: 'pacote', id: 'pm1' }])).statusCode, 400);
  assert.equal((await cadastrar({ tel: '61988880002' })).statusCode, 409);
});

test('compra abandonada fica no mesmo lead do cadastro', async () => {
  await cadastrar({ tel: '61988880003' });
  const sid = 'c'.repeat(20);
  await pub('POST', '/api/publico/site/carrinho', { sid, nome: 'Bia Lima', tel: '61988880003', itens: [{ tipo: 'pacote', id: 'pm1' }] });
  const c = (await app.store.listar('carrinhosSite')).find((x) => x.data.sid === sid);
  await app.store.gravar('carrinhosSite', c.id, (a) => ({ ...a, atualizadoEm: new Date(Date.now() - 36e5).toISOString() }), { usuario: { id: null, nome: 't' } });
  await app.rodadaPedidosSite();
  const ls = await leads('61988880003');
  assert.equal(ls.length, 1); assert.equal(ls[0].origem, 'Cadastro do site'); assert.ok(ls[0].carrinho);
});

test('24h sem contato vira missão para vendas; com contato, não', async () => {
  const ontem = new Date(Date.now() - 25 * 36e5).toISOString();
  for (const t of ['61988880004', '61988880005']) {
    await cadastrar({ tel: t }); const [l] = await leads(t);
    await app.store.gravar('leads', l.id, (a) => ({ ...a, cadastroSiteEm: ontem, ...(t.endsWith('5') ? { ultimoContato: agoraLocal().data } : {}) }), { usuario: { id: null, nome: 't' } });
  }
  await req('POST', '/api/missoes/rodar', admin, {}); await req('POST', '/api/missoes/rodar', admin, {});
  const ms = (await app.store.listar('missoes')).filter((m) => m.data.vinculo?.tipo === 'lead');
  assert.equal(ms.length, 1); assert.equal(ms[0].data.vinculo.id, (await leads('61988880004'))[0].id);
});

test('revogar pelo site marca o lead; lead antigo e cupom sem uso são apagados em 180 dias', async () => {
  await pub('POST', '/api/publico/site/solicitacao', { tipo: 'revogar', nome: 'Bia Lima', tel: '61988880004' });
  const [l] = await leads('61988880004'); assert.equal(l.consentimentos.marketing.aceito, false);
  await app.store.gravar('leads', l.id, (a) => ({ ...a, criadoEm: '2020-01-01', cadastroSiteEm: '2020-01-01T10:00:00Z' }), { usuario: { id: null, nome: 't' } });
  await app.rodadaPedidosSite();
  assert.equal((await leads('61988880004')).length, 0); assert.equal(await app.store.obter('cupons', l.cupomSite.id), null);
});

test('limite por rede e desligar pela tela', async () => {
  const de = '10.50.0.1'; const cods = [];
  for (let i = 0; i < 6; i++) cods.push((await cadastrar({ tel: `6197777000${i}` }, de)).statusCode);
  assert.deepEqual(cods, [200, 200, 200, 200, 200, 429]);
  assert.equal((await req('PUT', '/api/promocoes/cadastro', null, { ativo: false, pct: 15, minimo: 390, dias: 7 })).statusCode, 401);
  assert.equal((await req('PUT', '/api/promocoes/cadastro', admin, { ativo: true, pct: 80, minimo: 390, dias: 7 })).statusCode, 400);
  assert.equal((await req('PUT', '/api/promocoes/cadastro', admin, { ativo: false, pct: 15, minimo: 390, dias: 7 })).statusCode, 200);
  assert.equal((await pub('GET', '/api/publico/site')).json().cadastro, null);
  assert.equal((await cadastrar({ tel: '61988880077' })).statusCode, 403);
  assert.equal((await req('DELETE', '/api/promocoes/cadastro', admin)).statusCode, 404);
});
