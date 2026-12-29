// Site da clínica: vitrine, carrinho, compra com pagamento online e agendamento pelo WhatsApp
// (o agendamento online só aparece se for ligado em Configurações > Site).
(() => {
  "use strict";
  const $ = (s, el = document) => el.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const BRL = (n) => (Number(n) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const nSessoes = (n) => `${n} ${n === 1 ? "sessão" : "sessões"}`;
  // Nos textos de economia e comparação, valor redondo vai sem os centavos ("R$ 300").
  const BRLc = (n) => (Number.isInteger(Number(n)) ? `R$ ${Number(n).toLocaleString("pt-BR")}` : BRL(n));
  const DIAS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
  const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
  const fmtData = (ymd) => { const [a, m, d] = ymd.split("-").map(Number); const dt = new Date(a, m - 1, d); return `${DIAS[dt.getDay()].toLowerCase()}, ${d} de ${MESES[m - 1]}`; };
  const soDig = (s) => String(s || "").replace(/\D/g, "");
  // Campanha do link (utm_source, utm_campaign…): guardada na visita e enviada junto com a compra.
  const UTM_K = ["source", "medium", "campaign", "content"];
  // Só fica guardada no navegador (sessionStorage) se a visitante aceitar a medição no aviso de cookies.
  let utmVisita = {};
  try { const q = new URLSearchParams(location.search); UTM_K.forEach((k) => { const v = q.get("utm_" + k); if (v) utmVisita[k] = v.slice(0, 80); }); if (!utmVisita.source && q.get("fbclid")) utmVisita.source = "facebook/instagram"; if (!utmVisita.source && q.get("gclid")) utmVisita.source = "google ads"; } catch (e) { /* segue */ }
  const lerUtm = () => { if (Object.keys(utmVisita).length) return utmVisita; if (!consentiu()) return {}; try { return JSON.parse(sessionStorage.getItem("sl_utm") || "{}"); } catch (e) { return {}; } };

  // ---------- Aviso de cookies (LGPD) ----------
  // "essenciais": carrinho e dados do formulário no próprio navegador (sem eles a compra não funciona).
  // "medicao": campanha de origem, Meta Pixel e Google Analytics (só se configurados). Nada disso roda antes do "Aceitar".
  const LS_COOKIES = "sl_cookies";
  const lerEscolha = () => { try { return JSON.parse(localStorage.getItem(LS_COOKIES) || "null"); } catch (e) { return null; } };
  const consentiu = () => lerEscolha()?.medicao === true;
  function guardarEscolha(medicao) {
    const antes = consentiu();
    try { localStorage.setItem(LS_COOKIES, JSON.stringify({ medicao, em: new Date().toISOString(), versao: C?.legal?.versao || "" })); } catch (e) { /* sem armazenamento */ }
    if (!medicao) { try { sessionStorage.removeItem("sl_utm"); } catch (e) { /* ignore */ } }
    $("#avisoCookies").hidden = true;
    if (antes && !medicao) { location.reload(); return; } // scripts já carregados só saem recarregando a página
    if (medicao) iniciarMedicao();
  }
  function avisoCookies(forcar) {
    const el = $("#avisoCookies"); if (!el) return;
    if (!forcar && lerEscolha()) return;
    el.innerHTML = `<div class="secao"><p><b>Cookies e privacidade.</b> Usamos só o armazenamento essencial para o carrinho e a compra funcionarem. Com a sua permissão, usamos também cookies de medição para saber de onde vêm as visitas${(() => { const q = [C?.medicao?.metaPixelId && "Meta", (C?.medicao?.googleAnalyticsId || C?.medicao?.gtmId) && "Google"].filter(Boolean); return q.length ? ` e melhorar nossos anúncios (${q.join(" e ")})` : ""; })()}. <a href="/cookies">Saiba mais</a>.</p>
      <div class="acoes-cookies"><button type="button" class="btn pequeno" data-cookies="nao">Só os essenciais</button><button type="button" class="btn pequeno primario" data-cookies="sim">Aceitar</button></div></div>`;
    el.hidden = false;
    if (forcar) setTimeout(() => el.querySelector("button")?.focus(), 30);
  }
  let medicaoIniciada = false;
  function carregarScript(src) { const sc = document.createElement("script"); sc.async = true; sc.src = src; document.head.appendChild(sc); }
  function iniciarMedicao() {
    if (medicaoIniciada || !consentiu() || !C) return; medicaoIniciada = true;
    if (Object.keys(utmVisita).length) { try { sessionStorage.setItem("sl_utm", JSON.stringify(utmVisita)); } catch (e) { /* ignore */ } }
    const m = C.medicao || {};
    if (m.metaPixelId) {
      const f = window.fbq = function () { f.callMethod ? f.callMethod.apply(f, arguments) : f.queue.push(arguments); };
      if (!window._fbq) window._fbq = f; f.push = f; f.loaded = true; f.version = "2.0"; f.queue = [];
      carregarScript("https://connect.facebook.net/en_US/fbevents.js");
      window.fbq("init", m.metaPixelId); window.fbq("track", "PageView");
    }
    if (m.gtmId) {
      // Google Tag Manager (snippet oficial): só entra depois do "Aceitar" nos cookies.
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
      carregarScript(`https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(m.gtmId)}`);
    }
    if (m.googleAnalyticsId) {
      window.dataLayer = window.dataLayer || [];
      window.gtag = function () { window.dataLayer.push(arguments); };
      carregarScript(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(m.googleAnalyticsId)}`);
      window.gtag("js", new Date()); window.gtag("config", m.googleAnalyticsId, { anonymize_ip: true });
    }
  }
  // Evento de medição (só se a visitante aceitou e o script está ligado).
  // Contador próprio: só manda o nome do evento e a origem (Instagram, Google, direto…). Sem cookie, sem IP e sem identificar ninguém.
  const origemAnon = () => {
    try {
      const q = new URLSearchParams(location.search); const s = (q.get("utm_source") || "").toLowerCase();
      if (q.get("gclid")) return "google_ads";
      if (/instagram|^ig$/.test(s)) return "instagram"; if (/facebook|^fb$/.test(s)) return "facebook"; if (/google/.test(s)) return "google";
      if (s) return "outros";
      if (q.get("fbclid")) return "facebook";
      const r = document.referrer ? new URL(document.referrer) : null;
      if (!r || r.hostname === location.hostname) return "direto";
      if (/instagram\./.test(r.hostname) || r.hostname === "l.instagram.com") return "instagram";
      if (/(^|\.)(facebook|fb)\.com$/.test(r.hostname) || r.hostname === "lm.facebook.com") return "facebook";
      if (/(^|\.)google\./.test(r.hostname)) return "google";
      return "outros";
    } catch (e) { return "outros"; }
  };
  const ORIGEM_SESSAO = origemAnon();
  function contar(evento) {
    try { fetch("/api/publico/site/metrica", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ evento, origem: ORIGEM_SESSAO }), keepalive: true, credentials: "omit" }).catch(() => {}); } catch (e) { /* ignore */ }
  }
  // Site ao vivo: a equipe vê, no CRM, em que passo da compra cada visita está (sem cookie, sem IP, sem nome).
  // Código aleatório só desta aba ("sl_vivo"), diferente do código do carrinho, para não ligar a navegação a ninguém.
  // Não manda nada se a pessoa pediu "Não mostrar minha navegação" ou se o navegador tem o sinal de privacidade (GPC).
  const LS_VIVO = "sl_aovivo";
  const vivoDesligado = () => { try { return navigator.globalPrivacyControl === true || localStorage.getItem(LS_VIVO) === "nao"; } catch (e) { return false; } };
  const APARELHO = (() => { try { const toque = matchMedia("(pointer:coarse)").matches; const lado = Math.min(screen.width || innerWidth, screen.height || innerHeight); return toque ? (lado < 600 ? "celular" : "tablet") : "computador"; } catch (e) { return "computador"; } })();
  function idVivo() {
    try {
      let v = sessionStorage.getItem("sl_vivo");
      if (!/^[a-f0-9]{32}$/.test(v || "")) { const b = new Uint8Array(16); crypto.getRandomValues(b); v = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join(""); sessionStorage.setItem("sl_vivo", v); }
      return v;
    } catch (e) { return ""; }
  }
  function passoVivo(passo, item) {
    if (vivoDesligado()) return;
    const v = idVivo(); if (!v) return;
    const corpo = JSON.stringify({ v, passo, item, origem: ORIGEM_SESSAO, aparelho: APARELHO });
    // Na saída da página, o sendBeacon é o jeito que o navegador garante entregar.
    if (passo === "saiu" && navigator.sendBeacon) { try { if (navigator.sendBeacon("/api/publico/site/passo", new Blob([corpo], { type: "application/json" }))) return; } catch (e) { /* segue com fetch */ } }
    try { fetch("/api/publico/site/passo", { method: "POST", headers: { "Content-Type": "application/json" }, body: corpo, keepalive: true, credentials: "omit" }).catch(() => {}); } catch (e) { /* ignore */ }
  }
  addEventListener("pagehide", () => passoVivo("saiu"));
  function medir(evento, dados) {
    if (evento === "AddToCart") contar("carrinho"); else if (evento === "InitiateCheckout") contar("checkout");
    if (!consentiu()) return;
    // Com só o Google Tag Manager (sem gtag), manda o evento para o dataLayer, onde a etiqueta do GTM o lê.
    try { if (window.dataLayer && !window.gtag) window.dataLayer.push({ event: evento === "InitiateCheckout" ? "begin_checkout" : evento === "AddToCart" ? "add_to_cart" : evento, ...(dados || {}) }); } catch (e) { /* ignore */ }
    try { if (window.fbq) window.fbq("track", evento, dados || {}); } catch (e) { /* ignore */ }
    try { if (window.gtag) window.gtag("event", evento === "InitiateCheckout" ? "begin_checkout" : evento === "AddToCart" ? "add_to_cart" : evento, dados || {}); } catch (e) { /* ignore */ }
  }
  const ICONE_MAIS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>';
  // Nome padrão "Axilas · Feminino · 10 sessões · Promoção" (e o antigo "Áreas Femininas - Axilas (10 Sessões)")
  // vira "Axilas": o gênero e as sessões aparecem embaixo do nome.
  const nomeCurto = (n) => (String(n).includes(" · ") ? String(n).split(" · ")[0].trim() : null) || String(n).replace(/^\s*áreas\s+(femininas|masculinas)\s*-\s*/i, "").replace(/\s*\(\s*\d+\s*sess(ões|oes|ão|ao)\s*\)\s*$/i, "").replace(/\s*-\s*(masculino|feminino)\b/i, "").trim() || n;
  const ICONE_OK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.2 4L19 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  // Se o servidor estiver trocando de versão (alguns segundos), tenta de novo sozinho antes de mostrar erro.
  // 502/503 do proxy = o pedido nem chegou ao sistema, então repetir não duplica compra. Sem resposta nenhuma
  // (rede caiu), só repete leituras (GET): um envio pode já ter chegado e não deve ser feito duas vezes.
  const ESPERAS = [1000, 2000, 3000, 4000];
  // Resposta do proxy da hospedagem (texto puro), não do sistema: o sistema sempre responde em JSON,
  // e um 502 dele (ex.: "a Meta recusou") não pode ser repetido.
  const doProxy = (r, metodo) => (r.status === 502 || r.status === 503 || (r.status === 504 && metodo === "GET")) && !/json/i.test(r.headers.get("content-type") || "");
  async function api(metodo, url, corpo) {
    let r;
    for (let i = 0; ; i++) {
      try {
        r = await fetch(url, { method: metodo, headers: corpo ? { "Content-Type": "application/json" } : {}, body: corpo ? JSON.stringify(corpo) : undefined });
        if (doProxy(r, metodo) && i < ESPERAS.length) { await new Promise((ok) => setTimeout(ok, ESPERAS[i])); continue; }
        break;
      } catch (e) {
        if (metodo === "GET" && i < ESPERAS.length) { await new Promise((ok) => setTimeout(ok, ESPERAS[i])); continue; }
        throw new Error("A conexão oscilou. Seu carrinho continua salvo: tente de novo em alguns segundos.");
      }
    }
    let j = {};
    try { j = await r.json(); } catch { /* sem corpo */ }
    if (!r.ok) throw new Error(j.erro || "Não foi possível falar com o servidor. Tente de novo.");
    return j;
  }
  let avisoT;
  // Aviso no pé da tela. Com `verCarrinho`, traz o atalho e fica mais tempo, para dar tempo de tocar.
  function aviso(t, verCarrinho) {
    const el = $("#aviso"); el.innerHTML = `<span>${esc(t)}</span>${verCarrinho ? `<button type="button" data-ver-carrinho>Ver carrinho</button>` : ""}`;
    el.classList.toggle("com-acao", !!verCarrinho); el.hidden = false; clearTimeout(avisoT); avisoT = setTimeout(fecharAviso, verCarrinho ? 6000 : 3200);
  }
  const fecharAviso = () => { clearTimeout(avisoT); $("#aviso").hidden = true; };

  // ---------- Estado ----------
  let C = null; // catálogo
  const LS = "sl_carrinho";
  let carrinho = [];
  try { carrinho = JSON.parse(localStorage.getItem(LS) || "[]").filter((x) => x && x.tipo && x.id); } catch { carrinho = []; }
  let forma = "vista";
  // Cupom aplicado: o desconto vem sempre do servidor (que confere de novo ao criar o pedido).
  let cupom = null; let cupomErro = "";
  async function conferirCupom(codigo) {
    if (!codigo) { cupom = null; return; }
    try { const r = await api("POST", "/api/publico/site/cupom", { codigo, itens: carrinho, forma }); cupom = r; cupomErro = ""; }
    catch (err) { cupom = null; cupomErro = err.message; }
  }
  // Cupom individual de quem se cadastrou no site: fica guardado neste aparelho e entra sozinho no carrinho.
  const LS_CUPOM = "sl_cupom"; const LS_OFERTA = "sl_oferta";
  let cupomRecusado = false; let cupomAviso = "";
  function cupomGuardado() {
    try { const g = JSON.parse(localStorage.getItem(LS_CUPOM) || "null"); if (g?.codigo && g.fim >= hojeYmd()) return g; if (g) localStorage.removeItem(LS_CUPOM); } catch (e) { /* sem armazenamento */ }
    return null;
  }
  async function aplicarGuardado() {
    const g = cupomGuardado(); cupomAviso = "";
    if (!g || cupomRecusado || cupom || !carrinho.length || !C.pagamentoOnline) return;
    await conferirCupom(g.codigo);
    if (cupom) return;
    const m = cupomErro; cupomErro = "";
    if (/inválido/.test(m)) { try { localStorage.removeItem(LS_CUPOM); } catch (e) { /* ignore */ } desenharFaixaCadastro(); } // já usado ou vencido
    else if (/^(Este cupom|Os itens)/.test(m)) cupomAviso = `Seu cupom ${g.codigo} está guardado. ${m}`;
  }
  const totalFinal = () => (cupom ? cupom.total : total());
  const guardar = () => { try { localStorage.setItem(LS, JSON.stringify(carrinho)); } catch { /* sem armazenamento */ } };

  const areaPorId = (id) => C.areas.find((a) => a.id === id);
  const nomeArea = (id) => areaPorId(id)?.nome || "";
  const pacotePorId = (id) => { const i = C.trocas?.[id] || id; return C.pacotes.find((p) => p.id === i); };
  const noCarrinho = (tipo, id) => carrinho.some((x) => x.tipo === tipo && x.id === id);
  const comboPorId = (id) => (C.combos || []).find((p) => p.id === id);
  const temPacote = () => carrinho.some((x) => x.tipo === "pacote" || x.tipo === "combo");
  function linhas(f = forma) {
    return carrinho.map((x) => {
      if (x.tipo === "combo") { const cb = comboPorId(x.id); return cb && { ...x, nome: cb.nome, desc: `Pacote promocional · ${cb.pacotes.map((p) => nomeCurto(p.nome)).join(" + ")}`, valor: f === "parcelado" ? cb.precoPrazo : cb.precoVista, areas: cb.pacotes.flatMap((p) => pacotePorId(p.id)?.areas || []) }; }
      if (x.tipo === "pacote") { const p = pacotePorId(x.id); return p && { ...x, nome: p.nome, desc: `${nSessoes(p.sessoes)} · ${p.areas.map(nomeArea).join(", ")}`, valor: f === "parcelado" ? p.precoPrazo : p.precoVista, areas: p.areas, sessoes: p.sessoes }; }
      const a = areaPorId(x.id); return a && { ...x, nome: a.nome, desc: `Sessão avulsa · cerca de ${a.duracao} min`, valor: a.preco, areas: [a.id] };
    }).filter(Boolean);
  }
  // Desconto progressivo (o servidor calcula de novo ao criar o pedido): vale para pacotes da tabela com
  // o mínimo de sessões, quando há o mínimo de pacotes no carrinho. Combos já têm preço promocional.
  const PG = () => C.progressivo;
  const pacotesQueContam = (ls) => (PG() ? ls.filter((x) => x.tipo === "pacote" && x.sessoes >= PG().minSessoes) : []);
  const descProg = (f = forma) => { const ls = pacotesQueContam(linhas(f)); return PG() && ls.length >= PG().minPacotes ? ls.reduce((s, x) => s + Math.round(x.valor * PG().pct) / 100, 0) : 0; };
  const bruto = (f = forma) => linhas(f).reduce((s, x) => s + x.valor, 0);
  const total = (f = forma) => Math.round((bruto(f) - descProg(f)) * 100) / 100;
  const maxParcelas = () => Math.max(1, ...carrinho.map((x) => (x.tipo === "pacote" ? pacotePorId(x.id)?.maxParcelas : x.tipo === "combo" ? comboPorId(x.id)?.maxParcelas : 1) || 1));
  const textoProg = () => (PG() ? `Leve ${PG().minPacotes} ou mais pacotes de ${PG().minSessoes} sessões e ganhe ${String(PG().pct).replace(".", ",")}% de desconto` : "");
  // Cupom divulgado no site (a equipe marca "Mostrar no site" no cupom). O desconto de verdade é sempre o do servidor.
  const CS = () => (C.pagamentoOnline && C.cupons ? C.cupomSite : null);
  const ddmm = (ymd) => (ymd ? ymd.split("-").reverse().slice(0, 2).join("/") : "");
  const descontoCS = (cs) => (cs.tipo === "valor" ? `${BRL(cs.valor)} de desconto` : `${String(cs.valor).replace(".", ",")}% de desconto`);
  const ALVO_CS = { tudo: "", pacotes: " em pacotes", areas: " em sessões avulsas" };
  const textoCS = (cs) => `${descontoCS(cs)}${ALVO_CS[cs.aplicaA] || ""}${cs.minimo > 0 ? ` em compras a partir de ${BRL(cs.minimo)}` : ""} no site${cs.soVista ? ", no pagamento à vista" : ""}${cs.fim ? `. Vale até ${ddmm(cs.fim)}` : ""}.`;
  // Quanto do carrinho conta para o cupom (o servidor deixa de fora combos e pacotes com desconto progressivo).
  const baseCS = (cs, ls) => { const prog = descProg() > 0 ? new Set(pacotesQueContam(ls).map((x) => x.id)) : new Set(); return ls.filter((x) => x.tipo !== "combo" && !(x.tipo === "pacote" && prog.has(x.id)) && (cs.aplicaA === "tudo" || (cs.aplicaA === "pacotes" ? x.tipo === "pacote" : x.tipo === "area"))).reduce((t, x) => t + x.valor, 0); };
  // Opção B das parcelas: nos pacotes com menos de 10x, o preço por sessão aparece junto da parcela.
  const PARC_CHEIO = 10;
  // Chamariz honesto: o pacote maior da mesma área, comparado com o menor (só quando a conta favorece o maior).
  function comparacao(p, lista) {
    const chave = (x) => [...x.areas].sort().join("|");
    const menor = lista.filter((o) => o.id !== p.id && chave(o) === chave(p) && generoNome(o.nome) === generoNome(p.nome) && o.sessoes > 1 && o.sessoes < p.sessoes && o.precoVista < p.precoVista).sort((a, b) => b.sessoes - a.sessoes)[0];
    if (!menor) return "";
    const porSessao = p.precoVista / p.sessoes; const porSessaoMenor = menor.precoVista / menor.sessoes;
    if (porSessaoMenor - porSessao < 1) return ""; // diferença de centavos não ajuda ninguém a decidir
    const leva = p.sessoes === menor.sessoes * 2 ? "o dobro" : `${nSessoes(p.sessoes - menor.sessoes)} a mais`;
    return `Por ${BRLc(p.precoVista - menor.precoVista)} a mais que o de ${menor.sessoes} sessões, você leva ${leva}: ${BRL(porSessao)} a sessão em vez de ${BRL(porSessaoMenor)}.`;
  }
  const NATAL_ATE = "2026-12-25";
  // O mesmo texto de reembolso nos pacotes e no carrinho: uma regra só, dita de um jeito só.
  const GARANTIA = "Se na avaliação a profissional vir que o laser não é indicado para você, você escolhe entre o reembolso integral ou crédito. E você tem 7 dias para desistir da compra, sem precisar explicar.";
  const hojeYmd = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const duracao = () => { const ids = new Set(linhas().flatMap((x) => x.areas)); return Math.max(15, [...ids].reduce((t, id) => t + (areaPorId(id)?.duracao || 15), 0)); };
  const online = () => C.agendamentoOnline === true;
  const MSG_AGENDAR = "Olá! Vim pelo site e gostaria de agendar uma sessão.";
  const zapLink = (txt) => (C.contato.whatsapp ? `https://wa.me/55${soDig(C.contato.whatsapp).replace(/^55(?=\d{10,11}$)/, "")}${txt ? `?text=${encodeURIComponent(txt)}` : ""}` : "");

  // Mesma área em dois itens do carrinho (ex.: o pacote e a promoção dele): a compra continua livre, mas a pessoa é avisada.
  // Pacote de homem e de mulher são para pessoas diferentes, então não contam como repetidos.
  const generoNome = (n) => (/femin/i.test(n) ? "f" : /mascul/i.test(n) ? "m" : "");
  function repetidos(ls = linhas()) {
    const out = [];
    ls.forEach((a, i) => ls.slice(i + 1).forEach((b) => {
      const ga = generoNome(a.nome), gb = generoNome(b.nome); if (ga && gb && ga !== gb) return;
      const areas = a.areas.filter((x) => b.areas.includes(x)); if (!areas.length) return;
      const igual = a.tipo === "pacote" && b.tipo === "pacote" && a.sessoes === b.sessoes && areas.length === a.areas.length && areas.length === b.areas.length;
      out.push({ a, b, areas, igual });
    }));
    return out;
  }
  const juntar = (l) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} e ${l[l.length - 1]}`);
  function avisoRepetidos(ls) {
    return repetidos(ls).map(({ a, b, areas, igual }) => {
      if (!igual) return `<div class="msg alerta repetido"><b>${esc(juntar(areas.map((x) => nomeCurto(nomeArea(x)))))}</b> ${areas.length > 1 ? "estão" : "está"} em dois itens: ${esc(nomeCurto(a.nome))} e ${esc(nomeCurto(b.nome))}. Se foi sem querer, remova um deles.</div>`;
      const [barato, caro] = a.valor <= b.valor ? [a, b] : [b, a];
      return `<div class="msg alerta repetido"><b>Este pacote entrou duas vezes:</b> ${esc(nomeCurto(a.nome))}, ${a.sessoes} ${a.sessoes === 1 ? "sessão" : "sessões"}, por ${BRL(barato.valor)} e por ${BRL(caro.valor)}. <button type="button" class="link" data-rm="${esc(caro.tipo)}" data-id="${esc(caro.id)}">Ficar só com o de ${BRL(barato.valor)}</button></div>`;
    }).join("");
  }

  function alternar(tipo, id) {
    if (noCarrinho(tipo, id)) { carrinho = carrinho.filter((x) => !(x.tipo === tipo && x.id === id)); passoVivo("rm", `${tipo}:${id}`); }
    else { carrinho.push({ tipo, id }); passoVivo("add", `${tipo}:${id}`); const rep = $("#gaveta").hidden && repetidos().some((r) => r.b.tipo === tipo && r.b.id === id); aviso(rep ? "Adicionado. Esta área já estava no carrinho." : "Adicionado ao carrinho", true); medir("AddToCart", { currency: "BRL" }); }
    if (!temPacote()) forma = "vista";
    if (cupom) { const c = cupom.codigo; conferirCupom(carrinho.length ? c : "").then(() => (!cupom && c === cupomGuardado()?.codigo ? aplicarGuardado() : null)).then(() => { if (!$("#gaveta").hidden) desenharGaveta(); }); }
    else if (!$("#gaveta").hidden) aplicarGuardado().then(() => { if (!$("#gaveta").hidden) desenharGaveta(); });
    guardar(); atualizarCarrinho(); marcarBotoes(); window.desenharManequim?.(); // o cartão tocado fica onde está
  }
  function marcarBotoes() {
    document.querySelectorAll("[data-add]").forEach((b) => {
      const ok = noCarrinho(b.dataset.add, b.dataset.id);
      b.classList.toggle("adicionado", ok);
      if (b.classList.contains("quero")) b.innerHTML = ok ? `${ICONE_OK}<span>No carrinho</span>` : "<span>Quero este</span>";
      else if (b.classList.contains("mais")) b.innerHTML = ok ? ICONE_OK : ICONE_MAIS;
      else b.innerHTML = ok ? `${ICONE_OK.replace("<svg", '<svg width="18" height="18"')} No carrinho` : "Adicionar";
      b.setAttribute("aria-pressed", ok ? "true" : "false");
      b.closest(".cartao, .area")?.classList.toggle("escolhido", ok);
      if (b.dataset.rotulo) b.setAttribute("aria-label", ok ? `${b.dataset.rotulo}: no carrinho (clique para remover)` : `Adicionar ${b.dataset.rotulo} ao carrinho`);
    });
  }

  // Nota do Google, com o link para conferir. O servidor só manda o número se ele foi conferido há pouco tempo;
  // sem número, fica o convite para ver as avaliações. O HTML precisa ser igual ao de server/paginas.js.
  const ESTRELA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.4l-5.8 3.1 1.1-6.5L2.6 9.4l6.5-.9z"/></svg>';
  function notaGoogle() {
    const g = C.google || {}; if (!g.perfil) return "";
    const t = g.nota > 0 && g.avaliacoes > 0 ? `<b>${g.nota.toFixed(1).replace(".", ",")}</b> no Google, ${g.avaliacoes} ${g.avaliacoes === 1 ? "avaliação" : "avaliações"}` : "Veja as avaliações no Google";
    return `<a class="nota-google" href="${esc(g.perfil)}" target="_blank" rel="noopener">${ESTRELA}<span>${t}</span></a>`;
  }
  // Quem cuida de você: foto real, responsável técnica e aparelho. Só aparece o que a clínica preencheu.
  function quemCuida() {
    const r = C.clinicaReal || {}; const rt = C.legal.responsavelTecnico; if (!r.foto && !rt && !r.aparelho) return "";
    return `<section class="bloco" id="quem-cuida"><div class="secao"><div class="quem-cuida${r.foto ? "" : " sem-foto"}">
      ${r.foto ? `<img src="${esc(r.foto)}" alt="Foto da ${esc(C.clinica)}" loading="lazy" width="800" height="600">` : ""}
      <div><h2>Quem cuida de você</h2><dl>${rt ? `<div><dt>Responsável técnica</dt><dd>${esc(rt)}</dd></div>` : ""}${r.aparelho ? `<div><dt>Aparelho de laser</dt><dd>${esc(r.aparelho)}</dd></div>` : ""}</dl></div>
    </div></div></section>`;
  }
  // Busca que entende o jeito de falar: sem acento, sem plural e com o nome popular da área.
  const norm = (s) => window.slManequim.norm(s);
  const SINONIMOS = [
    [/^(barriga|umbigo|abdome|abdominal|tanquinho)$/, ["abdomen", "linha alba"]], [/^(buco|bigode)$/, ["buco", "bigode"]], [/^(sovaco|suvaco|axila|braco baixo)$/, ["axila"]],
    [/^(bunda|bumbum|nadega|gluteo)$/, ["gluteo", "bumbum"]], [/^(anus|anal|cofrinho|perianal)$/, ["perianal"]], [/^(queixo|mento)$/, ["mento"]],
    [/^(peito|peitoral|torax)$/, ["torax", "seios"]], [/^(seio|mama|sutia)$/, ["seios"]], [/^(canela|panturrilha|batata)$/, ["meia perna", "pernas inteiras"]],
    [/^(intima|intimo|pubis|biquini|virilha|pepeca|vagina)$/, ["virilha", "grandes labios", "penis"]], [/^(saco|escroto|testiculo)$/, ["testiculo"]],
    [/^(cara|face|rosto)$/, ["rosto", "face", "buco", "mento", "bigode"]], [/^(sobrancelha|testa|glabela)$/, ["glabela", "testa"]], [/^(pe|dedo do pe)$/, ["pes e dedos"]], [/^mao$/, ["maos e dedos"]],
    [/^sess(ao|oe)$/, ["sess"]], [/^(homem|masculina|homens)$/, ["masculino"]], [/^(mulher|feminina|mulheres)$/, ["feminino"]], [/^(completo|full|inteiro)$/, ["todo", "inteir", "completa"]],
  ];
  const VAZIAS = new Set(["de", "da", "do", "das", "dos", "e", "a", "o", "as", "os", "em", "no", "na", "com", "para", "pra", "pacote", "pacotes", "area", "laser", "depilacao", "parte"]);
  function combina(q) {
    const grupos = norm(q).split(/[^a-z0-9]+/).filter((w) => w && !VAZIAS.has(w)).map((w) => {
      const um = w.length > 2 ? w.replace(/s$/, "") : w;
      return SINONIMOS.find(([r]) => r.test(w) || r.test(um))?.[1] || [um];
    });
    const tem = (nome) => (g) => g.some((t) => nome.includes(t));
    return { todas: (nome) => grupos.every(tem(nome)), alguma: (nome) => grupos.some((g) => g[0].length > 2 && tem(nome)(g)) };
  }

  // ---------- Página inicial ----------
  function inicio() {
    const c = C.contato;
    const menorPreco = C.avulsaAPartirDe || (C.areas.length ? Math.min(...C.areas.map((a) => a.preco)) : 0);
    const hoje = new Date().getDay();
    const maxParc = C.pacotes.some((p) => p.maxParcelas > 1) ? Math.max(...C.pacotes.map((p) => p.maxParcelas)) : 0;
    const genero = generoNome;
    // As áreas avulsas não trazem gênero no nome: só ficam de fora da aba oposta as que são só de um gênero pela anatomia.
    const generoArea = (nome) => { const n = window.slManequim.norm(nome); return /seios|areola|grandes labios|^buco|feminin/.test(n) ? "f" : /testiculos|penis|barba|bigode|cavanhaque|costeletas|torax|masculin/.test(n) ? "m" : ""; };
    const temGenero = C.pacotes.some((p) => genero(p.nome) === "f") && C.pacotes.some((p) => genero(p.nome) === "m");
    const semPromo = (n) => String(n).replace(/^\s*(plano\s+\d+\s+sess(õ|o)es\s*-\s*)?promocional\s*(\||-)\s*/i, "").trim() || n;
    // Preço do cartão: com parcelamento, a parcela vem em destaque (mesma conta do carrinho e da cobrança:
    // total a prazo ÷ número de parcelas); o à vista e o total a prazo ficam sempre legíveis logo abaixo (CDC).
    const porSessao = (p) => p.sessoes > 1 && p.maxParcelas > 1 && p.maxParcelas < PARC_CHEIO && !(p.precoPrazo > p.precoVista);
    const blocoPreco = (p) => p.maxParcelas > 1
      ? `<div class="bloco-preco"><div class="preco"><span class="nx">${p.maxParcelas}x</span> ${BRL(p.precoPrazo / p.maxParcelas)}</div>
          <div class="parcela">${porSessao(p) ? `${p.sessoes} sessões por ${BRL(p.precoPrazo / p.sessoes)} cada<br>Sem juros no cartão` : p.precoPrazo > p.precoVista ? `Total ${BRL(p.precoPrazo)} no cartão` : "Sem juros no cartão"}<br>ou <b>${BRL(p.precoVista)} à vista</b></div></div>`
      : `<div class="bloco-preco"><div class="preco">${BRL(p.precoVista)} <small>à vista</small></div></div>`;
    // A economia diz sobre o quê: a conta do servidor é o preço da sessão avulsa de cada área × o número de sessões.
    const etqEconomia = (v, base) => (v > 0 ? `<div class="etiquetas"><span class="etq economia">Economia de ${BRLc(v)}</span> <small class="base">${base}</small></div>` : "");
    const baseEconomia = (p) => `sobre ${p.sessoes} ${p.sessoes === 1 ? "sessão avulsa" : "sessões avulsas"}${p.areas.length > 1 ? " de cada área" : ""}`;
    const partesDoPacote = (areas) => [...new Set(areas.flatMap((id) => window.slManequim.partesDe(nomeArea(id))))].join(" ");
    const cartaoPac = (p, lista, emBusca) => `
        <article class="cartao pac" data-pac="${esc(p.id)}" data-nome="${esc(norm(p.nome))}" data-gen="${genero(p.nome)}" data-partes="${partesDoPacote(p.areas)}"${emBusca ? " data-so-busca" : ""}>
          <div class="corpo">
          <h3>${esc(p.promocional ? semPromo(nomeCurto(p.nome)) : nomeCurto(p.nome))}</h3>
          <div class="info">${p.sessoes === 1 ? "Manutenção · 1 sessão" : `${p.sessoes} sessões`}${genero(p.nome) === "m" ? " · masculino" : ""}${p.promocional && (emBusca || p.tambemComum && lista === normais) ? " · em promoção" : ""}</div>
          ${etqEconomia(p.economia, baseEconomia(p))}
          ${(() => { const t = comparacao(p, lista); return t ? `<p class="comparar">${esc(t)}</p>` : ""; })()}
          ${p.maior ? `<p class="comparar">Pelo mesmo preço, a promoção leva também ${esc(juntar(p.maior.areas.map((a) => nomeCurto(nomeArea(a)))))}. <button type="button" class="link" data-ver-promo="${esc(p.maior.id)}">Ver a promoção</button></p>` : ""}
          </div>
          ${blocoPreco(p)}
          <button type="button" class="mais quero" data-add="pacote" data-id="${esc(p.id)}" data-rotulo="${esc(p.nome)}"></button>
        </article>`;
    // A ordem já vem do servidor: mais vendidos primeiro, manutenção por último.
    const promoPac = C.pacotes.filter((p) => p.promocional);
    const normais = C.pacotes.filter((p) => !p.promocional || p.tambemComum);
    // "A partir de": a menor parcela entre os pacotes parcelados da seção (mesma conta dos cartões).
    const aPartirDe = normais.filter((p) => p.maxParcelas > 1).map((p) => ({ n: p.maxParcelas, v: p.precoPrazo / p.maxParcelas })).sort((a, b) => a.v - b.v)[0];
    const generoCombo = (cb) => { const g = new Set(cb.pacotes.map((p) => genero(p.nome))); return g.size === 1 ? [...g][0] : ""; };
    const cs = CS();
    const ig = (c.instagram || "").replace(/^@/, "");
    $("#conteudo").innerHTML = `
    ${cs ? `<div class="faixa-cupom" role="note"><div class="secao"><p>Cupom de estreia: <b>${esc(cs.codigo)}</b> dá ${esc(textoCS(cs))}${(C.combos || []).length ? " Não soma com os combos promocionais." : ""}</p></div></div>` : ""}
    <div id="faixaCadastro"></div>
    <section class="hero"><div class="secao"><div class="hero-caixa">
      <div class="texto">
        <h1>Menos lâmina. Menos cera. <span>Mais tempo pra você.</span></h1>
        <p class="sub">${esc(C.frase)}</p>
        <div class="acoes">
          <a class="btn primario" href="#${normais.length ? "pacotes" : promoPac.length || (C.combos || []).length ? "promocoes" : "areas"}">Escolher minhas áreas</a>
          ${online() ? `<a class="btn claro" href="#cliente">Já sou cliente: agendar</a>` : c.whatsapp ? `<a class="btn claro" href="${esc(zapLink("Olá! Vim pelo site e quero agendar a minha avaliação gratuita."))}" target="_blank" rel="noopener">Agendar avaliação gratuita</a>` : ""}
        </div>
        ${notaGoogle()}
        <p class="primeiro-passo">Não precisa decidir tudo agora. ${menorPreco ? `Experimente uma <a href="#areas">sessão avulsa a partir de ${BRL(menorPreco)}</a>, ou converse` : "Converse"} com a gente${c.whatsapp ? ` pelo <a href="${esc(zapLink("Olá! Vim pelo site e tenho uma dúvida."))}" target="_blank" rel="noopener">WhatsApp</a>` : ""}${c.whatsapp && ig ? " ou" : ""}${ig ? ` pelo <a href="https://ig.me/m/${esc(ig)}" target="_blank" rel="noopener">direct do Instagram</a>` : ""}, como sempre.</p>
      </div>
      <div class="foto" role="img" aria-label="Pernas com a pele lisa e hidratada">
        ${maxParc > 1 ? `<div class="tag t2"><b>Pix ou cartão</b>em até ${maxParc}x no cartão</div>` : `<div class="tag t2"><b>Pix ou cartão</b>pagamento online seguro</div>`}
        ${menorPreco ? `<div class="tag t1">Sessão avulsa a partir de<b>${BRL(menorPreco)}</b></div>` : ""}
      </div>
    </div></div></section>

    ${(C.combos || []).length || promoPac.length ? `<section class="bloco promo-bloco" id="promocoes"><div class="secao">
      <div class="cabeca"><div><h2>Pacotes promocionais</h2><p>${esc(GARANTIA)}</p></div>
        ${temGenero ? `<div class="chips" role="group" aria-label="Mostrar promoções para"><button type="button" data-gen="" aria-pressed="true">Todos</button><button type="button" data-gen="f" aria-pressed="false">Feminino</button><button type="button" data-gen="m" aria-pressed="false">Masculino</button></div>` : ""}</div>
      <div class="areas-grade com-manequim"><div>
      <div class="filtro-parte" data-filtro-parte hidden></div>
      <div class="grade" id="gradePromo">${(C.combos || []).map((cb) => `
        <article class="cartao pac combo" data-nome="${esc(norm(`${cb.nome} ${cb.pacotes.map((p) => p.nome).join(" ")}`))}" data-gen="${generoCombo(cb)}" data-partes="${partesDoPacote(cb.pacotes.flatMap((p) => pacotePorId(p.id)?.areas || []))}">
          <div class="corpo">
          ${cb.selo ? `<span class="selo">${esc(cb.selo)}</span>` : ""}
          <h3>${esc(cb.nome)}</h3>
          ${cb.descricao ? `<p class="info">${esc(cb.descricao)}</p>` : ""}
          <ul class="combo-itens">${cb.pacotes.map((p) => `<li>${esc(nomeCurto(p.nome))} <small>${p.sessoes} ${p.sessoes === 1 ? "sessão" : "sessões"}</small></li>`).join("")}</ul>
          ${etqEconomia(cb.economia, "sobre os pacotes separados")}${cb.fim ? `<div class="etiquetas"><span class="etq">Até ${esc(cb.fim.split("-").reverse().slice(0, 2).join("/"))}</span></div>` : ""}
          </div>
          ${blocoPreco(cb)}
          <button type="button" class="mais quero" data-add="combo" data-id="${esc(cb.id)}" data-rotulo="${esc(cb.nome)}"></button>
        </article>`).join("")}${promoPac.map((p) => cartaoPac(p, promoPac)).join("")}</div>
      <div class="vazio" id="semPromo" hidden></div>
      <div class="mostrar-mais" id="maisPromo" hidden><button type="button" class="btn" data-txt="Ver todas as {n} promoções"></button></div>
      </div><aside class="manequim" data-ctx="promo" aria-label="Achar pacotes pelo desenho do corpo"></aside></div>
    </div></section>` : ""}

    ${C.vale && hojeYmd() <= NATAL_ATE ? `<div class="secao"><a class="atalho-natal" href="#presente"><b>Presente de Natal de última hora?</b> O vale-presente chega no seu e-mail na hora, pronto para imprimir ou mandar no WhatsApp.${C.vale.validadeMeses ? ` Vale por ${C.vale.validadeMeses} meses.` : ""} <span>Ver o vale-presente</span></a></div>` : ""}

    ${normais.length ? `<section class="bloco" id="pacotes"><div class="secao">
      <div class="cabeca"><div><h2>Escolha seu pacote</h2><p>A gente prefere ser sincera: o laser funciona melhor em pelos escuros, e a maioria das clientes precisa de cerca de 10 sessões. Por isso a profissional avalia a sua pele antes da primeira sessão. Nos pacotes, cada sessão sai mais barata.</p>
          <p class="caminhos"><b>Não sabe por onde começar?</b> <a href="#areas">Quero experimentar: sessão avulsa</a> · <a href="#pacotes">Uma área: pacote de 10 sessões</a>${(C.combos || []).length || promoPac.length ? ` · <a href="#promocoes">Várias áreas: combos e corpo todo</a>` : ""}</p>${PG() ? `<p class="faixa-promo"><b>${esc(textoProg())}</b> nos pacotes. O desconto entra sozinho no carrinho.</p>` : ""}${aPartirDe ? `<p class="faixa-promo"><b>A partir de ${aPartirDe.n}x ${BRL(aPartirDe.v)}</b> no cartão. O total e o valor à vista aparecem em cada pacote.</p>` : ""}</div>
        ${temGenero ? `<div class="chips" role="group" aria-label="Mostrar áreas"><button type="button" data-gen="" aria-pressed="true">Todos</button><button type="button" data-gen="f" aria-pressed="false">Feminino</button><button type="button" data-gen="m" aria-pressed="false">Masculino</button></div>` : ""}</div>
      ${normais.length > 12 ? `<div class="filtro"><input type="search" id="buscaPacote" placeholder="Buscar pacote (ex.: axilas, buço)" aria-label="Buscar pacote" autocomplete="off" enterkeyhint="search"></div>` : ""}
      <div class="areas-grade com-manequim"><div>
      <div class="filtro-parte" data-filtro-parte hidden></div>
      <div class="grade" id="gradePacotes">${normais.map((p) => cartaoPac(p, normais)).join("")}</div>
      <div class="vazio" id="semPacote" hidden></div>
      <div class="mostrar-mais" id="maisPacotes" hidden><button type="button" class="btn" data-txt="Ver todos os {n} pacotes"></button></div>
      <p class="garantia-lista">${esc(GARANTIA)}</p>
      </div><aside class="manequim" data-ctx="pacotes" aria-label="Achar pacotes pelo desenho do corpo"></aside></div>
    </div></section>` : ""}

    <section class="bloco" id="areas"><div class="secao">
      <div class="cabeca"><div><h2>Sessão avulsa por área</h2>${menorPreco ? `<p class="apartir">A partir de <b>${BRL(menorPreco)}</b> por sessão</p>` : ""}<p>Quer experimentar ou fazer só uma sessão? Escolha as áreas. Se marcar várias, elas são feitas no mesmo horário.</p></div>
        <div class="chips" role="group" aria-label="Áreas para"><button type="button" data-gen-area="f" aria-pressed="true">Feminino</button><button type="button" data-gen-area="m" aria-pressed="false">Masculino</button></div></div>
      ${C.areas.length > 12 ? `<div class="filtro"><input type="search" id="buscaArea" placeholder="Buscar área (ex.: axilas)" aria-label="Buscar área" autocomplete="off" enterkeyhint="search"></div>` : ""}
      <div class="areas-grade com-manequim">
        <div>
          <div class="lista-areas" id="listaAreas">${C.areas.map((a) => `
            <div class="area" data-id="${esc(a.id)}" data-nome="${esc(norm(a.nome))}" data-gen="${generoArea(a.nome)}"><div><b>${esc(nomeCurto(a.nome))}</b><small>cerca de ${a.duracao} min</small></div><span class="valor">${BRL(a.preco)}</span>
            <button type="button" class="mais" data-add="area" data-id="${esc(a.id)}" data-rotulo="${esc(a.nome)}, sessão avulsa"></button></div>`).join("") || `<div class="vazio">Em breve.</div>`}</div>
          <div class="vazio" id="semArea" hidden></div>
          <div class="mostrar-mais" id="maisAreas" hidden><button type="button" class="btn" data-txt="Ver todas as {n} áreas"></button></div>
        </div>
        <aside class="manequim" data-ctx="areas" aria-label="Escolher áreas pelo desenho do corpo"></aside>
      </div>
    </div></section>

    ${C.vale ? `<section class="bloco presente" id="presente"><div class="secao"><div class="presente-caixa">
      <div class="presente-texto"><span class="sobre-titulo">Vale-presente</span><h2>${esc(C.vale.titulo)}</h2><p>${esc(C.vale.texto)}</p>
        <ul class="presente-lista"><li>Você escolhe o valor e escreve uma mensagem</li><li>O vale chega no seu e-mail na hora, pronto para imprimir ou mandar pelo WhatsApp</li><li>${C.vale.validadeMeses ? `Vale por ${C.vale.validadeMeses} meses` : "Sem prazo para usar"}, em qualquer área ou pacote</li></ul></div>
      <div class="presente-valores">${C.vale.valores.map((v) => `<button type="button" class="presente-valor" data-vale="${v}"><small>Vale</small>${BRL(v)}</button>`).join("")}
        ${C.vale.livre ? `<button type="button" class="presente-valor outro" data-vale=""><small>Outro valor</small>de ${BRL(C.vale.minimo)} a ${BRL(C.vale.maximo)}</button>` : ""}</div>
    </div></div></section>` : ""}

    <section class="bloco" id="como"><div class="secao"><div class="passos-cli">
      <h2>Do primeiro “oi” à última sessão</h2>
      <div><h3>Escolha</h3><p>Monte o carrinho com o pacote ou as áreas que deseja e veja o valor na hora.</p></div>
      ${online()
        ? `<div><h3>Marque e pague</h3><p>Escolha um dia e horário livres na nossa agenda e pague com Pix ou cartão em ambiente seguro.</p></div>
      <div><h3>Venha para a sessão</h3><p>Seu horário fica confirmado assim que o pagamento é aprovado. As próximas sessões você marca aqui mesmo.</p></div>`
        : `<div><h3>Pague online</h3><p>Pix ou cartão em ambiente seguro. Seu cadastro e o pacote ficam prontos na clínica na hora. Se a avaliação mostrar que o laser não é indicado para você, você escolhe entre o reembolso integral ou crédito.</p></div>
      <div><h3>Agende pelo WhatsApp</h3><p>Fale com a nossa equipe e escolha o melhor dia e horário. Antes da primeira sessão a profissional avalia sua pele.</p></div>`}
    </div></div></section>

    ${quemCuida()}

    ${online() ? `<section class="bloco" id="cliente"><div class="secao">
      <div class="cabeca"><div><h2>Já sou cliente</h2><p>Marque a próxima sessão do seu pacote. Entre com o CPF e a data de nascimento do seu cadastro.</p></div></div>
      <div id="areaCliente"></div>
    </div></section>` : `<section class="bloco" id="cliente"><div class="secao">
      <div class="cartao chamada-zap"><div><h2>Já sou cliente</h2><p>Para marcar, remarcar ou tirar dúvidas sobre as suas sessões, fale com a nossa equipe pelo WhatsApp. Respondemos no horário de atendimento.</p></div>
      ${c.whatsapp ? `<a class="btn dourado" href="${esc(zapLink("Olá! Já sou cliente e gostaria de agendar minha próxima sessão."))}" target="_blank" rel="noopener">Agendar pelo WhatsApp</a>` : c.telefone ? `<a class="btn dourado" href="tel:${esc(soDig(c.telefone))}">Ligar para a clínica</a>` : ""}</div>
    </div></section>`}

    <section class="bloco alt" id="duvidas"><div class="secao">
      <div class="cabeca"><div><h2>Dúvidas frequentes</h2></div></div>
      <div class="duvidas">
        ${C.clinicaReal?.textoDor ? `<details><summary>Dói?</summary><p>${esc(C.clinicaReal.textoDor)}</p></details>` : ""}
        <details><summary>A depilação a laser é definitiva?</summary><p>O laser reduz os pelos de forma progressiva e duradoura, mas o resultado varia de pessoa para pessoa. Pelos grisalhos respondem menos, e alterações hormonais podem fazer pelos novos crescerem. Por isso não prometemos eliminação de 100% dos pelos, e algumas pessoas precisam de sessões de manutenção.</p></details>
        <details><summary>Quem não pode fazer?</summary><p>A profissional avalia antes da primeira sessão. Em geral o procedimento é adiado ou não é indicado durante a gravidez, com pele bronzeada ou queimada de sol, com uso de isotretinoína (Roacutan) ou de remédios que deixam a pele sensível ao sol, e em algumas doenças de pele. Se houver contraindicação, você escolhe entre reembolso integral ou crédito.</p></details>
        <details><summary>Quantas sessões são necessárias?</summary><p>Depende da área, da cor e espessura dos pelos e do tipo de pele. Em geral são necessárias várias sessões para um bom resultado. Na primeira sessão a profissional avalia e orienta você.</p></details>
        <details><summary>Qual o intervalo entre as sessões?</summary><p>Normalmente entre 30 e 45 dias, que é o tempo do ciclo de crescimento do pelo. ${online() ? `Por isso o site só deixa marcar a próxima sessão do mesmo pacote depois de ${esc(String(C.intervaloMin || 25))} dias.` : "A equipe acompanha esse intervalo ao marcar as suas sessões."}</p></details>
        <details><summary>Como faço para agendar?</summary><p>${online() ? "Você escolhe o horário na hora da compra e marca as próximas sessões em “Já sou cliente”." : "Pelo WhatsApp da clínica. Depois do pagamento, é só chamar a nossa equipe e escolher o melhor dia e horário."}</p></details>
        <details><summary>Preciso me preparar para a sessão?</summary><p>Depile a área com lâmina, creme depilatório ou máquina de barbear 1 dia antes, não use cera ou pinça, e evite o bronzeamento de 15 a 20 dias antes da sessão e por 5 a 7 dias depois. Avise a clínica se estiver usando algum medicamento ou se estiver grávida.</p></details>
        <details><summary>Posso remarcar ou cancelar?</summary><p>Sim. Remarque com pelo menos ${esc(String(C.legal.remarcarHoras))} horas de antecedência pelo WhatsApp. Compras feitas pelo site podem ser canceladas em até 7 dias com devolução integral. Veja <a href="/cancelamento">cancelamento e reembolso</a>.</p></details>
        <details><summary>Menores de idade podem fazer?</summary><p>A compra pelo site é só para maiores de ${C.legal.idadeMinima} anos. Menores podem ser atendidos com autorização e presença da mãe, do pai ou responsável: fale com a clínica pelo WhatsApp.</p></details>
        <details><summary>O pagamento é seguro?</summary><p>Sim. O pagamento é feito em ambiente seguro de uma instituição de pagamento autorizada pelo Banco Central, com Pix ou cartão. A clínica não recebe nem guarda os dados do seu cartão.</p></details>
      </div>
    </div></section>

    <section class="bloco" id="contato"><div class="secao">
      <div class="cabeca"><div><h2>Contato e endereço</h2><p>Clínica de depilação a laser em ${C.google?.bairro ? `${esc(C.google.bairro)}, ` : ""}Brasília-DF, com atendimento por hora marcada.</p></div></div>
      <div class="contato">
        <div class="cartao"><dl>
          ${c.endereco ? `<div><dt>Endereço</dt><dd>${esc(c.endereco)}<br><a href="${esc(c.mapa || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(c.endereco)}`)}" target="_blank" rel="noopener">Ver no mapa</a></dd></div>` : ""}
          ${c.whatsapp ? `<div><dt>WhatsApp</dt><dd><a href="${esc(zapLink("Olá! Vim pelo site."))}" target="_blank" rel="noopener">${esc(c.whatsapp)}</a></dd></div>` : ""}
          ${c.telefone ? `<div><dt>Telefone</dt><dd><a href="tel:${esc(soDig(c.telefone))}">${esc(c.telefone)}</a></dd></div>` : ""}
          ${c.email ? `<div><dt>E-mail</dt><dd><a href="mailto:${esc(c.email)}">${esc(c.email)}</a></dd></div>` : ""}
          ${C.google?.perfil || C.google?.avaliar ? `<div><dt>Google</dt><dd>${C.google.perfil ? `<a href="${esc(C.google.perfil)}" target="_blank" rel="noopener">Ver no Google</a>` : ""}${C.google.perfil && C.google.avaliar ? " · " : ""}${C.google.avaliar ? `<a href="${esc(C.google.avaliar)}" target="_blank" rel="noopener">Avaliar a clínica</a>` : ""}</dd></div>` : ""}
          ${c.instagram ? `<div><dt>Instagram</dt><dd><a href="https://instagram.com/${esc(c.instagram.replace(/^@/, ""))}" target="_blank" rel="noopener">@${esc(c.instagram.replace(/^@/, ""))}</a></dd></div>` : ""}
          ${C.sobre ? `<div><dt>Sobre nós</dt><dd>${esc(C.sobre)}</dd></div>` : ""}
        </dl></div>
        <div class="cartao"><h3>Horário de atendimento</h3>
          <table class="horarios"><tbody>${C.horarios.map((h) => `<tr class="${h.dia === hoje ? "hoje" : ""}"><td>${DIAS[h.dia]}</td><td>${h.aberto ? `${h.ini} às ${h.fim}` : "Fechado"}</td></tr>`).join("")}</tbody></table>
        </div>
      </div>
    </div></section>`;
    // Pacotes e áreas: filtro por gênero (vale para as duas listas), por parte do corpo e busca; sem filtro, mostra os
    // 12 primeiros e "Ver todos".
    let genSel = temGenero ? "f" : ""; let areaGen = "f"; let parteSel = ""; const abertas = new Set();
    const LISTAS = [
      { grade: "#gradePromo", item: ".cartao", mais: "#maisPromo", sem: "#semPromo", oque: "promoção" },
      { grade: "#gradePacotes", item: ".cartao", busca: "#buscaPacote", mais: "#maisPacotes", sem: "#semPacote", oque: "pacote" },
      { grade: "#listaAreas", item: ".area", busca: "#buscaArea", mais: "#maisAreas", sem: "#semArea", oque: "área" },
    ];
    const escolhido = (el) => { const b = el.querySelector("[data-add]"); return !!b && noCarrinho(b.dataset.add, b.dataset.id); };
    // A busca de pacotes também acha as promoções. Os cartões delas entram na lista na primeira busca e só aparecem buscando.
    const incluirPromocoes = (g) => {
      if (g.dataset.comPromo) return; g.dataset.comPromo = "1";
      g.insertAdjacentHTML("beforeend", promoPac.filter((p) => !p.tambemComum).map((p) => cartaoPac(p, promoPac, true)).join(""));
      marcarBotoes();
    };
    const filtrar = ({ grade, item, busca, mais, sem, oque }) => {
      const g = $(grade); if (!g) return;
      const q = ((busca && $(busca)?.value) || "").trim(); if (q && grade === "#gradePacotes") incluirPromocoes(g);
      const ehArea = grade === "#listaAreas"; const gs = ehArea ? areaGen : genSel; const parte = ehArea ? "" : parteSel;
      const els = [...g.querySelectorAll(`:scope > ${item}`)]; const { todas, alguma } = combina(q);
      const base = (el) => (q || !("soBusca" in el.dataset)) && (!parte || (el.dataset.partes || "").split(" ").includes(parte));
      const doGenero = (el) => !gs || !el.dataset.gen || el.dataset.gen === gs;
      let bate = todas; let certos = els.filter((el) => base(el) && bate(el.dataset.nome));
      if (q && !certos.length) { bate = alguma; certos = els.filter((el) => base(el) && bate(el.dataset.nome)); } // "virilha cavada" ainda acha virilha
      const ver = new Set(certos.filter(doGenero)); let n = 0;
      els.forEach((el) => { const ok = ver.has(el); if (ok) n++; el.hidden = !(ok && (abertas.has(grade) || q || parte || n <= 12 || escolhido(el))); });
      const sm = $(sem);
      if (sm) {
        sm.hidden = n > 0;
        if (!n) {
          const outro = gs && certos.length ? (gs === "f" ? "m" : "f") : "";
          const nomeG = { f: "feminino", m: "masculino" }; const alvo = q ? ` para “${esc(q)}”` : parte ? ` para ${esc(window.slManequim.nomeDaParte(parte).toLowerCase())}` : "";
          const nenhum = oque === "pacote" ? "Nenhum pacote" : `Nenhuma ${oque}`;
          sm.innerHTML = `${nenhum}${gs && outro ? ` ${gs === "f" ? (oque === "pacote" ? "feminino" : "feminina") : (oque === "pacote" ? "masculino" : "masculina")}` : ""}${alvo}. ${outro ? `<button type="button" class="link" data-trocar-gen="${outro}">Ver no ${nomeG[outro]}</button>` : `Tente outro nome${c.whatsapp ? ` ou <a href="${esc(zapLink(`Olá! Vim pelo site e procurei ${q ? `“${q}”` : "uma área"}, mas não achei. Vocês fazem?`))}" target="_blank" rel="noopener">pergunte para a gente no WhatsApp</a>` : " ou fale com a gente"}.`}`;
        }
      }
      if ($(mais)) { $(mais).hidden = abertas.has(grade) || !!q || !!parte || n <= 12; const bt = $(mais).querySelector("button"); if (bt) bt.textContent = bt.dataset.txt.replace("{n}", n); }
    };
    // O que já está no carrinho sobe para o topo da lista ao abrir a página, ao filtrar e ao buscar. No toque, não:
    // o cartão fica onde está (só ganha o contorno), para a tela não pular debaixo do dedo.
    const subirEscolhidos = (so) => LISTAS.forEach(({ grade, item }) => {
      const g = $(grade); if (!g || (so && so !== grade)) return;
      const els = [...g.querySelectorAll(`:scope > ${item}`)]; els.forEach((el, i) => { if (el.dataset.ordem === undefined) el.dataset.ordem = "soBusca" in el.dataset ? i - 1000 : i; }); // na busca, as promoções vêm antes
      const ord = els.slice().sort((a, b) => (escolhido(b) - escolhido(a)) || (a.dataset.ordem - b.dataset.ordem));
      if (ord.some((el, i) => el !== els[i])) ord.forEach((el) => g.appendChild(el));
    });
    // Um selo só na página: o pacote mais vendido do filtro escolhido. Sem vendas para comparar, vale o marcado no Catálogo.
    const selar = () => {
      document.querySelectorAll(".selo.mais-escolhido").forEach((x) => x.remove());
      const lista = (promoPac.length ? promoPac : normais).filter((p) => !genSel || !genero(p.nome) || genero(p.nome) === genSel);
      const p = lista.find((x) => x.vendido) || lista.find((x) => x.maisEscolhido); if (!p) return;
      $(promoPac.length ? "#gradePromo" : "#gradePacotes")?.querySelector(`[data-pac="${CSS.escape(p.id)}"] .corpo`)?.insertAdjacentHTML("afterbegin", `<span class="selo mais-escolhido">Mais escolhido</span>`);
    };
    const filtrarTudo = () => { const q = $("#buscaPacote")?.value.trim(); if (q && $("#gradePacotes")) incluirPromocoes($("#gradePacotes")); subirEscolhidos(); LISTAS.forEach(filtrar); selar(); desenharManequim(); };
    const usarGenero = (g) => {
      genSel = g; if (genSel) areaGen = genSel;
      document.querySelectorAll("[data-gen-area]").forEach((x) => x.setAttribute("aria-pressed", x.dataset.genArea === areaGen ? "true" : "false"));
      document.querySelectorAll(".chips [data-gen]").forEach((x) => x.setAttribute("aria-pressed", x.dataset.gen === genSel ? "true" : "false")); filtrarTudo();
    };
    document.querySelectorAll(".chips [data-gen]").forEach((b) => {
      b.setAttribute("aria-pressed", b.dataset.gen === genSel ? "true" : "false");
      b.addEventListener("click", () => usarGenero(b.dataset.gen));
    });
    const usarGeneroArea = (g) => { areaGen = g; document.querySelectorAll("[data-gen-area]").forEach((x) => x.setAttribute("aria-pressed", x.dataset.genArea === areaGen ? "true" : "false")); filtrarTudo(); };
    document.querySelectorAll("[data-gen-area]").forEach((b) => b.addEventListener("click", () => usarGeneroArea(b.dataset.genArea)));
    // Desenho do corpo, sempre à vista. Nas áreas avulsas, tocar numa parte marca ou desmarca a área. Nos pacotes e nas
    // promoções, mostra só os que têm aquela parte. O que está no carrinho fica pintado nos três.
    const areasDaAba = () => C.areas.filter((a) => !generoArea(a.nome) || generoArea(a.nome) === areaGen);
    // Todas as áreas que estão no carrinho: avulsas, dos pacotes e dos combos.
    const areasDoCarrinho = () => {
      const ids = new Set();
      carrinho.forEach((x) => {
        if (x.tipo === "area") ids.add(x.id);
        else if (x.tipo === "pacote") (pacotePorId(x.id)?.areas || []).forEach((i) => ids.add(i));
        else if (x.tipo === "combo") (comboPorId(x.id)?.pacotes || []).forEach((p) => (pacotePorId(p.id)?.areas || []).forEach((i) => ids.add(i)));
      });
      return [...ids].map(areaPorId).filter(Boolean);
    };
    // Partes que têm pelo menos um pacote no gênero escolhido (as outras não reagem ao toque).
    const partesComPacote = (ctx, gen) => new Set((ctx === "promo" ? promoPac : normais).filter((p) => !genero(p.nome) || genero(p.nome) === gen).flatMap((p) => partesDoPacote(p.areas).split(" ")));
    function desenharManequim() {
      const sel = areasDoCarrinho(); const MQ = window.slManequim; const nomes = sel.map((a) => nomeCurto(a.nome));
      const acesas = new Set(sel.flatMap((a) => MQ.partesDe(a.nome)));
      document.querySelectorAll(".manequim").forEach((box) => {
        const ctx = box.dataset.ctx; const inter = ctx === "areas"; const gen = inter ? areaGen : (genSel || areaGen);
        if (box.dataset.gen !== gen) {
          box.dataset.gen = gen;
          const dica = inter ? "Toque numa parte do corpo para marcar ou desmarcar." : "Toque numa parte do corpo para ver os pacotes dela.";
          box.innerHTML = `<div class="mq-barra"><div><strong>${inter ? "Escolha pelo corpo" : "Ache pelo corpo"}</strong><span class="mq-n"></span></div><button type="button" class="mq-abrir" aria-haspopup="dialog">Ver no corpo</button></div><div class="mq-topo"><strong>${inter ? "Escolha pelo corpo" : "Ache pelo corpo"}</strong><button type="button" class="mq-fechar" aria-label="Fechar o desenho do corpo">×</button></div><p class="mq-dica">${dica}</p><div class="mq-corpos"><div class="mq-fig">${MQ.svg(gen)}</div><div class="mq-rot" aria-hidden="true"><span>Frente</span><span>Costas</span></div></div><div class="mq-rosto" hidden><div class="mq-fig">${MQ.svgRosto(gen)}</div><div class="mq-rot rosto" aria-hidden="true"><span>Rosto em detalhe</span></div></div><p class="mq-escolhidas" hidden>No carrinho:</p><ul class="mq-lista" aria-live="polite"></ul><button type="button" class="mq-pronto">Concluir</button>`;
        }
        const lista = inter ? areasDaAba() : []; const comPac = inter ? null : partesComPacote(ctx, gen);
        box.querySelector(".mq-rosto").hidden = ![...acesas, parteSel].some((i) => MQ.ehRosto(i));
        box.querySelectorAll(".parte").forEach((g) => {
          const id = g.dataset.parte; g.classList.toggle("on", acesas.has(id)); g.classList.toggle("filtro", !inter && parteSel === id);
          g.classList.toggle("livre", inter ? !MQ.areaDaParte(id, lista) : !comPac.has(id));
        });
        // Uma linha só, com ou sem escolha: o cartão não muda de altura e a lista embaixo não se mexe.
        box.querySelector(".mq-n").textContent = nomes.length ? `No carrinho: ${nomes.join(", ")}` : inter ? "Toque no desenho" : "Pacotes por área";
        box.querySelector(".mq-escolhidas").hidden = !nomes.length;
        box.querySelector(".mq-lista").innerHTML = nomes.map((n) => `<li>${esc(n)}</li>`).join("");
      });
      document.querySelectorAll("[data-filtro-parte]").forEach((el) => { el.hidden = !parteSel; el.innerHTML = parteSel ? `Mostrando: <b>${esc(MQ.nomeDaParte(parteSel))}</b> <button type="button" data-limpar-parte>Ver todas as áreas</button>` : ""; });
    }
    document.addEventListener("click", (e) => {
      const g = e.target.closest(".manequim .parte");
      if (g && !g.classList.contains("livre")) {
        const box = g.closest(".manequim");
        if (box.dataset.ctx === "areas") { const a = window.slManequim.areaDaParte(g.dataset.parte, areasDaAba()); if (a) { alternar("area", a.id); subirEscolhidos("#listaAreas"); filtrar(LISTAS[2]); } }
        else { parteSel = parteSel === g.dataset.parte ? "" : g.dataset.parte; filtrarTudo(); if (box.classList.contains("aberto")) { mqFechar(); box.closest(".areas-grade").scrollIntoView(); } }
        return;
      }
      if (e.target.closest("[data-limpar-parte]")) { parteSel = ""; filtrarTudo(); return; }
      const tg = e.target.closest("[data-trocar-gen]"); if (tg) { if (tg.closest("#areas")) usarGeneroArea(tg.dataset.trocarGen); else usarGenero(tg.dataset.trocarGen); return; }
      const vp = e.target.closest("[data-ver-promo]");
      if (vp) { parteSel = ""; abertas.add("#gradePromo"); filtrarTudo(); const el = $(`#gradePromo [data-pac="${CSS.escape(vp.dataset.verPromo)}"]`); el?.scrollIntoView({ block: "center" }); el?.querySelector(".mais")?.focus({ preventScroll: true }); }
    });
    // Celular: abre o mapa do corpo em tela cheia (com botão de fechar, Esc e foco devolvido).
    let mqAnterior = null;
    const mqFechar = () => { const b = document.querySelector(".manequim.aberto"); if (!b) return; b.classList.remove("aberto"); b.removeAttribute("role"); b.removeAttribute("aria-modal"); document.documentElement.style.overflow = ""; mqAnterior?.focus?.({ preventScroll: true }); };
    document.addEventListener("click", (e) => {
      const ab = e.target.closest(".mq-abrir"); const fe = e.target.closest(".mq-fechar, .mq-pronto");
      if (ab) { const b = ab.closest(".manequim"); mqAnterior = ab; b.classList.add("aberto"); b.setAttribute("role", "dialog"); b.setAttribute("aria-modal", "true"); document.documentElement.style.overflow = "hidden"; b.scrollTop = 0; b.querySelector(".mq-fechar").focus({ preventScroll: true }); }
      else if (fe) mqFechar();
    });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") mqFechar(); });
    window.matchMedia("(min-width:901px)").addEventListener("change", (m) => { if (m.matches) mqFechar(); });
    window.desenharManequim = desenharManequim;
    LISTAS.forEach(({ grade, busca, mais }) => { if (busca) $(busca)?.addEventListener("input", filtrarTudo); $(`${mais} button`)?.addEventListener("click", () => { abertas.add(grade); filtrarTudo(); }); });
    document.querySelector("[data-so-promo]")?.toggleAttribute("hidden", !document.getElementById("promocoes"));
    document.querySelector("[data-so-vale]")?.toggleAttribute("hidden", !document.getElementById("presente"));
    filtrarTudo();
    marcarBotoes();
    if (online()) clienteEntrar();
    desenharFaixaCadastro(); agendarCadastro();
    // Site ao vivo: avisa a seção que está na tela (pacotes, promoções, sessão avulsa…), sem repetir a mesma em seguida.
    if ("IntersectionObserver" in window && !vivoDesligado()) {
      let ultimaSecao = "";
      const obsSecoes = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting && e.target.id !== ultimaSecao) { ultimaSecao = e.target.id; passoVivo("secao", e.target.id); } }), { rootMargin: "-45% 0px -50% 0px" }); // a seção que passa pelo meio da tela
      ["pacotes", "promocoes", "areas", "como", "duvidas", "contato", "cliente"].forEach((id) => { const el = document.getElementById(id); if (el) obsSecoes.observe(el); });
    }
    if (location.hash) setTimeout(() => document.getElementById(location.hash.slice(1))?.scrollIntoView(), 50);
  }

  // ---------- Carrinho ----------
  function atualizarCarrinho() {
    const q = carrinho.length; const b = $("#qtdCarrinho");
    b.textContent = q; b.hidden = !q;
    $("#abrirCarrinho")?.setAttribute("aria-label", q ? `Carrinho ${q} ${q === 1 ? "item" : "itens"}, abrir` : "Carrinho, abrir");
    if (!$("#gaveta").hidden) desenharGaveta();
  }
  function desenharGaveta() {
    const ls = linhas(); const corpo = $("#gavetaCorpo");
    if (!ls.length) { corpo.innerHTML = `<div class="vazio">Seu carrinho está vazio.</div><a class="btn" href="/#pacotes" data-fechar>Ver pacotes e áreas</a>`; return; }
    const mx = maxParcelas(); const pac = temPacote();
    const tVista = total("vista"); const tPrazo = total("parcelado");
    const dp = descProg(); const faltaProg = PG() && !dp && pacotesQueContam(ls).length > 0 ? PG().minPacotes - pacotesQueContam(ls).length : 0;
    corpo.innerHTML = `
      ${ls.map((x) => `<div class="item-car"><div><b>${esc(x.nome)}</b><small>${esc(x.desc)}</small><button type="button" class="remover" data-rm="${esc(x.tipo)}" data-id="${esc(x.id)}">Remover</button></div><b class="v">${BRL(x.valor)}</b></div>`).join("")}
      ${avisoRepetidos(ls)}
      ${C.pagamentoOnline && pac && mx > 1 ? `<div class="formas" role="radiogroup" aria-label="Forma de pagamento">
        <label class="forma"><input type="radio" name="forma" value="vista" ${forma === "vista" ? "checked" : ""}><span><b>À vista: ${BRL(tVista)}</b><small>Pix ou cartão em 1x</small></span></label>
        <label class="forma"><input type="radio" name="forma" value="parcelado" ${forma === "parcelado" ? "checked" : ""}><span><b>Parcelado: até ${mx}x de ${BRL(tPrazo / mx)}</b><small>Cartão de crédito, total ${BRL(tPrazo)}</small></span></label>
      </div>` : ""}
      ${C.pagamentoOnline && C.cupons ? `<form class="cupom" id="formCupom" novalidate>
        ${cupom ? `<div class="cupom-ok"><span>Cupom <b>${esc(cupom.codigo)}</b> aplicado</span><button type="button" class="remover" id="tirarCupom">Remover</button></div>`
          : `<label for="campoCupom">Cupom de desconto</label><div class="cupom-linha"><input id="campoCupom" name="cupom" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="30" placeholder="Digite o código"><button class="btn claro" type="submit">Aplicar</button></div>`}
        <div class="msg erro" id="erroCupom" role="alert" ${cupomErro ? "" : "hidden"}>${esc(cupomErro)}</div>
      </form>` : ""}
      ${cupomAviso && !cupom ? `<div class="msg promo">${esc(cupomAviso)}</div>` : ""}
      ${(() => { const cs = CS(); if (!cs || cupom || cupomAviso) return ""; const base = baseCS(cs, ls); if (!base) return ""; if (cs.soVista && forma === "parcelado") return `<div class="msg promo">O cupom ${esc(cs.codigo)} vale no pagamento à vista.</div>`; return cs.minimo > 0 && base < cs.minimo ? `<div class="msg promo">Faltam ${BRL(cs.minimo - base)} para usar o cupom ${esc(cs.codigo)} (${esc(descontoCS(cs))}).</div>` : `<div class="msg promo">Seu pedido já pode usar o cupom ${esc(cs.codigo)}. Digite o código acima.</div>`; })()}
      ${faltaProg > 0 ? `<div class="msg promo">Adicione mais ${faltaProg === 1 ? "um pacote" : `${faltaProg} pacotes`} de ${PG().minSessoes} sessões e ganhe ${String(PG().pct).replace(".", ",")}% de desconto nos pacotes.</div>` : ""}
      ${dp || cupom ? `<div class="subtotal"><span>Subtotal</span><span>${BRL(bruto())}</span></div>` : ""}
      ${dp ? `<div class="subtotal desconto"><span>Desconto progressivo (${String(PG().pct).replace(".", ",")}%)</span><span>− ${BRL(dp)}</span></div>` : ""}
      ${cupom ? `<div class="subtotal desconto"><span>Cupom ${esc(cupom.codigo)}: você economizou</span><span>− ${BRL(cupom.desconto)}</span></div>` : ""}
      <div class="total"><span>Total${forma === "parcelado" && mx > 1 ? ` (cartão em ${mx}x)` : ""}</span><span>${BRL(totalFinal())}</span></div>
      ${forma === "parcelado" && mx > 1 ? `<p class="parcela" style="text-align:right;margin-top:-6px">${mx}x de <b>${BRL(totalFinal() / mx)}</b> no cartão</p>` : ""}
      ${C.pagamentoOnline
        ? `<button type="button" class="btn dourado largo" id="finalizar">Continuar</button><p class="parcela" style="text-align:center">${online() ? "Na próxima etapa você escolhe o horário da sessão." : "Depois do pagamento, você agenda a sessão pelo WhatsApp."}</p><p class="garantia">${esc(GARANTIA)}</p>`
        : `<div class="msg info">O pagamento online estará disponível em breve. Envie seu pedido pelo WhatsApp e a equipe confirma com você.</div>${C.contato.whatsapp ? `<a class="btn primario largo" target="_blank" rel="noopener" href="${esc(zapLink(`Olá! Quero comprar pelo site:\n${ls.map((x) => `• ${x.nome} (${BRL(x.valor)})`).join("\n")}\nTotal: ${BRL(total())}`))}">Enviar pedido pelo WhatsApp</a>` : ""}`}`;
  }
  // Teclado: o foco fica preso dentro da janela aberta e volta para o botão que a abriu ao fechar.
  let focoAntes = null;
  const guardarFoco = () => { if (!$("#gaveta").hidden || !$("#janela").hidden) return; focoAntes = document.activeElement; };
  const devolverFoco = () => { if ($("#gaveta").hidden && $("#janela").hidden && focoAntes && document.contains(focoAntes)) { focoAntes.focus(); focoAntes = null; } };
  function prenderFoco(e) {
    const caixa = !$("#janela").hidden ? $("#janela .janela-caixa") : !$("#gaveta").hidden ? $("#gaveta .gaveta-painel") : null;
    if (!caixa) return;
    const f = [...caixa.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]):not([type=hidden]),select,textarea,[tabindex]:not([tabindex="-1"])')].filter((x) => x.offsetParent !== null);
    if (!f.length) return;
    if (!caixa.contains(document.activeElement)) { e.preventDefault(); f[0].focus(); return; }
    if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
    else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
  }
  function abrirGaveta() { passoVivo("carrinho"); fecharAviso(); guardarFoco(); $("#gaveta").hidden = false; desenharGaveta(); document.body.style.overflow = "hidden"; setTimeout(() => $("#gaveta .fechar").focus(), 30); if (!cupom && cupomGuardado()) aplicarGuardado().then(() => { if (!$("#gaveta").hidden) desenharGaveta(); }); }
  function fecharGaveta() { if ($("#gaveta").hidden) return; $("#gaveta").hidden = true; document.body.style.overflow = ""; devolverFoco(); }

  // ---------- Compra (janela em 3 passos) ----------
  const compra = { passo: 1, dados: {}, horario: null, depois: false };
  function abrirJanela(titulo) { $("#janelaTitulo").textContent = titulo; $("#janela").hidden = false; document.body.style.overflow = "hidden"; }
  function fecharJanela() { $("#janela").hidden = true; document.body.style.overflow = ""; devolverFoco(); }
  const nPassos = () => (online() ? 3 : 2);
  const etapa = (n) => (nPassos() > 1 ? `<p class="etapa">Etapa ${n} de ${nPassos()}</p>` : "");
  const passos = (n, de) => { $("#janelaCorpo").scrollTop = 0; $("#passos").innerHTML = Array.from({ length: de }, (_, i) => `<span class="${i < n ? "feito" : ""}"></span>`).join(""); };

  // Identificador desta visita (aleatório, sem dado pessoal): liga o carrinho com contato ao pedido e evita duplicar.
  function idVisita() {
    try {
      let v = sessionStorage.getItem("sl_visita");
      if (!/^[A-Za-z0-9_-]{16,40}$/.test(v || "")) { const b = new Uint8Array(16); crypto.getRandomValues(b); v = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join(""); sessionStorage.setItem("sl_visita", v); }
      return v;
    } catch { return ""; }
  }
  // Depois dos dados: guarda o carrinho com nome e WhatsApp. Se a pessoa não pagar, a equipe recebe como lead para ajudar.
  function avisarCarrinho(d) {
    const sid = idVisita(); if (!sid) return;
    try { fetch("/api/publico/site/carrinho", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sid, nome: d.nome, tel: d.tel, email: d.email, itens: carrinho, forma, cupom: cupom ? cupom.codigo : "", utm: lerUtm() }), keepalive: true, credentials: "omit" }).catch(() => {}); } catch (e) { /* ignore */ }
  }

  function iniciarCompra() {
    $("#gaveta").hidden = true; // sem devolver o foco: ele vai para a janela da compra
    medir("InitiateCheckout", { currency: "BRL", value: totalFinal() });
    try { Object.assign(compra.dados, JSON.parse(sessionStorage.getItem("sl_dados") || "{}")); } catch { /* ignore */ }
    compra.passo = 1; compra.horario = null; compra.depois = false; compra.aceite = false; compra.marketing = false;
    abrirJanela("Seus dados"); passoVivo("dados"); passoDados();
  }

  // Resumo do pedido no topo de "Seus dados": o que está levando e quanto dá, sem precisar lembrar do carrinho. O reembolso fica no carrinho e na revisão.
  function resumoPedido() {
    const ls = linhas(); const mx = maxParcelas(); const t = totalFinal(); const desc = Math.round((bruto() - t) * 100) / 100;
    return `<div class="resumo resumo-pedido">
        ${ls.map((x) => `<div><span>${esc(x.nome)}</span><b>${BRL(x.valor)}</b></div>`).join("")}
        ${desc > 0 ? `<div class="desc"><span>${cupom ? `Cupom ${esc(cupom.codigo)}` : "Desconto progressivo"}</span><b>− ${BRL(desc)}</b></div>` : ""}
        <div class="t"><span>Total</span><span>${BRL(t)}${forma === "parcelado" && mx > 1 ? ` <small>em até ${mx}x de ${BRL(t / mx)}</small>` : ""}</span></div>
      </div>`;
  }

  function passoDados() {
    passos(1, nPassos()); $("#janelaTitulo").textContent = "Seus dados";
    const d = compra.dados;
    // Cada campo tem o seu espaço de erro logo embaixo, ligado a ele para o leitor de tela.
    const campo = (id, nome, rotulo, extra, dica = "") => `<div class="campo"><label for="${id}">${rotulo}</label><input id="${id}" name="${nome}" ${extra} required aria-describedby="${dica ? `h${id} ` : ""}e${id}" value="${esc(d[nome] || "")}"><small class="erro-campo" id="e${id}" hidden></small>${dica ? `<small class="dica" id="h${id}">${dica}</small>` : ""}</div>`;
    $("#janelaCorpo").innerHTML = `
      ${etapa(1)}${resumoPedido()}
      <form class="form" id="fDados" novalidate>
        ${campo("cNome", "nome", "Nome completo", 'autocomplete="name"')}
        <div class="duas">
          ${campo("cTel", "tel", "WhatsApp com DDD", 'type="tel" inputmode="tel" autocomplete="tel" placeholder="(61) 90000-0000"')}
          ${campo("cEmail", "email", "E-mail", 'type="email" autocomplete="email"')}
        </div>
        <div class="duas">
          ${campo("cCpf", "cpf", "CPF", 'inputmode="numeric" placeholder="000.000.000-00"', "Para a nota fiscal e para achar o seu cadastro.")}
          ${campo("cNasc", "nasc", "Data de nascimento", 'type="date" autocomplete="bday"', `Compra só para maiores de ${C.legal.idadeMinima} anos.`)}
        </div>
        <p class="parcela">Pedimos só o necessário: nome, WhatsApp e e-mail para o cadastro, a confirmação da compra e o agendamento; CPF para a nota fiscal. Se a compra não for concluída, a equipe pode chamar você pelo WhatsApp para ajudar com este pedido. Veja a <a href="/privacidade" target="_blank">política de privacidade<span class="sr"> (abre em nova aba)</span></a>.</p>
        <div id="eDados" class="msg erro" role="alert" hidden></div>
        <div class="acoes-janela"><button type="button" class="btn" data-voltar-carrinho>Voltar ao carrinho</button><button class="btn primario">Continuar</button></div>
      </form>`;
    mascaraCpf($("#cCpf")); mascaraTel($("#cTel"));
    const REGRAS = {
      cNome: (v) => (v.trim().split(/\s+/).length < 2 ? "Escreva o nome e o sobrenome." : ""),
      cTel: (v) => (soDig(v).length < 10 ? "Escreva o WhatsApp com o DDD." : ""),
      cEmail: (v) => (/^\S+@\S+\.\S+$/.test(v.trim()) ? "" : "Escreva o e-mail completo, como nome@email.com."),
      cCpf: (v) => (!soDig(v) ? "Escreva o CPF." : cpfOk(v) ? "" : "Este CPF não confere. Veja se falta ou sobra um número."),
      cNasc: (v) => (!v ? "Escolha a data de nascimento." : idade(v) < C.legal.idadeMinima ? `A compra pelo site é só para maiores de ${C.legal.idadeMinima} anos. Menores podem ser atendidos com a mãe, o pai ou responsável: fale com a clínica pelo WhatsApp.` : ""),
    };
    // Mostra (ou tira) o erro de um campo. Devolve true quando está certo.
    const mostrarErro = (id) => {
      const el = $("#" + id); const t = REGRAS[id](el.value); const er = $("#e" + id);
      er.textContent = t; er.hidden = !t; el.setAttribute("aria-invalid", t ? "true" : "false"); return !t;
    };
    // Confere ao sair do campo preenchido; o erro some assim que fica certo. Campo vazio só cobra no "Continuar".
    Object.keys(REGRAS).forEach((id) => {
      const el = $("#" + id);
      el.addEventListener("blur", () => { if (el.value.trim()) mostrarErro(id); });
      el.addEventListener("input", () => { if (el.getAttribute("aria-invalid") === "true" && !REGRAS[id](el.value)) { mostrarErro(id); $("#eDados").hidden = true; } });
    });
    $("#fDados").onsubmit = (e) => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.target)); f.email = String(f.email).trim();
      const erros = Object.keys(REGRAS).filter((id) => !mostrarErro(id));
      const el = $("#eDados"); el.hidden = !erros.length;
      if (erros.length) {
        el.textContent = erros.length === 1 ? "Falta acertar 1 campo, marcado acima." : `Falta acertar ${erros.length} campos, marcados acima.`;
        $("#" + erros[0]).focus(); return;
      }
      compra.dados = f;
      try { sessionStorage.setItem("sl_dados", JSON.stringify(f)); } catch { /* ignore */ }
      avisarCarrinho(f);
      if (online()) passoHorario(); else passoRevisao();
    };
    // O foco vai para o título: com ele no campo, o teclado do celular já abria e tampava o resumo.
    setTimeout(() => $("#janelaTitulo").focus(), 30);
  }

  function passoHorario() {
    passos(2, 3); $("#janelaTitulo").textContent = "Horário da primeira sessão"; passoVivo("horario");
    $("#janelaCorpo").innerHTML = `
      ${etapa(2)}<p class="parcela">Sessão de cerca de ${duracao()} minutos. O horário fica reservado por ${C.reservaMinutos} minutos enquanto você paga e é confirmado quando o pagamento é aprovado.</p>
      <div id="seletor"></div>
      <label class="chk"><input type="checkbox" id="depois" ${compra.depois ? "checked" : ""}> Prefiro marcar o horário depois (pelo site ou WhatsApp)</label>
      <div class="acoes-janela"><button type="button" class="btn" id="voltar1">Voltar</button><button type="button" class="btn primario" id="ir3">Continuar</button></div>`;
    const sel = seletorHorario($("#seletor"), duracao(), (h) => { compra.horario = h; if (h) { compra.depois = false; $("#depois").checked = false; } }, compra.horario);
    $("#depois").onchange = (e) => { compra.depois = e.target.checked; if (compra.depois) { compra.horario = null; sel.limpar(); } };
    $("#voltar1").onclick = passoDados;
    $("#ir3").onclick = () => { if (!compra.horario && !compra.depois) { aviso("Escolha um horário ou marque para agendar depois"); return; } passoRevisao(); };
  }

  function passoRevisao() {
    passos(nPassos(), nPassos()); $("#janelaTitulo").textContent = "Revisar e pagar"; passoVivo("revisao");
    const ls = linhas(); const d = compra.dados;
    $("#janelaCorpo").innerHTML = `
      ${etapa(nPassos())}<div class="resumo">
        ${ls.map((x) => `<div><span>${esc(x.nome)}</span><b>${BRL(x.valor)}</b></div>`).join("")}
        ${descProg() ? `<div><span>Desconto progressivo (${String(PG().pct).replace(".", ",")}%)</span><b>− ${BRL(descProg())}</b></div>` : ""}
        ${cupom ? `<div><span>Cupom ${esc(cupom.codigo)}</span><b>− ${BRL(cupom.desconto)}</b></div>` : ""}
        <div class="t"><span>Total ${forma === "parcelado" ? `(cartão em até ${maxParcelas()}x)` : "(Pix ou cartão 1x)"}</span><span>${BRL(totalFinal())}</span></div>
      </div>
      <div class="resumo resumo-cliente">
        <div><span>Cliente</span><b>${esc(d.nome)}</b></div>
        <div><span>Primeira sessão</span><b>${!online() ? "Agendamento pelo WhatsApp" : compra.horario ? `${esc(fmtData(compra.horario.data))}, ${esc(compra.horario.hora)}` : "Vou marcar depois"}</b></div>
      </div>
      <label class="chk"><input type="checkbox" id="aceite" ${compra.aceite ? "checked" : ""}> <span>Li e aceito os <a href="/termos" target="_blank">termos de uso e compra</a>, a <a href="/cancelamento" target="_blank">política de cancelamento e reembolso</a> e a <a href="/privacidade" target="_blank">política de privacidade</a>.</span></label>
      <label class="chk"><input type="checkbox" id="marketing" ${compra.marketing ? "checked" : ""}> <span>Quero receber novidades e promoções da clínica por WhatsApp e e-mail (opcional; dá para cancelar quando quiser).</span></label>
      <p class="parcela">Compras pelo site podem ser canceladas em até 7 dias com devolução integral (Código de Defesa do Consumidor, art. 49).</p>
      <div id="ePag" class="msg erro" role="alert" hidden></div>
      <div class="acoes-janela"><button type="button" class="btn" id="voltar2">Voltar</button><button type="button" class="btn dourado" id="pagar">Ir para o pagamento</button></div>
      <p class="parcela" style="text-align:center">${forma === "parcelado" ? "Na próxima tela você paga no cartão de crédito, em ambiente seguro." : "Na próxima tela você paga com Pix ou cartão, em ambiente seguro."}</p>`;
    $("#voltar2").onclick = online() ? passoHorario : passoDados;
    $("#pagar").onclick = async (e) => {
      const b = e.currentTarget; const el = $("#ePag"); el.hidden = true;
      if (!$("#aceite").checked) { el.textContent = "Marque que aceita os termos para continuar."; el.hidden = false; return; }
      compra.aceite = true; compra.marketing = $("#marketing").checked;
      passoConfirmar(compra.marketing);
    };
  }

  // Antes de sair para o pagamento: quem preferir ajuda fala com a equipe
  // pelo WhatsApp, com a mensagem pronta (itens, forma e total). Quem continuar segue para o pagamento.
  function mensagemAjuda() {
    const ls = linhas(); const d = compra.dados;
    return [
      "Olá! Estava comprando pelo site e prefiro ajuda da equipe para finalizar o pagamento.",
      "",
      ...ls.map((x) => `• ${x.nome}: ${BRL(x.valor)}`),
      ...(descProg() ? [`• Desconto progressivo: − ${BRL(descProg())}`] : []),
      ...(cupom ? [`• Cupom ${cupom.codigo}: − ${BRL(cupom.desconto)}`] : []),
      `Total: ${BRL(totalFinal())} (${forma === "parcelado" ? `cartão em até ${maxParcelas()}x` : "Pix ou cartão 1x"})`,
      "",
      `Meu nome: ${d.nome}`,
    ].join("\n");
  }

  function passoConfirmar(marketing) {
    $("#janelaTitulo").textContent = "Tudo certo para pagar?"; passoVivo("confirmar");
    const zap = zapLink(mensagemAjuda());
    $("#janelaCorpo").innerHTML = `
      <p>Na próxima tela você paga em ambiente seguro, de uma instituição de pagamento autorizada pelo Banco Central${forma === "parcelado" ? `, no cartão de crédito em até ${maxParcelas()}x` : ", com Pix ou cartão"}. Total: <b>${BRL(totalFinal())}</b>.</p>
      ${zap ? `<div class="msg promo"><p style="margin:0"><b>Prefere ajuda para pagar?</b> Nossa equipe finaliza a compra com você pelo WhatsApp. A mensagem já vai pronta com o que você escolheu.</p></div>` : ""}
      <div id="ePag" class="msg erro" role="alert" hidden></div>
      <div class="acoes-janela coluna">
        <button type="button" class="btn dourado" id="pagar">Continuar para o pagamento</button>
        ${zap ? `<a class="btn ajuda-zap" id="ajudaZap" href="${esc(zap)}" target="_blank" rel="noopener">Falar com a equipe no WhatsApp<span class="sr"> (abre em nova aba)</span></a>` : ""}
        <button type="button" class="btn" id="voltar3">Voltar</button>
      </div>`;
    $("#voltar3").onclick = passoRevisao;
    if ($("#ajudaZap")) $("#ajudaZap").onclick = () => { contar("ajuda"); passoVivo("ajuda"); medir("Contact", { content_name: "ajuda para pagar" }); };
    $("#pagar").focus();
    $("#pagar").onclick = async (e) => {
      const b = e.currentTarget; const el = $("#ePag"); el.hidden = true;
      const d = compra.dados;
      b.disabled = true; b.textContent = "Abrindo o pagamento…";
      try {
        const r = await api("POST", "/api/publico/site/pedido", { ...d, sid: idVisita(), itens: carrinho, forma, cupom: cupom ? cupom.codigo : "", horario: compra.horario, aceite: true, marketing, utm: lerUtm() });
        try { localStorage.setItem("sl_ultimo_pedido", r.token); sessionStorage.removeItem("sl_dados"); } catch { /* ignore */ }
        carrinho = []; cupom = null; guardar();
        passoVivo("pagamento");
        location.href = r.url;
      } catch (err) {
        el.textContent = err.message; el.hidden = false; b.disabled = false; b.textContent = "Continuar para o pagamento";
        if (/horário/.test(err.message)) { compra.horario = null; setTimeout(passoHorario, 1800); }
        if (/Atualize/.test(err.message)) await carregar();
        if (/[Cc]upom/.test(err.message)) { cupom = null; cupomErro = err.message; }
      }
    };
  }

  // ---------- Seletor de dia e horário ----------
  function seletorHorario(el, dur, aoEscolher, inicial) {
    let dias = []; let mes = null; let dia = inicial?.data || null; let hora = inicial?.hora || null;
    el.innerHTML = `<div class="vazio">Buscando dias livres…</div>`;
    const desenhar = async () => {
      if (!dias.length) { el.innerHTML = `<div class="vazio">Não há horários livres nos próximos ${C.diasAgenda} dias. Fale com a clínica pelo WhatsApp.</div>`; return; }
      const [a, m] = mes.split("-").map(Number);
      const primeiro = new Date(a, m - 1, 1).getDay(); const nDias = new Date(a, m, 0).getDate();
      const meses = [...new Set(dias.map((d) => d.slice(0, 7)))];
      const idx = meses.indexOf(mes);
      let cel = ["D", "S", "T", "Q", "Q", "S", "S"].map((x) => `<span class="sem">${x}</span>`).join("") + "<span></span>".repeat(primeiro);
      for (let i = 1; i <= nDias; i++) {
        const ymd = `${mes}-${String(i).padStart(2, "0")}`; const livre = dias.includes(ymd);
        cel += `<button type="button" ${livre ? `class="livre" data-dia="${ymd}"` : "disabled"} aria-pressed="${ymd === dia}" aria-label="${fmtData(ymd)}${livre ? "" : ", sem horário"}">${i}</button>`;
      }
      el.innerHTML = `<div class="calendario"><div class="cal-topo"><button type="button" data-mes="-1" ${idx <= 0 ? "disabled" : ""} aria-label="Mês anterior">‹</button><b>${MESES[m - 1]} ${a}</b><button type="button" data-mes="1" ${idx >= meses.length - 1 ? "disabled" : ""} aria-label="Próximo mês">›</button></div><div class="cal-grade">${cel}</div></div><div id="horasDia"></div>`;
      el.querySelectorAll("[data-mes]").forEach((b) => { b.onclick = () => { mes = meses[idx + Number(b.dataset.mes)]; desenhar(); }; });
      el.querySelectorAll("[data-dia]").forEach((b) => { b.onclick = () => { dia = b.dataset.dia; hora = null; aoEscolher(null); desenhar(); }; });
      if (dia) {
        const box = $("#horasDia", el); box.innerHTML = `<p class="parcela" style="margin-top:12px">Carregando horários…</p>`;
        try {
          const { horarios } = await api("GET", `/api/publico/site/horarios?data=${dia}&dur=${dur}`);
          box.innerHTML = horarios.length
            ? `<p style="margin-top:14px"><b>${esc(fmtData(dia))}</b></p><div class="horas">${horarios.map((h) => `<button type="button" data-hora="${h}" aria-pressed="${h === hora}">${h}</button>`).join("")}</div>`
            : `<div class="vazio" style="margin-top:12px">Esse dia acabou de lotar. Escolha outro.</div>`;
          box.querySelectorAll("[data-hora]").forEach((b) => { b.onclick = () => { hora = b.dataset.hora; box.querySelectorAll("[data-hora]").forEach((x) => x.setAttribute("aria-pressed", x === b)); aoEscolher({ data: dia, hora }); }; });
        } catch (e) { box.innerHTML = `<div class="msg erro">${esc(e.message)}</div>`; }
      }
    };
    api("GET", `/api/publico/site/dias?dur=${dur}`).then((r) => {
      dias = r.dias; if (dia && !dias.includes(dia)) { dia = null; hora = null; aoEscolher(null); }
      mes = (dia || dias[0] || new Date().toISOString().slice(0, 10)).slice(0, 7); desenhar();
    }).catch((e) => { el.innerHTML = `<div class="msg erro">${esc(e.message)}</div>`; });
    return { limpar() { dia = null; hora = null; desenhar(); } };
  }

  // ---------- Já sou cliente ----------
  let sessaoCli = null;
  function clienteEntrar() {
    const box = $("#areaCliente"); if (!box) return;
    if (sessaoCli) return clientePainel();
    box.innerHTML = `<div class="painel-cliente"><form class="form cartao" id="fCli" novalidate>
        <div class="campo"><label for="clCpf">CPF</label><input id="clCpf" name="cpf" inputmode="numeric" placeholder="000.000.000-00" required></div>
        <div class="campo"><label for="clNasc">Data de nascimento</label><input id="clNasc" name="nasc" type="date" required></div>
        <div id="eCli" class="msg erro" role="alert" hidden></div>
        <button class="btn primario">Ver minhas sessões</button>
      </form>
      <div class="parcela">Ainda não é cliente? <a href="#pacotes">Veja os pacotes</a> e marque a primeira sessão na hora da compra.${C.contato.whatsapp ? ` Dúvidas? <a href="${esc(zapLink("Olá! Vim pelo site."))}" target="_blank" rel="noopener">Fale no WhatsApp</a>.` : ""}</div></div>`;
    mascaraCpf($("#clCpf"));
    $("#fCli").onsubmit = async (e) => {
      e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); const el = $("#eCli"); el.hidden = true;
      if (!cpfOk(f.cpf) || !f.nasc) { el.textContent = "Confira o CPF e a data de nascimento."; el.hidden = false; return; }
      const b = e.submitter || $("#fCli button"); b.disabled = true;
      try { sessaoCli = await api("POST", "/api/publico/site/cliente/entrar", f); sessaoCli.escolhido = null; clientePainel(); }
      catch (err) { el.textContent = err.message; el.hidden = false; }
      finally { b.disabled = false; }
    };
  }
  function clientePainel(msgOk) {
    const s = sessaoCli; const box = $("#areaCliente");
    const prox = s.proximas || [];
    box.innerHTML = `<div class="painel-cliente">
      <div class="form">
        <div class="cartao"><h3>Olá, ${esc(s.nome)}!</h3>
          ${msgOk ? `<div class="msg ok">${esc(msgOk)}</div>` : ""}
          <p class="parcela">Suas próximas sessões:</p>
          ${prox.length ? `<div class="proximas">${prox.map((a) => { const [, m, d] = a.data.split("-"); return `<div class="proxima"><div class="dia">${Number(d)}<small>${MESES[Number(m) - 1].slice(0, 3)}</small></div><div><b>${esc(a.hora)}</b> · ${esc(a.areas)}<small style="display:block;color:var(--muted)">${a.profissional ? `com ${esc(a.profissional)} · ` : ""}${a.status === "confirmado" ? "confirmada" : "agendada"}</small></div></div>`; }).join("")}</div>` : `<div class="vazio">Nenhuma sessão marcada.</div>`}
          <p class="parcela">Precisa remarcar ou cancelar? ${C.contato.whatsapp ? `<a href="${esc(zapLink("Olá! Preciso remarcar minha sessão."))}" target="_blank" rel="noopener">Fale no WhatsApp</a>` : "Fale com a clínica"}.</p>
          <button type="button" class="link" id="sairCli">Sair</button>
        </div>
      </div>
      <div class="form">
        <h3>Marcar nova sessão</h3>
        ${s.pacotes.length ? s.pacotes.map((p) => `<button type="button" class="pacote-cli" data-pac="${esc(p.id)}" aria-pressed="${s.escolhido === p.id}" ${p.disponiveis > 0 && !p.vencido ? "" : "disabled"}>
            <div><b>${esc(p.nome)}</b><small>${esc(p.areas.join(", "))}</small>${p.vitalicio ? `<small>Vitalício · sessões ilimitadas · ${p.feitas} ${p.feitas === 1 ? "feita" : "feitas"}${p.disponiveis > 0 ? "" : " · próxima já marcada"}</small>` : `<small>${p.feitas} de ${p.total} ${p.total === 1 ? "sessão feita" : "sessões feitas"}${p.vencido ? " · validade terminou" : p.disponiveis > 0 ? ` · ${p.disponiveis} para marcar` : " · todas já marcadas"}</small><div class="barra"><i style="width:${Math.round((p.feitas / Math.max(1, p.total)) * 100)}%"></i></div>`}</div></button>`).join("")
          : `<div class="vazio">Você não tem pacote com sessões disponíveis. <a href="#pacotes">Ver pacotes</a></div>`}
        <div id="selCli"></div>
        <div id="eAg" class="msg erro" role="alert" hidden></div>
        <button type="button" class="btn primario" id="confAg" hidden>Confirmar horário</button>
      </div></div>`;
    $("#sairCli").onclick = () => { sessaoCli = null; clienteEntrar(); };
    let h = null;
    box.querySelectorAll("[data-pac]").forEach((b) => { b.onclick = () => { s.escolhido = b.dataset.pac; clientePainel(); }; });
    if (s.escolhido) {
      const p = s.pacotes.find((x) => x.id === s.escolhido);
      seletorHorario($("#selCli"), p.duracao, (x) => { h = x; $("#confAg").hidden = !x; });
      $("#confAg").onclick = async (e) => {
        const b = e.currentTarget; b.disabled = true; $("#eAg").hidden = true;
        try {
          const r = await api("POST", "/api/publico/site/cliente/agendar", { token: s.token, pacoteId: p.id, ...h });
          Object.assign(sessaoCli, { pacotes: r.pacotes, proximas: r.proximas, escolhido: null });
          clientePainel(`Sessão marcada para ${fmtData(h.data)}, às ${h.hora}.`);
          $("#cliente").scrollIntoView();
        } catch (err) {
          if (/sessão terminou/.test(err.message)) { sessaoCli = null; clienteEntrar(); aviso(err.message); return; }
          $("#eAg").textContent = err.message; $("#eAg").hidden = false; b.disabled = false;
        }
      };
    }
  }

  // ---------- Página de retorno do pagamento ----------
  async function paginaPedido(tk) {
    const main = $("#conteudo");
    let tentativas = 0, statusVivo = "";
    const mostrar = async () => {
      let p;
      try { p = await api("GET", `/api/publico/site/pedido/${encodeURIComponent(tk)}`); }
      catch (e) { main.innerHTML = `<div class="pagina"><div class="status-pedido"><div class="icone-status erro">!</div><h1>Pedido não encontrado</h1><p>${esc(e.message)}</p><a class="btn" href="/">Voltar ao site</a></div></div>`; return; }
      const zap = zapLink(`Olá! Fiz um pedido no site (${p.nome}).`);
      const zapPago = zapLink(`Olá! Sou ${p.nome} e acabei de comprar pelo site: ${p.itens.map((x) => x.nome).join(" + ")}. Gostaria de agendar minha primeira sessão.`);
      const itens = `<div class="resumo">${p.itens.map((x) => `<div><span>${esc(x.nome)}</span><b>${BRL(x.valor)}</b></div>`).join("")}${p.cupom ? `<div><span>Cupom ${esc(p.cupom)}</span><b>− ${BRL(p.desconto)}</b></div>` : ""}<div class="t"><span>Total</span><span>${BRL(p.total)}</span></div></div>`;
      let html;
      if (p.status === "pago" && p.tipo === "vale") {
        html = `<div class="icone-status ok">${ICONE_OK.replace("<svg", '<svg width="34" height="34"')}</div><h1>Vale-presente pronto, ${esc(p.nome)}!</h1>
          ${p.vale?.codigo ? `<div class="msg ok">Código do vale para <b>${esc(p.vale.para)}</b>: <b class="codigo-vale">${esc(p.vale.codigo)}</b>${p.vale.validade ? `<br>Válido até ${esc(p.vale.validade.split("-").reverse().join("/"))}` : ""}</div>` : ""}
          ${itens}<p class="parcela">Mandamos o vale para o seu e-mail. Você pode imprimir ou enviar o link para quem vai ganhar. Para usar, a pessoa fala com a clínica e informa o código.</p>
          <div class="acoes-janela">${p.vale?.link ? `<a class="btn dourado" href="${esc(p.vale.link)}" target="_blank" rel="noopener">Ver e imprimir o vale</a>` : ""}<a class="btn" href="/">Voltar ao site</a></div>`;
      } else if (p.status === "pago") {
        html = `<div class="icone-status ok">${ICONE_OK.replace("<svg", '<svg width="34" height="34"')}</div><h1>Pagamento aprovado, ${esc(p.nome)}!</h1>
          ${p.horario ? `<div class="msg ok">Sua sessão está confirmada para <b>${esc(fmtData(p.horario.data))}, às ${esc(p.horario.hora)}</b>${p.horario.profissional ? ` com ${esc(p.horario.profissional)}` : ""}.</div>` : p.semHorario ? `<div class="msg alerta">O horário escolhido foi liberado porque o pagamento demorou. A equipe vai falar com você pelo WhatsApp para marcar outro.</div>` : online() ? `<div class="msg info">Agora é só marcar sua primeira sessão em <a href="/#cliente">Já sou cliente</a>, com seu CPF e data de nascimento.</div>` : `<div class="msg info">Agora é só agendar a sua primeira sessão com a nossa equipe pelo WhatsApp.</div>`}
          ${itens}<p class="parcela">Chegue 10 minutos antes, com a área depilada 1 dia antes. O comprovante do pagamento foi enviado para o seu e-mail.</p>
          <div class="acoes-janela"><a class="btn" href="/">Voltar ao site</a>${zapPago ? `<a class="btn ${p.horario ? "primario" : "dourado"}" href="${esc(zapPago)}" target="_blank" rel="noopener">${p.horario ? "Falar no WhatsApp" : "Agendar pelo WhatsApp"}</a>` : ""}</div>`;
      } else if (p.status === "aguardando") {
        html = `<div class="icone-status esperando">…</div><h1>Aguardando o pagamento</h1>
          <p>Assim que o pagamento for aprovado, esta página atualiza sozinha. Pagamentos por Pix costumam ser aprovados em poucos segundos.</p>
          ${p.horario ? `<div class="msg info">Horário reservado: <b>${esc(fmtData(p.horario.data))}, às ${esc(p.horario.hora)}</b>. A reserva vale até ${new Date(p.expiraEm).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}.</div>` : ""}
          ${itens}<div class="acoes-janela">${p.url ? `<a class="btn primario" href="${esc(p.url)}">Pagar agora</a>` : ""}<a class="btn" href="/">Voltar ao site</a></div>`;
      } else {
        html = `<div class="icone-status erro">!</div><h1>O prazo para pagamento terminou</h1>
          <p>Não recebemos a confirmação do pagamento a tempo e a reserva foi liberada. Se você pagou, fique tranquila: a equipe confere e entra em contato.</p>${itens}
          <div class="acoes-janela"><a class="btn primario" href="/#pacotes">Fazer novo pedido</a>${zap ? `<a class="btn" href="${esc(zap)}" target="_blank" rel="noopener">Falar no WhatsApp</a>` : ""}</div>`;
      }
      main.innerHTML = `<div class="pagina"><div class="status-pedido">${html}</div></div>`;
      if (p.status !== statusVivo) { statusVivo = p.status; passoVivo("pedido", p.status); }
      if (p.status === "aguardando" && tentativas++ < 40) setTimeout(mostrar, tentativas < 12 ? 5000 : 15000);
    };
    main.innerHTML = `<div class="carregando">Conferindo o pagamento…</div>`;
    mostrar();
  }

  // ---------- Cadastre-se e ganhe (cupom individual) ----------
  const pctCad = (v) => `${String(v).replace(".", ",")}%`;
  const regrasCad = (o) => `${o.minimo > 0 ? `Compra mínima de ${BRL(o.minimo)} no site. ` : "Só para compras no site. "}Um uso por pessoa, em até ${o.dias} ${o.dias === 1 ? "dia" : "dias"}. Não soma com outros cupons nem com o desconto progressivo.`;
  function desenharFaixaCadastro() {
    const el = $("#faixaCadastro"); if (!el) return;
    const g = cupomGuardado(); const o = C.cadastro;
    el.innerHTML = g ? `<div class="faixa-cadastro"><div class="secao"><p>Seu cupom <b>${esc(g.codigo)}</b> vale até ${esc(ddmm(g.fim))}</p><a class="btn pequeno" href="#pacotes">Usar agora</a></div></div>`
      : o ? `<div class="faixa-cadastro"><div class="secao"><p><strong>${esc(pctCad(o.pct))} de desconto</strong> na compra pelo site${o.minimo > 0 ? `, a partir de ${esc(BRL(o.minimo).replace(/,00$/, ""))}` : ""}</p><button type="button" class="btn pequeno" data-cadastro>Pegar cupom</button></div></div>` : "";
  }
  const ofertaVista = () => { try { return !!localStorage.getItem(LS_OFERTA); } catch (e) { return true; } }; // sem armazenamento: não insiste
  // Abre sozinha uma vez só, 20 segundos depois, e nunca por cima do carrinho, da compra ou de quem está digitando.
  function agendarCadastro() {
    if (!C.cadastro || cupomGuardado() || ofertaVista()) return;
    const tentar = () => {
      if (ofertaVista() || cupomGuardado()) return;
      const ocupada = !$("#janela").hidden || !$("#gaveta").hidden || document.hidden || $(".manequim.aberto") || $("#menuPrincipal.aberto") || $("#painelAcess:not([hidden])") || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || "");
      if (ocupada) { setTimeout(tentar, 5000); return; }
      abrirCadastro(false);
    };
    setTimeout(tentar, 20000);
  }
  function abrirCadastro(pediu) {
    const o = C.cadastro; if (!o) return;
    try { localStorage.setItem(LS_OFERTA, "1"); } catch (e) { /* ignore */ }
    guardarFoco(); $("#passos").innerHTML = ""; abrirJanela(`Cadastre-se e ganhe ${pctCad(o.pct)} de desconto`);
    $("#janelaCorpo").innerHTML = `
      <form class="form" id="fCadastro" novalidate>
        <p>O cupom aparece aqui na hora e vale também nos pacotes promocionais.</p>
        <div class="campo"><label for="kNome">Nome</label><input id="kNome" name="nome" autocomplete="name" maxlength="100" required></div>
        <div class="campo"><label for="kTel">WhatsApp com DDD</label><input id="kTel" name="tel" type="tel" inputmode="tel" autocomplete="tel-national" placeholder="(61) 90000-0000" required></div>
        <div class="campo-escondido" aria-hidden="true"><label for="kEmpresa">Não preencha</label><input id="kEmpresa" name="empresa" tabindex="-1" autocomplete="off"></div>
        <label class="chk"><input type="checkbox" name="aceite" required> <span>${esc(o.aceite)} <a href="/privacidade" target="_blank">Política de privacidade<span class="sr"> (abre em nova aba)</span></a></span></label>
        <div id="eCadastro" class="msg erro" role="alert" hidden></div>
        <button class="btn primario largo">Quero meu cupom</button>
        <p class="parcela">${esc(regrasCad(o))}</p>
      </form>`;
    mascaraTel($("#kTel"));
    $("#fCadastro").onsubmit = async (e) => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.target)); const el = $("#eCadastro"); el.hidden = true;
      const erro = (t) => { el.textContent = t; el.hidden = false; };
      if (String(f.nome).trim().length < 2) { $("#kNome").focus(); return erro("Informe o seu nome."); }
      if (!/^[1-9][1-9]9\d{8}$/.test(soDig(f.tel))) { $("#kTel").focus(); return erro("Confira o WhatsApp: DDD e celular com 9 dígitos."); }
      if (!f.aceite) return erro("Marque a caixinha de aceite para receber o cupom.");
      const b = e.target.querySelector("button"); b.disabled = true; b.textContent = "Gerando seu cupom…";
      try {
        const r = await api("POST", "/api/publico/site/cadastro", { nome: f.nome, tel: f.tel, empresa: f.empresa, aceite: true, utm: lerUtm() });
        try { localStorage.setItem(LS_CUPOM, JSON.stringify({ codigo: r.codigo, fim: r.fim })); } catch (err) { /* o código aparece na tela */ }
        cupomRecusado = false; Object.assign(compra.dados, { nome: f.nome, tel: f.tel });
        medir("Lead"); desenharFaixaCadastro();
        if (!$("#fCadastro")) { aviso(`Seu cupom: ${r.codigo}`); return; } // fechou a janela enquanto gerava
        cupomPronto(r);
      } catch (err) { erro(err.message); b.disabled = false; b.textContent = "Quero meu cupom"; }
    };
    setTimeout(() => (pediu ? $("#kNome") : $("#fecharJanela"))?.focus(), 30);
  }
  function cupomPronto(r) {
    const comItens = carrinho.length > 0;
    $("#janelaTitulo").textContent = "Seu cupom está pronto";
    $("#janelaCorpo").innerHTML = `
      <p>Ele entra sozinho no carrinho quando a compra chega ao mínimo. Anote o código se for comprar em outro aparelho.</p>
      <div class="cupom-pronto" role="status"><b id="codigoCupom">${esc(r.codigo)}</b><span>${esc(pctCad(r.pct))} de desconto, válido até ${esc(ddmm(r.fim))}</span></div>
      <button type="button" class="btn primario largo" id="usarCupom">${comItens ? "Ir para o carrinho" : "Escolher meu pacote"}</button>
      <button type="button" class="btn largo" id="copiarCupom">Copiar o código</button>
      <p class="parcela">${r.minimo > 0 ? `Compra mínima de ${BRL(r.minimo)} no site. ` : ""}Um uso só. Não soma com outros cupons nem com o desconto progressivo.</p>`;
    $("#usarCupom").onclick = () => { fecharJanela(); if (comItens) abrirGaveta(); else (document.getElementById("pacotes") || document.getElementById("promocoes"))?.scrollIntoView(); };
    $("#copiarCupom").onclick = async () => { try { await navigator.clipboard.writeText(r.codigo); aviso("Código copiado"); } catch (e) { const s = getSelection(); s.selectAllChildren($("#codigoCupom")); aviso("Código selecionado: agora é só copiar"); } };
    setTimeout(() => $("#usarCupom")?.focus(), 30);
  }

  // ---------- Vale-presente: compra pelo site ----------
  // Uma janela só: valor, para quem, mensagem e os dados de quem compra. O valor é conferido no servidor.
  function comprarVale(valorPre) {
    const V = C.vale; if (!V) return;
    const d = (() => { try { return JSON.parse(sessionStorage.getItem("sl_dados") || "{}"); } catch { return {}; } })();
    abrirJanela("Vale-presente"); passos(1, 1); passoVivo("vale");
    medir("InitiateCheckout", { currency: "BRL", value: +valorPre || V.valores[0] || V.minimo, content_name: "Vale-presente" });
    $("#janelaCorpo").innerHTML = `
      <form class="form" id="fVale" novalidate>
        <fieldset class="campo"><legend>Valor do vale</legend><div class="chips" role="group" aria-label="Valor do vale">${V.valores.map((v) => `<button type="button" data-vvalor="${v}" aria-pressed="${+valorPre === v}">${BRL(v)}</button>`).join("")}${V.livre ? `<button type="button" data-vvalor="" aria-pressed="${!valorPre || !V.valores.includes(+valorPre)}">Outro valor</button>` : ""}</div>
          ${V.livre ? `<div class="campo" id="vOutro" ${valorPre && V.valores.includes(+valorPre) ? "hidden" : ""}><label for="vValor">Valor em reais (de ${V.minimo} a ${V.maximo})</label><input id="vValor" type="number" inputmode="numeric" min="${V.minimo}" max="${V.maximo}" step="1" value="${valorPre && !V.valores.includes(+valorPre) ? esc(valorPre) : ""}"></div>` : ""}</fieldset>
        <div class="duas">
          <div class="campo"><label for="vPara">Para quem é o presente</label><input id="vPara" name="para" maxlength="100" required placeholder="Nome de quem vai ganhar"></div>
          <div class="campo"><label for="vMsg">Mensagem (opcional)</label><input id="vMsg" name="mensagem" maxlength="300" placeholder="Ex.: Feliz Natal! Você merece."></div>
        </div>
        <h3 class="sub-form">Seus dados (de quem compra)</h3>
        <div class="campo"><label for="vNome">Nome completo</label><input id="vNome" name="nome" autocomplete="name" required value="${esc(d.nome || "")}"></div>
        <div class="duas">
          <div class="campo"><label for="vTel">WhatsApp com DDD</label><input id="vTel" name="tel" type="tel" inputmode="tel" autocomplete="tel" required value="${esc(d.tel || "")}"></div>
          <div class="campo"><label for="vEmail">E-mail (o vale chega nele)</label><input id="vEmail" name="email" type="email" autocomplete="email" required value="${esc(d.email || "")}"></div>
        </div>
        <div class="duas">
          <div class="campo"><label for="vCpf">CPF</label><input id="vCpf" name="cpf" inputmode="numeric" placeholder="000.000.000-00" required value="${esc(d.cpf || "")}"></div>
          <div class="campo"><label for="vNasc">Data de nascimento</label><input id="vNasc" name="nasc" type="date" autocomplete="bday" required value="${esc(d.nasc || "")}"></div>
        </div>
        <label class="chk"><input type="checkbox" name="aceite"> <span>Li e aceito os <a href="/termos#vale" target="_blank">termos de uso e compra</a> (inclusive as regras do vale-presente) e a <a href="/privacidade" target="_blank">política de privacidade</a>.</span></label>
        <label class="chk"><input type="checkbox" name="marketing"> <span>Quero receber novidades e promoções da clínica por WhatsApp e e-mail (opcional).</span></label>
        <p class="parcela">${V.validadeMeses ? `O vale vale por ${V.validadeMeses} meses a partir da compra.` : "O vale não tem prazo para ser usado."} Ele vira crédito no cadastro de quem ganhou e não é trocado por dinheiro. Você pode desistir em até 7 dias, com devolução integral, se ele ainda não tiver sido usado.</p>
        <div id="eVale" class="msg erro" role="alert" hidden></div>
        <div class="acoes-janela"><button type="button" class="btn" id="vCancelar">Cancelar</button><button class="btn dourado" id="vPagar">Ir para o pagamento</button></div>
        <p class="parcela" style="text-align:center">Na próxima tela você paga com Pix ou cartão, em ambiente seguro.</p>
      </form>`;
    let valor = +valorPre || 0;
    mascaraCpf($("#vCpf")); mascaraTel($("#vTel"));
    $("#fVale").querySelectorAll("[data-vvalor]").forEach((b) => b.addEventListener("click", () => {
      $("#fVale").querySelectorAll("[data-vvalor]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      valor = +b.dataset.vvalor || 0; const o = $("#vOutro"); if (o) { o.hidden = !!valor; if (!valor) $("#vValor").focus(); }
    }));
    $("#vCancelar").onclick = fecharJanela;
    $("#fVale").onsubmit = async (e) => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.target));
      const erro = (t) => { const el = $("#eVale"); el.textContent = t; el.hidden = false; el.scrollIntoView({ block: "nearest" }); };
      const v = valor || +($("#vValor")?.value || 0);
      if (!v) return erro("Escolha o valor do vale.");
      if (!valor && (v < V.minimo || v > V.maximo || !Number.isInteger(v))) return erro(`Digite um valor inteiro entre ${V.minimo} e ${V.maximo} reais.`);
      if (!String(f.para || "").trim()) return erro("Informe para quem é o presente.");
      if (String(f.nome).trim().split(/\s+/).length < 2) return erro("Informe o seu nome completo.");
      if (soDig(f.tel).length < 10) return erro("Informe o WhatsApp com DDD.");
      if (!/^\S+@\S+\.\S+$/.test(f.email)) return erro("Informe um e-mail válido: o vale é enviado para ele.");
      if (!cpfOk(f.cpf)) return erro("Confira o CPF.");
      if (!f.nasc) return erro("Informe a data de nascimento.");
      if (idade(f.nasc) < C.legal.idadeMinima) return erro(`A compra pelo site é só para maiores de ${C.legal.idadeMinima} anos.`);
      if (!f.aceite) return erro("Marque que aceita os termos para continuar.");
      try { sessionStorage.setItem("sl_dados", JSON.stringify({ nome: f.nome, tel: f.tel, email: f.email, cpf: f.cpf, nasc: f.nasc })); } catch { /* ignore */ }
      const b = $("#vPagar"); b.disabled = true; b.textContent = "Abrindo o pagamento…";
      try {
        const r = await api("POST", "/api/publico/site/vale", { valor: v, para: f.para, mensagem: f.mensagem, nome: f.nome, tel: f.tel, email: f.email, cpf: f.cpf, nasc: f.nasc, aceite: true, marketing: !!f.marketing, utm: lerUtm() });
        location.href = r.url;
      } catch (err) { erro(err.message); b.disabled = false; b.textContent = "Ir para o pagamento"; }
    };
    setTimeout(() => ($("#fVale [aria-pressed=true]") || $("#vPara")).focus(), 30);
  }

  // ---------- Páginas legais: termos, privacidade, cancelamento e cookies ----------
  // Os textos usam os dados de Configurações > Site (razão social, CNPJ, regras de cancelamento…).
  const dataBR = (ymd) => String(ymd || "").split("-").reverse().join("/");
  function dadosLegais() {
    const c = C.contato; const L = C.legal;
    const nome = c.razaoSocial || C.clinica;
    const ident = `<b>${esc(nome)}</b>${c.razaoSocial && C.clinica && c.razaoSocial !== C.clinica ? ` (nome fantasia ${esc(C.clinica)})` : ""}${c.cnpj ? `, CNPJ ${esc(c.cnpj)}` : ""}${c.endereco ? `, com endereço em ${esc(c.endereco)}` : ""}`;
    const zap = c.whatsapp ? `<a href="${esc(zapLink("Olá! Vim pela página de políticas do site."))}" target="_blank" rel="noopener">WhatsApp ${esc(c.whatsapp)}</a>` : c.telefone ? `telefone ${esc(c.telefone)}` : "";
    const mail = c.email ? `<a href="mailto:${esc(c.email)}">${esc(c.email)}</a>` : "";
    const contato = [zap, mail && `e-mail ${mail}`].filter(Boolean).join(" ou ") || "os canais de atendimento da clínica";
    const emailDados = L.encarregadoEmail || c.email;
    const dpo = L.encarregadoNome
      ? `${esc(L.encarregadoNome)}${emailDados ? `, pelo e-mail <a href="mailto:${esc(emailDados)}">${esc(emailDados)}</a>` : ""}`
      : emailDados ? `a administração da clínica, pelo e-mail <a href="mailto:${esc(emailDados)}">${esc(emailDados)}</a>` : "a administração da clínica, pelos canais de atendimento";
    const versao = `<p class="parcela versao">Versão de ${esc(dataBR(L.versao))}. Se mudarmos este texto, a data acima muda; a versão que vale para a sua compra é a que você aceitou ao comprar.</p>`;
    return { c, L, nome, ident, contato, dpo, versao };
  }
  const voltar = `<p style="margin-top:28px"><a class="btn" href="/">Voltar ao site</a></p>`;

  function paginaTermos() {
    const { L, ident, contato, versao } = dadosLegais();
    return `<article class="pagina">
      <h1>Termos de uso e compra</h1>
      <p>Estes termos valem para o uso deste site e para as compras feitas nele, oferecidas por ${ident}. Ao comprar, você declara que leu e aceita estes termos, a <a href="/cancelamento">política de cancelamento e reembolso</a> e a <a href="/privacidade">política de privacidade</a>.</p>
      <h2>1. Uso do site</h2><p>O site mostra informações sobre a clínica, os preços das sessões e permite comprar sessões avulsas e pacotes. As fotos são ilustrativas e não representam resultado de tratamento. Não é permitido usar o site para fins ilegais, tentar acessar áreas restritas ou copiar o conteúdo (textos, marca e imagens) sem autorização.</p>
      <h2>2. O que você compra</h2><p>Sessões de depilação a laser, avulsas ou em pacotes, nas áreas e quantidades descritas no pedido. Os preços à vista e parcelados (com o valor total a prazo) aparecem antes do pagamento e valem os do momento da compra. Antes de pagar você vê o resumo do pedido; depois da aprovação, a confirmação aparece na tela${L.emailAutomatico ? " e chega por e-mail" : " e a instituição de pagamento envia o comprovante para o seu e-mail"}. A nota fiscal é emitida em seu nome.</p>
      <h2>3. Pagamento</h2><p>O pagamento é processado por uma instituição de pagamento autorizada pelo Banco Central, com Pix ou cartão. A clínica não recebe nem guarda os dados do seu cartão.</p>
      <h2>4. Idade mínima</h2><p>A compra pelo site é só para maiores de ${L.idadeMinima} anos. Menores de idade podem ser atendidos na clínica com autorização e presença da mãe, do pai ou responsável legal.</p>
      <h2>5. Avaliação e segurança</h2><p>Antes da primeira sessão a profissional faz uma avaliação (anamnese) para confirmar se o procedimento é indicado para você. Informe com sinceridade seu histórico de saúde, medicamentos, gravidez e exposição ao sol. Se houver contraindicação, a sessão não é feita e você escolhe entre crédito ou reembolso integral do que não foi usado.</p>
      <h2>6. Resultados</h2><p>A depilação a laser reduz os pelos de forma progressiva. O número de sessões e o resultado variam conforme o tipo de pele, a cor e a espessura dos pelos, fatores hormonais, medicamentos e a área tratada. A clínica se compromete a usar técnica e equipamentos adequados, mas <b>não garante um resultado específico nem a eliminação de 100% dos pelos</b>. Podem ser necessárias sessões além das do pacote ou de manutenção.</p>
      <h2>7. Agendamento, remarcação e faltas</h2><p>${online() ? `O horário escolhido na compra fica reservado por ${C.reservaMinutos} minutos e é confirmado quando o pagamento é aprovado. As demais sessões são marcadas pelo site, em “Já sou cliente”, ou com a equipe.` : `As sessões são agendadas com a equipe pelo WhatsApp ou telefone, conforme a disponibilidade da agenda.`} É preciso respeitar o intervalo indicado entre sessões. Para remarcar sem perder a sessão, avise com pelo menos ${L.remarcarHoras} horas de antecedência por ${contato}. Há tolerância de atraso de 15 minutos; depois disso, a sessão só é realizada se a clínica conseguir encaixe no mesmo dia.${L.faltaContaSessao ? " A falta sem aviso conta como sessão realizada do pacote, salvo motivo de força maior comprovado." : ""}</p>
      <h2>8. Cancelamento e reembolso</h2><p>Você pode desistir da compra em até 7 dias, com devolução integral, e cancelar o pacote depois disso, recebendo o valor das sessões não realizadas. As regras completas estão na <a href="/cancelamento">política de cancelamento e reembolso</a>.</p>
      <h2>9. Validade</h2><p>${L.validadeMeses ? `As sessões de pacote devem ser usadas em até ${L.validadeMeses} meses a partir da compra, salvo outro prazo indicado no pedido. Antes de vencer, avisamos você.` : "As sessões compradas não têm prazo de validade."}</p>
      <h2 id="vale">10. Vale-presente</h2><p>O vale-presente é um crédito no valor pago, para ser usado em sessões ou pacotes da clínica pela pessoa indicada ou por quem receber o código. ${C.vale?.validadeMeses ? `Ele vale por ${C.vale.validadeMeses} meses a partir da compra` : "O prazo de uso fica escrito no próprio vale"}. Para usar, a pessoa informa o código à clínica e o valor vira crédito no cadastro dela, descontado nas compras. O vale não é trocado por dinheiro e pode ser usado uma vez (se a compra for menor, o restante fica como crédito no cadastro até a validade). Quem comprou pode desistir em até 7 dias, com devolução integral, se o vale ainda não tiver sido usado. Guarde o código: quem tiver o código pode usar o vale.</p>
      <h2>11. Privacidade</h2><p>Seus dados são tratados conforme a <a href="/privacidade">política de privacidade</a> e a Lei Geral de Proteção de Dados (Lei 13.709/2018).</p>
      <h2>12. Lei aplicável e foro</h2><p>Valem as leis brasileiras, em especial o Código de Defesa do Consumidor. Qualquer questão pode ser levada ao foro da cidade onde você mora. Antes disso, fale com a gente: a maioria dos problemas se resolve rápido.</p>
      <h2>13. Contato</h2><p>Dúvidas e pedidos: ${contato}.</p>
      ${versao}${voltar}</article>`;
  }

  function paginaCancelamento() {
    const { L, ident, contato, versao } = dadosLegais();
    const desconto = L.descontoSessoesFeitas === "avulso"
      ? "As sessões já feitas são descontadas pelo preço da sessão avulsa da mesma área na tabela vigente na data da compra, sem passar do valor pago."
      : "As sessões já feitas são descontadas pelo valor proporcional que você pagou no pacote (valor pago dividido pelo número de sessões do pacote).";
    return `<article class="pagina">
      <h1>Cancelamento e reembolso</h1>
      <p>Regras para desistir da compra, cancelar pacotes e pedir reembolso de compras feitas com ${ident}.</p>
      <h2>Desistência em até 7 dias (direito de arrependimento)</h2><p>Em compras pela internet, você pode desistir em até <b>7 dias corridos</b> a partir da compra, sem precisar dar motivo (Código de Defesa do Consumidor, art. 49). Devolvemos <b>todo o valor pago</b>, inclusive taxas. Se você já fez alguma sessão nesse período a seu pedido, descontamos apenas o valor proporcional dessa sessão.</p>
      <h2>Cancelamento depois de 7 dias</h2><p>Você pode cancelar o pacote a qualquer momento. Devolvemos o valor das sessões não realizadas. ${desconto}${L.multaCancelamentoPct > 0 ? ` Sobre o valor a devolver é cobrada multa de ${L.multaCancelamentoPct}%, que não se aplica quando o cancelamento for por contraindicação de saúde ou por falha da clínica.` : " Não cobramos multa."}</p>
      <h2>Contraindicação ou falha da clínica</h2><p>Se a avaliação mostrar que o procedimento não é indicado para você, ou se a clínica não puder prestar o serviço, você escolhe entre crédito ou reembolso integral do valor não usado, sem desconto nem multa.</p>
      <h2>Como e quando o dinheiro volta</h2><p>Devolvemos pelo mesmo meio de pagamento em até <b>${L.prazoReembolsoDias} dias</b> depois de confirmado o pedido: Pix é devolvido na mesma conta; no cartão de crédito pedimos o estorno à instituição de pagamento, e o valor aparece na fatura conforme o banco emissor (em geral na fatura seguinte ou na outra).</p>
      <h2>Remarcação e faltas</h2><p>Remarque com pelo menos ${L.remarcarHoras} horas de antecedência por ${contato}. Há tolerância de atraso de 15 minutos; depois disso, a sessão só é realizada se a clínica conseguir encaixe no mesmo dia.${L.faltaContaSessao ? " A falta sem aviso conta como sessão realizada, salvo motivo de força maior comprovado." : " Faltas não descontam sessões do pacote."}</p>
      ${L.validadeMeses ? `<h2>Validade</h2><p>Sessões de pacote valem por ${L.validadeMeses} meses a partir da compra.</p>` : ""}
      <h2 id="pedir">Pedir desistência ou cancelamento</h2><p>Preencha o formulário abaixo ou fale por ${contato}. Você recebe um número de protocolo na hora${L.emailAutomatico ? " e uma confirmação por e-mail" : ""}.</p>
      ${formPedido(["arrependimento", "cancelamento"])}
      ${versao}${voltar}</article>`;
  }

  function paginaPrivacidade() {
    const { c, L, ident, contato, dpo, versao } = dadosLegais();
    const m = C.medicao || {};
    return `<article class="pagina">
      <h1>Política de privacidade</h1>
      <p>Esta política explica, em linguagem simples, como ${ident} trata os seus dados pessoais, conforme a Lei Geral de Proteção de Dados (LGPD, Lei 13.709/2018).</p>
      <h2>Quem cuida dos seus dados</h2><p>A clínica é a controladora dos dados. Para qualquer assunto sobre os seus dados, fale com ${dpo}, ou use o <a href="#direitos">formulário no fim desta página</a>.</p>
      <h2>Quais dados coletamos</h2><ul>
        <li><b>Na compra pelo site:</b> nome, CPF, data de nascimento, WhatsApp, e-mail e os itens do pedido. Não pedimos mais do que isso. Se você preencher os dados e não concluir o pagamento, guardamos nome, WhatsApp, e-mail e os itens escolhidos (sem CPF e sem data de nascimento) para a equipe poder ajudar com aquela compra.</li>
        <li><b>Na navegação:</b> endereço IP, data e hora da compra e, se você aceitar os cookies de medição, a campanha ou anúncio de onde veio. Enquanto você navega, registramos também, por poucos minutos e sem identificar você, as etapas por onde passa no site (veja “Movimento no site”, abaixo).</li>
        <li><b>Na clínica:</b> ficha de cadastro, avaliação de saúde (anamnese), registros das sessões, contrato assinado e, só com a sua autorização por escrito, fotos de antes e depois.</li>
        <li><b>Nas conversas:</b> mensagens trocadas com a clínica pelo WhatsApp.</li></ul>
      <h2>Para que usamos e com qual base legal</h2>
      <div class="tabela-legal" role="region" aria-label="Finalidades e bases legais" tabindex="0"><table><thead><tr><th scope="col">Finalidade</th><th scope="col">Base legal (LGPD)</th></tr></thead><tbody>
        <tr><td>Cadastro, compra, agendamento, lembretes e atendimento</td><td>Execução de contrato (art. 7º, V)</td></tr>
        <tr><td>Ajudar a concluir uma compra que você começou e não terminou (contato da equipe pelo WhatsApp ou e-mail sobre aquele pedido; não é promoção)</td><td>Procedimentos preliminares a contrato, a seu pedido (art. 7º, V)</td></tr>
        <tr><td>Nota fiscal e registros contábeis</td><td>Obrigação legal (art. 7º, II)</td></tr>
        <tr><td>Avaliação de saúde e prontuário, para atender com segurança</td><td>Tutela da saúde e obrigação legal (art. 11, II, “a” e “f”)</td></tr>
        <tr><td>Segurança, prevenção a fraudes e registros de acesso</td><td>Legítimo interesse e Marco Civil da Internet (art. 7º, IX; Lei 12.965/2014)</td></tr>
        <tr><td>Cadastro no site para ganhar um cupom (nome e WhatsApp), para gerar o cupom e a equipe chamar você pelo WhatsApp</td><td>Consentimento na caixinha do cadastro (art. 7º, I), que você pode retirar quando quiser</td></tr>
        <tr><td>Novidades e promoções por WhatsApp e e-mail</td><td>Consentimento (art. 7º, I), que você pode retirar quando quiser</td></tr>
        <tr><td>Ver em tempo real em que etapa do site cada visita está, sem nome e sem IP, para saber se o site está funcionando e ajudar quem tiver dificuldade na compra</td><td>Legítimo interesse (art. 7º, IX), com opção de não aparecer</td></tr>
        <tr><td>Contagem de acessos, carrinhos e compras iniciadas, sem dados pessoais</td><td>Legítimo interesse, dados anonimizados (art. 7º, IX; art. 12)</td></tr>
        <tr><td>Medição de visitas e anúncios${[m.metaPixelId && "Meta", (m.googleAnalyticsId || m.gtmId) && "Google"].filter(Boolean).length ? ` (${[m.metaPixelId && "Meta", (m.googleAnalyticsId || m.gtmId) && "Google"].filter(Boolean).join(" e ")})` : ""}</td><td>Consentimento no aviso de cookies (art. 7º, I)</td></tr>
        <tr><td>Fotos de antes e depois</td><td>Consentimento específico e por escrito (art. 11, I)</td></tr>
      </tbody></table></div>
      <p><b>Inteligência artificial:</b> a clínica usa assistentes de inteligência artificial com regras fixas. O assistente do WhatsApp se apresenta como automático, só consulta a agenda e as cobranças da própria pessoa que está escrevendo e passa para a equipe questões de saúde, reclamações e negociações. As análises internas de vendas e finanças usam só números totais, sem nome, CPF ou telefone. Prontuário e avaliação de saúde não são enviados à inteligência artificial. Fotos de clientes só são divulgadas com autorização por escrito, e imagens criadas por inteligência artificial nunca são apresentadas como cliente ou resultado real.</p>
      ${textoMovimento()}
      <p>Não vendemos dados. Não usamos dados de saúde para publicidade. Não tomamos decisões sobre você só com base em tratamento automatizado; se usarmos atendimento automático no WhatsApp, você pode pedir para falar com uma pessoa a qualquer momento.</p>
      <h2>Com quem compartilhamos</h2><p>Só com empresas que nos ajudam a prestar o serviço, e só com o necessário:</p><ul>
        <li><b>Instituição de pagamento autorizada pelo Banco Central:</b> processa os pagamentos (Pix e cartão);</li>
        <li><b>Hostinger:</b> servidor do site e do sistema da clínica (no Brasil) e serviço de e-mail da clínica, usado para responder mensagens e enviar confirmações e recibos;</li>
        <li><b>Meta (WhatsApp, Instagram e Facebook):</b> mensagens pelo WhatsApp; se você chegou por um anúncio, informamos à Meta que houve uma compra, com e-mail e telefone cifrados${m.metaPixelId ? "; e o Meta Pixel, se você aceitar os cookies de medição" : ""};</li>
        <li><b>Anthropic:</b> inteligência artificial usada, quando ligada, para ajudar a responder mensagens do WhatsApp e para a equipe consultar as informações da clínica. Pelos termos dela, os dados enviados não são usados para treinar a inteligência artificial;</li>
        <li><b>VLibras (Governo Federal):</b> tradutor de Libras. Só é carregado se você ligar no botão Acessibilidade; nesse caso o seu navegador se conecta ao vlibras.gov.br e o texto que você mandar traduzir é enviado a esse serviço. Nada é enviado antes do seu pedido;</li>
        <li><b>Google Maps:</b> mapa da página "Como chegar". Só é carregado se você clicar em "Mostrar o mapa aqui"; nesse caso o seu navegador se conecta ao Google, que pode registrar o seu IP e usar cookies próprios. Os botões "Abrir no Google Maps", "Traçar rota" e "Abrir no Waze" só abrem o serviço escolhido em outra aba quando você clica;</li>
        ${m.googleAnalyticsId || m.gtmId ? "<li><b>Google:</b> Google Tag Manager e Google Analytics, só se você aceitar os cookies de medição;</li>" : ""}
        <li><b>Receita Federal e órgãos públicos:</b> emissão de nota fiscal e quando a lei exigir.</li></ul>
      <p>Alguns desses serviços guardam dados em servidores fora do Brasil (por exemplo, nos Estados Unidos e na União Europeia). Nesses casos usamos empresas que oferecem garantias de proteção compatíveis com a LGPD (art. 33).</p>
      <h2>Por quanto tempo guardamos</h2><ul>
        <li>Cadastro, compras e contratos: enquanto você for cliente e por 5 anos depois do último atendimento (prazos do Código de Defesa do Consumidor e das leis fiscais);</li>
        <li>Prontuário e avaliação de saúde: pelo prazo exigido pelas normas de saúde (até 20 anos);</li>
        <li>Registros de acesso ao site: 6 meses (Marco Civil da Internet);</li>
        <li>Compra começada e não concluída: os itens escolhidos ficam guardados por até 30 dias e o contato com a equipe por até 6 meses, se você não virar cliente. Para não receber esse contato, é só responder pedindo ou usar o formulário no fim desta página;</li>
        <li>Cadastro para ganhar o cupom: nome, WhatsApp e o registro do seu aceite (com data, IP e navegador, como prova) por até 6 meses, se você não virar cliente;</li>
        <li>Movimento no site: só na memória do servidor, apagado 30 minutos depois da sua última ação;</li>
        <li>Consentimento para promoções e cookies de medição: até você retirar.</li></ul>
      <p>Depois desses prazos, os dados são apagados ou anonimizados.</p>
      <h2>Seus direitos</h2><p>Você pode, a qualquer momento e sem custo: confirmar se tratamos seus dados; ter acesso a eles; corrigir dados errados ou desatualizados; pedir a anonimização, o bloqueio ou a exclusão de dados desnecessários; pedir a portabilidade; saber com quem compartilhamos; retirar o consentimento; e se opor a um tratamento (LGPD, art. 18). Respondemos em até 15 dias. Alguns dados precisam ser mantidos por obrigação legal (como prontuário e dados fiscais), e nesse caso explicamos o motivo. Você também pode reclamar na Autoridade Nacional de Proteção de Dados (ANPD), em <a href="https://www.gov.br/anpd" target="_blank" rel="noopener">gov.br/anpd</a>.</p>
      <h2>Crianças e adolescentes</h2><p>O site não vende para menores de ${L.idadeMinima} anos. O atendimento de menores na clínica só acontece com autorização e presença da mãe, do pai ou responsável legal, no melhor interesse do menor (LGPD, art. 14).</p>
      <h2>Cookies</h2><p>Usamos só o armazenamento essencial para o site funcionar; cookies de medição só com o seu “Aceitar”. Veja a <a href="/cookies">política de cookies</a> ou <button type="button" class="link" data-prefs-cookies>mude suas preferências</button>.</p>
      <h2>Segurança</h2><p>Conexão segura (HTTPS), acesso ao sistema por login individual da equipe com verificação em 2 etapas, acesso aos dados de saúde só para quem atende, registro de todas as alterações e cópias de segurança. Se acontecer um incidente de segurança que possa causar risco ou dano relevante, avisamos você e a ANPD (art. 48).</p>
      <h2 id="direitos">Fazer um pedido sobre os seus dados</h2><p>Use o formulário abaixo${c.email || L.encarregadoEmail ? ` ou escreva para <a href="mailto:${esc(L.encarregadoEmail || c.email)}">${esc(L.encarregadoEmail || c.email)}</a>` : ""}. Você recebe um número de protocolo na hora. Para sua segurança, podemos pedir uma confirmação de identidade antes de enviar dados.</p>
      ${formPedido(["acesso", "correcao", "exclusao", "revogar", "outro"])}
      <p style="margin-top:14px">Outros contatos: ${contato}.</p>
      ${versao}${voltar}</article>`;
  }

  function paginaAcessibilidade() {
    const { versao, contato } = dadosLegais();
    return `<article class="pagina">
      <h1>Declaração de acessibilidade</h1>
      <p>A ${esc(C.clinica)} quer que todas as pessoas, com ou sem deficiência, consigam conhecer a clínica, escolher um pacote, comprar e agendar pelo site. Esta página conta o que já existe, como usar e como pedir ajuda.</p>
      <h2>Em que nos baseamos</h2>
      <ul>
        <li>Lei Brasileira de Inclusão (Lei nº 13.146/2015), art. 63, que exige sites acessíveis, com o símbolo de acessibilidade em destaque (o botão <b>Acessibilidade</b> no topo de todas as páginas);</li>
        <li>WCAG 2.1, nível AA, o padrão internacional de acessibilidade na internet;</li>
        <li>eMAG 3.1 (Modelo de Acessibilidade em Governo Eletrônico), a referência do Governo Federal, e o programa Acessibilidade Digital do gov.br.</li>
      </ul>
      <h2>O que o site oferece</h2>
      <ul>
        <li><b>Botão Acessibilidade</b> no topo: aumenta o texto (até 175%), liga o alto contraste, aumenta o espaçamento do texto, destaca links, troca a fonte por uma de leitura fácil e pausa animações. Suas escolhas ficam só no seu aparelho;</li>
        <li><b>Mapa de como chegar</b> na página de endereço, com botões para o Google Maps, rotas e Waze;</li>
        <li><b>Tradutor de Libras (VLibras)</b>, do Governo Federal, quando ligado pela clínica. Só é carregado se você pedir no painel;</li>
        <li><b>Atalhos de teclado</b>: <kbd>Alt</kbd>+<kbd>1</kbd> conteúdo, <kbd>Alt</kbd>+<kbd>2</kbd> menu, <kbd>Alt</kbd>+<kbd>3</kbd> pacotes e busca, <kbd>Alt</kbd>+<kbd>4</kbd> rodapé e <kbd>Alt</kbd>+<kbd>5</kbd> painel de acessibilidade. No Firefox, use <kbd>Alt</kbd>+<kbd>Shift</kbd>+número; no Mac, <kbd>Control</kbd>+<kbd>Option</kbd>+número;</li>
        <li><b>Links para pular blocos</b> no início da página, que aparecem ao apertar <kbd>Tab</kbd>;</li>
        <li>Uso completo só com o teclado, inclusive carrinho, compra e agendamento, com marcação visível do item em foco;</li>
        <li>Textos alternativos nas imagens com informação, rótulos em todos os campos de formulário, mensagens de erro lidas por leitores de tela e títulos organizados por nível;</li>
        <li>Cores com contraste mínimo de 4,5:1 para textos e 3:1 para bordas de campos e botões, e respeito às configurações do aparelho para mais contraste e menos movimento;</li>
        <li>Página que se adapta ao celular e ao zoom de até 200%, sem perder conteúdo.</li>
      </ul>
      <h2>Como foi verificado</h2>
      <p>Em ${esc(dataBR("2026-12-08"))}, fizemos testes automáticos de acessibilidade (axe-core) nas páginas do site, em computador e celular, e testes manuais de navegação só com o teclado e com zoom. Ainda não houve avaliação por pessoas com deficiência nem auditoria externa. Se você encontrar uma barreira, conte para nós: é assim que o site melhora.</p>
      <h2>Limitações conhecidas</h2>
      <ul>
        <li>O pagamento é feito no ambiente da instituição de pagamento, que tem a própria acessibilidade e não depende de nós. Se não conseguir pagar por lá, fale com a clínica: concluímos a compra com você por outro meio;</li>
        <li>O tradutor VLibras é um serviço de terceiros (Governo Federal) e traduz melhor textos curtos e simples;</li>
        <li>As páginas internas da equipe (login e sistema) e os documentos de contrato seguem as mesmas regras, mas ainda não foram avaliados com a mesma profundidade.</li>
      </ul>
      <h2>Encontrou uma barreira ou precisa de outro formato?</h2>
      <p>Fale com a gente por ${contato}. Conte qual página, o que você tentou fazer e qual aparelho ou leitor de tela usa. Respondemos em até 5 dias úteis e, se preciso, atendemos pelo canal que for melhor para você, inclusive por chamada de vídeo com intérprete de Libras combinada com antecedência.</p>
      <p><button type="button" class="btn" data-abrir-acess>Abrir o painel de acessibilidade</button></p>
      ${versao}${voltar}</article>`;
  }

  // Texto do "Movimento no site" (política de privacidade e de cookies), com o botão para não aparecer.
  function textoMovimento(titulo) {
    const gpc = (() => { try { return navigator.globalPrivacyControl === true; } catch (e) { return false; } })();
    const fora = vivoDesligado();
    const t = "Movimento no site (sem cookie)";
    return `${titulo ? `<h2 id="movimento">${t}</h2>` : `<p id="movimento"><b>${t}.</b>`} ${titulo ? "<p>" : ""}Enquanto você navega, o site informa ao nosso sistema as páginas e as etapas da compra por onde passa (por exemplo, “abriu o carrinho”), o pacote escolhido, o tipo de aparelho (celular ou computador) e de onde veio a visita (Instagram, Google etc.). Para isso usamos um código aleatório que só existe nesta aba do navegador e some quando você a fecha. Não guardamos o seu IP, não enviamos o que você digita e não ligamos esse código ao seu nome. Essas informações ficam só na memória do nosso servidor e são apagadas 30 minutos depois da sua última ação. Servem para a equipe saber se o site está funcionando e ajudar quem tiver dificuldade na compra (legítimo interesse, LGPD art. 7º, IX).</p>
      <p><b>Agora:</b> ${gpc ? "o seu navegador pediu privacidade (Global Privacy Control), então a sua navegação não aparece." : fora ? "você pediu para a sua navegação não aparecer." : "a sua navegação aparece para a equipe, sem identificar você."} ${gpc ? "" : `<button type="button" class="btn pequeno" data-vivo="${fora ? "sim" : "nao"}">${fora ? "Voltar a mostrar" : "Não mostrar minha navegação"}</button>`}</p>`;
  }
  function paginaCookies() {
    const { versao } = dadosLegais(); const m = C.medicao || {};
    const e = lerEscolha();
    return `<article class="pagina">
      <h1>Política de cookies</h1>
      <p>Cookies e armazenamento local são pequenos arquivos que o site guarda no seu navegador. Usamos o mínimo possível.</p>
      <p><b>Sua escolha atual:</b> ${e ? (e.medicao ? "você aceitou os cookies de medição" : "só os essenciais") : "você ainda não escolheu"}. <button type="button" class="btn pequeno" data-prefs-cookies>Mudar minhas preferências</button></p>
      <h2>Essenciais (sempre ligados)</h2><p>Sem eles o site não funciona. Não identificam você para publicidade.</p>
      <div class="tabela-legal" role="region" aria-label="Cookies essenciais" tabindex="0"><table><thead><tr><th scope="col">Nome</th><th scope="col">Para que serve</th><th scope="col">Duração</th></tr></thead><tbody>
        <tr><td>sl_carrinho</td><td>Guarda os itens do carrinho no seu navegador</td><td>Até você esvaziar o carrinho</td></tr>
        <tr><td>sl_cupom</td><td>Guarda o seu cupom de cadastro para ele entrar sozinho no carrinho</td><td>Até o cupom vencer ou ser usado</td></tr>
        <tr><td>sl_oferta</td><td>Lembra que você já viu a oferta de cadastro, para ela não abrir de novo</td><td>Até limpar o navegador</td></tr>
        <tr><td>sl_dados</td><td>Guarda os dados do formulário de compra enquanto você navega, para não precisar digitar de novo</td><td>Até fechar a aba ou concluir a compra</td></tr>
        <tr><td>sl_ultimo_pedido</td><td>Mostra a situação do seu último pedido</td><td>Até limpar o navegador</td></tr>
        <tr><td>sl_cookies</td><td>Lembra a sua escolha neste aviso</td><td>Até limpar o navegador</td></tr>
        <tr><td>sl_vivo</td><td>Código aleatório desta aba para o “Movimento no site” (não identifica você)</td><td>Até fechar a aba</td></tr>
        <tr><td>sl_aovivo</td><td>Lembra se você pediu “Não mostrar minha navegação”</td><td>Até limpar o navegador</td></tr>
        <tr><td>sl_acess</td><td>Lembra as suas escolhas do botão Acessibilidade (tamanho do texto, contraste etc.)</td><td>Até limpar o navegador</td></tr>
        <tr><td>sl_sessao</td><td>Login da equipe da clínica (só na área da equipe)</td><td>Até 7 dias</td></tr>
      </tbody></table></div>
      ${textoMovimento("h2")}
      <h2>Contagem de acessos (sem cookie)</h2>
      <p>O site conta, por dia, quantas vezes foi acessado, quantas vezes algo foi colocado no carrinho e quantas compras foram iniciadas, e de qual tipo de origem veio o acesso (Instagram, Google, direto etc.). Essa contagem não usa cookie, não guarda IP, não identifica ninguém e só serve para saber se o site está funcionando. Por isso ela acontece mesmo se você escolher “Só os essenciais”.</p>
      <h2>Medição (só com o seu “Aceitar”)</h2>
      <div class="tabela-legal" role="region" aria-label="Cookies de medição" tabindex="0"><table><thead><tr><th scope="col">Nome</th><th scope="col">Para que serve</th><th scope="col">Duração</th></tr></thead><tbody>
        <tr><td>sl_utm</td><td>Anota a campanha ou anúncio de onde você veio, para sabermos quais divulgações funcionam</td><td>Até fechar a aba</td></tr>
        ${m.metaPixelId ? `<tr><td>_fbp (Meta Pixel)</td><td>Mede visitas e compras vindas de anúncios do Instagram e Facebook</td><td>3 meses</td></tr>` : ""}
        ${m.googleAnalyticsId ? `<tr><td>_ga, _ga_* (Google Analytics)</td><td>Conta visitas e páginas vistas, com IP anonimizado</td><td>Até 2 anos</td></tr>` : ""}
        ${m.gtmId ? `<tr><td>Google Tag Manager</td><td>Gerencia as etiquetas de medição de visitas e de anúncios do Google; os cookies que ele criar são de medição</td><td>Conforme cada etiqueta (até 2 anos)</td></tr>` : ""}
      </tbody></table></div>
      ${m.metaPixelId || m.googleAnalyticsId || m.gtmId ? "" : "<p>Hoje o site não usa Meta Pixel nem Google Analytics. Se passar a usar, eles só vão funcionar para quem aceitar.</p>"}
      <p>Você também pode apagar os cookies nas configurações do seu navegador.</p>
      ${versao}${voltar}</article>`;
  }

  // Formulário do canal da cliente (desistência, cancelamento e LGPD).
  function formPedido(tipos) {
    const T = C.legal.tiposPedido;
    return `<form class="form cartao form-pedido" data-form-pedido novalidate>
      <div class="campo"><label for="pTipo">O que você precisa?</label><select id="pTipo" name="tipo" required>${tipos.map((t) => `<option value="${t}">${esc(T[t])}</option>`).join("")}</select></div>
      <div class="campo"><label for="pNome">Nome completo</label><input id="pNome" name="nome" autocomplete="name" required></div>
      <div class="duas">
        <div class="campo"><label for="pEmail">E-mail</label><input id="pEmail" name="email" type="email" autocomplete="email"></div>
        <div class="campo"><label for="pTel">WhatsApp com DDD</label><input id="pTel" name="tel" type="tel" inputmode="tel" autocomplete="tel" placeholder="(61) 90000-0000"></div>
      </div>
      <div class="duas">
        <div class="campo"><label for="pCpf">CPF (opcional)</label><input id="pCpf" name="cpf" inputmode="numeric" placeholder="000.000.000-00" aria-describedby="hpCpf"><small class="dica" id="hpCpf">Ajuda a achar o seu cadastro mais rápido.</small></div>
        <div class="campo"><label for="pPedido">Número do pedido ou data da compra (opcional)</label><input id="pPedido" name="pedido" maxlength="60"></div>
      </div>
      <div class="campo"><label for="pMsg">Mensagem (opcional)</label><textarea id="pMsg" name="mensagem" rows="3" maxlength="2000"></textarea></div>
      <div class="campo-escondido" aria-hidden="true"><label for="pEmpresa">Não preencha</label><input id="pEmpresa" name="empresa" tabindex="-1" autocomplete="off"></div>
      <p class="parcela">Usamos estes dados só para responder ao seu pedido e guardamos o registro como comprovante. Informe e-mail ou WhatsApp.</p>
      <div class="msg erro" role="alert" hidden data-erro-pedido></div>
      <button class="btn primario">Enviar pedido</button>
    </form>`;
  }
  async function enviarPedido(form) {
    const f = Object.fromEntries(new FormData(form));
    const el = form.querySelector("[data-erro-pedido]"); el.hidden = true;
    const erro = (t) => { el.textContent = t; el.hidden = false; };
    if (String(f.nome).trim().split(/\s+/).length < 2) return erro("Informe o nome completo.");
    if (!f.email && soDig(f.tel).length < 10) return erro("Informe um e-mail ou um WhatsApp com DDD para a resposta.");
    if (f.email && !/^\S+@\S+\.\S+$/.test(f.email)) return erro("Confira o e-mail.");
    if (f.cpf && !cpfOk(f.cpf)) return erro("Confira o CPF (ou deixe em branco).");
    const b = form.querySelector("button"); b.disabled = true; b.textContent = "Enviando…";
    try {
      const r = await api("POST", "/api/publico/site/solicitacao", f);
      form.outerHTML = `<div class="msg ok" role="status" tabindex="-1" id="pedidoOk"><b>Pedido recebido.</b> Protocolo <b>${esc(r.protocolo)}</b>. Vamos responder até ${esc(dataBR(r.prazo))}${r.emailEnviado ? "; enviamos a confirmação para o seu e-mail" : ". Anote o protocolo: ele comprova a data do seu pedido"}.</div>`;
      $("#pedidoOk")?.focus();
    } catch (e) { erro(e.message); b.disabled = false; b.textContent = "Enviar pedido"; }
  }

  function paginaTexto(tipo) {
    const P = { termos: ["Termos de uso e compra", paginaTermos], privacidade: ["Política de privacidade", paginaPrivacidade], cancelamento: ["Cancelamento e reembolso", paginaCancelamento], cookies: ["Política de cookies", paginaCookies], acessibilidade: ["Declaração de acessibilidade", paginaAcessibilidade] }[tipo];
    document.title = `${P[0]} · ${C.clinica}`;
    $("#conteudo").innerHTML = P[1]();
    document.querySelectorAll("[data-form-pedido] input[name=cpf]").forEach(mascaraCpf);
    document.querySelectorAll("[data-form-pedido] input[name=tel]").forEach(mascaraTel);
    if (location.hash) setTimeout(() => document.getElementById(location.hash.slice(1))?.scrollIntoView(), 50);
  }

  // ---------- Rodapé ----------
  function rodape() {
    const c = C.contato; const L = C.legal;
    const legal = [c.razaoSocial || C.clinica, c.cnpj && `CNPJ ${c.cnpj}`, c.endereco].filter(Boolean).map(esc).join(" · ");
    $("#rodape").innerHTML = `<div class="secao">
      <div><img class="logo-rodape" src="/marca/logo-dourado.webp" alt="${esc(C.clinica)}" width="228" height="64" loading="lazy"><p>${esc(C.frase)}</p></div>
      <nav aria-label="Páginas do site"><h3>Site</h3><ul><li><a href="/#pacotes">Pacotes</a></li><li><a href="/#areas">Sessão avulsa</a></li><li><a href="/#cliente">Já sou cliente</a></li><li><a href="/#duvidas">Dúvidas frequentes</a></li></ul></nav>
      <nav aria-label="Guias"><h3>Guias</h3><ul><li><a href="/como-funciona-depilacao-a-laser">Como funciona</a></li><li><a href="/perguntas-frequentes">Perguntas frequentes</a></li><li><a href="/depilacao-a-laser-sobradinho">Como chegar</a></li></ul></nav>
      <nav aria-label="Políticas"><h3>Políticas</h3><ul><li><a href="/termos">Termos de uso e compra</a></li><li><a href="/cancelamento">Cancelamento e reembolso</a></li><li><a href="/privacidade">Privacidade (LGPD)</a></li><li><a href="/cookies">Cookies</a></li><li><a href="/acessibilidade">Acessibilidade</a></li><li><button type="button" class="link" data-prefs-cookies>Preferências de cookies</button></li><li><a href="/privacidade#direitos">Pedidos sobre seus dados</a></li></ul></nav>
      <div><h3>Contato</h3><ul>${c.whatsapp ? `<li><a href="${esc(zapLink("Olá! Vim pelo site."))}" target="_blank" rel="noopener">WhatsApp ${esc(c.whatsapp)}</a></li>` : ""}${c.telefone ? `<li><a href="tel:${esc(soDig(c.telefone))}">${esc(c.telefone)}</a></li>` : ""}${c.email ? `<li><a href="mailto:${esc(c.email)}">${esc(c.email)}</a></li>` : ""}${c.instagram ? `<li><a href="https://www.instagram.com/${esc(c.instagram.replace(/^@/, ""))}/" target="_blank" rel="noopener" aria-label="Instagram ${esc(c.instagram)} (abre em nova aba)">Instagram ${esc(c.instagram)}</a></li>` : ""}${C.google?.perfil ? `<li><a href="${esc(C.google.perfil)}" target="_blank" rel="noopener">Google</a></li>` : ""}</ul></div>
      <div class="legal"><p>${legal}</p>${L.responsavelTecnico ? `<p>Responsável técnico: ${esc(L.responsavelTecnico)}</p>` : ""}<p>Imagens ilustrativas${L.creditoImagens ? `: ${esc(L.creditoImagens)}` : ""}. Resultados variam de pessoa para pessoa. © ${new Date().getFullYear()} ${esc(c.razaoSocial || C.clinica)}. Todos os direitos reservados.</p></div>
    </div>`;
  }

  // ---------- Utilidades de formulário ----------
  function idade(nasc) {
    const [a, m, d] = String(nasc).split("-").map(Number); const h = new Date();
    return h.getFullYear() - a - ((h.getMonth() + 1 < m || (h.getMonth() + 1 === m && h.getDate() < d)) ? 1 : 0);
  }
  function cpfOk(c) {
    const d = soDig(c); if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false;
    for (const n of [9, 10]) { let s = 0; for (let i = 0; i < n; i++) s += Number(d[i]) * (n + 1 - i); if (((s * 10) % 11) % 10 !== Number(d[n])) return false; }
    return true;
  }
  function mascaraCpf(el) { el.addEventListener("input", () => { const d = soDig(el.value).slice(0, 11); el.value = d.replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d{1,2})$/, "$1-$2"); }); }
  function mascaraTel(el) { el.addEventListener("input", () => { const d = soDig(el.value).slice(0, 11); el.value = d.length > 10 ? d.replace(/(\d{2})(\d{5})(\d{0,4})/, "($1) $2-$3") : d.replace(/(\d{2})(\d{0,4})(\d{0,4})/, (m, a, b, c) => `(${a}) ${b}${c ? "-" + c : ""}`); }); }

  // ---------- Eventos ----------
  document.addEventListener("click", (e) => {
    const t = e.target;
    const add = t.closest("[data-add]"); if (add) { alternar(add.dataset.add, add.dataset.id); return; }
    const rm = t.closest("[data-rm]"); if (rm) { alternar(rm.dataset.rm, rm.dataset.id); return; }
    if (t.closest("[data-fechar]")) { fecharGaveta(); return; }
    if (t.closest("#abrirCarrinho, [data-ver-carrinho]")) { abrirGaveta(); return; }
    if (t.closest("#finalizar")) { iniciarCompra(); return; }
    const vl = t.closest("[data-vale]"); if (vl) { comprarVale(vl.dataset.vale); return; }
    if (t.closest("#tirarCupom")) { cupom = null; cupomErro = ""; cupomAviso = ""; cupomRecusado = true; desenharGaveta(); return; }
    if (t.closest("[data-cadastro]")) { abrirCadastro(true); return; }
    if (t.closest("[data-voltar-carrinho]")) { fecharJanela(); abrirGaveta(); return; }
    if (t.closest("#fecharJanela")) { fecharJanela(); return; }
    const ck = t.closest("[data-cookies]"); if (ck) { guardarEscolha(ck.dataset.cookies === "sim"); if (location.pathname === "/cookies") paginaTexto("cookies"); return; }
    if (t.closest("[data-prefs-cookies]")) { avisoCookies(true); }
    if (t.closest('a[href^="https://wa.me/"]') && !t.closest("#ajudaZap")) passoVivo("whatsapp");
    const vv = t.closest("[data-vivo]");
    if (vv) {
      if (vv.dataset.vivo === "nao") { passoVivo("saiu"); try { localStorage.setItem(LS_VIVO, "nao"); } catch (e) { /* ignore */ } }
      else { try { localStorage.removeItem(LS_VIVO); } catch (e) { /* ignore */ } }
      aviso(vv.dataset.vivo === "nao" ? "Pronto: a sua navegação não aparece mais" : "Pronto: a sua navegação volta a aparecer, sem identificar você");
      const leg = { "/privacidade": "privacidade", "/cookies": "cookies" }[location.pathname]; if (leg) paginaTexto(leg);
      setTimeout(() => document.getElementById("movimento")?.scrollIntoView(), 30);
    }
    if (t.closest("[data-abrir-acess]")) { window.sl11y?.abrir(); }
  });
  document.addEventListener("submit", async (e) => {
    if (e.target.id !== "formCupom") return;
    e.preventDefault();
    const campo = $("#campoCupom"); const b = e.target.querySelector("button[type=submit]");
    const codigo = (campo?.value || "").trim().toUpperCase();
    if (!codigo) { cupomErro = "Digite o código do cupom."; desenharGaveta(); return; }
    if (b) { b.disabled = true; b.textContent = "Conferindo…"; }
    await conferirCupom(codigo);
    desenharGaveta();
    if (!cupom) { const c = $("#campoCupom"); if (c) { c.value = codigo; c.focus(); } } else aviso("Cupom aplicado");
  });
  document.addEventListener("submit", (e) => { const f = e.target.closest("[data-form-pedido]"); if (f) { e.preventDefault(); enviarPedido(f); } });
  document.addEventListener("change", (e) => { if (e.target.name === "forma") { forma = e.target.value; if (cupom) conferirCupom(cupom.codigo).then(desenharGaveta); else aplicarGuardado().then(desenharGaveta); } });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") { if (!$("#janela").hidden) fecharJanela(); else fecharGaveta(); } if (e.key === "Tab") prenderFoco(e); });

  async function carregar() {
    // Os dados vêm embutidos na página (mais rápido); sem eles, busca na API.
    const emb = document.getElementById("dadosSite");
    try { C = emb ? JSON.parse(emb.textContent) : null; } catch { C = null; }
    if (!C) C = await api("GET", "/api/publico/site");
    const ids = new Set([...C.areas.map((a) => "area:" + a.id), ...C.pacotes.map((p) => "pacote:" + p.id), ...(C.combos || []).map((c) => "combo:" + c.id)]);
    // Pacote que passou a valer pelo preço da promoção: troca no carrinho salvo, sem repetir.
    carrinho = carrinho.map((x) => (x.tipo === "pacote" && C.trocas?.[x.id] ? { ...x, id: C.trocas[x.id] } : x)).filter((x, i, l) => ids.has(`${x.tipo}:${x.id}`) && l.findIndex((y) => y.tipo === x.tipo && y.id === x.id) === i); guardar();
  }

  (async () => {
    try { await carregar(); } catch (e) { $("#conteudo").innerHTML = `<div class="pausado"><h1>Site em manutenção</h1><p class="parcela" style="margin-top:12px">Voltamos em instantes.</p></div>`; return; }
    document.querySelectorAll("[data-nome]").forEach((el) => { el.textContent = C.clinica; });
    if (C.contato.whatsapp) { const z = $("#zap"); z.href = zapLink("Olá! Vim pelo site."); z.hidden = false; }
    rodape(); atualizarCarrinho(); avisoCookies(); iniciarMedicao();
    if (!location.pathname.startsWith("/pedido/")) contar("acesso");
    { const c = location.pathname; passoVivo("entrou", document.body.dataset.conteudo ? "conteudo" : c === "/" ? "inicio" : c.startsWith("/pedido/") ? "pedido" : ["/termos", "/privacidade", "/cancelamento", "/cookies", "/acessibilidade"].includes(c) ? "legal" : "outra"); }
    window.sl11y?.mostrarLibras(C.vlibras !== false);
    // Mapa da página "Como chegar": só carrega (e só então fala com o Google) quando a visitante clica.
    document.addEventListener("click", (e) => {
      const b = e.target.closest("[data-mapa-abrir]"); if (!b) return;
      const box = b.closest("[data-mapa-src]"); if (!box) return;
      const f = document.createElement("iframe");
      f.src = box.dataset.mapaSrc; f.title = "Mapa com a localização da clínica"; f.loading = "lazy"; f.referrerPolicy = "no-referrer";
      box.replaceChildren(f);
    });
    if (document.body.dataset.conteudo) return; // páginas de conteúdo já vêm prontas do servidor
    const caminho = location.pathname;
    if (caminho.startsWith("/pedido/")) return paginaPedido(caminho.split("/").pop());
    const legais = { "/termos": "termos", "/privacidade": "privacidade", "/cancelamento": "cancelamento", "/cookies": "cookies", "/acessibilidade": "acessibilidade" };
    if (legais[caminho]) return paginaTexto(legais[caminho]);
    if (caminho !== "/") {
      $("#conteudo").innerHTML = `<div class="pagina"><div class="status-pedido"><h1>Página não encontrada</h1><p>O endereço pode ter mudado ou ter sido digitado errado.</p><div class="acoes-janela"><a class="btn primario" href="/">Ir para o início</a><a class="btn" href="/#pacotes">Ver pacotes</a></div></div></div>`;
      return;
    }
    if (!C.ativo) { $("#conteudo").innerHTML = `<div class="pausado"><h1>${esc(C.clinica)}</h1><p class="parcela" style="margin-top:12px">As vendas pelo site estão pausadas no momento.${C.contato.whatsapp ? ` <a href="${esc(zapLink("Olá! Vim pelo site."))}" target="_blank" rel="noopener">Fale com a gente no WhatsApp</a>.` : ""}</p></div>`; return; }
    inicio();
  })();
})();

// Menu recolhido no celular (botão "Menu" no topo).
(() => {
  const btn = document.getElementById("btnMenu"), menu = document.getElementById("menuPrincipal");
  if (!btn || !menu) return;
  const fechar = () => { menu.classList.remove("aberto"); btn.setAttribute("aria-expanded", "false"); };
  btn.addEventListener("click", () => { const abre = !menu.classList.contains("aberto"); menu.classList.toggle("aberto", abre); btn.setAttribute("aria-expanded", String(abre)); });
  menu.addEventListener("click", (e) => { if (e.target.closest("a")) fechar(); });
  // Tocar fora também fecha (o toque que fecha não aciona o que está embaixo).
  document.addEventListener("click", (e) => { if (menu.classList.contains("aberto") && !menu.contains(e.target) && !btn.contains(e.target)) { fechar(); if (!e.target.closest(".topo")) { e.preventDefault(); e.stopPropagation(); } } }, true);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && menu.classList.contains("aberto")) { fechar(); btn.focus(); } });
  matchMedia("(min-width:1241px)").addEventListener("change", fechar);
})();
