// Testes da fundação dos agentes de IA (etapa 1): permissões, tetos por agente, chave por agente,
// interruptor geral, Base da clínica, registro das chamadas e aprovações pelas missões.
// A IA (Anthropic) e o WhatsApp (Meta) são respondidos por um fetch de mentira.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { lerConfig } from '../server/config.js';
import { criarApp } from '../server/app.js';
import { montarSistema, BASE_PADRAO } from '../server/robo.js';
import { limparSecoes, textoDaBase } from '../server/agentes.js';

const H = { 'x-sl': '1' };
const SEGREDO = 'segredoDoAppMeta1234';
const CHAVE_GERAL = 'sk-ant-api03-chaveGeralDeTeste0123456789';
const CHAVE_WA = 'sk-ant-api03-chaveDoWhatsApp0123456789xyz';
let app, admin, vendas;
const fetchReal = globalThis.fetch;
let enviados = [];
let pedidosIA = [];
let chavesUsadas = [];
let roteiro = [];

function cookieDe(res) {
  const c = res.headers['set-cookie'];
  return (Array.isArray(c) ? c : [c]).find((x) => x && x.startsWith('sl_sessao=')).split(';')[0];
}
const req = (method, url, cookie, payload) => app.inject({ method, url, payload, headers: { ...H, ...(cookie ? { cookie } : {}) } });
const resp = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json' } });
const iaTexto = (t) => ({ content: [{ type: 'text', text: t }], stop_reason: 'end_turn' });
const iaFerramenta = (name, input) => ({ content: [{ type: 'tool_use', id: `tu_${crypto.randomBytes(4).toString('hex')}`, name, input }], stop_reason: 'tool_use' });

async function receber(de, t) {
  const corpo = { object: 'whatsapp_business_account', entry: [{ id: 'WABA', changes: [{ field: 'messages', value: { messaging_product: 'whatsapp', metadata: { phone_number_id: '111222333' }, contacts: [{ wa_id: de, profile: { name: 'Fulana' } }], messages: [{ from: de, id: `wamid.${crypto.randomBytes(6).toString('hex')}`, timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: t } }] } }] }] };
  const bruto = JSON.stringify(corpo);
  const r = await app.inject({ method: 'POST', url: '/api/webhooks/whatsapp', payload: bruto, headers: { 'content-type': 'application/json', 'x-hub-signature-256': `sha256=${crypto.createHmac('sha256', SEGREDO).update(bruto).digest('hex')}` } });
  assert.equal(r.statusCode, 200);
  await app.roboOcioso();
}
const dados = async (ck) => (await req('GET', '/api/dados', ck)).json().colecoes;

before(async () => {
  globalThis.fetch = async (url, op = {}) => {
    const u = String(url);
    const corpo = op.body ? JSON.parse(op.body) : null;
    if (u.startsWith('https://api.anthropic.com/v1/messages')) {
      pedidosIA.push(corpo);
      { const h = new Headers(op.headers); chavesUsadas.push(h.get('x-api-key') || (h.get('authorization') || '').replace(/^Bearer /, '')); }
      const prox = roteiro.shift();
      if (!prox) return resp({ type: 'error', error: { type: 'api_error', message: 'sem roteiro' } }, 500);
      return resp({ id: 'msg_1', type: 'message', role: 'assistant', model: corpo.model, usage: { input_tokens: 1000, output_tokens: 200, cache_read_input_tokens: 3000, cache_creation_input_tokens: 0 }, ...(typeof prox === 'function' ? prox(corpo) : prox) });
    }
    if (u.startsWith('https://graph.facebook.com/') && u.endsWith('/messages')) {
      if (corpo.status === 'read') return resp({ success: true });
      enviados.push(corpo);
      return resp({ messages: [{ id: `wamid.out${enviados.length}` }] });
    }
    return fetchReal(url, op);
  };
  app = await criarApp(lerConfig({ databaseUrl: process.env.TEST_DATABASE_URL || '', dataDir: 'memory://', logger: false, publicUrl: 'https://crm.exemplo.com' }));
  admin = cookieDe(await req('POST', '/api/configurar', null, { nome: 'Admin', login: 'admin', senha: 'umaSenhaBoa1' }));
  await req('PUT', '/api/dados/config/clinica', admin, {
    nome: 'Soft Laser Teste',
    areas: [{ id: 'a1', nome: 'Axila', preco: 100, duracao: 15 }],
    salas: [{ id: 's1', nome: 'Sala 1' }],
    profissionais: [{ id: 'm0', nome: 'Lucas Admin', funcao: 'admin', ativo: true }, { id: 'm1', nome: 'Vera Vendas', funcao: 'vendas', ativo: true }],
  });
  const c = (await req('POST', '/api/admin/usuarios', admin, { membroId: 'm1', login: 'vera' })).json();
  const ck = cookieDe(await req('POST', '/api/entrar', null, { login: 'vera', senha: c.senhaTemporaria }));
  await req('POST', '/api/eu/senha', ck, { atual: c.senhaTemporaria, nova: 'senhaPessoal9' });
  vendas = ck;
});
after(async () => { globalThis.fetch = fetchReal; await app.close(); });

