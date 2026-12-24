// Missões: apagar (só administração) e ver todas as de uma pessoa (revisão das telas de 24/12/2026, lote 4).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { abrirSistema, emDias, hoje } from './ajuda/tela.js';

const missao = (id, resp, x = {}) => ({ id, titulo: `Missão ${id}`, desc: '', tipo: 'tarefa', resp, respNome: resp === 'p-ven' ? 'Vendedora Teste' : 'Aplicadora Teste', criadoPor: 'u9', criadoPorNome: 'Gerente', criadoEm: `${emDias(-3)}T10:00:00Z`, prazo: hoje(), prioridade: 'normal', status: 'aberta', despachos: [], passos: [], ...x });
const colecoes = { missoes: [
  missao('m1', 'p-ven'), missao('m2', 'p-ven', { prazo: emDias(-2) }), missao('m3', 'p-ven', { status: 'encerrada', encerradaEm: `${emDias(-200)}T10:00:00Z`, criadoEm: `${emDias(-201)}T10:00:00Z` }),
  missao('m4', 'p-ven', { status: 'cancelada' }), missao('m5', 'p-apl'), missao('a_atraso_p1', 'p-ven', { auto: { regra: 'atraso' } })] };
const abrir = (papel, api) => abrirSistema({ papel, tela: 'missoes', colecoes, api });
const lista = (t) => t.$$('#main .miss [data-act="missVer"]').map((x) => x.dataset.id).sort().join(' ');

test('em Acompanhamento, clicar no nome mostra todas as missões da pessoa, com filtro por situação', async () => {
  const t = await abrir('admin');
  await t.clicar('[data-act="missTab"][data-t="acomp"]');
  await t.clicar('[data-act="missPessoa"][data-id="p-ven"]');
  assert.match(t.texto('#main'), /Missões de Vendedora Teste/);
  assert.equal(lista(t), 'a_atraso_p1 m1 m2 m3 m4', 'inclusive as antigas, fora do período da tabela');
  for (const [v, certo] of [['abertas', 'a_atraso_p1 m1 m2'], ['vencidas', 'm2'], ['encerradas', 'm3'], ['canceladas', 'm4'], ['todas', 'a_atraso_p1 m1 m2 m3 m4']]) {
    await t.clicar(`[data-act="missPst"][data-v="${v}"]`); assert.equal(lista(t), certo, v);
  }
  await t.escolher('#missPes', 'p-apl');
  assert.equal(lista(t), 'm5');
  await t.clicar('[data-act="missPessoa"][data-id=""]');
  assert.ok(t.$('#main table'));
});

test('a administração apaga uma missão, e o sistema avisa que a automática não volta', async () => {
  const t = await abrir('admin', { 'POST /api/missoes/m1/apagar': { ok: true }, 'POST /api/missoes/a_atraso_p1/apagar': { ok: true } });
  await t.clicar('[data-act="missTab"][data-t="equipe"]');
  await t.clicar('[data-act="missApagar"][data-id="m1"]');
  assert.match(t.texto('#modalRoot'), /Missão m1/);
  assert.doesNotMatch(t.texto('#modalRoot'), /não cria de novo/);
  await t.enviar();
  assert.ok(t.pedidos.some((p) => p.metodo === 'POST' && p.url === '/api/missoes/m1/apagar'));
  await t.clicar('[data-act="missApagar"][data-id="a_atraso_p1"]');
  assert.match(t.texto('#modalRoot'), /não cria de novo/);
});

test('quem não é da administração não vê o botão de apagar', async () => {
  const t = await abrir('gerente');
  await t.clicar('[data-act="missTab"][data-t="equipe"]');
  assert.ok(t.$('#main .miss'));
  assert.equal(t.$('[data-act="missApagar"]'), null);
});
