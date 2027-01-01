/* Central de avisos (pedido do Lucas, 01/01/2027): o sininho, a lista de pendentes e resolvidos e o toque que
   abre o item de cada aviso. O aviso só sai das pendentes quando a pessoa marca como resolvido.
   Carregado antes de app.js; o app chama window.SLAvisos(ctx). */
"use strict";
window.SLAvisos = function (X) {
  const { S, A, esc, toast, render, pode, papelReal, closeModal, modalSujo, nomeTela, moduloDaTela } = X;
  let lista = null, falhou = false, toque = null;

  // O que cada item abre: [coleção que precisa estar carregada, permissão que o perfil precisa ter, como abrir].
  const ITENS = {
    missao: ["missoes", "painel", (id) => A.missVer({ id })],
    agendamento: ["ags", "agenda", (id) => A.openAg({ id })],
    venda: ["vendas", "pacotes", (id) => A.openVenda({ id })],
    vale: ["vales", "pacotes", (id) => A.valeAbrir({ id })],
    lead: ["leads", "comercial", (id) => A.openLead({ id })],
    pedido: ["pedDir", "config", (id) => A.pedDirVer({ id })],
    conversa: ["conversas", "comercial", (id) => { ir("conversas"); A.cvAbrir({ id }); }],
  };
  const TELAS = {
    stone: [null, "financeiro", () => { A.finTab({ t: "contas" }); ir("financeiro"); }],
    agentes: [null, "config", () => A.cfgGo({ t: "agentes" }), true],
    usuarios: [null, "config", () => A.cfgGo({ t: "equipe" }), true],
    conta: [null, "painel", () => A.conta()],
  };
  const regra = (a) => (a.item ? (a.item.tipo === "tela" ? TELAS[a.item.id] : ITENS[a.item.tipo]) : null) || null;

  function ir(tela) { if (location.hash !== "#" + tela) location.hash = tela; }

  function quando(iso) {
    const d = new Date(iso), hora = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
    const dia = (x) => x.toDateString(), ontem = new Date(Date.now() - 864e5);
    return `${dia(d) === dia(new Date()) ? "Hoje" : dia(d) === dia(ontem) ? "Ontem" : d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}, ${hora}`;
  }

  async function carregar() {
    try { lista = (await SL.api("GET", "/api/avisos")).avisos; falhou = false; } catch (e) { falhou = true; }
    render();
  }

  async function marcar(a, muda) {
    const antes = { lido: a.lido, resolvido: a.resolvido };
    Object.assign(a, muda, muda.resolvido ? { lido: true } : {});
    render();
    try { await SL.api("POST", `/api/avisos/${a.id}`, muda); }
    catch (e) { Object.assign(a, antes); render(); toast(e.userMessage || "Não foi possível salvar. Tente de novo."); }
  }

  // Abre o item do aviso. Sem item (ou se ele sumiu, ou o perfil não abre), mostra o próprio aviso na central:
  // a pessoa sempre vê do que se tratava.
  function abrir(a) {
    if (modalSujo()) { toast("Salve ou feche a janela aberta antes. O aviso fica guardado em Avisos."); return; }
    const r = regra(a);
    if (r && r[0] && !S.loaded[r[0]]) { toque = a.id; return; } // dados ainda chegando: tenta no próximo desenho
    if (location.hash.startsWith("#avisos/")) history.replaceState(null, "", "#avisos");
    closeModal(); S.jan = null; S.faixa = null;
    if (!a.lido) marcar(a, { lido: true });
    const some = r && r[0] && !(S[r[0]] || []).some((x) => x.id === a.item.id);
    if (!r || some || !pode(r[1]) || (r[3] && papelReal() !== "admin")) {
      S.avFoco = { id: a.id, sumiu: !!a.item }; ir("avisos"); render(); window.scrollTo(0, 0); return;
    }
    r[2](a.item.id);
    lembrar(() => lembreteDoAviso(a.id));
    render();
  }

  // Guarda o lembrete para a janela ou a tela que acabou de abrir. html(emJanela) é refeito a cada desenho.
  function lembrar(html) {
    const onde = document.getElementById("mform") ? "modal" : document.getElementById("janOvl") || S.jan ? "jan" : location.hash.slice(1);
    S.faixa = { html, onde };
  }

  function lembreteDoAviso(id) {
    const a = (lista || []).find((x) => x.id === id);
    return !a || a.resolvido ? "" : `<div class="note info av-faixa" role="status"><span><b>Aviso · ${esc(quando(a.em))}</b>${esc(a.titulo)}${a.corpo ? `: ${esc(a.corpo)}` : ""}</span><button type="button" class="btn sm primary" data-act="avisoResolver" data-id="${esc(a.id)}">Marcar como resolvido</button></div>`;
  }

  // Lembrete (do aviso ou da missão) no alto da janela ou da tela aberta.
  function faixa() {
    const f = S.faixa; if (!f) return;
    const alvo = f.onde === "modal" ? document.querySelector("#modalRoot .modal-b") : f.onde === "jan" ? document.querySelector("#janRoot .modal-b") : S.view === f.onde ? document.getElementById("main") : null;
    if (!alvo) return;
    const novo = document.createElement("template"); novo.innerHTML = f.html(f.onde === "modal" || f.onde === "jan");
    const velho = alvo.querySelector(".av-faixa"), el = novo.content.firstElementChild;
    if (!el) velho?.remove();
    else if (!velho) alvo.prepend(el);
    else if (velho.outerHTML !== el.outerHTML) velho.replaceWith(el);
  }

  function depoisDoRender() {
    if (toque && lista) {
      const a = lista.find((x) => x.id === toque);
      const r = a && regra(a);
      if (!a) { toque = null; if (location.hash.startsWith("#avisos/")) history.replaceState(null, "", "#avisos"); setTimeout(() => toast("Este aviso não está no seu histórico")); }
      else if (!r || !r[0] || S.loaded[r[0]]) { toque = null; setTimeout(() => abrir(a)); }
    }
    faixa();
  }

  function sino() {
    const b = document.getElementById("sino"); if (!b) return;
    b.hidden = !S.me;
    b.classList.toggle("on", S.view === "avisos");
    const n = (lista || []).filter((a) => !a.lido).length, c = b.querySelector(".badge");
    c.hidden = !n; c.textContent = n > 99 ? "99+" : String(n);
    b.setAttribute("aria-label", n ? `Avisos: ${n} não lido${n === 1 ? "" : "s"}` : "Avisos");
  }

  const botaoIr = (a) => {
    const tela = String(a.url || "").split("#")[1];
    return tela && nomeTela(tela) && pode(moduloDaTela(tela)) ? `<a class="btn" href="#${esc(tela)}">Ir para ${esc(nomeTela(tela))}</a>` : "";
  };
  const linha = (a) => `<div class="li av-li${a.lido ? "" : " novo"}">
      <button type="button" class="av-abrir" data-act="avisoAbrir" data-id="${esc(a.id)}"><span class="av-t"><b>${esc(a.titulo)}</b>${a.lido ? "" : `<span class="so-leitor">não lido</span>`}<small>${esc(quando(a.em))}</small></span>${a.corpo ? `<span class="av-c">${esc(a.corpo)}</span>` : ""}</button>
      <button type="button" class="btn sm" data-act="${a.resolvido ? "avisoReabrir" : "avisoResolver"}" data-id="${esc(a.id)}">${a.resolvido ? "Reabrir" : "Marcar como resolvido"}</button></div>`;

  function view() {
    const cab = `<div class="page-head"><div><h1>Avisos</h1><p>O que o sistema avisou você nos últimos 90 dias. Um aviso só sai das pendentes quando você marca como resolvido.</p></div></div>`;
    if (!lista) return cab + (falhou ? `<div class="card empty"><b>Não foi possível carregar os avisos</b><button type="button" class="btn" data-act="avisoTentar">Tentar de novo</button></div>` : `<div class="empty">Carregando…</div>`);
    const aba = S.avAba === "res" ? "res" : "pend";
    const pend = lista.filter((a) => !a.resolvido), res = lista.filter((a) => a.resolvido);
    const l = aba === "res" ? res : pend;
    const foco = S.avFoco && lista.find((a) => a.id === S.avFoco.id);
    const destaque = foco ? `<div class="card av-foco"><h2>${esc(foco.titulo)}</h2><p>${esc(foco.corpo)}</p><small>${esc(quando(foco.em))}</small>
        ${S.avFoco.sumiu ? `<div class="note warn">O item deste aviso não está mais disponível: foi apagado ou o seu perfil não abre essa tela.</div>` : ""}
        <div class="row">${botaoIr(foco)}<button type="button" class="btn primary" data-act="${foco.resolvido ? "avisoReabrir" : "avisoResolver"}" data-id="${esc(foco.id)}">${foco.resolvido ? "Reabrir" : "Marcar como resolvido"}</button></div></div>` : "";
    return `${cab}${destaque}<div class="tabs" role="tablist">${[["pend", "Pendentes", pend.length], ["res", "Resolvidos", res.length]].map(([k, t, n]) => `<button type="button" role="tab" aria-selected="${aba === k}" class="${aba === k ? "on" : ""}" data-act="avisoAba" data-k="${k}">${t} (${n})</button>`).join("")}</div>
      ${l.length ? `<div class="card"><div class="list">${l.sort((x, y) => y.em.localeCompare(x.em)).map(linha).join("")}</div></div>` : `<div class="card empty"><b>${aba === "res" ? "Nenhum aviso resolvido ainda" : "Nada pendente"}</b>${aba === "res" ? "O que você marcar como resolvido fica aqui por 90 dias." : "Quando o sistema avisar você de algo, o aviso fica aqui."}</div>`}`;
  }

  const um = (d) => (lista || []).find((a) => a.id === d.id);
  Object.assign(A, {
    avisoAbrir: (d) => { const a = um(d); if (a) abrir(a); },
    avisoResolver: (d) => { const a = um(d); if (!a) return; if (S.avFoco?.id === a.id) S.avFoco = null; S.faixa = null; document.querySelectorAll(".av-faixa").forEach((e) => e.remove()); marcar(a, { resolvido: true }).then(() => { if (a.resolvido) toast("Aviso resolvido"); }); },
    avisoReabrir: (d) => { const a = um(d); if (a) marcar(a, { resolvido: false }); },
    avisoAba: (d) => { S.avAba = d.k; render(); },
    avisoTentar: () => carregar(),
  });

  // Aviso novo com o sistema aberto, ou a pessoa voltando para a aba: atualiza o número do sininho.
  window.addEventListener("sl-aviso", () => { if (S.me) carregar(); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden && S.me) carregar(); });
  // Toque na notificação quando o navegador não deixa o service worker trocar o endereço sozinho.
  navigator.serviceWorker?.addEventListener("message", (e) => { if (e.data?.sl === "abrir") location.hash = String(e.data.url || "").split("#")[1] || "avisos"; });

  return {
    view, sino, carregar, depoisDoRender, lembrar,
    // Toque numa notificação (#avisos/123).
    tocar(id) { toque = id; if (S.me) carregar(); },
    // A janela que o aviso abriu foi fechada: o lembrete vai junto.
    fecharFaixa(onde) { if (S.faixa && S.faixa.onde === onde) S.faixa = null; },
    sairDe(tela) { if (tela !== "avisos") S.avFoco = null; if (S.faixa && !["modal", "jan"].includes(S.faixa.onde) && S.faixa.onde !== tela) S.faixa = null; },
  };
};
