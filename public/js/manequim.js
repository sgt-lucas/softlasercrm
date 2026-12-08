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
  // Pequenas formas: elipse (e), par de elipses espelhadas (ep), faixa central (fc) e par de polígonos (pp).
  const e = (cx, cy, rx, ry) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}"/>`;
  const ep = (c, dx, cy, rx, ry) => e(c - dx, cy, rx, ry) + e(c + dx, cy, rx, ry);
  const fc = (c, y1, y2, w) => `<rect x="${c - w}" y="${y1}" width="${w * 2}" height="${y2 - y1}" rx="${w}"/>`;
  const pp = (c, pts) => [-1, 1].map((k) => `<path d="${suave(pts.map(([x, y]) => [c + k * x, y]))}"/>`).join("");
  // Caminhos do rosto (largura 160): R = uma peça; RP = peça e a espelhada.
  const espelha = (d) => d.replace(/[MLCQ]([^MLCQZ]*)/g, (m, nums) => m[0] + nums.trim().split(/[\s,]+/).map((v, i) => (i % 2 === 0 ? 160 - +v : v)).join(" "));
  const R = (d) => `<path d="${d}"/>`;
  const RP = (d) => R(d) + R(espelha(d));
  // Marcadores (anel em volta, também área de toque) das partes pequenas: [dx, y, raio], espelhados quando "par".
  const halo = (c, lista, par) => lista.map(([dx, y, r]) => (par ? [-dx, dx] : [dx]).map((d) => `<circle class="halo" cx="${c + d}" cy="${y}" r="${r}"/>`).join("")).join("");

  // Partes do corpo. "ve" = vista (f frente, c costas, r rosto em detalhe); "re" = nomes de área que acendem a parte;
  // "pr" = qual área é marcada ao clicar na parte (a primeira que existir na lista do gênero).
  const ZONAS = [
    // Cabeça e pescoço
    { id: "cabeca-f", ve: "f", tipo: "cabeca", re: /cabeca|rosto|testa|nariz|maxilar|faces|mento|glabela|bigode|buco|cavanhaque|barba|costeletas|orelha/, pr: [/^rosto/, /cabeca/], nome: "Rosto e cabeça" },
    { id: "cabeca-c", ve: "c", tipo: "cabeca", re: /cabeca/, pr: [/cabeca/], nome: "Cabeça" },
    { id: "pescoco-f", ve: "f", tipo: "meia", re: /pescoco/, pr: [/pescoco/], nome: "Pescoço", pt: () => [[0, 46], [7, 46], [11, 64], [0, 64]], h: [[0, 55, 11]] },
    { id: "pescoco-c", ve: "c", tipo: "meia", re: /nuca|pescoco/, pr: [/nuca/, /pescoco/], nome: "Nuca e pescoço", pt: () => [[0, 46], [7, 46], [11, 64], [0, 64]], h: [[0, 55, 11]] },
    { id: "ombros", ve: "fc", tipo: "par", re: /ombros/, pr: [/ombros/], nome: "Ombros", pt: (m) => [[m.T - 8, 62], [m.T + 6, 65], [m.T + 15, 76], [m.T + 14, 90], [m.T + 2, 90], [m.T - 3, 76]] },
    // Frente
    { id: "peito", ve: "f", tipo: "meia", re: /torax/, pr: [/torax/], nome: "Peito", pt: (m) => [[0, 64], [m.T - 9, 64], [m.T, 76], [m.Wc + 1, 92], [m.Wc, 106], [0, 106]] },
    { id: "abdomen", ve: "f", tipo: "meia", re: /^abdomen/, pr: [/^abdomen/], nome: "Abdômen", pt: (m) => [[0, 108], [m.Wc - 1, 108], [m.Wa, 128], [m.Wa + 1, 152], [0, 152]] },
    { id: "virilha", ve: "f", tipo: "meia", re: /virilha/, pr: [/virilha/], nome: "Virilha", pt: (m) => [[0, 154], [m.Wa + 3, 154], [m.H, 168], [m.H - 5, 182], [8, 196], [0, 199]] },
    { id: "seios", ve: "f", tipo: "el", re: /^seios/, pr: [/^seios/], nome: "Seios", el: (m) => ep(m.cx, Math.round(m.T * 0.48), 88, 10, 9) },
    { id: "areola", ve: "f", tipo: "el", re: /areola/, pr: [/areola/], nome: "Aréolas", el: (m) => ep(m.cx, Math.round(m.T * 0.48), 88, 3.6, 3.6), h: [[Math.round(23 * 0.48), 88, 9]], par: true },
    { id: "entre-seios", ve: "f", tipo: "el", re: /entre seios/, pr: [/entre seios/], nome: "Entre os seios", el: (m) => fc(m.cx, 78, 100, 2.6), h: [[0, 89, 10]] },
    { id: "linha-alba", ve: "f", tipo: "el", re: /linha alba/, pr: [/linha alba/], nome: "Linha alba", el: (m) => fc(m.cx, 132, 152, 2.6), h: [[0, 142, 10]] },
    { id: "intima", ve: "f", tipo: "el", re: /grandes labios|testiculos|penis/, pr: [/grandes labios/, /testiculos/, /penis/], nome: "Região íntima", el: (m) => e(m.cx, 176, 7, 8), h: [[0, 176, 12]] },
    // Costas
    { id: "costas", ve: "c", tipo: "meia", re: /^costas/, pr: [/^costas/], nome: "Costas", pt: (m) => [[0, 64], [m.T - 9, 64], [m.T, 76], [m.Wc + 1, 92], [m.Wc, 118], [0, 118]] },
    { id: "lombar", ve: "c", tipo: "meia", re: /lombar/, pr: [/lombar/], nome: "Lombar", pt: (m) => [[0, 120], [m.Wc - 1, 120], [m.Wa, 134], [m.Wa + 1, 152], [0, 152]] },
    { id: "gluteos", ve: "c", tipo: "meia", re: /^gluteos$/, pr: [/^gluteos$/], nome: "Glúteos", pt: (m) => [[0, 154], [m.Wa + 3, 154], [m.H, 168], [m.H - 3, 188], [8, 200], [0, 200]] },
    { id: "g-medios", ve: "c", tipo: "el", re: /gluteos medios/, pr: [/gluteos medios/], nome: "Glúteos médios", el: (m) => ep(m.cx, m.H - 11, 165, 8, 8), h: [[19, 165, 11]], par: true },
    { id: "bananinha", ve: "c", tipo: "el", re: /bananinha/, pr: [/bananinha/], nome: "Bananinha do bumbum", el: (m) => ep(m.cx, 12, 193, 10, 4.5), h: [[12, 193, 10]], par: true },
    { id: "perianal", ve: "c", tipo: "el", re: /perianal/, pr: [/perianal/], nome: "Região perianal", el: (m) => e(m.cx, 190, 4.5, 4.5), h: [[0, 190, 9]] },
    // Dos dois lados
    { id: "axilas", ve: "fc", tipo: "el", re: /axilas/, pr: [/axilas/], nome: "Axilas", el: (m) => ep(m.cx, m.T + 3, 95, 5, 8), h: [[26, 95, 11]], par: true },
    { id: "coxa-f", ve: "f", tipo: "par", re: /^coxas|anterior de coxa|interno de coxa|lateral de coxa|pernas inteiras/, pr: [/^coxas/, /anterior/, /interno/, /lateral/], nome: "Coxas", pt: (m) => [[4, 200], [m.H - 6, 184], [m.H, 174], [m.H - 2, 228], [22, 268], [4, 268]] },
    { id: "coxa-c", ve: "c", tipo: "par", re: /^coxas|posterior de coxa|pernas inteiras/, pr: [/posterior/, /^coxas/], nome: "Parte de trás das coxas", pt: (m) => [[4, 202], [m.H - 6, 190], [m.H - 1, 178], [m.H - 2, 228], [22, 268], [4, 268]] },
    { id: "joelho", ve: "fc", tipo: "par", re: /joelho|pernas inteiras/, pr: [/joelho/], nome: "Joelhos", pt: () => [[4, 271], [21, 271], [19, 291], [5, 291]], h: [[13, 281, 12]] },
    { id: "canela", ve: "fc", tipo: "par", re: /meia perna|pernas inteiras/, pr: [/meia perna/, /pernas inteiras/], nome: "Parte de baixo das pernas", pt: () => [[5, 294], [21, 294], [20, 330], [15, 372], [7, 372], [6, 332]] },
    { id: "pes", ve: "fc", tipo: "par", re: /pes e dedos/, pr: [/pes e dedos/], nome: "Pés", pt: () => [[7, 375], [16, 375], [19, 392], [3, 392]], h: [[11, 384, 12]] },
    { id: "braco", ve: "fc", tipo: "par", re: /bracos inteiros/, pr: [/bracos inteiros/], nome: "Braços", pt: (m) => { const a = m.T + 3; return [[a - 2, 90], [a + 13, 90], [a + 17, 130], [a + 20, 150], [a + 5, 150], [a + 2, 120]]; } },
    { id: "cotovelo", ve: "fc", tipo: "par", re: /cotovelos|bracos inteiros/, pr: [/cotovelos/], nome: "Cotovelos", pt: (m) => { const a = m.T + 3; return [[a + 7, 153], [a + 20, 153], [a + 22, 167], [a + 9, 167]]; }, h: (m) => [[m.T + 17, 160, 12]] },
    { id: "antebraco", ve: "fc", tipo: "par", re: /antebraco|bracos inteiros/, pr: [/antebraco/, /bracos inteiros/], nome: "Antebraços", pt: (m) => { const a = m.T + 3; return [[a + 9, 170], [a + 22, 170], [a + 28, 222], [a + 16, 222]]; } },
    { id: "maos", ve: "fc", tipo: "par", re: /maos e dedos/, pr: [/maos/], nome: "Mãos", pt: (m) => { const a = m.T + 3; return [[a + 16, 225], [a + 28, 225], [a + 31, 252], [a + 20, 255]]; }, h: (m) => [[m.T + 28, 240, 13]] },
    // Rosto em detalhe: mapa do rosto (desenho maior, só aparece quando há área do rosto escolhida)
    { id: "r-cabeca", ve: "r", tipo: "el", re: /^cabeca/, pr: [/^cabeca/], nome: "Cabeça", el: () => R("M28 70 C24 30 48 10 80 10 C112 10 136 30 132 70 C124 52 106 42 80 42 C54 42 36 52 28 70 Z") },
    { id: "r-rosto", ve: "r", tipo: "el", re: /rosto inteiro/, pr: [/rosto inteiro/], nome: "Rosto", el: () => R("M80 40 C112 40 131 56 131 88 C131 122 122 150 104 168 C96 177 88 183 80 183 C72 183 64 177 56 168 C38 150 29 122 29 88 C29 56 48 40 80 40 Z") },
    { id: "r-orelhas", ve: "r", tipo: "el", re: /orelha/, pr: [/orelha/], nome: "Orelhas", el: () => RP("M29 84 C16 80 12 100 17 114 C20 122 28 120 29 112 Z") },
    { id: "r-costeletas", ve: "r", tipo: "el", re: /costeletas/, pr: [/costeletas/], nome: "Costeletas", el: () => RP("M30 62 C36 64 41 70 43 78 L43 108 C37 104 33 100 31 94 C28 84 28 72 30 62 Z") },
    { id: "r-testa", ve: "r", tipo: "el", re: /testa/, pr: [/testa/], nome: "Testa", el: () => R("M36 56 C50 46 110 46 124 56 C128 62 129 68 129 72 C108 66 52 66 31 72 C31 68 32 62 36 56 Z") },
    { id: "r-glabela", ve: "r", tipo: "el", re: /glabela/, pr: [/glabela/], nome: "Entre as sobrancelhas", el: () => R("M72 72 C76 66 84 66 88 72 C90 80 86 86 80 88 C74 86 70 80 72 72 Z") },
    { id: "r-nariz", ve: "r", tipo: "el", re: /nariz/, pr: [/nariz/], nome: "Nariz", el: () => R("M76 92 L84 92 C88 104 92 114 92 120 C86 127 74 127 68 120 C68 114 72 104 76 92 Z") },
    { id: "r-faces", ve: "r", tipo: "el", re: /faces laterais/, pr: [/faces laterais/], nome: "Faces laterais", el: () => RP("M45 98 C52 94 62 98 67 106 L67 128 C58 132 48 126 43 114 C42 108 43 102 45 98 Z") },
    { id: "r-maxilar", ve: "r", tipo: "el", re: /maxilar/, pr: [/maxilar/], nome: "Maxilar", el: () => RP("M31 112 C34 132 44 152 57 167 L64 160 C53 146 46 130 44 116 Z") },
    { id: "r-bigode", ve: "r", tipo: "el", re: /bigode|buco/, pr: [/bigode/, /buco/], nome: "Bigode e buço", el: () => R("M62 130 C72 125 88 125 98 130 C96 138 64 138 62 130 Z") },
    { id: "r-cavanhaque", ve: "r", tipo: "el", re: /cavanhaque/, pr: [/cavanhaque/], nome: "Cavanhaque", el: () => R("M72 150 C76 146 84 146 88 150 C88 156 84 160 80 160 C76 160 72 156 72 150 Z") },
    { id: "r-mento", ve: "r", tipo: "el", re: /mento/, pr: [/mento/], nome: "Queixo", el: () => R("M63 162 C72 166 88 166 97 162 C95 174 88 181 80 181 C72 181 65 174 63 162 Z") },
    { id: "r-faixa", ve: "r", tipo: "el", re: /faixa de barba/, pr: [/faixa de barba/], nome: "Faixa de barba", el: () => R("M54 184 C66 194 94 194 106 184 L102 198 C92 203 68 203 58 198 Z") },
  ];
  // Algumas áreas cobrem várias partes (Rosto inteiro acende o rosto todo, Pernas inteiras as pernas todas...).
  const COBRE = [
    [/rosto inteiro/, ["r-rosto", "r-testa", "r-glabela", "r-nariz", "r-faces", "r-bigode", "r-cavanhaque", "r-mento", "r-maxilar", "r-faixa", "r-costeletas"]],
    [/^barba completa/, ["r-bigode", "r-cavanhaque", "r-mento", "r-maxilar", "r-faixa", "r-faces"]],
    [/^gluteos$/, ["g-medios", "bananinha"]],
    [/^abdomen/, []],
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

  // Desenho de uma vista. Pequenas partes ganham um anel (marcador) para aparecer mesmo quando a forma é minúscula.
  function vista(g, v, x0) {
    const m = v === "r" ? { ...MEDIDAS[g], cx: 80 } : MEDIDAS[g]; const out = [];
    ZONAS.filter((z) => z.ve.includes(v)).forEach((z) => {
      let forma;
      if (z.tipo === "cabeca") forma = e(m.cx, 26, 16, 20);
      else if (z.tipo === "el") forma = z.el(m);
      else forma = caminhos(z, m).map((d) => `<path d="${d}"/>`).join("");
      const h = typeof z.h === "function" ? z.h(m) : z.h; const anel = h ? halo(m.cx, h, z.tipo === "par" || z.par) : "";
      out.push(`<g class="parte${z.tipo === "el" ? " pq" : ""}" data-parte="${z.id}">${forma}${anel}</g>`);
    });
    return `<g transform="translate(${x0} 0)">${out.join("")}</g>`;
  }
  function svg(g) {
    return `<svg class="mq-svg" viewBox="0 0 370 400" aria-hidden="true" focusable="false">${vista(g, "f", 0)}${vista(g, "c", 190)}</svg>`;
  }
  function svgRosto(g) {
    return `<svg class="mq-svg mq-rosto-svg" viewBox="0 0 160 206" aria-hidden="true" focusable="false">${vista(g, "r", 0)}<g class="mq-deco"><path d="M54 94 Q62 88 70 94 Q62 98 54 94Z"/><path d="M90 94 Q98 88 106 94 Q98 98 90 94Z"/><path d="M54 80 Q62 75 72 79"/><path d="M88 79 Q98 75 106 80"/><path d="M68 143 Q80 149 92 143"/></g></svg>`;
  }

  // Quais partes acendem para um nome de área, e qual área uma parte representa.
  const partesDe = (nome) => {
    const n = norm(nome); const ids = new Set(ZONAS.filter((z) => z.re.test(n)).map((z) => z.id));
    COBRE.forEach(([r, l]) => { if (r.test(n)) l.forEach((i) => ids.add(i)); });
    return [...ids];
  };
  const ehRosto = (id) => id.startsWith("r-");
  function areaDaParte(id, areas) {
    const z = ZONAS.find((x) => x.id === id); if (!z) return null;
    for (const r of z.pr) { const a = areas.find((x) => r.test(norm(x.nome))); if (a) return a; }
    return null;
  }
  const nomeDaParte = (id) => (ZONAS.find((z) => z.id === id) || {}).nome || "";

  window.slManequim = { svg, svgRosto, ehRosto, partesDe, areaDaParte, nomeDaParte, norm };
})();