test('permissões: só a administração vê e configura os agentes; ninguém grava as coleções da IA direto', async () => {
  for (const url of ['/api/admin/agentes', '/api/admin/agentes/base', '/api/admin/agentes/registro', '/api/admin/agentes/aprovacoes']) {
    assert.equal((await req('GET', url, vendas)).statusCode, 403, url);
  }
  assert.equal((await req('POST', '/api/admin/agentes/pausa', vendas, { pausar: true })).statusCode, 403);
  for (const col of ['iaUso', 'iaRegistro', 'iaAprovacoes', 'iaRelatorios', 'iaPerguntas', 'iaConteudo', 'iaRotinas']) {
    assert.equal((await req('PUT', `/api/dados/${col}/x1`, admin, { status: 'aprovado' })).statusCode, 403, col);
  }
});

test('visão geral: só o robô do WhatsApp roda no sistema; os outros quatro foram para o Claude', async () => {
  const g = (await req('GET', '/api/admin/agentes', admin)).json();
  assert.deepEqual(g.agentes.map((a) => a.id), ['whatsapp']);
  assert.equal(g.agentes[0].teto, 50);
  assert.equal(g.meta.teto, 40);
  assert.equal(g.pausaGeral, false);
  assert.deepEqual((await req('GET', '/api/admin/agentes/base', admin)).json().agentes.map((a) => a.id), ['whatsapp']);
});

test('tetos e chaves: valida a chave, guarda cifrada e não devolve para a tela', async () => {
  assert.equal((await req('POST', '/api/admin/agentes', admin, { chaveGeral: 'errada' })).statusCode, 400);
  const r = await req('POST', '/api/admin/agentes', admin, { chaveGeral: CHAVE_GERAL, chave_whatsapp: CHAVE_WA, cotacaoDolar: 5.6, tetoWhatsapp: 45, meta: { teto: 35 } });
  assert.equal(r.statusCode, 200, r.body);
  const g = (await req('GET', '/api/admin/agentes', admin)).json();
  const por = Object.fromEntries(g.agentes.map((a) => [a.id, a]));
  assert.equal(por.whatsapp.teto, 45);
  assert.equal(g.meta.teto, 35);
  assert.equal(g.cotacaoDolar, 5.6);
  assert.equal(g.chaveGeral.final, '6789');
  assert.equal(por.whatsapp.chavePropria.final, '9xyz');
  assert.ok(!JSON.stringify(g).includes('chaveDoWhatsApp'), 'a chave não volta para a tela');
  const cfg = (await req('GET', '/api/dados', admin)).json().config;
  assert.equal(cfg.robo.tetoMensal, 45, 'o teto do WhatsApp é o mesmo do cartão do robô');
});

