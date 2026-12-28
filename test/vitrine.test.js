// Vitrine do site: um preço só por pacote, mais vendidos primeiro, nota do Google com prazo e os textos do topo.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { lerConfig } from '../server/config.js';
import { criarApp } from '../server/app.js';
import { trocasPrecoUnico, promocaoMaior, vendasPorModelo, ordenarPacotes, ordenarAreas, criarVendidos } from '../server/vitrine.js';
import { notaGoogleValida, NOTA_GOOGLE_DIAS } from '../server/routes/site.js';
import { corrigirSite, FRASE_SITE, PERFIL_GOOGLE, MARCA_SITE } from '../server/correcoes.js';
import { somarDias } from '../server/agenda.js';

const pac = (id, nome, areas, sessoes, vista, prazo = vista, mais = {}) => ({ id, nome, areas, sessoes, precoVista: vista, precoPrazo: prazo, maxParcelas: 5, ...mais });
const MODELOS = [
  pac('coxasF', 'Coxas · Feminino · 10 sessões', ['co'], 10, 799),
  pac('axF', 'Axilas · Feminino · 10 sessões', ['ax'], 10, 299),
  pac('axFpromo', 'Axilas · Feminino · 10 sessões · Promoção', ['ax'], 10, 199, 199, { promocional: true }),
  pac('axM', 'Axilas · Masculino · 10 sessões', ['ax'], 10, 349),
  pac('axF5', 'Axilas · Feminino · 5 sessões', ['ax'], 5, 249),
  pac('mpF', 'Meia Perna · Feminino · 10 sessões', ['mp'], 10, 699),
  pac('mpjF', 'Meia Perna + Joelhos · Feminino · 10 sessões · Promoção', ['mp', 'jo'], 10, 699, 699, { promocional: true }),
  pac('man', 'Axilas · Feminino · 1 sessão · Manutenção', ['ax'], 1, 40),
];

test('um preço só: troca apenas o mesmo pacote (áreas, gênero e sessões) por uma promoção que não custa mais', () => {
  const t = trocasPrecoUnico(MODELOS);
  assert.deepEqual([...t].map(([id, p]) => [id, p.id]), [['axF', 'axFpromo']], 'masculino, 5 sessões e outra área ficam como estão');
  const cara = trocasPrecoUnico([MODELOS[1], { ...MODELOS[2], precoPrazo: 320 }]);
  assert.equal(cara.size, 0, 'promoção mais cara no parcelado não substitui');
  assert.deepEqual(promocaoMaior(MODELOS[5], MODELOS), { id: 'mpjF', areas: ['jo'] }, 'pelo mesmo preço, a promoção leva uma área a mais');
  assert.equal(promocaoMaior(MODELOS[0], MODELOS), null);
});

test('mais vendidos primeiro: conta por código e por nome antigo, e a manutenção de 1 sessão fica por último', () => {
  const ms = MODELOS.map((m) => (m.id === 'mpF' ? { ...m, nomesAntigos: ['Meia  PERNA (Fem) 10 Sessões'] } : m));
  const v = vendasPorModelo(ms, [{ modelo: 'axM', nome: 'x', q: 2 }, { modelo: '', nome: 'meia perna (fem) 10 sessões', q: 5 }, { modelo: 'sumiu', nome: 'Pacote que não existe mais', q: 99 }, { modelo: 'man', nome: '', q: 50 }]);
  assert.deepEqual([v.get('axM'), v.get('mpF'), v.get('man')], [2, 5, 50]);
  const ordem = ordenarPacotes(ms, v).map((m) => m.id);
  assert.deepEqual(ordem.slice(0, 2), ['mpF', 'axM']);
  assert.equal(ordem.at(-1), 'man', 'manutenção não abre a lista, mesmo vendendo muito');
  assert.deepEqual(ordenarPacotes(ms, new Map()).map((m) => m.id).slice(0, 3), ['coxasF', 'axF', 'axFpromo'], 'sem vendas vale a ordem do catálogo');
  assert.deepEqual(ordenarAreas([{ id: 'cara', preco: 99.9 }, { id: 'b', preco: 39.9 }, { id: 'c', preco: 39.9 }], new Map([['cara', 9], ['c', 1]])).map((a) => a.id), ['c', 'b', 'cara'], 'o menor preço anunciado abre a lista');
});

