// Testes do agente de social media (etapa 1 do marketing): rascunhos, conferência das regras de
// saúde e de preço, aprovação pela missão, recusa que ensina, edição, "já postei", permissões e a
// rodada diária. A IA (Anthropic) é respondida por um fetch de mentira; nada vai para a Meta.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { lerConfig } from '../server/config.js';
import { criarApp } from '../server/app.js';
import { conferir, precisaRT, tabelaPrecos } from '../server/social.js';

const H = { 'x-sl': '1' };
let app, admin, vendas, gerente;
const fetchReal = globalThis.fetch;
let pedidosIA = [];
let roteiro = [];
let chamadasMeta = 0;

function cookieDe(res) {
  const c = res.headers['set-cookie'];
  return (Array.isArray(c) ? c : [c]).find((x) => x && x.startsWith('sl_sessao=')).split(';')[0];
}
const req = (method, url, cookie, payload) => app.inject({ method, url, payload, headers: { ...H, ...(cookie ? { cookie } : {}) } });
const resp = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json' } });
const hoje = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
const amanha = () => { const d = new Date(`${hoje()}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };
const rascunho = (extra = {}) => ({
  formato: 'carrossel', titulo: 'Como funciona a 1ª sessão', gancho: 'Primeira sessão de laser: o que esperar',
  legenda: 'A sessão é rápida e a redução dos pelos é progressiva. Pacote axila: 10x de R$ 90,00 (total R$ 900,00). Link na bio.',
  roteiro: ['Capa', 'Avaliação gratuita', 'A sessão', 'Chame no WhatsApp'], arte: 'Fundo azul-marinho, título dourado',
  hashtags: ['depilacaoalaser', '#sobradinho'], dia: amanha(), hora: '12:00', objetivo: 'Tira o medo da 1ª sessão', precisaRT: false, ...extra,
});
const iaRascunhos = (...lista) => ({ content: lista.map((input) => ({ type: 'tool_use', id: `tu_${crypto.randomBytes(4).toString('hex')}`, name: 'salvar_rascunho', input })), stop_reason: 'tool_use' });
const lista = async (ck = admin) => (await req('GET', '/api/social', ck)).json().posts;

before(async () => {
  globalThis.fetch = async (url, op = {}) => {
    const u = String(url);
    if (u.startsWith('https://api.anthropic.com/v1/messages')) {
      const corpo = JSON.parse(op.body);
      pedidosIA.push(corpo);
      const prox = roteiro.shift();
      if (!prox) return resp({ type: 'error', error: { type: 'api_error', message: 'sem roteiro' } }, 500);
      return resp({ id: 'msg_1', type: 'message', role: 'assistant', model: corpo.model, usage: { input_tokens: 4000, output_tokens: 900 }, ...prox });
    }
    if (u.startsWith('https://graph.facebook.com/')) { chamadasMeta++; return resp({}); }
    return fetchReal(url, op);
  };
  app = await criarApp(lerConfig({ databaseUrl: process.env.TEST_DATABASE_URL || '', dataDir: 'memory://', logger: false, publicUrl: 'https://crm.exemplo.com' }));
  admin = cookieDe(await req('POST', '/api/configurar', null, { nome: 'Admin', login: 'admin', senha: 'umaSenhaBoa1' }));
  await req('PUT', '/api/dados/config/clinica', admin, {
    nome: 'Soft Laser Teste',
    areas: [{ id: 'a1', nome: 'Axila', preco: 100, duracao: 15 }],
    pacotesModelo: [{ id: 'pm1', nome: 'Axila 10 sessões', areas: ['a1'], sessoes: 10, precoVista: 800, precoPrazo: 900, maxParcelas: 10 }],
    profissionais: [{ id: 'm0', nome: 'Lucas Admin', funcao: 'admin', ativo: true }, { id: 'm1', nome: 'Vera Vendas', funcao: 'vendas', ativo: true }, { id: 'm2', nome: 'Gabi Gerente', funcao: 'gerente', ativo: true }],
  });
  const cks = {};
  for (const [membroId, login] of [['m1', 'vera'], ['m2', 'gabi']]) {
    const c = (await req('POST', '/api/admin/usuarios', admin, { membroId, login })).json();
    const ck = cookieDe(await req('POST', '/api/entrar', null, { login, senha: c.senhaTemporaria }));
    await req('POST', '/api/eu/senha', ck, { atual: c.senhaTemporaria, nova: 'senhaPessoal9' });
    cks[login] = ck;
  }
  ({ vera: vendas, gabi: gerente } = cks);
  await req('POST', '/api/admin/agentes', admin, { chaveGeral: 'sk-ant-api03-chaveGeralDeTeste0123456789' });
});
after(async () => { globalThis.fetch = fetchReal; await app.close(); });

test('conferência: promessa, antes e depois, urgência e parcela sem total são barradas', () => {
  assert.deepEqual(conferir(rascunho()), []);
  assert.ok(conferir(rascunho({ legenda: 'Resultado 100% garantido!' })).length >= 2);
  assert.ok(conferir(rascunho({ gancho: 'Veja o antes e depois' })).some((m) => /antes e depois/.test(m)));
  assert.ok(conferir(rascunho({ legenda: 'Só hoje!' })).some((m) => /Urgência/.test(m)));
  assert.ok(conferir(rascunho({ legenda: 'Axila em 10x de R$ 90,00. Link na bio.' })).some((m) => /CDC/.test(m)));
  assert.deepEqual(conferir(rascunho({ legenda: 'Axila em 10x de R$ 90,00 ou R$ 800,00 à vista.' })), []);
  assert.equal(precisaRT(rascunho({ legenda: 'Evite o bronzeamento antes da sessão.' })), true);
  assert.match(tabelaPrecos({ pacotes: [{ nome: 'Axila', sessoes: 10, precoVista: 800, precoPrazo: 900, maxParcelas: 10 }] }), /10x de R\$ 90,00 \(total R\$ 900,00\)/);
});

test('permissões: só administração e gerência; vendas não vê nem pede', async () => {
  assert.equal((await req('GET', '/api/social', vendas)).statusCode, 403);
  assert.equal((await req('POST', '/api/social/gerar', vendas, {})).statusCode, 403);
  assert.equal((await req('GET', '/api/social', gerente)).statusCode, 200);
});

test('pedir rascunhos: o que passa vai para aprovação; o que quebra regra fica bloqueado', async () => {
  pedidosIA = [];
  roteiro = [iaRascunhos(rascunho(), rascunho({ titulo: 'Promessa', legenda: 'Elimina os pelos para sempre, sem dor!' }))];
  const r = await req('POST', '/api/social/gerar', gerente, { tema: 'primeira sessão', quantidade: 2 });
  assert.equal(r.statusCode, 200, r.body);
  const corpo = pedidosIA[0];
  assert.equal(corpo.model, 'claude-sonnet-5-5', 'criação usa o Sonnet');
  assert.equal(corpo.tool_choice.name, 'salvar_rascunho');
  assert.match(corpo.system[0].text, /Pacote Axila 10 sessões.*à vista R\$ 800,00.*10x de R\$ 90,00 \(total R\$ 900,00\)/);
  assert.match(corpo.messages[0].content, /primeira sessão/);
  const ps = await lista();
  const ok = ps.find((p) => p.titulo === 'Como funciona a 1ª sessão');
  const ruim = ps.find((p) => p.titulo === 'Promessa');
  assert.equal(ok.status, 'aguardando');
  assert.ok(ok.aprovacaoId);
  assert.deepEqual(ok.hashtags, ['#depilacaoalaser', '#sobradinho']);
  assert.equal(ruim.status, 'bloqueado');
  assert.ok(ruim.motivos.length >= 2);
  assert.equal(ruim.aprovacaoId, null, 'o que quebra regra não vira pedido de aprovação');
  const missoes = (await req('GET', '/api/dados', admin)).json().colecoes.missoes.filter((m) => m.aprovacao === ok.aprovacaoId);
  assert.equal(missoes.length, 1, 'uma missão de aprovação para a administração');
  const uso = (await req('GET', '/api/admin/agentes', admin)).json().agentes.find((a) => a.id === 'social').uso;
  assert.ok(uso.reais > 0, 'o gasto entra no teto do social media');
});

test('aprovar: só a administração; depois a equipe marca "já postei"; nada vai para a Meta', async () => {
  const p = (await lista()).find((x) => x.status === 'aguardando');
  assert.equal((await req('POST', `/api/social/${p.id}/status`, gerente, { status: 'publicado' })).statusCode, 409, 'sem aprovação não dá para marcar como postado');
  assert.equal((await req('POST', `/api/admin/agentes/aprovacoes/${p.aprovacaoId}`, gerente, { decisao: 'aprovar' })).statusCode, 403);
  const r = await req('POST', `/api/admin/agentes/aprovacoes/${p.aprovacaoId}`, admin, { decisao: 'aprovar' });
  assert.equal(r.statusCode, 200, r.body);
  assert.equal((await lista()).find((x) => x.id === p.id).status, 'aprovado');
  assert.equal((await req('POST', `/api/social/${p.id}/status`, gerente, { status: 'publicado' })).statusCode, 200);
  const fim = (await lista()).find((x) => x.id === p.id);
  assert.equal(fim.status, 'publicado');
  assert.equal(fim.publicadoPor, 'Gabi Gerente');
  assert.equal(chamadasMeta, 0, 'o sistema não publica');
  assert.ok(!(await req('GET', '/api/dados', vendas)).json().colecoes.socialPosts?.length, 'vendas não lê os rascunhos pela API de dados');
  assert.ok(!(await req('GET', '/api/dados', gerente)).json().colecoes.socialPosts?.length, 'nem a gerência: só pelas rotas de /api/social');
});

test('editar o bloqueado: corrigido, vai para aprovação; recusado ensina o próximo pedido', async () => {
  const b = (await lista()).find((x) => x.status === 'bloqueado');
  const r1 = await req('POST', `/api/social/${b.id}`, gerente, { legenda: 'Ainda 100% garantido' });
  assert.equal(r1.json().post.status, 'bloqueado');
  const r2 = await req('POST', `/api/social/${b.id}`, gerente, { legenda: 'Redução progressiva dos pelos, sessão rápida. Link na bio.' });
  assert.equal(r2.statusCode, 200, r2.body);
  const ed = r2.json().post;
  assert.equal(ed.status, 'aguardando');
  assert.equal(ed.editadoPor, 'Gabi Gerente');
  const rec = await req('POST', `/api/admin/agentes/aprovacoes/${ed.aprovacaoId}`, admin, { decisao: 'recusar', motivo: 'Tom muito técnico, quero algo leve' });
  assert.equal(rec.statusCode, 200, rec.body);
  const agora = (await lista()).find((x) => x.id === b.id);
  assert.equal(agora.status, 'recusado');
  assert.equal(agora.motivoRecusa, 'Tom muito técnico, quero algo leve');
  pedidosIA = [];
  roteiro = [iaRascunhos(rascunho({ titulo: 'Leve', formato: 'reels' }))];
  assert.equal((await req('POST', '/api/social/gerar', admin, {})).statusCode, 200);
  assert.match(pedidosIA[0].system[0].text, /Tom muito técnico, quero algo leve/, 'a recusa entra no pedido seguinte');
  // Editar um rascunho que está aguardando recusa o pedido antigo e abre outro.
  const leve = (await lista()).find((x) => x.titulo === 'Leve');
  const antigo = leve.aprovacaoId;
  const r3 = await req('POST', `/api/social/${leve.id}`, admin, { gancho: 'Laser sem mistério' });
  assert.notEqual(r3.json().post.aprovacaoId, antigo);
  const aps = (await req('GET', '/api/admin/agentes/aprovacoes', admin)).json().aprovacoes;
  assert.equal(aps.find((a) => a.id === antigo).status, 'recusado');
  // Arquivar fecha o pedido aberto.
  assert.equal((await req('POST', `/api/social/${leve.id}/status`, admin, { status: 'arquivado' })).statusCode, 200);
  assert.equal((await req('GET', '/api/admin/agentes/aprovacoes', admin)).json().aprovacoes.find((a) => a.id === r3.json().post.aprovacaoId).status, 'recusado');
});

test('rodada diária: só com o agente ligado, nos dias marcados, uma vez por dia', async () => {
  pedidosIA = [];
  assert.equal(await app.rodadaSocial(), null, 'desligado não chama a IA');
  assert.equal(pedidosIA.length, 0);
  const r = await req('POST', '/api/admin/agentes', admin, { por: { social: { ativo: true, teto: 40, modelo: 'claude-sonnet-5-5' } }, social: { dias: [0, 1, 2, 3, 4, 5, 6], hora: '00:00', porDia: 1 } });
  assert.equal(r.statusCode, 200, r.body);
  const g = (await req('GET', '/api/admin/agentes', admin)).json();
  assert.equal(g.agentes.find((a) => a.id === 'social').ativo, true);
  assert.equal(g.social.hora, '00:00');
  roteiro = [iaRascunhos(rascunho({ titulo: 'Do dia' }))];
  const res = await app.rodadaSocial();
  assert.equal(res.criados.length, 1);
  assert.equal(await app.rodadaSocial(), null, 'não repete no mesmo dia');
  assert.equal(pedidosIA.length, 1);
  // Pausa geral e teto barram.
  await req('POST', '/api/admin/agentes/pausa', admin, { pausar: true });
  assert.equal((await req('POST', '/api/social/gerar', admin, {})).statusCode, 503);
  await req('POST', '/api/admin/agentes/pausa', admin, { pausar: false });
});
