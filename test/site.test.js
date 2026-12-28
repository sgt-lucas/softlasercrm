// Testes do site da clínica: catálogo, horários livres, compra com reserva, pagamento aprovado
// virando venda no CRM, pedido não pago virando lead e "já sou cliente" marcando sessão.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { lerConfig } from '../server/config.js';
import { criarApp } from '../server/app.js';
import { livresNoDia } from '../server/agenda.js';
import { cpfValido, instagramDoSite } from '../server/routes/site.js';

const H = { 'x-sl': '1' };
const TOKEN = 'TEST-1234567890123456789012345678901234';
const CPF = '529.982.247-25';
let app, mock, admin;
const pagamentosMP = {};
const prefs = [];
let mpFora = false;
let prefFora = false; // simula erro do Mercado Pago ao abrir a tela de pagamento // simula o Mercado Pago fora do ar na busca de pagamentos

function cookieDe(res) {
  const c = res.headers['set-cookie'];
  return (Array.isArray(c) ? c : [c]).find((x) => x && x.startsWith('sl_sessao=')).split(';')[0];
}
const req = (method, url, cookie, payload) => app.inject({ method, url, payload, headers: { ...H, ...(cookie ? { cookie } : {}) } });
const pub = (method, url, payload) => app.inject({ method, url, payload }); // site: sem cookie e sem cabeçalho do sistema
const dados = async (col) => (await req('GET', '/api/dados', admin)).json().colecoes[col];

before(async () => {
  mock = http.createServer((rq, rs) => {
    let corpo = '';
    rq.on('data', (c) => { corpo += c; });
    rq.on('end', () => {
      const ok = (o, s = 200) => { rs.writeHead(s, { 'content-type': 'application/json' }); rs.end(JSON.stringify(o)); };
      if (rq.headers.authorization !== `Bearer ${TOKEN}`) return ok({ message: 'invalid token' }, 401);
      const u = new URL(rq.url, 'http://x');
      if (u.pathname === '/users/me') return ok({ id: 1, nickname: 'CLINICA' });
      if (u.pathname === '/checkout/preferences' && prefFora) return ok({ message: 'erro interno' }, 500);
      if (u.pathname === '/checkout/preferences') { prefs.push(JSON.parse(corpo)); return ok({ id: `pref-${prefs.length}`, init_point: `https://mp/checkout?pref=${prefs.length}` }, 201); }
      if (u.pathname === '/v1/payments/search' && mpFora) return ok({ message: 'fora do ar' }, 500);
      if (u.pathname === '/v1/payments/search') return ok({ results: Object.values(pagamentosMP).filter((p) => p.external_reference === u.searchParams.get('external_reference')) });
      if (u.pathname.startsWith('/v1/payments/')) { const p = pagamentosMP[u.pathname.split('/').pop()]; return p ? ok(p) : ok({ message: 'not found' }, 404); }
      return ok({ message: 'rota desconhecida' }, 404);
    });
  });
  await new Promise((r) => mock.listen(0, '127.0.0.1', r));
  app = await criarApp(lerConfig({ databaseUrl: process.env.TEST_DATABASE_URL || '', dataDir: 'memory://', logger: false, publicUrl: 'https://softlaser.exemplo.com.br', mpBase: `http://127.0.0.1:${mock.address().port}`, codigoInstalacao: '' }));
  admin = cookieDe(await req('POST', '/api/configurar', null, { nome: 'Admin', login: 'admin', senha: 'umaSenhaBoa1' }));

  await req('PUT', '/api/dados/config/clinica', admin, CONFIG);
});
after(async () => { await app.close(); mock.close(); });
const aberto = { aberto: true, ini: '08:00', fim: '20:00' };
const CONFIG = {
    nome: 'Soft Laser',
    contas: [{ id: 'ct1', nome: 'Mercado Pago', tipo: 'gateway' }],
    profissionais: [{ id: 'm2', nome: 'Ana', funcao: 'aplicadora', ativo: true }],
    salas: [{ id: 's1', nome: 'Sala 1' }],
    horarios: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((i) => [i, aberto])),
    areas: [{ id: 'a1', nome: 'Axilas', preco: 120, duracao: 15 }, { id: 'a2', nome: 'Buço', preco: 80, duracao: 10 }, { id: 'a3', nome: 'Oculta', preco: 50, duracao: 10 }],
    pacotesModelo: [{ id: 'pm1', nome: 'Axilas 10 sessões', areas: ['a1'], sessoes: 10, precoVista: 900, precoPrazo: 1000, maxParcelas: 10 }],
    site: { whatsapp: '(61) 99999-0000', areasOcultas: ['a3'], antecedenciaHoras: 0, intervaloMinDias: 25, agendamentoOnline: true },
};

test('CPF: confere os dígitos', () => {
  assert.equal(cpfValido(CPF), true);
  assert.equal(cpfValido('111.111.111-11'), false);
  assert.equal(cpfValido('529.982.247-24'), false);
});

test('horários livres respeitam sessões, pausa e bloqueios', () => {
  const config = { profissionais: [{ id: 'p', funcao: 'aplicadora' }], horarios: { 1: { aberto: true, ini: '09:00', fim: '12:00', pausaIni: '10:00', pausaFim: '10:30' } } };
  const data = '2026-11-30'; // segunda
  const ag = [{ data, hora: '09:00', duracao: 30, profissionalId: 'p', status: 'agendado' }, { data, hora: '11:00', duracao: 30, profissionalId: 'p', status: 'cancelado' }];
  const bl = [{ data, horaIni: '11:30', horaFim: '12:00', profissionalId: 'p' }];
  const h = livresNoDia({ config, agendamentos: ag, bloqueios: bl, data, dur: 30 }).map((x) => x.hora);
  assert.deepEqual(h, ['09:30', '10:30', '11:00']);
  assert.deepEqual(livresNoDia({ config, agendamentos: [], bloqueios: [], data: '2026-11-29', dur: 30 }), [], 'domingo fechado');
});

