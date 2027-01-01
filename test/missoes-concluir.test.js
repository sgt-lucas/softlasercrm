// A missão automática se conclui sozinha quando a ação pedida é feita (pedido do Lucas, 01/01/2027).
// Dados todos inventados.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { lerConfig } from '../server/config.js';
import { criarApp } from '../server/app.js';
import { montarMissao } from '../server/routes/missoes.js';

let app, admin;
const req = (method, url, payload) => app.inject({ method, url, payload, headers: { 'x-sl': '1', ...(admin ? { cookie: admin } : {}) } });
const hoje = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
const ontem = () => new Date(Date.now() - 2 * 864e5).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
const grava = async (col, id, data) => { const r = await req('PUT', `/api/dados/${col}/${id}`, data); assert.equal(r.statusCode, 200, r.body); };
const missao = async (id) => app.store.obter('missoes', id);
const cria = (id, base, extra = {}) => app.store.gravar('missoes', id, () => ({ ...montarMissao(base, { id: 'm1', nome: 'Vera Vendas' }, { id: 'sistema', nome: 'Sistema' }), ...extra }), {});
// A conclusão roda logo depois da gravação, fora dela: espera um instante.
const ate = async (id, status) => { for (let i = 0; i < 50; i++) { if ((await missao(id)).status === status) return; await new Promise((ok) => setTimeout(ok, 20)); } assert.equal((await missao(id)).status, status, id); };
const parado = async (id) => { await new Promise((ok) => setTimeout(ok, 150)); assert.equal((await missao(id)).status, 'aberta', id); };

before(async () => {
  app = await criarApp(lerConfig({ databaseUrl: process.env.TEST_DATABASE_URL || '', dataDir: 'memory://', logger: false, publicUrl: 'https://crm.exemplo.com' }));
  const r = await req('POST', '/api/configurar', { nome: 'Admin', login: 'admin', senha: 'umaSenhaBoa1' });
  admin = r.headers['set-cookie'].toString().match(/sl_sessao=[^;]+/)[0];
  await grava('config', 'clinica', { nome: 'Clínica Teste', profissionais: [{ id: 'm1', nome: 'Vera Vendas', funcao: 'vendas', ativo: true }] });
});
after(() => app.close());

test('cobrança: conclui quando a última parcela é paga', async () => {
  await grava('pagamentos', 'p1', { clienteId: 'c1', valor: 100, vencimento: ontem(), status: 'pendente' });
  await grava('pagamentos', 'p2', { clienteId: 'c1', valor: 100, vencimento: ontem(), status: 'pendente' });
  await cria('a_atraso_p1', { titulo: 'Cobrar 2 parcelas atrasadas', auto: { regra: 'atraso', cliente: 'c1', parcelas: ['p1', 'p2'] } });
  await grava('pagamentos', 'p1', { clienteId: 'c1', valor: 100, vencimento: ontem(), status: 'pago', pagoEm: hoje() });
  await parado('a_atraso_p1');
  await grava('pagamentos', 'p2', { clienteId: 'c1', valor: 100, vencimento: ontem(), status: 'validado', pagoEm: hoje() });
  await ate('a_atraso_p1', 'encerrada');
  const m = await missao('a_atraso_p1');
  assert.equal(m.despachos.at(-1).por, 'sistema');
  assert.ok(m.encerradaEm);
});

test('lead sem contato: conclui quando o contato é registrado, não por só abrir ou editar o lead', async () => {
  const lead = { nome: 'Lead Teste', etapa: 'novo', historico: [], obs: '' };
  await grava('leads', 'l1', lead);
  await cria('a_lead_l1', { titulo: 'Fazer o primeiro contato', vinculo: { tipo: 'lead', id: 'l1', nome: 'Lead Teste' }, auto: { regra: 'lead' } });
  await grava('leads', 'l1', { ...lead, obs: 'anotação qualquer' });
  await parado('a_lead_l1');
  await grava('leads', 'l1', { ...lead, ultimoContato: hoje(), historico: [{ em: new Date().toISOString(), canal: 'WhatsApp', texto: 'WhatsApp: conversamos' }] });
  await ate('a_lead_l1', 'encerrada');
});

