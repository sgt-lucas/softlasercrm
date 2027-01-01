/* Recursos adicionados em dezembro/2026:
   - Missões (Dia a dia → Missões): demandas para a equipe com despacho, conferência, rotinas, missões automáticas
     e procedimentos (POPs).
   - Notificações no celular e agenda no calendário do celular (Minha conta).
   - Pedido de avaliação no Google (Painel), conciliação por extrato OFX (Financeiro), maquininha Point
     (Registrar recebimento), consulta de CNPJ (Fornecedores).
   - Cartões de configuração em Configurações → Integrações: e-mails, Meta, maquininha e Google.
   Carregado antes de app.js; o app chama window.SLExtras(ctx) com as funções de que estes recursos precisam. */
"use strict";
window.SLExtras = function (X) {
const { S, A, esc, opt, fld, toast, render, openModal, closeModal, today, addDays, fmtDate, BRL, pode, papel, papelReal, euMembro, cli, lead, patch, save, del, initials, digits, waTo } = X;

/* ---------- utilidades ---------- */
const api = (m, u, b) => SL.api(m, u, b);
const agoraISO = () => new Date().toISOString();
const quando = (iso) => { try { return new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }); } catch (e) { return ""; } };
const membros = () => (S.config.profissionais || []).filter((p) => p.ativo !== false);
const membro = (id) => (S.config.profissionais || []).find((p) => p.id === id);
const FUNC = { gerente: "Gerência", vendas: "Vendas", aplicadora: "Aplicadoras", agenda: "Agenda extra", admin: "Administração" };
const gerir = () => pode("missoes");
const meuId = () => euMembro()?.id || "";
const DESP = { resolvido: "Resolvido", parcial: "Resolvido em parte", amanha: "Fica para amanhã", ajuda: "Preciso de ajuda", naoaplica: "Não se aplica", ciente: "Li e estou ciente", conferida: "Conferida e encerrada", devolvida: "Devolvida", cancelada: "Cancelada", paga: "Fechada pelo sistema", feita: "Concluída sozinha" };
// Apagar de vez é só da administração (cancelar continua com quem criou ou gerencia, e fica no histórico).
const podeApagar = () => papelReal() === "admin" && papel() === "admin";
const btnApagar = (m) => podeApagar() ? `<button type="button" class="btn sm ghost" data-act="missApagar" data-id="${esc(m.id)}">Apagar</button>` : "";
const DESP_AJUDA = { resolvido: "Fiz o que foi pedido.", parcial: "Fiz uma parte; a missão continua aberta.", amanha: "Não deu hoje. O prazo passa para o próximo dia útil.", ajuda: "Travou em algo. Avisa na hora quem criou e a gerência.", naoaplica: "A missão não faz sentido (ex.: cliente já pagou). Quem criou decide." };
const ST_M = { aberta: ["Aberta", "agendado"], conferir: ["Para conferir", "pago"], encerrada: ["Encerrada", "realizado"], cancelada: ["Cancelada", "cancelado"] };
const vencida = (m) => m.status === "aberta" && m.prazo < today();
const ordemM = (a, b) => (vencida(b) - vencida(a)) || ((b.prioridade === "urgente") - (a.prioridade === "urgente")) || (a.prazo + (a.hora || "99")).localeCompare(b.prazo + (b.hora || "99"));
const minhas = () => (S.missoes || []).filter((m) => m.resp === meuId());
const abertasMinhas = () => minhas().filter((m) => m.status === "aberta");
const paraConferir = () => (S.missoes || []).filter((m) => m.status === "conferir" && (gerir() || m.criadoPor === S.me?.id));
const VINC_ACT = { cliente: "openCli", lead: "openLead", venda: "openVenda", agendamento: "openAg" };
const VINC_TXT = { cliente: "Cliente", lead: "Lead", venda: "Venda", agendamento: "Agendamento" };

/* ---------- avisos ao vivo ---------- */
window.addEventListener("sl-aviso", (e) => {
  const d = e.detail || {};
  let t = document.querySelector(".toast");
  if (!t) { t = document.createElement("div"); t.className = "toast"; t.setAttribute("role", "status"); document.body.appendChild(t); }
  const ir = /#(avisos\/\d+)$/.exec(d.url || "");
  t.innerHTML = `<b>${esc(d.titulo || "Aviso")}</b>${d.corpo ? `<br>${esc(d.corpo)}` : ""}${ir ? `<a href="#${ir[1]}">Abrir</a>` : ""}`;
  clearTimeout(window._slAvisoT); window._slAvisoT = setTimeout(() => t.remove(), 6000);
});

/* ---------- missões: tela onde cada uma é cumprida ---------- */
const TELAS_M = { agenda: "Agenda", clientes: "Clientes", conversas: "Conversas", comercial: "Leads e orçamentos", pacotes: "Vendas", pagamentos: "Contas a receber", financeiro: "Financeiro", relacionamento: "Relacionamento", estoque: "Estoque", equipe: "Equipe", relatorios: "Relatórios" };
const campoTela = (v) => fld("mn_tela", "Tela que a missão abre (opcional)", `<select id="mn_tela" name="tela"><option value="">A cliente ou o lead ligado; sem isso, só os detalhes</option>${Object.entries(TELAS_M).map(([k, l]) => opt(k, l, v === k)).join("")}</select>`);
// null = só os detalhes: nada ligado, item que não existe mais ou perfil que não abre a tela.
function destinoM(m) {
  const a = m.auto || {}, v = m.vinculo;
  const tem = (lista, id) => (lista || []).some((x) => x.id === id);
  const d = (ok, perm, rotulo, ir, como = "") => (ok && pode(perm) ? { rotulo, ir, como } : null);
  if (m.aprovacao) return null;
  if (a.regra === "atraso") { const c = a.cliente || v?.id; return d(!!cli(c), "pagamentos", "Ver parcelas em atraso", () => X.abrirJan("venc", c), "Conclui sozinha quando as parcelas forem pagas ou renegociadas."); }
  if (a.regra === "lead") return d(tem(S.leads, v?.id), "comercial", "Abrir o lead", () => A.openLead({ id: v.id }), "Conclui sozinha quando o contato for registrado no lead.");
  if (a.regra === "semagenda") return d(!!cli(v?.id), "agenda", "Marcar a sessão", () => A.newAg({ cli: v.id, pkg: m.id.slice("a_semagenda_".length) }), "Conclui sozinha quando a sessão for marcada.");
  if (a.regra === "estoque") return d(tem(S.produtos, a.produto), "estoque", "Registrar a entrada", () => { location.hash = "estoque"; A.movProd({ id: a.produto, t: "entrada" }); }, "Conclui sozinha quando o estoque passar do mínimo.");
  if (a.regra === "pedidoDireito") return d(true, "config", "Abrir os pedidos", () => { S.siteSub = "pedidos"; A.cfgGo({ t: "site" }); }, "Conclui sozinha quando o pedido for marcado como respondido.");
  if (m.tela && TELAS_M[m.tela]) return d(true, { conversas: "comercial", equipe: "rh" }[m.tela] || m.tela, `Ir para ${TELAS_M[m.tela]}`, () => { location.hash = m.tela; });
  if (v?.tipo === "cliente") return d(!!cli(v.id), "clientes", "Abrir a cliente", () => X.abrirJan("ficha", v.id));
  if (v?.tipo === "lead") return d(tem(S.leads, v.id), "comercial", "Abrir o lead", () => A.openLead({ id: v.id }));
  if (v?.tipo === "venda") return d(tem(S.vendas, v.id), "pacotes", "Abrir a venda", () => A.openVenda({ id: v.id }));
  if (v?.tipo === "agendamento") return d(tem(S.ags, v.id), "agenda", "Abrir o horário", () => A.openAg({ id: v.id }));
  return null;
}
// Clicar no nome leva à tela quando a missão é da própria pessoa e está aberta; senão mostra os detalhes.
const paraCumprir = (m) => (m.resp === meuId() && m.status === "aberta" ? destinoM(m) : null);
const actTitulo = (m) => (paraCumprir(m) ? "missCumprir" : "missVer");
// Lembrete no alto da tela aberta pela missão.
function faixaMissao(id, emJanela) {
  const m = missDe(id); if (!m) return "";
  if (m.status !== "aberta") return m.status === "cancelada" ? "" : `<div class="note ok av-faixa" role="status"><span><b>${m.status === "conferir" ? "Missão enviada para conferência" : "Missão concluída"}</b>${esc(m.titulo)}</span></div>`;
  const como = destinoM(m)?.como;
  return `<div class="note info av-faixa" role="status"><span><b>Missão: ${esc(m.titulo)}</b>${esc(como || "Quando terminar, registre no Despachar da missão.")}</span>${!como && !emJanela && m.tipo !== "aviso" ? `<button type="button" class="btn sm primary" data-act="missDespachar" data-id="${esc(m.id)}">Despachar</button>` : ""}</div>`;
}
function cumprir(m) {
  const d = paraCumprir(m) || destinoM(m);
  if (!d) return verModal(m);
  closeModal(); X.fecharJan();
  d.ir();
  X.lembrar((emJanela) => faixaMissao(m.id, emJanela));
  render();
}
// A missão que se concluiu sozinha avisa quem é responsável.
let minhasAbertas = new Set();
function avisarConcluidas() {
  for (const m of S.missoes || []) {
    if (!minhasAbertas.has(m.id) || m.status === "aberta" || m.despachos?.[m.despachos.length - 1]?.por !== "sistema") continue;
    toast(`${m.status === "conferir" ? "Enviada para conferência" : "Missão concluída"}: ${m.titulo}`);
  }
  minhasAbertas = new Set(abertasMinhas().map((m) => m.id));
}

/* ---------- missões: cartão ---------- */
function vincBtn(v) {
  if (!v || !VINC_ACT[v.tipo]) return "";
  return `<button type="button" class="btn sm ghost" data-act="${VINC_ACT[v.tipo]}" data-id="${esc(v.id)}">${esc(VINC_TXT[v.tipo])}: ${esc(v.nome || "abrir")}</button>`;
}
// Pedido de aprovação de um agente de IA: Aprovar e Recusar direto na missão (só administração).
function aprovBtns(m) {
  if (!m.aprovacao || m.status !== "aberta" || papelReal() !== "admin") return "";
  return `<div class="row" style="margin-top:8px"><button type="button" class="btn sm primary" data-act="iaAprovar" data-id="${esc(m.aprovacao)}">Aprovar</button><button type="button" class="btn sm" data-act="iaRecusar" data-id="${esc(m.aprovacao)}">Recusar</button><a href="#config" class="btn sm ghost" data-act="cfgGo" data-t="agentes">Ver em Robô de IA</a></div>`;
}
function pills(m) {
  const st = ST_M[m.status] || ["", ""];
  return `${vencida(m) ? `<span class="pill vencido">Vencida</span>` : m.status !== "aberta" ? `<span class="pill ${st[1]}">${st[0]}</span>` : ""}${m.prioridade === "urgente" ? `<span class="pill contra">Urgente</span>` : ""}${m.tipo === "aviso" ? `<span class="pill foto">Aviso</span>` : ""}${m.aprovacao ? `<span class="pill atencao">Aprovação</span>` : m.auto ? `<span class="pill confirmado">Automática</span>` : ""}${m.ajuda && m.status === "aberta" ? `<span class="pill atencao">Pediu ajuda</span>` : ""}${(m.adiamentos || 0) >= 2 ? `<span class="pill atencao">Adiada ${m.adiamentos}×</span>` : ""}`;
}
function cardMissao(m, modo) {
  const ult = (m.despachos || []).slice(-1)[0];
  const meu = m.resp === meuId() && m.status === "aberta";
  const confere = (gerir() || m.criadoPor === S.me?.id) && m.status !== "encerrada" && m.status !== "cancelada";
  const passos = (m.passos || []).length ? `<div style="margin:6px 0 2px;display:flex;flex-direction:column;gap:4px">${m.passos.map((p, i) => `<label class="chk-row" style="display:flex;gap:8px;align-items:center"><input type="checkbox" ${p.ok ? "checked" : ""} ${meu ? `data-act="missPasso" data-id="${esc(m.id)}" data-i="${i}"` : "disabled"}> <span${p.ok ? ' style="text-decoration:line-through;color:var(--muted)"' : ""}>${esc(p.t)}</span></label>`).join("")}</div>` : "";
  return `<div class="card miss ${vencida(m) ? "miss-venc" : ""}" style="margin-bottom:10px">
    <div class="row" style="justify-content:space-between;align-items:flex-start;gap:10px">
      <div style="min-width:0"><b class="click" data-act="${actTitulo(m)}" data-id="${esc(m.id)}" style="cursor:pointer">${esc(m.titulo)}</b>
        <div class="row" style="margin-top:4px;gap:6px">${pills(m)}<small style="color:var(--muted)">Prazo ${fmtDate(m.prazo)}${m.hora ? ` às ${esc(m.hora)}` : ""}${modo !== "minhas" ? ` · para <b>${esc(m.respNome || membro(m.resp)?.nome || "")}</b>` : ""} · de ${esc(m.criadoPorNome || "")}</small></div></div>
      <div class="row" style="flex-wrap:nowrap">${meu && !m.aprovacao ? (m.tipo === "aviso" ? `<button class="btn sm primary" data-act="missCiente" data-id="${esc(m.id)}">Li e estou ciente</button>` : `<button class="btn sm${paraCumprir(m) ? "" : " primary"}" data-act="missDespachar" data-id="${esc(m.id)}">Despachar</button>`) : ""}${confere && m.status === "conferir" ? `<button class="btn sm primary" data-act="missConferir" data-id="${esc(m.id)}">Conferir</button>` : ""}${modo === "equipe" ? btnApagar(m) : ""}</div>
    </div>
    ${m.desc ? `<p style="margin:8px 0 0;white-space:pre-wrap">${esc(m.desc.length > 280 ? m.desc.slice(0, 280) + "…" : m.desc)}</p>` : ""}${passos}
    ${paraCumprir(m) ? `<div class="row" style="margin-top:8px"><button type="button" class="btn sm primary" data-act="missCumprir" data-id="${esc(m.id)}">${esc(paraCumprir(m).rotulo)}</button><button type="button" class="btn sm ghost" data-act="missVer" data-id="${esc(m.id)}">Detalhes</button>${vincBtn(m.vinculo)}</div>` : m.vinculo ? `<div class="row" style="margin-top:6px">${vincBtn(m.vinculo)}</div>` : ""}
    ${aprovBtns(m)}
    ${ult ? `<div class="note ${ult.tipo === "ajuda" || ult.tipo === "devolvida" ? "warn" : "info"}" style="margin-top:8px"><b>${esc(DESP[ult.tipo] || ult.tipo)}</b> · ${esc(ult.porNome || "")} · ${quando(ult.em)}${ult.texto ? `<br>${esc(ult.texto)}` : ""}${ult.prazoNovo ? `<br><small>Novo prazo: ${fmtDate(ult.prazoNovo)}</small>` : ""}</div>` : ""}
  </div>`;
}

