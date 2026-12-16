/* Contabilidade — dezembro/2026, pedido do Lucas. Abas novas em Gestão → Financeiro:
   - Margem: quanto sobra de cada pacote do catálogo depois de imposto, taxa do cartão/Pix, comissões e insumos
     (com calculadora de custo de insumos por sessão);
   - Fluxo de caixa: saldo projetado em 30/60/90 dias, ponto de equilíbrio do mês, orçamento por categoria e
     faturamento dos últimos 12 meses (limite do Simples);
   - Fechamento do mês: conferências, trava do mês, pacote do contador (ZIP) e envio por e-mail.
   Também: comprovante anexado em cada despesa. Carregado antes de app.js; o app chama window.SLContab(ctx). */
"use strict";
window.SLContab = function (X) {
const { S, A, esc, opt, fld, toast, render, openModal, closeModal, today, addDays, fmtDate, BRL, papelReal, save, monthName, mesAtual, sumV, saldoConta, contas, recebido, area, FORMAS, folhaDoMes } = X;
const api = (m, u, b) => SL.api(m, u, b);
const PADRAO = { aliquota: 6, aliquotaModo: "auto", rbt12Manual: null, taxas: { pix: 0.99, debito: 1.99, credito: 4.98, creditoParcelado: 9.5, boleto: 3.49, recorrente: 4.98, dinheiro: 0 }, insumos: [], manutencaoMensal: 0, minutosMes: 0, comissaoVendaPct: null, comissaoAplicPct: null, orcamento: {}, categoriasFixas: ["Aluguel", "Condomínio e IPTU", "Energia", "Internet e telefone", "Salários", "Contabilidade", "Sistemas"], emailContador: "", envioAutomatico: false, diaEnvio: 5 };
const cfg = () => { const c = (S.contabCfg || []).find((x) => x.id === "geral") || {}; return { ...PADRAO, ...c, taxas: { ...PADRAO.taxas, ...(c.taxas || {}) } }; };
const salvarCfg = async (mud) => { const c = { ...cfg(), ...mud }; delete c.id; return save("contabConfig", "geral", c); };
const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : 0);
const r2 = (v) => Math.round(v * 100) / 100;
const fimDoMes = (m) => { const [a, n] = m.split("-").map(Number); return `${m}-${String(new Date(a, n, 0).getDate()).padStart(2, "0")}`; };
const mesAnt = (m) => { const [a, n] = m.split("-").map(Number); return n === 1 ? `${a - 1}-12` : `${a}-${String(n - 1).padStart(2, "0")}`; };
const nomeMes = (m) => `${monthName(m)} de ${m.slice(0, 4)}`;
const membrosFn = (f) => (S.config.profissionais || []).filter((p) => p.ativo !== false && (p.funcao || "aplicadora") === f && +p.comissao > 0);
const media = (l) => (l.length ? l.reduce((s, x) => s + x, 0) / l.length : 0);

/* ---------- imposto do Simples Nacional (Anexo III) ---------- */
// Faturamento dos 12 meses anteriores ao mês (RBT12): o informado pelo contador ou o recebido registrado no sistema.
const recebidoNoMes = (m) => sumV(S.pags.filter((p) => recebido(p) && (p.pagoEm || "").startsWith(m)));
function imposto(mes = mesAtual()) {
  const c = cfg(); const F = window.SLFolha;
  const ant = []; let m = mes; for (let i = 0; i < 12; i++) { m = mesAnt(m); ant.unshift(recebidoNoMes(m)); }
  const manual = +c.rbt12Manual > 0;
  const rbt12 = manual ? +c.rbt12Manual : (F ? F.rbt12De(ant) : ant.reduce((s, x) => s + x, 0));
  const sn = F ? F.simples(rbt12) : { faixa: 1, nominal: 6, efetiva: 6, deduzir: 0 };
  const fixa = c.aliquotaModo === "fixa";
  return { rbt12, manual, ...sn, aliquota: fixa ? +c.aliquota || 0 : sn.efetiva, fixa, mesesComDados: ant.filter((x) => x > 0).length };
}
const aliq = () => imposto().aliquota;
const vencDas = (m) => { const [a, n] = m.split("-").map(Number); const d = new Date(Date.UTC(n === 12 ? a + 1 : a, n % 12, 20)); return d.toISOString().slice(0, 10); };

