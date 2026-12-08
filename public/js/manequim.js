// Manequim interativo do site: silhueta neutra (frente e costas) em SVG próprio, em partes que acendem
// conforme as áreas escolhidas. Clicar numa parte do corpo marca ou desmarca a área correspondente.
// Não depende de nada: site.js chama window.slManequim.
(function () {
  "use strict";
  const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

  // Medidas (metade da largura, em unidades do desenho) por gênero. Silhueta discreta, sem rosto nem detalhes.
  const MEDIDAS = {
    f: { T: 23, Wc: 21, Wa: 17, H: 30, cx: 90 },
    m: { T: 29, Wc: 28, Wa: 25, H: 27, cx: 90 },
  };

  // Partes do corpo. "ve" = em quais vistas aparece (f = frente, c = costas); "re" = nomes de área que acendem a parte;
  // "pr" = qual área é marcada ao clicar na parte (a primeira que existir na lista do gênero).
  // "pt" = pontos (dx, y): "meia" é metade espelhada pelo centro; "par" é um lado, repetido do outro.
  const ZONAS = [
    { id: "cabeca-f", ve: "f", tipo: "cabeca", re: /rosto|testa|nariz|maxilar|faces|mento|glabela|bigode|buco|cavanhaque|barba|costeletas|orelha|cabeca/, pr: [/^rosto/, /cabeca/], nome: "Rosto e cabeça" },
    { id: "cabeca-c", ve: "c", tipo: "cabeca", re: /cabeca/, pr: [/cabeca/], nome: "Cabeça" },
    { id: "pescoco-f", ve: "f", tipo: "meia", re: /pescoco/, pr: [/pescoco/], nome: "Pescoço", pt: (m) => [[0, 46], [7, 46], [11, 64], [0, 64]] },
    { id: "pescoco-c", ve: "c", tipo: "meia", re: /nuca|pescoco/, pr: [/nuca/, /pescoco/], nome: "Nuca e pescoço", pt: (m) => [[0, 46], [7, 46], [11, 64], [0, 64]] },
    { id: "ombros", ve: "fc", tipo: "par", re: /ombros/, pr: [/ombros/], nome: "Ombros", pt: (m) => [[m.T - 8, 62], [m.T + 6, 65], [m.T + 15, 76], [m.T + 14, 90], [m.T + 2, 90], [m.T - 3, 76]] },
    { id: "peito", ve: "f", tipo: "meia", re: /torax|seios|aureola|areola|entre seios/, pr: [/torax/, /seios/], nome: "Peito", pt: (m) => [[0, 64], [m.T - 9, 64], [m.T, 76], [m.Wc + 1, 92], [m.Wc, 106], [0, 106]] },
    { id: "abdomen", ve: "f", tipo: "meia", re: /abdomen|linha alba/, pr: [/abdomen/, /linha alba/], nome: "Abdômen", pt: (m) => [[0, 108], [m.Wc - 1, 108], [m.Wa, 128], [m.Wa + 1, 152], [0, 152]] },
    { id: "virilha", ve: "f", tipo: "meia", re: /virilha|grandes labios|perianal|testiculos|penis/, pr: [/virilha/, /perianal/], nome: "Virilha", pt: (m) => [[0, 154], [m.Wa + 3, 154], [m.H, 168], [m.H - 5, 182], [8, 196], [0, 199]] },
    { id: "costas", ve: "c", tipo: "meia", re: /costas/, pr: [/costas/], nome: "Costas", pt: (m) => [[0, 64], [m.T - 9, 64], [m.T, 76], [m.Wc + 1, 92], [m.Wc, 118], [0, 118]] },
    { id: "lombar", ve: "c", tipo: "meia", re: /lombar/, pr: [/lombar/], nome: "Lombar", pt: (m) => [[0, 120], [m.Wc - 1, 120], [m.Wa, 134], [m.Wa + 1, 152], [0, 152]] },
    { id: "gluteos", ve: "c", tipo: "meia", re: /gluteos|bananinha/, pr: [/^gluteos$/, /gluteos/, /bananinha/], nome: "Glúteos", pt: (m) => [[0, 154], [m.Wa + 3, 154], [m.H, 168], [m.H - 3, 188], [8, 200], [0, 200]] },
    { id: "coxa-f", ve: "f", tipo: "par", re: /coxa|pernas inteiras/, pr: [/^coxas/, /anterior/, /interno/], nome: "Coxas", pt: (m) => [[4, 200], [m.H - 6, 184], [m.H, 174], [m.H - 2, 228], [22, 268], [4, 268]] },
    { id: "coxa-c", ve: "c", tipo: "par", re: /posterior|^coxas|pernas inteiras|lateral/, pr: [/posterior/, /^coxas/], nome: "Parte de trás das coxas", pt: (m) => [[4, 202], [m.H - 6, 190], [m.H - 1, 178], [m.H - 2, 228], [22, 268], [4, 268]] },
    { id: "joelho", ve: "fc", tipo: "par", re: /joelho|pernas inteiras/, pr: [/joelho/], nome: "Joelhos", pt: (m) => [[4, 271], [21, 271], [19, 291], [5, 291]] },
    { id: "canela", ve: "fc", tipo: "par", re: /meia perna|pernas inteiras/, pr: [/meia perna/, /pernas inteiras/], nome: "Parte de baixo das pernas", pt: (m) => [[5, 294], [21, 294], [20, 330], [15, 372], [7, 372], [6, 332]] },
    { id: "pes", ve: "fc", tipo: "par", re: /pes e dedos/, pr: [/pes e dedos/], nome: "Pés", pt: (m) => [[7, 375], [16, 375], [19, 392], [3, 392]] },
    { id: "braco", ve: "fc", tipo: "par", re: /bracos inteiros/, pr: [/bracos inteiros/], nome: "Braços", pt: (m) => { const a = m.T + 3; return [[a - 2, 90], [a + 13, 90], [a + 17, 130], [a + 20, 150], [a + 5, 150], [a + 2, 120]]; } },
    { id: "cotovelo", ve: "fc", tipo: "par", re: /cotovelos|bracos inteiros/, pr: [/cotovelos/], nome: "Cotovelos", pt: (m) => { const a = m.T + 3; return [[a + 7, 153], [a + 20, 153], [a + 22, 167], [a + 9, 167]]; } },
    { id: "antebraco", ve: "fc", tipo: "par", re: /antebraco|bracos inteiros/, pr: [/antebraco/, /bracos inteiros/], nome: "Antebraços", pt: (m) => { const a = m.T + 3; return [[a + 9, 170], [a + 22, 170], [a + 28, 222], [a + 16, 222]]; } },
    { id: "maos", ve: "fc", tipo: "par", re: /maos/, pr: [/maos/], nome: "Mãos", pt: (m) => { const a = m.T + 3; return [[a + 16, 225], [a + 28, 225], [a + 31, 252], [a + 20, 255]]; } },
  ];

  // Caminho suave por pontos (cantos arredondados, para não parecer polígono).
  function suave(pts) {
    const n = pts.length; const k = 0.28; let d = "";
    for (let i = 0; i < n; i++) {
      const p = pts[i], q = pts[(i + n - 1) % n], r = pts[(i + 1) % n];
      const A = [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k], B = [p[0] + (r[0] - p[0]) * k, p[1] + (r[1] - p[1]) * k];
      d += `${i ? "L" : "M"}${A[0].toFixed(1)} ${A[1].toFixed(1)}Q${p[0].toFixed(1)} ${p[1].toFixed(1)} ${B[0].toFixed(1)} ${B[1].toFixed(1)}`;
    }
    return d + "Z";
  }
  function caminhos(z, m) {
    const c = m.cx; const P = z.pt(m);
    if (z.tipo === "meia") { const dir = P.map(([x, y]) => [c + x, y]); const esq = P.slice().reverse().filter(([x]) => x !== 0).map(([x, y]) => [c - x, y]); return [suave(dir.concat(esq))]; }
    return [suave(P.map(([x, y]) => [c + x, y])), suave(P.map(([x, y]) => [c - x, y]))];
  }

  // Desenho de uma vista; geradas 2 vezes (frente e costas) lado a lado.
  function vista(g, v, x0) {
    const m = MEDIDAS[g]; const out = [];
    ZONAS.filter((z) => z.ve.includes(v)).forEach((z) => {
      let forma;
      if (z.tipo === "cabeca") forma = `<ellipse cx="${m.cx}" cy="26" rx="16" ry="20"/>`;
      else forma = caminhos(z, m).map((d) => `<path d="${d}"/>`).join("");
      out.push(`<g class="parte" data-parte="${z.id}">${forma}</g>`);
    });
    return `<g transform="translate(${x0} 0)">${out.join("")}</g>`;
  }
  function svg(g) {
    // Duas vistas de 180 de largura; o rótulo "Frente" e "Costas" fica em HTML (acessível), fora do SVG.
    return `<svg class="mq-svg" viewBox="0 0 370 400" aria-hidden="true" focusable="false">${vista(g, "f", 0)}${vista(g, "c", 190)}</svg>`;
  }

  // Quais partes acendem para um nome de área, e qual área uma parte representa.
  const partesDe = (nome) => { const n = norm(nome); return ZONAS.filter((z) => z.re.test(n)).map((z) => z.id); };
  function areaDaParte(id, areas) {
    const z = ZONAS.find((x) => x.id === id); if (!z) return null;
    for (const r of z.pr) { const a = areas.find((x) => r.test(norm(x.nome))); if (a) return a; }
    return null;
  }
  const nomeDaParte = (id) => (ZONAS.find((z) => z.id === id) || {}).nome || "";

  window.slManequim = { svg, partesDe, areaDaParte, nomeDaParte, norm };
})();
