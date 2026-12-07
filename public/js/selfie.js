/* Selfie da cliente ao assinar o contrato (sistema e página de assinatura pelo link).
   Usa a câmera frontal com prévia ao vivo; se o aparelho não deixar, abre a câmera/arquivo do celular.
   Quando o navegador sabe achar rostos (FaceDetector), confere se há um rosto na foto.
   A foto sai em JPEG de até 640 px, para não pesar. Uso: const s = SLSelfie.criar(elemento); s.foto() → dataURL ou "". */
(function () {
  "use strict";
  const LADO = 640;
  function reduzir(fonte, w, h) {
    const k = Math.min(1, LADO / Math.max(w, h));
    const cv = document.createElement("canvas");
    cv.width = Math.round(w * k); cv.height = Math.round(h * k);
    cv.getContext("2d").drawImage(fonte, 0, 0, cv.width, cv.height);
    return cv;
  }
  async function temRosto(cv) {
    if (!("FaceDetector" in window)) return true; // sem detector no navegador: a equipe confere a foto
    try { return (await new window.FaceDetector({ fastMode: true }).detect(cv)).length > 0; } catch { return true; }
  }
  function criar(el) {
    let foto = "", stream = null;
    el.classList.add("selfie");
    el.innerHTML = `<div class="sf-area"><video class="sf-video" playsinline muted hidden></video><img class="sf-img" alt="Selfie da cliente" hidden><div class="sf-vazio">Nenhuma foto ainda</div></div>
      <div class="sf-botoes"><button type="button" class="btn sf-abrir">Tirar selfie</button><button type="button" class="btn primary sf-capturar" hidden>Capturar</button><button type="button" class="btn sf-refazer" hidden>Refazer</button></div>
      <input type="file" accept="image/*" capture="user" class="sf-arquivo" hidden><p class="sf-msg" role="status"></p>`;
    const q = (s) => el.querySelector(s);
    const video = q(".sf-video"), img = q(".sf-img"), vazio = q(".sf-vazio"), msg = (t) => (q(".sf-msg").textContent = t || "");
    const parar = () => { if (stream) stream.getTracks().forEach((t) => t.stop()); stream = null; video.hidden = true; q(".sf-capturar").hidden = true; };
    const mostrar = (url) => { foto = url; img.src = url; img.hidden = false; vazio.hidden = true; q(".sf-abrir").hidden = true; q(".sf-refazer").hidden = false; };
    async function aceitar(cv) {
      if (!(await temRosto(cv))) { msg("Nenhum rosto foi encontrado. Centralize o rosto e tente de novo."); return false; }
      msg(""); mostrar(cv.toDataURL("image/jpeg", 0.8)); return true;
    }
    async function abrir() {
      msg(""); foto = ""; img.hidden = true;
      if (!navigator.mediaDevices?.getUserMedia) { q(".sf-arquivo").click(); return; }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
        video.srcObject = stream; video.hidden = false; vazio.hidden = true; await video.play();
        // Janela fechada sem capturar: desliga a câmera (a luz do aparelho apaga).
        const vigia = setInterval(() => { if (!stream) clearInterval(vigia); else if (!el.isConnected) { clearInterval(vigia); parar(); } }, 800);
        q(".sf-abrir").hidden = true; q(".sf-refazer").hidden = true; q(".sf-capturar").hidden = false;
      } catch {
        parar(); vazio.hidden = false;
        msg("Não foi possível abrir a câmera aqui. Escolha ou tire a foto pelo aparelho."); q(".sf-arquivo").click();
      }
    }
    q(".sf-abrir").onclick = abrir;
    q(".sf-refazer").onclick = abrir;
    q(".sf-capturar").onclick = async () => {
      if (!video.videoWidth) { msg("A câmera ainda está abrindo. Aguarde um instante."); return; }
      const cv = reduzir(video, video.videoWidth, video.videoHeight);
      if (await aceitar(cv)) parar();
    };
    q(".sf-arquivo").onchange = (e) => {
      const f = e.target.files?.[0]; e.target.value = "";
      if (!f || !/^image\//.test(f.type)) return;
      const im = new Image(); const u = URL.createObjectURL(f);
      im.onload = async () => { URL.revokeObjectURL(u); await aceitar(reduzir(im, im.naturalWidth, im.naturalHeight)); };
      im.onerror = () => { URL.revokeObjectURL(u); msg("Não foi possível ler essa foto."); };
      im.src = u;
    };
    return { foto: () => foto, parar };
  }
  window.SLSelfie = { criar };
})();