test('a página inicial é o site e o sistema fica em /sistema', async () => {
  const s = await app.inject({ method: 'GET', url: '/' });
  assert.equal(s.statusCode, 200);
  assert.match(s.body, /js\/site\.js/);
  assert.match((await app.inject({ method: 'GET', url: '/sistema' })).body, /js\/app\.js/);
  assert.match((await app.inject({ method: 'GET', url: '/termos' })).body, /js\/site\.js/);
});

test('catálogo público mostra só o que está à venda, sem dados internos', async () => {
  const c = (await pub('GET', '/api/publico/site')).json();
  assert.equal(c.clinica, 'Soft Laser');
  assert.deepEqual(c.areas.map((a) => a.id), ['a2', 'a1'], 'a área oculta não aparece; a do menor preço abre a lista (é o "a partir de")');
  assert.equal(c.pacotes[0].economia, 1200 - 900);
  assert.equal(c.pagamentoOnline, false);
  assert.equal(c.contato.whatsapp, '(61) 99999-0000');
  assert.equal(c.contato.instagram, '@softlaserclinic_', 'rodapé sempre com o Instagram da clínica');
  assert.ok(!JSON.stringify(c).includes('ct1'), 'não expõe contas');
});

test('sem Mercado Pago o pedido é recusado com explicação', async () => {
  const r = await pub('POST', '/api/publico/site/pedido', { nome: 'Maria Souza', tel: '61999990001', email: 'maria@ex.com', cpf: CPF, nasc: '1990-05-10', itens: [{ tipo: 'area', id: 'a1' }], aceite: true });
  assert.equal(r.statusCode, 409);
  await req('PUT', '/api/admin/mercadopago', admin, { token: TOKEN });
});

let pedidoToken, pedidoId, dia;
test('compra com horário: segura a agenda e abre o pagamento com preço do CRM', async () => {
  const { dias } = (await pub('GET', '/api/publico/site/dias?dur=15')).json();
  dia = dias[1];
  const { horarios } = (await pub('GET', `/api/publico/site/horarios?data=${dia}&dur=15`)).json();
  assert.ok(horarios.includes('10:00'));
  const ruim = await pub('POST', '/api/publico/site/pedido', { nome: 'Maria Souza', tel: '61999990001', email: 'maria@ex.com', cpf: '123', nasc: '1990-05-10', itens: [{ tipo: 'pacote', id: 'pm1' }], aceite: true });
  assert.equal(ruim.statusCode, 400);
  assert.equal((await pub('POST', '/api/publico/site/pedido', { nome: 'Maria Souza', tel: '61999990001', email: 'maria@ex.com', cpf: CPF, nasc: '1990-05-10', itens: [{ tipo: 'area', id: 'a3' }], aceite: true })).statusCode, 400, 'área oculta não vende');
  const r = await pub('POST', '/api/publico/site/pedido', {
    nome: 'Maria Souza', tel: '(61) 99999-0001', email: 'maria@ex.com', cpf: CPF, nasc: '1990-05-10',
    itens: [{ tipo: 'pacote', id: 'pm1', valor: 1 }], forma: 'parcelado', horario: { data: dia, hora: '10:00' }, aceite: true,
  });
  assert.equal(r.statusCode, 200, r.body);
  pedidoToken = r.json().token;
  assert.match(r.json().url, /mp\/checkout/);
  const pref = prefs.at(-1);
  assert.equal(pref.items[0].unit_price, 1000, 'preço parcelado vem do CRM, não do navegador');
  assert.equal(pref.payment_methods.installments, 10);
  assert.match(pref.external_reference, /^site:/);
  assert.equal(pref.notification_url, 'https://softlaser.exemplo.com.br/api/webhooks/mercadopago?source_news=webhooks');
  assert.equal(pref.back_urls.success, `https://softlaser.exemplo.com.br/pedido/${pedidoToken}`);
  pedidoId = pref.external_reference.slice(5);
  const ags = await dados('agendamentos');
  const hold = ags.find((a) => a.pedidoSiteId === pedidoId);
  assert.equal(hold.hora, '10:00');
  assert.equal(hold.status, 'agendado');
  assert.ok(!(await pub('GET', `/api/publico/site/horarios?data=${dia}&dur=15`)).json().horarios.includes('10:00'), 'horário saiu da lista');
  const outro = await pub('POST', '/api/publico/site/pedido', { nome: 'Outra Pessoa', tel: '61988880000', email: 'o@ex.com', cpf: '111.444.777-35', nasc: '1985-01-01', itens: [{ tipo: 'area', id: 'a1' }], horario: { data: dia, hora: '10:00' }, aceite: true });
  assert.equal(outro.statusCode, 409, 'ninguém pega o mesmo horário');
  const cli = (await dados('clientes')).find((c) => c.cpf === CPF);
  assert.equal(cli.origem, 'Site');
  assert.equal(cli.prospect, true);
  assert.equal((await pub('GET', `/api/publico/site/pedido/${pedidoToken}`)).json().status, 'aguardando');
});

test('pagamento aprovado vira venda, pacote, conta recebida e sessão confirmada', async () => {
  pagamentosMP['7001'] = { id: 7001, status: 'approved', external_reference: `site:${pedidoId}`, transaction_amount: 1000, payment_type_id: 'credit_card', installments: 10, date_approved: new Date().toISOString(), transaction_details: { net_received_amount: 950 } };
  const w = await app.inject({ method: 'POST', url: '/api/webhooks/mercadopago', payload: { type: 'payment', data: { id: '7001' } } });
  assert.equal(w.statusCode, 200, w.body);
  const st = (await pub('GET', `/api/publico/site/pedido/${pedidoToken}`)).json();
  assert.equal(st.status, 'pago');
  assert.equal(st.horario.hora, '10:00');
  const venda = (await dados('vendas')).find((v) => v.pedidoSiteId === pedidoId);
  assert.equal(venda.total, 1000);
  assert.equal(venda.canal, 'mercadopago');
  const pac = (await dados('pacotes')).find((p) => p.vendaId === venda.id);
  assert.equal(pac.sessoes, 10);
  const pg = (await dados('pagamentos')).find((p) => p.vendaId === venda.id);
  assert.equal(pg.status, 'validado');
  assert.equal(pg.taxaGateway, 50);
  assert.equal(pg.forma, 'credito');
  const ag = (await dados('agendamentos')).find((a) => a.pedidoSiteId === pedidoId);
  assert.equal(ag.status, 'confirmado');
  assert.equal(ag.pacoteId, pac.id);
  assert.equal((await dados('clientes')).find((c) => c.cpf === CPF).prospect, false);
  // aviso repetido não duplica a venda
  await app.inject({ method: 'POST', url: '/api/webhooks/mercadopago', payload: { type: 'payment', data: { id: '7001' } } });
  assert.equal((await dados('vendas')).filter((v) => v.pedidoSiteId === pedidoId).length, 1);
});

