/* Cálculos trabalhistas e do Simples Nacional (estimativas) — dezembro/2026, pedido do Lucas.
   O sistema NÃO faz a folha oficial (eSocial, DCTFWeb, FGTS Digital): estes números servem para a clínica
   saber quanto vai pagar e conferir o que o contador mandar.

   Tabelas de 2026 (conferidas em 15/12/2026):
   - Salário mínimo R$ 1.621,00 (Decreto 12.797/2025).
   - INSS do empregado: 7,5% até 1.621,00; 9% até 2.902,84; 12% até 4.354,27; 14% até 8.475,55 (teto)
     (Portaria Interministerial MPS/MF 13/2026). Cálculo progressivo, faixa a faixa.
   - IRRF mensal: isento até 2.428,80; 7,5% (−182,16) até 2.826,65; 15% (−394,16) até 3.751,05;
     22,5% (−675,49) até 4.664,68; 27,5% (−908,73) acima. Dependente R$ 189,59; desconto simplificado R$ 607,20.
     Redução da Lei 15.270/2025 (art. 3º-A da Lei 9.250): até R$ 5.000 de rendimento tributável o imposto
     zera (redução até R$ 312,89); de 5.000,01 a 7.350, redução = 978,62 − 0,133145 × rendimento; vale
     também para o 13º (§ 3º). Limitada ao imposto calculado.
   - FGTS 8% (empresa).
   - Simples Nacional, Anexo III (serviços), LC 123/2006 com LC 155/2016: alíquota efetiva =
     (RBT12 × nominal − parcela a deduzir) / RBT12. Na empresa do Simples (Anexo III) a contribuição
     patronal do INSS já está dentro do DAS.
   Ao mudar o ano, atualize TABELAS e confira as fontes oficiais. */
