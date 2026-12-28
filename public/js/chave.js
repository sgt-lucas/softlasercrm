/* Entrar com Face ID, digital ou Windows Hello: conversa com o aparelho (WebAuthn). Usado em /entrar e em Minha conta.
   O servidor manda e recebe os dados em texto (base64url); o navegador trabalha com bytes. */
(function () {
  "use strict";
  const bytes = (t) => Uint8Array.from(atob(t.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
  const texto = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const lista = (l) => (l || []).map((c) => ({ ...c, id: bytes(c.id) }));
  const pacote = (c, campos) => ({
    id: c.id, rawId: texto(c.rawId), type: c.type, clientExtensionResults: c.getClientExtensionResults(),
    response: Object.fromEntries(campos.filter((k) => c.response[k]).map((k) => [k, texto(c.response[k])])),
  });
  const apple = /iPhone|iPad/.test(navigator.userAgent);
  const erro = (e) => new Error(e.name === "InvalidStateError" ? "Este aparelho já está cadastrado."
    : e.name === "NotAllowedError" ? "O aparelho não confirmou você. Tente de novo ou entre com a senha."
      : "Este aparelho não conseguiu fazer a confirmação. Entre com a senha.");
  // Marca só deste aparelho: diz à tela de entrada para oferecer o botão (não é senha nem dá acesso a nada).
  const MARCA = "sl_chave";
  window.ChaveAcesso = {
    nome: apple ? "Face ID" : "rosto ou digital",
    disponivel: () => !!(window.PublicKeyCredential && navigator.credentials),
    marcada() { try { return localStorage.getItem(MARCA) === "1"; } catch (e) { return false; } },
    marcar(sim) { try { if (sim) localStorage.setItem(MARCA, "1"); else localStorage.removeItem(MARCA); } catch (e) { /* segue */ } },
    async criar(o) {
      try {
        const c = await navigator.credentials.create({ publicKey: { ...o, challenge: bytes(o.challenge), user: { ...o.user, id: bytes(o.user.id) }, excludeCredentials: lista(o.excludeCredentials) } });
        return pacote(c, ["clientDataJSON", "attestationObject"]);
      } catch (e) { throw erro(e); }
    },
    async usar(o) {
      try {
        const c = await navigator.credentials.get({ publicKey: { ...o, challenge: bytes(o.challenge), allowCredentials: lista(o.allowCredentials) } });
        return pacote(c, ["clientDataJSON", "authenticatorData", "signature", "userHandle"]);
      } catch (e) { throw erro(e); }
    },
  };
})();