/* ---------- custos por sessão ---------- */
// Insumos: { nome, custo (R$ da embalagem), rende (quantidade), por: "sessao" | "minuto" }.
function custoInsumos() {
  const c = cfg(); let fixo = 0, porMin = 0;
  for (const i of c.insumos || []) { const v = (+i.custo || 0) / Math.max(1, +i.rende || 1); if (i.por === "minuto") porMin += v; else fixo += v; }
  if (+c.manutencaoMensal > 0 && +c.minutosMes > 0) porMin += c.manutencaoMensal / c.minutosMes;
  return { fixo, porMin };
}
const minutosSessao = (areas) => Math.max(15, (areas || []).reduce((s, id) => s + (Number(area(id)?.duracao) || 15), 0));
function comissoes() {
  const c = cfg();
  return { venda: c.comissaoVendaPct != null && c.comissaoVendaPct !== "" ? +c.comissaoVendaPct : media(membrosFn("vendas").map((p) => +p.comissao)), aplic: c.comissaoAplicPct != null && c.comissaoAplicPct !== "" ? +c.comissaoAplicPct : media(membrosFn("aplicadora").map((p) => +p.comissao)) };
}
// Margem de um preço: o que sobra depois de imposto, taxa, comissões e insumos.
function margem(preco, sessoes, areas, taxaPct) {
  const c = cfg(); const co = comissoes(); const ins = custoInsumos();
  const imp = preco * aliq() / 100; const taxa = preco * (taxaPct || 0) / 100;
  const comis = preco * (co.venda + co.aplic) / 100;
  const insumos = (+sessoes || 1) * (ins.fixo + ins.porMin * minutosSessao(areas));
  const sobra = preco - imp - taxa - comis - insumos;
  return { preco, imposto: imp, taxa, comis, insumos, sobra, pct: pct(sobra, preco) };
}
// Margem média do catálogo (usada no ponto de equilíbrio).
function margemMedia() {
  const ms = (S.config.pacotesModelo || []).filter((p) => +p.precoVista > 0);
  if (!ms.length) return null;
  const t = cfg().taxas;
  return media(ms.map((p) => (margem(+p.precoVista, p.sessoes, p.areas, t.pix).pct + margem(+p.precoPrazo || +p.precoVista, p.sessoes, p.areas, +p.maxParcelas > 1 ? t.creditoParcelado : t.credito).pct) / 2));
}

function tabMargem() {
  const c = cfg(); const co = comissoes(); const ins = custoInsumos(); const t = c.taxas;
  const q = (S.mgQ || "").toLowerCase();
  const linhas = (S.config.pacotesModelo || []).filter((p) => +p.precoVista > 0 && (!q || String(p.nome || "").toLowerCase().includes(q))).map((p) => {
    const v = margem(+p.precoVista, p.sessoes, p.areas, t.pix);
    const pz = margem(+p.precoPrazo || +p.precoVista, p.sessoes, p.areas, +p.maxParcelas > 1 ? t.creditoParcelado : t.credito);
    return { p, v, pz };
  }).sort((a, b) => a.pz.pct - b.pz.pct);
  const cor = (x) => (x < 15 ? "vencido" : x < 30 ? "pendente" : "realizado");
  const semInsumo = !(c.insumos || []).length;
  return `<div class="card"><div class="card-head"><h2>Margem por pacote do catálogo</h2><button class="btn sm primary" data-act="mgAjustes">Ajustar custos</button></div>
    <p style="margin:0 0 8px;color:var(--muted);max-width:90ch">Quanto sobra de cada venda para pagar aluguel, salários e o lucro, depois de: imposto ${esc(String(aliq()).replace(".", ","))}% · taxa Pix ${esc(t.pix)}% ou cartão parcelado ${esc(t.creditoParcelado)}% · comissões ${r2(co.venda)}% (venda) + ${r2(co.aplic)}% (aplicadora) · insumos ${BRL(ins.fixo)} por sessão + ${BRL(ins.porMin)} por minuto.</p>
    ${semInsumo ? `<div class="banner note warn">Os insumos ainda não foram informados: a margem está maior do que a real. Use "Ajustar custos" e a calculadora de insumos.</div>` : ""}
    <input type="search" id="mgQ" placeholder="Buscar pacote" value="${esc(S.mgQ || "")}" style="max-width:280px;margin:6px 0">
    ${linhas.length ? `<div class="tbl-wrap"><table><thead><tr><th>Pacote</th><th class="num">Sessões</th><th class="num">À vista (Pix)</th><th class="num">Sobra</th><th class="num">Parcelado</th><th class="num">Sobra</th></tr></thead><tbody>${linhas.map(({ p, v, pz }) => `<tr><td>${esc(p.nome)}</td><td class="num">${esc(p.sessoes || "")}</td><td class="num">${BRL(v.preco)}</td><td class="num"><span class="pill ${cor(v.pct)}" title="Imposto ${BRL(v.imposto)} · taxa ${BRL(v.taxa)} · comissões ${BRL(v.comis)} · insumos ${BRL(v.insumos)}">${BRL(v.sobra)} · ${v.pct}%</span></td><td class="num">${BRL(pz.preco)}${+p.maxParcelas > 1 ? ` <small>${esc(p.maxParcelas)}x</small>` : ""}</td><td class="num"><span class="pill ${cor(pz.pct)}" title="Imposto ${BRL(pz.imposto)} · taxa ${BRL(pz.taxa)} · comissões ${BRL(pz.comis)} · insumos ${BRL(pz.insumos)}">${BRL(pz.sobra)} · ${pz.pct}%</span></td></tr>`).join("")}</tbody></table></div>
      <p style="margin:8px 0 0;color:var(--muted);font-size:.85rem">Ordenado pela menor sobra no parcelado. Vermelho = menos de 15% (cuidado com cupom e promoção nesses); amarelo = menos de 30%. Passe o mouse sobre o valor para ver a conta.</p>` : `<div class="empty">Nenhum pacote com preço no catálogo.</div>`}</div>`;
}

