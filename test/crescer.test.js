// Vender mais (dez/2026): vale-presente (balcão e site), e-mails para as clientes (régua, desligada por padrão)
// e anúncios x vendas (importação do gasto da Meta, só leitura).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { lerConfig } from '../server/config.js';
import { criarApp } from '../server/app.js';
import { valorValido, confVale, gerarCodigoVale, situacaoVale } from '../server/vales.js';
import { confRegua } from '../server/regua.js';

const H = { 'x-sl': '1' };
const TOKEN = 'TEST-1234567890123456789012345678901234';
let app, mock, admin, ana;
const pagamentosMP = {}; const prefs = []; const graph = []; const emails = [];
const cookieDe = (res) => { const c = res.headers['set-cookie']; return (Array.isArray(c) ? c : [c]).find((x) => x && x.startsWith('sl_sessao=')).split(';')[0]; };
const req = (method, url, cookie, payload) => app.inject({ method, url, payload, headers: { ...H, ...(cookie ? { cookie } : {}) } });
const pub = (method, url, payload, ip = '10.0.0.1') => app.inject({ method, url, payload, remoteAddress: ip });
let ipN = 0;
const rodar = async () => (await app.inject({ method: 'POST', url: '/api/admin/regua/rodar', headers: { ...H, cookie: admin }, remoteAddress: `10.7.0.${++ipN}` })).json();
const dados = async () => (await req('GET', '/api/dados', admin)).json().colecoes;
const hojeBR = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
const somar = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const aberto = { aberto: true, ini: '08:00', fim: '20:00' };
const CONFIG = {
  nome: 'Soft Laser', contas: [{ id: 'ct1', nome: 'Mercado Pago', tipo: 'gateway' }],
  profissionais: [{ id: 'm2', nome: 'Ana Aplicadora', funcao: 'aplicadora', ativo: true }], salas: [{ id: 's1', nome: 'Sala 1' }],
  horarios: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((i) => [i, aberto])),
  areas: [{ id: 'a1', nome: 'Axilas', preco: 120, duracao: 15 }],
  pacotesModelo: [{ id: 'pm1', nome: 'Axilas 10 sessões', areas: ['a1'], sessoes: 10, precoVista: 900, precoPrazo: 1000, maxParcelas: 10 }],
  site: { whatsapp: '(61) 99999-0000', antecedenciaHoras: 0 },
};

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
      if (u.pathname.includes('/act_')) {
        graph.push({ url: u, auth: rq.headers.authorization, metodo: rq.method });
        if (rq.headers.authorization !== 'Bearer TOKEN_ADS_OK') return ok({ error: { code: 190, message: 'invalid' } }, 400);
        return ok({ data: [{ campaign_name: 'Natal Axilas', spend: '300.50', impressions: '10000', clicks: '250' }, { campaign_name: 'Parada', spend: '0', impressions: '0', clicks: '0' }, { campaign_name: 'Remarketing', spend: '99.5', impressions: '3000', clicks: '80' }] });
      }
      return ok({ message: 'rota desconhecida' }, 404);
    });
  });
  await new Promise((r) => mock.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${mock.address().port}`;
  const cfg = lerConfig({ databaseUrl: process.env.TEST_DATABASE_URL || '', dataDir: 'memory://', logger: false, publicUrl: 'https://softlaser.exemplo.com.br', mpBase: base, graphBase: base, codigoInstalacao: '' });
  cfg.emailTransporte = { sendMail: async (m) => { emails.push(m); return { messageId: 'x' }; } };
  app = await criarApp(cfg);
  admin = cookieDe(await req('POST', '/api/configurar', null, { nome: 'Admin', login: 'admin', senha: 'umaSenhaBoa1' }));
  await req('PUT', '/api/dados/config/clinica', admin, CONFIG);
  await req('PUT', '/api/admin/mercadopago', admin, { token: TOKEN });
  const c = (await req('POST', '/api/admin/usuarios', admin, { membroId: 'm2', login: 'ana' })).json();
  ana = cookieDe(await req('POST', '/api/entrar', null, { login: 'ana', senha: c.senhaTemporaria }));
  assert.equal((await req('POST', '/api/eu/senha', ana, { atual: c.senhaTemporaria, nova: 'senhaPessoal9' })).statusCode, 200);
});
after(async () => { await app.close(); mock.close(); });

/* ---------------- vale-presente ---------------- */
test('vale: regras de valor, código e situação', () => {
  const c = confVale({ valores: '100, 150, abc, 99999', livre: true, minimo: 50, maximo: 2000 });
  assert.deepEqual(c.valores, [100, 150]);
  assert.equal(valorValido(c, 150), 150);
  assert.equal(valorValido(c, 75), 75, 'valor livre dentro da faixa');
  assert.equal(valorValido(c, 30), null, 'abaixo do mínimo');
  assert.equal(valorValido(c, 75.5), null, 'livre só inteiro');
  assert.equal(valorValido({ ...c, livre: false }, 75), null, 'sem valor livre');
  assert.match(gerarCodigoVale(), /^[A-HJ-NP-Z2-9]{8}$/);
  assert.equal(situacaoVale({ status: 'ativo', validade: '2026-01-01' }, '2026-02-01'), 'vencido');
  assert.equal(situacaoVale({ status: 'ativo', validade: '' }, '2030-01-01'), 'ativo', 'sem prazo');
});

let vale1;
test('vale no balcão: lança a entrada no caixa; aplicadora não vende; gravação direta bloqueada', async () => {
  assert.equal((await req('POST', '/api/vales', ana, { valor: 200, compradorNome: 'Maria Souza', forma: 'pix' })).statusCode, 403, 'aplicadora');
  assert.equal((await req('POST', '/api/vales', admin, { valor: 5, compradorNome: 'Maria Souza', forma: 'pix' })).statusCode, 400, 'valor baixo');
  assert.equal((await req('POST', '/api/vales', admin, { valor: 200, compradorNome: 'Maria', forma: 'pix' })).statusCode, 400, 'nome incompleto');
  assert.equal((await req('PUT', '/api/dados/valesPresente/x1', admin, { codigo: 'AAAAAAAA', valor: 9999, status: 'ativo' })).statusCode, 403, 'só pelas rotas');
  const r = await req('POST', '/api/vales', admin, { valor: 200, compradorNome: 'Maria Souza', compradorTel: '61999990001', forma: 'pix', paraNome: 'Joana Lima', mensagem: 'Feliz Natal <b>!</b>', contaId: 'ct1' });
  assert.equal(r.statusCode, 200, r.body);
  vale1 = r.json();
  const d = await dados();
  const v = d.valesPresente.find((x) => x.id === vale1.id);
  assert.equal(v.valor, 200); assert.equal(v.status, 'ativo'); assert.equal(v.para.nome, 'Joana Lima');
  assert.ok(v.validade > somar(hojeBR(), 360) && v.validade < somar(hojeBR(), 370), '12 meses de validade');
  const rc = d.receitas.find((x) => x.valeId === vale1.id);
  assert.ok(rc, 'entrada no caixa'); assert.equal(rc.valor, 200); assert.equal(rc.categoria, 'Vale-presente');
  // página pública do vale: sem índice, escapa o texto
  const pg = await pub('GET', `/vale/${vale1.token}`);
  assert.equal(pg.statusCode, 200); assert.match(pg.headers['x-robots-tag'], /noindex/);
  assert.ok(pg.body.includes('Joana Lima')); assert.ok(!pg.body.includes('<b>!</b>'), 'mensagem escapada');
  assert.equal((await pub('GET', '/vale/naoexiste123456789012')).statusCode, 404);
});

test('usar o vale: vira crédito da cliente, uma vez só; cancelar só antes do uso', async () => {
  await req('PUT', '/api/dados/clientes/cj1', admin, { nome: 'Joana Lima', tel: '61988887777' });
  assert.equal((await req('POST', `/api/vales/${vale1.id}/resgatar`, ana, { clienteId: 'cj1' })).statusCode, 403, 'aplicadora não registra uso');
  assert.equal((await req('POST', `/api/vales/${vale1.id}/resgatar`, admin, { clienteId: 'naoexiste' })).statusCode, 400);
  const r = await req('POST', `/api/vales/${vale1.id}/resgatar`, admin, { clienteId: 'cj1' });
  assert.equal(r.statusCode, 200, r.body); assert.equal(r.json().valor, 200);
  const again = await req('POST', `/api/vales/${vale1.id}/resgatar`, admin, { clienteId: 'cj1' });
  assert.equal(again.statusCode, 409); assert.match(again.json().erro, /já foi usado/);
  const d = await dados();
  const cr = d.creditos.filter((x) => x.valeId === vale1.id);
  assert.equal(cr.length, 1); assert.equal(cr[0].tipo, 'vale'); assert.equal(cr[0].clienteId, 'cj1'); assert.equal(cr[0].valor, 200);
  assert.equal((await req('POST', `/api/vales/${vale1.id}/cancelar`, admin, { motivo: 'teste' })).statusCode, 409, 'usado não cancela');
  const v2 = (await req('POST', '/api/vales', admin, { valor: 100, compradorNome: 'Paula Reis', forma: 'dinheiro' })).json();
  assert.equal((await req('POST', `/api/vales/${v2.id}/cancelar`, admin, {})).statusCode, 400, 'sem motivo');
  assert.equal((await req('POST', `/api/vales/${v2.id}/cancelar`, admin, { motivo: 'devolvido' })).statusCode, 200);
  assert.equal((await req('POST', `/api/vales/${v2.id}/resgatar`, admin, { clienteId: 'cj1' })).statusCode, 409, 'cancelado não usa');
  const v3 = (await req('POST', '/api/vales', admin, { valor: 100, compradorNome: 'Paula Reis', forma: 'dinheiro' })).json();
  assert.equal((await req('POST', `/api/vales/${v3.id}/validade`, admin, { validade: '2020-01-01' })).statusCode, 200);
  const venc = await req('POST', `/api/vales/${v3.id}/resgatar`, admin, { clienteId: 'cj1' });
  assert.equal(venc.statusCode, 409); assert.match(venc.json().erro, /validade/);
});

test('vale pelo site: aparece no site, cobra no Mercado Pago (1x) e só ativa com o pagamento aprovado', async () => {
  const site = (await pub('GET', '/api/publico/site')).json();
  assert.ok(site.vale, 'seção do vale no site'); assert.deepEqual(site.vale.valores, [100, 150, 200, 300]);
  const compra = { valor: 150, nome: 'Carla Dias', tel: '61977776666', email: 'carla@ex.com', cpf: '529.982.247-25', nasc: '1990-05-10', para: 'Bia Dias', mensagem: 'Parabéns!', aceite: true };
  assert.equal((await pub('POST', '/api/publico/site/vale', { ...compra, valor: 151.5 }, '10.1.0.1')).statusCode, 400, 'valor quebrado');
  assert.equal((await pub('POST', '/api/publico/site/vale', { ...compra, para: '' }, '10.1.0.2')).statusCode, 400, 'sem presenteada');
  assert.equal((await pub('POST', '/api/publico/site/vale', { ...compra, aceite: false }, '10.1.0.3')).statusCode, 400, 'sem aceite');
  const r = await pub('POST', '/api/publico/site/vale', compra, '10.1.0.4');
  assert.equal(r.statusCode, 200, r.body);
  const pref = prefs.at(-1);
  assert.equal(pref.items.length, 1); assert.equal(pref.items[0].unit_price, 150); assert.equal(pref.payment_methods.installments, 1);
  let d = await dados();
  const ped = d.pedidosSite.find((p) => p.token === r.json().token);
  assert.equal(ped.tipo, 'vale');
  assert.equal(d.valesPresente.filter((v) => v.pedidoId === ped.id).length, 0, 'nada antes do pagamento');
  pagamentosMP['7001'] = { id: 7001, status: 'approved', external_reference: `site:${ped.id}`, transaction_amount: 150, payment_type_id: 'credit_card', installments: 1, date_approved: new Date().toISOString() };
  await app.inject({ method: 'POST', url: '/api/webhooks/mercadopago', payload: { type: 'payment', data: { id: '7001' } } });
  await app.inject({ method: 'POST', url: '/api/webhooks/mercadopago', payload: { type: 'payment', data: { id: '7001' } } });
  d = await dados();
  const vs = d.valesPresente.filter((v) => v.pedidoId === ped.id);
  assert.equal(vs.length, 1, 'um vale só, mesmo com aviso repetido');
  assert.equal(vs[0].valor, 150); assert.equal(vs[0].origem, 'site'); assert.equal(vs[0].para.nome, 'Bia Dias');
  assert.equal(d.pedidosSite.find((p) => p.id === ped.id).status, 'pago');
  assert.equal(d.pacotes.filter((p) => p.pedidoId === ped.id).length, 0, 'vale não cria pacote');
  assert.equal(d.receitas.filter((x) => x.valeId === vs[0].id).length, 1, 'entrada no caixa');
  const pg = (await pub('GET', `/api/publico/site/pedido/${ped.token}`, null, '10.1.0.5')).json();
  assert.equal(pg.tipo, 'vale'); assert.ok(pg.vale.codigo); assert.match(pg.vale.link, /^\/vale\//);
  // desligado no site
  assert.equal((await req('PUT', '/api/vales/config', ana, { site: false })).statusCode, 403);
  assert.equal((await req('PUT', '/api/vales/config', admin, { site: false, valores: '100,200', livre: true, minimo: 50, maximo: 1000, validadeMeses: 6 })).statusCode, 200);
  assert.equal((await pub('GET', '/api/publico/site')).json().vale, null);
  assert.equal((await pub('POST', '/api/publico/site/vale', compra, '10.1.0.6')).statusCode, 403);
});

/* ---------------- e-mails para as clientes ---------------- */
test('régua: tudo desligado por padrão e só a administração mexe', async () => {
  const c = confRegua(undefined);
  assert.equal(c.ativo, false);
  for (const k of ['lembrete', 'avaliacao', 'acabando', 'aniversario', 'inativas']) assert.equal(c[k].ativo, false, k);
  assert.equal((await req('GET', '/api/admin/regua', ana)).statusCode, 403);
  const g = (await req('GET', '/api/admin/regua', admin)).json();
  assert.equal(g.ativo, false); assert.equal(g.emailLigado, false);
  const r = (await rodar());
  assert.equal(r.enviados, 0); assert.equal(r.motivo, 'desligado');
});

test('régua ligada: lembrete sai uma vez; botões confirmam, pedem remarcar e tiram das promoções', async () => {
  const amanha = somar(hojeBR(), 1);
  await req('PUT', '/api/dados/clientes/cr1', admin, { nome: 'Rita Alves', tel: '61966665555', email: 'rita@ex.com', aniversario: '' });
  await req('PUT', '/api/dados/clientes/cr2', admin, { nome: 'Sem Email', tel: '61966665554' });
  await req('PUT', '/api/dados/agendamentos/ag1', admin, { clienteId: 'cr1', data: amanha, hora: '10:00', status: 'agendado', areas: ['a1'], duracao: 15 });
  await req('PUT', '/api/dados/agendamentos/ag2', admin, { clienteId: 'cr2', data: amanha, hora: '11:00', status: 'agendado', areas: ['a1'], duracao: 15 });
  await req('POST', '/api/admin/email', admin, { ativo: true, remetente: 'naoresponda@clinica.com', senhaSmtp: 'segredo' });
  // e-mail ligado, mas a régua não: nada sai
  emails.length = 0;
  assert.equal((await rodar()).enviados, 0);
  assert.equal(emails.length, 0);
  const prev = (await req('GET', '/api/admin/regua', admin)).json();
  assert.equal(prev.previa.lembrete.total, 1, 'só quem tem e-mail');
  assert.equal((await req('POST', '/api/admin/regua', admin, { ativo: true, hora: '09:00', limiteDia: 300, lembrete: { ativo: true } })).statusCode, 200);
  assert.equal((await rodar()).enviados, 1);
  assert.equal((await rodar()).enviados, 0, 'não repete');
  assert.equal(emails.length, 1); assert.match(JSON.stringify(emails[0].to), /rita@ex\.com/);
  const links = [...String(emails[0].html).matchAll(/https:\/\/softlaser\.exemplo\.com\.br\/c\/([A-Za-z0-9_.-]+)/g)].map((m) => m[1]);
  assert.ok(links.length >= 2, 'botões confirmar e remarcar');
  const [conf, rem] = links;
  // GET só mostra o botão (antivírus que abre o link não confirma nada)
  assert.equal((await pub('GET', `/c/${conf}`)).statusCode, 200);
  assert.equal((await dados()).agendamentos.find((a) => a.id === 'ag1').status, 'agendado');
  const pc = await app.inject({ method: 'POST', url: `/c/${conf}`, payload: 'x=1', headers: { 'content-type': 'application/x-www-form-urlencoded' } });
  assert.equal(pc.statusCode, 200, pc.body);
  assert.equal((await dados()).agendamentos.find((a) => a.id === 'ag1').status, 'confirmado');
  await app.inject({ method: 'POST', url: `/c/${rem}`, payload: 'x=1', headers: { 'content-type': 'application/x-www-form-urlencoded' } });
  assert.ok((await dados()).agendamentos.find((a) => a.id === 'ag1').pediuRemarcar);
  // link adulterado
  const falso = `${conf.split('.')[0]}.${'A'.repeat(32)}`;
  assert.equal((await app.inject({ method: 'POST', url: `/c/${falso}`, payload: 'x=1', headers: { 'content-type': 'application/x-www-form-urlencoded' } })).statusCode, 410);
  // descadastro das promoções (link no fim do e-mail de aniversário)
  await req('PATCH', '/api/dados/clientes/cr1', admin, { nasc: `1990-${hojeBR().slice(5)}` });
  await req('POST', '/api/admin/regua', admin, { ativo: true, hora: '09:00', limiteDia: 300, aniversario: { ativo: true, cupom: 'NIVER10' } });
  emails.length = 0;
  assert.equal((await rodar()).enviados, 1);
  assert.match(emails[0].html, /NIVER10/);
  const sair = String(emails[0].html).match(/\/c\/([A-Za-z0-9_.-]+)"[^>]*>Clique aqui/)[1];
  await app.inject({ method: 'POST', url: `/c/${sair}`, payload: 'x=1', headers: { 'content-type': 'application/x-www-form-urlencoded' } });
  const cli = (await dados()).clientes.find((x) => x.id === 'cr1');
  assert.equal(cli.tags.semPromo, true); assert.equal(cli.consentimentos.marketing.aceito, false);
  assert.equal((await req('GET', '/api/admin/regua', admin)).json().previa.aniversario.total, 0, 'saiu da lista de promoções');
  // exemplo e teste
  const ex = await req('GET', '/api/admin/regua/exemplo/aniversario', admin);
  assert.equal(ex.statusCode, 200); assert.match(ex.headers['content-security-policy'] || '', /default-src 'none'/);
  assert.equal((await req('GET', '/api/admin/regua/exemplo/aniversario', ana)).statusCode, 403);
  assert.equal((await req('POST', '/api/admin/regua/teste', admin, { tipo: 'inativas', para: 'eu@ex.com' })).statusCode, 200);
  await req('POST', '/api/admin/regua', admin, { ativo: false });
});

/* ---------------- anúncios x vendas ---------------- */
test('anúncios: só admin liga a conta; importação lê a Meta (só leitura) e grava o investimento do mês', async () => {
  assert.equal((await req('POST', '/api/anuncios/config', ana, { metaConta: '123' })).statusCode, 403);
  assert.equal((await req('POST', '/api/anuncios/meta/importar', admin, { mes: '2026-12' })).statusCode, 409, 'sem conta');
  assert.equal((await req('POST', '/api/anuncios/config', admin, { metaConta: '12a3' })).statusCode, 400);
  assert.equal((await req('POST', '/api/anuncios/config', admin, { metaConta: '1234567890', token: 'TOKEN_RUIM', metaMidia: 'Instagram' })).statusCode, 200);
  const cfg = (await req('GET', '/api/anuncios/config', admin)).json();
  assert.equal(cfg.metaConta, '1234567890'); assert.ok(!JSON.stringify(cfg).includes('TOKEN_RUIM'), 'token não volta para a tela');
  const ruim = await req('POST', '/api/anuncios/meta/importar', admin, { mes: '2026-12' });
  assert.equal(ruim.statusCode, 502); assert.match(ruim.json().erro, /token/);
  await req('POST', '/api/anuncios/config', admin, { metaConta: '1234567890', token: 'TOKEN_ADS_OK', metaMidia: 'Instagram' });
  assert.equal((await req('POST', '/api/anuncios/meta/importar', admin, { mes: '2026-13' })).statusCode, 400);
  const r = await req('POST', '/api/anuncios/meta/importar', admin, { mes: '2026-12' });
  assert.equal(r.statusCode, 200, r.body); assert.equal(r.json().total, 400); assert.equal(r.json().campanhas, 2);
  const g = graph.at(-1);
  assert.equal(g.metodo, 'GET'); assert.match(g.url.pathname, /\/act_1234567890\/insights$/);
  assert.equal(JSON.parse(g.url.searchParams.get('time_range')).until, '2026-12-31');
  assert.ok(!g.url.search.includes('TOKEN_ADS_OK'), 'token no cabeçalho, não na URL');
  const inv = (await dados()).investimentosMidia;
  assert.equal(inv.length, 1); assert.equal(inv[0].valor, 400); assert.equal(inv[0].midia, 'Instagram'); assert.equal(inv[0].fonte, 'meta');
  assert.equal((await req('PUT', '/api/dados/investimentosMidia/2026-11_google', admin, { mes: '2026-11', midia: 'Google', valor: 30 })).statusCode, 200, 'lançamento manual pelo financeiro');
  assert.equal((await req('PUT', '/api/dados/investimentosMidia/2026-11_google', ana, { mes: '2026-11', midia: 'Google', valor: 1 })).statusCode, 403);
});