"use strict";
(function (g) {
const TABELAS = {
  2026: {
    salarioMinimo: 1621,
    inss: [[1621.00, 7.5], [2902.84, 9], [4354.27, 12], [8475.55, 14]],
    irrf: [[2428.80, 0, 0], [2826.65, 7.5, 182.16], [3751.05, 15, 394.16], [4664.68, 22.5, 675.49], [Infinity, 27.5, 908.73]],
    dependente: 189.59, simplificado: 607.20,
    reducao: { isentoAte: 5000, maximo: 312.89, ate: 7350, a: 978.62, b: 0.133145 },
    fgts: 8,
  },
};
const ANEXO_III = [[180000, 6, 0], [360000, 11.2, 9360], [720000, 13.5, 17640], [1800000, 16, 35640], [3600000, 21, 125640], [4800000, 33, 648000]];
const r2 = (v) => Math.round((+v || 0) * 100 + Number.EPSILON * 100) / 100;
const tab = (ano) => TABELAS[ano] || TABELAS[Math.max(...Object.keys(TABELAS).map(Number))];

/* ---------- INSS do empregado (progressivo) ---------- */
function inss(base, ano) {
  const t = tab(ano); let ant = 0, tot = 0; base = Math.max(0, +base || 0);
  for (const [lim, al] of t.inss) { if (base <= ant) break; tot += (Math.min(base, lim) - ant) * al / 100; ant = lim; }
  return r2(tot);
}
/* ---------- IRRF mensal (ou do 13º, que é tributado à parte) ---------- */
// rend = rendimento tributável bruto; inssPago = INSS descontado; dep = número de dependentes.
function irrf(rend, inssPago, dep = 0, ano) {
  const t = tab(ano); rend = Math.max(0, +rend || 0);
  const baseLegal = rend - (+inssPago || 0) - (+dep || 0) * t.dependente;
  const baseSimpl = rend - t.simplificado;
  const usaSimpl = baseSimpl < baseLegal;
  const base = Math.max(0, usaSimpl ? baseSimpl : baseLegal);
  const faixa = t.irrf.find(([lim]) => base <= lim);
  const bruto = Math.max(0, base * faixa[1] / 100 - faixa[2]);
  const R = t.reducao;
  let red = rend <= R.isentoAte ? R.maximo : rend <= R.ate ? Math.max(0, R.a - R.b * rend) : 0;
  if (rend <= R.isentoAte) red = bruto; // até R$ 5.000 o imposto fica zero
  red = Math.min(red, bruto);
  return { base: r2(base), aliquota: faixa[1], bruto: r2(bruto), reducao: r2(red), valor: r2(bruto - red), deducao: usaSimpl ? "simplificado" : "legal" };
}

/* ---------- calendário ---------- */
function pascoa(y) { // algoritmo gregoriano (Meeus/Jones/Butcher)
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  return new Date(Date.UTC(y, Math.floor((h + l - 7 * m + 114) / 31) - 1, ((h + l - 7 * m + 114) % 31) + 1));
}
// Feriados nacionais + do DF (30/11, Dia do Evangélico). 21/04 já é nacional.
function feriados(ano) {
  const s = new Set(["01-01", "04-21", "05-01", "09-07", "10-12", "11-02", "11-15", "11-20", "11-30", "12-25"].map((x) => `${ano}-${x}`));
  const p = pascoa(ano); p.setUTCDate(p.getUTCDate() - 2); s.add(p.toISOString().slice(0, 10)); // Sexta-feira Santa
  return s;
}
// Dias úteis (segunda a sábado, sem feriado) e domingos+feriados do mês "AAAA-MM".
function diasDoMes(mes) {
  const [a, m] = mes.split("-").map(Number); const n = new Date(Date.UTC(a, m, 0)).getUTCDate(); const fer = feriados(a);
  let uteis = 0, descanso = 0;
  for (let d = 1; d <= n; d++) { const dt = new Date(Date.UTC(a, m - 1, d)); const iso = dt.toISOString().slice(0, 10); if (dt.getUTCDay() === 0 || fer.has(iso)) descanso++; else uteis++; }
  return { dias: n, uteis, descanso };
}

/* ---------- holerite estimado do mês ---------- */
// p: { mes, salario, comissao, outros, dependentes, vtCusto, diasTrabalhados }
function holerite(p) {
  const [ano] = p.mes.split("-").map(Number); const t = tab(ano); const dm = diasDoMes(p.mes);
  const dias = p.diasTrabalhados == null ? 30 : Math.max(0, Math.min(30, +p.diasTrabalhados));
  const salario = r2((+p.salario || 0) * dias / 30);
  const comissao = r2(+p.comissao || 0);
  const dsr = dm.uteis ? r2(comissao / dm.uteis * dm.descanso) : 0; // repouso remunerado sobre comissões (Lei 605/49, Súmula 27 TST)
  const outros = r2(+p.outros || 0);
  const bruto = r2(salario + comissao + dsr + outros);
  const vInss = inss(bruto, ano);
  const ir = irrf(bruto, vInss, p.dependentes, ano);
  const vt = +p.vtCusto > 0 ? r2(Math.min(+p.vtCusto, (+p.salario || 0) * dias / 30 * 0.06)) : 0; // até 6% do salário-base
  const descontos = r2(vInss + ir.valor + vt);
  const fgts = r2(bruto * t.fgts / 100);
  return { mes: p.mes, dias, salario, comissao, dsr, dm, outros, bruto, inss: vInss, irrf: ir, vt, descontos, liquido: r2(bruto - descontos), fgts };
}

/* ---------- férias ---------- */
// p: { salario, media (média das comissões/variáveis), dias (gozo, 30 padrão), abono (dias vendidos, até 10), dependentes, ano }
function ferias(p) {
  const ano = p.ano || new Date().getFullYear(); const t = tab(ano);
  const base = (+p.salario || 0) + (+p.media || 0);
  const abono = Math.max(0, Math.min(10, +p.abono || 0));
  const dias = p.dias == null ? 30 - abono : Math.max(0, Math.min(30 - abono, +p.dias));
  const valor = r2(base / 30 * dias); const terco = r2(valor / 3);
  const abonoValor = r2(base / 30 * abono); const abonoTerco = r2(abonoValor / 3); // abono pecuniário: sem INSS, IRRF e FGTS
  const trib = r2(valor + terco);
  const vInss = inss(trib, ano); const ir = irrf(trib, vInss, p.dependentes, ano);
  const liquido = r2(trib + abonoValor + abonoTerco - vInss - ir.valor);
  return { base: r2(base), dias, abono, valor, terco, abonoValor, abonoTerco, bruto: r2(trib + abonoValor + abonoTerco), inss: vInss, irrf: ir, liquido, fgts: r2(trib * t.fgts / 100) };
}

/* ---------- 13º salário ---------- */
// Avos: cada mês do ano com 15 dias ou mais de trabalho conta 1/12.
function avos13(ano, admissao, desligamento) {
  let n = 0;
  for (let m = 1; m <= 12; m++) {
    const ini = new Date(Date.UTC(ano, m - 1, 1)), fim = new Date(Date.UTC(ano, m, 0));
    const a = admissao ? new Date(admissao + "T00:00:00Z") : null, d = desligamento ? new Date(desligamento + "T00:00:00Z") : null;
    const de = a && a > ini ? a : ini, ate = d && d < fim ? d : fim;
    if (ate < de) continue;
    if (Math.round((ate - de) / 864e5) + 1 >= 15) n++;
  }
  return n;
}
// p: { salario, media, avos, dependentes, ano }
function decimo(p) {
  const ano = p.ano || new Date().getFullYear(); const t = tab(ano);
  const avos = Math.max(0, Math.min(12, p.avos == null ? 12 : +p.avos));
  const total = r2(((+p.salario || 0) + (+p.media || 0)) / 12 * avos);
  const primeira = r2(total / 2); // até 30/11, sem descontos
  const vInss = inss(total, ano); const ir = irrf(total, vInss, p.dependentes, ano);
  const segunda = r2(total - primeira - vInss - ir.valor); // até 20/12
  return { avos, total, primeira, segunda, inss: vInss, irrf: ir, liquido: r2(total - vInss - ir.valor), fgts1: r2(primeira * t.fgts / 100), fgts2: r2((total - primeira) * t.fgts / 100), fgts: r2(total * t.fgts / 100) };
}

/* ---------- custo mensal da pessoa para a clínica ---------- */
// Simples Nacional (Anexo III): sem INSS patronal fora do DAS. Provisões de férias (+1/3) e 13º, com FGTS.
function custoMensal(p) {
  const ano = p.ano || new Date().getFullYear(); const t = tab(ano);
  const rem = (+p.salario || 0) + (+p.media || 0);
  const fgts = r2(rem * t.fgts / 100);
  const provFerias = r2(rem / 12 * 4 / 3); const prov13 = r2(rem / 12);
  const fgtsProv = r2((provFerias + prov13) * t.fgts / 100);
  return { remuneracao: r2(rem), fgts, provFerias, prov13, fgtsProv, vt: r2(Math.max(0, (+p.vtCusto || 0) - Math.min(+p.vtCusto || 0, (+p.salario || 0) * 0.06))), total: r2(rem + fgts + provFerias + prov13 + fgtsProv + Math.max(0, (+p.vtCusto || 0) - Math.min(+p.vtCusto || 0, (+p.salario || 0) * 0.06))) };
}

/* ---------- rescisão (simulação) ---------- */
const TIPOS_RESC = { semJusta: "Dispensa sem justa causa", pedido: "Pedido de demissão", acordo: "Acordo (art. 484-A da CLT)", justaCausa: "Dispensa por justa causa", termino: "Fim do contrato de experiência" };
const addDias = (iso, n) => { const d = new Date(iso + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const anosCompletos = (a, b) => { const x = new Date(a + "T00:00:00Z"), y = new Date(b + "T00:00:00Z"); let n = y.getUTCFullYear() - x.getUTCFullYear(); if (y.getUTCMonth() < x.getUTCMonth() || (y.getUTCMonth() === x.getUTCMonth() && y.getUTCDate() < x.getUTCDate())) n--; return Math.max(0, n); };
// Avos de férias proporcionais: meses (de aniversário a aniversário) do período aquisitivo atual, fração ≥15 dias conta 1.
function avosFerias(admissao, ate) {
  const a = new Date(admissao + "T00:00:00Z"), f = new Date(ate + "T00:00:00Z");
  let ini = new Date(a); while (true) { const p = new Date(ini); p.setUTCFullYear(p.getUTCFullYear() + 1); if (p > f) break; ini = p; }
  let n = 0, c = new Date(ini);
  while (true) { const prox = new Date(c); prox.setUTCMonth(prox.getUTCMonth() + 1); if (prox <= addDate(f, 1)) { n++; c = prox; } else { if (Math.round((f - c) / 864e5) + 1 >= 15) n++; break; } }
  return Math.min(12, n);
}
function addDate(d, n) { const x = new Date(d); x.setUTCDate(x.getUTCDate() + n); return x; }
// p: { tipo, salario, media, admissao, desligamento, avisoIndenizado (sem justa/acordo), avisoCumprido (pedido),
//      feriasVencidasDias, saldoFgts (se souber; senão estimado), dependentes, decimoPago (13º do ano já pago) }
function rescisao(p) {
  const tipo = p.tipo || "semJusta"; const deslig = p.desligamento; const ano = Number(deslig.slice(0, 4)); const t = tab(ano);
  const sal = +p.salario || 0, base = sal + (+p.media || 0);
  const dia = Number(deslig.slice(8, 10));
  const saldoSalario = r2(sal / 30 * Math.min(30, dia));
  const anos = anosCompletos(p.admissao, deslig);
  let avisoDias = 0, avisoValor = 0, avisoDesconto = 0;
  if ((tipo === "semJusta" || tipo === "acordo") && p.avisoIndenizado !== false) { avisoDias = Math.min(90, 30 + 3 * anos); if (tipo === "acordo") avisoDias = Math.floor(avisoDias / 2); avisoValor = r2(base / 30 * avisoDias); }
  if (tipo === "pedido" && p.avisoCumprido === false) avisoDesconto = r2(sal);
  const projetada = addDias(deslig, avisoDias); // aviso indenizado conta como tempo de serviço
  const temProp = tipo !== "justaCausa";
  // 13º: avos do ano do desligamento (até a data projetada ou 31/12) e, se o aviso passar da virada, avos do ano seguinte.
  const fimAno = `${ano}-12-31`;
  const av13a = temProp ? avos13(ano, p.admissao, projetada < fimAno ? projetada : fimAno) : 0;
  const av13b = temProp && projetada > fimAno ? avos13(ano + 1, null, projetada) : 0;
  const av13 = av13a + av13b;
  const dec = r2(base / 12 * av13); const decAdiant = p.decimoPago ? Math.min(dec, r2(+p.decimoPago)) : 0; // 13º do ano já pago (1ª parcela ou tudo)
  const venc = Math.max(0, +p.feriasVencidasDias || 0);
  const feriasVenc = r2(base / 30 * venc); const feriasVencTerco = r2(feriasVenc / 3);
  const avF = temProp ? avosFerias(p.admissao, projetada) : 0;
  const feriasProp = r2(base / 12 * avF); const feriasPropTerco = r2(feriasProp / 3);
  // FGTS: depósito do mês da rescisão (saldo + 13º + aviso) e multa
  const fgtsMes = r2((saldoSalario + dec + avisoValor) * t.fgts / 100);
  const meses = Math.max(1, Math.round((new Date(deslig) - new Date(p.admissao)) / (864e5 * 30.44)));
  const saldoFgts = p.saldoFgts != null && p.saldoFgts !== "" ? +p.saldoFgts : r2(base * t.fgts / 100 * meses * (1 + 1 / 12 + 1 / 36)); // estimativa com 13º e 1/3
  const multaPct = tipo === "semJusta" ? 40 : tipo === "acordo" ? 20 : 0;
  const multa = r2((saldoFgts + fgtsMes) * multaPct / 100);
  // Descontos: INSS sobre saldo de salário e sobre 13º (separados); verbas indenizadas (aviso indenizado, férias indenizadas) sem INSS/IRRF.
  const inssSal = inss(saldoSalario, ano); const irSal = irrf(saldoSalario, inssSal, p.dependentes, ano);
  const dec13Liq = r2(dec - decAdiant); const inss13 = inss(dec, ano); const ir13 = irrf(dec, inss13, p.dependentes, ano);
  const proventos = r2(saldoSalario + avisoValor + dec + feriasVenc + feriasVencTerco + feriasProp + feriasPropTerco);
  const descontos = r2(inssSal + irSal.valor + inss13 + ir13.valor + avisoDesconto + decAdiant);
  return {
    tipo, tipoTxt: TIPOS_RESC[tipo], anos, projetada, avisoDias, avisoValor, avisoDesconto, saldoSalario,
    av13, av13a, av13b, anoDeslig: ano, dec, decAdiant, dec13Liq, avF, feriasVenc, feriasVencTerco, feriasProp, feriasPropTerco,
    inssSal, irSal, inss13, ir13, proventos, descontos, liquido: r2(proventos - descontos),
    fgtsMes, saldoFgts: r2(saldoFgts), saldoFgtsEstimado: !(p.saldoFgts != null && p.saldoFgts !== ""), multaPct, multa,
    saqueFgts: tipo === "semJusta" ? "100% do saldo" : tipo === "acordo" ? "80% do saldo" : tipo === "termino" ? "100% do saldo" : "não saca",
    seguroDesemprego: tipo === "semJusta",
    custoClinica: r2(proventos - avisoDesconto - decAdiant + fgtsMes + multa),
  };
}

/* ---------- Simples Nacional (Anexo III) ---------- */
function simples(rbt12) {
  rbt12 = +rbt12 || 0;
  const f = ANEXO_III.find(([lim]) => rbt12 <= lim) || ANEXO_III[ANEXO_III.length - 1];
  const idx = ANEXO_III.indexOf(f) + 1;
  const efetiva = rbt12 > 0 ? (rbt12 * f[1] / 100 - f[2]) / rbt12 * 100 : f[1];
  return { faixa: idx, nominal: f[1], deduzir: f[2], efetiva: Math.round(efetiva * 100) / 100, acimaLimite: rbt12 > 4800000 };
}
// Empresa com menos de 12 meses: RBT12 = média dos meses anteriores × 12 (LC 123, art. 18, § 2º).
function rbt12De(valoresMesesAnteriores) {
  const v = (valoresMesesAnteriores || []).map(Number);
  const com = v.filter((x) => x > 0).length;
  if (com === 0) return 0;
  if (v.length >= 12 && com >= 12) return r2(v.slice(-12).reduce((s, x) => s + x, 0));
  const desde = v.findIndex((x) => x > 0); const meses = v.slice(desde);
  return r2(meses.reduce((s, x) => s + x, 0) / meses.length * 12);
}

const API = { TABELAS, ANEXO_III, TIPOS_RESC, inss, irrf, feriados, diasDoMes, holerite, ferias, avos13, decimo, custoMensal, avosFerias, rescisao, simples, rbt12De, r2 };
g.SLFolha = API;
})(typeof window !== "undefined" ? window : globalThis);
