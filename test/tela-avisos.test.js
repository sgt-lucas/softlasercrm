// Central de avisos na tela: sininho, pendentes e resolvidos, e o toque que abre o item. Dados inventados.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { abrirSistema, hoje } from './ajuda/tela.js';

const aviso = (id, item, x = {}) => ({ id, em: new Date().toISOString(), titulo: `Aviso ${id}`, corpo: `Texto do aviso ${id}`, url: '/sistema#painel', item, lido: false, resolvido: false, ...x });
const missao = { id: 'm1', titulo: 'Limpar as ponteiras', desc: '', tipo: 'tarefa', resp: 'p-apl', respNome: 'Aplicadora Teste', criadoPor: 'u9', criadoPorNome: 'Gerente', criadoEm: new Date().toISOString(), prazo: hoje(), prioridade: 'normal', status: 'aberta', despachos: [], passos: [] };
const abrir = (avisos, extra = {}) => abrirSistema({
  papel: 'aplicadora', tela: 'avisos', colecoes: { missoes: [missao] },
  api: { 'GET /api/avisos': { avisos }, ...Object.fromEntries(avisos.map((a) => [`POST /api/avisos/${a.id}`, { ok: true }])) }, ...extra,
});
const gravou = (t, id) => t.pedidos.filter((p) => p.url === `/api/avisos/${id}`).map((p) => p.corpo);

test('o sininho conta os não lidos e a central separa pendentes de resolvidos', async () => {
  const t = await abrir([aviso('1', null), aviso('2', null, { lido: true }), aviso('3', null, { lido: true, resolvido: true })]);
  assert.equal(t.texto('#sino .badge'), '1');
  assert.match(t.texto('#main'), /Pendentes \(2\).*Resolvidos \(1\)/);
  assert.match(t.texto('#main'), /Texto do aviso 1/);
  assert.doesNotMatch(t.texto('#main'), /Texto do aviso 3/);
  await t.clicar('[data-act="avisoResolver"][data-id="1"]');
  assert.deepEqual(gravou(t, '1'), [{ resolvido: true }]);
  assert.match(t.texto('#main'), /Pendentes \(1\).*Resolvidos \(2\)/);
  assert.ok(t.$('#sino .badge').hidden);
  await t.clicar('[data-act="avisoAba"][data-k="res"]');
  assert.match(t.texto('#main'), /Texto do aviso 3/);
  assert.deepEqual(t.erros, []);
});

test('tocar no aviso abre o item com o lembrete, e ele só sai das pendentes ao marcar como resolvido', async () => {
  const t = await abrir([aviso('1', { tipo: 'missao', id: 'm1' })]);
  await t.clicar('[data-act="avisoAbrir"][data-id="1"]');
  assert.match(t.texto('#modalRoot'), /Limpar as ponteiras/);
  assert.match(t.texto('#modalRoot .av-faixa'), /Texto do aviso 1/);
  assert.deepEqual(gravou(t, '1'), [{ lido: true }]);
  assert.match(t.texto('#main'), /Pendentes \(1\)/);
  await t.clicar('#modalRoot .av-faixa [data-act="avisoResolver"]');
  assert.equal(t.$('.av-faixa'), null);
  assert.match(t.texto('#main'), /Pendentes \(0\)/);
  assert.deepEqual(t.erros, []);
});

test('o toque na notificação do celular (#avisos/1) abre direto o item', async () => {
  const t = await abrir([aviso('1', { tipo: 'missao', id: 'm1' })], { tela: 'avisos/1' });
  await t.espera(60);
  assert.match(t.texto('#modalRoot'), /Limpar as ponteiras/);
  assert.equal(t.w.location.hash, '#avisos');
  assert.deepEqual(t.erros, []);
});

test('item que não existe mais: a central mostra do que se tratava', async () => {
  const t = await abrir([aviso('1', { tipo: 'missao', id: 'sumida' })]);
  await t.clicar('[data-act="avisoAbrir"][data-id="1"]');
  assert.equal(t.$('#modalRoot form'), null);
  assert.match(t.texto('#main .av-foco'), /Texto do aviso 1.*não está mais disponível/);
});

test('aviso sem item oferece ir para a tela dele', async () => {
  const t = await abrir([aviso('1', null)]);
  await t.clicar('[data-act="avisoAbrir"][data-id="1"]');
  assert.equal(t.$('#main .av-foco a[href="#painel"]')?.textContent, 'Ir para Painel');
});