function ajustesMargemModal() {
  const c = cfg(); const t = c.taxas; const co = comissoes();
  const ins = (c.insumos || []).length ? c.insumos : [{ nome: "Gel condutor", custo: "", rende: "", por: "minuto" }, { nome: "Descartáveis (lençol, luvas, toalha)", custo: "", rende: "", por: "sessao" }];
  const linha = (i, k) => `<div class="fgrid ins-l"><input name="in_n${k}" value="${esc(i.nome || "")}" placeholder="Insumo" aria-label="Insumo"><input type="number" name="in_c${k}" value="${esc(i.custo ?? "")}" min="0" step="0.01" placeholder="Custo R$" aria-label="Custo"><input type="number" name="in_r${k}" value="${esc(i.rende ?? "")}" min="0" step="1" placeholder="Rende" aria-label="Rende"><select name="in_p${k}" aria-label="Rende em">${opt("sessao", "sessões", i.por !== "minuto")}${opt("minuto", "minutos", i.por === "minuto")}</select></div>`;
  openModal({ title: "Custos para a margem", wide: true, submit: "Salvar",
    body: `<div class="fsec"><h3>Imposto (Simples Nacional, Anexo III)</h3>${(() => { const im = imposto(); return `<p style="margin:0 0 6px">Faturamento dos últimos 12 meses: <b>${BRL(im.rbt12)}</b>${im.manual ? " (informado)" : im.mesesComDados < 12 ? ` (média de ${im.mesesComDados} mês(es) com recebimento × 12)` : ""} · faixa ${im.faixa} · alíquota efetiva <b>${String(im.efetiva).replace(".", ",")}%</b></p>`; })()}
      <div class="fgrid">${fld("mg_md", "Alíquota usada", `<select id="mg_md" name="aliquotaModo">${opt("auto", "Calcular pela tabela do Simples (recomendado)", c.aliquotaModo !== "fixa")}${opt("fixa", "Usar uma alíquota fixa", c.aliquotaModo === "fixa")}</select>`)}${fld("mg_a", "Alíquota fixa (%)", `<input type="number" id="mg_a" name="aliquota" min="0" max="40" step="0.01" value="${esc(c.aliquota)}">`)}${fld("mg_rb", "Faturamento de 12 meses informado pelo contador (R$)", `<input type="number" id="mg_rb" name="rbt12Manual" min="0" step="0.01" value="${esc(c.rbt12Manual ?? "")}" placeholder="em branco = usar o do sistema">`)}</div>
      <p style="margin:0;color:var(--muted);font-size:.82rem">Alíquota efetiva = (faturamento de 12 meses × alíquota da faixa − parcela a deduzir) ÷ faturamento de 12 meses. Até R$ 180 mil é 6%. Se o sistema ainda não tem 12 meses de recebimentos, informe o valor que o contador usa no DAS.</p></div>
    <div class="fsec"><h3>Taxas de recebimento (%)</h3><div class="fgrid">${[["pix", "Pix"], ["debito", "Débito"], ["credito", "Crédito à vista"], ["creditoParcelado", "Crédito parcelado (média)"], ["recorrente", "Recorrente"], ["boleto", "Boleto"]].map(([k, l]) => fld("tx_" + k, l, `<input type="number" id="tx_${k}" name="tx_${k}" min="0" max="30" step="0.01" value="${esc(t[k])}">`)).join("")}</div>
      <p style="margin:0;color:var(--muted);font-size:.82rem">Com "parcelamento sem juros para a cliente" ligado no Mercado Pago, a clínica paga a taxa do parcelamento: confira no painel do Mercado Pago (Seu negócio > Custos).</p></div>
    <div class="fsec"><h3>Comissões consideradas (%)</h3><div class="fgrid">${fld("mg_cv", "Venda", `<input type="number" id="mg_cv" name="comissaoVendaPct" min="0" max="50" step="0.1" value="${esc(c.comissaoVendaPct ?? "")}" placeholder="${r2(co.venda)} (média da equipe)">`)}${fld("mg_ca", "Aplicadora", `<input type="number" id="mg_ca" name="comissaoAplicPct" min="0" max="50" step="0.1" value="${esc(c.comissaoAplicPct ?? "")}" placeholder="${r2(co.aplic)} (média da equipe)">`)}</div></div>
    <div class="fsec"><h3>Calculadora de insumos</h3><p style="margin:0 0 6px;color:var(--muted);font-size:.82rem">Para cada insumo: quanto custa a embalagem e quantas sessões (ou minutos de disparo) ela rende. Ex.: gel de 5 kg por R$ 120 que rende 600 minutos.</p>
      <div id="insLista">${ins.map(linha).join("")}</div><button type="button" class="btn sm" id="insMais">Adicionar insumo</button>
      <div class="fgrid" style="margin-top:8px">${fld("mg_mm", "Manutenção do equipamento por mês (R$)", `<input type="number" id="mg_mm" name="manutencaoMensal" min="0" step="0.01" value="${esc(c.manutencaoMensal || "")}">`)}${fld("mg_mn", "Minutos de sessão por mês (aprox.)", `<input type="number" id="mg_mn" name="minutosMes" min="0" step="1" value="${esc(c.minutosMes || "")}" placeholder="ex.: 6000">`)}</div>
      <p id="insTot" style="margin:6px 0 0"></p></div>`,
    onOpen: (form) => {
      let n = ins.length;
      const tot = () => { let f = 0, m = 0; form.querySelectorAll(".ins-l").forEach((_, k) => { const cu = +form[`in_c${k}`]?.value || 0, re = +form[`in_r${k}`]?.value || 0; if (!cu || !re) return; if (form[`in_p${k}`].value === "minuto") m += cu / re; else f += cu / re; }); const mm = +form.manutencaoMensal.value || 0, mn = +form.minutosMes.value || 0; if (mm && mn) m += mm / mn; document.querySelector("#insTot").innerHTML = `Custo de insumos: <b>${BRL(f)}</b> por sessão + <b>${BRL(m)}</b> por minuto (axilas de 15 min ≈ ${BRL(f + m * 15)} por sessão).`; };
      document.querySelector("#insMais").onclick = () => { document.querySelector("#insLista").insertAdjacentHTML("beforeend", linha({}, n++)); };
      form.addEventListener("input", tot); form.addEventListener("change", tot); tot();
    },
    onSubmit: async (fd, form) => {
      const insumos = [...form.querySelectorAll(".ins-l")].map((_, k) => ({ nome: String(fd.get(`in_n${k}`) || "").trim(), custo: +fd.get(`in_c${k}`) || 0, rende: +fd.get(`in_r${k}`) || 0, por: fd.get(`in_p${k}`) === "minuto" ? "minuto" : "sessao" })).filter((i) => i.nome && i.custo && i.rende).slice(0, 30);
      const taxas = Object.fromEntries(["pix", "debito", "credito", "creditoParcelado", "recorrente", "boleto"].map((k) => [k, +fd.get("tx_" + k) || 0]));
      const num = (k) => (fd.get(k) === "" ? null : +fd.get(k));
      const ok = await salvarCfg({ aliquota: +fd.get("aliquota") || 0, aliquotaModo: fd.get("aliquotaModo") === "fixa" ? "fixa" : "auto", rbt12Manual: num("rbt12Manual"), taxas: { ...cfg().taxas, ...taxas }, comissaoVendaPct: num("comissaoVendaPct"), comissaoAplicPct: num("comissaoAplicPct"), insumos, manutencaoMensal: +fd.get("manutencaoMensal") || 0, minutosMes: +fd.get("minutosMes") || 0 });
      if (ok) toast("Custos salvos"); return !!ok;
    } });
}