test('Base da clínica: texto inicial com a base do robô, salvar, conflito de versão e uso por agente', async () => {
  const b = (await req('GET', '/api/admin/agentes/base', admin)).json();
  assert.equal(b.versao, 0);
  const duvidas = b.secoes.find((s) => s.id === 'duvidas');
  assert.equal(duvidas.texto, BASE_PADRAO, 'a base de dúvidas do robô vira a seção Dúvidas frequentes');
  assert.ok(duvidas.usaEm.includes('whatsapp'));
  const secoes = [
    { id: 'duvidas', titulo: 'Dúvidas frequentes', texto: 'A avaliação é gratuita e leva 30 minutos.', usaEm: ['whatsapp', 'cerebro'] },
    { id: 'protocolos', titulo: 'Protocolos', texto: 'Ponteira resfriada a 5 graus antes de cada disparo.', usaEm: ['cerebro'] },
    { titulo: 'Inválida', texto: 'x', usaEm: ['agente-que-nao-existe'] },
  ];
  assert.equal((await req('POST', '/api/admin/agentes/base', admin, { versao: 0, secoes })).statusCode, 200);
  assert.equal((await req('POST', '/api/admin/agentes/base', admin, { versao: 0, secoes })).statusCode, 409, 'quem editou uma versão velha não sobrescreve');
  const b2 = (await req('GET', '/api/admin/agentes/base', admin)).json();
  assert.equal(b2.versao, 1);
  assert.equal(b2.atualizadoPor, 'Admin');
  assert.deepEqual(b2.secoes[2].usaEm, [], 'agente inexistente é ignorado');
  const config = (await req('GET', '/api/dados', admin)).json().config;
  const sistema = montarSistema(config);
  assert.match(sistema, /avaliação é gratuita e leva 30 minutos/);
  assert.ok(!sistema.includes('Ponteira resfriada'), 'seção só do cérebro não vai para o robô do WhatsApp');
  assert.match(textoDaBase(config, 'cerebro'), /Ponteira resfriada/);
  assert.equal(limparSecoes([{ id: 'a', titulo: 'A' }, { id: 'a', titulo: 'B' }]).map((s) => s.id).length, 2);
});

test('robô do WhatsApp usa a chave própria e cada resposta entra no registro, sem o texto da conversa', async () => {
  const r = await req('POST', '/api/admin/robo', admin, { ativo: true, token: 'EAAGtokenDeTesteDoWhatsApp0123456789', appSecret: SEGREDO, phoneNumberId: '111222333', informaPrecos: true, tetoMensal: 45 });
  assert.equal(r.statusCode, 200, r.body);
  pedidosIA = []; chavesUsadas = []; enviados = [];
  roteiro = [iaFerramenta('consultar_precos', {}), iaTexto('A axila sai por R$ 100.')];
  await receber('5561977770000', 'quanto custa a axila? meu segredo é 4321');
  assert.equal(pedidosIA.length, 2);
  assert.deepEqual(chavesUsadas, [CHAVE_WA, CHAVE_WA]);
  const reg = (await req('GET', '/api/admin/agentes/registro?agente=whatsapp', admin)).json().registros;
  assert.equal(reg.length, 1);
  assert.equal(reg[0].funcao, 'consultar_precos');
  assert.ok(reg[0].usd > 0);
  assert.ok(!JSON.stringify(reg).includes('4321'), 'o texto da cliente não entra no registro');
  const g = (await req('GET', '/api/admin/agentes', admin)).json();
  assert.ok(g.agentes.find((a) => a.id === 'whatsapp').uso.chamadas >= 2);
});

test('interruptor geral: pausa tudo na hora; a IA não é chamada e a conversa vai para a equipe', async () => {
  assert.equal((await req('POST', '/api/admin/agentes/pausa', admin, { pausar: true })).statusCode, 200);
  pedidosIA = []; enviados = [];
  roteiro = [iaTexto('não devia responder')];
  await receber('5561977771111', 'oi');
  assert.equal(pedidosIA.length, 0);
  const conv = (await dados(admin)).conversas.find((c) => c.id === 'wa_5561977771111');
  assert.equal(conv.modo, 'humano');
  assert.match(conv.motivo, /pausados/);
  assert.equal(await app.agentes.podeLembrete(), false, 'lembretes pagos também param');
  await req('POST', '/api/admin/agentes/pausa', admin, { pausar: false });
  assert.equal((await req('GET', '/api/admin/agentes', admin)).json().pausaGeral, false);
  roteiro = [];
});

