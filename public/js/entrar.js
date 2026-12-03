(function () {
  "use strict";
  // Volta para a tela em que a pessoa estava quando a sessão venceu.
  const destino = () => { let h = ""; try { h = sessionStorage.getItem("sl_volta") || ""; sessionStorage.removeItem("sl_volta"); } catch (e) { /* segue */ } return "/sistema" + (/^#[\w\-/=&%.]*$/.test(h) ? h : ""); };
  const $ = (s) => document.querySelector(s);
  const msg = (t, tipo = "erro") => { const m = $("#msg"); m.textContent = t || ""; m.className = "msg " + tipo; m.hidden = !t; };
  async function post(url, corpo) {
    const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", "X-SL": "1" }, credentials: "same-origin", body: JSON.stringify(corpo) });
    let j = {}; try { j = await r.json(); } catch (e) { /* vazio */ }
    if (!r.ok) throw new Error(j.erro || "Não foi possível concluir.");
    return j;
  }
  function mostrar(id) { ["#fEntrar", "#fConfigurar", "#fTrocar", "#fEsqueci", "#fRedefinir"].forEach((f) => ($(f).hidden = f !== id)); const i = $(id).querySelector("input"); if (i) i.focus(); }
  function enviar(form, fn) {
    form.addEventListener("submit", async (e) => {
      e.preventDefault(); msg("");
      const b = form.querySelector("button[type=submit]"); b.disabled = true;
      try { await fn(Object.fromEntries(new FormData(form))); } catch (err) { msg(err.message); } finally { b.disabled = false; }
    });
  }
  enviar($("#fEntrar"), async (d) => {
    let r;
    try { r = await post("/api/entrar", { login: d.login, senha: d.senha, codigo: d.codigo || "" }); }
    catch (e) { if ($("#lbCodigo2").hidden === false) $("#fEntrar").codigo.value = ""; throw e; }
    if (r.precisaCodigo) {
      const lb = $("#lbCodigo2"); lb.hidden = false; const i = lb.querySelector("input"); i.required = true; i.value = ""; i.focus();
      msg("Senha certa. Agora digite o código de 6 números do aplicativo autenticador.", "info");
      return;
    }
    if (r.trocarSenha) { $("#fTrocar").atual.value = d.senha; mostrar("#fTrocar"); msg("Senha temporária aceita. Agora crie a sua.", "info"); }
    else location.href = destino();
  });
  enviar($("#fConfigurar"), async (d) => {
    if (d.senha !== d.conf) throw new Error("As senhas não são iguais.");
    await post("/api/configurar", { nome: d.nome, login: d.login, senha: d.senha, codigo: d.codigo || "" });
    location.href = destino();
  });
  enviar($("#fTrocar"), async (d) => {
    if (d.nova !== d.conf) throw new Error("As senhas novas não são iguais.");
    await post("/api/eu/senha", { atual: d.atual, nova: d.nova });
    location.href = destino();
  });
  // Esqueci minha senha (só aparece se a administração ligou os e-mails).
  let tokenRedefinir = new URLSearchParams(location.search).get("redefinir") || "";
  if (tokenRedefinir) history.replaceState(null, "", "/entrar");
  enviar($("#fEsqueci"), async (d) => {
    const r = await post("/api/publico/senha/esqueci", { login: d.login });
    msg(r.msg, "info"); mostrar("#fEntrar");
  });
  enviar($("#fRedefinir"), async (d) => {
    if (d.nova !== d.conf) throw new Error("As senhas não são iguais.");
    await post("/api/publico/senha/redefinir", { token: tokenRedefinir, nova: d.nova });
    tokenRedefinir = ""; msg("Senha nova criada. Entre com ela.", "info"); mostrar("#fEntrar");
  });
  fetch("/api/publico/senha/disponivel").then((r) => r.json()).then((j) => {
    if (!j.ok) return;
    const p = $("#pEsqueci"); p.innerHTML = '<a href="#" id="aEsqueci">Esqueci minha senha</a>';
    $("#aEsqueci").onclick = (e) => { e.preventDefault(); msg(""); mostrar("#fEsqueci"); };
  }).catch(() => {});
  (async () => {
    if (tokenRedefinir) return mostrar("#fRedefinir");
    try {
      const r = await fetch("/api/estado"); const j = await r.json();
      $("#clinica").textContent = j.clinica || "Soft Laser";
      if (j.precisaConfigurar) {
        const lb = $("#lbCodigo"); lb.hidden = !j.pedeCodigo; lb.querySelector("input").required = !!j.pedeCodigo;
        return mostrar("#fConfigurar");
      }
      if (new URLSearchParams(location.search).has("trocar")) {
        const eu = await fetch("/api/eu", { credentials: "same-origin" });
        if (eu.ok) return mostrar("#fTrocar");
      }
      mostrar("#fEntrar");
    } catch (e) { msg("Não foi possível falar com o servidor. Confira se o sistema está aberto."); }
  })();
})();