test('se a conta de vendas falhar, o site continua no ar com a ordem do catálogo', async () => {
  let erros = 0; let consultas = 0;
  const v = criarVendidos({ query: async () => { consultas++; throw new Error('banco ocupado'); } }, { aviso: { error: () => { erros++; } } });
  assert.deepEqual((await v()).pacotes, []);
  await v(); await v();
  assert.equal(erros, 1); assert.equal(consultas, 1, 'não insiste a cada visita');
});

test('nota do Google some sozinha quando passa do prazo, sem data ou sem número', () => {
  const s = { notaGoogle: 4.96, avaliacoesGoogle: 13, notaGoogleEm: '2026-12-28' };
  assert.deepEqual(notaGoogleValida(s, '2026-12-28'), { nota: 5, avaliacoes: 13 });
  assert.ok(notaGoogleValida(s, somarDias(s.notaGoogleEm, NOTA_GOOGLE_DIAS)));
  assert.equal(notaGoogleValida(s, somarDias(s.notaGoogleEm, NOTA_GOOGLE_DIAS + 1)), null);
  assert.equal(notaGoogleValida({ ...s, notaGoogleEm: '' }, '2026-12-28'), null);
  assert.equal(notaGoogleValida({ ...s, avaliacoesGoogle: 0 }, '2026-12-28'), null);
  assert.equal(notaGoogleValida({ ...s, notaGoogle: 7 }, '2026-12-28'), null);
});

test('correção do topo: troca só a frase antiga e só preenche a nota que a equipe não preencheu', () => {
  const antiga = 'Depilação a laser com tecnologia de ponta, conforto e acompanhamento profissional em cada sessão.';
  const { config: c } = corrigirSite({ site: { frase: antiga, perfilGoogle: PERFIL_GOOGLE, whatsapp: 'x' } });
  assert.equal(c.site.frase, FRASE_SITE); assert.equal(c.site.notaGoogle, 5); assert.equal(c.site.whatsapp, 'x'); assert.ok(c.correcoes[MARCA_SITE]);
  const { config: d } = corrigirSite({ site: { frase: 'Frase da equipe', perfilGoogle: PERFIL_GOOGLE, notaGoogle: 4.8, avaliacoesGoogle: 20 } });
  assert.equal(d.site.frase, 'Frase da equipe'); assert.equal(d.site.notaGoogle, 4.8);
  assert.equal(corrigirSite({ site: { perfilGoogle: 'https://outro' } }).config.site.notaGoogle, undefined, 'outro perfil: não inventa nota');
});

// ---------- no servidor ----------
let app, admin, config, mock; const prefs = [];
const req = (method, url, cookie, payload) => app.inject({ method, url, payload, headers: { 'x-sl': '1', ...(cookie ? { cookie } : {}) } });
const site = async () => (await app.inject({ method: 'GET', url: '/api/publico/site' })).json();
const gravar = async (mudar) => { config = mudar(structuredClone(config)); const r = await req('PUT', '/api/dados/config/clinica', admin, config); assert.equal(r.statusCode, 200, r.body); };
before(async () => {
  mock = http.createServer((rq, rs) => {
    let corpo = ''; rq.on('data', (c) => { corpo += c; });
    rq.on('end', () => { if (rq.url.startsWith('/checkout/preferences')) prefs.push(JSON.parse(corpo)); rs.writeHead(200, { 'content-type': 'application/json' }); rs.end(JSON.stringify({ id: 1, nickname: 'CLINICA', results: [], init_point: 'https://mp/checkout' })); });
  });
  await new Promise((ok) => mock.listen(0, '127.0.0.1', ok));
  app = await criarApp(lerConfig({ databaseUrl: process.env.TEST_DATABASE_URL || '', dataDir: 'memory://', logger: false, publicUrl: 'https://softlaser.exemplo.com.br', mpBase: `http://127.0.0.1:${mock.address().port}`, codigoInstalacao: '' }));
  const r = await req('POST', '/api/configurar', null, { nome: 'Admin', login: 'admin', senha: 'umaSenhaBoa1' });
  admin = [].concat(r.headers['set-cookie']).find((x) => x.startsWith('sl_sessao=')).split(';')[0];
  config = {
    nome: 'Soft Laser', contas: [{ id: 'ct1', nome: 'Online', tipo: 'gateway' }], profissionais: [], salas: [],
    areas: [{ id: 'ax', nome: 'Axilas', preco: 49.9, duracao: 5 }, { id: 'co', nome: 'Coxas', preco: 99.9, duracao: 15 }, { id: 'mp', nome: 'Meia Perna', preco: 99.9, duracao: 25 }, { id: 'jo', nome: 'Joelhos', preco: 49.9, duracao: 5 }],
    pacotesModelo: MODELOS, site: { whatsapp: '(61) 99999-0000', instagram: '@softlaserclinic_', perfilGoogle: PERFIL_GOOGLE },
  };
  await req('PUT', '/api/dados/config/clinica', admin, config);
  await req('PUT', '/api/admin/mercadopago', admin, { token: 'TEST-1234567890123456789012345678901234' });
  // Vendas inventadas: 3 de "Coxas" e 4 de "Axilas masculino", uma delas cancelada.
  const hoje = new Date().toISOString().slice(0, 10);
  const venda = async (id, modeloId, status = 'ativo') => { const p = await req('PUT', `/api/dados/pacotes/${id}`, admin, { clienteId: 'c1', nome: 'x', modeloId, areas: MODELOS.find((m) => m.id === modeloId).areas, sessoesTotal: 10, valor: 100, status, criadoEm: hoje }); assert.equal(p.statusCode, 200, p.body); };
  for (const i of [1, 2, 3]) await venda(`v${i}`, 'coxasF');
  for (const i of [4, 5]) await venda(`v${i}`, 'axM');
  await venda('v6', 'axM', 'cancelado');
});
after(async () => { await app.close(); mock.close(); });

