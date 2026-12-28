// Testes das missões, notificações, agenda no celular, e-mails, Meta, maquininha Point e CNPJ.
// As chamadas para fora (Meta, Mercado Pago, BrasilAPI) são respondidas por um fetch de mentira;
// os e-mails (SMTP da Hostinger) vão para um transporte de mentira que guarda as mensagens.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { lerConfig } from '../server/config.js';
import { criarApp } from '../server/app.js';
import { proximoDiaUtil } from '../server/routes/missoes.js';
import { leadDaMeta } from '../server/meta.js';

const H = { 'x-sl': '1' };
let app, admin, gerente, vendas, aplicadora;
const fora = [];
const fetchReal = globalThis.fetch;
const ordens = {};
const emails = [];

function cookieDe(res) {
  const c = res.headers['set-cookie'];
  return (Array.isArray(c) ? c : [c]).find((x) => x && x.startsWith('sl_sessao=')).split(';')[0];
}
const req = (method, url, cookie, payload, extra = {}) => app.inject({ method, url, payload, headers: { ...H, ...(cookie ? { cookie } : {}), ...extra } });
const resp = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json' } });
const hoje = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
const somar = (ymd, n) => { const d = new Date(`${ymd}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

before(async () => {
  globalThis.fetch = async (url, op = {}) => {
    const u = String(url);
    const corpo = op.body ? JSON.parse(op.body) : null;
    fora.push({ u, m: op.method || 'GET', corpo, h: op.headers || {} });
    if (u.startsWith('https://brasilapi.com.br/api/cnpj/v1/')) return u.endsWith('00000000000000') ? resp({}, 404) : resp({ razao_social: 'FORNECEDOR LTDA', nome_fantasia: 'Gel Bom', descricao_situacao_cadastral: 'ATIVA', ddd_telefone_1: '6133334444', email: 'VENDAS@GEL.COM', logradouro: 'Rua A', numero: '1', municipio: 'Brasília', uf: 'DF', cep: '70000000' });
    if (u.startsWith('https://graph.facebook.com/') && u.includes('/998877?')) return resp({ id: '998877', ad_name: 'Anúncio Axila', campaign_name: 'Black Friday', form_id: '55', field_data: [{ name: 'full_name', values: ['Maria Lead'] }, { name: 'phone_number', values: ['+5561988887777'] }, { name: 'email', values: ['maria@ex.com'] }, { name: 'qual_area', values: ['Axila'] }] });
    if (u.startsWith('https://graph.facebook.com/') && u.includes('/events?')) return resp({ events_received: 1 });
    if (u === 'https://api.mercadopago.com/users/me') return resp({ id: 1, nickname: 'CLINICA' });
    if (u.startsWith('https://api.mercadopago.com/terminals/v1/list')) return resp({ data: { terminals: [{ id: 'NEWLAND_N950__N950NCB801293324', operating_mode: 'STANDALONE' }] } });
    if (u.startsWith('https://api.mercadopago.com/terminals/v1/setup')) return resp(corpo);
    if (u === 'https://api.mercadopago.com/v1/orders' && op.method === 'POST') { const id = `ORD${Object.keys(ordens).length + 1}`; ordens[id] = { id, status: 'created', ...corpo }; return resp(ordens[id], 201); }
    if (u.startsWith('https://api.mercadopago.com/v1/orders/')) { const id = u.split('/')[5]; return ordens[id] ? resp(ordens[id]) : resp({ message: 'not found' }, 404); }
    return fetchReal(url, op);
  };
  const cfg = lerConfig({ databaseUrl: process.env.TEST_DATABASE_URL || '', dataDir: 'memory://', logger: false, publicUrl: 'https://crm.exemplo.com' });
  cfg.emailTransporte = { sendMail: async (m) => { emails.push(m); return { messageId: 'x' }; } };
  app = await criarApp(cfg);
  admin = cookieDe(await req('POST', '/api/configurar', null, { nome: 'Admin', login: 'admin', senha: 'umaSenhaBoa1' }));
  await req('PUT', '/api/dados/config/clinica', admin, {
    nome: 'Clínica Teste', contas: [{ id: 'ct1', nome: 'MP', tipo: 'gateway' }],
    areas: [{ id: 'a1', nome: 'Axila', preco: 100, duracao: 15 }], salas: [{ id: 's1', nome: 'Sala 1' }],
    profissionais: [
      { id: 'm0', nome: 'Gina Gerente', funcao: 'gerente', ativo: true, email: 'gina@ex.com' },
      { id: 'm1', nome: 'Vera Vendas', funcao: 'vendas', ativo: true },
      { id: 'm2', nome: 'Ana Aplicadora', funcao: 'aplicadora', ativo: true },
      { id: 'm3', nome: 'Bia Aplicadora', funcao: 'aplicadora', ativo: true }],
  });
  const cks = {};
  for (const [membroId, login] of [['m0', 'gina'], ['m1', 'vera'], ['m2', 'ana']]) {
    const c = (await req('POST', '/api/admin/usuarios', admin, { membroId, login })).json();
    const ck = cookieDe(await req('POST', '/api/entrar', null, { login, senha: c.senhaTemporaria }));
    assert.equal((await req('POST', '/api/eu/senha', ck, { atual: c.senhaTemporaria, nova: 'senhaPessoal9' })).statusCode, 200);
    cks[login] = ck;
  }
  ({ gina: gerente, vera: vendas, ana: aplicadora } = cks);
});
after(async () => { globalThis.fetch = fetchReal; await app.close(); });

const dados = async (ck) => (await req('GET', '/api/dados', ck)).json().colecoes;

test('missão: gerência cria para uma função inteira; cada pessoa vê só as dela', async () => {
  const r = await req('POST', '/api/missoes', gerente, { titulo: 'Limpar as ponteiras', funcao: 'aplicadora', prazo: hoje(), passos: ['Ponteira 1', 'Ponteira 2'] });
  assert.equal(r.statusCode, 200);
  assert.equal(r.json().ids.length, 2, 'uma missão para cada aplicadora');
  const daAna = (await dados(aplicadora)).missoes;
  assert.equal(daAna.length, 1);
  assert.equal(daAna[0].resp, 'm2');
  assert.equal((await dados(vendas)).missoes.length, 0, 'vendas não vê missão das outras');
  assert.equal((await dados(gerente)).missoes.length, 2, 'gerência vê todas');
});

test('missão: só quem gerencia cria para os outros; escrita direta é bloqueada', async () => {
  assert.equal((await req('POST', '/api/missoes', vendas, { titulo: 'X', resp: ['m2'] })).statusCode, 403);
  assert.equal((await req('PUT', '/api/dados/missoes/abc', gerente, { titulo: 'burla', resp: 'm1' })).statusCode, 403);
  assert.equal((await req('POST', '/api/missoes', gerente, { resp: ['m2'] })).statusCode, 400, 'sem título');
});

test('missão: despacho, passos, adiamento e conferência', async () => {
  const { ids: [id] } = (await req('POST', '/api/missoes', gerente, { titulo: 'Ligar para Joana', resp: ['m1'], prazo: hoje(), conferir: true, passos: ['Ligar'] })).json();
  assert.equal((await req('POST', `/api/missoes/${id}/despacho`, aplicadora, { tipo: 'resolvido' })).statusCode, 403, 'missão de outra pessoa');
  assert.equal((await req('POST', `/api/missoes/${id}/passo`, vendas, { i: 0, ok: true })).statusCode, 200);
  assert.equal((await req('POST', `/api/missoes/${id}/despacho`, vendas, { tipo: 'amanha' })).statusCode, 400, 'adiar exige motivo');
  for (let i = 0; i < 3; i++) assert.equal((await req('POST', `/api/missoes/${id}/despacho`, vendas, { tipo: 'amanha', texto: 'Não atendeu' })).statusCode, 200);
  let m = (await dados(gerente)).missoes.find((x) => x.id === id);
  assert.equal(m.adiamentos, 3);
  assert.equal(m.alerta, true, '3º adiamento gera alerta para a gerência');
  assert.ok(m.prazo > hoje());
  assert.equal(m.passos[0].ok, true);
  const r = await req('POST', `/api/missoes/${id}/despacho`, vendas, { tipo: 'resolvido', texto: 'Pagou' });
  assert.equal(r.json().status, 'conferir');
  assert.equal((await req('POST', `/api/missoes/${id}/despacho`, vendas, { tipo: 'parcial', texto: 'x' })).statusCode, 409, 'aguardando conferência');
  assert.equal((await req('POST', `/api/missoes/${id}/conferir`, vendas, { acao: 'encerrar' })).statusCode, 403);
  assert.equal((await req('POST', `/api/missoes/${id}/conferir`, gerente, { acao: 'devolver' })).statusCode, 400, 'devolver exige comentário');
  assert.equal((await req('POST', `/api/missoes/${id}/conferir`, gerente, { acao: 'devolver', texto: 'Faltou o comprovante' })).statusCode, 200);
  await req('POST', `/api/missoes/${id}/despacho`, vendas, { tipo: 'resolvido', texto: 'Comprovante anexado' });
  assert.equal((await req('POST', `/api/missoes/${id}/conferir`, gerente, { acao: 'encerrar' })).statusCode, 200);
  m = (await dados(vendas)).missoes.find((x) => x.id === id);
  assert.equal(m.status, 'encerrada');
  assert.deepEqual(m.despachos.map((d) => d.tipo), ['amanha', 'amanha', 'amanha', 'resolvido', 'devolvida', 'resolvido', 'conferida']);
});

test('aviso: só confirma leitura', async () => {
  const { ids: [id] } = (await req('POST', '/api/missoes', admin, { titulo: 'Nova regra de uniforme', tipo: 'aviso', resp: ['m2'] })).json();
  assert.equal((await req('POST', `/api/missoes/${id}/despacho`, aplicadora, { tipo: 'resolvido' })).statusCode, 400);
  assert.equal((await req('POST', `/api/missoes/${id}/despacho`, aplicadora, { tipo: 'ciente' })).json().status, 'encerrada');
});

test('próximo dia útil pula o domingo', () => {
  assert.equal(proximoDiaUtil({}, '2026-12-05'), '2026-12-07'); // sábado → segunda
  assert.equal(proximoDiaUtil({}, '2026-12-07'), '2026-12-08');
});

test('rotina diária cria uma missão por pessoa, uma vez por dia', async () => {
  await req('PUT', '/api/dados/rotinas/r1', gerente, { titulo: 'Checklist de abertura', freq: 'semanal', dias: [0, 1, 2, 3, 4, 5, 6], resp: ['m1', 'm2'], ativo: true, passos: ['Ligar o ar'] });
  await app.rodadaMissoes();
  await app.rodadaMissoes();
  const ms = (await dados(gerente)).missoes.filter((m) => m.rotinaId === 'r1');
  assert.equal(ms.length, 2);
  assert.equal(ms[0].passos[0].t, 'Ligar o ar');
  assert.equal((await req('PUT', '/api/dados/rotinas/r2', vendas, { titulo: 'x' })).statusCode, 403, 'vendas não cria rotina');
});

test('missões automáticas: parcela atrasada e lead sem contato, sem pegar o passado', async () => {
  const velho = somar(hoje(), -40);
  await req('PUT', '/api/dados/pagamentos/pVelho', admin, { clienteId: '', descricao: 'Antiga', valor: 50, vencimento: velho, status: 'pendente' });
  await req('PUT', '/api/dados/pagamentos/pAtras', admin, { clienteId: '', descricao: 'Pacote', valor: 100, vencimento: somar(hoje(), -3), status: 'pendente' });
  assert.equal((await req('POST', '/api/missoes/config', vendas, { auto: {} })).statusCode, 403);
  assert.equal((await req('POST', '/api/missoes/config', gerente, { auto: { atraso: { on: true, dias: 3, resp: 'm1' }, npsBaixo: { on: true } } })).statusCode, 200);
  await app.rodadaMissoes();
  const ms = (await dados(gerente)).missoes.filter((m) => m.auto);
  assert.ok(ms.some((m) => m.id === 'a_atraso_pAtras' && m.resp === 'm1'));
  assert.ok(!ms.some((m) => m.id === 'a_atraso_pVelho'), 'parcela de antes de ligar não gera missão');
  await req('PUT', '/api/dados/nps/n1', admin, { clienteId: '', nota: 3, data: hoje(), comentario: 'Doeu' });
  await app.rodadaMissoes();
  const nps = (await dados(gerente)).missoes.find((m) => m.id === 'a_nps_n1');
  assert.equal(nps.resp, 'm0', 'vai para a gerência');
  assert.equal(nps.prioridade, 'urgente');
  // A configuração das missões não se perde quando alguém salva as Configurações pela tela.
  const cfg = (await req('GET', '/api/dados', admin)).json().config;
  delete cfg.missoes;
  await req('PUT', '/api/dados/config/clinica', admin, cfg);
  assert.equal((await req('GET', '/api/dados', admin)).json().config.missoes.auto.atraso.on, true);
});

test('cobrança: uma missão por cliente, que acompanha as parcelas e fecha quando tudo é pago', async () => {
  const cobr = async () => (await dados(gerente)).missoes.filter((m) => m.auto?.cliente === 'cCob');
  await req('PUT', '/api/dados/clientes/cCob', admin, { nome: 'Cliente Cobrança', tel: '61999990001' });
  for (const [id, d] of [['pc1', -5], ['pc2', -4]]) await req('PUT', `/api/dados/pagamentos/${id}`, admin, { clienteId: 'cCob', descricao: 'Pacote', valor: 100, vencimento: somar(hoje(), d), status: 'pendente' });
  // Ligada hoje, a regra olha o que venceu desde 3 dias atrás: as duas acima são de antes e não entram.
  await app.rodadaMissoes();
  assert.equal((await cobr()).length, 0);
  for (const id of ['pc3', 'pc4']) await req('PUT', `/api/dados/pagamentos/${id}`, admin, { clienteId: 'cCob', descricao: 'Pacote', valor: 100, vencimento: somar(hoje(), -3), status: 'pendente' });
  await app.rodadaMissoes(); await app.rodadaMissoes();
  let [m, outra] = await cobr();
  assert.equal(outra, undefined);
  assert.equal(m.titulo, 'Cobrar 2 parcelas atrasadas: Cliente Cobrança');
  assert.deepEqual(m.auto.parcelas, ['pc3', 'pc4']);
  await req('PATCH', '/api/dados/pagamentos/pc3', admin, { status: 'pago', pagoEm: hoje() });
  await app.rodadaMissoes();
  [m] = await cobr();
  assert.equal(m.status, 'aberta');
  assert.equal(m.titulo, 'Cobrar parcela atrasada: Cliente Cobrança');
  await req('PATCH', '/api/dados/pagamentos/pc4', admin, { status: 'pago', pagoEm: hoje() });
  await app.rodadaMissoes();
  [m] = await cobr();
  assert.equal(m.status, 'encerrada');
  assert.equal(m.despachos.at(-1).tipo, 'paga');
});

test('apagar missão: só a administração, e a automática não volta', async () => {
  const { ids: [id] } = (await req('POST', '/api/missoes', gerente, { titulo: 'Criada por engano', resp: ['m2'] })).json();
  assert.equal((await req('POST', `/api/missoes/${id}/apagar`, gerente, {})).statusCode, 403);
  assert.equal((await req('POST', `/api/missoes/${id}/apagar`, admin, {})).statusCode, 200);
  assert.equal((await req('POST', `/api/missoes/${id}/apagar`, admin, {})).statusCode, 404);
  assert.ok((await dados(admin)).missoes.some((m) => m.id === 'a_nps_n1'));
  for (const x of ['a_nps_n1', 'a_atraso_pAtras']) assert.equal((await req('POST', `/api/missoes/${x}/apagar`, admin, {})).statusCode, 200);
  const rot = (await dados(admin)).missoes.find((m) => m.rotinaId === 'r1');
  assert.equal((await req('POST', `/api/missoes/${rot.id}/apagar`, admin, {})).statusCode, 200);
  await app.rodadaMissoes();
  const ids = (await dados(admin)).missoes.map((m) => m.id);
  for (const x of [id, 'a_nps_n1', 'a_atraso_pAtras', rot.id]) assert.ok(!ids.includes(x), x);
  assert.equal((await req('POST', '/api/missoes/a_nps_n1/despacho', admin, { tipo: 'resolvido' })).statusCode, 404);
});

test('missões automáticas: pacote importado não vira missão, e cada regra tem no máximo 30 abertas', async () => {
  assert.equal((await req('POST', '/api/missoes/config', gerente, { auto: { atraso: { on: true, dias: 3, resp: 'm1' }, npsBaixo: { on: true }, semAgenda: { on: true, resp: 'm1' } } })).statusCode, 200);
  for (let i = 0; i < 33; i++) await req('PUT', `/api/dados/pacotes/pkAuto${i}`, admin, { clienteId: '', nome: 'Pacote', areas: [], sessoes: 5, valor: 0, status: 'ativo', ...(i < 2 ? { importado: true } : {}) });
  await app.db.query("update docs set criado_em = now() - interval '3 days' where col = 'pacotes' and id like 'pkAuto%'");
  await app.store.gravar('config', 'clinica', (a) => ({ ...a, missoes: { ...a.missoes, auto: { ...a.missoes.auto, semAgenda: { ...a.missoes.auto.semAgenda, desde: '2026-01-01' } } } }));
  await app.rodadaMissoes(); await app.rodadaMissoes();
  const ms = (await dados(gerente)).missoes.filter((m) => m.auto?.regra === 'semagenda');
  assert.equal(ms.length, 30);
  assert.ok(!ms.some((m) => ['a_semagenda_pkAuto0', 'a_semagenda_pkAuto1'].includes(m.id)));
});

test('agenda no celular: link .ics com iniciais, sem telefone', async () => {
  await req('PUT', '/api/dados/clientes/c1', admin, { nome: 'Joana Maria Silva', tel: '61999990000' });
  await req('PUT', '/api/dados/agendamentos/g1', admin, { clienteId: 'c1', profissionalId: 'm2', data: hoje(), hora: '23:50', duracao: 30, areas: ['a1'], salaId: 's1', status: 'agendado' });
  await req('PUT', '/api/dados/agendamentos/g2', admin, { clienteId: 'c1', profissionalId: 'm3', data: hoje(), hora: '10:00', duracao: 30, areas: ['a1'], status: 'agendado' });
  const r = (await req('POST', '/api/agenda/link', aplicadora, {})).json();
  assert.match(r.webcal, /^webcal:/);
  const cal = await app.inject({ method: 'GET', url: new URL(r.url).pathname });
  assert.equal(cal.statusCode, 200);
  assert.match(cal.headers['content-type'], /text\/calendar/);
  assert.match(cal.body, /SUMMARY:J\.M\.S\. · Axila/);
  assert.match(cal.body, /DTEND;TZID=America\/Sao_Paulo:\d{8}T002000/, 'sessão que passa da meia-noite');
  assert.ok(!cal.body.includes('99999'), 'sem telefone');
  assert.ok(!cal.body.includes('10:00') && !cal.body.includes('T100000'), 'só a agenda dela');
  const r2 = (await req('POST', '/api/agenda/link', aplicadora, {})).json();
  assert.equal((await app.inject({ method: 'GET', url: new URL(r.url).pathname })).statusCode, 404, 'link antigo deixa de valer');
  assert.equal((await app.inject({ method: 'GET', url: new URL(r2.url).pathname })).statusCode, 200);
  assert.equal((await req('POST', '/api/agenda/link', vendas, { membroId: 'm2' })).statusCode, 403);
});

test('notificações: inscrição do aparelho e chave pública', async () => {
  const k = (await req('GET', '/api/push/chave', vendas)).json().chave;
  assert.ok(k.length > 60);
  assert.equal((await req('POST', '/api/push/inscrever', vendas, { sub: { endpoint: 'http://inseguro' } })).statusCode, 400);
  assert.equal((await req('POST', '/api/push/inscrever', vendas, { sub: { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: { p256dh: 'x', auth: 'y' } } })).statusCode, 200);
  assert.equal((await req('GET', '/api/push/estado', vendas)).json().inscricoes, 1);
  assert.equal((await dados(admin)).missoes !== undefined, true);
  await req('POST', '/api/push/sair', vendas, { endpoint: 'https://fcm.googleapis.com/fcm/send/abc' });
  assert.equal((await req('GET', '/api/push/estado', vendas)).json().inscricoes, 0);
});

test('CNPJ pela BrasilAPI', async () => {
  const r = (await req('GET', '/api/cnpj/12.345.678/0001-90', vendas));
  assert.equal(r.statusCode, 404, 'barra na URL não é aceita');
  const ok = (await req('GET', '/api/cnpj/12345678000190', vendas)).json();
  assert.equal(ok.nome, 'Gel Bom');
  assert.equal(ok.email, 'vendas@gel.com');
  assert.equal((await req('GET', '/api/cnpj/00000000000000', vendas)).statusCode, 404);
});

test('e-mail: configuração só da administração, teste e recibo automático', async () => {
  assert.equal((await req('POST', '/api/admin/email', gerente, {})).statusCode, 403);
  assert.equal((await req('POST', '/api/admin/email', admin, { senhaSmtp: 'linha1\nlinha2', remetente: 'naoresponda@clinica.com' })).statusCode, 400, 'senha com quebra de linha');
  assert.equal((await req('POST', '/api/admin/email', admin, { servidor: 'http://x', remetente: 'naoresponda@clinica.com' })).statusCode, 400, 'servidor inválido');
  assert.equal((await req('POST', '/api/admin/email', admin, { senhaSmtp: 'Senha-da-conta-1', remetente: 'naoresponda@clinica.com', responderPara: 'contato@clinica.com', ativo: true, recibo: true, senha: true })).statusCode, 200);
  const cf = (await req('GET', '/api/admin/email', admin)).json();
  assert.equal(cf.senhaSmtp.configurado, true);
  assert.equal(cf.servidor, 'smtp.hostinger.com');
  assert.ok(!JSON.stringify(cf).includes('Senha-da-conta-1'), 'a senha não volta para a tela');
  emails.length = 0;
  assert.equal((await req('POST', '/api/admin/email/teste', admin, { para: 'eu@ex.com' })).statusCode, 200);
  assert.equal(emails[0].to, 'eu@ex.com');
  assert.equal(emails[0].from.address, 'naoresponda@clinica.com');
  assert.equal(emails[0].replyTo, 'contato@clinica.com');
  await req('PUT', '/api/dados/clientes/c2', admin, { nome: 'Rita Souza', email: 'rita@ex.com' });
  await req('PUT', '/api/dados/pagamentos/pg2', admin, { clienteId: 'c2', descricao: 'Pacote axila', valor: 150, vencimento: hoje(), status: 'pendente' });
  emails.length = 0;
  await req('PATCH', '/api/dados/pagamentos/pg2', admin, { status: 'pago', pagoEm: hoje(), forma: 'pix' });
  await new Promise((r) => setTimeout(r, 200));
  const env = emails[0];
  assert.ok(env, 'recibo enviado');
  assert.equal(env.to.address, 'rita@ex.com');
  assert.match(env.html, /R\$\s?150,00/);
});

test('e-mail de compra confirmada quando o pedido do site é pago', async () => {
  assert.equal((await req('POST', '/api/admin/email', admin, { remetente: 'naoresponda@clinica.com', responderPara: 'contato@clinica.com', ativo: true, compra: true })).statusCode, 200);
  await req('PUT', '/api/dados/pedidosSite/ps1', admin, { status: 'aguardando', nome: 'Lia Moraes', email: 'lia@ex.com', tel: '61999990000', total: 1299.9, desconto: 100, cupom: { codigo: 'BEMVINDA' }, itens: [{ nome: 'Axila 10 sessões', sessoes: 10, valor: 1399.9 }] });
  emails.length = 0;
  await req('PATCH', '/api/dados/pedidosSite/ps1', admin, { status: 'pago', formaPaga: 'credito', parcelas: 10, reserva: { data: '2026-12-20', hora: '10:00' } });
  await new Promise((r) => setTimeout(r, 200));
  const m = emails.find((e) => /Compra confirmada/.test(e.subject));
  assert.ok(m, 'confirmação enviada');
  assert.equal(m.to.address, 'lia@ex.com');
  assert.match(m.html, /Axila 10 sessões/);
  assert.match(m.html, /R\$\s?1\.299,90/);
  assert.match(m.html, /Cartão de crédito em 10x/);
  assert.match(m.html, /BEMVINDA/);
  assert.match(m.html, /20\/12\/2026, às 10:00/);
  assert.match(m.html, /7 dias corridos/);
  emails.length = 0;
  await req('PATCH', '/api/dados/pedidosSite/ps1', admin, { obs: 'x' });
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(emails.length, 0, 'não reenvia');
  await req('PUT', '/api/dados/pedidosSite/ps2', admin, { status: 'aguardando', nome: 'Ana', email: 'ana@ex.com', total: 50, itens: [{ nome: 'Buço', valor: 50 }] });
  await req('POST', '/api/admin/email', admin, { remetente: 'naoresponda@clinica.com', ativo: true, compra: false });
  await req('PATCH', '/api/dados/pedidosSite/ps2', admin, { status: 'pago' });
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(emails.length, 0, 'desmarcado não envia');
  await req('POST', '/api/admin/email', admin, { remetente: 'naoresponda@clinica.com', ativo: true, recibo: true, senha: true });
});

test('esqueci minha senha: link por e-mail, vale uma vez e derruba as sessões', async () => {
  emails.length = 0;
  const r = await req('POST', '/api/publico/senha/esqueci', null, { login: 'gina' });
  assert.equal(r.statusCode, 200);
  const r2 = await req('POST', '/api/publico/senha/esqueci', null, { login: 'naoexiste' });
  assert.equal(r2.json().msg, r.json().msg, 'mesma resposta, exista ou não');
  await new Promise((x) => setTimeout(x, 100));
  const em = emails[0];
  assert.equal(em.to.address, 'gina@ex.com');
  const tk = em.html.match(/redefinir=([A-Za-z0-9_-]+)/)[1];
  assert.equal((await req('POST', '/api/publico/senha/redefinir', null, { token: tk, nova: '123' })).statusCode, 400);
  assert.equal((await req('POST', '/api/publico/senha/redefinir', null, { token: tk, nova: 'outraSenha77' })).statusCode, 200);
  assert.equal((await req('POST', '/api/publico/senha/redefinir', null, { token: tk, nova: 'outraSenha88' })).statusCode, 400, 'link só vale uma vez');
  assert.equal((await req('GET', '/api/dados', gerente)).statusCode, 401, 'sessão antiga caiu');
  const e = await req('POST', '/api/entrar', null, { login: 'gina', senha: 'outraSenha77' });
  assert.equal(e.statusCode, 200);
  gerente = cookieDe(e);
});

test('Meta: verificação do webhook, assinatura e lead criado', async () => {
  const cfgMeta = (await req('GET', '/api/admin/meta', admin)).json();
  const v = await app.inject({ method: 'GET', url: `/api/webhooks/meta?hub.mode=subscribe&hub.verify_token=${cfgMeta.verifyToken}&hub.challenge=42` });
  assert.equal(v.body, '42');
  assert.equal((await app.inject({ method: 'GET', url: '/api/webhooks/meta?hub.mode=subscribe&hub.verify_token=errado&hub.challenge=42' })).statusCode, 403);
  await req('POST', '/api/admin/meta', admin, { appSecret: 'segredo-do-app-0123456789', pageToken: 'EAAtokenpagina0123456789', leads: true, capi: true, datasetId: '123456', capiToken: 'EAAtokencapi0123456789' });
  const corpo = JSON.stringify({ object: 'page', entry: [{ changes: [{ field: 'leadgen', value: { leadgen_id: '998877' } }] }] });
  const ass = 'sha256=' + crypto.createHmac('sha256', 'segredo-do-app-0123456789').update(corpo).digest('hex');
  assert.equal((await app.inject({ method: 'POST', url: '/api/webhooks/meta', payload: corpo, headers: { 'content-type': 'application/json', 'x-hub-signature-256': 'sha256=00' } })).statusCode, 401);
  const r = await app.inject({ method: 'POST', url: '/api/webhooks/meta', payload: corpo, headers: { 'content-type': 'application/json', 'x-hub-signature-256': ass } });
  assert.equal(r.statusCode, 200);
  const l = (await dados(vendas)).leads.find((x) => x.id === 'meta_998877');
  assert.equal(l.nome, 'Maria Lead');
  assert.equal(l.campanha, 'Black Friday');
  assert.match(l.obs, /qual area: Axila/);
  // Venda de quem veio do anúncio vai para a API de Conversões (com telefone cifrado).
  await req('PUT', '/api/dados/clientes/c3', admin, { nome: 'Maria Lead', tel: '(61) 98888-7777', leadId: 'meta_998877' });
  fora.length = 0;
  await req('PUT', '/api/dados/vendas/v3', admin, { clienteId: 'c3', total: 900, data: hoje() });
  await new Promise((x) => setTimeout(x, 200));
  const ev = fora.find((f) => f.u.includes('/123456/events?'));
  assert.ok(ev, 'compra enviada');
  assert.equal(ev.corpo.data[0].event_name, 'Purchase');
  assert.equal(ev.corpo.data[0].user_data.ph[0], crypto.createHash('sha256').update('5561988887777').digest('hex'));
  assert.ok(!JSON.stringify(ev.corpo).includes('Maria'), 'nome não vai');
});

test('leadDaMeta junta nome e sobrenome', () => {
  const l = leadDaMeta({ id: '1', field_data: [{ name: 'first_name', values: ['Ana'] }, { name: 'last_name', values: ['Lima'] }] });
  assert.equal(l.nome, 'Ana Lima');
});

test('maquininha Point: escolher, cobrar e baixar sozinha', async () => {
  assert.equal((await req('PUT', '/api/admin/mercadopago', admin, { token: 'APP_USR-1234567890123456-123456-abcdefabcdefabcdefabcdefabcdefab-123456789' })).statusCode, 200);
  const ter = (await req('GET', '/api/admin/mp-point/terminais', admin)).json();
  assert.equal(ter.terminais[0].modo, 'STANDALONE');
  assert.equal((await req('POST', '/api/admin/mp-point', admin, { terminalId: ter.terminais[0].id, pdv: true })).statusCode, 200);
  assert.ok(fora.some((f) => f.u.endsWith('/terminals/v1/setup') && f.corpo.terminals[0].operating_mode === 'PDV'));
  await req('PUT', '/api/dados/pagamentos/pg4', admin, { clienteId: 'c2', descricao: 'Sessão', valor: 80, vencimento: hoje(), status: 'pendente' });
  const r = await req('POST', '/api/pagamentos/pg4/maquininha', vendas, { tipo: 'credit_card', parcelas: 3 });
  assert.equal(r.statusCode, 200, r.body);
  const o = ordens[r.json().ordemId];
  assert.equal(o.transactions.payments[0].amount, '80.00');
  assert.equal(o.config.point.terminal_id, ter.terminais[0].id);
  assert.equal(o.config.payment_method.default_installments, 3);
  assert.equal((await req('GET', '/api/pagamentos/pg4/maquininha', vendas)).json().pago, false);
  Object.assign(o, { status: 'processed', status_detail: 'accredited', transactions: { payments: [{ id: 'PAY1', status: 'processed', payment_method: { type: 'credit_card', installments: 3 } }] } });
  assert.equal((await req('GET', '/api/pagamentos/pg4/maquininha', vendas)).json().pago, true);
  const p = (await dados(admin)).pagamentos.find((x) => x.id === 'pg4');
  assert.equal(p.status, 'validado');
  assert.equal(p.forma, 'credito');
  assert.equal(p.baixaAutomatica.provedor, 'mercadopago-point');
  assert.equal((await req('POST', '/api/pagamentos/pg4/maquininha', vendas, {})).statusCode, 409, 'já paga');
  assert.equal((await req('POST', '/api/pagamentos/pg4/maquininha', aplicadora, {})).statusCode, 403);
});