test('pedido não pago no prazo libera o horário e vira lead', async () => {
  const r = await pub('POST', '/api/publico/site/pedido', { nome: 'Carla Lima', tel: '61977776666', email: 'carla@ex.com', cpf: '111.444.777-35', nasc: '1992-02-02', itens: [{ tipo: 'area', id: 'a2' }], horario: { data: dia, hora: '14:00' }, aceite: true });
  assert.equal(r.statusCode, 200, r.body);
  const id = prefs.at(-1).external_reference.slice(5);
  assert.equal(prefs.at(-1).payment_methods.installments, 1);
  const { rows } = await app.db.query("select data from docs where col = 'pedidosSite' and id = $1", [id]);
  await req('PUT', `/api/dados/pedidosSite/${id}`, admin, { ...rows[0].data, expiraEm: new Date(Date.now() - 3600e3).toISOString() });
  // Mercado Pago fora do ar na conferência: o prazo vale mesmo assim (antes o erro impedia o pedido de virar lead).
  mpFora = true;
  try { await app.rodadaPedidosSite(); } finally { mpFora = false; }
  assert.equal((await pub('GET', `/api/publico/site/pedido/${r.json().token}`)).json().status, 'expirado');
  assert.ok(!(await dados('agendamentos')).some((a) => a.pedidoSiteId === id), 'reserva apagada');
  const lead = (await dados('leads')).find((l) => l.nome === 'Carla Lima');
  assert.equal(lead.origem, 'Site - carrinho abandonado');
  assert.match(lead.obs, /Buço/);
  assert.equal(lead.carrinho.total, 80);
});

// Bug de 10/12: quem já tinha lead aberto de outra mídia (importado do sistema antigo) não ganhava lead do site:
// o lead antigo era atualizado e continuava com a mídia e a data antigas, perdido no meio da lista.
test('pedido expirado de quem já tinha lead antigo aberto cria lead do site e avisa no lead antigo', async () => {
  await req('PUT', '/api/dados/leads/lead-antigo-1', admin, { nome: 'Bruna Dias', tel: '(61) 94444-3333', origem: 'Instagram', etapa: 'novo', criadoEm: '2025-03-01', importado: true });
  const bruna = { nome: 'Bruna Dias', tel: '61944443333', email: 'bruna@ex.com', cpf: '935.411.347-80', nasc: '1994-05-05', itens: [{ tipo: 'area', id: 'a2' }], aceite: true };
  const pedir = () => app.inject({ method: 'POST', url: '/api/publico/site/pedido', remoteAddress: '10.8.8.8', payload: bruna });
  const r = await pedir();
  assert.equal(r.statusCode, 200, r.body);
  const id = prefs.at(-1).external_reference.slice(5);
  const { rows } = await app.db.query("select data from docs where col = 'pedidosSite' and id = $1", [id]);
  await req('PUT', `/api/dados/pedidosSite/${id}`, admin, { ...rows[0].data, expiraEm: new Date(Date.now() - 3600e3).toISOString() });
  await app.rodadaPedidosSite();
  const leads = (await dados('leads')).filter((l) => l.nome === 'Bruna Dias');
  const site = leads.find((l) => l.origem === 'Site - carrinho abandonado');
  assert.ok(site, 'lead do site criado');
  assert.ok(site.clienteId, 'ligado à ficha criada pelo pedido');
  const antigo = leads.find((l) => l.id === 'lead-antigo-1');
  assert.equal(antigo.origem, 'Instagram', 'lead antigo mantém a mídia');
  assert.match(antigo.historico.at(-1).texto, /carrinho abandonado/);
  // segunda tentativa da mesma pessoa: junta no lead do site, sem criar outro
  const r2 = await pedir();
  const id2 = prefs.at(-1).external_reference.slice(5);
  assert.equal(r2.statusCode, 200, r2.body);
  const p2 = await app.db.query("select data from docs where col = 'pedidosSite' and id = $1", [id2]);
  await req('PUT', `/api/dados/pedidosSite/${id2}`, admin, { ...p2.rows[0].data, expiraEm: new Date(Date.now() - 3600e3).toISOString() });
  await app.rodadaPedidosSite();
  assert.equal((await dados('leads')).filter((l) => l.nome === 'Bruna Dias' && l.origem === 'Site - carrinho abandonado').length, 1);
});

// Quem preenche os dados e desiste antes de ir para o pagamento também vira lead (antes não tinha contato nenhum).
const velho = () => new Date(Date.now() - 3 * 3600e3).toISOString();
async function envelhecerCarrinho(sid) {
  const { rows } = await app.db.query("select id, data from docs where col = 'carrinhosSite' and data->>'sid' = $1", [sid]);
  assert.equal(rows.length, 1, 'um carrinho por sessão');
  await app.db.query("update docs set data = data || jsonb_build_object('atualizadoEm', $2::text) where col = 'carrinhosSite' and id = $1", [rows[0].id, velho()]);
  return rows[0];
}

