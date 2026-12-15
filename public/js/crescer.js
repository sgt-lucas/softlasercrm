/* Vender mais — dezembro/2026, pedido do Lucas:
   - Vale-presente: aba Vendas → Vales-presente (vender no balcão, usar o código, cancelar, configurar o site);
   - Oferta na hora do atendimento: aviso na sessão de quem está no fim do pacote, com a renovação e uma área nova
     sugerida (parcela em destaque e o total, como pede o CDC), e o registro do resultado da oferta;
   - Anúncios x vendas: aba do Comercial com o investimento por mídia e o que ele trouxe de leads, clientes novas e vendas;
   - E-mails para as clientes (régua): cartão em Configurações → Integrações. Vem DESLIGADO.
   Carregado antes de app.js; o app chama window.SLCrescer(ctx). */
"use strict";
window.SLCrescer = function (X) {
const { S, A, esc, opt, fld, toast, render, openModal, closeModal, today, addDays, fmtDate, BRL, pode, papelReal, euMembro, save, patch, del, cli, area, saldo, pacoteAtivo, grupo, areaDoGenero, waTo, origens, monthName, mesAtual, contas, FORMAS, ABERTO } = X;
const api = (m, u, b) => SL.api(m, u, b);
const agora = () => new Date().toISOString();
const quem = () => euMembro()?.nome || S.me?.nome || "";
const ger = () => papelReal() === "admin" || pode("financeiro");
const linkWa = (tel, msg) => waTo(tel, msg);
const fmtCod = (c) => (c && c.length === 8 ? `${c.slice(0, 4)}-${c.slice(4)}` : c || "");
const normCod = (v) => String(v || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
const parcelaTxt = (m) => (m.parcelas > 1 ? `${m.parcelas}x de ${BRL(m.prazo / m.parcelas)} (total ${BRL(m.prazo)} no cartão) ou ${BRL(m.vista)} à vista` : `${BRL(m.vista)} à vista`);
const clisOrd = () => [...S.clientes].filter((c) => !c.anonimizado).sort((a, b) => (a.nome || "").localeCompare(b.nome || "", "pt-BR"));
const selCli = (id, name, sel, vazio = "Selecione…") => `<select id="${id}" name="${name}"><option value="">${esc(vazio)}</option>${clisOrd().map((c) => opt(c.id, c.nome + (c.tel ? " · " + c.tel : ""), c.id === sel)).join("")}</select>`;

/* =====================================================================
   1. VALE-PRESENTE
   ===================================================================== */
const ST_VALE = { ativo: ["Disponível", "realizado"], resgatado: ["Usado", "confirmado"], cancelado: ["Cancelado", "cancelado"], vencido: ["Vencido", "vencido"] };
const sitVale = (v) => (v.status === "ativo" && v.validade && v.validade < today() ? "vencido" : v.status);
const linkVale = (v) => `${location.origin}/vale/${v.token}`;
const msgVale = (v) => `Olá, ${(v.comprador?.nome || "").split(" ")[0]}! Aqui está o vale-presente de ${BRL(v.valor)}${v.para?.nome ? ` para ${v.para.nome}` : ""}. Código: ${fmtCod(v.codigo)}${v.validade ? ` (válido até ${fmtDate(v.validade)})` : ""}. Para ver e imprimir: ${linkVale(v)}`;
function tabVales() {
  const t = today(); const mes = t.slice(0, 7);
  const vs = [...(S.vales || [])].sort((a, b) => String(b.criadoEm || "").localeCompare(String(a.criadoEm || "")));
  const ativos = vs.filter((v) => sitVale(v) === "ativo");
  const vencendo = ativos.filter((v) => v.validade && v.validade <= addDays(t, 30));
  const doMes = vs.filter((v) => (v.data || "").startsWith(mes) && v.status !== "cancelado");
  const usadosMes = vs.filter((v) => v.status === "resgatado" && String(v.resgate?.em || "").startsWith(mes));
  const q = String(S.valeQ || "").trim().toLowerCase(); const qc = normCod(q);
  const st = S.valeSt || "";
  const l = vs.filter((v) => (!st || sitVale(v) === st) && (!q || (qc.length >= 3 && v.codigo.includes(qc)) || (v.para?.nome || "").toLowerCase().includes(q) || (v.comprador?.nome || "").toLowerCase().includes(q)));
  return `<div class="row" style="margin-bottom:12px;flex-wrap:wrap;gap:8px"><span class="grow" style="color:var(--muted);max-width:70ch">Vale-presente: a cliente compra um valor para dar de presente (no site ou aqui). Quem ganha informa o código na clínica e o valor vira crédito dela, usado como desconto na venda.</span>
      <button class="btn" data-act="valeUsar">Usar um vale</button><button class="btn primary" data-act="valeNovo">Vender vale</button>${ger() ? `<button class="btn ghost" data-act="valeConfig">Configurar</button>` : ""}</div>
    <div class="kpis"><div class="kpi"><label>Disponíveis</label><b>${ativos.length}</b><small>${BRL(ativos.reduce((s, v) => s + (+v.valor || 0), 0))} a usar</small></div>
      <div class="kpi"><label>Vendidos em ${esc(monthName(mes))}</label><b>${BRL(doMes.reduce((s, v) => s + (+v.valor || 0), 0))}</b><small>${doMes.length} vale${doMes.length === 1 ? "" : "s"} · ${doMes.filter((v) => v.origem === "site").length} pelo site</small></div>
      <div class="kpi"><label>Usados em ${esc(monthName(mes))}</label><b>${usadosMes.length}</b><small>${BRL(usadosMes.reduce((s, v) => s + (+v.valor || 0), 0))}</small></div>
      <div class="kpi ${vencendo.length ? "alert" : ""}"><label>Vencem em 30 dias</label><b>${vencendo.length}</b><small>avise quem ganhou</small></div></div>
    <div class="row" style="margin:12px 0;gap:8px;flex-wrap:wrap"><input type="search" id="valeQ" placeholder="Buscar por código, quem ganhou ou quem comprou" value="${esc(S.valeQ || "")}" style="max-width:360px" aria-label="Buscar vale">
      <select id="valeSt" aria-label="Situação" style="max-width:180px"><option value="">Todas as situações</option>${Object.entries(ST_VALE).map(([k, [lb]]) => opt(k, lb, st === k)).join("")}</select></div>
    ${l.length ? `<div class="tbl-wrap"><table><thead><tr><th>Código</th><th class="num">Valor</th><th>Para</th><th>Comprado por</th><th>Onde</th><th>Data</th><th>Validade</th><th>Situação</th></tr></thead><tbody>
      ${l.slice(0, 200).map((v) => { const s = sitVale(v); return `<tr class="click" data-act="valeAbrir" data-id="${esc(v.id)}" tabindex="0"><td><b style="font-family:ui-monospace,Consolas,monospace">${esc(fmtCod(v.codigo))}</b></td><td class="num">${BRL(v.valor)}</td><td>${esc(v.para?.nome || "—")}</td><td>${esc(v.comprador?.nome || "—")}</td><td>${v.origem === "site" ? "Site" : "Balcão"}</td><td>${fmtDate(v.data)}</td><td>${v.validade ? fmtDate(v.validade) : "sem prazo"}</td><td><span class="pill ${ST_VALE[s][1]}">${ST_VALE[s][0]}</span>${s === "resgatado" ? ` <small>${esc(v.resgate?.nome || "")}</small>` : ""}</td></tr>`; }).join("")}
    </tbody></table></div>` : `<div class="empty"><b>${vs.length ? "Nenhum vale encontrado" : "Nenhum vale vendido ainda"}</b>${vs.length ? "Mude a busca ou a situação." : "Use “Vender vale” para vender no balcão. Pelo site, a venda aparece aqui sozinha quando o pagamento é aprovado."}</div>`}`;
}
document.addEventListener("input", (e) => { if (e.target.id === "valeQ") { S.valeQ = e.target.value; render(); } });
document.addEventListener("change", (e) => { if (e.target.id === "valeSt") { S.valeSt = e.target.value; render(); } });
function valeResultado(r, v) {
  const vale = { ...v, codigo: r.codigo, token: r.token };
  const wa = linkWa(v.comprador?.tel, msgVale(vale));
  openModal({ title: "Vale-presente criado", submit: "", body: `<div class="note ok" style="font-size:1.05rem">Código: <b style="font-family:ui-monospace,Consolas,monospace;font-size:1.3rem;letter-spacing:.08em">${esc(fmtCod(r.codigo))}</b> · ${BRL(v.valor)}${v.para?.nome ? ` · para ${esc(v.para.nome)}` : ""}</div>
    <p>Entregue o código para quem comprou. O link abre o vale pronto para imprimir ou mandar no WhatsApp. A entrada já foi lançada no caixa (Financeiro → Caixa do dia).</p>
    <div class="row" style="gap:8px;flex-wrap:wrap"><a class="btn primary" href="${esc(linkVale(vale))}" target="_blank" rel="noopener">Abrir o vale</a>${wa ? `<a class="btn" href="${esc(wa)}" target="_blank" rel="noopener">Enviar no WhatsApp</a>` : ""}<button type="button" class="btn ghost" id="vlCopiar">Copiar link</button></div>`,
    onOpen: () => { $("#vlCopiar").onclick = async () => { try { await navigator.clipboard.writeText(linkVale(vale)); toast("Link copiado"); } catch { toast("Não foi possível copiar"); } }; } });
}
const $ = (s) => document.querySelector(s);
function valeNovoModal() {
  openModal({ title: "Vender vale-presente no balcão", submit: "Registrar venda do vale",
    body: `<div class="fgrid">${fld("vn_v", "Valor do vale (R$) *", `<input type="number" id="vn_v" name="valor" required min="10" max="20000" step="0.01">`)}${fld("vn_f", "Forma de pagamento *", `<select id="vn_f" name="forma">${Object.entries(FORMAS).filter(([k]) => k !== "recorrente").map(([k, l]) => opt(k, l, k === "pix")).join("")}</select>`)}${contas().length ? fld("vn_ct", "Entrou em", `<select id="vn_ct" name="contaId"><option value="">—</option>${contas().map((c) => opt(c.id, c.nome)).join("")}</select>`) : ""}</div>
      <h3 style="margin:10px 0 6px;font-size:1rem">Quem comprou</h3>
      ${fld("vn_c", "Cliente já cadastrada (opcional)", selCli("vn_c", "compradorClienteId", "", "Não é cliente / digitar os dados"))}
      <div class="fgrid">${fld("vn_n", "Nome completo *", `<input type="text" id="vn_n" name="compradorNome" required maxlength="100">`)}${fld("vn_t", "WhatsApp", `<input type="tel" id="vn_t" name="compradorTel" maxlength="20">`)}${fld("vn_e", "E-mail", `<input type="email" id="vn_e" name="compradorEmail" maxlength="120">`)}</div>
      <h3 style="margin:10px 0 6px;font-size:1rem">Para quem é o presente</h3>
      <div class="fgrid">${fld("vn_p", "Nome de quem vai ganhar", `<input type="text" id="vn_p" name="paraNome" maxlength="100">`)}${fld("vn_m", "Mensagem (aparece no vale)", `<input type="text" id="vn_m" name="mensagem" maxlength="300" placeholder="Ex.: Feliz Natal!">`)}</div>
      <p style="color:var(--muted);margin:6px 0 0">Registre só depois de receber o pagamento. O código é criado pelo sistema e a entrada vai para o caixa como “Vale-presente”.</p>`,
    onOpen: (form) => { form.compradorClienteId.addEventListener("change", () => { const c = cli(form.compradorClienteId.value); if (c) { form.compradorNome.value = c.nome || ""; form.compradorTel.value = c.tel || ""; form.compradorEmail.value = c.email || ""; } }); },
    onSubmit: async (fd) => {
      const b = Object.fromEntries(fd); b.valor = +b.valor;
      try { const r = await api("POST", "/api/vales", b); setTimeout(() => valeResultado(r, { valor: b.valor, comprador: { nome: b.compradorNome, tel: b.compradorTel }, para: { nome: b.paraNome } }), 120); return true; }
      catch (e) { toast(e.userMessage || e.message || "Não foi possível registrar"); return false; }
    } });
}
function valeUsarModal(pre) {
  openModal({ title: "Usar vale-presente", submit: "Lançar crédito para a cliente",
    body: `${fld("vu_c", "Código do vale *", `<input type="text" id="vu_c" name="codigo" required maxlength="9" autocomplete="off" style="text-transform:uppercase;font-family:ui-monospace,Consolas,monospace;letter-spacing:.08em" value="${esc(pre ? fmtCod(pre.codigo) : "")}" placeholder="XXXX-XXXX">`)}
      <div id="vu_info"></div>
      ${fld("vu_cli", "Cliente que vai usar o vale *", selCli("vu_cli", "clienteId", ""))}
      <p style="color:var(--muted);margin:6px 0 0">O valor vira crédito no cadastro da cliente (ficha → Indicações e créditos) e é usado no campo “Crédito” da venda. Cada vale pode ser usado uma vez.</p>`,
    onOpen: (form) => { const go = () => { const v = (S.vales || []).find((x) => x.codigo === normCod(form.codigo.value)); const s = v && sitVale(v);
        $("#vu_info").innerHTML = !normCod(form.codigo.value) ? "" : !v ? `<div class="note warn">Nenhum vale com esse código.</div>` : s === "ativo" ? `<div class="note ok">${BRL(v.valor)}${v.para?.nome ? ` · para <b>${esc(v.para.nome)}</b>` : ""} · comprado por ${esc(v.comprador?.nome || "—")} · ${v.validade ? `válido até ${fmtDate(v.validade)}` : "sem prazo"}</div>` : `<div class="note bad">${s === "resgatado" ? `Já usado por ${esc(v.resgate?.nome || "outra cliente")} em ${fmtDate(String(v.resgate?.em || "").slice(0, 10))}.` : s === "vencido" ? `Vencido em ${fmtDate(v.validade)}.${papelReal() === "admin" ? " Abra o vale para prorrogar." : " Só a administração pode prorrogar."}` : "Este vale foi cancelado."}</div>`;
        if (v && s === "ativo" && v.para?.nome && !form.clienteId.value) { const alvo = clisOrd().find((c) => (c.nome || "").toLowerCase() === v.para.nome.toLowerCase()); if (alvo) form.clienteId.value = alvo.id; } };
      form.codigo.addEventListener("input", go); go(); },
    onSubmit: async (fd) => {
      const v = (S.vales || []).find((x) => x.codigo === normCod(fd.get("codigo")));
      if (!v) { toast("Confira o código do vale"); return false; }
      if (!fd.get("clienteId")) { toast("Escolha a cliente"); return false; }
      try { const r = await api("POST", `/api/vales/${encodeURIComponent(v.id)}/resgatar`, { clienteId: fd.get("clienteId") }); toast(`Crédito de ${BRL(r.valor)} lançado para ${cli(fd.get("clienteId"))?.nome || "a cliente"}. Use no campo “Crédito” da venda.`); return true; }
      catch (e) { toast(e.userMessage || e.message || "Não foi possível usar o vale"); return false; }
    } });
}
function valeAbrirModal(id) {
  const v = (S.vales || []).find((x) => x.id === id); if (!v) return;
  const s = sitVale(v); const wa = linkWa(v.comprador?.tel, msgVale(v));
  const left = `${s === "ativo" ? `<button type="button" class="btn primary" id="vaUsar">Usar este vale</button>` : ""}${(s === "ativo" || s === "vencido") && ger() ? `<button type="button" class="btn danger" id="vaCanc">Cancelar vale</button>` : ""}`;
  openModal({ title: `Vale ${fmtCod(v.codigo)}`, submit: "", left, wide: true,
    body: `<div class="kpis"><div class="kpi"><label>Valor</label><b>${BRL(v.valor)}</b></div><div class="kpi"><label>Situação</label><b>${ST_VALE[s][0]}</b><small>${v.validade ? `válido até ${fmtDate(v.validade)}` : "sem prazo"}</small></div></div>
      <dl class="dl">
        <dt>Para</dt><dd>${esc(v.para?.nome || "—")}${v.para?.mensagem ? `<br><i>“${esc(v.para.mensagem)}”</i>` : ""}</dd>
        <dt>Comprado por</dt><dd>${esc(v.comprador?.nome || "—")}${v.comprador?.tel ? ` · ${esc(v.comprador.tel)}` : ""}${v.comprador?.email ? ` · ${esc(v.comprador.email)}` : ""}</dd>
        <dt>Venda</dt><dd>${v.origem === "site" ? "Site (Mercado Pago)" : `Balcão${v.criadoPor ? ` · ${esc(v.criadoPor)}` : ""}`} · ${fmtDate(v.data)} · ${esc(FORMAS[v.forma] || v.forma || "")}</dd>
        ${v.resgate ? `<dt>Usado</dt><dd>${esc(v.resgate.nome)} · ${fmtDate(String(v.resgate.em).slice(0, 10))}${v.resgate.por ? ` · registrado por ${esc(v.resgate.por)}` : ""}</dd>` : ""}
        ${v.cancelamento ? `<dt>Cancelado</dt><dd>${fmtDate(String(v.cancelamento.em).slice(0, 10))} · ${esc(v.cancelamento.por)} · ${esc(v.cancelamento.motivo)}</dd>` : ""}
      </dl>
      <div class="row" style="gap:8px;flex-wrap:wrap;margin-top:10px"><a class="btn" href="${esc(linkVale(v))}" target="_blank" rel="noopener">Abrir / imprimir o vale</a>${wa ? `<a class="btn" href="${esc(wa)}" target="_blank" rel="noopener">Reenviar no WhatsApp</a>` : ""}<button type="button" class="btn ghost" id="vaCopiar">Copiar link</button>
        ${papelReal() === "admin" && (s === "ativo" || s === "vencido") ? `<span class="row" style="gap:6px"><input type="date" id="vaVal" value="${esc(v.validade || "")}" aria-label="Nova validade" style="width:auto"><button type="button" class="btn ghost" id="vaProrrogar">Mudar validade</button></span>` : ""}</div>`,
    onOpen: () => {
      $("#vaCopiar").onclick = async () => { try { await navigator.clipboard.writeText(linkVale(v)); toast("Link copiado"); } catch { toast("Não foi possível copiar"); } };
      const u = $("#vaUsar"); if (u) u.onclick = () => { closeModal(); valeUsarModal(v); };
      const c = $("#vaCanc"); if (c) c.onclick = async () => { const motivo = prompt("Motivo do cancelamento (ex.: devolvido o dinheiro a quem comprou):"); if (!motivo) return;
        try { await api("POST", `/api/vales/${encodeURIComponent(v.id)}/cancelar`, { motivo }); toast("Vale cancelado. Se houve devolução do dinheiro, lance a saída no Financeiro."); closeModal(); } catch (e) { toast(e.userMessage || e.message); } };
      const p = $("#vaProrrogar"); if (p) p.onclick = async () => { try { await api("POST", `/api/vales/${encodeURIComponent(v.id)}/validade`, { validade: $("#vaVal").value }); toast("Validade alterada"); closeModal(); } catch (e) { toast(e.userMessage || e.message); } };
    } });
}
async function valeConfigModal() {
  let c; try { c = await api("GET", "/api/vales/config"); } catch (e) { toast(e.userMessage || e.message); return; }
  openModal({ title: "Configurar o vale-presente", wide: true,
    body: `<label class="chk-row"><input type="checkbox" name="site" ${c.site ? "checked" : ""}><span><b>Vender pelo site</b> (aparece a seção “Vale-presente” e o item no menu; pagamento pelo Mercado Pago)</span></label>
      <div class="fgrid">${fld("vc_vs", "Valores prontos (R$, separados por vírgula)", `<input type="text" id="vc_vs" name="valores" value="${esc(c.valores.join(", "))}" placeholder="100, 150, 200, 300">`)}${fld("vc_val", "Validade (meses; 0 = sem prazo)", `<input type="number" id="vc_val" name="validadeMeses" min="0" max="60" value="${esc(c.validadeMeses)}">`)}</div>
      <label class="chk-row"><input type="checkbox" name="livre" ${c.livre ? "checked" : ""}><span>Deixar a cliente digitar outro valor</span></label>
      <div class="fgrid">${fld("vc_min", "Valor mínimo (R$)", `<input type="number" id="vc_min" name="minimo" min="10" value="${esc(c.minimo)}">`)}${fld("vc_max", "Valor máximo (R$)", `<input type="number" id="vc_max" name="maximo" min="10" value="${esc(c.maximo)}">`)}</div>
      ${fld("vc_t", "Título no site", `<input type="text" id="vc_t" name="titulo" maxlength="80" value="${esc(c.titulo)}">`)}
      ${fld("vc_x", "Texto no site", `<textarea id="vc_x" name="texto" maxlength="300">${esc(c.texto)}</textarea>`)}
      <p style="color:var(--muted);margin:6px 0 0">A validade aparece no vale, no site e nos termos. Antes de reduzir o prazo, confirme com o advogado: vales já vendidos mantêm a validade que tinham.</p>`,
    onSubmit: async (fd) => { const b = Object.fromEntries(fd); b.site = fd.get("site") === "on"; b.livre = fd.get("livre") === "on";
      try { await api("PUT", "/api/vales/config", b); toast("Vale-presente salvo"); return true; } catch (e) { toast(e.userMessage || e.message); return false; } } });
}
Object.assign(A, { valeNovo: () => valeNovoModal(), valeUsar: () => valeUsarModal(), valeAbrir: (d) => valeAbrirModal(d.id), valeConfig: () => valeConfigModal() });

/* =====================================================================
   2. OFERTA NA HORA DO ATENDIMENTO
   ===================================================================== */
const RES_OFERTA = { comprou: ["Comprou", "realizado"], pensar: ["Vai pensar", "atencao"], nao: ["Não quis", "cancelado"] };
const modeloDe = (p) => (S.config.pacotesModelo || []).find((m) => m.id === p.modeloId && !m.vitalicio)
  || (S.config.pacotesModelo || []).find((m) => !m.vitalicio && (m.areas || []).length && [...m.areas].sort().join() === [...(p.areas || [])].sort().join());
const resumoModelo = (m) => ({ nome: m.nome, vista: +m.precoVista || 0, prazo: +m.precoPrazo || +m.precoVista || 0, parcelas: +m.maxParcelas || 1 });
// Pacotes mais vendidos nos últimos 180 dias (para sugerir uma área nova).
function populares() {
  const lim = addDays(today(), -180); const n = {};
  for (const p of S.pacotes) if (p.modeloId && p.status !== "cancelado" && (p.criadoEm || "") >= lim) n[p.modeloId] = (n[p.modeloId] || 0) + 1;
  return n;
}
// Cliente no fim do pacote nesta sessão: depois dela sobra no máximo 1 sessão e não há outro pacote com folga.
function ofertaInfo(ag) {
  if (!ag || ag.tipo === "avaliacao") return null;
  const c = cli(ag.clienteId); if (!c) return null;
  const ps = (grupo(S.pacotes, "clienteId").get(c.id) || []).filter((p) => p.status !== "cancelado");
  if (ps.some((p) => p.vitalicio)) return null;
  const ativos = ps.filter(pacoteAtivo);
  if (!ativos.length) return null;
  const depois = (p) => saldo(p) - (ag.pacoteId === p.id && ABERTO(ag.status) ? 1 : 0);
  if (ativos.some((p) => depois(p) > 1)) return null;
  const p = ativos.find((x) => x.id === ag.pacoteId) || ativos[0];
  const m = modeloDe(p);
  const tem = new Set(ps.flatMap((x) => x.areas || []));
  const pop = populares();
  const novas = (S.config.pacotesModelo || []).filter((x) => !x.vitalicio && +x.precoVista > 0 && (x.areas || []).length && !x.areas.some((id) => tem.has(id)) && x.areas.every((id) => areaDoGenero(area(id), c)))
    .sort((a, b) => (pop[b.id] || 0) - (pop[a.id] || 0) || (+a.precoVista || 0) - (+b.precoVista || 0)).slice(0, 2);
  return { p, restam: Math.max(0, depois(p)), renov: m ? resumoModelo(m) : null, novas: novas.map(resumoModelo) };
}
function pillOferta(ag) {
  if (!ABERTO(ag.status) || ag.oferta) return "";
  const o = ofertaInfo(ag); if (!o) return "";
  return ` <span class="pill atencao" title="${esc(o.restam ? `Depois desta sessão resta ${o.restam} do pacote. Ofereça a renovação.` : "É a última sessão do pacote. Ofereça a renovação.")}">Oferecer renovação</span>`;
}
function ofertaAg(ag) {
  if (!ag?.id) return "";
  if (ag.oferta) { const r = RES_OFERTA[ag.oferta.resultado] || ["Registrada", ""]; return `<div class="note info" style="margin:8px 0">Oferta feita${ag.oferta.por ? ` por ${esc(ag.oferta.por)}` : ""} em ${fmtDate(String(ag.oferta.em).slice(0, 10))}: <span class="pill ${r[1]}">${r[0]}</span></div>`; }
  const o = ofertaInfo(ag); if (!o || !(ABERTO(ag.status) || ag.status === "realizado")) return "";
  const c = cli(ag.clienteId);
  const msg = [`Olá, ${(c?.nome || "").split(" ")[0]}!`, o.renov ? `Para continuar o seu tratamento: ${o.renov.nome} por ${parcelaTxt(o.renov)}.` : "", o.novas[0] ? `E que tal incluir ${o.novas[0].nome}? ${parcelaTxt(o.novas[0])}.` : ""].filter(Boolean).join(" ");
  const wa = linkWa(c?.tel, msg);
  return `<div class="oferta-box" id="ofertaBox"><div class="oferta-tit"><b>Momento de oferecer</b><span>${o.restam ? `Depois desta sessão resta <b>${o.restam}</b> sessão do pacote ${esc(o.p.nome || "")}.` : `Esta é a <b>última sessão</b> do pacote ${esc(o.p.nome || "")}.`}</span></div>
    <ul>${o.renov ? `<li><b>Renovar:</b> ${esc(o.renov.nome)} · <b>${esc(parcelaTxt(o.renov))}</b></li>` : `<li>Renovar o mesmo pacote (sem modelo igual no catálogo: confira o preço).</li>`}
      ${o.novas.map((m) => `<li><b>Área nova:</b> ${esc(m.nome)} · ${esc(parcelaTxt(m))}</li>`).join("")}</ul>
    <p class="oferta-dica">Diga primeiro a parcela e depois o total. Lembre que parar no meio faz perder o resultado das sessões anteriores.</p>
    <div class="row" style="gap:6px;flex-wrap:wrap"><span style="color:var(--muted)">Ofereceu? Como foi:</span>${Object.entries(RES_OFERTA).map(([k, [l]]) => `<button type="button" class="btn sm" data-act="ofertaReg" data-id="${esc(ag.id)}" data-r="${k}">${l}</button>`).join("")}${wa ? `<a class="btn sm ghost" href="${esc(wa)}" target="_blank" rel="noopener">Mandar a oferta no WhatsApp</a>` : ""}</div></div>`;
}
A.ofertaReg = async (d) => {
  const ok = await patch("agendamentos", d.id, { oferta: { em: agora(), por: quem(), resultado: d.r } });
  if (!ok) return;
  toast(d.r === "comprou" ? "Oferta registrada. Agora registre a venda em Vendas." : "Oferta registrada");
  const box = document.getElementById("ofertaBox"); if (box) { const r = RES_OFERTA[d.r]; box.outerHTML = `<div class="note info" style="margin:8px 0">Oferta registrada: <span class="pill ${r[1]}">${r[0]}</span></div>`; }
};
function cardOfertas() {
  if (!pode("agenda") && !pode("pacotes")) return "";
  const t = today(); const mes = t.slice(0, 7);
  const hoje = (grupo(S.ags, "data").get(t) || []).filter((a) => ABERTO(a.status) || a.status === "realizado");
  const lista = hoje.map((a) => ({ a, o: !a.oferta && ofertaInfo(a) })).filter((x) => x.o).sort((x, y) => String(x.a.hora).localeCompare(String(y.a.hora)));
  const feitas = S.ags.filter((a) => a.oferta && String(a.oferta.em).startsWith(mes));
  const comprou = feitas.filter((a) => a.oferta.resultado === "comprou").length;
  if (!lista.length && !feitas.length) return "";
  return `<div class="card"><div class="card-head"><h2>Ofertas de hoje</h2><span>clientes no fim do pacote</span></div>
    ${lista.length ? `<div class="list">${lista.slice(0, 6).map(({ a, o }) => `<div class="li"><span class="t">${esc(a.hora)}</span><div class="who"><b>${esc(cli(a.clienteId)?.nome || "Cliente")}</b><small>${o.restam ? `resta ${o.restam} sessão depois de hoje` : "última sessão hoje"}${o.renov ? ` · renovar por ${esc(o.renov.parcelas > 1 ? `${o.renov.parcelas}x ${BRL(o.renov.prazo / o.renov.parcelas)}` : BRL(o.renov.vista))}` : ""}</small></div><button class="btn sm" data-act="openAg" data-id="${esc(a.id)}">Abrir</button></div>`).join("")}</div>` : `<div class="empty">Nenhuma cliente no fim do pacote hoje.</div>`}
    ${feitas.length ? `<p style="margin:10px 0 0;color:var(--muted)">Em ${esc(monthName(mes))}: ${feitas.length} oferta${feitas.length === 1 ? "" : "s"} registrada${feitas.length === 1 ? "" : "s"}, ${comprou} compr${comprou === 1 ? "ou" : "aram"} (${Math.round(comprou / feitas.length * 100)}%).</p>` : ""}</div>`;
}

/* =====================================================================
   3. ANÚNCIOS x VENDAS
   ===================================================================== */
const idInvest = (mes, midia) => `${mes}_${String(midia).normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase()}`.slice(0, 80);
const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();
function mesesOpc() { const out = []; let [a, m] = mesAtual().split("-").map(Number); for (let i = 0; i < 13; i++) { out.push(`${a}-${String(m).padStart(2, "0")}`); m--; if (!m) { m = 12; a--; } } return out; }
function dadosAnuncios(mes) {
  const inv = (S.investMidia || []).filter((x) => x.mes === mes);
  const linhas = {};
  const L = (midia) => { const k = norm(midia) || "sem mídia"; return (linhas[k] ||= { midia: midia || "Sem mídia", invest: 0, fontes: [], leads: 0, novas: 0, vendasNovas: 0, fat: 0, inv: [] }); };
  inv.forEach((x) => { const l = L(x.midia); l.invest += +x.valor || 0; l.inv.push(x); });
  S.leads.filter((l) => String(l.criadoEm || "").startsWith(mes)).forEach((l) => { L(l.origem).leads++; });
  // Primeira compra da cliente (clientes novas) e faturamento total do mês por mídia de origem da cliente.
  const primeira = {};
  for (const p of S.pacotes) { if (p.status === "cancelado") continue; const d = p.criadoEm || ""; if (!primeira[p.clienteId] || d < primeira[p.clienteId]) primeira[p.clienteId] = d; }
  const novasVistas = new Set();
  for (const p of S.pacotes) {
    if (p.status === "cancelado" || !String(p.criadoEm || "").startsWith(mes)) continue;
    const c = cli(p.clienteId); const l = L(c?.origem); l.fat += +p.valor || 0;
    if (String(primeira[p.clienteId] || "").startsWith(mes)) { l.vendasNovas += +p.valor || 0; if (!novasVistas.has(p.clienteId)) { novasVistas.add(p.clienteId); l.novas++; } }
  }
  const lista = Object.values(linhas).filter((l) => l.invest || l.leads || l.fat).sort((a, b) => b.invest - a.invest || b.fat - a.fat);
  // Campanhas: vendas do site com a campanha do link (utm) e o gasto importado da Meta por campanha.
  const camp = {};
  S.vendas.filter((v) => v.status !== "cancelada" && v.campanha && String(v.data || "").startsWith(mes)).forEach((v) => { const k = norm(v.campanha); (camp[k] ||= { nome: v.campanha, vendas: 0, valor: 0, gasto: 0 }); camp[k].vendas++; camp[k].valor += +v.total || 0; });
  inv.forEach((x) => (x.campanhas || []).forEach((c) => { const k = norm(c.nome); (camp[k] ||= { nome: c.nome, vendas: 0, valor: 0, gasto: 0 }); camp[k].gasto += +c.valor || 0; }));
  return { lista, inv, camp: Object.values(camp).sort((a, b) => b.gasto - a.gasto || b.valor - a.valor) };
}
const div0 = (a, b) => (b ? a / b : null);
function tabAnuncios() {
  if (!ger()) return `<div class="empty">Só a administração e o financeiro veem os investimentos em anúncios.</div>`;
  const mes = S.anMes || mesAtual();
  const { lista, camp } = dadosAnuncios(mes);
  const tot = lista.reduce((t, l) => ({ invest: t.invest + l.invest, leads: t.leads + l.leads, novas: t.novas + l.novas, vendasNovas: t.vendasNovas + l.vendasNovas, fat: t.fat + l.fat }), { invest: 0, leads: 0, novas: 0, vendasNovas: 0, fat: 0 });
  const comInv = lista.filter((l) => l.invest > 0);
  const totPago = comInv.reduce((t, l) => ({ invest: t.invest + l.invest, vendasNovas: t.vendasNovas + l.vendasNovas, novas: t.novas + l.novas }), { invest: 0, vendasNovas: 0, novas: 0 });
  const ret = div0(totPago.vendasNovas, totPago.invest);
  const cel = (v, f) => (v == null ? `<span style="color:var(--muted)">—</span>` : f(v));
  return `<div class="row" style="margin-bottom:12px;gap:8px;flex-wrap:wrap"><span class="grow" style="color:var(--muted);max-width:75ch">Quanto foi investido em cada mídia e quanto ela trouxe. A mídia vem do “como conheceu” da cliente e do lead; mantenha esse campo sempre preenchido.</span>
      <select id="anMes" aria-label="Mês" style="width:auto">${mesesOpc().map((m) => opt(m, `${monthName(m)} de ${m.slice(0, 4)}`, m === mes)).join("")}</select>
      <button class="btn primary" data-act="anLancar">Lançar investimento</button><button class="btn" data-act="anMeta">Importar da Meta</button>${papelReal() === "admin" ? `<button class="btn ghost" data-act="anConta">Conta de anúncios</button>` : ""}</div>
    <div class="kpis"><div class="kpi"><label>Investido no mês</label><b>${BRL(tot.invest)}</b><small>${comInv.length} mídia${comInv.length === 1 ? "" : "s"} paga${comInv.length === 1 ? "" : "s"}</small></div>
      <div class="kpi"><label>Clientes novas das mídias pagas</label><b>${totPago.novas}</b><small>${cel(div0(totPago.invest, totPago.novas), (v) => `${BRL(v)} por cliente nova`)}</small></div>
      <div class="kpi"><label>Vendido a clientes novas (mídias pagas)</label><b>${BRL(totPago.vendasNovas)}</b><small>primeira compra</small></div>
      <div class="kpi ${ret != null && ret < 1 ? "alert" : ""}"><label>Retorno</label><b>${ret == null ? "—" : `${ret.toFixed(1).replace(".", ",")}x`}</b><small>${ret == null ? "lance o investimento" : `cada R$ 1 investido virou ${BRL(ret)} em primeira compra`}</small></div></div>
    <div class="card" style="margin-top:12px"><div class="card-head"><h2>Por mídia</h2><span>${esc(monthName(mes))} de ${mes.slice(0, 4)}</span></div>
    ${lista.length ? `<div class="tbl-wrap"><table><thead><tr><th>Mídia</th><th class="num">Investido</th><th class="num">Leads</th><th class="num">Custo por lead</th><th class="num">Clientes novas</th><th class="num">Custo por cliente nova</th><th class="num">Vendido a novas</th><th class="num">Retorno</th><th class="num">Faturamento total da mídia</th></tr></thead><tbody>
      ${lista.map((l) => { const r = div0(l.vendasNovas, l.invest); return `<tr ${l.invest ? `class="click" data-act="anEditar" data-m="${esc(l.midia)}" tabindex="0"` : ""}><td><b>${esc(l.midia)}</b>${l.inv.some((x) => x.fonte === "meta") ? ` <span class="pill">Meta</span>` : ""}</td><td class="num">${l.invest ? BRL(l.invest) : "—"}</td><td class="num">${l.leads}</td><td class="num">${cel(l.invest ? div0(l.invest, l.leads) : null, BRL)}</td><td class="num">${l.novas}</td><td class="num">${cel(l.invest ? div0(l.invest, l.novas) : null, BRL)}</td><td class="num">${BRL(l.vendasNovas)}</td><td class="num">${cel(r, (v) => `<span class="pill ${v >= 3 ? "realizado" : v >= 1 ? "atencao" : "vencido"}">${v.toFixed(1).replace(".", ",")}x</span>`)}</td><td class="num">${BRL(l.fat)}</td></tr>`; }).join("")}
      <tr><td><b>Total</b></td><td class="num"><b>${BRL(tot.invest)}</b></td><td class="num"><b>${tot.leads}</b></td><td></td><td class="num"><b>${tot.novas}</b></td><td></td><td class="num"><b>${BRL(tot.vendasNovas)}</b></td><td></td><td class="num"><b>${BRL(tot.fat)}</b></td></tr>
    </tbody></table></div>
    <p style="margin:8px 0 0;color:var(--muted);font-size:.9rem">Retorno = vendido a clientes novas ÷ investido. Acima de 3x está ótimo; abaixo de 1x a mídia deu prejuízo no mês (sem contar as renovações que essas clientes ainda vão fazer). Clique numa linha com investimento para corrigir o valor.</p>` : `<div class="empty"><b>Nada neste mês</b>Lance o investimento de cada mídia (ou importe da Meta) para ver o retorno.</div>`}</div>
    ${camp.length ? `<div class="card"><div class="card-head"><h2>Por campanha</h2><span>vendas do site com link de campanha e gasto da Meta</span></div><div class="tbl-wrap"><table><thead><tr><th>Campanha</th><th class="num">Gasto (Meta)</th><th class="num">Vendas no site</th><th class="num">Valor vendido</th></tr></thead><tbody>
      ${camp.map((c) => `<tr><td>${esc(c.nome)}</td><td class="num">${c.gasto ? BRL(c.gasto) : "—"}</td><td class="num">${c.vendas}</td><td class="num">${BRL(c.valor)}</td></tr>`).join("")}</tbody></table></div>
      <p style="margin:8px 0 0;color:var(--muted);font-size:.9rem">Para a venda do site aparecer na campanha certa, use nos anúncios o link do site com <code>?utm_campaign=</code> e o mesmo nome da campanha.</p></div>` : ""}`;
}
document.addEventListener("change", (e) => { if (e.target.id === "anMes") { S.anMes = e.target.value; render(); } });
function anLancarModal(midiaPre) {
  const mes = S.anMes || mesAtual();
  const atual = midiaPre ? (S.investMidia || []).find((x) => x.id === idInvest(mes, midiaPre)) : null;
  const ors = [...new Set([...origens(), ...(S.investMidia || []).map((x) => x.midia)])].filter(Boolean);
  openModal({ title: atual ? `Investimento: ${atual.midia}` : "Lançar investimento em mídia", left: atual ? `<button type="button" class="btn danger" id="anDel">Apagar</button>` : "",
    body: `<div class="fgrid">${fld("an_mes", "Mês", `<select id="an_mes" name="mes">${mesesOpc().map((m) => opt(m, `${monthName(m)} de ${m.slice(0, 4)}`, m === mes)).join("")}</select>`)}
      ${fld("an_m", "Mídia (igual ao “como conheceu”) *", `<input type="text" id="an_m" name="midia" list="an_ml" required maxlength="80" value="${esc(atual?.midia || midiaPre || "")}"><datalist id="an_ml">${ors.map((o) => `<option value="${esc(o)}">`).join("")}</datalist>`)}
      ${fld("an_v", "Valor investido no mês (R$) *", `<input type="number" id="an_v" name="valor" required min="0" step="0.01" value="${esc(atual?.valor ?? "")}">`)}</div>
      ${fld("an_o", "Observação", `<input type="text" id="an_o" name="obs" maxlength="200" value="${esc(atual?.obs || "")}" placeholder="Ex.: Google Ads, impulsionamento, panfletos">`)}
      ${atual?.fonte === "meta" ? `<div class="note warn">Este valor veio da Meta. Se você mudar aqui, a próxima importação substitui.</div>` : ""}`,
    onOpen: () => { const d = $("#anDel"); if (d) d.onclick = async () => { if (!d.dataset.sure) { d.dataset.sure = "1"; d.textContent = "Confirmar"; return; } if (await del("investimentosMidia", atual.id)) { toast("Apagado"); closeModal(); } }; },
    onSubmit: async (fd) => { const m = String(fd.get("midia") || "").trim(); const ms = fd.get("mes"); if (!m) { toast("Informe a mídia"); return false; }
      const id = idInvest(ms, m); const ant = (S.investMidia || []).find((x) => x.id === id);
      const ok = await save("investimentosMidia", id, { ...(ant ? (({ id: _i, ...r }) => r)(ant) : {}), mes: ms, midia: m, valor: Math.round((+fd.get("valor") || 0) * 100) / 100, obs: String(fd.get("obs") || ""), fonte: "manual", atualizadoEm: agora(), atualizadoPor: quem() });
      if (ok) toast("Investimento salvo"); return !!ok; } });
}
async function anMeta() {
  const mes = S.anMes || mesAtual();
  try { const r = await api("POST", "/api/anuncios/meta/importar", { mes }); toast(`Meta: ${BRL(r.total)} em ${r.campanhas} campanha${r.campanhas === 1 ? "" : "s"} (${r.midia})`); }
  catch (e) { toast(e.userMessage || e.message || "Não foi possível importar"); if (/Ligue antes/.test(e.userMessage || e.message || "") && papelReal() === "admin") anContaModal(); }
}
async function anContaModal() {
  let c; try { c = await api("GET", "/api/anuncios/config"); } catch (e) { toast(e.userMessage || e.message); return; }
  openModal({ title: "Conta de anúncios da Meta (só leitura)",
    body: `<p style="margin:0 0 10px;color:var(--muted)">O sistema só LÊ quanto foi gasto em cada campanha. Ele não cria, pausa nem muda anúncios. No Gerenciador de Anúncios, copie o número da conta (aparece no topo, “Conta de anúncios: 1234…”). Para o token: em business.facebook.com → Configurações do negócio → Usuários do sistema, crie um usuário do sistema, dê acesso à conta de anúncios e gere um token com a permissão <b>ads_read</b> (só leitura). O token fica guardado cifrado.</p>
      <div class="fgrid">${fld("ac_c", "Número da conta de anúncios", `<input type="text" id="ac_c" name="metaConta" inputmode="numeric" value="${esc(c.metaConta)}" placeholder="1234567890">`)}${fld("ac_t", `Token (ads_read) ${c.token?.configurado ? `<small style="color:var(--muted)">salvo (termina em ${esc(c.token.final)})</small>` : ""}`, `<input type="password" id="ac_t" name="token" autocomplete="off" placeholder="deixe vazio para manter">`)}</div>
      ${fld("ac_m", "Mídia em que o gasto entra (igual ao “como conheceu”)", `<input type="text" id="ac_m" name="metaMidia" list="ac_ml" maxlength="80" value="${esc(c.metaMidia || "")}" placeholder="Ex.: Instagram"><datalist id="ac_ml">${origens().map((o) => `<option value="${esc(o)}">`).join("")}</datalist>`)}`,
    onSubmit: async (fd) => { try { await api("POST", "/api/anuncios/config", Object.fromEntries(fd)); toast("Conta de anúncios salva"); return true; } catch (e) { toast(e.userMessage || e.message); return false; } } });
}
Object.assign(A, { anLancar: () => anLancarModal(), anEditar: (d) => anLancarModal(d.m), anMeta: () => anMeta(), anConta: () => anContaModal() });

/* =====================================================================
   4. E-MAILS PARA AS CLIENTES (régua) — Configurações → Integrações
   ===================================================================== */
const DESC_REGUA = {
  lembrete: "No dia anterior, com os botões “Confirmo” e “Preciso remarcar”. A confirmação muda o horário para Confirmado na agenda; o pedido de remarcar avisa a equipe no celular.",
  avaliacao: "No dia seguinte à sessão, com o botão para avaliar no Google (usa o link de Avaliações no Google, abaixo). No máximo 1 pedido a cada 180 dias por cliente.",
  acabando: "Quando o pacote chega nas últimas sessões, com a renovação (parcela e total) e o botão “Quero renovar” no WhatsApp.",
  aniversario: "No dia do aniversário, com o cupom escolhido (crie em Comercial → Promoções e cupons).",
  inativas: "Para quem não vem há um tempo e não tem horário marcado. Mostra as sessões que ainda restam.",
};
function cardRegua() {
  if (papelReal() !== "admin") return "";
  if (!S._regua && !S._cRegua) { S._cRegua = true; api("GET", "/api/admin/regua").then((r) => { S._regua = r; render(); }).catch(() => { S._regua = { erro: true }; render(); }); }
  const r = S._regua;
  if (!r) return `<div class="card"><div class="card-head"><h2>E-mails para as clientes</h2></div><div class="empty">Carregando…</div></div>`;
  if (r.erro) return `<div class="card"><div class="card-head"><h2>E-mails para as clientes</h2></div><div class="empty">Não foi possível carregar.</div></div>`;
  const ligado = r.ativo && r.emailLigado;
  return `<div class="card"><div class="card-head"><h2>E-mails para as clientes</h2>${ligado ? `<span class="pill realizado">Ligado</span>` : `<span class="pill pendente">Desligado</span>`}</div>
    <p style="margin:0 0 10px;color:var(--muted);max-width:85ch">E-mails automáticos de relacionamento, enviados uma vez por dia na hora escolhida, pela conta de e-mail da clínica (limite da Hostinger: 1.000 por dia). Cada e-mail sai uma vez só para cada cliente. Os de novidades respeitam quem pediu para não receber promoções e têm o link “não quero mais receber”. Antes de ligar, use “Ver exemplo” e “Enviar teste”.</p>
    ${!r.emailLigado ? `<div class="note warn" style="margin-bottom:10px">Os e-mails automáticos (cartão acima) estão desligados ou sem a conta de envio: mesmo ligando aqui, nada sai.</div>` : ""}
    <form id="reguaForm"><div class="stack" style="gap:10px">
      ${Object.entries(r.tipos).map(([k, l]) => `<div class="regua-item"><label class="chk-row"><input type="checkbox" name="${k}.ativo" ${r[k]?.ativo ? "checked" : ""}><span><b>${esc(l)}</b><br><small style="color:var(--muted)">${esc(DESC_REGUA[k])}${k === "avaliacao" && !r.temGoogle ? " Falta o link de Avaliações no Google." : ""}</small></span></label>
        <div class="row" style="gap:6px;flex-wrap:wrap;margin-left:28px">${k === "acabando" ? `<label class="mini">Quando faltar <input type="number" name="acabando.restantes" min="1" max="3" value="${esc(r.acabando.restantes)}" style="width:60px"> sessão(ões)</label><label class="mini">Cupom <input type="text" name="acabando.cupom" value="${esc(r.acabando.cupom)}" style="width:130px" placeholder="opcional"></label>` : ""}${k === "aniversario" ? `<label class="mini">Cupom <input type="text" name="aniversario.cupom" value="${esc(r.aniversario.cupom)}" style="width:130px" placeholder="opcional"></label>` : ""}${k === "inativas" ? `<label class="mini">Sem vir há <input type="number" name="inativas.dias" min="30" max="365" value="${esc(r.inativas.dias)}" style="width:70px"> dias</label><label class="mini">Repetir depois de <input type="number" name="inativas.repetirDias" min="30" max="365" value="${esc(r.inativas.repetirDias)}" style="width:70px"> dias</label>` : ""}
          <small style="color:var(--muted)">Hoje sairiam: <b>${r.previa[k].total}</b>${r.previa[k].nomes.length ? ` (${esc(r.previa[k].nomes.map((n) => String(n).split(" ")[0]).join(", "))}${r.previa[k].total > r.previa[k].nomes.length ? "…" : ""})` : ""}</small>
          <a class="btn sm ghost" href="/api/admin/regua/exemplo/${k}" target="_blank" rel="noopener">Ver exemplo</a><button type="button" class="btn sm ghost" data-act="reguaTeste" data-t="${k}">Enviar teste</button></div></div>`).join("")}
    </div>
    <div class="fgrid" style="margin-top:12px;max-width:520px">${fld("rg_h", "Horário de envio", `<input type="time" id="rg_h" name="hora" value="${esc(r.hora)}">`)}${fld("rg_l", "Máximo por dia", `<input type="number" id="rg_l" name="limiteDia" min="10" max="900" value="${esc(r.limiteDia)}">`)}</div>
    <label class="chk-row" style="margin:8px 0"><input type="checkbox" name="ativo" ${r.ativo ? "checked" : ""}><span><b>Ligar os e-mails para as clientes</b> (só os tipos marcados acima)</span></label>
    <div class="row" style="gap:8px;flex-wrap:wrap"><button type="submit" class="btn primary">Salvar</button><input type="email" id="rg_teste" placeholder="seu e-mail para os testes" style="width:auto"></div></form>
    ${(r.envios || []).length ? `<details style="margin-top:12px"><summary>Últimos envios</summary><div class="list">${r.envios.map((e) => `<div class="li"><div class="who"><b>${esc(e.nome || "")}</b><small>${esc(r.tipos[e.tipo] || e.tipo)} · ${esc(new Date(e.em).toLocaleString("pt-BR"))}</small></div></div>`).join("")}</div></details>` : ""}</div>`;
}
document.addEventListener("submit", async (e) => {
  if (e.target.id !== "reguaForm") return; e.preventDefault();
  const f = e.target; const v = (n) => f.elements[n]; const ck = (n) => !!v(n)?.checked;
  const b = { ativo: ck("ativo"), hora: v("hora").value, limiteDia: +v("limiteDia").value,
    lembrete: { ativo: ck("lembrete.ativo") }, avaliacao: { ativo: ck("avaliacao.ativo") },
    acabando: { ativo: ck("acabando.ativo"), restantes: +v("acabando.restantes").value, cupom: v("acabando.cupom").value },
    aniversario: { ativo: ck("aniversario.ativo"), cupom: v("aniversario.cupom").value },
    inativas: { ativo: ck("inativas.ativo"), dias: +v("inativas.dias").value, repetirDias: +v("inativas.repetirDias").value } };
  if (b.ativo && !confirm("Ligar os e-mails automáticos para as clientes? Eles começam a sair no próximo horário de envio.")) return;
  try { await api("POST", "/api/admin/regua", b); toast(b.ativo ? "E-mails para as clientes ligados" : "Salvo (desligado)"); S._regua = null; S._cRegua = false; render(); } catch (err) { toast(err.userMessage || err.message); }
});
A.reguaTeste = async (d) => {
  const para = (document.getElementById("rg_teste")?.value || "").trim();
  if (!para) { toast("Digite o seu e-mail no campo ao lado de Salvar"); document.getElementById("rg_teste")?.focus(); return; }
  try { await api("POST", "/api/admin/regua/teste", { tipo: d.t, para }); toast("Teste enviado. Confira a caixa de entrada (e o spam)."); } catch (e) { toast(e.userMessage || e.message); }
};

return { tabVales, pillOferta, ofertaAg, cardOfertas, tabAnuncios, cardRegua, ofertaInfo };
};
