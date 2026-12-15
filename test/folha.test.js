// Cálculos trabalhistas e do Simples (public/js/folha.js), com valores de referência de 2026.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../public/js/folha.js';
const F = globalThis.SLFolha;

test('INSS 2026 progressivo e teto', () => {
  assert.equal(F.inss(1621), 121.58);
  assert.equal(F.inss(3000), 248.6);
  assert.equal(F.inss(8475.55), 988.09);
  assert.equal(F.inss(20000), 988.09);
});

test('IRRF 2026 com a redução da Lei 15.270', () => {
  assert.equal(F.irrf(5000, F.inss(5000)).valor, 0); // até R$ 5 mil: zero
  const r = F.irrf(6000, F.inss(6000));
  assert.equal(r.reducao, 179.75); // 978,62 − 0,133145 × 6.000
  assert.equal(r.valor, 385.1);
  const s = F.irrf(7350, F.inss(7350)); assert.equal(s.reducao, 0);
  const d = F.irrf(6000, F.inss(6000), 2); assert.ok(d.valor < r.valor); // dependentes reduzem
});

test('feriados e repouso sobre comissões', () => {
  assert.ok(F.feriados(2027).has('2027-03-26')); // Sexta-feira Santa
  const dm = F.diasDoMes('2026-12'); assert.deepEqual([dm.uteis, dm.descanso], [26, 5]);
  const h = F.holerite({ mes: '2026-12', salario: 2000, comissao: 1300 });
  assert.equal(h.dsr, 250); // 1.300 ÷ 26 × 5
  assert.equal(h.bruto, 3550);
  assert.equal(h.liquido, r2(3550 - h.inss - h.irrf.valor));
  assert.equal(h.fgts, 284);
  const p = F.holerite({ mes: '2026-12', salario: 3000, diasTrabalhados: 15, vtCusto: 300 });
  assert.equal(p.salario, 1500); assert.equal(p.vt, 90);
});
const r2 = (v) => Math.round(v * 100) / 100;

test('férias com 1/3 e abono', () => {
  const f = F.ferias({ salario: 3000, abono: 10, ano: 2026 });
  assert.equal(f.dias, 20); assert.equal(f.valor, 2000); assert.equal(f.terco, 666.67);
  assert.equal(f.abonoValor, 1000); assert.equal(f.inss, F.inss(2666.67));
});

test('13º: avos e parcelas', () => {
  assert.equal(F.avos13(2026, '2026-03-20', null), 9); // março tem 12 dias: não conta
  assert.equal(F.avos13(2026, '2026-03-17', null), 10);
  const d = F.decimo({ salario: 3000, avos: 12, ano: 2026 });
  assert.equal(d.primeira, 1500); assert.equal(d.segunda, r2(3000 - 1500 - F.inss(3000)));
});

test('rescisão sem justa causa e pedido de demissão', () => {
  const r = F.rescisao({ tipo: 'semJusta', salario: 3000, admissao: '2024-03-10', desligamento: '2026-10-15' });
  assert.equal(r.avisoDias, 36); assert.equal(r.saldoSalario, 1500); assert.equal(r.multaPct, 40);
  assert.equal(r.av13, 11); // aviso projeta até 20/11
  assert.ok(r.seguroDesemprego);
  const p = F.rescisao({ tipo: 'pedido', salario: 3000, admissao: '2026-01-05', desligamento: '2026-08-10', avisoCumprido: false });
  assert.equal(p.av13, 7); assert.equal(p.avF, 7); assert.equal(p.avisoDesconto, 3000); assert.equal(p.multa, 0);
  const j = F.rescisao({ tipo: 'justaCausa', salario: 3000, admissao: '2025-01-05', desligamento: '2026-08-10', feriasVencidasDias: 30 });
  assert.equal(j.dec, 0); assert.equal(j.feriasProp, 0); assert.equal(j.feriasVenc, 3000);
});

test('Simples Nacional Anexo III', () => {
  assert.equal(F.simples(150000).efetiva, 6);
  assert.equal(F.simples(300000).efetiva, 8.08);
  assert.equal(F.simples(1000000).efetiva, 12.44);
  assert.equal(F.rbt12De([0, 0, 0, 0, 0, 0, 0, 0, 0, 10000, 20000, 30000]), 240000); // menos de 12 meses: média × 12
  assert.equal(F.rbt12De(Array(12).fill(10000)), 120000);
});