test('primeira sessão: conclui quando o horário do pacote é marcado', async () => {
  await cria('a_semagenda_k1', { titulo: 'Agendar 1ª sessão', auto: { regra: 'semagenda' } });
  await grava('agendamentos', 'g0', { pacoteId: 'outro', data: hoje(), hora: '09:00', status: 'agendado' });
  await parado('a_semagenda_k1');
  await grava('agendamentos', 'g1', { pacoteId: 'k1', data: hoje(), hora: '10:00', status: 'agendado' });
  await ate('a_semagenda_k1', 'encerrada');
});

test('comprar insumo: conclui quando o estoque passa do mínimo', async () => {
  await grava('produtos', 'gel', { nome: 'Gel', minimo: '5', unidade: 'un', ativo: true });
  await grava('movEstoque', 'mv1', { produtoId: 'gel', tipo: 'entrada', qtd: 2, data: hoje() });
  await cria('a_estoque_gel_x', { titulo: 'Comprar Gel', auto: { regra: 'estoque', produto: 'gel' } });
  await grava('movEstoque', 'mv2', { produtoId: 'gel', tipo: 'entrada', qtd: 3, data: hoje() });
  await parado('a_estoque_gel_x');
  await grava('movEstoque', 'mv3', { produtoId: 'gel', tipo: 'entrada', qtd: 4, data: hoje() });
  await ate('a_estoque_gel_x', 'encerrada');
});

test('pedido pelo site: conclui quando o pedido é marcado como respondido', async () => {
  await grava('pedidosDireitos', 'ped1', { protocolo: 'SL-1', status: 'novo' });
  await cria('d_ped1_m1', { titulo: 'LGPD: pedido', auto: { regra: 'pedidoDireito' } });
  await grava('pedidosDireitos', 'ped1', { protocolo: 'SL-1', status: 'respondido' });
  await ate('d_ped1_m1', 'encerrada');
});

test('com conferência, vai para conferir; devolvida não se fecha sozinha de novo; escrita à mão segue no despacho', async () => {
  await grava('leads', 'l2', { nome: 'Outra', etapa: 'novo', historico: [] });
  const base = { vinculo: { tipo: 'lead', id: 'l2', nome: 'Outra' }, auto: { regra: 'lead' } };
  await cria('a_lead_conf', { titulo: 'Contato com conferência', conferir: true, ...base });
  await cria('a_lead_dev', { titulo: 'Contato devolvido', ...base }, { despachos: [{ tipo: 'devolvida', texto: 'faltou', por: 'u', em: new Date().toISOString() }] });
  await cria('mao', { titulo: 'Ligar para a Outra', vinculo: base.vinculo });
  await grava('leads', 'l2', { nome: 'Outra', etapa: 'andamento', historico: [] });
  await ate('a_lead_conf', 'conferir');
  await parado('a_lead_dev');
  await parado('mao');
});

test('a rodada também fecha o que já estava feito', async () => {
  await grava('leads', 'l3', { nome: 'Já atendida', etapa: 'convertido', historico: [] });
  await cria('a_lead_l3', { titulo: 'Antiga', vinculo: { tipo: 'lead', id: 'l3', nome: 'x' }, auto: { regra: 'lead' } });
  assert.equal((await req('POST', '/api/missoes/rodar', {})).statusCode, 200);
  assert.equal((await missao('a_lead_l3')).status, 'encerrada');
});

test('a tela escolhida por quem cria fica na missão; endereço inventado não entra', async () => {
  const r = await req('POST', '/api/missoes', { titulo: 'Organizar o estoque', resp: ['m1'], prazo: hoje(), tela: 'estoque' });
  const [id] = r.json().ids;
  assert.equal((await missao(id)).tela, 'estoque');
  await req('PATCH', `/api/missoes/${id}`, { tela: 'javascript:alert(1)' });
  assert.equal((await missao(id)).tela, undefined);
});