test('carrinho abandonado depois dos dados vira lead, sem duplicar, com itens e valor', async () => {
  const sid = 'sessaoAbandono0000001';
  const corpo = { sid, nome: 'Paula Souza', tel: '(61) 98888-1111', email: 'paula@ex.com', itens: [{ tipo: 'area', id: 'a1' }] };
  assert.equal((await pub('POST', '/api/publico/site/carrinho', { ...corpo, nome: 'Paula' })).statusCode, 400, 'nome completo');
  assert.equal((await pub('POST', '/api/publico/site/carrinho', corpo)).statusCode, 204);
  // mudou o carrinho na mesma visita: atualiza, não cria outro
  assert.equal((await pub('POST', '/api/publico/site/carrinho', { ...corpo, itens: [{ tipo: 'area', id: 'a1' }, { tipo: 'area', id: 'a2' }] })).statusCode, 204);
  const car = await envelhecerCarrinho(sid);
  assert.equal(car.data.total, 200);
  assert.equal(car.data.cpf, undefined, 'não guarda CPF');
  assert.equal(car.data.ip, undefined, 'não guarda IP');
  await app.rodadaPedidosSite();
  let leads = (await dados('leads')).filter((l) => l.nome === 'Paula Souza');
  assert.equal(leads.length, 1);
  assert.equal(leads[0].origem, 'Site - carrinho abandonado');
  assert.equal(leads[0].temperatura, 'quente');
  assert.match(leads[0].obs, /Axilas/);
  assert.match(leads[0].obs, /200,00/);
  assert.deepEqual(leads[0].carrinho.itens.map((x) => x.nome).sort(), ['Axilas · sessão avulsa', 'Buço · sessão avulsa']);
  // outra visita, mesma pessoa: junta no mesmo lead (histórico), não cria outro
  const sid2 = 'sessaoAbandono0000002';
  assert.equal((await pub('POST', '/api/publico/site/carrinho', { ...corpo, sid: sid2, tel: '61988881111' })).statusCode, 204);
  await envelhecerCarrinho(sid2);
  await app.rodadaPedidosSite();
  leads = (await dados('leads')).filter((l) => l.nome === 'Paula Souza');
  assert.equal(leads.length, 1, 'sem lead duplicado');
  assert.equal(leads[0].historico.length, 2);
  assert.equal(leads[0].carrinho.total, 120, 'mostra o carrinho mais recente');
});

test('carrinho que virou pedido não gera lead pelo carrinho; pago depois converte o lead', async () => {
  const sid = 'sessaoComPedido000001';
  const cliente = { nome: 'Renata Alves', tel: '61966665555', email: 'renata@ex.com' };
  assert.equal((await pub('POST', '/api/publico/site/carrinho', { sid, ...cliente, itens: [{ tipo: 'area', id: 'a2' }] })).statusCode, 204);
  const r = await pub('POST', '/api/publico/site/pedido', { sid, ...cliente, cpf: '390.533.447-05', nasc: '1991-03-03', itens: [{ tipo: 'area', id: 'a2' }], aceite: true });
  assert.equal(r.statusCode, 200, r.body);
  const pedidoId = prefs.at(-1).external_reference.slice(5);
  const { rows } = await app.db.query("select data from docs where col = 'carrinhosSite' and data->>'sid' = $1", [sid]);
  assert.equal(rows[0].data.status, 'pedido');
  assert.equal(rows[0].data.pedidoId, pedidoId);
  await app.db.query("update docs set data = data || jsonb_build_object('atualizadoEm', $2::text) where col = 'carrinhosSite' and data->>'sid' = $1", [sid, velho()]);
  const p = await app.db.query("select data from docs where col = 'pedidosSite' and id = $1", [pedidoId]);
  await req('PUT', `/api/dados/pedidosSite/${pedidoId}`, admin, { ...p.rows[0].data, expiraEm: new Date(Date.now() - 3600e3).toISOString() });
  await app.rodadaPedidosSite();
  let leads = (await dados('leads')).filter((l) => l.nome === 'Renata Alves');
  assert.equal(leads.length, 1, 'só o lead do pedido expirado');
  // pagou depois (Pix atrasado): a venda entra e o lead fica como convertido
  pagamentosMP['7101'] = { id: 7101, status: 'approved', external_reference: `site:${pedidoId}`, transaction_amount: 80, currency_id: 'BRL', payment_type_id: 'pix', installments: 1 };
  await app.inject({ method: 'POST', url: '/api/webhooks/mercadopago', payload: { type: 'payment', data: { id: '7101' } } });
  leads = (await dados('leads')).filter((l) => l.nome === 'Renata Alves');
  assert.equal(leads[0].etapa, 'convertido');
});

test('erro do Mercado Pago ao abrir o pagamento também vira lead (quem teve problema precisa de ajuda)', async () => {
  prefFora = true;
  let r;
  try {
    r = await app.inject({ method: 'POST', url: '/api/publico/site/pedido', remoteAddress: '10.9.9.9', payload: { nome: 'Lia Moura', tel: '61933332222', email: 'lia@ex.com', cpf: '153.509.460-56', nasc: '1993-04-04', itens: [{ tipo: 'area', id: 'a2' }], aceite: true } });
  } finally { prefFora = false; }
  assert.equal(r.statusCode, 502);
  const lead = (await dados('leads')).find((l) => l.nome === 'Lia Moura');
  assert.ok(lead, 'lead criado');
  assert.equal(lead.origem, 'Site - carrinho abandonado');
  assert.match(lead.historico[0].texto, /erro ao abrir o pagamento/);
});

test('já sou cliente: entra com CPF e nascimento e marca a próxima sessão respeitando o intervalo', async () => {
  assert.equal((await pub('POST', '/api/publico/site/cliente/entrar', { cpf: CPF, nasc: '1990-01-01' })).statusCode, 404);
  const e = await pub('POST', '/api/publico/site/cliente/entrar', { cpf: CPF, nasc: '1990-05-10' });
  assert.equal(e.statusCode, 200);
  const s = e.json();
  assert.equal(s.nome, 'Maria');
  assert.equal(s.pacotes[0].disponiveis, 9);
  assert.equal(s.proximas.length, 1);
  const pacoteId = s.pacotes[0].id;
  const { dias } = (await pub('GET', '/api/publico/site/dias?dur=15')).json();
  const perto = await pub('POST', '/api/publico/site/cliente/agendar', { token: s.token, pacoteId, data: dias[3], hora: '09:00' });
  assert.equal(perto.statusCode, 409);
  assert.match(perto.json().erro, /25 dias/);
  const longe = dias.find((d) => (new Date(d) - new Date(dia)) / 864e5 >= 25);
  const ok = await pub('POST', '/api/publico/site/cliente/agendar', { token: s.token, pacoteId, data: longe, hora: '09:00' });
  assert.equal(ok.statusCode, 200, ok.body);
  assert.equal(ok.json().proximas.length, 2);
  assert.equal(ok.json().pacotes[0].disponiveis, 8);
  assert.equal((await pub('POST', '/api/publico/site/cliente/agendar', { token: 'x'.repeat(32), pacoteId, data: longe, hora: '11:00' })).statusCode, 401);
});