/* ---------- fluxo de caixa ---------- */
function tabFluxo() {
  const t = today(); const c = cfg(); const mes = mesAtual();
  const saldo = contas().reduce((s, k) => s + saldoConta(k), 0);
  const semanas = []; let acum = saldo;
  for (let i = 0; i < 13; i++) {
    const de = addDays(t, i * 7), ate = addDays(t, i * 7 + 6);
    const ent = sumV(S.pags.filter((p) => p.status === "pendente" && p.vencimento >= de && p.vencimento <= ate));
    const sai = sumV(S.despesas.filter((d) => d.status !== "pago" && d.vencimento >= de && d.vencimento <= ate));
    acum += ent - sai; semanas.push({ de, ate, ent, sai, acum });
  }
  const atraso = sumV(S.pags.filter((p) => p.status === "pendente" && p.vencimento && p.vencimento < t));
  const despAtraso = sumV(S.despesas.filter((d) => d.status !== "pago" && d.vencimento && d.vencimento < t));
  const tot = (n) => semanas.slice(0, n).reduce((s, w) => ({ ent: s.ent + w.ent, sai: s.sai + w.sai }), { ent: 0, sai: 0 });
  const max = Math.max(1, ...semanas.map((w) => Math.max(w.ent, w.sai)));
  // Ponto de equilíbrio do mês
  const fixasCat = c.categoriasFixas || [];
  const fixos = sumV(S.despesas.filter((d) => fixasCat.includes(d.categoria) && ((d.status === "pago" && (d.pagoEm || "").startsWith(mes)) || (d.status !== "pago" && (d.vencimento || "").startsWith(mes)))));
  const mm = margemMedia(); const pe = mm && mm > 0 ? fixos / (mm / 100) : null;
  const rec = sumV(S.pags.filter((p) => recebido(p) && (p.pagoEm || "").startsWith(mes)));
  // Orçamento
  const orc = c.orcamento || {}; const cats = Object.keys(orc).filter((k) => +orc[k] > 0);
  const gasto = (k) => sumV(S.despesas.filter((d) => d.categoria === k && ((d.status === "pago" && (d.pagoEm || "").startsWith(mes)) || (d.status !== "pago" && (d.vencimento || "").startsWith(mes)))));
  // Últimos 12 meses
  const meses = []; let m = mesAnt(mes); for (let i = 0; i < 12; i++) { meses.unshift(m); m = mesAnt(m); }
  const porMes = meses.map((x) => ({ m: x, v: sumV(S.pags.filter((p) => recebido(p) && (p.pagoEm || "").startsWith(x))) }));
  const rbt12 = porMes.reduce((s, x) => s + x.v, 0); const maxM = Math.max(1, ...porMes.map((x) => x.v));
  return `<div class="kpis"><div class="kpi"><label>Saldo hoje (contas)</label><b>${BRL(saldo)}</b><small>${contas().length ? `${contas().length} conta(s)` : "cadastre as contas em Configurações"}</small></div>
      ${[30, 60, 90].map((n) => { const x = tot(Math.round(n / 7)); return `<div class="kpi ${saldo + x.ent - x.sai < 0 ? "alert" : ""}"><label>Em ${n} dias</label><b>${BRL(saldo + x.ent - x.sai)}</b><small>+${BRL(x.ent)} / −${BRL(x.sai)}</small></div>`; }).join("")}</div>
    <div class="card"><div class="card-head"><h2>Próximas 13 semanas</h2><span>parcelas a receber × contas a pagar</span></div>
    ${atraso || despAtraso ? `<p class="banner note warn">Fora da projeção: ${BRL(atraso)} de parcelas vencidas a receber${despAtraso ? ` e ${BRL(despAtraso)} de contas vencidas a pagar` : ""}.</p>` : ""}
    <div class="tbl-wrap"><table><thead><tr><th>Semana</th><th>Entradas previstas</th><th>Saídas previstas</th><th class="num">Saldo projetado</th></tr></thead><tbody>${semanas.map((w) => `<tr><td>${fmtDate(w.de)} a ${fmtDate(w.ate)}</td><td><div class="meta-bar ok" style="height:8px"><i style="width:${(w.ent / max) * 100}%"></i></div><small>${BRL(w.ent)}</small></td><td><div class="meta-bar" style="height:8px"><i style="width:${(w.sai / max) * 100}%;background:var(--bad,#c44)"></i></div><small>${BRL(w.sai)}</small></td><td class="num" style="color:${w.acum < 0 ? "var(--bad,#b33)" : "inherit"}"><b>${BRL(w.acum)}</b></td></tr>`).join("")}</tbody></table></div></div>
    <div class="card"><div class="card-head"><h2>Ponto de equilíbrio de ${esc(monthName(mes))}</h2><button class="btn sm ghost" data-act="ctFixas">Quais contas são fixas?</button></div>
      ${pe == null ? `<div class="empty">Cadastre os preços do catálogo para calcular.</div>` : `<p style="margin:0 0 6px">Contas fixas do mês: <b>${BRL(fixos)}</b> · cada R$ 100 vendidos deixam cerca de <b>${BRL(mm)}</b> depois de imposto, taxas, comissões e insumos.</p>
      <p style="margin:0 0 6px">Para pagar as contas fixas, a clínica precisa receber <b>${BRL(pe)}</b> no mês. Recebido até hoje: <b>${BRL(rec)}</b>${rec < pe ? ` · faltam <b>${BRL(pe - rec)}</b>` : " · equilíbrio atingido, o que entrar agora é lucro"}.</p>
      <div class="meta-bar ${rec >= pe ? "ok" : ""}"><i style="width:${Math.min(100, pct(rec, pe))}%"></i></div>`}</div>
    <div class="card"><div class="card-head"><h2>Orçamento por categoria</h2><button class="btn sm" data-act="ctOrc">Definir orçamento</button></div>
      ${cats.length ? `<div class="tbl-wrap"><table><thead><tr><th>Categoria</th><th class="num">Orçado</th><th class="num">Gasto no mês</th><th></th></tr></thead><tbody>${cats.map((k) => { const g = gasto(k); const p = pct(g, +orc[k]); return `<tr><td>${esc(k)}</td><td class="num">${BRL(orc[k])}</td><td class="num">${BRL(g)}</td><td style="min-width:140px"><div class="meta-bar ${p > 100 ? "" : "ok"}" style="height:8px"><i style="width:${Math.min(100, p)}%;${p > 100 ? "background:var(--bad,#c44)" : ""}"></i></div><small>${p}%${p > 100 ? " · estourou" : ""}</small></td></tr>`; }).join("")}</tbody></table></div>` : `<div class="empty">Defina um teto por categoria (ex.: marketing) para acompanhar os gastos.</div>`}</div>
    <div class="card"><div class="card-head"><h2>Recebido nos últimos 12 meses</h2><span><b>${BRL(rbt12)}</b></span></div>
      ${(() => { const im = imposto(); return `<p style="margin:0 0 8px;color:var(--muted)">Base da alíquota do Simples (Anexo III): faixa ${im.faixa}, alíquota efetiva <b>${String(im.efetiva).replace(".", ",")}%</b>${im.manual ? ` (com o faturamento informado de ${BRL(im.rbt12)})` : ""}. A próxima faixa começa em ${BRL([180000, 360000, 720000, 1800000, 3600000, 4800000][im.faixa - 1])}. Limite do Simples: R$ 4,8 milhões por ano.</p>`; })()}
      <div style="display:flex;gap:6px;align-items:flex-end;height:120px">${porMes.map((x) => `<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:4px" title="${esc(nomeMes(x.m))}: ${esc(BRL(x.v))}"><div style="width:100%;background:var(--accent,#AF9767);height:${Math.max(2, (x.v / maxM) * 90)}px;border-radius:4px 4px 0 0"></div><small style="font-size:.7rem">${esc(monthName(x.m).slice(0, 3))}</small></div>`).join("")}</div></div>`;
}
function fixasModal() {
  const c = cfg(); const cats = [...new Set([...(S.config.categoriasDespesa || []), ...S.despesas.map((d) => d.categoria), ...(c.categoriasFixas || [])].filter(Boolean))].sort();
  openModal({ title: "Contas fixas", body: `<p style="margin:0 0 8px;color:var(--muted)">Marque as categorias que a clínica paga todo mês, vendendo ou não.</p>${cats.map((k, i) => `<label style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="f${i}" ${c.categoriasFixas.includes(k) ? "checked" : ""}> ${esc(k)}</label>`).join("")}`,
    onSubmit: async (fd) => { const ok = await salvarCfg({ categoriasFixas: cats.filter((_, i) => fd.get("f" + i) === "on") }); if (ok) toast("Salvo"); return !!ok; } });
}
function orcModal() {
  const c = cfg(); const cats = [...new Set([...(S.config.categoriasDespesa || []), ...S.despesas.map((d) => d.categoria), ...Object.keys(c.orcamento || {})].filter(Boolean))].sort();
  openModal({ title: "Orçamento mensal por categoria", body: `<p style="margin:0 0 8px;color:var(--muted)">Deixe em branco o que não quer acompanhar.</p><div class="fgrid">${cats.map((k, i) => fld("oc" + i, esc(k), `<input type="number" id="oc${i}" name="o${i}" min="0" step="1" value="${esc(c.orcamento?.[k] || "")}">`)).join("")}</div>`,
    onSubmit: async (fd) => { const o = {}; cats.forEach((k, i) => { const v = +fd.get("o" + i); if (v > 0) o[k] = v; }); const ok = await salvarCfg({ orcamento: o }); if (ok) toast("Orçamento salvo"); return !!ok; } });
}

/* ---------- fechamento do mês ---------- */
const mesDoc = (m) => (S.contabMeses || []).find((x) => x.id === m);
// Impostos e encargos estimados do mês (Simples + folha). A folha só aparece para quem tem o módulo de RH.
function blocoObrigacoes(m, receita, im) {
  const fo = folhaDoMes ? folhaDoMes(m) : null; const das = r2(receita * im.aliquota / 100);
  const l = [[`Simples Nacional (DAS) · ${String(im.aliquota).replace(".", ",")}% sobre ${BRL(receita)} recebidos`, das, `até ${fmtDate(vencDas(m))}`]];
  if (fo && fo.pessoas) l.push([`Salários líquidos (${fo.pessoas} pessoa(s))`, fo.liquido, "até o 5º dia útil"], ["INSS e IRRF descontados da equipe", r2(fo.inss + fo.irrf), `até ${fmtDate(vencDas(m))} (DCTFWeb)`], ["FGTS (8%)", fo.fgts, `até ${fmtDate(vencDas(m))} (FGTS Digital)`], ["Reserva para férias e 13º (com FGTS)", fo.prov, "guardar todo mês"]);
  const tot = l.reduce((s, x) => s + x[1], 0);
  return `<h3 style="margin:14px 0 6px">Impostos e encargos estimados</h3><div class="tbl-wrap"><table><thead><tr><th>O quê</th><th class="num">Valor</th><th>Prazo</th></tr></thead><tbody>${l.map(([a, v, p]) => `<tr><td>${esc(a)}</td><td class="num">${BRL(v)}</td><td>${esc(p)}</td></tr>`).join("")}<tr class="tot"><td>Total a separar</td><td class="num">${BRL(tot)}</td><td></td></tr></tbody></table></div>
    <p style="margin:4px 0 0;color:var(--muted);font-size:.82rem">Estimativa para planejar o caixa; as guias oficiais vêm do contador.${fo && fo.parcial ? " Comissões do mês ainda abertas entram parciais." : ""}${fo && !fo.pessoas ? " Cadastre os salários nas fichas (Gestão > Equipe) para incluir a folha." : ""}</p>`;
}
function tabFechamento() {
  const m = S.ctMes || mesAnt(mesAtual()); const c = cfg(); const f = mesDoc(m); const fechado = f?.status === "fechado";
  const pags = S.pags.filter((p) => recebido(p) && (p.pagoEm || "").startsWith(m));
  const pend = pags.filter((p) => p.status === "pago");
  const desp = S.despesas.filter((d) => d.status === "pago" && (d.pagoEm || "").startsWith(m));
  const semComp = desp.filter((d) => !d.comprovante);
  const abertas = S.despesas.filter((d) => d.status !== "pago" && (d.vencimento || "").startsWith(m));
  const rec = (S.receitas || []).filter((r) => (r.data || "").startsWith(m));
  const recebido_ = sumV(pags), taxas = pags.reduce((s, p) => s + (+p.taxaGateway || 0), 0), outras = sumV(rec), gastos = sumV(desp);
  const passou = m < mesAtual(); const im = imposto(m);
  const item = (ok, txt, acao = "") => `<div class="li"><div class="who"><b>${ok ? "✓" : "•"} ${txt}</b></div>${acao}</div>`;
  return `<div class="card"><div class="card-head"><h2>Fechamento de ${esc(nomeMes(m))}</h2><div class="row"><input type="month" id="ctMes" value="${esc(m)}" style="width:auto" aria-label="Mês">${fechado ? `<span class="pill realizado">Fechado</span>` : `<span class="pill pendente">Aberto</span>`}</div></div>
    <div class="kpis"><div class="kpi"><label>Recebido de clientes</label><b>${BRL(recebido_)}</b><small>${pags.length} recebimento(s)</small></div><div class="kpi"><label>Despesas pagas</label><b>${BRL(gastos)}</b><small>${desp.length} lançamento(s)</small></div><div class="kpi"><label>Taxas descontadas</label><b>${BRL(taxas)}</b><small>Mercado Pago</small></div><div class="kpi"><label>Simples (DAS) ${esc(String(im.aliquota).replace(".", ","))}%</label><b>${BRL(recebido_ * im.aliquota / 100)}</b><small>vence ${fmtDate(vencDas(m))}</small></div><div class="kpi"><label>Resultado de caixa</label><b>${BRL(recebido_ + outras - gastos - taxas)}</b></div></div>
    ${blocoObrigacoes(m, recebido_, im)}
    <h3 style="margin:14px 0 6px">Conferências</h3><div class="list">
      ${item(!pend.length, pend.length ? `${pend.length} recebimento(s) ainda sem conferência (valide em Contas a receber)` : "Recebimentos conferidos", pend.length ? `<a class="btn sm" href="#pagamentos">Conferir</a>` : "")}
      ${item(!semComp.length, semComp.length ? `${semComp.length} despesa(s) paga(s) sem comprovante` : "Todas as despesas pagas têm comprovante")}
      ${semComp.slice(0, 8).map((d) => `<div class="li" style="padding-left:24px"><div class="who"><small>${fmtDate(d.pagoEm)} · ${esc(d.descricao)} · ${BRL(d.valor)}</small></div><label class="btn sm">Anexar<input type="file" class="ctCompArq" data-id="${esc(d.id)}" accept="application/pdf,image/jpeg,image/png,image/webp" hidden></label></div>`).join("")}
      ${item(!abertas.length, abertas.length ? `${abertas.length} conta(s) do mês ainda em aberto (${BRL(sumV(abertas))})` : "Nenhuma conta do mês em aberto")}
    </div>
    <div class="row" style="margin-top:14px;flex-wrap:wrap;gap:8px">
      ${fechado ? (papelReal() === "admin" ? `<button class="btn" data-act="ctReabrir" data-m="${esc(m)}">Reabrir o mês</button>` : "") : `<button class="btn primary" data-act="ctFechar" data-m="${esc(m)}" ${passou ? "" : "disabled title=\"O mês ainda não terminou\""}>Fechar o mês</button>`}
      <a class="btn" href="/api/contab/pacote/${esc(m)}" download>Baixar pacote do contador</a>
      <button class="btn" data-act="ctEnviar" data-m="${esc(m)}">Enviar ao contador por e-mail</button>
      <button class="btn ghost" data-act="ctContador">E-mail do contador e envio automático</button></div>
    <p style="margin:8px 0 0;color:var(--muted);font-size:.85rem">Fechar o mês trava recebimentos, despesas pagas, outras entradas e comissões com data nele: ninguém altera sem a administração reabrir. O pacote tem a planilha do mês, o XML de cada nota fiscal e os comprovantes.
      ${c.envioAutomatico && c.emailContador ? ` Envio automático ligado: todo dia ${esc(c.diaEnvio)}, o mês anterior vai para ${esc(c.emailContador)} (se estiver fechado).` : ""}</p>
    ${f?.historico?.length || f?.envios?.length ? `<h3 style="margin:14px 0 6px">Histórico</h3><ul style="margin:0;padding-left:18px">${[...(f.historico || []).map((h) => `${fmtDate(h.em.slice(0, 10))}: ${esc(h.por)} ${esc(h.acao)}${h.obs ? ` (${esc(h.obs)})` : ""}`), ...(f.envios || []).map((e) => `${fmtDate(e.em.slice(0, 10))}: pacote enviado para ${esc(e.para)} por ${esc(e.por)}${e.fechado ? "" : " (mês ainda aberto)"}`)].map((x) => `<li>${x}</li>`).join("")}</ul>` : ""}</div>`;
}
function contadorModal() {
  const c = cfg();
  openModal({ title: "Contador", body: `${fld("ct_e", "E-mail do contador", `<input type="email" id="ct_e" name="email" value="${esc(c.emailContador || "")}" maxlength="120">`)}
    <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="auto" ${c.envioAutomatico ? "checked" : ""}> Enviar o pacote automaticamente todo mês (só depois que o mês for fechado)</label>
    <div class="fgrid">${fld("ct_d", "A partir do dia", `<input type="number" id="ct_d" name="dia" min="1" max="28" value="${esc(c.diaEnvio || 5)}">`)}</div>
    <p style="margin:0;color:var(--muted);font-size:.82rem">O e-mail sai pela conta de envio configurada em Configurações > Integrações > E-mails.</p>`,
    onSubmit: async (fd) => { const email = String(fd.get("email") || "").trim(); if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { toast("E-mail inválido"); return false; } const ok = await salvarCfg({ emailContador: email, envioAutomatico: fd.get("auto") === "on", diaEnvio: Math.min(28, Math.max(1, +fd.get("dia") || 5)) }); if (ok) toast("Salvo"); return !!ok; } });
}

/* ---------- comprovante na despesa ---------- */
// Bloco mostrado dentro da janela da despesa (já salva).
function blocoComprovante(x) {
  if (!x?.id) return `<p style="margin:0;color:var(--muted);font-size:.85rem">Depois de salvar, abra a despesa de novo para anexar o comprovante.</p>`;
  const c = x.comprovante;
  return `<div class="fsec"><h3>Comprovante</h3><div class="row" style="gap:8px;align-items:center">${c ? `<a class="btn sm" href="/api/contab/comprovantes/${encodeURIComponent(x.id)}" target="_blank" rel="noopener">Ver ${esc(c.nome)}</a>` : `<span class="pill pendente">Sem comprovante</span>`}
    <label class="btn sm">${c ? "Trocar" : "Anexar foto ou PDF"}<input type="file" class="ctCompArq" data-id="${esc(x.id)}" data-reabrir="1" accept="application/pdf,image/jpeg,image/png,image/webp" hidden></label></div></div>`;
}
const lerArquivo = (f) => new Promise((ok, er) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = er; r.readAsDataURL(f); });
document.addEventListener("change", async (e) => {
  const t = e.target;
  if (t.classList?.contains("ctCompArq") && t.files[0]) {
    const f = t.files[0]; t.value = "";
    if (f.size > 5 * 1024 * 1024) { toast("Arquivo grande demais (máximo 5 MB). Tire a foto com qualidade menor."); return; }
    try { await api("POST", "/api/contab/comprovantes", { despesaId: t.dataset.id, nome: f.name, arquivo: await lerArquivo(f) }); toast("Comprovante anexado"); if (t.dataset.reabrir) closeModal(); }
    catch (er) { toast(er.userMessage || "Não foi possível anexar"); }
  }
  if (t.id === "ctMes" && t.value) { S.ctMes = t.value; render(); }
});
document.addEventListener("input", (e) => { if (e.target.id === "mgQ") { S.mgQ = e.target.value; const p = e.target.selectionStart; render(); const n = document.querySelector("#mgQ"); if (n) { n.focus(); n.setSelectionRange(p, p); } } });

Object.assign(A, {
  mgAjustes: () => ajustesMargemModal(),
  ctFixas: () => fixasModal(),
  ctOrc: () => orcModal(),
  ctContador: () => contadorModal(),
  ctFechar: (d) => openModal({ title: `Fechar ${nomeMes(d.m)}`, submit: "Fechar o mês",
    body: `<p style="margin:0 0 8px">Depois de fechado, recebimentos, despesas pagas, outras entradas e comissões com data em ${esc(nomeMes(d.m))} ficam travados. Só a administração reabre.</p>${fld("cf_o", "Observação (opcional)", `<input id="cf_o" name="obs" maxlength="300">`)}`,
    onSubmit: async (fd) => { try { await api("POST", `/api/contab/meses/${d.m}/fechar`, { obs: fd.get("obs") }); toast("Mês fechado"); return true; } catch (e) { toast(e.userMessage); return false; } } }),
  ctReabrir: (d) => openModal({ title: `Reabrir ${nomeMes(d.m)}`, submit: "Reabrir",
    body: `<p style="margin:0 0 8px">Se o contador já recebeu o pacote, avise-o da mudança e envie de novo depois de fechar.</p>${fld("cr_m", "Motivo *", `<input id="cr_m" name="motivo" required maxlength="300">`)}`,
    onSubmit: async (fd) => { try { await api("POST", `/api/contab/meses/${d.m}/reabrir`, { motivo: fd.get("motivo") }); toast("Mês reaberto"); return true; } catch (e) { toast(e.userMessage); return false; } } }),
  ctEnviar: async (d) => {
    const c = cfg(); if (!c.emailContador) { contadorModal(); toast("Informe o e-mail do contador"); return; }
    if (!window.confirm(`Enviar o pacote de ${nomeMes(d.m)} para ${c.emailContador}?${mesDoc(d.m)?.status === "fechado" ? "" : "\n\nAtenção: o mês ainda não está fechado."}`)) return;
    try { const r = await api("POST", `/api/contab/pacote/${d.m}/enviar`); toast(`Enviado para ${r.para}`); } catch (e) { toast(e.userMessage); }
  },
});

return { tabMargem, tabFluxo, tabFechamento, blocoComprovante };
};
