/* Ligação das telas com o servidor.
   Oferece o mesmo formato de banco que o protótipo usava (collection/doc/onSnapshot), mas os dados
   vêm da API com login, e as mudanças feitas por outras pessoas chegam ao vivo. */
(function () {
  "use strict";
  const HEAD = { "Content-Type": "application/json", "X-SL": "1" };

  // Sessão vencida: guarda a tela em que a pessoa estava para voltar a ela depois de entrar.
  function irParaEntrada() {
    try { sessionStorage.setItem("sl_volta", location.hash || ""); } catch (e) { /* segue */ }
    location.href = "/entrar";
  }

  // Atualização do sistema (alguns segundos): 502/503 do proxy = o pedido nem chegou, então tenta de novo sozinho.
  // Sem resposta nenhuma, só repete leituras (GET), para nunca gravar algo duas vezes.
  const ESPERAS = [1000, 2000, 3000, 4000];
  // Resposta do proxy da hospedagem (texto puro), não do sistema: o sistema sempre responde em JSON,
  // e um 502 dele (ex.: "a Meta recusou") não pode ser repetido.
  const doProxy = (r, metodo) => (r.status === 502 || r.status === 503 || (r.status === 504 && metodo === "GET")) && !/json/i.test(r.headers.get("content-type") || "");
  const esperar = (ms) => new Promise((ok) => setTimeout(ok, ms));
  async function api(metodo, url, corpo) {
    let r;
    for (let i = 0; ; i++) {
      try {
        r = await fetch(url, { method: metodo, headers: HEAD, credentials: "same-origin", body: corpo === undefined ? undefined : JSON.stringify(corpo) });
        if (doProxy(r, metodo) && i < ESPERAS.length) { await esperar(ESPERAS[i]); continue; }
        break;
      } catch (e) {
        if (metodo === "GET" && i < ESPERAS.length) { await esperar(ESPERAS[i]); continue; }
        const err = new Error("sem conexão"); err.userMessage = "Sem conexão com o servidor. Confira a internet e tente de novo."; err.code = "rede"; throw err;
      }
    }
    let j = null;
    try { j = await r.json(); } catch (e) { /* sem corpo */ }
    if (r.status === 401 && j && j.codigo === "sessao") { irParaEntrada(); }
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

  /* ---------- ao vivo ----------
     O servidor manda cada mudança na hora. A ligação pode cair sem aviso (atualização do sistema,
     computador que dormiu, aba esquecida em segundo plano, internet que oscilou). Por isso:
     - o servidor manda um "sinal" a cada 25 s; se passar de 70 s sem nada, a ligação é refeita;
     - quando cai de vez (o navegador desiste sozinho depois de um erro 502), tentamos de novo;
     - ao voltar para a aba, conferimos se a ligação está viva;
     - ao religar, os dados são recarregados para pegar o que mudou nesse meio tempo;
     - se o sistema foi atualizado (versão nova), as telas avisam para carregar a versão nova. */
  let fonte = null, caiu = false, ultimoSinal = Date.now(), espera = 1000, tReligar = 0, versao = null;
  const ouvintesVersao = new Set();

  function marcarSinal() { ultimoSinal = Date.now(); }

  function conectarAoVivo() {
    clearTimeout(tReligar); tReligar = 0;
    if (fonte) { try { fonte.close(); } catch (e) { /* segue */ } }
    marcarSinal();
    const f = fonte = new EventSource("/api/ao-vivo");
    f.addEventListener("doc", (ev) => { marcarSinal(); try { const { col, id, data } = JSON.parse(ev.data); aplicar(col, id, data); } catch (e) { /* ignora */ } });
    f.addEventListener("recarregar", () => { marcarSinal(); carregarTudo().catch(() => {}); });
    f.addEventListener("sinal", marcarSinal);
    // Site ao vivo (Relatórios): passos das visitas do site, só para quem pode ver.
    f.addEventListener("siteVivo", (ev) => { marcarSinal(); try { window.dispatchEvent(new CustomEvent("sl-site-vivo", { detail: JSON.parse(ev.data) })); } catch (e) { /* ignora */ } });
    // Aviso para esta pessoa (missão nova, cliente chegou…): a tela mostra na hora.
    f.addEventListener("aviso", (ev) => { marcarSinal(); try { window.dispatchEvent(new CustomEvent("sl-aviso", { detail: JSON.parse(ev.data) })); } catch (e) { /* ignora */ } });
    f.addEventListener("ola", (ev) => {
      marcarSinal();
      try {
        const v = JSON.parse(ev.data).versao;
        if (versao == null) versao = v;
        else if (v && v !== versao) ouvintesVersao.forEach((cb) => cb(v));
      } catch (e) { /* ignora */ }
    });
    f.onopen = () => {
      marcarSinal(); espera = 1000;
      if (caiu) { caiu = false; ouvintesConexao.forEach((cb) => cb(true)); carregarTudo().catch(() => {}); }
    };
    f.onerror = () => {
      if (f !== fonte) return;
      if (!caiu) { caiu = true; ouvintesConexao.forEach((cb) => cb(false)); }
      // Se a sessão expirou, a API manda para a tela de entrada (falha de rede ou 502 não manda).
      api("GET", "/api/eu").catch(() => {});
      // Fechada de vez: o navegador não tenta mais sozinho. Tentamos nós, esperando cada vez mais (até 30 s).
      if (f.readyState === 2 && !tReligar) {
        tReligar = setTimeout(conectarAoVivo, espera);
        espera = Math.min(espera * 2, 30000);
      }
    };
  }

  function conferirLigacao() {
    if (!iniciado || document.hidden) return;
    const parado = Date.now() - ultimoSinal > 70000;
    if (parado || !fonte || fonte.readyState === 2) { caiu = true; conectarAoVivo(); }
    // Com o sistema aberto na tela, a sessão continua valendo (e, se venceu, vai para a entrada).
    if (Date.now() - ultimaSessao > 10 * 60e3) { ultimaSessao = Date.now(); api("GET", "/api/eu").catch(() => {}); }
  }
  let ultimaSessao = Date.now();
  setInterval(conferirLigacao, 20000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) conferirLigacao(); });
  window.addEventListener("online", () => { if (iniciado) { caiu = true; conectarAoVivo(); } });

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
      catch (e) { if (e.status === 401 || e.status === 403) { irParaEntrada(); return null; } throw e; }
    },
    async sair() { try { await api("POST", "/api/sair"); } catch (e) { /* segue */ } location.href = "/entrar"; },
    aoMudarConexao(f) { ouvintesConexao.add(f); },
    aoNovaVersao(f) { ouvintesVersao.add(f); },
  };
})();
