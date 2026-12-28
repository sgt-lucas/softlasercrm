// Trava dos cupons: quem tenta adivinhar códigos espera 15 minutos depois de 8 erros.
// Um cupom CERTO no meio dos palpites não pode reabrir a trava: qualquer pessoa ganha um cupom válido
// no cadastro do site (ou vê um divulgado), e com ele zerava a contagem para seguir chutando sem parar.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { lerConfig } from '../server/config.js';
import { criarApp } from '../server/app.js';
import { criarTrava } from '../server/cupons.js';

const H = { 'x-sl': '1' };
const TOKEN = 'TEST-1234567890123456789012345678901234';
let app, mock, admin;
const cookieDe = (res) => { const c = res.headers['set-cookie']; return (Array.isArray(c) ? c : [c]).find((x) => x && x.startsWith('sl_sessao=')).split(';')[0]; };
const req = (method, url, cookie, payload) => app.inject({ method, url, payload, headers: { ...H, ...(cookie ? { cookie } : {}) } });
const pub = (method, url, payload, ip) => app.inject({ method, url, payload, headers: H, remoteAddress: ip });
const CARRINHO = [{ tipo: 'pacote', id: 'pm1' }];
const tentar = (codigo, ip) => pub('POST', '/api/publico/site/cupom', { codigo, itens: CARRINHO, forma: 'vista' }, ip);
const travou = (r) => r.statusCode === 429 && /cupom/i.test(r.json().erro || '');
const PALPITES = ['NATAL10', 'NATAL20', 'BLACK50', 'AMIGA30', 'PROMO10', 'DESCONTO', 'CORTESIA', 'SOFT10', 'LASER20', 'VERAO15', 'FIM2026', 'CLIENTE', 'SL2026'];

before(async () => {
  mock = http.createServer((rq, rs) => { rq.resume(); rq.on('end', () => { rs.writeHead(rq.url === '/users/me' ? 200 : 404, { 'content-type': 'application/json' }); rs.end(JSON.stringify({ id: 1, nickname: 'CLINICA' })); }); });
  await new Promise((r) => mock.listen(0, '127.0.0.1', r));
  app = await criarApp(lerConfig({ databaseUrl: process.env.TEST_DATABASE_URL || '', dataDir: 'memory://', logger: false, publicUrl: 'https://softlaser.exemplo.com.br', mpBase: `http://127.0.0.1:${mock.address().port}`, codigoInstalacao: '' }));
  admin = cookieDe(await req('POST', '/api/configurar', null, { nome: 'Admin', login: 'admin', senha: 'umaSenhaBoa1' }));
  const aberto = { aberto: true, ini: '08:00', fim: '20:00' };
  await req('PUT', '/api/dados/config/clinica', admin, {
    nome: 'Soft Laser', contas: [{ id: 'ct1', nome: 'MP', tipo: 'gateway' }], salas: [{ id: 's1', nome: 'Sala 1' }],
    profissionais: [{ id: 'v1', nome: 'Vera', funcao: 'vendas', ativo: true }], horarios: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((i) => [i, aberto])),
    areas: [{ id: 'a1', nome: 'Axilas', preco: 120, duracao: 15 }],
    pacotesModelo: [{ id: 'pm1', nome: 'Axilas 10 sessões', areas: ['a1'], sessoes: 10, precoVista: 900, precoPrazo: 1000, maxParcelas: 10 }],
    site: { whatsapp: '(61) 99999-0000' },
  });
  await app.segredos.gravar('mp_token', TOKEN);
  await req('PUT', '/api/promocoes/cadastro', admin, { ativo: true, pct: 15, minimo: 0, dias: 7 });
  await req('POST', '/api/cupons', admin, { codigo: 'VIP50', tipo: 'pct', valor: 50, limiteTotal: 100 });
});
after(async () => { await app.close(); mock.close(); });

test('trava (unidade): um acerto no meio não apaga os erros', () => {
  const t = criarTrava({ max: 8 });
  for (let i = 0; i < 7; i++) t.falhou('1.1.1.1');
  t.acertou('1.1.1.1');
  assert.equal(t.bloqueado('1.1.1.1'), false, 'ainda não chegou a 8 erros');
  t.falhou('1.1.1.1');
  assert.equal(t.bloqueado('1.1.1.1'), true, 'o 8º erro fecha a trava, mesmo com um acerto antes');
});

test('trava (unidade): os erros de um IP não travam outro IP', () => {
  const t = criarTrava({ max: 8 });
  for (let i = 0; i < 8; i++) t.falhou('1.1.1.1');
  assert.equal(t.bloqueado('1.1.1.1'), true);
  assert.equal(t.bloqueado('2.2.2.2'), false);
});

test('palpites seguidos: a trava fecha depois de 8 erros', async () => {
  const r = []; for (const c of PALPITES) r.push(await tentar(c, '203.0.113.10'));
  assert.equal(r.findIndex(travou), 8, 'o 9º palpite já recebe "espere 15 minutos"');
});

test('o cupom grátis do cadastro, intercalado entre os palpites, não reabre a trava', async () => {
  const meu = (await pub('POST', '/api/publico/site/cadastro', { nome: 'Pessoa Teste', tel: '61977770011', aceite: true }, '203.0.113.11')).json().codigo;
  assert.ok(meu, 'cupom do cadastro');
  assert.equal((await tentar(meu, '203.0.113.11')).statusCode, 200, 'o cupom certo continua funcionando');
  const seq = [...PALPITES.slice(0, 7), meu, ...PALPITES.slice(7, 13)];
  const r = []; for (const c of seq) r.push(await tentar(c, '203.0.113.11'));
  assert.ok(r.filter((x, i) => seq[i] !== meu).some(travou), 'a trava fecha mesmo com o acerto no meio');
});

test('com a trava funcionando, um cupom de 50% criado pela clínica não é achado por palpite', async () => {
  const meu = (await pub('POST', '/api/publico/site/cadastro', { nome: 'Pessoa Dois', tel: '61977770012', aceite: true }, '203.0.113.12')).json().codigo;
  const lista = [...PALPITES.slice(0, 7), meu, 'VIP10', 'VIP20', 'VIP30', 'VIP40', 'VIP50'];
  const achados = [];
  for (const c of lista) { const r = await tentar(c, '203.0.113.12'); if (c !== meu && r.statusCode === 200) achados.push(c); }
  assert.deepEqual(achados, [], 'nenhum cupom achado: a trava fechou antes do VIP50');
});

test('a compra também respeita a trava (mesma contagem do conferir cupom)', async () => {
  for (let i = 0; i < 8; i++) await tentar(`ERRADO${i}X`, '203.0.113.13');
  const r = await pub('POST', '/api/publico/site/pedido', { nome: 'Pessoa Tres', tel: '61977770013', email: 'p3@exemplo.com', cpf: '52998224725', nasc: '1990-05-10', aceite: true, itens: CARRINHO, forma: 'vista', cupom: 'VIP50' }, '203.0.113.13');
  assert.equal(r.statusCode, 429, 'travado também na compra');
});
