/* Menu lateral que recolhe e abre (no computador). Só muda a aparência: os links, a busca e a conta continuam
   os mesmos. A escolha fica guardada neste navegador. No celular o menu já é a faixa de cima e o botão some. */
(function () {
  const K = "sl_menuFechado", root = document.documentElement;
  const btn = document.getElementById("menuToggle"), nav = document.getElementById("nav");
  if (!btn) return;
  let fechado = false;
  try { fechado = localStorage.getItem(K) === "1"; } catch (e) { /* sem armazenamento: começa aberto */ }
  function aplicar() {
    root.classList.toggle("menu-fechado", fechado);
    const t = fechado ? "Abrir o menu" : "Recolher o menu";
    btn.setAttribute("aria-expanded", String(!fechado));
    btn.setAttribute("aria-label", t);
    btn.title = t;
  }
  aplicar();
  btn.addEventListener("click", () => {
    fechado = !fechado;
    try { localStorage.setItem(K, fechado ? "1" : "0"); } catch (e) { /* segue */ }
    aplicar();
  });
  // Com o menu recolhido, cada ícone mostra o nome da tela ao passar o mouse.
  function rotular() {
    if (!nav) return;
    nav.querySelectorAll("a").forEach((a) => { const l = a.querySelector(".lbl"); if (l && a.title !== l.textContent) a.title = l.textContent; });
  }
  if (nav) { rotular(); new MutationObserver(rotular).observe(nav, { childList: true }); }
})();