test('aprovações: viram missão da administração; aprovar executa a ação e fecha a missão; não decide duas vezes', async () => {
  const ap = await app.agentes.pedirAprovacao({ agente: 'cerebro', tipo: 'base_secao', titulo: 'Texto novo sobre bronzeado', descricao: 'Pergunta sem resposta na base.', dados: { secaoId: 'duvidas', modo: 'acrescentar', texto: 'Pele bronzeada: esperar 15 dias sem sol.' } });
  const ms = (await dados(admin)).missoes.filter((m) => m.aprovacao === ap.id);
  assert.equal(ms.length, 1);
  assert.equal(ms[0].resp, 'm0');
  assert.match(ms[0].titulo, /^Aprovar:/);
  const lista = (await req('GET', '/api/admin/agentes/aprovacoes?status=pendente', admin)).json().aprovacoes;
  assert.equal(lista[0].agenteNome, 'Cérebro (Perguntar)');
  assert.equal((await req('POST', `/api/admin/agentes/aprovacoes/${ap.id}`, admin, { decisao: 'recusar' })).statusCode, 400, 'recusa pede motivo');
  assert.equal((await req('POST', `/api/admin/agentes/aprovacoes/${ap.id}`, vendas, { decisao: 'aprovar' })).statusCode, 403);
  const ok = await req('POST', `/api/admin/agentes/aprovacoes/${ap.id}`, admin, { decisao: 'aprovar' });
  assert.equal(ok.statusCode, 200, ok.body);
  const base = (await req('GET', '/api/admin/agentes/base', admin)).json();
  assert.match(base.secoes.find((s) => s.id === 'duvidas').texto, /30 minutos\.\nPele bronzeada/);
  const m = (await dados(admin)).missoes.find((x) => x.id === ms[0].id);
  assert.equal(m.status, 'encerrada');
  assert.match(m.despachos.at(-1).texto, /Aprovado por Admin/);
  assert.equal((await req('POST', `/api/admin/agentes/aprovacoes/${ap.id}`, admin, { decisao: 'recusar', motivo: 'x' })).statusCode, 409);
  const ap2 = await app.agentes.pedirAprovacao({ agente: 'cerebro', tipo: 'base_secao', titulo: 'Outro texto', dados: { texto: 'Promessa de resultado garantido' } });
  const rec = await req('POST', `/api/admin/agentes/aprovacoes/${ap2.id}`, admin, { decisao: 'recusar', motivo: 'promete resultado' });
  assert.equal(rec.statusCode, 200);
  assert.ok(!JSON.stringify((await req('GET', '/api/admin/agentes/base', admin)).json()).includes('garantido'), 'recusado não muda a base');
  await assert.rejects(app.agentes.pedirAprovacao({ agente: 'social', tipo: 'publicar_sem_acao', titulo: 'x' }), /sem ação/);
});

test('teto do robô: bloqueia no teto e os agentes aposentados nunca ligam', async () => {
  await req('POST', '/api/admin/agentes', admin, { tetoWhatsapp: 10 });
  assert.equal(await app.agentes.bloqueio('whatsapp'), null);
  await app.agentes.somarUso('whatsapp', 2); // 2 dólares × 5,6 passa de R$ 10
  assert.equal(await app.agentes.bloqueio('whatsapp'), 'teto');
  for (const id of ['cerebro', 'financeiro', 'estrategia', 'social']) {
    assert.equal(app.agentes.ativo(id), false);
    assert.equal(await app.agentes.bloqueio(id), 'aposentado');
  }
});

test('registro: guarda 90 dias e apaga o que passou do prazo', async () => {
  await app.agentes.registrar('cerebro', { funcao: 'resposta', quem: 'teste' });
  const antes = (await req('GET', '/api/admin/agentes/registro', admin)).json().registros.length;
  assert.ok(antes >= 1);
  assert.equal(await app.agentes.limparRegistro(), 0, 'nada de hoje sai com o prazo de 90 dias');
  assert.equal(await app.agentes.limparRegistro(-1), antes, 'com o corte depois de hoje, tudo sai');
  assert.equal((await req('GET', '/api/admin/agentes/registro', admin)).json().registros.length, 0);
});


test('agentes aposentados: ligar pela API não faz efeito e perguntar é recusado', async () => {
  assert.equal((await req('POST', '/api/admin/agentes', vendas, { por: { financeiro: { ativo: true } } })).statusCode, 403);
  await req('POST', '/api/admin/agentes', admin, { por: { financeiro: { ativo: true }, cerebro: { ativo: true }, social: { ativo: true }, estrategia: { ativo: true } } });
  pedidosIA = [];
  const r = await req('POST', '/api/agentes/perguntar', vendas, { agente: 'cerebro', pergunta: 'Qual o preparo?' });
  assert.equal(r.statusCode, 409, r.body);
  assert.equal(pedidosIA.length, 0);
  assert.equal((await req('GET', '/api/agentes/perguntar', vendas)).json().cerebro, false);
});