test('janela preenchida e não salva não é trocada pelo aviso', async () => {
  const t = await abrir([aviso('1', { tipo: 'missao', id: 'm1' })], { papel: 'admin', tela: 'estoque' });
  await t.clicar('[data-act="newProd"]');
  await t.escolher('#modalRoot input[name="nome"]', 'Gel novo');
  await t.ir('avisos/1');
  await t.espera(60);
  assert.equal(t.$('#modalRoot input[name="nome"]')?.value, 'Gel novo');
});

const miss = (id, x) => ({ ...missao, id, titulo: `Missão ${id}`, resp: 'p-ven', respNome: 'Vendedora Teste', ...x });
const ontem = () => new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10);
const comMissoes = (extra = {}) => abrirSistema({
  papel: 'vendas', tela: 'missoes', api: { 'GET /api/avisos': { avisos: [] } },
  colecoes: {
    clientes: [{ id: 'c1', nome: 'Cliente Inventada', tel: '61900000000' }],
    pagamentos: [{ id: 'p1', clienteId: 'c1', valor: 100, vencimento: ontem(), status: 'pendente', descricao: 'Parcela' }],
    leads: [{ id: 'l1', nome: 'Lead Inventado', etapa: 'novo', historico: [] }],
    missoes: [
      miss('a_atraso_p1', { auto: { regra: 'atraso', cliente: 'c1', parcelas: ['p1'] }, vinculo: { tipo: 'cliente', id: 'c1', nome: 'Cliente Inventada' } }),
      miss('a_lead_l1', { auto: { regra: 'lead' }, vinculo: { tipo: 'lead', id: 'l1', nome: 'Lead Inventado' } }),
      miss('tela', { tela: 'agenda' }), miss('solta', {}),
    ],
  }, ...extra,
});
const titulo = (id) => `#main .miss b[data-id="${id}"]`;

test('clicar na cobrança abre as parcelas em atraso, com o lembrete da missão', async () => {
  const t = await comMissoes();
  await t.clicar(titulo('a_atraso_p1'));
  assert.match(t.texto('#janRoot'), /Cliente Inventada.*parcela vencida/);
  assert.match(t.texto('#janRoot .av-faixa'), /Missão a_atraso_p1.*Conclui sozinha/);
  assert.deepEqual(t.erros, []);
});

test('lead sem contato abre o lead; tela escolhida abre a tela; sem destino abre os detalhes', async () => {
  const t = await comMissoes();
  await t.clicar(titulo('a_lead_l1'));
  assert.equal(t.$('#modalRoot input[name="nome"]')?.value, 'Lead Inventado');
  assert.match(t.texto('#modalRoot .av-faixa'), /quando o contato for registrado/);
  await t.clicar('#modalRoot [data-close]');
  await t.clicar(titulo('tela'));
  assert.equal(t.w.location.hash, '#agenda');
  assert.match(t.texto('#main .av-faixa'), /Missão tela.*Despachar/);
  await t.ir('missoes');
  assert.equal(t.$('.av-faixa'), null, 'o lembrete não segue para outra tela');
  await t.clicar(titulo('solta'));
  assert.match(t.texto('#modalRoot h2'), /Missão/);
  assert.deepEqual(t.erros, []);
});

test('missão de outra pessoa abre os detalhes, não a tela', async () => {
  const t = await comMissoes({ papel: 'admin' });
  await t.clicar('[data-act="missTab"][data-t="equipe"]');
  await t.clicar(titulo('a_lead_l1'));
  assert.equal(t.$('#modalRoot input[name="nome"]'), null);
  assert.match(t.texto('#modalRoot'), /Linha do tempo/);
});

test('quem cria a missão escolhe a tela que ela abre', async () => {
  const t = await comMissoes({ papel: 'admin', api: { 'GET /api/avisos': { avisos: [] }, 'POST /api/missoes': { ok: true, ids: ['n1'] } } });
  await t.clicar('[data-act="missNova"]');
  await t.escolher('#mn_tit', 'Conferir o gel');
  await t.escolher('#mn_tela', 'estoque');
  t.$('#modalRoot input[name="resp"]').checked = true;
  await t.enviar();
  assert.equal(t.pedidos.find((p) => p.url === '/api/missoes').corpo.tela, 'estoque');
});
