// Missão de cobrança: uma por cliente, atualizada quando muda e fechada quando a dívida acaba.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planejarCobrancas, textoCobranca } from '../server/missoesCobranca.js';

const parc = (id, clienteId, x = {}) => ({ id, clienteId, valor: 100, vencimento: '2026-12-10', descricao: 'Pacote', parcela: '', nova: true, ...x });
const miss = (id, x = {}) => ({ id, status: 'aberta', criadoEm: `2026-12-1${id.length % 10}T10:00:00Z`, despachos: [], auto: { regra: 'atraso' }, ...x });
const plano = (atrasadas, missoes = []) => planejarCobrancas({ atrasadas, missoes });

test('várias parcelas da mesma cliente viram uma missão só', () => {
  const p = plano([parc('p1', 'c1'), parc('p2', 'c1'), parc('p3', 'c2')]);
  assert.deepEqual(p.criar.map((x) => [x.id, x.clienteId, x.parcelas]), [['a_atraso_p1', 'c1', ['p1', 'p2']], ['a_atraso_p3', 'c2', ['p3']]]);
  assert.deepEqual([p.fechar, p.juntar, p.atualizar], [[], [], []]);
});

test('parcela sem cliente continua com a missão dela', () => {
  assert.deepEqual(plano([parc('p1', ''), parc('p2', '')]).criar.map((x) => x.parcelas), [['p1'], ['p2']]);
});

test('parcela nova entra na missão aberta da cliente, sem criar outra', () => {
  const p = plano([parc('p1', 'c1'), parc('p2', 'c1')], [miss('a_atraso_p1', { auto: { regra: 'atraso', cliente: 'c1', parcelas: ['p1'] } })]);
  assert.deepEqual(p.criar, []);
  assert.deepEqual(p.atualizar, [{ id: 'a_atraso_p1', clienteId: 'c1', parcelas: ['p1', 'p2'] }]);
  // Nada mudou na rodada seguinte: não grava de novo.
  const q = plano([parc('p1', 'c1'), parc('p2', 'c1')], [miss('a_atraso_p1', { auto: { regra: 'atraso', cliente: 'c1', parcelas: ['p1', 'p2'] } })]);
  assert.deepEqual(q, { criar: [], atualizar: [], fechar: [], juntar: [] });
});

test('parcela recém-vencida só cria missão depois do prazo da regra', () => {
  assert.deepEqual(plano([parc('p1', 'c1', { nova: false })]).criar, []);
});

test('fecha quando tudo foi pago, e encolhe quando sobra alguma', () => {
  const m = miss('a_atraso_p1', { auto: { regra: 'atraso', cliente: 'c1', parcelas: ['p1', 'p2'] } });
  assert.deepEqual(plano([], [m]).fechar, ['a_atraso_p1']);
  assert.deepEqual(plano([parc('p2', 'c1')], [m]).atualizar, [{ id: 'a_atraso_p1', clienteId: 'c1', parcelas: ['p2'] }]);
  // As antigas guardavam a parcela só no identificador.
  assert.deepEqual(plano([], [miss('a_atraso_p9')]).fechar, ['a_atraso_p9']);
  assert.deepEqual(plano([], [miss('a_atraso_p1', { status: 'encerrada' })]).fechar, []);
});

test('as antigas, uma por parcela, se juntam na mais trabalhada; a que já tem despacho não some', () => {
  const v = { tipo: 'cliente', id: 'c1' };
  const ms = [miss('a_atraso_p1', { vinculo: v, criadoEm: '2026-12-01' }), miss('a_atraso_p2', { vinculo: v, criadoEm: '2026-12-02', despachos: [{ tipo: 'amanha' }] }), miss('a_atraso_p3', { vinculo: v, criadoEm: '2026-12-03' })];
  const p = plano(['p1', 'p2', 'p3'].map((i) => parc(i, 'c1')), ms);
  assert.deepEqual(p.atualizar, [{ id: 'a_atraso_p2', clienteId: 'c1', parcelas: ['p2', 'p1', 'p3'] }]);
  assert.deepEqual(p.juntar.map((x) => x.id), ['a_atraso_p1', 'a_atraso_p3']);
  const duas = [ms[1], miss('a_atraso_p4', { vinculo: v, criadoEm: '2026-12-04', despachos: [{ tipo: 'parcial' }] })];
  assert.deepEqual(plano([parc('p2', 'c1'), parc('p4', 'c1')], duas).juntar, []);
});

test('missão encerrada ou apagada não volta para a mesma parcela, mas a próxima parcela cria outra', () => {
  for (const status of ['encerrada', 'cancelada', 'apagada']) {
    const m = miss('a_atraso_p1', { status, auto: { regra: 'atraso', cliente: 'c1', parcelas: ['p1', 'p2'] } });
    assert.deepEqual(plano([parc('p1', 'c1'), parc('p2', 'c1')], [m]).criar, [], status);
    assert.deepEqual(plano([parc('p1', 'c1'), parc('p3', 'c1')], [m]).criar.map((x) => x.parcelas), [['p3']], status);
  }
});

test('no máximo 30 cobranças abertas ao mesmo tempo: as próximas entram quando alguma fecha', () => {
  const muitas = Array.from({ length: 50 }, (_, i) => parc(`p${i}`, `c${i}`));
  assert.equal(plano(muitas).criar.length, 30);
  const abertas = muitas.slice(0, 28).map((p) => miss(`a_atraso_${p.id}`, { auto: { regra: 'atraso', cliente: p.clienteId, parcelas: [p.id] } }));
  assert.deepEqual(plano(muitas, abertas).criar.map((x) => x.id), ['a_atraso_p28', 'a_atraso_p29']);
});

test('o texto diz quantas são, o total e cada parcela', () => {
  const um = textoCobranca([parc('p1', 'c1', { parcela: '2/10' })], 'Cliente Um');
  assert.equal(um.titulo, 'Cobrar parcela atrasada: Cliente Um');
  assert.match(um.desc, /Pacote \(2\/10\) de R\$ 100,00, vencida em 10\/12\/2026/);
  const dois = textoCobranca([parc('p1', 'c1'), parc('p2', 'c1', { valor: 50.5, vencimento: '2026-11-10' })], '');
  assert.equal(dois.titulo, 'Cobrar 2 parcelas atrasadas');
  assert.match(dois.desc, /Total: R\$ 150,50/);
});