test('site seguro e pronto para o Google: cabeçalhos, robots, sitemap, 404 e dados da clínica', async () => {
  const r = await app.inject({ method: 'GET', url: '/' });
  assert.match(r.headers['strict-transport-security'], /max-age=31536000; includeSubDomains; preload/);
  assert.match(r.headers['content-security-policy'], /default-src 'self'/);
  assert.match(r.headers['content-security-policy'], /frame-ancestors 'none'/);
  assert.equal(r.headers['x-content-type-options'], 'nosniff');
  assert.equal(r.headers['referrer-policy'], 'strict-origin-when-cross-origin');
  assert.match(r.headers['permissions-policy'], /camera=\(\)/);
  assert.match(r.body, /<link rel="canonical" href="https:\/\/softlaser\.exemplo\.com\.br\/">/);
  assert.match(r.body, /application\/ld\+json/);
  assert.equal((r.body.match(/<title>/g) || []).length, 1, 'um título só');
  assert.equal(r.headers['x-robots-tag'], undefined);
  assert.equal((await app.inject({ method: 'GET', url: '/sistema' })).headers['x-robots-tag'], 'noindex, nofollow');
  const robots = (await app.inject({ method: 'GET', url: '/robots.txt' })).body;
  assert.match(robots, /Disallow: \/api\//);
  assert.doesNotMatch(robots, /Disallow: \/sistema/, 'o Google precisa abrir /sistema para ler o noindex');
  assert.equal((await app.inject({ method: 'GET', url: '/entrar' })).headers['x-robots-tag'], 'noindex, nofollow');
  assert.match(robots, /Sitemap: https:\/\/softlaser\.exemplo\.com\.br\/sitemap\.xml/);
  const sm = (await app.inject({ method: 'GET', url: '/sitemap.xml' })).body;
  assert.match(sm, /<loc>https:\/\/softlaser\.exemplo\.com\.br\/termos<\/loc>/);
  const nf = await app.inject({ method: 'GET', url: '/pagina-que-nao-existe' });
  assert.equal(nf.statusCode, 404);
  assert.match(nf.body, /noindex/);
  assert.equal((await req('GET', '/api/nao-existe', admin)).statusCode, 404, 'API desconhecida responde 404 em JSON');
  assert.match((await app.inject({ method: 'GET', url: '/.well-known/security.txt' })).body, /Contact:/);
  assert.match((await app.inject({ method: 'GET', url: '/marca/favicon.png' })).headers['cache-control'], /max-age=2592000/);
});

test('SEO local: título com o bairro, dados da clínica no HTML, verificação do Search Console e cache dos arquivos', async () => {
  await req('PUT', '/api/dados/config/clinica', admin, { ...CONFIG, site: { ...CONFIG.site, endereco: 'Quadra 6, AR 04, Sala 507, Sobradinho - Brasília/DF', cep: '73.030-000', googleVerificacao: '<meta name="google-site-verification" content="abc_DEF-1234567890" />', perfilGoogle: 'https://maps.app.goo.gl/xyz' } });
  const r = await app.inject({ method: 'GET', url: '/' });
  assert.match(r.body, /<title>Depilação a Laser em Sobradinho, Brasília-DF \| Soft Laser<\/title>/);
  assert.match(r.body, /<meta name="description" content="Clínica de depilação a laser em Sobradinho/);
  assert.match(r.body, /<meta name="google-site-verification" content="abc_DEF-1234567890">/);
  const ld = JSON.parse(r.body.match(/<script type="application\/ld\+json">(.*?)<\/script>/)[1]);
  const cl = ld['@graph'].find((x) => x['@type'] === 'BeautySalon');
  assert.equal(cl.address.addressLocality, 'Sobradinho');
  assert.equal(cl.address.postalCode, '73030-000');
  assert.ok(cl.openingHoursSpecification.length >= 1);
  assert.ok(cl.sameAs.includes('https://maps.app.goo.gl/xyz'));
  assert.ok(cl.hasOfferCatalog.itemListElement.some((o) => o.itemOffered.name === 'Axilas' && o.price === '120.00'));
  assert.ok(!cl.hasOfferCatalog.itemListElement.some((o) => o.itemOffered.name === 'Oculta'), 'área oculta fica fora');
  assert.ok(!cl.aggregateRating, 'sem nota inventada');
  assert.match(r.body, /<h1>Menos lâmina\. Menos cera\. <span>Mais tempo pra você\.<\/span><\/h1>/, 'conteúdo já no HTML, sem depender do JavaScript');
  assert.match(r.body, /Axilas: R\$\s?120,00/);
  const emb = JSON.parse(r.body.match(/<script type="application\/json" id="dadosSite">(.*?)<\/script>/)[1]);
  assert.equal(emb.google.bairro, 'Sobradinho');
  const css = r.body.match(/\/css\/site\.css\?v=[0-9a-f]+/)[0];
  assert.match((await app.inject({ method: 'GET', url: css })).headers['cache-control'], /immutable/);
  const termos = (await app.inject({ method: 'GET', url: '/termos' })).body;
  assert.doesNotMatch(termos, /google-site-verification/, 'verificação só na página inicial');
  await req('PUT', '/api/dados/config/clinica', admin, CONFIG);
});

test('agendamento pelo WhatsApp (padrão): o site vende sem mexer na agenda e não deixa a cliente agendar', async () => {
  await req('PUT', '/api/dados/config/clinica', admin, { ...CONFIG, site: { ...CONFIG.site, agendamentoOnline: undefined } });
  const c = (await pub('GET', '/api/publico/site')).json();
  assert.equal(c.agendamentoOnline, false);
  assert.equal((await pub('GET', '/api/publico/site/dias?dur=15')).statusCode, 403);
  assert.equal((await pub('GET', `/api/publico/site/horarios?data=${dia}&dur=15`)).statusCode, 403);
  assert.equal((await pub('POST', '/api/publico/site/cliente/entrar', { cpf: CPF, nasc: '1990-05-10' })).statusCode, 403);
  const antes = (await dados('agendamentos')).length;
  const r = await pub('POST', '/api/publico/site/pedido', { nome: 'Joana Reis', tel: '61966665555', email: 'joana@ex.com', cpf: '390.533.447-05', nasc: '1995-03-03', itens: [{ tipo: 'area', id: 'a1' }], horario: { data: dia, hora: '16:00' }, aceite: true });
  assert.equal(r.statusCode, 200, r.body);
  assert.equal((await dados('agendamentos')).length, antes, 'nenhuma reserva na agenda');
  assert.equal((await pub('GET', `/api/publico/site/pedido/${r.json().token}`)).json().horario, null);
  const site = (await app.inject({ method: 'GET', url: '/' })).body + (await app.inject({ method: 'GET', url: '/js/site.js' })).body;
  assert.ok(!/Mercado Pago/i.test(site), 'o site não cita o Mercado Pago');
});

// ---------- Adequação jurídica do site (LGPD, CDC, Decreto 7.962/2013) ----------
test('site jurídico: páginas legais, dados da empresa e nada de fonte/script de fora sem consentimento', async () => {
  await req('PUT', '/api/dados/config/clinica', admin, { ...CONFIG, site: { ...CONFIG.site, razaoSocial: 'Soft Laser Estética LTDA', cnpj: '12.345.678/0001-95', encarregadoEmail: 'dados@ex.com', multaCancelamentoPct: 10, metaPixelId: '123456789012345', googleAnalyticsId: 'abc' } });
  for (const u of ['/termos', '/privacidade', '/cancelamento', '/cookies']) {
    const r = await app.inject({ method: 'GET', url: u });
    assert.equal(r.statusCode, 200, u);
    assert.match(r.body, /rel="canonical"/);
    assert.ok(!/fonts\.googleapis|fonts\.gstatic/.test(r.body), 'fontes servidas pelo próprio site');
  }
  assert.ok(!/fonts\.googleapis/.test(String((await app.inject({ method: 'GET', url: '/' })).headers['content-security-policy'])));
  const c = (await pub('GET', '/api/publico/site')).json();
  assert.equal(c.contato.razaoSocial, 'Soft Laser Estética LTDA');
  assert.equal(c.legal.multaCancelamentoPct, 10);
  assert.equal(c.legal.idadeMinima, 18);
  assert.ok(c.legal.versao);
  assert.equal(c.medicao.metaPixelId, '123456789012345');
  assert.equal(c.medicao.googleAnalyticsId, '', 'ID inválido do Google não vai para o site');
  const sitemap = (await app.inject({ method: 'GET', url: '/sitemap.xml' })).body;
  assert.match(sitemap, /\/cancelamento/); assert.match(sitemap, /\/cookies/);
});

test('site jurídico: compra só para maiores de 18 e aceite/consentimento registrados', async () => {
  await req('PUT', '/api/dados/config/clinica', admin, { ...CONFIG, site: { ...CONFIG.site, agendamentoOnline: false } });
  const hoje = new Date(); const menor = `${hoje.getFullYear() - 16}-01-01`;
  const r1 = await pub('POST', '/api/publico/site/pedido', { nome: 'Ana Menor', tel: '61955554444', email: 'ana@ex.com', cpf: '111.444.777-35', nasc: menor, itens: [{ tipo: 'area', id: 'a1' }], aceite: true });
  assert.equal(r1.statusCode, 400); assert.match(r1.json().erro, /maiores de 18/);
  const r2 = await pub('POST', '/api/publico/site/pedido', { nome: 'Bia Adulta', tel: '61944443333', email: 'bia@ex.com', cpf: '111.444.777-35', nasc: '1990-02-02', itens: [{ tipo: 'area', id: 'a1' }], aceite: true, marketing: true });
  assert.equal(r2.statusCode, 200, r2.body);
  const ped = (await dados('pedidosSite')).find((x) => x.token === r2.json().token);
  const cli = (await dados('clientes')).find((x) => x.id === ped.clienteId);
  assert.ok(cli.consentimentos.termos.versao);
  assert.equal(cli.consentimentos.marketing.aceito, true);
  assert.ok(ped.aceite.em); assert.equal(ped.marketing, true);
});

test('site jurídico: canal da cliente cria protocolo, missão para a administração e revoga promoções na hora', async () => {
  await req('PUT', '/api/dados/config/clinica', admin, { ...CONFIG, profissionais: [...CONFIG.profissionais, { id: 'adm1', nome: 'Lucas', funcao: 'admin', ativo: true }] });
  assert.equal((await pub('POST', '/api/publico/site/solicitacao', { tipo: 'xyz', nome: 'Bia Adulta', email: 'bia@ex.com' })).statusCode, 400);
  assert.equal((await pub('POST', '/api/publico/site/solicitacao', { tipo: 'acesso', nome: 'Bia Adulta' })).statusCode, 400, 'precisa de e-mail ou WhatsApp');
  const r = await pub('POST', '/api/publico/site/solicitacao', { tipo: 'revogar', nome: 'Bia Adulta', tel: '61944443333', cpf: '111.444.777-35' });
  assert.equal(r.statusCode, 200, r.body);
  assert.match(r.json().protocolo, /^SL\d{6}[A-Z0-9]{4}$/);
  const p = (await dados('pedidosDireitos')).find((x) => x.protocolo === r.json().protocolo);
  assert.equal(p.status, 'novo'); assert.ok(p.clienteId);
  const cli = (await dados('clientes')).find((x) => x.id === p.clienteId);
  assert.equal(cli.consentimentos.marketing.aceito, false);
  assert.equal(cli.tags.semPromo, true, 'sai das campanhas de promoção');
  const m = (await dados('missoes')).find((x) => x.titulo.includes(r.json().protocolo));
  assert.ok(m, 'missão criada'); assert.equal(m.resp, 'adm1');
  const arrep = await pub('POST', '/api/publico/site/solicitacao', { tipo: 'arrependimento', nome: 'Bia Adulta', email: 'bia@ex.com' });
  assert.equal((await dados('missoes')).find((x) => x.titulo.includes(arrep.json().protocolo)).prioridade, 'urgente');
});

// ---------- Acessibilidade (LBI art. 63, WCAG 2.1 AA, eMAG) ----------
test('acessibilidade: página, atalhos, símbolo e Libras só nas páginas públicas e só se ligado', async () => {
  await req('PUT', '/api/dados/config/clinica', admin, CONFIG);
  const pag = await app.inject({ method: 'GET', url: '/acessibilidade' });
  assert.equal(pag.statusCode, 200);
  assert.match(pag.body, /acessibilidade\.js/); assert.match(pag.body, /acessibilidade\.css/);
  assert.match(pag.body, /href="#conteudo"/); assert.match(pag.body, /href="#menuPrincipal"/); assert.match(pag.body, /href="#rodape"/);
  assert.match((await app.inject({ method: 'GET', url: '/sitemap.xml' })).body, /\/acessibilidade/);
  assert.equal((await pub('GET', '/api/publico/site')).json().vlibras, true);
  // Libras ligado: o VLibras entra na política de segurança só das páginas públicas.
  const csp = (u) => String((u.headers || u)['content-security-policy']);
  for (const u of ['/', '/acessibilidade', '/termos']) {
    const c = csp(await app.inject({ method: 'GET', url: u }));
    assert.match(c, /script-src[^;]*https:\/\/vlibras\.gov\.br/, u); assert.match(c, /frame-src[^;]*https:\/\/vlibras\.gov\.br/, u);
  }
  for (const u of ['/sistema', '/entrar', '/api/saude']) {
    assert.doesNotMatch(csp(await app.inject({ method: 'GET', url: u })), /vlibras/, `${u} mantém a política original`);
  }
  // Desligado em Configurações > Site: nada de VLibras na política.
  await req('PUT', '/api/dados/config/clinica', admin, { ...CONFIG, site: { ...CONFIG.site, vlibras: false } });
  assert.equal((await pub('GET', '/api/publico/site')).json().vlibras, false);
  assert.doesNotMatch(csp(await app.inject({ method: 'GET', url: '/' })), /vlibras|jsdelivr/);
  await req('PUT', '/api/dados/config/clinica', admin, CONFIG);
});

test('páginas de conteúdo: FAQ, como funciona, Sobradinho, llms.txt e robots', async () => {
  for (const u of ['/perguntas-frequentes', '/como-funciona-depilacao-a-laser', '/depilacao-a-laser-sobradinho']) {
    const r = await pub('GET', u);
    assert.equal(r.statusCode, 200, u);
    assert.match(r.body, /<h1>/); assert.match(r.body, /data-conteudo="1"/);
    assert.match(r.body, new RegExp(`rel="canonical" href="https://softlaser.exemplo.com.br${u}"`));
    assert.doesNotMatch(r.body, /antes e depois|definitiv[oa]|sem dor/i);
  }
  const faq = await pub('GET', '/perguntas-frequentes');
  assert.match(faq.body, /"@type":"FAQPage"/);
  const llms = await pub('GET', '/llms.txt');
  assert.equal(llms.statusCode, 200); assert.match(llms.body, /perguntas-frequentes/);
  const rb = await pub('GET', '/robots.txt');
  assert.match(rb.body, /User-agent: GPTBot\nAllow: \//); assert.match(rb.body, /User-agent: ClaudeBot/);
  const sm = await pub('GET', '/sitemap.xml');
  assert.match(sm.body, /perguntas-frequentes/);
});

test('Google Tag Manager: o ID da clínica vai para o site (carrega só com aceite nos cookies)', async () => {
  const r = await pub('GET', '/api/publico/site');
  assert.equal(r.json().medicao.gtmId, 'GTM-K7GV6JCH');
  await req('PUT', '/api/dados/config/clinica', admin, { ...CONFIG, site: { ...CONFIG.site, gtmId: 'inválido<script>' } });
  assert.equal((await pub('GET', '/api/publico/site')).json().medicao.gtmId, '');
  await req('PUT', '/api/dados/config/clinica', admin, CONFIG);
});

test('métricas do site: contador sem dados pessoais e painel só para quem tem permissão', async () => {
  const UA = { 'user-agent': 'Mozilla/5.0 (iPhone)' };
  const marca = (b, h = UA) => app.inject({ method: 'POST', url: '/api/publico/site/metrica', payload: b, headers: h });
  assert.equal((await marca({ evento: 'acesso', origem: 'instagram' })).statusCode, 204);
  assert.equal((await marca({ evento: 'acesso', origem: 'instagram' })).statusCode, 204);
  assert.equal((await marca({ evento: 'carrinho', origem: 'texto-livre-<script>' })).statusCode, 204); // origem fora da lista vira "outros"
  assert.equal((await marca({ evento: 'invalido' })).statusCode, 400);
  assert.equal((await marca({ evento: 'acesso', origem: 'google' }, { 'user-agent': 'Googlebot/2.1' })).statusCode, 204); // robô não conta
  const r = (await req('GET', '/api/metricas-site', admin)).json();
  assert.equal(r.totais.acesso, 2);
  assert.equal(r.totais.carrinho, 1);
  assert.equal(r.origens.find((o) => o.origem === 'instagram').acesso, 2);
  assert.equal(r.origens.find((o) => o.origem === 'outros').carrinho, 1);
  assert.equal(JSON.stringify(r).includes('script'), false);
  assert.equal((await pub('GET', '/api/metricas-site')).statusCode, 401, 'sem login não vê o painel');
  assert.equal((await req('GET', '/api/metricas-site?de=2020-01-01&ate=2026-12-31', admin)).statusCode, 400, 'período longo demais');
});

test('site ao vivo: passos só de listas fixas, nome do item vem do catálogo, sem dados pessoais e só para quem pode', async () => {
  const UA = { 'user-agent': 'Mozilla/5.0 (iPhone)' };
  const passo = (b, h = UA) => app.inject({ method: 'POST', url: '/api/publico/site/passo', payload: b, headers: h });
  const v = 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4';
  assert.equal((await passo({ v, passo: 'entrou', item: 'inicio', origem: 'instagram', aparelho: 'celular' })).statusCode, 204);
  assert.equal((await passo({ v, passo: 'secao', item: 'pacotes' })).statusCode, 204);
  assert.equal((await passo({ v, passo: 'add', item: 'pacote:pm1' })).statusCode, 204);
  assert.equal((await passo({ v, passo: 'dados', nome: 'Maria da Silva', tel: '61999990000' })).statusCode, 204, 'campos extras são ignorados');
  assert.equal((await passo({ v, passo: 'add', item: 'pacote:nao-existe' })).statusCode, 400, 'item fora do catálogo');
  assert.equal((await passo({ v, passo: 'secao', item: '<script>' })).statusCode, 400);
  assert.equal((await passo({ v, passo: 'invalido' })).statusCode, 400);
  assert.equal((await passo({ v: 'curto', passo: 'entrou', item: 'inicio' })).statusCode, 400, 'código da visita inválido');
  assert.equal((await passo({ v: 'f'.repeat(32), passo: 'entrou', item: 'inicio' }, { ...UA, origin: 'https://outro-site.com' })).statusCode, 204);
  assert.equal((await passo({ v: 'e'.repeat(32), passo: 'entrou', item: 'inicio' }, { 'user-agent': 'Googlebot/2.1' })).statusCode, 204);

  const r = await req('GET', '/api/site-ao-vivo', admin);
  assert.equal(r.statusCode, 200);
  const { visitas } = r.json();
  assert.equal(visitas.length, 1, 'outro site e robô não entram');
  const x = visitas[0];
  assert.equal(x.origem, 'instagram'); assert.equal(x.aparelho, 'celular');
  assert.deepEqual(x.passos.map((p) => p.p), ['entrou', 'secao', 'add', 'dados']);
  assert.equal(x.passos[2].item, 'Axilas 10 sessões', 'nome vem do catálogo');
  const json = JSON.stringify(r.json());
  for (const proibido of [v, 'Maria', '6199999', 'script']) assert.equal(json.includes(proibido), false, `não vaza ${proibido}`);
  assert.equal((await pub('GET', '/api/site-ao-vivo')).statusCode, 401, 'sem login não vê');
});

test('site ao vivo: some depois de 30 min parado e guarda no máximo 200 visitas', async () => {
  const { criarSiteAoVivo, MAX_VISITAS, PARADO_MS } = await import('../server/siteAoVivo.js');
  let t = 1_000_000;
  const enviados = [];
  const store = { config: () => ({}), assinantes: new Set([{ usuario: { is_owner: true }, enviar: (e, d) => enviados.push([e, d]) }]) };
  const vivo = criarSiteAoVivo({ store, agora: () => t });
  const id = (i) => i.toString(16).padStart(32, '0');
  for (let i = 0; i < MAX_VISITAS + 5; i++) { t += 1; await vivo.registrar({ v: id(i), passo: 'entrou', item: 'inicio' }); }
  assert.equal(vivo.tamanho(), MAX_VISITAS);
  assert.ok(enviados.some(([e, d]) => e === 'siteVivo' && d.tipo === 'fim'), 'a mais antiga saiu');
  t += PARADO_MS + 1;
  assert.equal(vivo.lista().length, 0);
  // Quem não tem Relatórios nem Comercial não recebe nada.
  const recebidos = [];
  store.assinantes.clear(); store.assinantes.add({ usuario: { id: 'x', ativo: true }, enviar: (e) => recebidos.push(e) });
  await vivo.registrar({ v: id(999), passo: 'entrou', item: 'inicio' });
  assert.equal(recebidos.length, 0);
  vivo.parar();
});

test('como chegar: botões do Maps/Waze, mapa só após o clique e política de segurança só nessa página', async () => {
  await req('PUT', '/api/dados/config/clinica', admin, { ...CONFIG, site: { ...CONFIG.site, endereco: 'Quadra 6, AR 04, Salas 507/508, Edifício Lions, Sobradinho - Brasília/DF' } });
  const r = await app.inject({ method: 'GET', url: '/depilacao-a-laser-sobradinho' });
  assert.equal(r.statusCode, 200);
  for (const t of ['Abrir no Google Maps', 'Traçar rota', 'Abrir no Waze', 'Mostrar o mapa aqui', 'data-mapa-src']) assert.match(r.body, new RegExp(t));
  assert.doesNotMatch(r.body, /<iframe/, 'o mapa não carrega antes do clique');
  assert.match(String(r.headers['content-security-policy']), /frame-src[^;]*https:\/\/www\.google\.com/);
  for (const u of ['/', '/termos', '/perguntas-frequentes']) {
    assert.doesNotMatch(String((await app.inject({ method: 'GET', url: u })).headers['content-security-policy']), /www\.google\.com/, u);
  }
});

test('Instagram do site: aceita @perfil, perfil ou link e nunca fica vazio', () => {
  assert.equal(instagramDoSite({ instagram: '@softlaserclinic_' }), 'softlaserclinic_');
  assert.equal(instagramDoSite({ instagram: 'softlaserclinic_' }), 'softlaserclinic_');
  assert.equal(instagramDoSite({ instagram: 'https://www.instagram.com/softlaserclinic_/?hl=pt-br' }), 'softlaserclinic_');
  assert.equal(instagramDoSite({ instagram: '' }), 'softlaserclinic_', 'em branco usa o perfil oficial');
  assert.equal(instagramDoSite({ instagram: '@' }), 'softlaserclinic_');
  assert.equal(instagramDoSite({ instagram: 'perfil com espaço' }), 'softlaserclinic_', 'inválido usa o perfil oficial');
  assert.equal(instagramDoSite({}), 'softlaserclinic_');
});
