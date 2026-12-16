// Recursos de acessibilidade do site (Lei Brasileira de Inclusão, art. 63; eMAG e WCAG 2.1 AA):
// botão com o símbolo de acessibilidade no topo, painel com tamanho do texto, alto contraste, espaçamento,
// destaque de links, fonte legível e pausa de animações, atalhos de teclado e tradutor de Libras (VLibras).
// As escolhas ficam só neste aparelho (localStorage "sl_acess"); nada é enviado para a clínica.
(() => {
  "use strict";
  const LS = "sl_acess";
  const PADRAO = { fonte: 0, contraste: false, espaco: false, links: false, legivel: false, parar: false };
  const NIVEIS_FONTE = [100, 115, 130, 150, 175];
  const html = document.documentElement;
  const $ = (s, el = document) => el.querySelector(s);

  let painel, botao, ultimoFoco;
  let pref = { ...PADRAO };
  try { pref = { ...PADRAO, ...JSON.parse(localStorage.getItem(LS) || "{}") }; } catch (e) { /* sem armazenamento */ }
  // Quem já pede menos movimento no aparelho recebe isso sem precisar ligar aqui.
  // O alto contraste NÃO liga sozinho (o celular costuma reportar "contraste maior" sem a pessoa ter pedido): só pelo botão.
  const escolheu = (() => { try { return localStorage.getItem(LS) !== null; } catch (e) { return false; } })();
  if (!escolheu) {
    try {
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) pref.parar = true;
    } catch (e) { /* navegador antigo */ }
  }
  const guardar = () => { try { localStorage.setItem(LS, JSON.stringify(pref)); } catch (e) { /* ignore */ } };

  function aplicar() {
    pref.fonte = Math.max(0, Math.min(NIVEIS_FONTE.length - 1, Number(pref.fonte) || 0));
    html.style.setProperty("--a11y-escala", String(NIVEIS_FONTE[pref.fonte] / 100));
    html.classList.toggle("a11y-escala", pref.fonte > 0);
    html.classList.toggle("a11y-contraste", !!pref.contraste);
    html.classList.toggle("a11y-espaco", !!pref.espaco);
    html.classList.toggle("a11y-links", !!pref.links);
    html.classList.toggle("a11y-legivel", !!pref.legivel);
    html.classList.toggle("a11y-parar", !!pref.parar);
    atualizarPainel();
  }
  aplicar(); // roda antes de a página aparecer, para não piscar

  // ---------- Painel ----------
  const TOGGLES = [
    ["contraste", "Alto contraste", "Fundo preto, letras brancas e links amarelos."],
    ["espaco", "Espaçamento do texto", "Mais espaço entre letras, palavras e linhas."],
    ["links", "Destacar links", "Sublinha e engrossa todos os links."],
    ["legivel", "Fonte de leitura fácil", "Troca as fontes do site por uma letra simples e aberta."],
    ["parar", "Pausar animações", "Tira movimentos e transições da página."],
  ];
  function montar() {
    if ($("#btnAcess")) return;
    const carrinho = $("#abrirCarrinho");
    botao = document.createElement("button");
    botao.type = "button"; botao.id = "btnAcess"; botao.className = "btn-acess";
    botao.setAttribute("aria-haspopup", "dialog"); botao.setAttribute("aria-expanded", "false"); botao.setAttribute("aria-controls", "painelAcess");
    botao.setAttribute("aria-keyshortcuts", "Alt+5");
    botao.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="10.4" fill="none" stroke="currentColor" stroke-width="1.7"/><circle cx="12" cy="6.4" r="1.7" fill="currentColor"/><path d="M6.4 9.4c3.8 1.1 7.4 1.1 11.2 0M12 10v4.1m0 0-2.6 5m2.6-5 2.6 5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg><span>Acessibilidade</span>`;
    if (carrinho) carrinho.parentNode.insertBefore(botao, carrinho); else document.body.prepend(botao);

    painel = document.createElement("div");
    painel.id = "painelAcess"; painel.className = "painel-acess"; painel.hidden = true;
    painel.setAttribute("role", "dialog"); painel.setAttribute("aria-labelledby", "tituloAcess");
    painel.innerHTML = `
      <div class="pa-topo"><h2 id="tituloAcess" tabindex="-1">Acessibilidade</h2><button type="button" class="fechar" data-a11y="fechar" aria-label="Fechar o painel de acessibilidade">×</button></div>
      <div class="pa-corpo">
        <section aria-labelledby="paFonte">
          <h3 id="paFonte">Tamanho do texto</h3>
          <div class="pa-fonte" role="group" aria-labelledby="paFonte">
            <button type="button" class="pa-btn" data-a11y="fonte-menos" aria-label="A−, diminuir o texto">A−</button>
            <output id="paFonteNivel" aria-live="polite">100%</output>
            <button type="button" class="pa-btn" data-a11y="fonte-mais" aria-label="A+, aumentar o texto">A+</button>
          </div>
        </section>
        <section aria-labelledby="paOpcoes">
          <h3 id="paOpcoes">Leitura e navegação</h3>
          <ul class="pa-lista">${TOGGLES.map(([k, nome, dica]) => `<li><button type="button" class="pa-opcao" data-a11y-toggle="${k}" aria-pressed="false"><span class="pa-nome">${nome}</span><span class="pa-dica">${dica}</span><span class="pa-chave" aria-hidden="true"></span></button></li>`).join("")}</ul>
        </section>
        <section aria-labelledby="paLibras" id="secLibras" hidden>
          <h3 id="paLibras">Libras</h3>
          <button type="button" class="pa-opcao" data-a11y="libras" aria-pressed="false"><span class="pa-nome">Tradutor de Libras (VLibras)</span><span class="pa-dica">Traduz o texto do site para a Língua Brasileira de Sinais. Ao ligar, o seu navegador carrega o VLibras do Governo Federal (vlibras.gov.br).</span><span class="pa-chave" aria-hidden="true"></span></button>
          <p class="pa-dica" id="paLibrasEstado" role="status"></p>
        </section>
        <section aria-labelledby="paAtalhos">
          <h3 id="paAtalhos">Atalhos de teclado</h3>
          <dl class="pa-atalhos">
            <div><dt><kbd>Alt</kbd> + <kbd>1</kbd></dt><dd>Ir para o conteúdo</dd></div>
            <div><dt><kbd>Alt</kbd> + <kbd>2</kbd></dt><dd>Ir para o menu</dd></div>
            <div><dt><kbd>Alt</kbd> + <kbd>3</kbd></dt><dd>Ir para os pacotes e a busca</dd></div>
            <div><dt><kbd>Alt</kbd> + <kbd>4</kbd></dt><dd>Ir para o rodapé</dd></div>
            <div><dt><kbd>Alt</kbd> + <kbd>5</kbd></dt><dd>Abrir este painel</dd></div>
          </dl>
          <p class="pa-dica">No Firefox, use <kbd>Alt</kbd> + <kbd>Shift</kbd> + o número. No Mac, use <kbd>Control</kbd> + <kbd>Option</kbd> + o número.</p>
        </section>
        <div class="pa-rodape"><button type="button" class="btn pequeno" data-a11y="redefinir">Voltar ao padrão</button><a class="btn pequeno" href="/acessibilidade">Declaração de acessibilidade</a></div>
      </div>`;
    document.body.appendChild(painel);
    atualizarPainel();
  }

  function atualizarPainel() {
    if (!painel) return;
    painel.querySelectorAll("[data-a11y-toggle]").forEach((b) => b.setAttribute("aria-pressed", pref[b.dataset.a11yToggle] ? "true" : "false"));
    const n = $("#paFonteNivel"); if (n) n.textContent = `${NIVEIS_FONTE[pref.fonte]}%`;
    const menos = painel.querySelector('[data-a11y="fonte-menos"]'); const mais = painel.querySelector('[data-a11y="fonte-mais"]');
    if (menos) menos.disabled = pref.fonte <= 0; if (mais) mais.disabled = pref.fonte >= NIVEIS_FONTE.length - 1;
  }

  function abrir() {
    montar(); if (!painel.hidden) { fechar(); return; }
    ultimoFoco = document.activeElement;
    painel.hidden = false; botao.setAttribute("aria-expanded", "true");
    $("#tituloAcess").focus();
  }
  function fechar(devolver = true) {
    if (!painel || painel.hidden) return;
    painel.hidden = true; botao.setAttribute("aria-expanded", "false");
    if (devolver) (botao || ultimoFoco)?.focus();
  }

  // ---------- Libras (VLibras) ----------
  // Só é baixado quando a pessoa pede. O endereço do VLibras é liberado na política de segurança apenas
  // nas páginas públicas e só se "Tradutor de Libras" estiver ligado em Configurações > Site.
  const VL_RAIZ = "https://vlibras.gov.br/app";
  let vlEstado = "parado"; // parado | carregando | pronto | erro
  function estadoLibras(txt) { const e = $("#paLibrasEstado"); if (e) e.textContent = txt || ""; }
  function ligarLibras() {
    const b = painel?.querySelector('[data-a11y="libras"]');
    if (vlEstado === "pronto") { window.VLibrasWidget?.open?.(); return; }
    if (vlEstado === "carregando") return;
    vlEstado = "carregando"; estadoLibras("Carregando o tradutor de Libras…");
    const sc = document.createElement("script");
    sc.src = `${VL_RAIZ}/vlibras-plugin.js`; sc.async = true;
    sc.onload = () => {
      try {
        new window.VLibras.Widget(VL_RAIZ);
        vlEstado = "pronto"; b?.setAttribute("aria-pressed", "true");
        estadoLibras("Tradutor de Libras ligado. Use o botão do VLibras na lateral da tela.");
        setTimeout(() => { window.VLibrasWidget?.open?.(); fechar(false); }, 700);
      } catch (e) { falhaLibras(); }
    };
    sc.onerror = falhaLibras;
    document.head.appendChild(sc);
  }
  function falhaLibras() { vlEstado = "erro"; estadoLibras("Não foi possível carregar o tradutor de Libras agora. Tente de novo mais tarde."); }

  // ---------- Atalhos (eMAG): Alt+1 conteúdo, Alt+2 menu, Alt+3 busca, Alt+4 rodapé, Alt+5 este painel ----------
  function irPara(el) {
    if (!el) return;
    if (!el.hasAttribute("tabindex") && !/^(A|BUTTON|INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) el.setAttribute("tabindex", "-1");
    el.scrollIntoView({ block: "start" }); el.focus({ preventScroll: true });
  }
  const ALVO = {
    1: () => $("#conteudo"),
    2: () => $("#menuPrincipal a") || $("#rodape nav a"),
    3: () => $("#buscaPacote") || $("#buscaArea") || $("#pacotes") || $("#conteudo"),
    4: () => $("#rodape"),
  };
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && painel && !painel.hidden) { fechar(); return; }
    if (!e.altKey || e.ctrlKey || e.metaKey) return;
    const m = /^(?:Digit|Numpad)([1-5])$/.exec(e.code || ""); if (!m) return;
    e.preventDefault();
    if (m[1] === "5") { abrir(); return; }
    fechar(false); irPara(ALVO[m[1]]());
  });

  document.addEventListener("click", (e) => {
    const t = e.target;
    if (t.closest("#btnAcess")) { abrir(); return; }
    const tg = t.closest("[data-a11y-toggle]");
    if (tg) { const k = tg.dataset.a11yToggle; pref[k] = !pref[k]; guardar(); aplicar(); return; }
    const a = t.closest("[data-a11y]");
    if (a) {
      const k = a.dataset.a11y;
      if (k === "fechar") fechar();
      else if (k === "fonte-mais") { pref.fonte = Math.min(NIVEIS_FONTE.length - 1, pref.fonte + 1); guardar(); aplicar(); }
      else if (k === "fonte-menos") { pref.fonte = Math.max(0, pref.fonte - 1); guardar(); aplicar(); }
      else if (k === "redefinir") { pref = { ...PADRAO }; guardar(); aplicar(); }
      else if (k === "libras") ligarLibras();
      return;
    }
    // Clique fora do painel fecha (sem roubar o foco de quem clicou).
    if (painel && !painel.hidden && !painel.contains(t)) fechar(false);
  });

  // O link "pacotes" só faz sentido onde a seção existe (na página inicial).
  function ajustarPulos() { const a = $('.pular-links a[href="#pacotes"]'); if (a) a.hidden = !document.getElementById("pacotes"); }
  const conteudo = () => $("#conteudo");
  function observar() { const c = conteudo(); if (!c) return; ajustarPulos(); new MutationObserver(ajustarPulos).observe(c, { childList: true, subtree: true }); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", observar); else observar();

  // O site avisa quando o catálogo carregou e se o tradutor de Libras está ligado nas configurações.
  window.sl11y = { abrir, montar, mostrarLibras(sim) { montar(); const s = $("#secLibras"); if (s) s.hidden = !sim; } };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", montar); else montar();
})();
