(function () {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const msg = (t, tipo = "erro") => { const m = $("#msg"); m.textContent = t || ""; m.className = "msg " + tipo; m.hidden = !t; };
  async function post(url, corpo) {
    const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", "X-SL": "1" }, credentials: "same-origin", body: JSON.stringify(corpo) });
    let j = {}; try { j = await r.json(); } catch (e) { /* vazio */ }
    if (!r.ok) throw new Error(j.erro || "Não foi possível concluir.");
    return j;
  }
  function mostrar(id) { ["#fEntrar", "#fConfigurar", "#fTrocar"].forEach((f) => ($(f).hidden = f !== id)); const i = $(id).querySelector("input"); if (i) i.focus(); }
  function enviar(form, fn) {
    form.addEventListener("submit", async (e) => {
      e.preventDefault(); msg("");
      const b = form.querySelector("button[type=submit]"); b.disabled = true;
      try { await fn(Object.fromEntries(new FormData(form))); } catch (err) { msg(err.message); } finally { b.disabled = false; }
    });
  }
  enviar($("#fEntrar"), async (d) => {
    const r = await post("/api/entrar", { login: d.login, senha: d.senha });
    if (r.trocarSenha) { $("#fTrocar").atual.value = d.senha; mostrar("#fTrocar"); msg("Senha temporária aceita. Agora crie a sua.", "info"); }
    else location.href = "/sistema";
  });
  enviar($("#fConfigurar"), async (d) => {
    if (d.senha !== d.conf) throw new Error("As senhas não são iguais.");
    await post("/api/configurar", { nome: d.nome, login: d.login, senha: d.senha, codigo: d.codigo || "" });
    location.href = "/sistema";
  });
  enviar($("#fTrocar"), async (d) => {
    if (d.nova !== d.conf) throw new Error("As senhas novas não são iguais.");
    await post("/api/eu/senha", { atual: d.atual, nova: d.nova });
    location.href = "/sistema";
  });
  (async () => {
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