/* ---------- missões: janelas ---------- */
function missDe(id) { return (S.missoes || []).find((m) => m.id === id); }
function verModal(m) {
  const confere = (gerir() || m.criadoPor === S.me?.id) && m.status !== "encerrada" && m.status !== "cancelada";
  openModal({
    title: m.tipo === "aviso" ? "Aviso" : "Missão", submit: "", wide: true,
    left: confere ? `<button type="button" class="btn" data-act="missEditar" data-id="${esc(m.id)}">Editar</button><button type="button" class="btn danger" id="missCanc">Cancelar missão</button>${btnApagar(m)}` : btnApagar(m),
    body: `<h3 style="margin:0 0 6px">${esc(m.titulo)}</h3><div class="row" style="gap:6px">${pills(m)}<small style="color:var(--muted)">Para ${esc(m.respNome || "")} · de ${esc(m.criadoPorNome || "")} em ${quando(m.criadoEm)} · prazo ${fmtDate(m.prazo)}${m.hora ? " " + esc(m.hora) : ""}${m.conferir ? " · com conferência" : ""}</small></div>
      ${m.desc ? `<p style="white-space:pre-wrap">${esc(m.desc)}</p>` : ""}
      ${(m.passos || []).length ? `<ul>${m.passos.map((p) => `<li>${p.ok ? "✓ " : ""}${esc(p.t)}</li>`).join("")}</ul>` : ""}
      ${m.status === "aberta" && destinoM(m) ? `<div class="row" style="margin:10px 0"><button type="button" class="btn primary" data-act="missCumprir" data-id="${esc(m.id)}">${esc(destinoM(m).rotulo)}</button>${destinoM(m).como ? `<small style="color:var(--muted)">${esc(destinoM(m).como)}</small>` : ""}</div>` : ""}
      ${m.vinculo ? `<div class="row">${vincBtn(m.vinculo)}</div>` : ""}
      ${aprovBtns(m)}
      <h3 style="margin:16px 0 6px">Linha do tempo</h3>
      ${(m.despachos || []).length ? `<div class="list">${[...m.despachos].reverse().map((d) => `<div class="li"><div class="who"><b>${esc(DESP[d.tipo] || d.tipo)}</b><small>${esc(d.porNome || "")} · ${quando(d.em)}${d.prazoNovo ? ` · novo prazo ${fmtDate(d.prazoNovo)}` : ""}</small>${d.texto ? `<span style="white-space:pre-wrap">${esc(d.texto)}</span>` : ""}</div></div>`).join("")}</div>` : `<div class="empty">Ainda sem despacho.</div>`}`,
    onOpen: () => { const b = document.getElementById("missCanc"); if (b) b.onclick = async () => { if (!b.dataset.sure) { b.dataset.sure = "1"; b.textContent = "Confirmar cancelamento"; return; } try { await api("DELETE", `/api/missoes/${encodeURIComponent(m.id)}`, {}); toast("Missão cancelada"); closeModal(); } catch (e) { toast(e.userMessage); } }; },
  });
}
function despacharModal(m) {
  openModal({
    title: "Despacho da missão", submit: "Registrar despacho",
    body: `<p style="margin:0 0 10px"><b>${esc(m.titulo)}</b></p>
      <div class="stack" role="radiogroup" aria-label="Como ficou">${Object.entries(DESP_AJUDA).map(([k, l], i) => `<label class="cfg-row" style="display:flex;gap:10px;align-items:flex-start;cursor:pointer"><input type="radio" name="tipo" value="${k}" ${i === 0 ? "checked" : ""}><span><b>${esc(DESP[k])}</b><br><small style="color:var(--muted)">${esc(l)}</small></span></label>`).join("")}</div>
      ${fld("md_txt", "Despacho por escrito <small id=\"md_obr\" style=\"color:var(--muted)\">(opcional)</small>", `<textarea id="md_txt" name="texto" maxlength="2000" placeholder="O que foi feito, o combinado com a cliente, ou o motivo"></textarea>`)}`,
    onOpen: (form) => { const up = () => { const t = form.querySelector("input[name=tipo]:checked")?.value; const obr = t !== "resolvido"; document.getElementById("md_obr").textContent = obr ? "(obrigatório)" : "(opcional)"; form.texto.required = obr; }; form.addEventListener("change", up); up(); },
    onSubmit: async (fd) => {
      try { const r = await api("POST", `/api/missoes/${encodeURIComponent(m.id)}/despacho`, { tipo: fd.get("tipo"), texto: fd.get("texto") });
        toast(r.status === "encerrada" ? "Missão concluída" : r.status === "conferir" ? "Enviada para conferência" : fd.get("tipo") === "amanha" ? `Novo prazo: ${fmtDate(r.prazo)}` : "Despacho registrado"); return true;
      } catch (e) { toast(e.userMessage); return false; }
    },
  });
}
function conferirModal(m) {
  const ult = (m.despachos || []).slice(-1)[0];
  openModal({
    title: "Conferir missão", submit: "Confirmar",
    body: `<p style="margin:0"><b>${esc(m.titulo)}</b> · ${esc(m.respNome || "")}</p>
      ${ult ? `<div class="note info" style="margin:10px 0"><b>${esc(DESP[ult.tipo] || ult.tipo)}</b> · ${quando(ult.em)}${ult.texto ? `<br>${esc(ult.texto)}` : ""}</div>` : ""}
      <div class="stack"><label style="display:flex;gap:8px"><input type="radio" name="acao" value="encerrar" checked> <span><b>Está certo: encerrar</b></span></label><label style="display:flex;gap:8px"><input type="radio" name="acao" value="devolver"> <span><b>Devolver</b> (a missão volta aberta para a pessoa)</span></label></div>
      ${fld("mc_txt", "Comentário", `<textarea id="mc_txt" name="texto" maxlength="2000" placeholder="Obrigatório para devolver: diga o que falta"></textarea>`)}`,
    onSubmit: async (fd) => { try { await api("POST", `/api/missoes/${encodeURIComponent(m.id)}/conferir`, { acao: fd.get("acao"), texto: fd.get("texto") }); toast(fd.get("acao") === "encerrar" ? "Missão encerrada" : "Missão devolvida"); return true; } catch (e) { toast(e.userMessage); return false; } },
  });
}
function buscaVinculo(q) {
  const t = String(q || "").trim().toLowerCase(); if (t.length < 3) return [];
  const d = digits(t);
  const out = [];
  for (const c of S.clientes) { if (out.length >= 6) break; if ((c.nome || "").toLowerCase().includes(t) || (d.length >= 4 && digits(c.tel).includes(d))) out.push({ tipo: "cliente", id: c.id, nome: c.nome }); }
  for (const l of S.leads || []) { if (out.length >= 9) break; if (!l.clienteId && (l.nome || "").toLowerCase().includes(t)) out.push({ tipo: "lead", id: l.id, nome: l.nome }); }
  return out;
}
function novaModal(m, pre = {}) {
  const ed = !!m; m = m || { tipo: "tarefa", prazo: today(), prioridade: "normal", passos: [], conferir: false, vinculo: pre.vinculo || null };
  const souGerir = gerir();
  const pessoas = membros();
  let vinc = m.vinculo || null;
  openModal({
    title: ed ? "Editar missão" : "Nova missão", submit: ed ? "Salvar" : "Criar missão", wide: true,
    body: `${ed ? "" : `<div class="row" role="radiogroup" style="margin-bottom:10px;gap:16px"><label><input type="radio" name="tipo" value="tarefa" ${m.tipo !== "aviso" ? "checked" : ""}> Tarefa (pede despacho)</label> <label><input type="radio" name="tipo" value="aviso" ${m.tipo === "aviso" ? "checked" : ""}> Aviso (só confirmar leitura)</label></div>`}
      ${fld("mn_tit", "Título *", `<input type="text" id="mn_tit" name="titulo" required maxlength="200" value="${esc(m.titulo || "")}" placeholder="Ex.: Ligar para as clientes que faltaram ontem">`)}
      ${fld("mn_desc", "Descrição", `<textarea id="mn_desc" name="desc" maxlength="4000" placeholder="O que precisa ser feito, detalhes, como fazer">${esc(m.desc || "")}</textarea>`)}
      ${ed ? fld("mn_resp", "Responsável", `<select id="mn_resp" name="resp">${pessoas.map((p) => opt(p.id, p.nome, p.id === m.resp)).join("")}</select>`) : souGerir ? `<div class="field"><span class="flabel">Para quem *</span>
        <div class="row" style="margin-bottom:6px"><select name="funcao" aria-label="Função inteira" style="width:auto"><option value="">Pessoas escolhidas abaixo</option>${["gerente", "vendas", "aplicadora"].filter((f) => pessoas.some((p) => (p.funcao || "aplicadora") === f)).map((f) => opt(f, `Todas: ${FUNC[f]}`, false)).join("")}</select></div>
        <div class="checks" id="mn_pess" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:4px">${pessoas.map((p) => `<label style="display:flex;gap:6px;align-items:center"><input type="checkbox" name="resp" value="${esc(p.id)}" ${pre.resp === p.id ? "checked" : ""}> ${esc(p.nome)} <small style="color:var(--muted)">${esc(FUNC[p.funcao || "aplicadora"] || "")}</small></label>`).join("")}</div></div>` : `<input type="hidden" name="resp" value="${esc(meuId())}"><div class="note info">Missão para você mesma.</div>`}
      <div class="fgrid">${fld("mn_prazo", "Prazo", `<input type="date" id="mn_prazo" name="prazo" value="${esc(m.prazo || today())}">`)}${fld("mn_hora", "Hora (opcional)", `<input type="time" id="mn_hora" name="hora" value="${esc(m.hora || "")}">`)}${fld("mn_pri", "Prioridade", `<select id="mn_pri" name="prioridade">${opt("normal", "Normal", m.prioridade !== "urgente")}${opt("urgente", "Urgente", m.prioridade === "urgente")}</select>`)}</div>
      <div id="mn_tarefa">${fld("mn_passos", "Passos (um por linha, opcional)", `<textarea id="mn_passos" name="passos" placeholder="Ligar para a cliente&#10;Registrar no lead">${esc((m.passos || []).map((p) => p.t).join("\n"))}</textarea>`)}
      <label style="display:flex;gap:8px;align-items:center;margin:4px 0 10px"><input type="checkbox" name="conferir" ${m.conferir ? "checked" : ""}> Quero conferir antes de encerrar</label></div>
      <div class="field"><label for="mn_vq">Ligar a uma cliente ou lead (opcional)</label><div id="mn_vsel"></div><input type="search" id="mn_vq" placeholder="Digite 3 letras do nome ou o telefone"><div id="mn_vres" class="row" style="margin-top:6px"></div></div>
      ${campoTela(m.tela)}`,
    onOpen: (form) => {
      const drawV = () => { document.getElementById("mn_vsel").innerHTML = vinc ? `<div class="row" style="margin-bottom:6px"><span class="pill confirmado">${esc(VINC_TXT[vinc.tipo])}: ${esc(vinc.nome)}</span><button type="button" class="btn sm ghost" id="mn_vx">Tirar</button></div>` : ""; const x = document.getElementById("mn_vx"); if (x) x.onclick = () => { vinc = null; drawV(); }; };
      drawV();
      const q = document.getElementById("mn_vq");
      q.addEventListener("input", () => { const r = buscaVinculo(q.value); const box = document.getElementById("mn_vres"); box.innerHTML = r.map((v, i) => `<button type="button" class="btn sm" data-vi="${i}">${esc(VINC_TXT[v.tipo])}: ${esc(v.nome)}</button>`).join(""); box.querySelectorAll("[data-vi]").forEach((b) => b.onclick = () => { vinc = r[+b.dataset.vi]; q.value = ""; box.innerHTML = ""; drawV(); }); });
      const tipoUp = () => { const av = form.querySelector("input[name=tipo]:checked")?.value === "aviso"; document.getElementById("mn_tarefa").hidden = av; };
      form.addEventListener("change", (e) => { if (e.target.name === "tipo") tipoUp(); if (e.target.name === "funcao") document.getElementById("mn_pess").style.opacity = e.target.value ? ".4" : "1"; });
      if (!ed) tipoUp();
    },
    onSubmit: async (fd) => {
      const corpo = { titulo: fd.get("titulo"), desc: fd.get("desc"), prazo: fd.get("prazo"), hora: fd.get("hora") || "", prioridade: fd.get("prioridade"), passos: String(fd.get("passos") || "").split("\n").map((s) => s.trim()).filter(Boolean), conferir: fd.get("conferir") === "on", vinculo: vinc, tela: fd.get("tela") || "" };
      try {
        if (ed) { await api("PATCH", `/api/missoes/${encodeURIComponent(m.id)}`, { ...corpo, resp: fd.get("resp") }); toast("Missão salva"); return true; }
        const r = await api("POST", "/api/missoes", { ...corpo, tipo: fd.get("tipo") || "tarefa", funcao: fd.get("funcao") || "", resp: fd.getAll("resp") });
        toast(r.ids.length > 1 ? `${r.ids.length} missões criadas` : "Missão criada"); return true;
      } catch (e) { toast(e.userMessage); return false; }
    },
  });
}

/* ---------- missões: tela ---------- */
function fimDoExpediente() {
  const h = (S.config.horarios || {})[new Date().getDay()];
  const fim = h?.fim || ({ 6: "14:00", 0: "" }[new Date().getDay()] ?? "20:00");
  if (!fim) return false;
  const [hh, mm] = fim.split(":").map(Number); const n = new Date();
  return n.getHours() * 60 + n.getMinutes() >= hh * 60 + mm - 45;
}
function semDespachoHoje() { return abertasMinhas().filter((m) => m.prazo <= today() && !(m.despachos || []).some((d) => d.em && d.em.slice(0, 10) === today() && d.por === S.me?.id)); }

function pushBanner() {
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || typeof Notification === "undefined") return "";
  if (Notification.permission === "granted" && S._pushOk) return "";
  if (Notification.permission === "denied") return "";
  return `<div class="note info row" style="justify-content:space-between;gap:10px;margin-bottom:12px"><span>Receba as missões novas como notificação no celular ou no computador.</span><button class="btn sm primary" data-act="pushAtivar">Ativar notificações</button></div>`;
}

function tabMinhas() {
  const ab = abertasMinhas().sort(ordemM);
  const conf = minhas().filter((m) => m.status === "conferir");
  const fim = (minhas().filter((m) => m.status === "encerrada").sort((a, b) => (b.encerradaEm || "").localeCompare(a.encerradaEm || ""))).slice(0, 10);
  const sd = semDespachoHoje();
  return `${fimDoExpediente() && sd.length ? `<div class="note warn" style="margin-bottom:12px"><b>Fim do expediente:</b> você tem ${sd.length} missão${sd.length === 1 ? "" : "ões"} de hoje sem despacho. Registre como ficou antes de sair.</div>` : ""}
    ${ab.length ? ab.map((m) => cardMissao(m, "minhas")).join("") : `<div class="card empty"><b>Nenhuma missão em aberto</b>Quando a gerência mandar uma missão, ela aparece aqui.</div>`}
    ${conf.length ? `<h3 style="margin:18px 0 8px">Aguardando conferência (${conf.length})</h3>${conf.map((m) => cardMissao(m, "minhas")).join("")}` : ""}
    ${fim.length ? `<details style="margin-top:18px"><summary>Encerradas recentes</summary><div style="margin-top:8px">${fim.map((m) => cardMissao(m, "minhas")).join("")}</div></details>` : ""}`;
}
function tabEquipe() {
  const f = S.missF || (S.missF = { p: "", st: "abertas", q: "" });
  const base = (S.missoes || []).filter((m) => gerir() || m.criadoPor === S.me?.id);
  const q = f.q.trim().toLowerCase();
  const lista = base.filter((m) => (!f.p || m.resp === f.p) && (f.st === "abertas" ? m.status === "aberta" : f.st === "vencidas" ? vencida(m) : f.st === "conferir" ? m.status === "conferir" : f.st === "ajuda" ? m.ajuda && m.status === "aberta" : f.st === "encerradas" ? m.status === "encerrada" || m.status === "cancelada" : true) && (!q || (m.titulo + " " + (m.desc || "") + " " + (m.respNome || "")).toLowerCase().includes(q))).sort(f.st === "encerradas" ? (a, b) => (b.encerradaEm || b.criadoEm || "").localeCompare(a.encerradaEm || a.criadoEm || "") : ordemM);
  const n = (fn) => base.filter(fn).length;
  const chips = [["abertas", "Abertas", n((m) => m.status === "aberta")], ["vencidas", "Vencidas", n(vencida)], ["conferir", "Para conferir", n((m) => m.status === "conferir")], ["ajuda", "Pediram ajuda", n((m) => m.ajuda && m.status === "aberta")], ["encerradas", "Encerradas", null]];
  const ver = lista.slice(0, (S.missLim || 50));
  return `<div class="row" style="margin-bottom:10px;gap:8px"><div class="chips">${chips.map(([k, l, c]) => `<button class="chip ${f.st === k ? "on" : ""}" data-act="missFil" data-k="st" data-v="${k}">${l}${c ? ` <span class="chip-n">${c}</span>` : ""}</button>`).join("")}</div>
      <select id="missFp" aria-label="Pessoa" style="width:auto"><option value="">Toda a equipe</option>${membros().map((p) => opt(p.id, p.nome, f.p === p.id)).join("")}</select><input type="search" id="missFq" placeholder="Buscar missão" value="${esc(f.q)}" style="width:auto;flex:1;min-width:160px"></div>
    ${ver.length ? ver.map((m) => cardMissao(m, "equipe")).join("") : `<div class="card empty">Nenhuma missão neste filtro.</div>`}
    ${lista.length > ver.length ? `<div class="row" style="justify-content:center"><button class="btn" data-act="missMais">Mostrar mais (${lista.length - ver.length})</button></div>` : ""}`;
}
const SIT_M = [["todas", "Todas", () => true], ["abertas", "Abertas", (m) => m.status === "aberta"], ["vencidas", "Vencidas", vencida], ["conferir", "Para conferir", (m) => m.status === "conferir"], ["ajuda", "Pediram ajuda", (m) => m.ajuda && m.status === "aberta"], ["encerradas", "Encerradas", (m) => m.status === "encerrada"], ["canceladas", "Canceladas", (m) => m.status === "cancelada"]];
const selPessoa = () => `<select id="missPes" style="width:auto" aria-label="Ver uma pessoa"><option value="">Toda a equipe</option>${(S.config.profissionais || []).filter((p) => p.ativo !== false || p.id === S.missPes).map((p) => opt(p.id, p.nome, S.missPes === p.id)).join("")}</select>`;
// Todas as missões de uma pessoa, de qualquer época, com filtro por situação.
function missoesDaPessoa(id) {
  const todas = (S.missoes || []).filter((m) => m.resp === id);
  const st = SIT_M.find(([k]) => k === S.missPst) || SIT_M[0];
  const l = todas.filter(st[2]).sort((a, b) => ((b.status === "aberta") - (a.status === "aberta")) || (a.status === "aberta" ? ordemM(a, b) : (b.encerradaEm || b.criadoEm || "").localeCompare(a.encerradaEm || a.criadoEm || "")));
  const ver = l.slice(0, S.missLim || 50);
  return `<div class="row" style="margin-bottom:12px"><button type="button" class="btn sm ghost" data-act="missPessoa" data-id="">‹ Toda a equipe</button><h2 class="grow" style="margin:0">Missões de ${esc(membro(id)?.nome || todas[0]?.respNome || "")}</h2>${selPessoa()}</div>
    <div class="chips" style="margin-bottom:12px">${SIT_M.map(([k, r, f]) => { const c = todas.filter(f).length; return `<button type="button" class="chip ${st[0] === k ? "on" : ""}" data-act="missPst" data-v="${k}">${r}${c ? ` <span class="chip-n">${c}</span>` : ""}</button>`; }).join("")}</div>
    ${ver.map((m) => cardMissao(m, "equipe")).join("") || `<div class="card empty">Nenhuma missão nesta situação.</div>`}
    ${l.length > ver.length ? `<div class="row" style="justify-content:center"><button class="btn" data-act="missMais">Mostrar mais (${l.length - ver.length})</button></div>` : ""}`;
}
function tabAcomp() {
  if (S.missPes) return missoesDaPessoa(S.missPes);
  const dias = S.missPer || 30; const de = addDays(today(), -dias);
  const ms = (S.missoes || []).filter((m) => (m.criadoEm || "").slice(0, 10) >= de || m.status === "aberta");
  const linhas = membros().map((p) => {
    const l = ms.filter((m) => m.resp === p.id && m.status !== "cancelada");
    const enc = l.filter((m) => m.status === "encerrada");
    const noPrazo = enc.filter((m) => (m.encerradaEm || "").slice(0, 10) <= m.prazo && !(m.adiamentos > 0)).length;
    return { p, total: l.length, ab: l.filter((m) => m.status === "aberta").length, venc: l.filter(vencida).length, enc: enc.length, pct: enc.length ? Math.round(noPrazo / enc.length * 100) : null, adi: l.reduce((s, m) => s + (m.adiamentos || 0), 0), ajuda: l.filter((m) => (m.despachos || []).some((d) => d.tipo === "ajuda")).length };
  }).filter((x) => x.total);
  const alertas = (S.missoes || []).filter((m) => m.alerta && m.status === "aberta");
  return `<div class="row" style="margin-bottom:12px"><span class="grow" style="color:var(--muted)">Como a equipe está cuidando das missões. "No prazo" = encerradas até o prazo, sem adiamento. Clique num nome para ver as missões da pessoa.</span>${selPessoa()}<select id="missPer" style="width:auto" aria-label="Período">${[[7, "Últimos 7 dias"], [30, "Últimos 30 dias"], [90, "Últimos 90 dias"]].map(([v, l]) => opt(v, l, dias === v)).join("")}</select></div>
    ${alertas.length ? `<div class="note warn" style="margin-bottom:12px"><b>Adiadas 3 vezes ou mais:</b> ${alertas.map((m) => `<a href="#missoes" data-act="missVer" data-id="${esc(m.id)}">${esc(m.titulo)}</a> (${esc(m.respNome || "")})`).join(" · ")}</div>` : ""}
    ${linhas.length ? `<div class="tbl-wrap"><table><thead><tr><th>Pessoa</th><th class="num">Missões</th><th class="num">Abertas</th><th class="num">Vencidas</th><th class="num">Encerradas</th><th class="num">No prazo</th><th class="num">Adiamentos</th><th class="num">Pedidos de ajuda</th></tr></thead><tbody>${linhas.map((x) => `<tr><td><button type="button" class="btn-link" data-act="missPessoa" data-id="${esc(x.p.id)}">${esc(x.p.nome)}</button></td><td class="num">${x.total}</td><td class="num">${x.ab}</td><td class="num ${x.venc ? "neg" : ""}">${x.venc}</td><td class="num">${x.enc}</td><td class="num">${x.pct == null ? "—" : x.pct + "%"}</td><td class="num">${x.adi}</td><td class="num">${x.ajuda}</td></tr>`).join("")}</tbody></table></div>` : `<div class="card empty">Sem missões no período.</div>`}`;
}
const FREQ = { diaria: "Todo dia de funcionamento", semanal: "Toda semana", mensal: "Todo mês" };
const DIAS_S = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
function freqTxt(r) { return r.freq === "semanal" ? `Toda semana: ${(r.dias || []).map((d) => DIAS_S[d]).join(", ")}` : r.freq === "mensal" ? `Todo dia ${r.diaMes} do mês` : FREQ.diaria; }
const REGRAS = [
  ["atraso", "Parcela atrasada", "Uma missão por cliente, com todas as parcelas atrasadas dela. Fecha sozinha quando tudo é pago.", "vendas"],
  ["semAgenda", "Pacote sem a 1ª sessão marcada", "Dois dias depois da venda, se não houver nenhuma sessão marcada.", "vendas"],
  ["leadSemContato", "Lead sem contato", "Lead novo sem nenhum contato registrado depois do prazo. Vai para a responsável pelo lead.", "vendas"],
  ["npsBaixo", "Nota baixa no NPS", "Nota de 0 a 6: missão urgente para ligar para a cliente.", "gerente"],
  ["estoque", "Estoque abaixo do mínimo", "Uma missão de compra por insumo, até ser resolvida.", "gerente"]];
function tabRotinas() {
  const rs = [...(S.rotinas || [])].sort((a, b) => (a.titulo || "").localeCompare(b.titulo || ""));
  const a = S.config.missoes?.auto || {};
  return `<div class="card"><div class="card-head"><h2>Missões que se repetem</h2><button class="btn primary sm" data-act="rotNova">Nova rotina</button></div>
      <p style="margin:0 0 10px;color:var(--muted)">Ex.: checklist de abertura e fechamento, contagem de estoque na sexta, conferência do caixa. O sistema cria a missão no dia certo para cada pessoa.</p>
      ${rs.length ? `<div class="list">${rs.map((r) => `<div class="li"><div class="who"><b>${esc(r.titulo)}</b><small>${esc(freqTxt(r))} · ${esc(r.funcao ? "Todas: " + FUNC[r.funcao] : (r.resp || []).map((id) => membro(id)?.nome).filter(Boolean).join(", "))}${r.ativo === false ? " · pausada" : ""}</small></div><button class="btn sm" data-act="rotEditar" data-id="${esc(r.id)}">Editar</button></div>`).join("")}</div>` : `<div class="empty">Nenhuma rotina ainda.</div>`}</div>
    <div class="card"><div class="card-head"><h2>Missões automáticas</h2></div>
      <p style="margin:0 0 10px;color:var(--muted)">O sistema cria a missão sozinho quando acontece algo. Só vale para o que acontecer depois de ligar (o passado migrado não gera missões). Escolha quem recebe; sem escolha, vai para a primeira pessoa da função.</p>
      <form id="autoForm"><div class="stack">${REGRAS.map(([k, l, d, f]) => `<div class="cfg-row" style="display:grid;grid-template-columns:auto 1fr auto;gap:10px;align-items:center"><input type="checkbox" name="${k}_on" aria-label="${esc(l)}" ${a[k]?.on ? "checked" : ""}><div><b>${esc(l)}</b><br><small style="color:var(--muted)">${esc(d)}${a[k]?.on && a[k]?.desde ? ` Ligada desde ${fmtDate(a[k].desde)}.` : ""}</small>${k === "atraso" ? `<div class="row" style="margin-top:4px"><small>Depois de</small><input type="number" name="atraso_dias" min="1" max="60" value="${esc(a.atraso?.dias || 3)}" style="width:70px"><small>dias</small></div>` : ""}${k === "leadSemContato" ? `<div class="row" style="margin-top:4px"><small>Depois de</small><input type="number" name="leadSemContato_horas" min="1" max="240" value="${esc(a.leadSemContato?.horas || 24)}" style="width:70px"><small>horas</small></div>` : ""}</div>
        <select name="${k}_resp" aria-label="Quem recebe" style="width:auto"><option value="">${esc("Primeira de " + FUNC[f])}</option>${membros().map((p) => opt(p.id, p.nome, a[k]?.resp === p.id)).join("")}</select></div>`).join("")}</div>
      <label style="display:flex;gap:8px;align-items:center;margin-top:12px"><input type="checkbox" name="criarParaSi" ${S.config.missoes?.criarParaSi ? "checked" : ""}> Deixar todas da equipe criarem missões para si mesmas (lembretes pessoais)</label>
      <div class="row" style="margin-top:12px"><button type="submit" class="btn primary">Salvar missões automáticas</button></div></form></div>`;
}
function rotinaModal(r) {
  const ed = !!r; r = r || { freq: "diaria", dias: [1], diaMes: 1, resp: [], funcao: "", prioridade: "normal", passos: [], ativo: true, tipo: "tarefa" };
  openModal({
    title: ed ? "Editar rotina" : "Nova rotina", wide: true, submit: "Salvar",
    left: ed ? `<button type="button" class="btn danger" id="rotDel">Excluir</button>` : "",
    body: `${fld("ro_t", "Título *", `<input type="text" id="ro_t" name="titulo" required maxlength="200" value="${esc(r.titulo || "")}" placeholder="Ex.: Checklist de abertura da clínica">`)}
      ${fld("ro_d", "Descrição", `<textarea id="ro_d" name="desc" maxlength="4000">${esc(r.desc || "")}</textarea>`)}
      ${fld("ro_p", "Passos (um por linha)", `<textarea id="ro_p" name="passos" placeholder="Ligar o ar-condicionado&#10;Testar o aparelho de laser&#10;Conferir a agenda do dia">${esc((r.passos || []).map((p) => p.t || p).join("\n"))}</textarea>`)}
      <div class="fgrid">${fld("ro_f", "Repete", `<select id="ro_f" name="freq">${Object.entries(FREQ).map(([k, l]) => opt(k, l, r.freq === k)).join("")}</select>`)}${fld("ro_dm", "Dia do mês", `<input type="number" id="ro_dm" name="diaMes" min="1" max="31" value="${esc(r.diaMes || 1)}">`)}${fld("ro_pr", "Prioridade", `<select id="ro_pr" name="prioridade">${opt("normal", "Normal", r.prioridade !== "urgente")}${opt("urgente", "Urgente", r.prioridade === "urgente")}</select>`)}</div>
      <div class="field" id="ro_dias"><span class="flabel">Dias da semana</span><div class="row">${DIAS_S.map((d, i) => `<label style="display:flex;gap:4px"><input type="checkbox" name="dias" value="${i}" ${(r.dias || []).map(Number).includes(i) ? "checked" : ""}> ${d}</label>`).join("")}</div></div>
      <div class="field"><span class="flabel">Para quem</span><select name="funcao" style="width:auto;margin-bottom:6px"><option value="">Pessoas escolhidas abaixo</option>${["gerente", "vendas", "aplicadora"].map((f) => opt(f, `Todas: ${FUNC[f]}`, r.funcao === f)).join("")}</select>
        <div class="checks" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:4px">${membros().map((p) => `<label style="display:flex;gap:6px"><input type="checkbox" name="resp" value="${esc(p.id)}" ${(r.resp || []).includes(p.id) ? "checked" : ""}> ${esc(p.nome)}</label>`).join("")}</div></div>
      ${campoTela(r.tela)}
      <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="conferir" ${r.conferir ? "checked" : ""}> Conferir antes de encerrar</label>
      <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="ativo" ${r.ativo !== false ? "checked" : ""}> Ativa</label>`,
    onOpen: (form) => { const up = () => { form.diaMes.closest(".field").hidden = form.freq.value !== "mensal"; document.getElementById("ro_dias").hidden = form.freq.value !== "semanal"; }; form.freq.addEventListener("change", up); up();
      const d = document.getElementById("rotDel"); if (d) d.onclick = async () => { if (!d.dataset.sure) { d.dataset.sure = "1"; d.textContent = "Confirmar exclusão"; return; } if (await del("rotinas", r.id)) { toast("Rotina excluída"); closeModal(); } }; },
    onSubmit: async (fd) => {
      const d = { titulo: String(fd.get("titulo")).trim(), desc: String(fd.get("desc") || ""), passos: String(fd.get("passos") || "").split("\n").map((s) => s.trim()).filter(Boolean), freq: fd.get("freq"), diaMes: +fd.get("diaMes") || 1, dias: fd.getAll("dias").map(Number), funcao: fd.get("funcao") || "", resp: fd.getAll("resp"), prioridade: fd.get("prioridade"), conferir: fd.get("conferir") === "on", ativo: fd.get("ativo") === "on", tela: fd.get("tela") || "", tipo: "tarefa", criadoPor: r.criadoPor || S.me?.id, criadoPorNome: r.criadoPorNome || S.me?.nome };
      if (!d.funcao && !d.resp.length) { toast("Escolha para quem é a rotina"); return false; }
      if (d.freq === "semanal" && !d.dias.length) { toast("Escolha os dias da semana"); return false; }
      const id = await save("rotinas", ed ? r.id : null, d); if (id) { toast("Rotina salva"); api("POST", "/api/missoes/rodar", {}).catch(() => {}); } return !!id;
    },
  });
}
function tabProc() {
  const q = (S.procQ || "").trim().toLowerCase();
  const ps = [...(S.procedimentos || [])].filter((p) => !q || (p.titulo + " " + (p.categoria || "") + " " + (p.texto || "")).toLowerCase().includes(q)).sort((a, b) => (a.categoria || "").localeCompare(b.categoria || "") || (a.titulo || "").localeCompare(b.titulo || ""));
  const cats = [...new Set(ps.map((p) => p.categoria || "Geral"))];
  return `<div class="row" style="margin-bottom:12px"><span class="grow" style="color:var(--muted)">Protocolos, roteiros de atendimento, respostas padrão e regras da clínica. Toda a equipe consulta; a gerência mantém atualizado.</span><input type="search" id="procQ" placeholder="Buscar" value="${esc(S.procQ || "")}" style="width:auto">${gerir() ? `<button class="btn primary" data-act="procNovo">Novo procedimento</button>` : ""}</div>
    ${ps.length ? cats.map((c) => `<h3 style="margin:14px 0 6px">${esc(c)}</h3><div class="list">${ps.filter((p) => (p.categoria || "Geral") === c).map((p) => `<div class="li click" data-act="procVer" data-id="${esc(p.id)}" style="cursor:pointer"><div class="who"><b>${esc(p.titulo)}</b><small>${esc(String(p.texto || "").slice(0, 120))}${String(p.texto || "").length > 120 ? "…" : ""}</small></div><small style="color:var(--muted)">${p.atualizadoEm ? "Atualizado em " + fmtDate(p.atualizadoEm.slice(0, 10)) : ""}</small></div>`).join("")}</div>`).join("") : `<div class="card empty"><b>Nenhum procedimento cadastrado</b>${gerir() ? "Comece pelos mais usados: preparo da cliente antes da sessão, cuidados depois, roteiro de venda, como confirmar a agenda." : ""}</div>`}`;
}
function procModal(p, editar) {
  const ed = !!p;
  if (ed && !editar) {
    openModal({ title: p.titulo, submit: "", wide: true, left: gerir() ? `<button type="button" class="btn" data-act="procEditar" data-id="${esc(p.id)}">Editar</button>` : "",
      body: `<small style="color:var(--muted)">${esc(p.categoria || "Geral")}${p.atualizadoEm ? ` · atualizado em ${fmtDate(p.atualizadoEm.slice(0, 10))} por ${esc(p.atualizadoPor || "")}` : ""}</small><div style="white-space:pre-wrap;margin-top:10px;line-height:1.55">${esc(p.texto || "")}</div>` });
    return;
  }
  p = p || {};
  const cats = [...new Set((S.procedimentos || []).map((x) => x.categoria).filter(Boolean))];
  openModal({ title: ed ? "Editar procedimento" : "Novo procedimento", wide: true, left: ed ? `<button type="button" class="btn danger" id="procDel">Excluir</button>` : "",
    body: `<div class="fgrid">${fld("pr_t", "Título *", `<input type="text" id="pr_t" name="titulo" required maxlength="200" value="${esc(p.titulo || "")}">`)}${fld("pr_c", "Categoria", `<input type="text" id="pr_c" name="categoria" list="pr_cl" maxlength="60" value="${esc(p.categoria || "")}" placeholder="Ex.: Atendimento, Protocolos, Vendas"><datalist id="pr_cl">${cats.map((c) => `<option value="${esc(c)}">`).join("")}</datalist>`)}</div>
      ${fld("pr_x", "Texto *", `<textarea id="pr_x" name="texto" required maxlength="20000" style="min-height:280px">${esc(p.texto || "")}</textarea>`)}`,
    onOpen: () => { const d = document.getElementById("procDel"); if (d) d.onclick = async () => { if (!d.dataset.sure) { d.dataset.sure = "1"; d.textContent = "Confirmar exclusão"; return; } if (await del("procedimentos", p.id)) { toast("Excluído"); closeModal(); } }; },
    onSubmit: async (fd) => { const id = await save("procedimentos", ed ? p.id : null, { titulo: String(fd.get("titulo")).trim(), categoria: String(fd.get("categoria") || "").trim(), texto: String(fd.get("texto") || ""), atualizadoEm: agoraISO(), atualizadoPor: S.me?.nome || "" }); if (id) toast("Procedimento salvo"); return !!id; } });
}

function viewMissoes() {
  const ger = gerir();
  const criei = (S.missoes || []).some((m) => m.criadoPor === S.me?.id);
  const tabs = [["minhas", `Minhas missões${abertasMinhas().length ? ` (${abertasMinhas().length})` : ""}`], ...(ger || criei ? [["equipe", "Equipe"]] : []), ...(ger ? [["acomp", "Acompanhamento"], ["rotinas", "Rotinas e automáticas"]] : []), ["proc", "Procedimentos"]];
  if (!S.missTab && !meuId() && ger) S.missTab = "equipe"; // administração sem cadastro na equipe não recebe missões
  if (!tabs.some(([k]) => k === S.missTab)) S.missTab = "minhas";
  const t = S.missTab;
  const body = t === "equipe" ? tabEquipe() : t === "acomp" ? tabAcomp() : t === "rotinas" ? tabRotinas() : t === "proc" ? tabProc() : tabMinhas();
  const pc = paraConferir().length;
  const podeCriar = ger || S.config.missoes?.criarParaSi;
  return `<div class="page-head"><div><h1>Missões</h1><p>Demandas da equipe: as que o sistema consegue conferir se concluem sozinhas; as outras terminam com um despacho de quem fez.</p></div><div class="row">${podeCriar ? `<button class="btn primary" data-act="missNova">Nova missão</button>` : ""}</div></div>
    ${pushBanner()}
    ${pc && t !== "equipe" ? `<div class="note info row" style="justify-content:space-between;margin-bottom:12px"><span>${pc} missão${pc === 1 ? "" : "ões"} aguardando sua conferência.</span><button class="btn sm" data-act="missFil" data-k="st" data-v="conferir" data-tab="equipe">Ver</button></div>` : ""}
    <div class="tabs" role="tablist" style="margin-top:0">${tabs.map(([k, l]) => `<button role="tab" class="${t === k ? "on" : ""}" data-act="missTab" data-t="${k}">${esc(l)}</button>`).join("")}</div>${body}`;
}

/* ---------- painel ---------- */
function cardPainel() {
  const ab = abertasMinhas().filter((m) => m.prazo <= today()).sort(ordemM);
  const ger = gerir();
  const venc = ger ? (S.missoes || []).filter(vencida).length : 0;
  const pc = paraConferir().length;
  if (!ab.length && !venc && !pc && !meuId() && !ger) return "";
  return `<div class="card"><div class="card-head"><h2>Minhas missões de hoje</h2><a href="#missoes" class="btn sm ghost">Abrir</a></div>
    ${ab.length ? `<div class="list">${ab.slice(0, 5).map((m) => `<div class="li"><div class="who"><b class="click" data-act="${actTitulo(m)}" data-id="${esc(m.id)}" style="cursor:pointer">${esc(m.titulo)}</b><small>${vencida(m) ? "Vencida · " : ""}${m.prioridade === "urgente" ? "Urgente · " : ""}prazo ${fmtDate(m.prazo)}${m.hora ? " " + esc(m.hora) : ""}</small></div>${m.tipo === "aviso" ? `<button class="btn sm" data-act="missCiente" data-id="${esc(m.id)}">Ciente</button>` : `<button class="btn sm" data-act="missDespachar" data-id="${esc(m.id)}">Despachar</button>`}</div>`).join("")}</div>${ab.length > 5 ? `<small style="color:var(--muted)">+${ab.length - 5} em Missões</small>` : ""}` : `<div class="empty" style="padding:10px">Nada para hoje.</div>`}
    ${ger && (venc || pc) ? `<div class="row" style="margin-top:8px;gap:6px">${venc ? `<button class="chip" data-act="missFil" data-k="st" data-v="vencidas" data-tab="equipe">${venc} vencida${venc === 1 ? "" : "s"} na equipe</button>` : ""}${pc ? `<button class="chip" data-act="missFil" data-k="st" data-v="conferir" data-tab="equipe">${pc} para conferir</button>` : ""}</div>` : ""}</div>`;
}
/* Avaliação no Google: clientes atendidas hoje (ou ontem) que ainda não receberam o pedido. */
const msgGoogle = (c) => (S.config.google?.msg || `Olá, {nome}! Foi um prazer atender você na ${S.config.nome || "clínica"}. Se puder, deixe sua avaliação no Google, leva menos de 1 minuto e ajuda muito outras pessoas a nos conhecer: {link}`).replace(/\{nome\}/g, (c.nome || "").split(" ")[0]).replace(/\{link\}/g, S.config.google?.link || "");
function cardGoogle() {
  if (!S.config.google?.link || !(pode("relacionamento") || pode("agenda"))) return "";
  const dias = [today(), addDays(today(), -1)];
  const ids = [...new Set(S.ags.filter((a) => dias.includes(a.data) && a.status === "realizado").map((a) => a.clienteId))];
  const cs = ids.map((id) => cli(id)).filter((c) => c && c.tel && !c.avaliacaoGoogle);
  if (!cs.length) return "";
  return `<div class="card"><div class="card-head"><h2>Pedir avaliação no Google</h2><span>${cs.length}</span></div>
    <p style="margin:0 0 8px;color:var(--muted)">Clientes atendidas hoje e ontem. O botão abre o WhatsApp com a mensagem e o link.</p>
    <div class="list">${cs.slice(0, 8).map((c) => `<div class="li"><div class="who"><b>${esc(c.nome)}</b></div><button class="btn sm" data-act="googlePedir" data-id="${esc(c.id)}">WhatsApp</button><button class="btn sm ghost" data-act="googlePular" data-id="${esc(c.id)}" title="Não pedir para esta cliente">Pular</button></div>`).join("")}</div></div>`;
}
function badge() { avisarConcluidas(); const n = abertasMinhas().filter((m) => m.prazo <= today()).length + paraConferir().length; return n ? `<span class="badge" title="Missões para hoje e para conferir">${n}</span>` : ""; }

/* ---------- notificações e agenda no celular ---------- */
const b64 = (s) => { const p = "=".repeat((4 - (s.length % 4)) % 4); const r = atob((s + p).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from([...r].map((c) => c.charCodeAt(0))); };
async function registrarSW() { if (!("serviceWorker" in navigator)) return null; try { return await navigator.serviceWorker.register("/sw.js", { scope: "/sistema" }); } catch (e) { return null; } }
async function pushEstado() {
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) return "sem";
  const reg = await navigator.serviceWorker.getRegistration("/sistema");
  const sub = reg && await reg.pushManager.getSubscription();
  return sub ? "on" : (typeof Notification !== "undefined" && Notification.permission === "denied" ? "negado" : "off");
}
async function pushAtivar() {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
  const instalado = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  if (!("PushManager" in window)) { toast(ios && !instalado ? "No iPhone: toque em Compartilhar → Adicionar à Tela de Início, abra o ícone e ative por lá." : "Este navegador não recebe notificações."); return; }
  try {
    const perm = await Notification.requestPermission();
    if (perm !== "granted") { toast("Notificações bloqueadas. Libere nas configurações do navegador."); return; }
    const reg = await registrarSW(); if (!reg) { toast("Não foi possível ativar neste aparelho."); return; }
    await navigator.serviceWorker.ready;
    const { chave } = await api("GET", "/api/push/chave");
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(chave) });
    await api("POST", "/api/push/inscrever", { sub: sub.toJSON() });
    S._pushOk = true; render();
    await api("POST", "/api/push/teste", {});
    toast("Notificações ativadas neste aparelho");
  } catch (e) { toast(e.userMessage || "Não foi possível ativar as notificações."); }
}
async function pushDesativar() {
  try { const reg = await navigator.serviceWorker.getRegistration("/sistema"); const sub = reg && await reg.pushManager.getSubscription(); if (sub) { await api("POST", "/api/push/sair", { endpoint: sub.endpoint }); await sub.unsubscribe(); } S._pushOk = false; toast("Notificações desativadas neste aparelho"); render(); } catch (e) { toast("Não foi possível desativar"); }
}
// Ao abrir o sistema: registra o service worker (para o app poder ser instalado) e lembra se já está ativo.
registrarSW().then(() => pushEstado()).then((st) => { S._pushOk = st === "on"; }).catch(() => {});

function contaExtras() {
  return `<div class="card" style="margin-top:12px"><div class="card-head"><h2>Notificações neste aparelho</h2><span id="pushSt"></span></div>
      <p style="margin:0 0 8px;color:var(--muted)">Missão nova, pedido de ajuda, cliente que chegou. No iPhone, antes adicione o sistema à Tela de Início (Compartilhar → Adicionar à Tela de Início) e ative pelo ícone.</p>
      <div class="row"><button type="button" class="btn" data-act="pushAtivar">Ativar</button><button type="button" class="btn ghost" data-act="pushDesativar">Desativar</button></div></div>
    ${meuId() ? `<div class="card"><div class="card-head"><h2>Minha agenda no celular</h2></div>
      <p style="margin:0 0 8px;color:var(--muted)">Gera um link para ver seus horários no Google Agenda ou no calendário do iPhone (só leitura, com as iniciais da cliente). O Google atualiza a cada poucas horas; mudanças de última hora, confira no sistema. Gerar de novo desliga o link anterior.</p>
      <div id="icsBox"></div><div class="row"><button type="button" class="btn" data-act="icsGerar">Gerar link</button><button type="button" class="btn ghost" data-act="icsDesligar">Desligar link</button></div></div>` : ""}`;
}

/* ---------- conciliação bancária (OFX) ---------- */
function lerOFX(buf) {
  let txt = new TextDecoder("utf-8").decode(buf);
  if (/CHARSET:\s*1252|ENCODING:\s*USASCII/i.test(txt.slice(0, 600)) || txt.includes("�")) txt = new TextDecoder("windows-1252").decode(buf);
  const tag = (s, t) => { const m = s.match(new RegExp(`<${t}>([^<\\r\\n]*)`, "i")); return m ? m[1].trim() : ""; };
  const out = [];
  for (const bloco of txt.split(/<STMTTRN>/i).slice(1)) {
    const s = bloco.split(/<\/STMTTRN>/i)[0];
    const d = tag(s, "DTPOSTED").replace(/\D/g, "").slice(0, 8);
    const v = Number(tag(s, "TRNAMT").replace(",", "."));
    if (d.length !== 8 || !Number.isFinite(v)) continue;
    out.push({ fitid: tag(s, "FITID") || `${d}${v}${out.length}`, data: `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`, valor: Math.round(v * 100) / 100, memo: tag(s, "MEMO") || tag(s, "NAME") || tag(s, "TRNTYPE") });
  }
  return out;
}
const ontem = () => { const d = new Date(Date.now() - 864e5); return d.toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" }); };
const diasEntre = (a, b) => Math.abs((new Date(a + "T12:00") - new Date(b + "T12:00")) / 864e5);
const chaveOfx = (t) => "ofx_" + (t.fitid + "_" + t.data + "_" + t.valor).replace(/[^A-Za-z0-9_-]/g, "").slice(0, 70);
function candidatos(t) {
  const usados = new Set((S.conciliacao || []).map((c) => c.pagamentoId || c.despesaId).filter(Boolean));
  if (t.valor > 0) return S.pags.filter((p) => !usados.has(p.id) && (p.status === "pendente" || p.status === "pago") && Math.abs((+p.valor || 0) - t.valor) < 0.01).map((p) => ({ p, dist: diasEntre(t.data, p.status === "pago" ? (p.pagoEm || p.vencimento) : p.vencimento || t.data) })).filter((x) => x.dist <= 7).sort((a, b) => a.dist - b.dist).slice(0, 4);
  return (S.despesas || []).filter((d) => !usados.has(d.id) && d.status === "pendente" && Math.abs((+d.valor || 0) + t.valor) < 0.01).map((d) => ({ d, dist: diasEntre(t.data, d.vencimento || t.data) })).filter((x) => x.dist <= 10).sort((a, b) => a.dist - b.dist).slice(0, 4);
}
function viewConciliacao() {
  const tr = S._ofx || [];
  const feitos = new Map((S.conciliacao || []).map((c) => [c.id, c]));
  const pend = tr.filter((t) => !feitos.has(chaveOfx(t)));
  const rot = (x) => x.p ? `${esc(cli(x.p.clienteId)?.nome || "")} · ${esc(x.p.descricao || "")}${x.p.parcela ? " " + esc(x.p.parcela) : ""} · ${x.p.status === "pago" ? "pago, a validar" : "venc. " + fmtDate(x.p.vencimento)}` : `${esc(x.d.descricao || x.d.fornecedor || "Despesa")} · venc. ${fmtDate(x.d.vencimento)}`;
  return `<div class="card"><div class="card-head"><h2>Conciliação pelo extrato do banco</h2></div>
    <p style="margin:0 0 10px;color:var(--muted);max-width:80ch">No internet banking, exporte o extrato no formato <b>OFX</b> e escolha o arquivo aqui. O sistema procura, para cada entrada, a parcela com o mesmo valor e data próxima (inclusive Afinz, PagoLivre e pagamentos na clínica), e para cada saída, a conta a pagar. Você confere e confirma uma a uma. O arquivo não é guardado.</p>
    <input type="file" id="ofxArq" accept=".ofx,.OFX,application/x-ofx"></div>
    <div class="card"><div class="card-head"><h2>Vendas da Stone</h2></div>
    <p style="margin:0 0 10px;color:var(--muted);max-width:80ch">Com a Conciliação da Stone ligada (Configurações → Integrações → Pagamentos), o sistema busca as vendas de cartão, Pix e link de pagamento de cada dia e procura a parcela de mesmo valor e data próxima. A Stone libera o dia no dia seguinte, depois das 6h. Você confere e confirma uma a uma.</p>
    <div class="row"><label>De <input type="date" id="stDe" value="${esc(S._stDe || ontem())}" style="width:auto"></label><label>Até <input type="date" id="stAte" value="${esc(S._stAte || ontem())}" style="width:auto"></label><button type="button" class="btn" data-act="stoneBuscar">Buscar na Stone</button></div>${S._stInfo ? `<p style="margin:8px 0 0;color:var(--muted)">${esc(S._stInfo)}</p>` : ""}</div>
    ${tr.length ? `<div class="card"><div class="card-head"><h2>Lançamentos do extrato</h2><span>${pend.length} a conferir de ${tr.length}</span></div>
      <div class="tbl-wrap"><table><thead><tr><th>Data</th><th>Descrição no banco</th><th class="num">Valor</th><th>No sistema</th><th></th></tr></thead><tbody>${tr.map((t, i) => {
        const f = feitos.get(chaveOfx(t));
        if (f) return `<tr><td>${fmtDate(t.data)}</td><td>${esc(t.memo)}</td><td class="num ${t.valor < 0 ? "neg" : ""}">${BRL(t.valor)}</td><td colspan="2"><span class="pill realizado">Conciliado</span> <small>${esc(f.rotulo || "")}</small></td></tr>`;
        const cs = candidatos(t);
        return `<tr><td>${fmtDate(t.data)}</td><td>${esc(t.memo)}</td><td class="num ${t.valor < 0 ? "neg" : ""}">${BRL(t.valor)}</td><td>${cs.length ? `<select id="ofxSel${i}" aria-label="Registro correspondente">${cs.map((x, k) => opt(k, rot(x), k === 0)).join("")}</select>` : `<small style="color:var(--muted)">Nada com esse valor</small>`}</td><td><div class="row" style="flex-wrap:nowrap">${cs.length ? `<button class="btn sm primary" data-act="ofxBaixar" data-i="${i}">Confirmar</button>` : ""}<button class="btn sm ghost" data-act="ofxIgnorar" data-i="${i}" title="Marcar como conferido sem lançar">Ignorar</button></div></td></tr>`;
      }).join("")}</tbody></table></div></div>` : ""}`;
}
// Guarda o que já foi digitado nas linhas da Stone antes de redesenhar a tela (só nesta tela; nada vai para o servidor).
function lerLinhasStone() { for (const el of document.querySelectorAll('[data-st]')) { const l = S._stRows?.[+el.dataset.i]; if (!l) continue; if (el.dataset.st === "code") l.stoneCode = el.value.trim(); else l.digitada = el.value; } }
const FORMA_STONE = { pix: "pix", boleto: "boleto", debito: "debito", credito: "credito" };
async function stoneBuscar() {
  const de = document.getElementById("stDe")?.value || ontem(); const ate = document.getElementById("stAte")?.value || de;
  S._stDe = de; S._stAte = ate; S._stInfo = "Buscando na Stone…"; render();
  try {
    const r = await api("GET", `/api/stone/vendas?de=${encodeURIComponent(de)}&ate=${encodeURIComponent(ate)}`);
    const novos = (r.transacoes || []).map((t) => ({ ...t, fonte: "stone" }));
    const outros = (S._ofx || []).filter((t) => t.fonte !== "stone");
    S._ofx = [...outros, ...novos].sort((a, b) => a.data.localeCompare(b.data));
    const pend = (r.dias || []).flatMap((d) => [...(d.situacao !== "ok" ? [`${fmtDate(d.data)}: ${d.situacao}`] : []), ...(d.falhas || []).map((f) => `${fmtDate(d.data)}, ${f.rotulo}: ${f.erro}`)]);
    S._stInfo = `${novos.length} ${novos.length === 1 ? "venda encontrada" : "vendas encontradas"} na Stone.${pend.length ? " " + pend.join("; ") + "." : ""}`;
  } catch (e) { S._stInfo = e.userMessage || "Não foi possível buscar na Stone."; }
  render();
}
async function ofxBaixar(i) {
  const t = S._ofx[i]; const cs = candidatos(t); const sel = document.getElementById("ofxSel" + i); const x = cs[+(sel?.value || 0)]; if (!x) return;
  let ok, rotulo;
  const onde = t.fonte === "stone" ? "na Stone" : "no extrato";
  const taxa = t.liquido != null ? { valorLiquido: t.liquido, taxaGateway: t.taxa } : {};
  const forma = t.fonte === "stone" && FORMA_STONE[t.forma] ? { forma: FORMA_STONE[t.forma] } : {};
  if (x.p) { ok = await patch("pagamentos", x.p.id, x.p.status === "pago" ? { status: "validado", validadoEm: today(), obsValidacao: `Conferido ${onde} (${t.memo})`.slice(0, 200), ...taxa } : { status: "validado", pagoEm: t.data, validadoEm: today(), formaPrevista: x.p.formaPrevista || x.p.forma || "", ...forma, comprovante: `${t.fonte === "stone" ? "Stone" : "Extrato"} ${t.fitid}`.slice(0, 80), obsValidacao: `Conferido ${onde} (${t.memo})`.slice(0, 200), ...taxa }); rotulo = `${cli(x.p.clienteId)?.nome || ""} ${x.p.parcela || ""}`.trim(); }
  else { ok = await patch("despesas", x.d.id, { status: "pago", pagoEm: t.data }); rotulo = x.d.descricao || "Despesa"; }
  if (ok) { await save("conciliacao", chaveOfx(t), { data: t.data, valor: t.valor, memo: t.memo, fitid: t.fitid, ...(x.p ? { pagamentoId: x.p.id } : { despesaId: x.d.id }), rotulo, em: agoraISO(), por: S.me?.nome || "" }); toast("Conciliado"); }
}

/* ---------- integrações (Configurações) ---------- */
function carregar(chave, url) { if (!S[chave] && !S["_c" + chave]) { S["_c" + chave] = true; api("GET", url).then((r) => { S[chave] = r; render(); }).catch(() => { S[chave] = { erro: true }; render(); }); } return S[chave]; }
const resumo = (r) => r?.configurado ? `<small style="color:var(--muted)">salva (termina em ${esc(r.final)})</small>` : `<small style="color:var(--muted)">não informada</small>`;
function cardsIntegracoes() {
  if (papelReal() !== "admin") return {};
  const em = carregar("_email", "/api/admin/email") || {};
  const me = carregar("_meta", "/api/admin/meta") || {};
  const g = S.config.google || {};
  const pt = S.config.mpPoint || {};
  const st = carregar("_stone", "/api/admin/stone") || {};
  const linhas = S._stRows || (S._stRows = (st.contas || []).map((c) => ({ stoneCode: c.stoneCode, salva: c.chave })));
  if (st.contas && !linhas.length) linhas.push({ stoneCode: "", salva: null });
  const pix = st.pix || {};
  const res = S._stRes || {};
  const linhaHtml = (l, i) => `<div class="fgrid" style="align-items:end">${fld(`st_c${i}`, `StoneCode ${i + 1}`, `<input type="text" id="st_c${i}" data-st="code" data-i="${i}" inputmode="numeric" value="${esc(l.stoneCode || "")}" placeholder="ex.: 170824716">`)}${fld(`st_k${i}`, `Chave deste StoneCode <small style="color:var(--muted)">${l.salva?.configurado ? `salva (termina em ${esc(l.salva.final)})` : "não informada"}</small>`, `<input type="password" id="st_k${i}" data-st="key" data-i="${i}" autocomplete="new-password" value="${esc(l.digitada || "")}" placeholder="${l.salva?.configurado ? "deixe vazio para manter" : "chave criada no Portal Stone"}">`)}<div class="field"><div class="row" style="flex-wrap:nowrap">${l.stoneCode && res[l.stoneCode] ? `<small class="${res[l.stoneCode].ok ? "" : "neg"}" style="max-width:32ch">${esc(res[l.stoneCode].texto)}</small>` : ""}<button type="button" class="btn sm ghost" data-act="stoneTirarLinha" data-i="${i}" title="Tirar este StoneCode">Tirar</button></div></div></div>`;
  const ligada = (st.contas || []).some((c) => c.chave?.configurado);
  return { stone: `<div class="card"><div class="card-head"><h2>Stone (Conciliação)</h2>${ligada ? `<span class="pill realizado">Ligada</span>` : `<span class="pill pendente">Desligada</span>`}</div>
      <p style="margin:0 0 10px;color:var(--muted);max-width:80ch">Traz as vendas da Stone do dia anterior para conferir as parcelas em Financeiro → Contas e extrato, e avisa a administração e a gerência toda manhã. Cadastre cada StoneCode da clínica (aparecem no filtro de StoneCode do Portal) com a chave dele: no Portal Stone, <b>Perfil → Chaves de Autenticação</b>, escolha o StoneCode no filtro e <b>Criar chave</b> (só o titular vê esse menu). Pela documentação da Stone, uma chave vale para todos os StoneCodes do mesmo CNPJ, então pode repetir a mesma chave. Uma venda que aparecer em dois StoneCodes conta uma vez só. As chaves ficam guardadas cifradas e nunca aparecem de novo na tela. A baixa não é na hora: a Stone libera cada dia no dia seguinte, depois das 6h.</p>
      <form id="stoneForm">${linhas.map(linhaHtml).join("")}
        ${linhas.length < 5 ? `<div class="row" style="margin:4px 0 12px"><button type="button" class="btn sm" data-act="stoneMaisLinha">Adicionar StoneCode</button></div>` : ""}
        <p style="margin:6px 0;color:var(--muted);max-width:80ch"><b>Pix (opcional).</b> Pelo StoneCode a Stone manda só as vendas no cartão. Para o Pix e o boleto entrarem, peça ao atendimento da Stone o PaymentProfileId e o PoiType.</p>
        <div class="fgrid">${fld("st_pp", "PaymentProfileId", `<input type="text" id="st_pp" value="${esc(pix.paymentProfileId || "")}">`)}${fld("st_pt", "PoiType", `<input type="text" id="st_pt" value="${esc(pix.poiType || "")}">`)}${fld("st_pk", `Chave do Pix <small style="color:var(--muted)">${pix.chave?.configurado ? `salva (termina em ${esc(pix.chave.final)})` : "se vazia, usa as dos StoneCodes"}</small>`, `<input type="password" id="st_pk" autocomplete="new-password" placeholder="${pix.chave?.configurado ? "deixe vazio para manter" : "opcional"}">`)}</div>
        <div class="row"><button type="submit" class="btn primary">Salvar</button><button type="button" class="btn" data-act="stoneTestar">Testar</button></div><div id="stoneBox" style="margin-top:10px"></div></form></div>`,
    email: `<div class="card"><div class="card-head"><h2>E-mails automáticos</h2>${em.ativo && em.senhaSmtp?.configurado ? `<span class="pill realizado">Ligado</span>` : `<span class="pill pendente">Desligado</span>`}</div>
      <p style="margin:0 0 10px;color:var(--muted);max-width:80ch">Os e-mails saem por uma conta de e-mail da clínica na Hostinger (até 1.000 por dia). Crie no hPanel uma conta só para o sistema (ex.: naoresponda@softlaserbsb.com.br), informe aqui o endereço e a senha dela e, em "Respostas vão para", o e-mail que a equipe lê (ex.: contato@). A senha fica guardada cifrada e nunca aparece de novo na tela.</p>
      <form id="emailForm"><div class="fgrid">${fld("em_r", "Conta de envio (remetente)", `<input type="email" id="em_r" name="remetente" value="${esc(em.remetente || "")}" placeholder="naoresponda@softlaserbsb.com.br" autocomplete="off">`)}${fld("em_k", `Senha da conta de envio ${resumo(em.senhaSmtp)}`, `<input type="password" id="em_k" name="senhaSmtp" autocomplete="new-password" placeholder="${em.senhaSmtp?.configurado ? "deixe vazio para manter" : "senha da conta no hPanel"}">`)}${fld("em_n", "Nome do remetente", `<input type="text" id="em_n" name="nomeRemetente" value="${esc(em.nomeRemetente || S.config.nome || "")}">`)}${fld("em_rp", "Respostas vão para", `<input type="email" id="em_rp" name="responderPara" value="${esc(em.responderPara || "")}" placeholder="contato@softlaserbsb.com.br">`)}${fld("em_s", "Servidor (não mude se for Hostinger)", `<input type="text" id="em_s" name="servidor" value="${esc(em.servidor || "smtp.hostinger.com")}">`)}</div>
        <div class="stack" style="margin:6px 0 10px">${[["ativo", "Ligar os e-mails automáticos"], ["compra", "Compra confirmada quando a cliente paga pelo site (resumo, total e como agendar)"], ["recibo", "Recibo quando um pagamento é registrado"], ["contrato", "Cópia do contrato quando a cliente assina pelo link"], ["nota", "Nota fiscal (XML e DANFSe) quando é emitida"], ["senha", "\"Esqueci minha senha\" na tela de entrada (usa o e-mail da pessoa em Equipe)"]].map(([k, l]) => `<label style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="${k}" ${em[k] ? "checked" : ""}> ${esc(l)}</label>`).join("")}</div>
        <div class="row"><button type="submit" class="btn primary">Salvar</button><input type="email" id="em_teste" placeholder="seu e-mail para teste" style="width:auto"><button type="button" class="btn" data-act="emailTeste">Enviar teste</button></div></form></div>`,
    google: `<div class="card"><div class="card-head"><h2>Avaliações no Google</h2>${g.link ? `<span class="pill realizado">Ligado</span>` : `<span class="pill pendente">Falta o link</span>`}</div>
      <p style="margin:0 0 10px;color:var(--muted);max-width:80ch">No Perfil da Empresa no Google (pesquise "Soft Laser" logada na conta da clínica), toque em <b>Pedir avaliações</b> e copie o link. O Painel passa a mostrar as clientes atendidas para pedir a avaliação pelo WhatsApp. O Google não permite pedir avaliação só para quem está satisfeita, então o pedido vai para todas; nota baixa no NPS vira missão para a gerência.</p>
      <form id="googleForm">${fld("gg_l", "Link de avaliação", `<input type="url" id="gg_l" name="link" value="${esc(g.link || "")}" placeholder="https://g.page/r/.../review">`)}${fld("gg_m", "Mensagem ({nome} e {link} são trocados)", `<textarea id="gg_m" name="msg">${esc(g.msg || "")}</textarea>`)}<button type="submit" class="btn primary">Salvar</button></form></div>`,
    meta: `<div class="card"><div class="card-head"><h2>Instagram e Facebook (Meta)</h2>${me.leads ? `<span class="pill realizado">Leads ligados</span>` : `<span class="pill pendente">Desligado</span>`}</div>
      <p style="margin:0 0 10px;color:var(--muted);max-width:80ch">Leads dos anúncios de formulário entram sozinhos em Leads e orçamentos. No developers.facebook.com: crie um app, adicione <b>Webhooks</b> → Página → campo <b>leadgen</b> com o endereço e o token abaixo; gere um token de acesso da Página com permissão <i>leads_retrieval</i>. Para a Meta aprender quem compra, crie um conjunto de dados de CRM no Gerenciador de Eventos e cole o ID e o token (só vai o evento de compra e o valor, com telefone e e-mail cifrados).</p>
      ${me.webhook ? `<div class="note info" style="margin-bottom:10px">Endereço do webhook: <code>${esc(me.webhook)}</code><br>Token de verificação: <code>${esc(me.verifyToken || "")}</code></div>` : ""}
      <form id="metaForm"><div class="fgrid">${fld("mt_s", `Chave secreta do app ${resumo(me.appSecret)}`, `<input type="password" id="mt_s" name="appSecret" autocomplete="off" placeholder="deixe vazio para manter">`)}${fld("mt_p", `Token da Página ${resumo(me.pageToken)}`, `<input type="password" id="mt_p" name="pageToken" autocomplete="off" placeholder="deixe vazio para manter">`)}${fld("mt_o", "Origem dos leads", `<input type="text" id="mt_o" name="origem" value="${esc(me.origem || "")}" placeholder="Anúncio Instagram/Facebook">`)}</div>
        <div class="fgrid">${fld("mt_d", "ID do conjunto de dados (API de Conversões)", `<input type="text" id="mt_d" name="datasetId" inputmode="numeric" value="${esc(me.datasetId || "")}">`)}${fld("mt_c", `Token da API de Conversões ${resumo(me.capiToken)}`, `<input type="password" id="mt_c" name="capiToken" autocomplete="off" placeholder="deixe vazio para manter">`)}</div>
        <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="leads" ${me.leads ? "checked" : ""}> Receber os leads dos anúncios</label>
        <label style="display:flex;gap:8px;align-items:center;margin-bottom:10px"><input type="checkbox" name="capi" ${me.capi ? "checked" : ""}> Avisar a Meta quando um lead de anúncio comprar</label>
        <button type="submit" class="btn primary">Salvar</button></form></div>`,
    point: `<div class="card"><div class="card-head"><h2>Maquininha Mercado Pago (Point)</h2>${pt.terminalId ? `<span class="pill realizado">${esc(pt.nome || "Ligada")}</span>` : `<span class="pill pendente">Nenhuma</span>`}</div>
      <p style="margin:0 0 10px;color:var(--muted);max-width:80ch">Com uma Point Smart da mesma conta do Mercado Pago, o botão <b>Cobrar na maquininha</b> aparece em Registrar recebimento: o valor vai direto para a maquininha e a parcela baixa sozinha quando a cliente paga. A maquininha precisa estar no modo PDV (integrado); o sistema muda isso ao escolher. Para a baixa chegar mesmo com a janela fechada, marque o evento <b>Order (Mercado Pago)</b> nos Webhooks do painel do Mercado Pago, no mesmo endereço dos pagamentos.</p>
      <div class="row"><button type="button" class="btn" data-act="pointListar">Procurar maquininhas</button>${pt.terminalId ? `<button type="button" class="btn ghost" data-act="pointTirar">Desligar</button>` : ""}</div><div id="pointBox" style="margin-top:10px"></div></div>`,
    pix: `<div class="card"><div class="card-head"><h2>Pix Automático</h2><span class="pill pendente">Indisponível pelo Mercado Pago</span></div>
      <p style="margin:0;color:var(--muted);max-width:80ch">A documentação do Mercado Pago não oferece Pix Automático pela API (as assinaturas cobram no cartão). Para ter débito mensal por Pix seria preciso abrir conta em outro intermediador (ex.: Asaas). Por enquanto, use o cartão recorrente ou o Pix mensal pelo link de cobrança.</p></div>` };
}
async function salvarForm(form, url, extra) { const fd = new FormData(form); const o = {}; for (const el of form.elements) { if (!el.name) continue; o[el.name] = el.type === "checkbox" ? el.checked : el.value; } Object.assign(o, extra || {}); for (const k of ["chave", "senhaSmtp", "appSecret", "pageToken", "capiToken"]) if (k in o && !o[k]) delete o[k]; try { await api("POST", url, o); toast("Salvo"); return true; } catch (e) { toast(e.userMessage); return false; } }
document.addEventListener("submit", async (e) => {
  const f = e.target;
  if (f.id === "emailForm") { e.preventDefault(); if (await salvarForm(f, "/api/admin/email")) { S._email = null; S._c_email = false; render(); } }
  else if (f.id === "stoneForm") { e.preventDefault(); lerLinhasStone(); const corpo = { contas: S._stRows.map((l, i) => ({ stoneCode: (l.stoneCode || "").trim(), chave: (document.getElementById("st_k" + i)?.value || "").trim() })), pix: { paymentProfileId: f.querySelector("#st_pp").value.trim(), poiType: f.querySelector("#st_pt").value.trim(), chave: f.querySelector("#st_pk").value.trim() } };
    try { await api("POST", "/api/admin/stone", corpo); toast("Salvo"); S._stone = null; S._c_stone = false; S._stRows = null; S._stRes = null; render(); } catch (err) { toast(err.userMessage); } }
  else if (f.id === "metaForm") { e.preventDefault(); if (await salvarForm(f, "/api/admin/meta")) { S._meta = null; S._c_meta = false; render(); } }
  else if (f.id === "googleForm") { e.preventDefault(); const link = f.link.value.trim(); if (link && !/^https:\/\//.test(link)) { toast("O link precisa começar com https://"); return; } if (await patch("config", "clinica", { google: { link, msg: f.msg.value.trim() } })) toast("Salvo"); }
  else if (f.id === "autoForm") { e.preventDefault(); const auto = {}; for (const [k] of REGRAS) auto[k] = { on: f[k + "_on"].checked, resp: f[k + "_resp"].value, dias: f.atraso_dias?.value, horas: f.leadSemContato_horas?.value };
    try { await api("POST", "/api/missoes/config", { auto, criarParaSi: f.criarParaSi.checked }); toast("Missões automáticas salvas"); } catch (err) { toast(err.userMessage); } }
});
document.addEventListener("change", async (e) => {
  const t = e.target;
  if (t.id === "missFp") { S.missF.p = t.value; S.missLim = 50; render(); }
  else if (t.id === "missPes") { S.missPes = t.value; S.missLim = 50; render(); }
  else if (t.id === "missPer") { S.missPer = +t.value; render(); }
  else if (t.id === "ofxArq" && t.files?.[0]) { try { const tr = lerOFX(await t.files[0].arrayBuffer()); if (!tr.length) { toast("Nenhum lançamento encontrado. Confira se o arquivo é OFX."); return; } S._ofx = tr.sort((a, b) => a.data.localeCompare(b.data)); render(); } catch (err) { toast("Não foi possível ler o arquivo"); } }
});
document.addEventListener("input", (e) => {
  const t = e.target;
  if (t.id === "missFq") { S.missF.q = t.value; clearTimeout(window._slMissT); window._slMissT = setTimeout(render, 250); }
  else if (t.id === "procQ") { S.procQ = t.value; clearTimeout(window._slProcT); window._slProcT = setTimeout(render, 250); }
});

/* ---------- maquininha (Registrar recebimento) ---------- */
function botaoMaquininha(p) { return S.config.mpPoint?.terminalId && pode("pagamentos") ? `<button type="button" class="btn" data-act="pointCobrar" data-id="${esc(p.id)}">Cobrar na maquininha</button>` : ""; }
function maquininhaModal(p) {
  let timer = null;
  openModal({
    title: "Cobrar na maquininha", submit: "Enviar para a maquininha",
    body: `<p style="margin:0"><b>${esc(cli(p.clienteId)?.nome || "")}</b> · ${esc(p.descricao || "")}${p.parcela ? ` (${esc(p.parcela)})` : ""}</p>
      <div class="fgrid">${fld("mq_v", "Valor (R$)", `<input type="number" id="mq_v" name="valor" step="0.01" min="1" value="${esc(p.valor)}">`)}${fld("mq_t", "Forma", `<select id="mq_t" name="tipo"><option value="">A cliente escolhe na maquininha</option>${opt("credit_card", "Crédito", false)}${opt("debit_card", "Débito", false)}${opt("qr", "Pix (QR na maquininha)", false)}</select>`)}${fld("mq_p", "Parcelas (crédito)", `<input type="number" id="mq_p" name="parcelas" min="1" max="12" value="1">`)}</div>
      <div id="mq_st" class="note info" hidden></div>`,
    left: `<button type="button" class="btn ghost" id="mq_canc" hidden>Cancelar cobrança</button>`,
    onOpen: (form) => {
      const obs = new MutationObserver(() => { if (!document.body.contains(form)) { clearInterval(timer); obs.disconnect(); } }); obs.observe(document.getElementById("modalRoot"), { childList: true });
      document.getElementById("mq_canc").onclick = async () => { try { await api("POST", `/api/pagamentos/${encodeURIComponent(p.id)}/maquininha/cancelar`, {}); toast("Cobrança cancelada"); clearInterval(timer); closeModal(); } catch (e) { toast(e.userMessage); } };
      form._acompanhar = () => {
        const st = document.getElementById("mq_st"); st.hidden = false; st.textContent = "Enviado. Peça para a cliente aproximar ou inserir o cartão na maquininha…";
        document.getElementById("mq_canc").hidden = false; form.querySelector("button[type=submit]").hidden = true;
        let n = 0;
        timer = setInterval(async () => {
          if (++n > 200) { clearInterval(timer); return; }
          try { const r = await api("GET", `/api/pagamentos/${encodeURIComponent(p.id)}/maquininha`);
            if (r.pago) { clearInterval(timer); toast("Pago na maquininha"); closeModal(); }
            else if (["canceled", "expired", "failed", "refunded"].includes(r.status)) { clearInterval(timer); st.className = "note warn"; st.textContent = r.status === "expired" ? "A cobrança expirou (15 minutos). Envie de novo." : r.status === "failed" ? "O pagamento foi recusado na maquininha. Tente outro cartão ou forma." : "Cobrança cancelada."; form.querySelector("button[type=submit]").hidden = false; form.querySelector("button[type=submit]").disabled = false; document.getElementById("mq_canc").hidden = true; }
            else if (r.status === "at_terminal") st.textContent = "Na maquininha: aguardando a cliente pagar…";
          } catch (e) { /* tenta de novo */ }
        }, 4000);
      };
    },
    onSubmit: async (fd, form) => { try { await api("POST", `/api/pagamentos/${encodeURIComponent(p.id)}/maquininha`, { valor: +fd.get("valor"), tipo: fd.get("tipo"), parcelas: +fd.get("parcelas") || 1 }); form._acompanhar(); } catch (e) { toast(e.userMessage); } return false; },
  });
}

/* ---------- CNPJ (Fornecedores) ---------- */
async function buscarCnpj(form) {
  const d = digits(form.doc?.value); if (d.length !== 14) { toast("Digite os 14 números do CNPJ"); return; }
  try { const r = await api("GET", "/api/cnpj/" + d); const set = (n, v) => { if (form[n] && !form[n].value.trim() && v) form[n].value = v; };
    if (form.nome && (!form.nome.value.trim() || form.nome.value === form.nome.defaultValue && !form.nome.defaultValue)) form.nome.value = r.nome; set("tel", r.tel); set("email", r.email);
    if (form.obs && r.endereco && !form.obs.value.includes(r.endereco)) form.obs.value = [form.obs.value.trim(), `${r.razao}${r.situacao ? ` (${r.situacao})` : ""}\n${r.endereco}`].filter(Boolean).join("\n");
    toast(r.situacao && r.situacao !== "ATIVA" ? `Atenção: CNPJ ${r.situacao}` : "Dados do CNPJ preenchidos");
  } catch (e) { toast(e.userMessage); }
}

/* ---------- ações ---------- */
Object.assign(A, {
  missTab: (d) => { S.missTab = d.t; render(); },
  missNova: () => novaModal(null),
  missNovaCli: (d) => { const c = cli(d.id); novaModal(null, { vinculo: c ? { tipo: "cliente", id: c.id, nome: c.nome } : null }); },
  missVer: (d) => { const m = missDe(d.id); if (m) verModal(m); },
  missCumprir: (d) => { const m = missDe(d.id); if (m) cumprir(m); },
  missApagar: (d) => { const m = missDe(d.id); if (!m || !podeApagar()) return; openModal({ title: "Apagar missão", submit: "Apagar",
    body: `<p style="margin:0"><b>${esc(m.titulo)}</b><br>Para ${esc(m.respNome || membro(m.resp)?.nome || "")}</p><p style="margin:0">Ela some das listas e do acompanhamento, junto com os despachos. Fica só o registro no histórico de que você apagou.</p>${m.auto || m.rotinaId ? `<div class="note info">Esta missão nasceu sozinha. Depois de apagada, o sistema não cria de novo pelo mesmo motivo.</div>` : ""}`,
    onSubmit: async () => { try { await api("POST", `/api/missoes/${encodeURIComponent(m.id)}/apagar`, {}); toast("Missão apagada"); return true; } catch (e) { toast(e.userMessage); return false; } } }); },
  missPessoa: (d) => { S.missPes = d.id || ""; S.missPst = "todas"; S.missLim = 50; render(); },
  missPst: (d) => { S.missPst = d.v; S.missLim = 50; render(); },
  missEditar: (d) => { const m = missDe(d.id); if (m) { closeModal(); setTimeout(() => novaModal(m), 0); } },
  missDespachar: (d) => { const m = missDe(d.id); if (m) despacharModal(m); },
  missConferir: (d) => { const m = missDe(d.id); if (m) conferirModal(m); },
  missCiente: async (d) => { try { await api("POST", `/api/missoes/${encodeURIComponent(d.id)}/despacho`, { tipo: "ciente" }); toast("Leitura confirmada"); } catch (e) { toast(e.userMessage); } },
  missPasso: async (d, e) => { try { await api("POST", `/api/missoes/${encodeURIComponent(d.id)}/passo`, { i: +d.i, ok: !!e.target.checked }); } catch (err) { toast(err.userMessage); render(); } },
  missFil: (d) => { S.missF = S.missF || { p: "", st: "abertas", q: "" }; S.missF[d.k] = d.v; S.missLim = 50; if (d.tab) S.missTab = d.tab; if (location.hash !== "#missoes") location.hash = "missoes"; else render(); },
  missMais: () => { S.missLim = (S.missLim || 50) + 50; render(); },
  rotNova: () => rotinaModal(null),
  rotEditar: (d) => { const r = (S.rotinas || []).find((x) => x.id === d.id); if (r) rotinaModal(r); },
  procNovo: () => procModal(null, true),
  procVer: (d) => { const p = (S.procedimentos || []).find((x) => x.id === d.id); if (p) procModal(p); },
  procEditar: (d) => { const p = (S.procedimentos || []).find((x) => x.id === d.id); if (p) { closeModal(); setTimeout(() => procModal(p, true), 0); } },
  pushAtivar: () => pushAtivar(),
  pushDesativar: () => pushDesativar(),
  icsGerar: async () => { try { const r = await api("POST", "/api/agenda/link", {}); const box = document.getElementById("icsBox"); if (box) box.innerHTML = `<div class="note info" style="margin-bottom:8px"><b>Link gerado.</b> No iPhone, toque em <a href="${esc(r.webcal)}">Adicionar ao calendário</a>. No Google Agenda (computador): Outras agendas → + → Do URL, e cole:<br><input type="text" readonly value="${esc(r.url)}" style="width:100%;margin-top:6px" onclick="this.select()"></div>`; try { await navigator.clipboard.writeText(r.url); toast("Link copiado"); } catch (e) { /* segue */ } } catch (e) { toast(e.userMessage); } },
  icsDesligar: async () => { try { await api("POST", "/api/agenda/link", { desligar: true }); const box = document.getElementById("icsBox"); if (box) box.innerHTML = ""; toast("Link desligado"); } catch (e) { toast(e.userMessage); } },
  googlePedir: async (d) => { const c = cli(d.id); if (!c) return; const u = waTo(c.tel, msgGoogle(c)); if (u) window.open(u, "_blank", "noopener"); await patch("clientes", c.id, { avaliacaoGoogle: today() }); },
  googlePular: async (d) => { await patch("clientes", d.id, { avaliacaoGoogle: "pular" }); },
  ofxBaixar: (d) => ofxBaixar(+d.i),
  stoneBuscar: () => stoneBuscar(),
  stoneMaisLinha: () => { lerLinhasStone(); if (S._stRows.length < 5) S._stRows.push({ stoneCode: "", salva: null }); render(); },
  stoneTirarLinha: (d) => { lerLinhasStone(); S._stRows.splice(+d.i, 1); render(); toast("Toque em Salvar para confirmar"); },
  stoneTestar: async () => { const box = document.getElementById("stoneBox"); if (box) box.innerHTML = "Testando… (salve antes se mudou algo)"; try { const r = await api("POST", "/api/admin/stone/testar"); S._stRes = {}; for (const c of r.porCodigo || []) if (c.codigo) S._stRes[c.codigo] = { ok: c.situacao !== "erro", texto: c.situacao === "ok" ? `Funcionou: ${c.vendas} ${c.vendas === 1 ? "venda" : "vendas"} em ${fmtDate(r.data)}` : c.situacao === "erro" ? c.erro : `Funcionou, sem vendas em ${fmtDate(r.data)}` }; lerLinhasStone(); render(); const b2 = document.getElementById("stoneBox"); if (b2) b2.innerHTML = `<div class="note info">Dia ${esc(fmtDate(r.data))}: ${r.vendas} ${r.vendas === 1 ? "venda" : "vendas"} no total.${S._stRes.pix ? `<br>Pix: ${esc(S._stRes.pix.texto)}` : ""}</div>`; } catch (e) { const b2 = document.getElementById("stoneBox"); if (b2) b2.innerHTML = `<div class="note warn">${esc(e.userMessage)}</div>`; } },
  ofxIgnorar: async (d) => { const t = S._ofx[+d.i]; if (t) await save("conciliacao", chaveOfx(t), { data: t.data, valor: t.valor, memo: t.memo, fitid: t.fitid, rotulo: "Ignorado", em: agoraISO(), por: S.me?.nome || "" }); },
  emailTeste: async () => { const para = document.getElementById("em_teste")?.value.trim(); if (!para) { toast("Digite o e-mail para o teste"); return; } try { await api("POST", "/api/admin/email/teste", { para }); toast("E-mail de teste enviado"); } catch (e) { toast(e.userMessage); } },
  pointListar: async () => { const box = document.getElementById("pointBox"); if (box) box.innerHTML = "Procurando…"; try { const r = await api("GET", "/api/admin/mp-point/terminais"); if (!box) return; box.innerHTML = r.terminais.length ? `<div class="list">${r.terminais.map((t) => `<div class="li"><div class="who"><b>${esc(t.id)}</b><small>Modo: ${esc(t.modo || "")}</small></div><button class="btn sm primary" data-act="pointEscolher" data-id="${esc(t.id)}" data-modo="${esc(t.modo || "")}">Usar esta</button></div>`).join("")}</div>` : `<div class="empty">Nenhuma maquininha nesta conta. Faça login na Point com a conta do Mercado Pago da clínica.</div>`; } catch (e) { if (box) box.innerHTML = `<div class="note warn">${esc(e.userMessage)}</div>`; } },
  pointEscolher: async (d) => { try { await api("POST", "/api/admin/mp-point", { terminalId: d.id, pdv: d.modo !== "PDV", nome: "Point " + d.id.split("__").pop().slice(-4) }); toast(d.modo !== "PDV" ? "Maquininha ligada e colocada no modo integrado" : "Maquininha ligada"); } catch (e) { toast(e.userMessage); } },
  pointTirar: async () => { try { await api("POST", "/api/admin/mp-point", { terminalId: "" }); toast("Maquininha desligada"); } catch (e) { toast(e.userMessage); } },
  pointCobrar: (d) => { const p = S.pags.find((x) => x.id === d.id); if (p) { closeModal(); setTimeout(() => maquininhaModal(p), 0); } },
  cnpjBuscar: (d, e) => { const f = e.target.closest("form"); if (f) buscarCnpj(f); },
});

/* ---------- Cupons do site (Comercial → Cupons) ----------
   Tudo passa por /api/cupons: o servidor confere quem pode criar/alterar e calcula o desconto. */
const APLICA_TXT = { tudo: "Pacotes e sessões avulsas", pacotes: "Só pacotes", areas: "Só sessões avulsas" };
const descCupom = (c) => (c.tipo === "pct" ? `${String(c.valor).replace(".", ",")}%${c.descontoMax > 0 ? ` (até ${BRL(c.descontoMax)})` : ""}` : BRL(c.valor));
function situacaoCupom(c) {
  const h = today(); const usados = (c.usos || []).length;
  if (c.ativo === false) return ["Pausado", "cancelado"];
  if (c.fim && c.fim < h) return ["Vencido", "vencido"];
  if (c.inicio && c.inicio > h) return ["Agendado", "agendado"];
  if (c.limiteTotal > 0 && usados + (c.aguardando || 0) >= c.limiteTotal) return ["Esgotado", "atencao"];
  return ["Ativo", "realizado"];
}
function carregarCupons(forcar) {
  if (forcar) { S._cupons = null; S._cCupons = false; }
  if (!S._cupons && !S._cCupons) { S._cCupons = true; api("GET", "/api/cupons").then((r) => { S._cupons = r; render(); }).catch((e) => { S._cupons = { erro: e.userMessage || "Não foi possível carregar os cupons." }; render(); }); }
  return S._cupons;
}
function viewCupons() {
  const r = carregarCupons();
  if (!r) return `<div class="empty">Carregando os cupons…</div>`;
  if (r.erro) return `<div class="note warn">${esc(r.erro)}</div>`;
  const ls = r.cupons.filter((c) => c.origem !== "cadastro").sort((a, b) => (b.criadoEm || "").localeCompare(a.criadoEm || ""));
  const usos = ls.reduce((n, c) => n + (c.usos || []).length, 0);
  const descontos = ls.reduce((n, c) => n + (c.usos || []).reduce((m, u) => m + (+u.desconto || 0), 0), 0);
  return `<div class="row" style="margin-bottom:12px"><p class="muted grow" style="margin:0">Cupons que a cliente digita no carrinho do site. O uso só conta depois do pagamento aprovado; compras aguardando pagamento já ocupam a vaga. ${usos} uso${usos === 1 ? "" : "s"} no total, ${BRL(descontos)} em descontos.</p>
    ${r.podeGerir ? `<button class="btn primary" data-act="cupomNovo">Novo cupom</button>` : ""}</div>
  ${ls.length ? `<div class="tbl-wrap"><table><thead><tr><th>Código</th><th>Desconto</th><th>Vale para</th><th>Validade</th><th class="num">Usos</th><th>Situação</th><th></th></tr></thead><tbody>
    ${ls.map((c) => { const [st, cls] = situacaoCupom(c); const u = (c.usos || []).length;
      return `<tr class="click" data-act="cupomVer" data-id="${esc(c.id)}"><td><b>${esc(c.codigo)}</b>${c.descricao ? `<br><small class="muted">${esc(c.descricao)}</small>` : ""}</td><td>${esc(descCupom(c))}${c.minimo > 0 ? `<br><small class="muted">mínimo ${BRL(c.minimo)}</small>` : ""}</td>
        <td>${esc(APLICA_TXT[c.aplicaA] || "")}${c.soVista ? "<br><small class=\"muted\">só à vista</small>" : ""}</td><td>${c.inicio || c.fim ? `${c.inicio ? esc(fmtDate(c.inicio)) : "já"} até ${c.fim ? esc(fmtDate(c.fim)) : "sem fim"}` : "Sem prazo"}</td>
        <td class="num">${u}${c.limiteTotal > 0 ? ` de ${c.limiteTotal}` : ""}${c.aguardando ? `<br><small class="muted">+${c.aguardando} aguardando</small>` : ""}</td><td><span class="pill ${cls}">${st}</span></td>
        <td>${r.podeGerir ? `<button class="btn sm" data-act="cupomEditar" data-id="${esc(c.id)}">Editar</button>` : ""}</td></tr>`; }).join("")}
  </tbody></table></div>` : `<div class="empty"><b>Nenhum cupom ainda</b>${r.podeGerir ? "Crie o primeiro em “Novo cupom”." : "A administração cria os cupons."}</div>`}`;
}
// Oferta "cadastre-se e ganhe" do site: liga/desliga, regras e a lista dos cupons individuais.
function cardCadastro(cad, podeGerir) {
  const r = carregarCupons(); const h = today();
  const ls = (r?.cupons || []).filter((c) => c.origem === "cadastro").sort((a, b) => (b.criadoEm || "").localeCompare(a.criadoEm || ""));
  const usado = (c) => (c.usos || []).length > 0;
  const st = (c) => (usado(c) ? ["Usado", "realizado"] : c.ativo === false ? ["Pausado", "cancelado"] : c.fim && c.fim < h ? ["Vencido", "vencido"] : ["Não usado", "pendente"]);
  const n = (t) => ls.filter((c) => st(c)[0] === t).length; const LIM = 50;
  return `<div class="card" style="margin-bottom:14px"><div class="card-head"><h2>Cupom de cadastro</h2><span class="pill ${cad.ativo ? "realizado" : "cancelado"}">${cad.ativo ? "Ligado" : "Desligado"}</span></div>
    <p class="muted" style="margin:0 0 10px">Quem deixa nome e WhatsApp no site ganha um cupom individual de ${pctTxt(cad.pct)}, de um uso só, válido por ${cad.dias} dia${cad.dias === 1 ? "" : "s"}${cad.minimo > 0 ? `, em compras a partir de ${BRL(cad.minimo)}` : ""}. Vale também nos pacotes promocionais e não soma com o desconto progressivo. A pessoa entra em Leads com a mídia “Cadastro do site”.</p>
    ${podeGerir ? `<button class="btn" data-act="cadCupom">Alterar ou ${cad.ativo ? "desligar" : "ligar"}</button>` : ""}
    ${ls.length ? `<p style="margin:12px 0 8px"><b>${ls.length}</b> gerado${ls.length === 1 ? "" : "s"} · <b>${n("Usado")}</b> usado${n("Usado") === 1 ? "" : "s"} · <b>${n("Não usado")}</b> não usado${n("Não usado") === 1 ? "" : "s"} · <b>${n("Vencido")}</b> vencido${n("Vencido") === 1 ? "" : "s"}</p>
    <div class="tbl-wrap"><table><thead><tr><th>Código</th><th>Lead</th><th>Cadastro</th><th>Vale até</th><th>Situação</th></tr></thead><tbody>
      ${ls.slice(0, LIM).map((c) => { const [t, cls] = st(c); const l = S.leads.find((x) => x.id === c.leadId); return `<tr ${l ? `class="click" data-act="openLead" data-id="${esc(l.id)}"` : ""}><td><b>${esc(c.codigo)}</b></td><td>${esc(l?.nome || "—")}</td><td>${esc(new Date(c.criadoEm).toLocaleDateString("pt-BR"))}</td><td>${esc(fmtDate(c.fim))}</td><td><span class="pill ${cls}">${t}</span></td></tr>`; }).join("")}
    </tbody></table></div>${ls.length > LIM ? `<p class="muted">Mostrando os ${LIM} mais novos.</p>` : ""}` : ""}</div>`;
}
function cadCupomModal() {
  const cad = S._promos?.cadastro || {};
  openModal({
    title: "Cupom de cadastro",
    body: `<div class="checks"><label><input type="checkbox" name="ativo" ${cad.ativo ? "checked" : ""}> Ligado (a faixa e a janela de cadastro aparecem no site)</label></div>
    <div class="fgrid">
      ${fld("cc_pct", "Desconto (%)", `<input type="number" id="cc_pct" name="pct" value="${esc(cad.pct ?? 15)}" min="1" max="50" step="0.5" required>`)}
      ${fld("cc_min", "Compra mínima em R$ (0 = sem mínimo)", `<input type="number" id="cc_min" name="minimo" value="${esc(cad.minimo ?? 390)}" min="0" step="0.01" required>`)}
      ${fld("cc_dias", "Validade (dias)", `<input type="number" id="cc_dias" name="dias" value="${esc(cad.dias ?? 7)}" min="1" max="90" step="1" required>`)}
    </div>
    <p class="muted" style="font-size:.85rem">As mudanças valem para os próximos cadastros. Os cupons já entregues continuam com as regras que a pessoa viu.</p>`,
    onSubmit: async (fd, form) => {
      try { await api("PUT", "/api/promocoes/cadastro", { ativo: form.ativo.checked, pct: +fd.get("pct"), minimo: +fd.get("minimo"), dias: +fd.get("dias") }); toast("Cupom de cadastro salvo"); carregarPromos(true); return true; }
      catch (e) { toast(e.userMessage); return false; }
    },
  });
}
const cupomDe = (id) => (S._cupons?.cupons || []).find((c) => c.id === id);
function cupomModal(c) {
  const ed = !!c; c = c || { tipo: "pct", ativo: true, limitePorCliente: 1, aplicaA: "tudo" };
  const usado = ed && (c.usos || []).length > 0;
  openModal({
    title: ed ? `Cupom ${c.codigo}` : "Novo cupom",
    body: `<div class="fgrid">
      ${fld("cp_codigo", "Código que a cliente digita", `<div class="row" style="flex-wrap:nowrap"><input type="text" id="cp_codigo" name="codigo" value="${esc(c.codigo || "")}" maxlength="30" autocomplete="off" style="text-transform:uppercase" ${usado ? "readonly" : "required"}>${usado ? "" : `<button type="button" class="btn sm" data-act="cupomGerar">Gerar</button>`}</div>`)}
      ${fld("cp_desc", "Descrição interna (opcional)", `<input type="text" id="cp_desc" name="descricao" value="${esc(c.descricao || "")}" maxlength="200" placeholder="ex.: campanha de Natal no Instagram">`)}
    </div>
    <div class="fgrid">
      ${fld("cp_tipo", "Tipo de desconto", `<select id="cp_tipo" name="tipo">${opt("pct", "Porcentagem (%)", c.tipo !== "valor")}${opt("valor", "Valor fixo (R$)", c.tipo === "valor")}</select>`)}
      ${fld("cp_valor", "Desconto", `<input type="number" id="cp_valor" name="valor" value="${esc(c.valor ?? "")}" min="1" step="0.01" required>`)}
      ${fld("cp_max", "Teto do desconto em R$ (só %, 0 = sem teto)", `<input type="number" id="cp_max" name="descontoMax" value="${esc(c.descontoMax || 0)}" min="0" step="0.01">`)}
      ${fld("cp_min", "Compra mínima em R$ (0 = sem mínimo)", `<input type="number" id="cp_min" name="minimo" value="${esc(c.minimo || 0)}" min="0" step="0.01">`)}
    </div>
    <div class="fgrid">
      ${fld("cp_ini", "Vale a partir de", `<input type="date" id="cp_ini" name="inicio" value="${esc(c.inicio || "")}">`)}
      ${fld("cp_fim", "Vale até", `<input type="date" id="cp_fim" name="fim" value="${esc(c.fim || "")}">`)}
      ${fld("cp_lim", "Limite de usos no total (0 = sem limite)", `<input type="number" id="cp_lim" name="limiteTotal" value="${esc(c.limiteTotal || 0)}" min="0" step="1">`)}
      ${fld("cp_lcli", "Usos por CPF (0 = sem limite)", `<input type="number" id="cp_lcli" name="limitePorCliente" value="${esc(c.limitePorCliente ?? 1)}" min="0" step="1">`)}
    </div>
    <div class="fgrid">
      ${fld("cp_aplica", "Vale para", `<select id="cp_aplica" name="aplicaA">${Object.entries(APLICA_TXT).map(([k, l]) => opt(k, l, (c.aplicaA || "tudo") === k)).join("")}</select>`)}
    </div>
    <div class="checks"><label><input type="checkbox" name="soVista" ${c.soVista ? "checked" : ""}> Só para pagamento à vista (Pix ou cartão 1x)</label><label><input type="checkbox" name="ativo" ${c.ativo !== false ? "checked" : ""}> Cupom ativo (desmarque para pausar)</label><label><input type="checkbox" name="divulgar" ${c.divulgar ? "checked" : ""}> Mostrar no site (faixa no topo e dica no carrinho, com o código, o mínimo e o prazo)</label></div>
    <p class="muted" style="font-size:.85rem">O desconto nunca deixa a compra abaixo de R$ 1,00. Prefira códigos difíceis de adivinhar (use “Gerar”); depois de 8 códigos errados, o site bloqueia a pessoa por 15 minutos.</p>
    ${ed ? usosHtml(c) : ""}`,
    left: ed && !usado && !(c.aguardando) ? `<button type="button" class="btn danger" data-act="cupomApagar" data-id="${esc(c.id)}">Apagar</button>` : "",
    wide: true,
    onSubmit: async (fd, form) => {
      const o = {}; for (const el of form.elements) { if (!el.name) continue; o[el.name] = el.type === "checkbox" ? el.checked : el.value; }
      o.codigo = String(o.codigo || "").trim().toUpperCase();
      try { await api(ed ? "PUT" : "POST", ed ? `/api/cupons/${encodeURIComponent(c.id)}` : "/api/cupons", o); toast(ed ? "Cupom salvo" : "Cupom criado"); carregarCupons(true); return true; }
      catch (e) { toast(e.userMessage); return false; }
    },
  });
}
function usosHtml(c) {
  const us = [...(c.usos || [])].reverse();
  return `<div class="fsec"><h3>Quem usou (${us.length})</h3>${us.length ? `<div class="tbl-wrap"><table><thead><tr><th>Quando</th><th>Cliente</th><th class="num">Desconto</th><th class="num">Pagou</th></tr></thead><tbody>
    ${us.map((u) => `<tr${u.clienteId ? ` class="click" data-act="openCli" data-id="${esc(u.clienteId)}"` : ""}><td>${esc(quando(u.em))}</td><td>${esc(cli(u.clienteId)?.nome || u.nome || "")}</td><td class="num">${BRL(u.desconto || 0)}</td><td class="num">${BRL(u.total || 0)}</td></tr>`).join("")}
  </tbody></table></div>` : `<p class="muted">Ainda ninguém pagou com este cupom.</p>`}${c.aguardando ? `<p class="muted">${c.aguardando} compra${c.aguardando > 1 ? "s" : ""} aguardando pagamento com este cupom.</p>` : ""}</div>`;
}
function cupomVerModal(c) {
  openModal({ title: `Cupom ${c.codigo}`, submit: "", wide: true,
    body: `<dl class="dl"><div><dt>Desconto</dt><dd>${esc(descCupom(c))}</dd></div><div><dt>Vale para</dt><dd>${esc(APLICA_TXT[c.aplicaA] || "")}${c.soVista ? " · só à vista" : ""}</dd></div><div><dt>Validade</dt><dd>${c.inicio ? esc(fmtDate(c.inicio)) : "já"} até ${c.fim ? esc(fmtDate(c.fim)) : "sem fim"}</dd></div><div><dt>Limites</dt><dd>${c.limiteTotal > 0 ? `${c.limiteTotal} no total` : "sem limite total"} · ${c.limitePorCliente > 0 ? `${c.limitePorCliente} por CPF` : "sem limite por CPF"}</dd></div></dl>${usosHtml(c)}` });
}
Object.assign(A, {
  cupomNovo: () => cupomModal(null),
  cadCupom: () => cadCupomModal(),
  cupomEditar: (d, e) => { e?.stopPropagation?.(); const c = cupomDe(d.id); if (c) cupomModal(c); },
  cupomVer: (d) => { const c = cupomDe(d.id); if (!c) return; if (S._cupons.podeGerir) cupomModal(c); else cupomVerModal(c); },
  cupomGerar: async () => { try { const r = await api("GET", "/api/cupons/gerar"); const el = document.getElementById("cp_codigo"); if (el) el.value = r.codigo; } catch (e) { toast(e.userMessage); } },
  cupomApagar: async (d) => { if (!confirm("Apagar este cupom?")) return; try { await api("DELETE", `/api/cupons/${encodeURIComponent(d.id)}`, {}); toast("Cupom apagado"); closeModal(); carregarCupons(true); } catch (e) { toast(e.userMessage); } },
});

/* ---------- Promoções do site (Comercial → Promoções do site) ----------
   Desconto progressivo (mais de um pacote) e pacotes promocionais (combos). Tudo passa por /api/promocoes:
   o servidor confere quem pode alterar e recalcula os preços na hora da compra. */
function carregarPromos(forcar) {
  if (forcar) { S._promos = null; S._cPromos = false; }
  if (!S._promos && !S._cPromos) { S._cPromos = true; api("GET", "/api/promocoes").then((r) => { S._promos = r; render(); }).catch((e) => { S._promos = { erro: e.userMessage || "Não foi possível carregar as promoções." }; render(); }); }
  return S._promos;
}
const pacoteTab = (id) => (S.config.pacotesModelo || []).find((m) => m.id === id);
const pctTxt = (v) => `${String(v).replace(".", ",")}%`;
function situacaoCombo(c) {
  const h = today();
  if (c.ativo === false) return ["Pausado", "cancelado"];
  if (c.fim && c.fim < h) return ["Encerrado", "vencido"];
  if (c.inicio && c.inicio > h) return ["Agendado", "agendado"];
  if ((c.itens || []).some((id) => !pacoteTab(id))) return ["Pacote removido da tabela", "atencao"];
  return ["No site", "realizado"];
}
function viewPromocoes() {
  const r = carregarPromos();
  if (!r) return `<div class="empty">Carregando as promoções…</div>`;
  if (r.erro) return `<div class="note warn">${esc(r.erro)}</div>`;
  const pg = r.progressivo || {};
  const ls = [...(r.combos || [])].sort((a, b) => (b.criadoEm || "").localeCompare(a.criadoEm || ""));
  const q = (S.promoQ || "").trim().toLowerCase();
  const vis = q ? ls.filter((c) => (c.nome || "").toLowerCase().includes(q) || (c.descricao || "").toLowerCase().includes(q)) : ls;
  return `<div class="card" style="margin-bottom:14px"><div class="card-head"><h2>Desconto progressivo</h2><span class="pill ${pg.ativo && pg.pct > 0 ? "realizado" : "cancelado"}">${pg.ativo && pg.pct > 0 ? "Ligado" : "Desligado"}</span></div>
    <p class="muted" style="margin:0 0 10px">${pg.ativo && pg.pct > 0 ? `No site aparece: <b>“Leve ${pg.minPacotes} ou mais pacotes de ${pg.minSessoes} sessões e ganhe ${pctTxt(pg.pct)} de desconto”</b>. O desconto entra sozinho no carrinho, nos pacotes da tabela (os pacotes promocionais já têm preço especial).` : "Quando ligado, o site mostra o desconto para quem compra mais de um pacote de 10 sessões e aplica sozinho no carrinho."}</p>
    ${r.podeGerir ? `<button class="btn" data-act="promoProg">${pg.ativo ? "Alterar" : "Ligar desconto progressivo"}</button>` : ""}</div>
  ${r.cadastro ? cardCadastro(r.cadastro, r.podeGerir) : ""}
  <div class="card" style="margin-bottom:14px"><div class="card-head"><h2>Pacotes promocionais</h2><span>${ls.length}</span></div>
    <div class="row" style="margin-bottom:10px"><p class="muted grow" style="margin:0">Pacotes com preço especial, de um ou mais pacotes da tabela (combos), para datas especiais (Black Friday, fim de ano, Dia das Mães…). Aparecem na seção “Promoções” do site só dentro do período. Para deixar um pacote da tabela sempre em promoção, marque “Pacote promocional” em Configurações > Catálogo.</p>
      <input type="search" id="promoQ" placeholder="Buscar promoção" value="${esc(S.promoQ || "")}" style="max-width:200px">${r.podeGerir ? `<button class="btn primary" data-act="promoNovo">Novo pacote promocional</button>` : ""}</div>
    ${vis.length ? `<div class="tbl-wrap"><table><thead><tr><th>Promoção</th><th>Pacotes</th><th class="num">Preço</th><th>Período</th><th>Situação</th></tr></thead><tbody>
      ${vis.map((c) => { const [st, cls] = situacaoCombo(c);
        return `<tr class="${r.podeGerir ? "click" : ""}" ${r.podeGerir ? `data-act="promoEditar" data-id="${esc(c.id)}"` : ""}><td><b>${esc(c.nome)}</b>${c.selo ? ` <span class="pill">${esc(c.selo)}</span>` : ""}${c.descricao ? `<br><small class="muted">${esc(c.descricao)}</small>` : ""}</td>
          <td>${(c.itens || []).map((id) => esc(pacoteTab(id)?.nome || "Pacote removido")).join("<br>")}</td>
          <td class="num">${BRL(c.precoVista)}${c.maxParcelas > 1 ? `<br><small class="muted">ou ${c.maxParcelas}x (total ${BRL(c.precoPrazo || c.precoVista)})</small>` : ""}</td>
          <td>${c.inicio || c.fim ? `${c.inicio ? esc(fmtDate(c.inicio)) : "já"} até ${c.fim ? esc(fmtDate(c.fim)) : "sem fim"}` : "Sem prazo"}</td><td><span class="pill ${cls}">${st}</span></td></tr>`; }).join("")}
    </tbody></table></div>` : `<div class="empty">${q ? "Nenhuma promoção com esse nome." : `<b>Nenhum pacote promocional ainda</b>${r.podeGerir ? "Crie o primeiro em “Novo pacote promocional”." : "A administração cria as promoções."}`}</div>`}</div>
  <div class="card"><div class="card-head"><h2>Cupons do site</h2></div>${viewCupons()}</div>`;
}
function progModal() {
  const pg = S._promos?.progressivo || {};
  openModal({
    title: "Desconto progressivo",
    body: `<div class="checks"><label><input type="checkbox" name="ativo" ${pg.ativo ? "checked" : ""}> Ligado (aparece no site e entra no carrinho)</label></div>
    <div class="fgrid">
      ${fld("pg_pct", "Desconto (%)", `<input type="number" id="pg_pct" name="pct" value="${esc(pg.pct || "")}" min="1" max="50" step="0.5" placeholder="ex.: 10">`)}
      ${fld("pg_min", "A partir de quantos pacotes", `<input type="number" id="pg_min" name="minPacotes" value="${esc(pg.minPacotes || 2)}" min="2" max="10" step="1">`)}
      ${fld("pg_ses", "Pacotes com pelo menos (sessões)", `<input type="number" id="pg_ses" name="minSessoes" value="${esc(pg.minSessoes || 10)}" min="1" max="50" step="1">`)}
    </div>
    <p class="muted" style="font-size:.85rem">O desconto vale para cada pacote da tabela que tenha esse número de sessões, quando a cliente leva a quantidade mínima. Não soma com cupom nem com pacote promocional.</p>`,
    onSubmit: async (fd, form) => {
      try { await api("PUT", "/api/promocoes/progressivo", { ativo: form.ativo.checked, pct: +fd.get("pct") || 0, minPacotes: +fd.get("minPacotes") || 2, minSessoes: +fd.get("minSessoes") || 10 }); toast("Desconto progressivo salvo"); carregarPromos(true); return true; }
      catch (e) { toast(e.userMessage); return false; }
    },
  });
}
function comboModal(c) {
  const ed = !!c; c = c || { ativo: true, itens: [], maxParcelas: 10 };
  const mods = (S.config.pacotesModelo || []).filter((m) => !m.vitalicio);
  openModal({
    title: ed ? c.nome : "Novo pacote promocional", wide: true,
    body: `<div class="fgrid">
      ${fld("cb_nome", "Nome no site *", `<input type="text" id="cb_nome" name="nome" value="${esc(c.nome || "")}" maxlength="80" required placeholder="ex.: Combo Black Friday">`)}
      ${fld("cb_selo", "Selo (opcional)", `<input type="text" id="cb_selo" name="selo" value="${esc(c.selo || "")}" maxlength="30" placeholder="ex.: Black Friday">`)}
    </div>
    ${fld("cb_desc", "Frase curta (opcional)", `<input type="text" id="cb_desc" name="descricao" value="${esc(c.descricao || "")}" maxlength="200" placeholder="ex.: Axilas + virilha com o melhor preço do ano">`)}
    <div class="field"><span class="flabel">Pacotes da promoção * (1 pacote com preço especial, ou 2 ou mais formando um combo)</span><input type="search" id="cb_busca" placeholder="Buscar pacote" style="margin-bottom:6px">
      <div class="cb-lista" style="max-height:220px;overflow:auto;border:1px solid var(--line);border-radius:8px;padding:6px 10px">${mods.map((m) => `<label class="cb-it" data-nome="${esc((m.nome || "").toLowerCase())}" style="display:flex;gap:8px;align-items:center;padding:3px 0"><input type="checkbox" name="itens" value="${esc(m.id)}" ${(c.itens || []).includes(m.id) ? "checked" : ""}> <span class="grow">${esc(m.nome)}</span><small class="muted">${BRL(m.precoVista)}</small></label>`).join("") || `<span class="muted">Cadastre os pacotes em Configurações → Catálogo.</span>`}</div></div>
    <div class="fgrid">
      ${fld("cb_v", "Preço à vista (R$) *", `<input type="number" id="cb_v" name="precoVista" value="${esc(c.precoVista ?? "")}" min="1" step="0.01" required>`)}
      ${fld("cb_p", "Preço parcelado (R$)", `<input type="number" id="cb_p" name="precoPrazo" value="${esc(c.precoPrazo ?? "")}" min="1" step="0.01" placeholder="igual ao à vista">`)}
      ${fld("cb_x", "Parcelas (até)", `<input type="number" id="cb_x" name="maxParcelas" value="${esc(c.maxParcelas || 1)}" min="1" max="24" step="1">`)}
    </div>
    <div class="fgrid">
      ${fld("cb_ini", "No site a partir de", `<input type="date" id="cb_ini" name="inicio" value="${esc(c.inicio || "")}">`)}
      ${fld("cb_fim", "No site até", `<input type="date" id="cb_fim" name="fim" value="${esc(c.fim || "")}">`)}
    </div>
    <div class="checks"><label><input type="checkbox" name="ativo" ${c.ativo !== false ? "checked" : ""}> Ativo (desmarque para pausar)</label></div>
    <p class="muted" id="cb_sum" style="font-size:.85rem"></p>`,
    left: ed ? `<button type="button" class="btn danger" data-act="promoApagar" data-id="${esc(c.id)}">Apagar</button>` : "",
    onOpen: (form) => {
      const upd = () => { const ids = [...form.querySelectorAll("[name=itens]:checked")].map((x) => x.value); const sep = ids.reduce((t, id) => t + (+pacoteTab(id)?.precoVista || 0), 0); const v = +form.precoVista.value || 0;
        $("#cb_sum").textContent = ids.length ? `Separados, à vista: ${BRL(sep)}.${v && sep > v ? ` No combo a cliente economiza ${BRL(sep - v)} (${Math.round((1 - v / sep) * 100)}%).` : ""} Na venda, cada pacote vira um pacote da cliente, com o preço do combo repartido.` : ""; };
      form.addEventListener("input", (e) => { if (e.target.id === "cb_busca") { const q = e.target.value.trim().toLowerCase(); form.querySelectorAll(".cb-it").forEach((l) => { l.hidden = q && !l.dataset.nome.includes(q); }); } upd(); });
      form.addEventListener("change", upd); upd();
    },
    onSubmit: async (fd, form) => {
      const o = { nome: fd.get("nome"), selo: fd.get("selo"), descricao: fd.get("descricao"), itens: fd.getAll("itens"), precoVista: +fd.get("precoVista") || 0, precoPrazo: +fd.get("precoPrazo") || 0, maxParcelas: +fd.get("maxParcelas") || 1, inicio: fd.get("inicio"), fim: fd.get("fim"), ativo: form.ativo.checked };
      try { await api(ed ? "PUT" : "POST", ed ? `/api/promocoes/${encodeURIComponent(c.id)}` : "/api/promocoes", o); toast(ed ? "Promoção salva" : "Pacote promocional criado"); carregarPromos(true); return true; }
      catch (e) { toast(e.userMessage); return false; }
    },
  });
}
Object.assign(A, {
  promoProg: () => progModal(),
  promoNovo: () => comboModal(null),
  promoEditar: (d) => { const c = (S._promos?.combos || []).find((x) => x.id === d.id); if (c) comboModal(c); },
  promoApagar: async (d) => { if (!confirm("Apagar este pacote promocional? As vendas já feitas não mudam.")) return; try { await api("DELETE", `/api/promocoes/${encodeURIComponent(d.id)}`, {}); toast("Promoção apagada"); closeModal(); carregarPromos(true); } catch (e) { toast(e.userMessage); } },
});

return { viewMissoes, cardPainel, cardGoogle, badge, contaExtras, viewConciliacao, cardsIntegracoes, botaoMaquininha, viewCupons, viewPromocoes };
};
