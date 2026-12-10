/* Site ao vivo (Relatórios → Site ao vivo): quem está navegando no site agora e em que passo da compra está.
   Os dados vêm do servidor (só na memória dele, sem nome, sem IP) pela ligação ao vivo do sistema.
   Carregado antes de app.js; o app chama SLVivo.html() para desenhar e SLVivo.abrir() ao entrar na tela. */
"use strict";
window.SLVivo = (() => {
  const S = { visitas: new Map(), carregado: false, erro: "", hoje: null, feed: [], avisar: true, desde: Date.now() };
  try { S.avisar = localStorage.getItem("sl_vivo_avisar") !== "nao"; } catch (e) { /* sem armazenamento */ }
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const ATIVO_MS = 5 * 60e3; // sem ação há mais que isso = "parou"
  const SECAO = { pacotes: "Pacotes", promocoes: "Promoções", areas: "Sessão avulsa", como: "Como funciona", duvidas: "Dúvidas", contato: "Contato", cliente: "Já sou cliente" };
  const PAGINA = { inicio: "Chegou ao site", conteudo: "Chegou por uma página do Google", legal: "Abriu termos/políticas", pedido: "Abriu a página do pedido", outra: "Página não encontrada" };
  const PEDIDO = { pago: "Pagamento aprovado", aguardando: "Voltou: aguardando pagamento", expirado: "Voltou: prazo do pedido terminou" };
  const ORIGEM = { instagram: "Instagram", facebook: "Facebook", google: "Google", google_ads: "Google Ads", direto: "direto", outros: "outro site" };
  const ETAPA = { carrinho: 1, dados: 2, horario: 3, revisao: 3, confirmar: 4, ajuda: 4, pagamento: 5 };

  function rotulo(p) {
    switch (p.p) {
      case "entrou": return PAGINA[p.item] || "Chegou ao site";
      case "secao": return SECAO[p.item] || "Seção";
      case "add": return `+ ${p.item}`;
      case "rm": return `− ${p.item}`;
      case "carrinho": return "Abriu o carrinho";
      case "dados": return "Seus dados";
      case "horario": return "Escolhendo horário";
      case "revisao": return "Revisar e pagar";
      case "confirmar": return "Tudo certo para pagar?";
      case "ajuda": return "Pediu ajuda no WhatsApp";
      case "whatsapp": return "Clicou no WhatsApp";
      case "pagamento": return "Foi para o pagamento";
      case "pedido": return PEDIDO[p.item] || "Página do pedido";
      case "saiu": return "Saiu do site";
      default: return p.p;
    }
  }
  const hora = (t) => new Date(t).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  const ha = (t) => { const m = Math.floor((Date.now() - t) / 60e3); return m < 1 ? "agora" : m === 1 ? "há 1 min" : `há ${m} min`; };
  // Maior etapa da compra a que a visita chegou.
  const etapa = (v) => v.passos.reduce((m, p) => Math.max(m, ETAPA[p.p] || 0), 0);
  const pagou = (v) => v.passos.some((p) => p.p === "pedido" && p.item === "pago");

  function situacao(v) {
    const ult = [...v.passos].reverse().find((p) => p.p !== "saiu") || v.passos[0];
    if (pagou(v)) return ["Comprou", "realizado"];
    if (ult && ult.p === "pagamento") return ["No pagamento", "pago"];
    if (v.saiu) return [etapa(v) >= 2 ? `Saiu em “${rotulo(ult)}”` : "Saiu", etapa(v) >= 2 ? "vencido" : "cancelado"];
    if (Date.now() - v.ultimo > ATIVO_MS) return [`Parou em “${rotulo(ult)}”`, "atencao"];
    if (etapa(v) >= 2) return ["Comprando agora", "andamento"];
    return ["Navegando", "agendado"];
  }
  const ativa = (v) => !v.saiu && Date.now() - v.ultimo <= ATIVO_MS;

  function aplicar(d) {
    if (!d) return;
    if (d.tipo === "fim") { S.visitas.delete(d.n); return; }
    const v = d.visita; if (!v || typeof v.n !== "number") return;
    const antes = S.visitas.get(v.n);
    S.visitas.set(v.n, v);
    if (!S.carregado) return;
    const ult = v.passos[v.passos.length - 1];
    if (ult && (!antes || antes.passos.length !== v.passos.length || antes.saiu !== v.saiu)) {
      S.feed.unshift({ em: ult.em, n: v.n, txt: rotulo(ult), p: ult.p });
      S.feed.length = Math.min(S.feed.length, 40);
      if (["entrou", "pagamento", "pedido"].includes(ult.p)) hojeDepois();
      if (S.avisar && ult.p === "pagamento") avisar(`Visita ${v.n} foi para o pagamento`);
      if (S.avisar && ult.p === "pedido" && ult.item === "pago") avisar(`Visita ${v.n}: pagamento aprovado`);
    }
  }
  function avisar(msg) {
    let t = document.querySelector(".toast");
    if (!t) { t = document.createElement("div"); t.className = "toast"; t.setAttribute("role", "status"); document.body.appendChild(t); }
    t.innerHTML = `<b>Site ao vivo</b><br>${esc(msg)}`;
    clearTimeout(window._slAvisoT); window._slAvisoT = setTimeout(() => t.remove(), 6000);
  }

  let tDesenho = 0;
  function redesenhar() {
    if (tDesenho) return;
    tDesenho = setTimeout(() => { tDesenho = 0; const box = document.getElementById("vivoBox"); if (box) box.innerHTML = corpo(); }, 400);
  }
  window.addEventListener("sl-site-vivo", (e) => { aplicar(e.detail); redesenhar(); });
  setInterval(() => { if (document.getElementById("vivoBox") && !document.hidden) redesenhar(); }, 30e3);

  async function abrir() {
    S.ultimaCarga = Date.now();
    try {
      const r = await SL.api("GET", "/api/site-ao-vivo");
      S.visitas = new Map(r.visitas.map((v) => [v.n, v]));
      if (!S.carregado) {
        S.feed = r.visitas.flatMap((v) => v.passos.map((p) => ({ em: p.em, n: v.n, txt: rotulo(p), p: p.p }))).sort((a, b) => b.em - a.em).slice(0, 40);
      }
      S.carregado = true; S.erro = "";
    } catch (e) { S.erro = e.userMessage || "Não foi possível carregar o movimento do site."; }
    await carregarHoje();
    redesenhar();
  }
  // Números do dia (acessos e pedidos): recarrega quando chega visita nova ou alguém vai pagar.
  async function carregarHoje() {
    const hoje = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
    try { const m = await SL.api("GET", `/api/metricas-site?de=${hoje}&ate=${hoje}`); S.hoje = m.totais; } catch (e) { /* mantém o último */ }
  }
  let tHoje = 0;
  const hojeDepois = () => { if (!tHoje) tHoje = setTimeout(async () => { tHoje = 0; if (document.getElementById("vivoBox")) { await carregarHoje(); redesenhar(); } }, 5000); };

  function corpo() {
    if (S.erro) return `<div class="banner note bad">${esc(S.erro)}</div>`;
    if (!S.carregado) return `<div class="empty">Carregando o movimento do site…</div>`;
    const vs = [...S.visitas.values()].sort((a, b) => (ativa(b) - ativa(a)) || b.ultimo - a.ultimo);
    const ag = vs.filter(ativa);
    const n = (f) => ag.filter(f).length;
    const H = S.hoje || {};
    const k = (l, v, s, cls) => `<div class="kpi${cls ? " " + cls : ""}"><label>${l}</label><b>${v}</b>${s ? `<small>${s}</small>` : ""}</div>`;
    const ult = (v) => [...v.passos].reverse().find((p) => p.p !== "saiu");
    const kpis = `<div class="kpis vivo-kpis">
      ${k("Agora no site", ag.length, "ativas nos últimos 5 min", "vivo-destaque")}
      ${k("No carrinho", n((v) => etapa(v) === 1), "")}
      ${k("Em “Seus dados”", n((v) => etapa(v) >= 2 && etapa(v) < 5), "até “Tudo certo para pagar?”")}
      ${k("No pagamento", n((v) => ult(v)?.p === "pagamento"), "")}
      ${k("Acessos hoje", H.acesso ?? "—", "")}
      ${k("Pedidos hoje", H.criados ?? "—", H.pagos != null ? `${H.pagos} pago${H.pagos === 1 ? "" : "s"}` : "")}
    </div>`;
    const cartao = (v) => {
      const [txt, cls] = situacao(v);
      const ps = v.passos.filter((p) => p.p !== "saiu");
      const mostrar = ps.slice(-12);
      return `<div class="vivo-vis${ativa(v) ? "" : " parada"}">
        <div class="vivo-top"><b>Visita ${v.n}</b><span class="muted">${esc(v.aparelho)} · ${v.origem === "direto" ? "direto" : `veio do ${esc(ORIGEM[v.origem] || v.origem)}`} · chegou ${hora(v.inicio)} · ${ha(v.ultimo)}</span><span class="pill ${cls}">${esc(txt)}</span></div>
        <ol class="vivo-passos">${ps.length > mostrar.length ? `<li class="mais">+${ps.length - mostrar.length}</li>` : ""}${mostrar.map((p, i) => `<li class="${i === mostrar.length - 1 ? "agora" : ""}${p.p === "add" ? " add" : ""}" title="${hora(p.em)}">${esc(rotulo(p))}</li>`).join("")}</ol>
      </div>`;
    };
    const lista = vs.length ? vs.map(cartao).join("") : `<div class="empty">Ninguém no site agora. As visitas aparecem aqui na hora em que chegam.</div>`;
    const feed = S.feed.length ? `<ul class="vivo-feed">${S.feed.slice(0, 25).map((f) => `<li><time>${hora(f.em)}</time><span>Visita ${f.n}: ${esc(f.txt)}</span></li>`).join("")}</ul>` : `<p class="muted">Nada ainda.</p>`;
    return `${kpis}
      <div class="vivo-grade">
        <section><h3>Quem está no site</h3>${lista}</section>
        <section><h3>Últimos acontecimentos</h3>${feed}</section>
      </div>`;
  }

  function html() {
    // Primeira vez, ou voltou à tela depois de 1 min: busca a lista inteira (pega o que passou sem ligação).
    if (!S.ultimaCarga || Date.now() - S.ultimaCarga > 60e3) { S.ultimaCarga = Date.now(); setTimeout(abrir, 0); }
    return `<div class="card"><div class="card-head"><h2>Site ao vivo</h2><span class="vivo-on"><i></i>Atualiza sozinho</span>
        <label class="vivo-chk"><input type="checkbox" id="vivoAvisar" ${S.avisar ? "checked" : ""}> Avisar quando alguém for para o pagamento</label></div>
      <div id="vivoBox">${corpo()}</div>
      <p class="muted vivo-nota">Cada visita é um código aleatório da aba do navegador: não mostra nome, telefone nem IP, e some 30 minutos depois da última ação. Quem preencheu “Seus dados” e não pagou continua virando lead de carrinho abandonado, como antes. Quem pediu para não aparecer (ou usa o sinal de privacidade do navegador) não entra aqui. Ao atualizar o sistema, a lista recomeça vazia.</p></div>`;
  }
  document.addEventListener("change", (e) => {
    if (e.target.id !== "vivoAvisar") return;
    S.avisar = e.target.checked;
    try { localStorage.setItem("sl_vivo_avisar", S.avisar ? "sim" : "nao"); } catch (er) { /* sem armazenamento */ }
  });

  return { html, abrir, _estado: S, _rotulo: rotulo, _situacao: situacao };
})();
