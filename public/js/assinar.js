(function () {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const tk = location.pathname.split("/").pop();
  const msg = (t, tipo = "erro") => { const m = $("#msg"); m.textContent = t || ""; m.className = "msg " + tipo; m.hidden = !t; };
  const cv = $("#sig"), ctx = cv.getContext("2d");
  let desenhando = false, desenhou = false;
  ctx.lineWidth = 2.6; ctx.lineCap = "round"; ctx.strokeStyle = "#111";
  const pos = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * cv.width / r.width, (e.clientY - r.top) * cv.height / r.height]; };
  cv.addEventListener("pointerdown", (e) => { desenhando = desenhou = true; cv.setPointerCapture(e.pointerId); const [x, y] = pos(e); ctx.beginPath(); ctx.moveTo(x, y); });
  cv.addEventListener("pointermove", (e) => { if (!desenhando) return; const [x, y] = pos(e); ctx.lineTo(x, y); ctx.stroke(); });
  ["pointerup", "pointercancel", "pointerleave"].forEach((ev) => cv.addEventListener(ev, () => (desenhando = false)));
  $("#limpar").onclick = () => { ctx.clearRect(0, 0, cv.width, cv.height); desenhou = false; };

  (async () => {
    const r = await fetch("/api/publico/contrato/" + encodeURIComponent(tk));
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { msg(j.erro || "Link inválido.", j.assinado ? "ok" : "erro"); return; }
    $("#clinica").textContent = j.clinica;
    $("#texto").textContent = j.texto;
    $("#f").nome.value = j.nome || "";
    $("#menor").hidden = !j.menor;
    $("#f").hidden = false;
  })().catch(() => msg("Não foi possível abrir o contrato. Tente de novo em instantes."));

  $("#f").addEventListener("submit", async (e) => {
    e.preventDefault(); msg("");
    const f = e.target;
    if (!f.aceite.checked) return msg("Marque que leu e concorda com o contrato.");
    if (!desenhou) return msg("Faça sua assinatura no quadro.");
    const b = f.querySelector("button[type=submit]"); b.disabled = true;
    try {
      const r = await fetch("/api/publico/contrato/" + encodeURIComponent(tk), {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nome: f.nome.value, cpf: f.cpf.value, assinatura: cv.toDataURL("image/png"), aceite: true }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.erro || "Não foi possível assinar.");
      f.hidden = true;
      msg("Contrato assinado. Obrigado! Você já pode fechar esta página.", "ok");
    } catch (err) { msg(err.message); b.disabled = false; }
  });
})();
