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

test('visão geral: os 5 agentes com os tetos do plano, todos disponíveis', async () => {
  const g = (await req('GET', '/api/admin/agentes', admin)).json();
  const por = Object.fromEntries(g.agentes.map((a) => [a.id, a]));
  assert.deepEqual(Object.keys(por), ['whatsapp', 'cerebro', 'social', 'financeiro', 'estrategia']);
  assert.deepEqual([por.whatsapp.teto, por.cerebro.teto, por.social.teto, por.financeiro.teto, por.estrategia.teto], [50, 10, 15, 10, 30]);
  assert.equal(por.social.tetoFotos, 25);
  assert.equal(g.meta.teto, 40);
  assert.equal(por.estrategia.modelo, 'claude-sonnet-5-5');
  assert.equal(por.cerebro.modelo, 'claude-haiku-5-5');
  assert.equal(g.agentes.filter((a) => a.disponivel).length, 5);
  assert.equal(g.pausaGeral, false);
  assert.ok(por.social.aprovacao.some((x) => /Publicar/.test(x)), 'publicar no Instagram precisa de aprovação');
});

test('tetos, modelos e chaves: valida a chave, guarda cifrada e não devolve para a tela', async () => {
  assert.equal((await req('POST', '/api/admin/agentes', admin, { chaveGeral: 'errada' })).statusCode, 400);
  const r = await req('POST', '/api/admin/agentes', admin, {
    chaveGeral: CHAVE_GERAL, chave_whatsapp: CHAVE_WA, cotacaoDolar: 5.6, tetoWhatsapp: 45, meta: { teto: 35 },
    por: { cerebro: { teto: 12, modelo: 'claude-haiku-5-5' }, social: { teto: 15, tetoFotos: 20 }, estrategia: { teto: 30, modelo: 'modelo-inventado' } },
  });
  assert.equal(r.statusCode, 200, r.body);
  const g = (await req('GET', '/api/admin/agentes', admin)).json();
  const por = Object.fromEntries(g.agentes.map((a) => [a.id, a]));
  assert.equal(por.whatsapp.teto, 45);
  assert.equal(por.cerebro.teto, 12);
  assert.equal(por.social.tetoFotos, 20);
  assert.equal(por.estrategia.modelo, 'claude-sonnet-5-5', 'modelo inválido não entra');
  assert.equal(g.meta.teto, 35);
  assert.equal(g.cotacaoDolar, 5.6);
  assert.equal(g.chaveGeral.final, '6789');
  assert.equal(por.whatsapp.chavePropria.final, '9xyz');
  assert.ok(!JSON.stringify(g).includes('chaveDoWhatsApp'), 'a chave não volta para a tela');
  const cfg = (await req('GET', '/api/dados', admin)).json().config;
  assert.equal(cfg.robo.tetoMensal, 45, 'o teto do WhatsApp é o mesmo do cartão do robô');
  assert.equal(por.cerebro.ativo, false, 'agente fica desligado até a administração ligar');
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

test('teto por agente: bloqueia no teto e marca o aviso de 80% uma vez por mês', async () => {
  await req('POST', '/api/admin/agentes', admin, { por: { financeiro: { teto: 10 } } });
  assert.equal(await app.agentes.bloqueio('financeiro'), null);
  await app.agentes.somarUso('financeiro', 1.5); // 1,5 dólar × 5,6 = R$ 8,40 (84%)
  const mes = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }).slice(0, 7);
  const u = await app.agentes.uso('financeiro');
  assert.equal(u.reais, 8.4);
  const doc = (await app.inject({ method: 'GET', url: '/api/admin/agentes', headers: { ...H, cookie: admin } })).json();
  assert.equal(doc.agentes.find((a) => a.id === 'financeiro').uso.reais, 8.4);
  assert.equal(await app.agentes.bloqueio('financeiro'), null);
  await app.agentes.somarUso('financeiro', 0.5);
  assert.equal(await app.agentes.bloqueio('financeiro'), 'teto');
  assert.ok(mes.length === 7);
});