test('o site recebe a ordem dos mais vendidos, sem número de vendas nem dado de cliente', async () => {
  const c = await site();
  assert.deepEqual(c.pacotes.slice(0, 2).map((p) => p.id), ['coxasF', 'axM']);
  assert.equal(c.pacotes[0].vendido, true, '3 vendas já dão o selo');
  assert.equal(c.pacotes[1].vendido, undefined, '2 vendas (e 1 cancelada) ainda não');
  assert.ok(!/"q":|clienteId|"vendas"/.test(JSON.stringify(c)));
});

test('um preço só por pacote: desligado nada muda; ligado o site mostra e cobra o da promoção', async () => {
  const comprar = async (nome, cpf) => { const r = await app.inject({ method: 'POST', url: '/api/publico/site/pedido', payload: { nome, tel: '61933332222', email: 'preco@ex.com', cpf, nasc: '1990-02-02', itens: [{ tipo: 'pacote', id: 'axF' }], forma: 'vista', aceite: true } }); assert.equal(r.statusCode, 200, r.body); return prefs.at(-1).items[0].unit_price; };
  let c = await site();
  assert.ok(c.pacotes.some((p) => p.id === 'axF')); assert.deepEqual(c.trocas, {}); assert.ok(!c.pacotes.some((p) => p.maior || p.tambemComum));
  assert.equal(await comprar('Preco Desligado', '123.456.789-09'), 299);
  await gravar((x) => ({ ...x, site: { ...x.site, umPrecoPorPacote: true } }));
  c = await site();
  assert.ok(!c.pacotes.some((p) => p.id === 'axF'), 'o de R$ 299 sai da vitrine');
  assert.deepEqual(c.trocas, { axF: 'axFpromo' });
  assert.equal(c.pacotes.find((p) => p.id === 'axFpromo').tambemComum, true, 'a promoção entra também na lista de pacotes');
  assert.deepEqual(c.pacotes.find((p) => p.id === 'mpF').maior, { id: 'mpjF', areas: ['jo'] });
  assert.equal(await comprar('Preco Ligado', '987.654.321-00'), 199, 'carrinho antigo com o pacote que saiu paga o preço que o site mostra');
  assert.equal(config.pacotesModelo.find((m) => m.id === 'axF').precoVista, 299, 'a tabela de preços não muda');
  await gravar((x) => ({ ...x, site: { ...x.site, umPrecoPorPacote: false } }));
});

test('lugares prontos ficam escondidos enquanto estão vazios', async () => {
  const c = await site();
  assert.deepEqual(c.clinicaReal, { foto: '', aparelho: '', textoDor: '' });
  assert.equal(c.google.nota, 0, 'sem data de conferência, sem número');
});
