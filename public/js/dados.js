/* Ligação das telas com o servidor.
   Oferece o mesmo formato de banco que o protótipo usava (collection/doc/onSnapshot), mas os dados
   vêm da API com login, e as mudanças feitas por outras pessoas chegam ao vivo. */
(function () {
  "use strict";
  const HEAD = { "Content-Type": "application/json", "X-SL": "1" };

  async function api(metodo, url, corpo) {
    let r;
    try {
      r = await fetch(url, { method: metodo, headers: HEAD, credentials: "same-origin", body: corpo === undefined ? undefined : JSON.stringify(corpo) });
    } catch (e) {
      const err = new Error("sem conexão"); err.userMessage = "Sem conexão com o servidor. Confira se o sistema está aberto."; err.code = "rede"; throw err;
    }
    let j = null;
    try { j = await r.json(); } catch (e) { /* sem corpo */ }
    if (r.status === 401 && j && j.codigo === "sessao") { location.href = "/entrar"; }
    if (!r.ok) {
      const err = new Error((j && j.erro) || "Erro " + r.status);
      err.status = r.status; err.code = (j && j.codigo) || "erro"; err.userMessage = (j && j.erro) || "Não foi possível concluir. Tente de novo.";
      throw err;
    }
    return j;
  }

  /* ---------- cópia local dos dados + avisos para as telas ---------- */
  const cols = {};
  let config = null, temConfig = false, carregado = false, iniciado = false;
  const ouvintes = {};           // coleção -> Set(callback)
  const ouvintesConfig = new Set();
  const ouvintesErro = new Set();
  const ouvintesConexao = new Set();
  const pendentes = new Set();
  let agendado = false;

  const snapColecao = (col) => {
    const m = cols[col] || new Map();
    return { docs: [...m.entries()].map(([id, d]) => ({ id, data: () => d })), size: m.size, metadata: { fromCache: false } };
  };
  const snapConfig = () => ({ exists: temConfig, data: () => config, metadata: { fromCache: false } });

  function avisar(col) {
    if (col === "config") { ouvintesConfig.forEach((cb) => cb(snapConfig())); return; }
    (ouvintes[col] || []).forEach((cb) => cb(snapColecao(col)));
  }
  // Junta várias mudanças seguidas numa atualização de tela só.
  function avisarDepois(col) {
    pendentes.add(col);
    if (agendado) return;
    agendado = true;
    setTimeout(() => { agendado = false; const l = [...pendentes]; pendentes.clear(); l.forEach(avisar); }, 30);
  }

  // imediato = gravação feita nesta tela: avisa na hora, para a tela já mostrar o dado novo
  // assim que o "salvar" termina (sem isso a tela se redesenhava ainda com o dado antigo).
  function aplicar(col, id, data, imediato) {
    if (col === "config") {
      if (id !== "clinica") return;
      config = data; temConfig = data != null;
    } else {
      const m = cols[col] || (cols[col] = new Map());
      if (data == null) m.delete(id); else m.set(id, data);
    }
    if (imediato) { pendentes.delete(col); avisar(col); } else avisarDepois(col);
  }

  async function carregarTudo() {
    const j = await api("GET", "/api/dados");
    config = j.config; temConfig = !!j.config;
    for (const [c, docs] of Object.entries(j.colecoes)) cols[c] = new Map(docs.map(({ id, ...d }) => [id, d]));
    carregado = true;
    avisar("config");
    Object.keys(ouvintes).forEach(avisar);
  }

  let fonte = null, caiu = false;
  function conectarAoVivo() {
    fonte = new EventSource("/api/ao-vivo");
    fonte.addEventListener("doc", (ev) => { try { const { col, id, data } = JSON.parse(ev.data); aplicar(col, id, data); } catch (e) { /* ignora */ } });
    fonte.addEventListener("recarregar", () => { carregarTudo().catch(() => {}); });
    fonte.onopen = () => {
      if (caiu) { caiu = false; ouvintesConexao.forEach((f) => f(true)); carregarTudo().catch(() => {}); }
    };
    fonte.onerror = () => {
      if (!caiu) { caiu = true; ouvintesConexao.forEach((f) => f(false)); }
      // Se a sessão expirou, a API manda para a tela de entrada.
      api("GET", "/api/eu").catch(() => {});
    };
  }

  function iniciar() {
    if (iniciado) return;
    iniciado = true;
    carregarTudo().catch((e) => ouvintesErro.forEach((f) => f(e)));
    conectarAoVivo();
  }

  const ABC = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  const novoId = () => [...crypto.getRandomValues(new Uint8Array(20))].map((x) => ABC[x % 62]).join("");

  function refDoc(col, id) {
    const url = `/api/dados/${encodeURIComponent(col)}/${encodeURIComponent(id)}`;
    return {
      id,
      async set(data) { const j = await api("PUT", url, data); aplicar(col, id, j.data, true); },
      async update(data) { const j = await api("PATCH", url, data); aplicar(col, id, j.data, true); },
      async delete() { await api("DELETE", url); aplicar(col, id, null, true); },
    };
  }

  const db = {
    collection(col) {
      return {
        doc: (id) => refDoc(col, id || novoId()),
        onSnapshot(cb, erro) {
          (ouvintes[col] || (ouvintes[col] = new Set())).add(cb);
          if (erro) ouvintesErro.add(erro);
          if (carregado) cb(snapColecao(col));
          iniciar();
          return () => ouvintes[col].delete(cb);
        },
      };
    },
    doc(caminho) {
      const [col, id] = String(caminho).split("/");
      const r = refDoc(col, id);
      r.onSnapshot = (cb, erro) => {
        ouvintesConfig.add(cb);
        if (erro) ouvintesErro.add(erro);
        if (carregado) cb(snapConfig());
        iniciar();
        return () => ouvintesConfig.delete(cb);
      };
      return r;
    },
  };

  // Baixar planilhas (CSV) geradas pelas telas.
  const downloads = {
    async save({ filename, data }) {
      const blob = new Blob([data], { type: filename.endsWith(".csv") ? "text/csv;charset=utf-8" : "application/octet-stream" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = filename;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    },
  };

  window.SL = {
    api, db, downloads,
    async eu() {
      try { return await api("GET", "/api/eu"); }
      catch (e) { if (e.status === 401 || e.status === 403) { location.href = "/entrar"; return null; } throw e; }
    },
    async sair() { try { await api("POST", "/api/sair"); } catch (e) { /* segue */ } location.href = "/entrar"; },
    aoMudarConexao(f) { ouvintesConexao.add(f); },
  };
})();