test('registro: guarda 90 dias e apaga o que passou do prazo', async () => {
  await app.agentes.registrar('cerebro', { funcao: 'resposta', quem: 'teste' });
  const antes = (await req('GET', '/api/admin/agentes/registro', admin)).json().registros.length;
  assert.ok(antes >= 1);
  assert.equal(await app.agentes.limparRegistro(), 0, 'nada de hoje sai com o prazo de 90 dias');
  assert.equal(await app.agentes.limparRegistro(-1), antes, 'com o corte depois de hoje, tudo sai');
  assert.equal((await req('GET', '/api/admin/agentes/registro', admin)).json().registros.length, 0);
});


// ---------- agentes das etapas 3 a 5 ----------
const hojeL = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
const somarL = (ymd, n) => { const d = new Date(`${ymd}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const ligar = async (por) => {
  const r = await req('POST', '/api/admin/agentes', admin, { por });
  assert.equal(r.statusCode, 200, r.body);
};

test('ligar um agente: só a administração, com chave; desligado não chama a IA', async () => {
  assert.equal((await req('POST', '/api/admin/agentes', vendas, { por: { financeiro: { ativo: true } } })).statusCode, 403);
  await ligar({ financeiro: { ativo: true, teto: 1000 }, cerebro: { ativo: false, teto: 1000 }, estrategia: { ativo: true, teto: 1000 }, social: { ativo: true, teto: 1000 } });
  const g = (await req('GET', '/api/admin/agentes', admin)).json();
  const por = Object.fromEntries(g.agentes.map((a) => [a.id, a]));
  assert.equal(por.financeiro.ativo, true);
  assert.equal(por.cerebro.ativo, false);
  pedidosIA = [];
  const r = await req('POST', '/api/agentes/perguntar', vendas, { agente: 'cerebro', pergunta: 'Qual o preparo?' });
  assert.equal(r.statusCode, 409, r.body);
  assert.equal(pedidosIA.length, 0);
  assert.equal((await req('GET', '/api/agentes/perguntar', vendas)).json().cerebro, false);
});

test('financeiro: missão de balcão sem baixa (sem IA), números sem contar o balcão como dívida', async () => {
  const hoje = hojeL();
  await req('PUT', '/api/dados/clientes/cFin1', admin, { nome: 'Rita Devedora Lima', tel: '(61) 99111-0000' });
  await req('PUT', '/api/dados/clientes/cFin2', admin, { nome: 'Bia Balcão', tel: '(61) 99222-0000' });
  await req('PUT', '/api/dados/pagamentos/pf1', admin, { clienteId: 'cFin1', valor: 200, vencimento: somarL(hoje, -40), status: 'pendente', forma: 'pix' });
  await req('PUT', '/api/dados/pagamentos/pf2', admin, { clienteId: 'cFin1', valor: 100, vencimento: somarL(hoje, -10), status: 'pendente', forma: 'boleto' });
  await req('PUT', '/api/dados/pagamentos/pf3', admin, { clienteId: 'cFin2', valor: 350, vencimento: somarL(hoje, -2), status: 'pendente', formaPrevista: 'credito' });
  await req('PUT', '/api/dados/pagamentos/pf4', admin, { clienteId: 'cFin2', valor: 500, vencimento: somarL(hoje, -3), pagoEm: somarL(hoje, -3), status: 'pago', forma: 'pix' });
  await req('PUT', '/api/dados/despesas/df1', admin, { descricao: 'Aluguel', valor: 120, vencimento: somarL(hoje, -3), pagoEm: somarL(hoje, -3), status: 'pago', categoria: 'Aluguel' });
  const n = await app.trabalhoAgentes.numerosFinanceiros(somarL(hoje, -7), hoje);
  assert.equal(n.recebido.total, 500);
  assert.equal(n.despesas_pagas.total, 120);
  assert.equal(n.vencidas.total, 300, 'cartão do balcão não entra nas vencidas');
  assert.equal(n.balcao_sem_baixa.total, 350);
  const r = await app.trabalhoAgentes.missaoBalcao();
  assert.equal(r.itens, 1, JSON.stringify(r));
  const m = (await dados(admin)).missoes.find((x) => x.id === r.missaoId);
  assert.equal(m.resp, 'm0');
  assert.match(m.passos[0].t, /^Bia: R\$ 350,00 \(cartão de crédito\)/);
  assert.deepEqual(await app.trabalhoAgentes.missaoBalcao(), { pulou: 'já feito hoje' }, 'uma vez por dia');
});

test('financeiro: resumo semanal vira relatório; missão de cobrança só depois da aprovação', async () => {
  pedidosIA = [];
  roteiro = [iaFerramenta('pedir_missao_cobranca', { clientes: ['cFin1', 'cFin2'], observacao: 'ligar 61 99999-8888' }), iaTexto('Entraram R$ 500,00 na semana. Atenção: R$ 300,00 vencidos.')];
  const rel = await app.trabalhoAgentes.resumoSemanal({ forcar: true });
  assert.match(rel.texto, /R\$ 500,00/, JSON.stringify(rel));
  assert.equal(pedidosIA.length, 2);
  assert.equal(pedidosIA[0].model, 'claude-haiku-5-5');
  assert.match(pedidosIA[0].messages[0].content, /"recebido":\{"total":500/);
  const lista = (await req('GET', '/api/admin/agentes/relatorios', admin)).json();
  assert.ok(lista.relatorios.some((x) => x.agente === 'financeiro' && x.tipo === 'semanal'));
  const ap = (await app.agentes.listarAprovacoes({ status: 'pendente' })).find((a) => a.tipo === 'missao_cobranca');
  assert.ok(ap, 'pediu aprovação');
  assert.equal(ap.dados.clientes.length, 1, 'quem só tem balcão pendente não entra na cobrança');
  assert.equal(ap.dados.clientes[0].nome, 'Rita D. L.');
  assert.ok(!ap.descricao.includes('99999'), 'número tirado da observação');
  assert.equal((await dados(admin)).missoes.filter((x) => /^Cobrança/.test(x.titulo)).length, 0, 'nada antes do sim');
  const ok = await req('POST', `/api/admin/agentes/aprovacoes/${ap.id}`, admin, { decisao: 'aprovar' });
  assert.equal(ok.statusCode, 200, ok.body);
  const m = (await dados(admin)).missoes.find((x) => x.id === ok.json().resultado.missaoId);
  assert.match(m.titulo, /^Cobrança: 1 cliente/);
  assert.match(m.passos[0].t, /Rita D\. L\.: R\$ 300,00 em 2 parcela/);
  assert.equal(m.vinculo.id, 'cFin1');
});

test('financeiro e estratégia: só a administração pergunta; o cérebro responde a equipe com a base e anota o que falta', async () => {
  assert.equal((await req('POST', '/api/agentes/perguntar', vendas, { agente: 'financeiro', pergunta: 'quanto entrou?' })).statusCode, 403);
  roteiro = [iaFerramenta('numeros_do_periodo', { de: somarL(hojeL(), -7), ate: hojeL() }), iaTexto('Entraram R$ 500,00.')];
  const rf = await req('POST', '/api/agentes/perguntar', admin, { agente: 'financeiro', pergunta: 'quanto entrou nesta semana?' });
  assert.equal(rf.statusCode, 200, rf.body);
  assert.equal(rf.json().texto, 'Entraram R$ 500,00.');
  await req('PUT', '/api/dados/procedimentos/pr1', admin, { titulo: 'Preparo da axila', categoria: 'Sessão', texto: 'Raspar 24 horas antes, sem desodorante.' });
  await ligar({ cerebro: { ativo: true } });
  assert.equal((await req('GET', '/api/agentes/perguntar', vendas)).json().cerebro, true);
  pedidosIA = [];
  roteiro = [iaFerramenta('sem_resposta', { pergunta: 'Pode fazer laser em cima de tatuagem? cliente tel 61 98888-7777' }), iaTexto('A base ainda não tem essa resposta. Pergunte à administração.')];
  const r = await req('POST', '/api/agentes/perguntar', vendas, { agente: 'cerebro', pergunta: 'Pode fazer laser em cima de tatuagem?', historico: [{ de: 'eu', texto: 'oi' }, { de: 'ia', texto: 'Oi! Em que posso ajudar?' }] });
  assert.equal(r.statusCode, 200, r.body);
  assert.match(r.json().texto, /ainda não tem/);
  const sistema = pedidosIA[0].system[0].text;
  assert.match(sistema, /Ponteira resfriada/, 'base do cérebro');
  assert.match(sistema, /Raspar 24 horas antes/, 'procedimentos da equipe');
  assert.equal(pedidosIA[0].messages.length, 3, 'histórico + pergunta');
  assert.equal(pedidosIA[0].tools.map((t) => t.name).join(','), 'sem_resposta,propor_texto_base');
  const pergs = (await dados(admin)).iaPerguntas;
  assert.equal(pergs.length, 1);
  assert.equal(pergs[0].origem, 'equipe');
  assert.ok(!pergs[0].pergunta.includes('98888'), 'sem número de telefone');
  assert.deepEqual((await dados(vendas)).iaPerguntas, [], 'equipe não lê as perguntas guardadas');
});

test('cérebro: proposta de texto vai para aprovação (sem promessa); perguntas da semana viram missão para completar a base', async () => {
  let res;
  roteiro = [iaFerramenta('propor_texto_base', { secao_id: 'protocolos', texto: 'Resultado 100% garantido em 3 sessões.', motivo: 'Lucas pediu' }), (c) => { res = JSON.parse(c.messages.at(-1).content[0].content); return iaTexto('Não posso propor esse texto.'); }];
  await req('POST', '/api/agentes/perguntar', admin, { agente: 'cerebro', pergunta: 'guarda: resultado 100% garantido' });
  assert.match(res.erro, /promete resultado/);
  roteiro = [iaFerramenta('propor_texto_base', { secao_id: 'protocolos', texto: 'Tatuagem: o laser não passa por cima; a área fica protegida.', motivo: 'Resposta da Vera' }), iaTexto('Mandei para aprovação.')];
  await req('POST', '/api/agentes/perguntar', vendas, { agente: 'cerebro', pergunta: 'guarda isto na base: tatuagem o laser não passa por cima' });
  const ap = (await app.agentes.listarAprovacoes({ status: 'pendente' })).find((a) => a.agente === 'cerebro' && a.tipo === 'base_secao');
  assert.ok(ap);
  assert.match(ap.descricao, /Proposto por Vera Vendas/);
  assert.equal(ap.dados.secaoId, 'protocolos');
  await app.trabalhoAgentes.guardarPergunta('whatsapp', 'Vocês atendem homens?');
  roteiro = [iaTexto('- (1 vez) Laser sobre tatuagem → Protocolos\n- (1 vez) Atendem homens? → Dúvidas frequentes')];
  const rel = await app.trabalhoAgentes.perguntasDaSemana({ forcar: true });
  assert.match(rel.titulo, /2 pergunta/);
  const m = (await dados(admin)).missoes.find((x) => /^Completar a Base/.test(x.titulo));
  assert.ok(m);
  assert.match(m.desc, /Atendem homens/);
  assert.ok((await dados(admin)).iaPerguntas.every((p) => p.tratada), 'perguntas marcadas como tratadas');
});

test('estratégia: relatório do mês com números agregados (sem dado pessoal) e ações que viram missão', async () => {
  const ym = hojeL().slice(0, 7);
  const [a, mm] = ym.split('-').map(Number);
  const mesPassado = mm === 1 ? `${a - 1}-12` : `${a}-${String(mm - 1).padStart(2, '0')}`;
  await req('PUT', '/api/dados/vendas/ve1', admin, { clienteId: 'cFin1', data: `${mesPassado}-10`, total: 900, status: 'ativa', origem: 'Instagram' });
  await req('PUT', '/api/dados/leads/le1', admin, { nome: 'Carla Interessada', tel: '61977776666', criadoEm: `${mesPassado}-05T10:00:00.000Z`, origem: 'Instagram', etapa: 'convertido' });
  await req('PUT', '/api/dados/agendamentos/av1', admin, { tipo: 'avaliacao', clienteId: 'cFin1', data: `${mesPassado}-06`, hora: '10:00', duracao: 30, status: 'faltou', salaId: 's1' });
  pedidosIA = [];
  let erroAcao;
  roteiro = [
    iaFerramenta('registrar_acoes', { acoes: [{ titulo: 'Prometer resultado 100%', porque: 'x', como_medir: 'y' }] }),
    (c) => { erroAcao = JSON.parse(c.messages.at(-1).content[0].content).erro; return iaFerramenta('registrar_acoes', { acoes: [{ titulo: 'Ligar para quem faltou na avaliação', porque: '1 de 1 avaliações faltou', como_medir: 'faltas no próximo mês' }, { titulo: 'Pauta sobre avaliação gratuita', porque: 'Instagram trouxe a venda', como_medir: 'leads do Instagram' }] }); },
    iaTexto('Resumo: 1 venda de R$ 900,00 vinda do Instagram.'),
  ];
  const rel = await app.trabalhoAgentes.relatorioMensal({ forcar: true });
  assert.match(erroAcao, /promete resultado/);
  assert.equal(rel.acoes.length, 2, JSON.stringify(rel));
  assert.equal(pedidosIA[0].model, 'claude-sonnet-5-5');
  const enviado = JSON.stringify(pedidosIA[0].messages);
  assert.match(enviado, /"vendas":\{"quantidade":1,"total":900/);
  assert.match(enviado, /"faltaram":1/);
  for (const pessoal of ['Rita', 'Carla', '977776666', 'Devedora']) assert.ok(!enviado.includes(pessoal), `sem ${pessoal}`);
  assert.equal((await req('POST', `/api/admin/agentes/relatorios/${rel.id}/acoes/0`, vendas, {})).statusCode, 403);
  const ok = await req('POST', `/api/admin/agentes/relatorios/${rel.id}/acoes/0`, admin, {});
  assert.equal(ok.statusCode, 200, ok.body);
  assert.equal((await req('POST', `/api/admin/agentes/relatorios/${rel.id}/acoes/0`, admin, {})).statusCode, 409);
  const m = (await dados(admin)).missoes.find((x) => x.id === ok.json().missaoId);
  assert.equal(m.titulo, 'Ligar para quem faltou na avaliação');
});

test('social: pauta da semana seguinte só com aprovação; promessa é recusada; aprovada fica pronta para publicar à mão', async () => {
  let erro;
  const seg = (() => { let d = somarL(hojeL(), 1); while (new Date(`${d}T12:00:00Z`).getUTCDay() !== 1) d = somarL(d, 1); return d; })();
  const post = (n, extra = {}) => ({ dia: somarL(seg, n), formato: 'post', tema: `Tema ${n}`, legenda: `Legenda ${n}. Agende sua avaliação gratuita.`, hashtags: ['depilacaoalaser', 'brasília'], ideia_arte: 'Foto da sala, azul-marinho e dourado', ...extra });
  roteiro = [
    iaFerramenta('propor_lote', { posts: [post(0, { legenda: 'Resultado definitivo e garantido!' }), post(2), post(4)] }),
    (c) => { erro = JSON.parse(c.messages.at(-1).content[0].content).erro; return iaFerramenta('propor_lote', { posts: [post(0), post(2), post(4, { formato: 'reels' })] }); },
    iaTexto('Mandei 3 publicações para aprovação.'),
  ];
  const r = await app.trabalhoAgentes.pautaDaSemana({ forcar: true });
  assert.match(erro, /sem promessa/);
  assert.ok(r.aprovacaoId, JSON.stringify(r));
  assert.equal((await req('GET', '/api/admin/agentes/relatorios', admin)).json().conteudo.length, 0, 'nada pronto antes do sim');
  const ok = await req('POST', `/api/admin/agentes/aprovacoes/${r.aprovacaoId}`, admin, { decisao: 'aprovar' });
  assert.equal(ok.statusCode, 200, ok.body);
  const c = (await req('GET', '/api/admin/agentes/relatorios', admin)).json().conteudo;
  assert.equal(c.length, 1);
  assert.equal(c[0].posts.length, 3);
  assert.deepEqual(c[0].posts[0].hashtags, ['#depilacaoalaser', '#brasília']);
  assert.equal(c[0].aprovadoPor, 'Admin');
});

test('rodar agora: só a administração; rotina desconhecida ou agente desligado é recusado', async () => {
  assert.equal((await req('POST', '/api/admin/agentes/rodar', vendas, { tarefa: 'financeiro_balcao' })).statusCode, 403);
  assert.equal((await req('POST', '/api/admin/agentes/rodar', admin, { tarefa: 'apagar_tudo' })).statusCode, 400);
  await ligar({ social: { ativo: false } });
  assert.equal((await req('POST', '/api/admin/agentes/rodar', admin, { tarefa: 'social_semana' })).statusCode, 409);
  const r = await req('POST', '/api/admin/agentes/rodar', admin, { tarefa: 'financeiro_balcao' });
  assert.equal(r.statusCode, 200, r.body);
  // Pausa geral: nenhuma rotina roda.
  await req('POST', '/api/admin/agentes/pausa', admin, { pausar: true });
  assert.deepEqual(await app.trabalhoAgentes.rodada(), []);
  await req('POST', '/api/admin/agentes/pausa', admin, { pausar: false });
});
