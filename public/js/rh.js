/* Equipe (RH) — dezembro/2026, pedido do Lucas.
   - Painel → "Minha área": meta, comissão parcial e faixa seguinte, sessões e ocupação, registro de jornada,
     minhas ausências, certificados e exames vencendo, ciência de avaliações e de comissões, pesquisa de clima.
   - Gestão → Equipe: fichas (dados pessoais, contrato, escala, integração, documentos), desempenho,
     ausências (férias com saldo estimado pela CLT), jornada, certificados e exames, avaliações e clima, recrutamento.
   Salários e cálculos: holerite estimado, férias, 13º e rescisão (public/js/folha.js); a folha oficial, eSocial,
   FGTS e INSS continuam com o contador. Dados pessoais e salários só para quem tem o módulo "rh".
   Carregado antes de app.js; o app chama window.SLRH(ctx). */
"use strict";
window.SLRH = function (X) {
const { S, A, esc, opt, fld, toast, render, openModal, closeModal, today, addDays, fmtDate, BRL, pode, papelReal, euMembro, save, patch, del, prof, funcaoOf, FUNCOES, comissaoCalc, tipoBaseTxt, monthName, mesAtual, intervalos, blqDoDia, toMin, vendasDe, sumV, valorSessao, durOf } = X;
const api = (m, u, b) => SL.api(m, u, b);
const $ = (s) => document.querySelector(s);
const membros = () => (S.config.profissionais || []).filter((p) => p.ativo !== false && funcaoOf(p) !== "agenda");
const membro = (id) => (S.config.profissionais || []).find((p) => p.id === id);
const nome1 = (id) => (membro(id)?.nome || "—").split(" ")[0];
const ehRh = () => pode("rh");
const meuId = () => euMembro()?.id || "";
const ficha = (id) => (S.rhFichas || []).find((f) => f.id === id) || {};
const rhCfg = () => (S.rhConfig || []).find((c) => c.id === "geral") || {};
const pct = (a, b) => (b > 0 ? Math.round((a / b) * 100) : 0);
const hm = (min) => { const s = min < 0 ? "-" : ""; min = Math.abs(Math.round(min)); return `${s}${Math.floor(min / 60)}h${String(min % 60).padStart(2, "0")}`; };
const diasEntre = (a, b) => Math.round((new Date(b + "T12:00:00") - new Date(a + "T12:00:00")) / 864e5);
const somaMeses = (ymd, n) => { const d = new Date(ymd + "T12:00:00"); const dia = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + n); d.setDate(Math.min(dia, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())); return d.toISOString().slice(0, 10); };
const fimDoMes = (m) => { const [a, n] = m.split("-").map(Number); return `${m}-${String(new Date(a, n, 0).getDate()).padStart(2, "0")}`; };
const lerArquivo = (f) => new Promise((ok, er) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = er; r.readAsDataURL(f); });

const VINCULOS = { clt: "CLT", estagio: "Estágio", parceira: "Parceira (salão-parceiro)", autonoma: "Autônoma", socia: "Sócia" };
const AUS = { ferias: "Férias", folga: "Folga", atestado: "Atestado médico", falta: "Falta", afastamento: "Afastamento", licenca: "Licença", curso: "Curso ou treinamento" };
const MARCAS = { entrada: "Entrada", pausa: "Saída para intervalo", volta: "Volta do intervalo", saida: "Saída" };
const PROXIMA = { "": ["entrada"], entrada: ["pausa", "saida"], pausa: ["volta"], volta: ["pausa", "saida"], saida: ["entrada"] };
const EXAMES = { admissional: "Admissional", periodico: "Periódico", retorno: "Retorno ao trabalho", mudanca: "Mudança de função", demissional: "Demissional" };
const ETAPAS = { recebido: "Recebido", triagem: "Triagem", entrevista: "Entrevista", aprovado: "Aprovado", reprovado: "Não seguiu" };
// Escala padrão: 44 horas por semana (segunda a sexta 8h, sábado 4h). Ajustável na ficha.
const ESCALA_PADRAO = { 0: 0, 1: 480, 2: 480, 3: 480, 4: 480, 5: 480, 6: 240 };
const DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const CRITERIOS_PADRAO = ["Atendimento à cliente", "Pontualidade e assiduidade", "Trabalho em equipe", "Cuidado técnico e biossegurança", "Resultados e metas"];
const INTEGRACAO_PADRAO = ["Contrato assinado e documentos entregues", "Exame admissional (ASO) feito", "Login no sistema criado", "Apresentação à equipe e à clínica", "Leitura dos procedimentos (POPs)", "Treinamento do equipamento acompanhado", "Primeira semana acompanhada pela gerência"];
const CLIMA_PADRAO = ["Sei o que esperam do meu trabalho", "A carga de trabalho é adequada", "Tenho apoio da liderança quando preciso", "Me sinto respeitada pela equipe e pela gestão", "O ambiente é livre de assédio e constrangimento", "Recomendaria a clínica como lugar para trabalhar"];
const escala = (id) => ({ ...ESCALA_PADRAO, ...(ficha(id).escala || {}) });

// Vencimento: vencido, perto (até 60 dias) ou ok.
function situacaoValidade(v) {
  if (!v) return ["", ""];
  const d = diasEntre(today(), v);
  if (d < 0) return ["vencido", `Vencido há ${-d} dia${d === -1 ? "" : "s"}`];
  if (d <= 60) return ["pendente", `Vence em ${d} dia${d === 1 ? "" : "s"}`];
  return ["realizado", `Válido até ${fmtDate(v)}`];
}

/* ---------- férias (estimativa pela CLT: 30 dias a cada 12 meses, gozo até 12 meses depois) ---------- */
function feriasDe(id) {
  const f = ficha(id);
  if ((f.vinculo || "clt") !== "clt" || !f.admissao) return null;
  const tiradas = (S.rhAus || []).filter((a) => a.resp === id && a.tipo === "ferias");
  const t = today(); const per = [];
  for (let k = 0; k < 40; k++) {
    const ini = somaMeses(f.admissao, 12 * k); const fim = addDays(somaMeses(f.admissao, 12 * (k + 1)), -1);
    if (ini > t) break;
    const limite = addDays(somaMeses(fim, 12), 0);
    const usados = tiradas.filter((a) => a.ini > fim && a.ini <= limite).reduce((s, a) => s + diasEntre(a.ini, a.fim) + 1, 0);
    per.push({ ini, fim, limite, completo: fim < t, usados, saldo: Math.max(0, 30 - usados) });
  }
  const aberto = per.find((p) => p.completo && p.saldo > 0);
  return { periodos: per, aberto, atual: per[per.length - 1] };
}

/* ---------- jornada ---------- */
const jornadaDe = (id, data) => (S.rhJor || []).find((j) => j.id === `${data}_${id}`);
function minutosTrab(marcas) {
  let tot = 0, ini = null;
  for (const m of marcas || []) { if (m.t === "entrada" || m.t === "volta") ini = toMin(m.h); else if (ini != null) { tot += Math.max(0, toMin(m.h) - ini); ini = null; } }
  return { tot, aberto: ini };
}
async function marcar(tipo) {
  try { const r = await api("POST", "/api/rh/jornada", { tipo }); toast(`${MARCAS[tipo]} registrada às ${r.h}`); }
  catch (e) { toast(e.userMessage || "Não foi possível registrar"); }
}

/* ---------- meta, faixas e ocupação ---------- */
function faixas(txt) {
  return String(txt || "").split("\n").map((l) => { const ns = (l.match(/\d[\d.]*(,\d+)?/g) || []).map((x) => +x.replace(/\./g, "").replace(",", ".")); if (!ns.length) return null; return /acima|mais/i.test(l) || ns.length < 2 ? { ate: null, pct: ns[ns.length - 1] } : { ate: ns[0], pct: ns[ns.length - 1] }; })
    .filter(Boolean).sort((a, b) => (a.ate ?? 1e15) - (b.ate ?? 1e15));
}
// Quanto falta para a próxima faixa de comissão (perfil com faixas), ou null.
function proximaFaixa(m, base) {
  const perfil = (S.config.perfisComissao || []).find((x) => x.id === m.perfilComissaoId);
  if (!perfil) return null;
  const fx = faixas(perfil.faixasTxt); const i = fx.findIndex((f) => f.ate == null || base <= f.ate);
  if (i < 0 || i >= fx.length - 1 || fx[i].ate == null) return null;
  return { falta: Math.max(0.01, fx[i].ate - base + 0.01), pct: fx[i + 1].pct };
}
// Minutos que a pessoa tinha disponíveis na agenda (horário menos bloqueios de dia inteiro) entre duas datas.
function minutosDisponiveis(id, de, ate) {
  let tot = 0;
  for (let d = de; d <= ate; d = addDays(d, 1)) {
    if (blqDoDia(d, id).some((b) => b.diaInteiro)) continue;
    tot += intervalos(d, id).reduce((s, [a, z]) => s + (z - a), 0);
  }
  return tot;
}
function producao(id, de, ate) {
  const ags = S.ags.filter((a) => a.profissionalId === id && a.data >= de && a.data <= ate && a.tipo !== "avaliacao");
  const feitas = ags.filter((a) => a.status === "realizado");
  const min = feitas.reduce((s, a) => s + (+a.duracao || durOf(a.areas || [])), 0);
  const disp = minutosDisponiveis(id, de, ate);
  return { sessoes: feitas.length, faltas: ags.filter((a) => a.status === "faltou").length, min, disp, ocup: pct(min, disp), valor: feitas.reduce((s, a) => s + valorSessao(a), 0) };
}

/* ======================= Minha área (Painel) ======================= */
function carregarMinhas(forcar) {
  if (S._rhMinhasCarreg && !forcar) return; S._rhMinhasCarreg = true;
  api("GET", "/api/rh/minhas-comissoes").then((l) => { S._rhMinhas = l; render(); }).catch(() => { S._rhMinhas = []; });
  api("GET", "/api/rh/clima/pendentes").then((l) => { S._rhClimaPend = l; render(); }).catch(() => { S._rhClimaPend = []; });
}
function cardMinhaArea() {
  const m = euMembro();
  if (!m || funcaoOf(m) === "agenda") return "";
  carregarMinhas();
  const t = today(), mes = mesAtual(), de = mes + "-01";
  const blocos = [];
  // Jornada
  const j = jornadaDe(m.id, t); const marcas = j?.marcas || []; const ult = marcas[marcas.length - 1]?.t || "";
  const { tot, aberto } = minutosTrab(marcas);
  const agoraMin = new Date().getHours() * 60 + new Date().getMinutes();
  const trab = tot + (aberto != null ? Math.max(0, agoraMin - aberto) : 0);
  blocos.push(`<div class="li"><div class="who"><b>Jornada de hoje${trab ? ` · ${hm(trab)}` : ""}</b><small>${marcas.length ? marcas.map((x) => `${esc(x.h)} ${esc(MARCAS[x.t].toLowerCase())}`).join(" · ") : "Nenhuma marcação ainda"}</small></div>
    <div class="row" style="gap:6px">${PROXIMA[ult].map((k) => `<button class="btn sm ${k === "entrada" || k === "saida" ? "primary" : ""}" data-act="rhMarcar" data-t="${k}">${esc(MARCAS[k])}</button>`).join("")}</div></div>`);
  // Vendas: meta, ranking, comissão e próxima faixa
  const vs = vendasDe("mes");
  const minhas = vs.filter((v) => v.vendedorId === m.id); const vendi = sumV(minhas);
  const meta = +m.metaVendas || 0;
  if (meta || minhas.length || funcaoOf(m) === "vendas") {
    const rank = [...new Set(vs.map((v) => v.vendedorId).filter(Boolean))].map((id) => ({ id, v: sumV(vs.filter((x) => x.vendedorId === id)) })).sort((a, b) => b.v - a.v);
    const pos = rank.findIndex((r) => r.id === m.id) + 1;
    blocos.push(`<div class="li"><div class="who"><b>Vendi ${BRL(vendi)}${meta ? ` de ${BRL(meta)}` : ""} em ${esc(monthName(mes))}</b><small>${minhas.length} venda${minhas.length === 1 ? "" : "s"}${pos ? ` · ${pos}º lugar na equipe` : ""}${meta && vendi < meta ? ` · faltam ${BRL(meta - vendi)} para a meta` : meta ? " · meta batida!" : ""}</small>${meta ? `<div class="meta-bar ${vendi >= meta ? "ok" : ""}" style="height:6px;margin-top:5px"><i style="width:${Math.min(100, pct(vendi, meta))}%"></i></div>` : ""}</div></div>`);
  }
  // Aplicadora: sessões e ocupação
  if (funcaoOf(m) === "aplicadora") {
    const p = producao(m.id, de, t);
    blocos.push(`<div class="li"><div class="who"><b>${p.sessoes} sess${p.sessoes === 1 ? "ão" : "ões"} feitas em ${esc(monthName(mes))}</b><small>Agenda ${p.ocup}% ocupada até hoje${p.faltas ? ` · ${p.faltas} falta${p.faltas === 1 ? "" : "s"} de cliente` : ""}</small></div></div>`);
  }
  // Comissão parcial
  if (+m.comissao > 0 || m.perfilComissaoId) {
    const r = comissaoCalc(m, de, t); const pf = proximaFaixa(m, r.base);
    blocos.push(`<div class="li"><div class="who"><b>Minha comissão até hoje: ${BRL(r.valor)}</b><small>${r.porForma ? "média de " : ""}${esc(r.pct)}% sobre ${BRL(r.base)} · ${esc(tipoBaseTxt(r.tipo, r.itens.length))}${pf ? ` · faltam ${BRL(pf.falta)} para subir para ${esc(pf.pct)}%` : ""}</small></div></div>`);
  }
  // Comissões fechadas aguardando "de acordo"
  for (const c of (S._rhMinhas || []).filter((x) => !x.ciencia).slice(0, 2)) {
    blocos.push(`<div class="li"><div class="who"><b>Comissão de ${esc(monthName(c.mes))}: ${BRL(c.valor)}</b><small>Confira e dê o seu "de acordo"</small></div><button class="btn sm primary" data-act="rhComissao" data-id="${esc(c.id)}">Conferir</button></div>`);
  }
  // Avaliações sem ciência
  for (const a of (S.rhAval || []).filter((x) => x.resp === m.id && !x.ciencia).slice(0, 2)) {
    blocos.push(`<div class="li"><div class="who"><b>${esc(a.tipo === "feedback" ? "Feedback" : "Avaliação")}: ${esc(a.titulo || a.periodo || "")}</b><small>Leia e dê ciência</small></div><button class="btn sm primary" data-act="rhVerAval" data-id="${esc(a.id)}">Ler</button></div>`);
  }
  // Pesquisa de clima
  for (const p of (S._rhClimaPend || []).slice(0, 1)) {
    blocos.push(`<div class="li"><div class="who"><b>Pesquisa de clima: ${esc(p.titulo || "")}</b><small>Anônima · leva 1 minuto</small></div><button class="btn sm primary" data-act="rhClimaResp" data-id="${esc(p.id)}">Responder</button></div>`);
  }
  // Ausências próximas
  const aus = (S.rhAus || []).filter((a) => a.resp === m.id && a.fim >= t).sort((a, b) => a.ini.localeCompare(b.ini)).slice(0, 2);
  for (const a of aus) blocos.push(`<div class="li"><div class="who"><b>${esc(AUS[a.tipo] || "Ausência")}</b><small>${a.ini === a.fim ? fmtDate(a.ini) : `${fmtDate(a.ini)} a ${fmtDate(a.fim)}`}</small></div></div>`);
  // Certificados e exames vencendo
  const venc = [...(S.rhCert || []).filter((c) => c.resp === m.id).map((c) => ({ n: c.nome, v: c.validade })), ...(S.rhExames || []).filter((c) => c.resp === m.id).map((c) => ({ n: `Exame ${EXAMES[c.tipo] || ""}`.trim(), v: c.validade }))]
    .filter((c) => c.v && diasEntre(t, c.v) <= 60);
  for (const c of venc.slice(0, 2)) { const [cl, tx] = situacaoValidade(c.v); blocos.push(`<div class="li"><div class="who"><b>${esc(c.n)}</b><small><span class="pill ${cl}">${esc(tx)}</span> · avise a gerência</small></div></div>`); }
  return `<div class="card"><div class="card-head"><h2>Minha área</h2><span>${esc(m.nome.split(" ")[0])}</span></div><div class="list">${blocos.join("")}</div></div>`;
}

function comissaoModal(id) {
  const c = (S._rhMinhas || []).find((x) => x.id === id); if (!c) return;
  openModal({ title: `Minha comissão · ${monthName(c.mes)}`, wide: true, submit: "Estou de acordo",
    body: `<p style="margin:0 0 8px">Base ${BRL(c.base)} × ${esc(c.pct)}%${c.bonus ? ` + bônus ${BRL(c.bonus)}${c.bonusObs ? ` (${esc(c.bonusObs)})` : ""}` : ""} = <b>${BRL(c.valor)}</b>${c.status === "pago" ? ` · paga em ${fmtDate(c.pagoEm)}` : ""}</p>
      <div class="tbl-wrap" style="max-height:300px;overflow:auto"><table><thead><tr><th>Data</th><th>Item</th><th class="num">Valor</th></tr></thead><tbody>${(c.itens || []).map((i) => `<tr><td>${fmtDate(i.data)}</td><td>${esc(i.desc)}</td><td class="num">${BRL(i.valor)}</td></tr>`).join("") || `<tr><td colspan="3">Sem itens.</td></tr>`}</tbody></table></div>
      ${fld("cm_obs", "Se algo não confere, conte aqui (vai para a gestão)", `<textarea id="cm_obs" name="obs" maxlength="500"></textarea>`)}`,
    left: `<button type="button" class="btn" id="cmNao">Não confere</button>`,
    onOpen: (form) => { $("#cmNao").onclick = async () => { const obs = form.obs.value.trim(); if (obs.length < 5) { toast("Conte o que não confere"); form.obs.focus(); return; } try { await api("POST", "/api/rh/ciente", { col: "comissoes", id, acordo: false, obs }); toast("Enviado para a gestão conferir"); closeModal(); carregarMinhas(true); } catch (e) { toast(e.userMessage); } }; },
    onSubmit: async (fd) => { try { await api("POST", "/api/rh/ciente", { col: "comissoes", id, acordo: true, obs: fd.get("obs") }); toast("Obrigado! De acordo registrado"); carregarMinhas(true); return true; } catch (e) { toast(e.userMessage); return false; } } });
}

function avalTexto(a) {
  const crit = Object.entries(a.notas || {});
  return `${crit.length ? `<div class="tbl-wrap"><table><tbody>${crit.map(([k, v]) => `<tr><td>${esc(k)}</td><td class="num"><b>${esc(v)}</b> / 5</td></tr>`).join("")}</tbody></table></div>` : ""}
    ${a.fortes ? `<p><b>Pontos fortes:</b> ${esc(a.fortes)}</p>` : ""}${a.melhorar ? `<p><b>O que melhorar:</b> ${esc(a.melhorar)}</p>` : ""}${a.combinado ? `<p><b>Combinado:</b> ${esc(a.combinado)}</p>` : ""}${a.texto ? `<p>${esc(a.texto)}</p>` : ""}`;
}
function verAvalModal(id) {
  const a = (S.rhAval || []).find((x) => x.id === id); if (!a) return;
  const minha = a.resp === meuId() && !a.ciencia;
  openModal({ title: `${a.tipo === "feedback" ? "Feedback" : "Avaliação"} · ${a.titulo || a.periodo || ""}`, wide: true, submit: minha ? "Li e estou ciente" : "",
    body: `<p style="margin:0 0 8px;color:var(--muted)">${esc(nome1(a.resp))} · por ${esc(a.criadoPor || "")} em ${fmtDate((a.criadoEm || "").slice(0, 10))}</p>${avalTexto(a)}
      ${a.ciencia ? `<p class="banner note ${a.ciencia.acordo ? "info" : "warn"}">Ciência em ${fmtDate(a.ciencia.em.slice(0, 10))}${a.ciencia.obs ? `: ${esc(a.ciencia.obs)}` : ""}</p>` : ""}
      ${minha ? fld("av_obs", "Comentário (opcional)", `<textarea id="av_obs" name="obs" maxlength="500"></textarea>`) : ""}`,
    onSubmit: async (fd) => { try { await api("POST", "/api/rh/ciente", { col: "rhAvaliacoes", id, acordo: true, obs: fd.get("obs") }); toast("Ciência registrada"); return true; } catch (e) { toast(e.userMessage); return false; } } });
}
function climaRespModal(id) {
  const p = (S._rhClimaPend || []).find((x) => x.id === id); if (!p) return;
  openModal({ title: p.titulo || "Pesquisa de clima", submit: "Enviar resposta anônima",
    body: `<p style="margin:0 0 8px;color:var(--muted)">Sua resposta não leva seu nome. O resultado só aparece somado, com 3 respostas ou mais. 1 = discordo totalmente, 5 = concordo totalmente.</p>
      ${p.perguntas.map((q, i) => `<div class="field"><span class="flabel">${esc(q)}</span><div class="row" style="gap:10px">${[1, 2, 3, 4, 5].map((n) => `<label style="display:flex;gap:4px;align-items:center"><input type="radio" name="q${i}" value="${n}" required> ${n}</label>`).join("")}</div></div>`).join("")}
      ${fld("cl_c", "Quer dizer mais alguma coisa? (opcional)", `<textarea id="cl_c" name="comentario" maxlength="1000"></textarea>`)}`,
    onSubmit: async (fd) => {
      const notas = p.perguntas.map((_, i) => +fd.get("q" + i));
      if (notas.some((n) => !n)) { toast("Responda todas as perguntas"); return false; }
      try { await api("POST", `/api/rh/clima/${encodeURIComponent(id)}/responder`, { notas, comentario: fd.get("comentario") }); toast("Obrigado! Resposta enviada"); S._rhClimaPend = (S._rhClimaPend || []).filter((x) => x.id !== id); render(); return true; }
      catch (e) { toast(e.userMessage); return false; } } });
}

/* ---------- salários e cálculos (estimativas; a folha oficial é do contador) ---------- */
const F = () => window.SLFolha;
const clts = () => membros().filter((p) => (ficha(p.id).vinculo || "clt") === "clt" && +ficha(p.id).salario > 0);
const ativoNoMes = (id, mes) => { const f = ficha(id); return (!f.admissao || f.admissao <= fimDoMes(mes)) && (!f.desligamento || f.desligamento >= mes + "-01"); };
const mesMenos = (mes, n) => { const [a, m] = mes.split("-").map(Number); const d = new Date(Date.UTC(a, m - 1 - n, 1)); return d.toISOString().slice(0, 7); };
// Comissão do mês: a fechada (com bônus) ou, se o mês está aberto, a parcial calculada agora.
function comissaoMes(id, mes) {
  const f = (S.comissoes || []).find((c) => c.id === `${mes}_${id}`);
  if (f) return { valor: +f.valor || 0, fechada: true };
  const m = membro(id); if (!m || mes > mesAtual()) return { valor: 0, fechada: false };
  return { valor: comissaoCalc(m, mes + "-01", fimDoMes(mes)).valor || 0, fechada: false };
}
// Média das variáveis (comissão + repouso sobre comissão) nos meses fechados indicados — entra em férias, 13º e rescisão.
function mediaVariaveis(id, meses) {
  const vs = meses.map((m) => { const c = (S.comissoes || []).find((x) => x.id === `${m}_${id}`); if (!c) return null; const d = F().diasDoMes(m); return (+c.valor || 0) * (1 + (d.uteis ? d.descanso / d.uteis : 0)); }).filter((v) => v != null);
  return vs.length ? Math.round(vs.reduce((s, v) => s + v, 0) / vs.length * 100) / 100 : 0;
}
const ultimos12 = (mes) => Array.from({ length: 12 }, (_, i) => mesMenos(mes, i + 1));
function folhaPessoa(id, mes) {
  const f = ficha(id); const [a] = mes.split("-").map(Number);
  let dias = 30;
  if (f.admissao && f.admissao.slice(0, 7) === mes) dias = Math.min(30, 30 - Number(f.admissao.slice(8, 10)) + 1);
  if (f.desligamento && f.desligamento.slice(0, 7) === mes) dias = Math.min(dias, Number(f.desligamento.slice(8, 10)));
  const com = comissaoMes(id, mes);
  const h = F().holerite({ mes, salario: +f.salario, comissao: com.valor, dependentes: +f.dependentes || 0, vtCusto: +f.vtCusto || 0, diasTrabalhados: dias });
  const c = F().custoMensal({ salario: h.bruto, media: 0, vtCusto: +f.vtCusto || 0, ano: a });
  return { id, h, comFechada: com.fechada, custo: r2c(h.bruto + h.fgts + c.provFerias + c.prov13 + c.fgtsProv + c.vt), prov: r2c(c.provFerias + c.prov13 + c.fgtsProv) };
}
const r2c = (v) => Math.round(v * 100) / 100;
// Totais do mês, usados também na Contabilidade.
function folhaDoMes(mes) {
  if (!F()) return null;
  const ps = clts().filter((p) => ativoNoMes(p.id, mes)).map((p) => folhaPessoa(p.id, mes));
  const s = (fn) => r2c(ps.reduce((t, x) => t + fn(x), 0));
  return { mes, pessoas: ps.length, bruto: s((x) => x.h.bruto), liquido: s((x) => x.h.liquido), inss: s((x) => x.h.inss), irrf: s((x) => x.h.irrf.valor), vt: s((x) => x.h.vt), fgts: s((x) => x.h.fgts), prov: s((x) => x.prov), custo: s((x) => x.custo), parcial: ps.some((x) => !x.comFechada && x.h.comissao > 0) };
}
function tabFolha() {
  if (!F()) return `<div class="card empty">Cálculos indisponíveis.</div>`;
  const mes = S.rhFolhaMes || mesAtual(); const [ano] = mes.split("-").map(Number);
  const ps = clts().filter((p) => ativoNoMes(p.id, mes)); const linhas = ps.map((p) => ({ p, x: folhaPessoa(p.id, mes) }));
  const T = folhaDoMes(mes); const semSal = membros().filter((p) => (ficha(p.id).vinculo || "clt") === "clt" && !(+ficha(p.id).salario > 0));
  const d13 = clts().map((p) => { const f = ficha(p.id); const av = F().avos13(ano, f.admissao, f.desligamento && f.desligamento.slice(0, 4) == ano ? f.desligamento : null); const meses = Array.from({ length: 12 }, (_, i) => `${ano}-${String(i + 1).padStart(2, "0")}`).filter((m) => m < mesAtual()); return { p, r: F().decimo({ salario: +f.salario, media: mediaVariaveis(p.id, meses), avos: av, dependentes: +f.dependentes || 0, ano }) }; });
  const BR = (v) => BRL(v);
  return `<div class="card"><div class="card-head"><h2>Salários de ${esc(monthName(mes))}/${ano}</h2><div class="row"><input type="month" id="rhFolhaMes" value="${esc(mes)}" style="width:auto" aria-label="Mês"></div></div>
    <p style="margin:0 0 10px;color:var(--muted);max-width:95ch">Estimativa com as tabelas oficiais de ${ano} (INSS, IRRF com a isenção até R$ 5 mil, FGTS 8%) e o repouso remunerado sobre comissões. Serve para planejar e conferir o holerite do contador, que continua responsável pela folha oficial.${T.parcial ? " Comissões de mês em aberto são parciais." : ""}</p>
    ${semSal.length ? `<p class="banner note warn">Sem salário na ficha: ${semSal.map((p) => esc(p.nome)).join(", ")}. Abra a ficha em Pessoas e preencha.</p>` : ""}
    ${linhas.length ? `<div class="tbl-wrap"><table><thead><tr><th>Pessoa</th><th class="num">Salário</th><th class="num">Comissão + repouso</th><th class="num">Bruto</th><th class="num">INSS</th><th class="num">IRRF</th><th class="num">Líquido</th><th class="num">FGTS</th><th class="num">Custo total</th><th></th></tr></thead><tbody>
      ${linhas.map(({ p, x }) => `<tr><td><b>${esc(p.nome)}</b>${x.h.dias < 30 ? `<br><small>${x.h.dias} dias no mês</small>` : ""}</td><td class="num">${BR(x.h.salario)}</td><td class="num">${BR(x.h.comissao + x.h.dsr)}${x.h.comissao && !x.comFechada ? `<br><small>parcial</small>` : ""}</td><td class="num">${BR(x.h.bruto)}</td><td class="num">${BR(x.h.inss)}</td><td class="num">${BR(x.h.irrf.valor)}</td><td class="num"><b>${BR(x.h.liquido)}</b></td><td class="num">${BR(x.h.fgts)}</td><td class="num">${BR(x.custo)}</td>
        <td><button class="btn sm" data-act="rhHolerite" data-id="${esc(p.id)}">Calcular</button></td></tr>`).join("")}
      <tr class="tot"><td>Total (${linhas.length})</td><td></td><td></td><td class="num">${BR(T.bruto)}</td><td class="num">${BR(T.inss)}</td><td class="num">${BR(T.irrf)}</td><td class="num">${BR(T.liquido)}</td><td class="num">${BR(T.fgts)}</td><td class="num">${BR(T.custo)}</td><td></td></tr></tbody></table></div>
      <p style="margin:8px 0 0;color:var(--muted);font-size:.85rem">Custo total = bruto + FGTS + reserva mensal para férias (com 1/3) e 13º, com FGTS, + parte do vale-transporte paga pela clínica. No Simples Nacional (Anexo III) o INSS da empresa já está no DAS. Prazos: salário até o 5º dia útil do mês seguinte; FGTS, INSS e IRRF descontados até o dia 20.</p>` : `<div class="empty">Ninguém CLT com salário cadastrado neste mês.</div>`}</div>
    ${d13.length ? `<div class="card"><div class="card-head"><h2>13º salário de ${ano}</h2><span>1ª parcela até 30/11 · 2ª até 20/12</span></div><div class="tbl-wrap"><table><thead><tr><th>Pessoa</th><th class="num">Meses</th><th class="num">Total</th><th class="num">1ª parcela</th><th class="num">2ª parcela (líquida)</th><th class="num">FGTS</th></tr></thead><tbody>
      ${d13.map(({ p, r }) => `<tr><td>${esc(p.nome)}</td><td class="num">${r.avos}/12</td><td class="num">${BR(r.total)}</td><td class="num">${BR(r.primeira)}</td><td class="num">${BR(r.segunda)}</td><td class="num">${BR(r.fgts)}</td></tr>`).join("")}
      <tr class="tot"><td>Total</td><td></td><td class="num">${BR(d13.reduce((s, x) => s + x.r.total, 0))}</td><td class="num">${BR(d13.reduce((s, x) => s + x.r.primeira, 0))}</td><td class="num">${BR(d13.reduce((s, x) => s + x.r.segunda, 0))}</td><td class="num">${BR(d13.reduce((s, x) => s + x.r.fgts, 0))}</td></tr></tbody></table></div>
      <p style="margin:8px 0 0;color:var(--muted);font-size:.85rem">Inclui a média das comissões fechadas no ano. Conta 1 mês para cada mês com 15 dias ou mais de trabalho.</p></div>` : ""}`;
}
const linhaV = (rot, v, forte = false, neg = false) => `<tr${forte ? ` class="tot"` : ""}><td>${rot}</td><td class="num">${neg && v ? "− " : ""}${BRL(v)}</td></tr>`;
const tabelaV = (l) => `<div class="tbl-wrap"><table><tbody>${l.join("")}</tbody></table></div>`;
const irTxt = (ir) => ir.bruto ? `IRRF (base ${BRL(ir.base)}, ${String(ir.aliquota).replace(".", ",")}%${ir.reducao ? `, redução da Lei 15.270 ${BRL(ir.reducao)}` : ""})` : "IRRF (isento)";
function holeriteModal(id) {
  const p = membro(id); const mes = S.rhFolhaMes || mesAtual(); const x = folhaPessoa(id, mes); const h = x.h;
  openModal({ title: `Holerite estimado · ${p.nome} · ${monthName(mes)}/${mes.slice(0, 4)}`, submit: "", wide: true,
    left: `<div class="row" style="gap:6px;flex-wrap:wrap"><button type="button" class="btn sm" data-act="rhCalc" data-t="ferias" data-id="${esc(id)}">Férias</button><button type="button" class="btn sm" data-act="rhCalc" data-t="decimo" data-id="${esc(id)}">13º salário</button><button type="button" class="btn sm" data-act="rhCalc" data-t="rescisao" data-id="${esc(id)}">Rescisão</button></div>`,
    body: `${tabelaV([
      linhaV(`Salário${h.dias < 30 ? ` (${h.dias} dias)` : ""}`, h.salario),
      h.comissao ? linhaV(`Comissões${x.comFechada ? "" : " (parcial, mês em aberto)"}`, h.comissao) : "",
      h.dsr ? linhaV(`Repouso remunerado sobre comissões (${h.dm.descanso} domingos e feriados ÷ ${h.dm.uteis} dias úteis)`, h.dsr) : "",
      linhaV("Total bruto", h.bruto, true),
      linhaV("INSS", h.inss, false, true), linhaV(irTxt(h.irrf), h.irrf.valor, false, true),
      h.vt ? linhaV("Vale-transporte (até 6% do salário)", h.vt, false, true) : "",
      linhaV("Líquido a receber", h.liquido, true)])}
      <h3 style="margin:12px 0 6px">Por conta da clínica</h3>${tabelaV([linhaV("FGTS (8%)", h.fgts), linhaV("Reserva de férias e 13º (com FGTS)", x.prov), linhaV("Custo total no mês", x.custo, true)])}
      <p style="margin:8px 0 0;color:var(--muted);font-size:.82rem">Estimativa. Horas extras, faltas, adicionais e adiantamentos não entram; o holerite oficial vem do contador. Dependentes no IR: ${+ficha(id).dependentes || 0} (ajuste na ficha).</p>` });
}
// Calculadoras de férias, 13º e rescisão: campos editáveis, resultado na hora.
function calcModal(tipo, id) {
  const p = membro(id); const f = ficha(id); const mes = mesAtual(); const [ano] = mes.split("-").map(Number);
  const media = mediaVariaveis(id, ultimos12(mes)); const fe = feriasDe(id);
  const campos = {
    ferias: `<div class="fgrid">${fld("cc_s", "Salário (R$)", `<input type="number" id="cc_s" name="salario" step="0.01" value="${esc(f.salario || 0)}">`)}${fld("cc_m", "Média de comissões (12 meses)", `<input type="number" id="cc_m" name="media" step="0.01" value="${esc(media)}">`)}${fld("cc_a", "Dias vendidos (abono, até 10)", `<input type="number" id="cc_a" name="abono" min="0" max="10" value="0">`)}${fld("cc_d", "Dependentes no IR", `<input type="number" id="cc_d" name="dep" min="0" value="${esc(+f.dependentes || 0)}">`)}</div>`,
    decimo: `<div class="fgrid">${fld("cc_s", "Salário (R$)", `<input type="number" id="cc_s" name="salario" step="0.01" value="${esc(f.salario || 0)}">`)}${fld("cc_m", "Média de comissões do ano", `<input type="number" id="cc_m" name="media" step="0.01" value="${esc(mediaVariaveis(id, Array.from({ length: 12 }, (_, i) => `${ano}-${String(i + 1).padStart(2, "0")}`).filter((m) => m < mes)))}">`)}${fld("cc_v", "Meses trabalhados no ano", `<input type="number" id="cc_v" name="avos" min="0" max="12" value="${esc(F().avos13(ano, f.admissao, null))}">`)}${fld("cc_d", "Dependentes no IR", `<input type="number" id="cc_d" name="dep" min="0" value="${esc(+f.dependentes || 0)}">`)}</div>`,
    rescisao: `<div class="fgrid">${fld("cc_t", "Tipo", `<select id="cc_t" name="tipo">${Object.entries(F().TIPOS_RESC).map(([k, l]) => opt(k, l, k === "semJusta")).join("")}</select>`)}${fld("cc_x", "Data de saída", `<input type="date" id="cc_x" name="deslig" value="${esc(today())}">`)}${fld("cc_ad", "Admissão", `<input type="date" id="cc_ad" name="admissao" value="${esc(f.admissao || "")}">`)}</div>
      <div class="fgrid">${fld("cc_s", "Salário (R$)", `<input type="number" id="cc_s" name="salario" step="0.01" value="${esc(f.salario || 0)}">`)}${fld("cc_m", "Média de comissões (12 meses)", `<input type="number" id="cc_m" name="media" step="0.01" value="${esc(media)}">`)}${fld("cc_fv", "Dias de férias vencidas", `<input type="number" id="cc_fv" name="fv" min="0" max="60" value="${esc(fe?.aberto?.saldo || 0)}">`)}</div>
      <div class="fgrid">${fld("cc_fg", "Saldo do FGTS (se souber)", `<input type="number" id="cc_fg" name="fgts" step="0.01" placeholder="em branco = estimar">`)}${fld("cc_13", "13º deste ano já pago (R$)", `<input type="number" id="cc_13" name="d13" step="0.01" value="0">`)}${fld("cc_av", "Aviso prévio", `<select id="cc_av" name="aviso"><option value="ind">Indenizado (ou não cumprido)</option><option value="trab">Trabalhado (ou cumprido)</option></select>`)}</div>`,
  }[tipo];
  const titulo = { ferias: "Férias", decimo: "13º salário", rescisao: "Rescisão (simulação)" }[tipo];
  openModal({ title: `${titulo} · ${p.nome}`, submit: "", wide: true, body: `${campos}<div id="cc_res"></div><p style="margin:8px 0 0;color:var(--muted);font-size:.82rem">Estimativa com as tabelas de ${ano}. Confirme com o contador antes de pagar${tipo === "rescisao" ? " ou de comunicar a pessoa. A rescisão oficial depende de documentos e prazos (até 10 dias após a saída)" : ""}.</p>`,
    onOpen: (form) => {
      const n = (k) => +form.elements[k]?.value || 0;
      const go = () => {
        let html = "";
        if (tipo === "ferias") { const r = F().ferias({ salario: n("salario"), media: n("media"), abono: n("abono"), dependentes: n("dep"), ano });
          html = tabelaV([linhaV(`Férias (${r.dias} dias)`, r.valor), linhaV("1/3 constitucional", r.terco), r.abono ? linhaV(`Abono (${r.abono} dias vendidos)`, r.abonoValor) : "", r.abono ? linhaV("1/3 do abono", r.abonoTerco) : "", linhaV("Total bruto", r.bruto, true), linhaV("INSS", r.inss, false, true), linhaV(irTxt(r.irrf), r.irrf.valor, false, true), linhaV("Líquido (pagar até 2 dias antes do início)", r.liquido, true), linhaV("FGTS (clínica)", r.fgts)]); }
        if (tipo === "decimo") { const r = F().decimo({ salario: n("salario"), media: n("media"), avos: n("avos"), dependentes: n("dep"), ano });
          html = tabelaV([linhaV(`13º (${r.avos}/12)`, r.total, true), linhaV("1ª parcela, sem descontos (até 30/11)", r.primeira), linhaV("INSS (na 2ª parcela)", r.inss, false, true), linhaV(irTxt(r.irrf) + " (na 2ª parcela)", r.irrf.valor, false, true), linhaV("2ª parcela líquida (até 20/12)", r.segunda, true), linhaV("FGTS (clínica, nas duas parcelas)", r.fgts)]); }
        if (tipo === "rescisao") {
          const t = form.elements.tipo.value; const ad = form.elements.admissao.value; const dl = form.elements.deslig.value;
          if (!ad || !dl || dl < ad) { $("#cc_res").innerHTML = `<p class="banner note warn">Informe admissão e data de saída.</p>`; return; }
          const r = F().rescisao({ tipo: t, salario: n("salario"), media: n("media"), admissao: ad, desligamento: dl, avisoIndenizado: form.elements.aviso.value === "ind", avisoCumprido: form.elements.aviso.value === "trab", feriasVencidasDias: n("fv"), saldoFgts: form.elements.fgts.value, decimoPago: n("d13"), dependentes: +f.dependentes || 0 });
          html = `<p style="margin:10px 0 6px"><b>${esc(r.tipoTxt)}</b> · ${r.anos} ano(s) completo(s)${r.avisoDias ? ` · aviso indenizado de ${r.avisoDias} dias (conta até ${fmtDate(r.projetada)})` : ""}</p>` + tabelaV([
            linhaV("Saldo de salário", r.saldoSalario), r.avisoValor ? linhaV(`Aviso prévio indenizado (${r.avisoDias} dias)`, r.avisoValor) : "",
            r.dec ? linhaV(`13º proporcional (${r.av13b ? `${r.av13a}/12 de ${r.anoDeslig} + ${r.av13b}/12 de ${r.anoDeslig + 1}, pelo aviso` : `${r.av13}/12`})`, r.dec) : "", r.feriasVenc ? linhaV("Férias vencidas", r.feriasVenc) : "", r.feriasVenc ? linhaV("1/3 das férias vencidas", r.feriasVencTerco) : "",
            r.feriasProp ? linhaV(`Férias proporcionais (${r.avF}/12)`, r.feriasProp) : "", r.feriasProp ? linhaV("1/3 das férias proporcionais", r.feriasPropTerco) : "",
            linhaV("Total bruto", r.proventos, true),
            linhaV("INSS sobre o saldo de salário", r.inssSal, false, true), r.irSal.valor ? linhaV(irTxt(r.irSal), r.irSal.valor, false, true) : "",
            r.inss13 ? linhaV("INSS sobre o 13º", r.inss13, false, true) : "", r.ir13.valor ? linhaV(irTxt(r.ir13) + " sobre o 13º", r.ir13.valor, false, true) : "",
            r.decAdiant ? linhaV("13º já pago", r.decAdiant, false, true) : "", r.avisoDesconto ? linhaV("Aviso prévio não cumprido", r.avisoDesconto, false, true) : "",
            linhaV("Líquido para a pessoa", r.liquido, true)]) +
            `<h3 style="margin:12px 0 6px">FGTS e custo</h3>` + tabelaV([linhaV("FGTS do mês da saída", r.fgtsMes), linhaV(`Saldo do FGTS${r.saldoFgtsEstimado ? " (estimado)" : ""}`, r.saldoFgts), r.multaPct ? linhaV(`Multa de ${r.multaPct}% do FGTS (clínica)`, r.multa) : "", linhaV("Custo total da rescisão para a clínica", r.custoClinica, true)]) +
            `<p style="margin:6px 0 0;font-size:.85rem">Saque do FGTS: ${esc(r.saqueFgts)} · Seguro-desemprego: ${r.seguroDesemprego ? "tem direito (se cumprir os requisitos)" : "não"}.</p>`;
        }
        $("#cc_res").innerHTML = html;
      };
      form.addEventListener("input", go); form.addEventListener("change", go); go();
    } });
}

/* ======================= Gestão > Equipe ======================= */
const TABS = [["pessoas", "Pessoas"], ["desempenho", "Desempenho"], ["ausencias", "Ausências e férias"], ["jornada", "Jornada"], ["certificados", "Certificados e exames"], ["avaliacoes", "Avaliações e clima"], ["recrutamento", "Recrutamento"], ["folha", "Salários e cálculos"]];
function alertasDe(id) {
  const out = []; const f = ficha(id);
  const fe = feriasDe(id);
  if (fe?.aberto && diasEntre(today(), fe.aberto.limite) <= 90) out.push(["vencido", `Férias: ${fe.aberto.saldo} dias até ${fmtDate(fe.aberto.limite)}`]);
  for (const c of (S.rhCert || []).filter((x) => x.resp === id)) { const [cl, tx] = situacaoValidade(c.validade); if (cl && cl !== "realizado") out.push([cl, `${c.nome}: ${tx.toLowerCase()}`]); }
  for (const c of (S.rhExames || []).filter((x) => x.resp === id)) { const [cl, tx] = situacaoValidade(c.validade); if (cl && cl !== "realizado") out.push([cl, `Exame: ${tx.toLowerCase()}`]); }
  if ((f.vinculo || "clt") === "clt" && !(S.rhExames || []).some((x) => x.resp === id)) out.push(["pendente", "Sem exame ocupacional (ASO) registrado"]);
  const integ = rhCfg().integracao || INTEGRACAO_PADRAO; const feitos = Object.keys(f.integracao || {}).filter((k) => integ.includes(k)).length;
  if (f.admissao && diasEntre(f.admissao, today()) <= 90 && feitos < integ.length) out.push(["pendente", `Integração ${feitos}/${integ.length}`]);
  return out;
}

function tabPessoas() {
  const ms = membros();
  return `<div class="card"><div class="card-head"><h2>Pessoas da equipe</h2><button class="btn sm ghost" data-act="rhModelos">Modelos (integração e avaliação)</button></div>
    <p style="margin:0 0 10px;color:var(--muted);max-width:85ch">Dados pessoais, contrato e documentos ficam aqui e só a administração e a gerência veem. Para incluir alguém novo, cadastre a pessoa em Configurações > Equipe e acesso e depois abra a ficha.</p>
    ${ms.length ? `<div class="tbl-wrap"><table><thead><tr><th>Pessoa</th><th>Função</th><th>Vínculo</th><th>Admissão</th><th>Atenção</th><th></th></tr></thead><tbody>${ms.map((p) => { const f = ficha(p.id); const al = alertasDe(p.id);
      return `<tr><td><b>${esc(p.nome)}</b>${f.cargo ? `<br><small>${esc(f.cargo)}</small>` : ""}</td><td>${esc(FUNCOES[funcaoOf(p)] || "")}</td><td>${esc(VINCULOS[f.vinculo || "clt"])}</td><td>${f.admissao ? fmtDate(f.admissao) : `<span class="pill pendente">Falta</span>`}</td>
        <td>${al.map(([c, t]) => `<span class="pill ${c}" style="margin:1px">${esc(t)}</span>`).join(" ") || "—"}</td><td><button class="btn sm" data-act="rhFicha" data-id="${esc(p.id)}">Abrir ficha</button></td></tr>`; }).join("")}</tbody></table></div>` : `<div class="empty">Nenhuma pessoa cadastrada.</div>`}</div>`;
}

function fichaModal(id) {
  const p = membro(id); if (!p) return; const f = { vinculo: "clt", ...ficha(id) }; const esc7 = escala(id);
  const integ = rhCfg().integracao || INTEGRACAO_PADRAO;
  const docs = (S.rhDocs || []).filter((d) => d.dono?.tipo === "membro" && d.dono.id === id).sort((a, b) => (b.criadoEm || "").localeCompare(a.criadoEm || ""));
  openModal({ title: `Ficha · ${p.nome}`, wide: true, submit: "Salvar ficha",
    body: `<div class="fsec"><h3>Dados pessoais</h3>
      <div class="fgrid">${fld("rf_cpf", "CPF", `<input id="rf_cpf" name="cpf" value="${esc(f.cpf || "")}" maxlength="20">`)}${fld("rf_rg", "RG", `<input id="rf_rg" name="rg" value="${esc(f.rg || "")}" maxlength="30">`)}${fld("rf_n", "Nascimento", `<input type="date" id="rf_n" name="nasc" value="${esc(f.nasc || "")}">`)}</div>
      <div class="fgrid">${fld("rf_t", "Telefone", `<input type="tel" id="rf_t" name="tel" value="${esc(f.tel || "")}">`)}${fld("rf_e", "E-mail pessoal", `<input type="email" id="rf_e" name="email" value="${esc(f.email || "")}">`)}${fld("rf_px", "Chave Pix", `<input id="rf_px" name="pix" value="${esc(f.pix || "")}">`)}</div>
      ${fld("rf_end", "Endereço", `<input id="rf_end" name="endereco" value="${esc(f.endereco || "")}">`)}
      <div class="fgrid">${fld("rf_ct", "Contato de emergência", `<input id="rf_ct" name="emergencia" value="${esc(f.emergencia || "")}" placeholder="Nome e telefone">`)}</div></div>
    <div class="fsec"><h3>Contrato</h3>
      <div class="fgrid">${fld("rf_v", "Vínculo", `<select id="rf_v" name="vinculo">${Object.entries(VINCULOS).map(([k, l]) => opt(k, l, f.vinculo === k)).join("")}</select>`)}${fld("rf_c", "Cargo", `<input id="rf_c" name="cargo" value="${esc(f.cargo || "")}" placeholder="ex.: Esteticista aplicadora">`)}${fld("rf_a", "Admissão", `<input type="date" id="rf_a" name="admissao" value="${esc(f.admissao || "")}">`)}</div>
      <div class="fgrid">${fld("rf_s", "Salário fixo (R$)", `<input type="number" id="rf_s" name="salario" min="0" step="0.01" value="${esc(f.salario ?? "")}">`)}${fld("rf_d", "Desligamento", `<input type="date" id="rf_d" name="desligamento" value="${esc(f.desligamento || "")}">`)}${fld("rf_dep", "Dependentes no IR", `<input type="number" id="rf_dep" name="dependentes" min="0" max="20" value="${esc(f.dependentes ?? 0)}">`)}${fld("rf_vt", "Vale-transporte (custo/mês R$)", `<input type="number" id="rf_vt" name="vtCusto" min="0" step="0.01" value="${esc(f.vtCusto ?? "")}" placeholder="0 se não usa">`)}</div>
      <p style="margin:0;color:var(--muted);font-size:.82rem">A comissão é configurada em Configurações > Equipe e acesso. Para quem é CLT, comissão entra na folha com repouso remunerado e reflexos em férias, 13º e FGTS (veja Salários e cálculos).</p></div>
    <div class="fsec"><h3>Escala (horas por dia)</h3><div class="row" style="gap:8px;flex-wrap:wrap">${DIAS.map((d, i) => `<label style="display:flex;flex-direction:column;font-size:.82rem">${d}<input type="number" name="esc${i}" min="0" max="12" step="0.5" value="${esc7[i] / 60}" style="width:70px"></label>`).join("")}</div>
      <p style="margin:4px 0 0;color:var(--muted);font-size:.82rem">Usada para o saldo do registro de jornada (padrão 44 h por semana).</p></div>
    <div class="fsec"><h3>Integração</h3>${integ.map((it, i) => `<label style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="int${i}" ${f.integracao?.[it] ? "checked" : ""}> ${esc(it)}${f.integracao?.[it] ? ` <small style="color:var(--muted)">(${fmtDate(f.integracao[it])})</small>` : ""}</label>`).join("")}</div>
    <div class="fsec"><h3>Documentos</h3><div class="list">${docs.map((d) => `<div class="li"><div class="who"><b>${esc(d.nome)}</b><small>${esc(d.pasta || "")} · ${fmtDate((d.criadoEm || "").slice(0, 10))}</small></div><a class="btn sm" href="/api/rh/arquivos/${encodeURIComponent(d.id)}" target="_blank" rel="noopener">Abrir</a><button type="button" class="btn sm ghost" data-act="rhDocDel" data-id="${esc(d.id)}">Apagar</button></div>`).join("") || `<div class="empty">Nenhum documento.</div>`}</div>
      <div class="row" style="margin-top:6px"><select id="rf_dp" aria-label="Tipo de documento" style="width:auto">${["Contrato", "Documentos pessoais", "Comprovante de endereço", "Certificados", "Exames", "Advertências", "Outros"].map((x) => opt(x, x, false)).join("")}</select><input type="file" id="rf_arq" accept="application/pdf,image/jpeg,image/png,image/webp" data-membro="${esc(id)}"></div></div>`,
    onSubmit: async (fd) => {
      const d = { ...ficha(id) }; delete d.id;
      for (const k of ["cpf", "rg", "nasc", "tel", "email", "pix", "endereco", "emergencia", "vinculo", "cargo", "admissao", "desligamento"]) d[k] = String(fd.get(k) || "").trim();
      d.salario = fd.get("salario") === "" ? null : +fd.get("salario");
      d.dependentes = Math.max(0, Math.round(+fd.get("dependentes") || 0)); d.vtCusto = Math.max(0, +fd.get("vtCusto") || 0);
      d.escala = Object.fromEntries(DIAS.map((_, i) => [i, Math.round((+fd.get("esc" + i) || 0) * 60)]));
      const ant = d.integracao || {}; d.integracao = {};
      integ.forEach((it, i) => { if (fd.get("int" + i) === "on") d.integracao[it] = ant[it] || today(); });
      const ok = await save("rhFichas", id, d); if (ok) toast("Ficha salva"); return !!ok;
    } });
}
document.addEventListener("change", async (e) => {
  const t = e.target;
  if (t.id === "rhFolhaMes" && t.value) { S.rhFolhaMes = t.value; render(); return; }
  if (t.id === "rf_arq" && t.files[0]) {
    const f = t.files[0]; t.value = "";
    if (f.size > 5 * 1024 * 1024) { toast("Arquivo grande demais (máximo 5 MB)"); return; }
    try { await api("POST", "/api/rh/arquivos", { dono: { tipo: "membro", id: t.dataset.membro }, nome: f.name, pasta: $("#rf_dp")?.value || "Outros", arquivo: await lerArquivo(f) }); toast("Documento anexado"); closeModal(); fichaModal(t.dataset.membro); }
    catch (er) { toast(er.userMessage || "Não foi possível anexar"); }
  }
  if (t.id === "rhMes" && t.value) { S.rhMes = t.value; render(); }
  if (t.id === "rhPessoa") { S.rhPessoa = t.value; render(); }
  if (t.classList?.contains("rcArq") && t.files[0]) {
    const f = t.files[0]; t.value = "";
    try { await api("POST", "/api/rh/arquivos", { dono: { tipo: "candidato", id: t.dataset.id }, nome: f.name, pasta: "Currículo", arquivo: await lerArquivo(f) }); toast("Currículo anexado"); }
    catch (er) { toast(er.userMessage || "Não foi possível anexar"); }
  }
});

function modelosModal() {
  const c = rhCfg();
  openModal({ title: "Modelos da equipe", wide: true,
    body: `${fld("md_i", "Passos da integração de quem entra (um por linha)", `<textarea id="md_i" name="integracao" rows="7">${esc((c.integracao || INTEGRACAO_PADRAO).join("\n"))}</textarea>`)}
      ${fld("md_c", "Critérios da avaliação de desempenho (um por linha, nota de 1 a 5)", `<textarea id="md_c" name="criterios" rows="6">${esc((c.criterios || CRITERIOS_PADRAO).join("\n"))}</textarea>`)}`,
    onSubmit: async (fd) => { const l = (k) => String(fd.get(k) || "").split("\n").map((x) => x.trim()).filter(Boolean).slice(0, 30); const ok = await save("rhConfig", "geral", { ...c, id: undefined, integracao: l("integracao"), criterios: l("criterios") }); if (ok) toast("Modelos salvos"); return !!ok; } });
}

function tabDesempenho() {
  const mes = S.rhMes || mesAtual(); const de = mes + "-01"; const ate = mes === mesAtual() ? today() : fimDoMes(mes);
  const vs = vendasDe(mes);
  const vend = membros().filter((p) => funcaoOf(p) === "vendas" || +p.metaVendas > 0 || vs.some((v) => v.vendedorId === p.id)).map((p) => { const mv = vs.filter((v) => v.vendedorId === p.id); const tot = sumV(mv); return { p, n: mv.length, tot, meta: +p.metaVendas || 0, ticket: mv.length ? tot / mv.length : 0 }; }).sort((a, b) => b.tot - a.tot);
  const apl = membros().filter((p) => funcaoOf(p) === "aplicadora").map((p) => ({ p, ...producao(p.id, de, ate) })).sort((a, b) => b.ocup - a.ocup);
  // Avaliações do mês que viraram venda em até 30 dias.
  const avs = S.ags.filter((a) => a.tipo === "avaliacao" && a.status === "realizado" && a.data >= de && a.data <= ate);
  const conv = avs.filter((a) => S.pacotes.some((p) => p.clienteId === a.clienteId && p.status !== "cancelado" && (p.criadoEm || "").slice(0, 10) >= a.data && (p.criadoEm || "").slice(0, 10) <= addDays(a.data, 30)));
  // Ocupação por dia da semana e turno: onde a agenda tem buraco (alvo de campanha e reativação).
  const grade = {}; const turnos = [["m", "Manhã", 0, 720], ["t", "Tarde", 720, 1080], ["n", "Noite", 1080, 1440]];
  for (const p of membros().filter((x) => funcaoOf(x) === "aplicadora")) for (let d = de; d <= ate; d = addDays(d, 1)) {
    if (blqDoDia(d, p.id).some((b) => b.diaInteiro)) continue;
    const dw = new Date(d + "T12:00:00").getDay();
    for (const [k, , a, z] of turnos) {
      const disp = intervalos(d, p.id).reduce((s, [x, y]) => s + Math.max(0, Math.min(y, z) - Math.max(x, a)), 0); if (!disp) continue;
      const uso = S.ags.filter((g) => g.profissionalId === p.id && g.data === d && g.status === "realizado").reduce((s, g) => { const x = toMin(g.hora); const y = x + (+g.duracao || 30); return s + Math.max(0, Math.min(y, z) - Math.max(x, a)); }, 0);
      const c = (grade[`${dw}${k}`] = grade[`${dw}${k}`] || { d: 0, u: 0 }); c.d += disp; c.u += uso;
    }
  }
  const cel = (c) => { if (!c) return `<td>—</td>`; const o = pct(c.u, c.d); return `<td class="num" style="background:${o < 40 ? "rgba(200,60,60,.12)" : o < 70 ? "rgba(220,170,40,.14)" : "rgba(40,150,90,.12)"}">${o}%</td>`; };
  return `<div class="card"><div class="card-head"><h2>Vendas em ${esc(monthName(mes))}</h2><input type="month" id="rhMes" value="${esc(mes)}" style="width:auto" aria-label="Mês"></div>
    ${vend.length ? `<div class="tbl-wrap"><table><thead><tr><th>Pessoa</th><th class="num">Vendas</th><th class="num">Valor</th><th class="num">Meta</th><th class="num">% da meta</th><th class="num">Ticket médio</th></tr></thead><tbody>${vend.map((x) => `<tr><td>${esc(x.p.nome)}</td><td class="num">${x.n}</td><td class="num">${BRL(x.tot)}</td><td class="num">${x.meta ? BRL(x.meta) : "—"}</td><td class="num">${x.meta ? pct(x.tot, x.meta) + "%" : "—"}</td><td class="num">${BRL(x.ticket)}</td></tr>`).join("")}</tbody></table></div>` : `<div class="empty">Sem vendas no mês.</div>`}
    <p style="margin:10px 0 0">Avaliações realizadas: <b>${avs.length}</b> · viraram venda em até 30 dias: <b>${conv.length}</b> (${pct(conv.length, avs.length)}%)</p></div>
    <div class="card"><div class="card-head"><h2>Aplicadoras</h2><span>ocupação = tempo de sessões feitas ÷ horário disponível</span></div>
    ${apl.length ? `<div class="tbl-wrap"><table><thead><tr><th>Pessoa</th><th class="num">Sessões feitas</th><th class="num">Horas atendidas</th><th class="num">Horas disponíveis</th><th class="num">Ocupação</th><th class="num">Faltas de clientes</th><th class="num">Valor das sessões</th></tr></thead><tbody>${apl.map((x) => `<tr><td>${esc(x.p.nome)}</td><td class="num">${x.sessoes}</td><td class="num">${hm(x.min)}</td><td class="num">${hm(x.disp)}</td><td class="num"><b>${x.ocup}%</b></td><td class="num">${x.faltas}</td><td class="num">${BRL(x.valor)}</td></tr>`).join("")}</tbody></table></div>` : `<div class="empty">Nenhuma aplicadora cadastrada.</div>`}</div>
    <div class="card"><div class="card-head"><h2>Onde a agenda tem horário vago</h2><span>${esc(monthName(mes))}</span></div>
      <p style="margin:0 0 8px;color:var(--muted)">Vermelho = menos de 40% ocupado. Use esses dias e turnos em campanhas, cupons e na reativação de clientes.</p>
      <div class="tbl-wrap"><table><thead><tr><th>Turno</th>${DIAS.map((d) => `<th class="num">${d}</th>`).join("")}</tr></thead><tbody>${turnos.map(([k, l]) => `<tr><td>${l}</td>${DIAS.map((_, i) => cel(grade[`${i}${k}`])).join("")}</tr>`).join("")}</tbody></table></div></div>`;
}

function tabAusencias() {
  const t = today();
  const lista = (S.rhAus || []).slice().sort((a, b) => b.ini.localeCompare(a.ini));
  const prox = lista.filter((a) => a.fim >= addDays(t, -30));
  const clt = membros().filter((p) => (ficha(p.id).vinculo || "clt") === "clt");
  return `<div class="card"><div class="card-head"><h2>Ausências</h2><button class="btn sm primary" data-act="rhAusNova">Registrar ausência</button></div>
    <p style="margin:0 0 8px;color:var(--muted);max-width:85ch">Ao registrar, a agenda da pessoa fica bloqueada no período. A equipe vê só "Férias", "Folga" ou "Ausência" (atestado é dado de saúde e não aparece).</p>
    ${prox.length ? `<div class="tbl-wrap"><table><thead><tr><th>Pessoa</th><th>Tipo</th><th>Período</th><th>Obs.</th><th></th></tr></thead><tbody>${prox.map((a) => `<tr><td>${esc(nome1(a.resp))}</td><td>${esc(AUS[a.tipo] || a.tipo)}</td><td>${a.ini === a.fim ? fmtDate(a.ini) : `${fmtDate(a.ini)} a ${fmtDate(a.fim)}`}${a.diaInteiro === false ? ` (${esc(a.horaIni)}–${esc(a.horaFim)})` : ""}</td><td>${esc(a.obs || "")}</td><td><button class="btn sm ghost" data-act="rhAusDel" data-id="${esc(a.id)}">Apagar</button></td></tr>`).join("")}</tbody></table></div>` : `<div class="empty">Nenhuma ausência recente ou marcada.</div>`}</div>
    <div class="card"><div class="card-head"><h2>Férias (CLT)</h2><span>estimativa · o contador confirma</span></div>
    <p style="margin:0 0 8px;color:var(--muted);max-width:85ch">A cada 12 meses de trabalho a pessoa ganha 30 dias, que precisam ser tirados nos 12 meses seguintes (depois disso a empresa paga em dobro). Podem ser divididos em até 3 partes (uma de 14 dias ou mais, as outras de 5 dias ou mais), com aviso de 30 dias.</p>
    ${clt.length ? `<div class="tbl-wrap"><table><thead><tr><th>Pessoa</th><th>Admissão</th><th>Período a tirar</th><th class="num">Saldo</th><th>Tirar até</th></tr></thead><tbody>${clt.map((p) => { const fe = feriasDe(p.id); if (!fe) return `<tr><td>${esc(p.nome)}</td><td colspan="4"><span class="pill pendente">Informe a admissão na ficha</span></td></tr>`;
      const a = fe.aberto; const dl = a ? diasEntre(t, a.limite) : null;
      return `<tr><td>${esc(p.nome)}</td><td>${fmtDate(ficha(p.id).admissao)}</td><td>${a ? `${fmtDate(a.ini)} a ${fmtDate(a.fim)}` : `Em formação (completa ${fmtDate(fe.atual.fim)})`}</td><td class="num">${a ? `${a.saldo} dias` : "—"}</td><td>${a ? `<span class="pill ${dl < 0 ? "vencido" : dl <= 90 ? "pendente" : "realizado"}">${fmtDate(a.limite)}${dl < 0 ? " (vencido)" : ""}</span>` : "—"}</td></tr>`; }).join("")}</tbody></table></div>` : `<div class="empty">Ninguém com vínculo CLT.</div>`}</div>`;
}
function ausModal() {
  openModal({ title: "Registrar ausência", submit: "Registrar",
    body: `<div class="fgrid">${fld("au_p", "Pessoa *", `<select id="au_p" name="membroId" required><option value="">—</option>${membros().map((p) => opt(p.id, p.nome, false)).join("")}</select>`)}${fld("au_t", "Tipo", `<select id="au_t" name="tipo">${Object.entries(AUS).map(([k, l]) => opt(k, l, k === "ferias")).join("")}</select>`)}</div>
      <div class="fgrid">${fld("au_i", "De *", `<input type="date" id="au_i" name="ini" required value="${today()}">`)}${fld("au_f", "Até *", `<input type="date" id="au_f" name="fim" required value="${today()}">`)}</div>
      <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="parte"> Só parte do dia</label>
      <div class="fgrid">${fld("au_hi", "Das", `<input type="time" id="au_hi" name="horaIni" value="08:00">`)}${fld("au_hf", "Até", `<input type="time" id="au_hf" name="horaFim" value="12:00">`)}</div>
      ${fld("au_o", "Observação (só a gestão vê)", `<input id="au_o" name="obs" maxlength="500" placeholder="ex.: entregou atestado de 2 dias">`)}
      <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="bloquear" checked> Bloquear a agenda da pessoa no período</label>`,
    onSubmit: async (fd) => {
      const parte = fd.get("parte") === "on";
      try {
        const r = await api("POST", "/api/rh/ausencias", { membroId: fd.get("membroId"), tipo: fd.get("tipo"), ini: fd.get("ini"), fim: parte ? fd.get("ini") : fd.get("fim"), diaInteiro: !parte, horaIni: fd.get("horaIni"), horaFim: fd.get("horaFim"), obs: fd.get("obs"), bloquearAgenda: fd.get("bloquear") === "on" });
        toast(r.conflitos ? `Registrado. Atenção: ${r.conflitos} sessão(ões) marcada(s) com a pessoa no período — remarque na Agenda.` : "Ausência registrada"); return true;
      } catch (e) { toast(e.userMessage); return false; } } });
}

function tabJornada() {
  const mes = S.rhMes || mesAtual(); const ms = membros(); const id = S.rhPessoa && membro(S.rhPessoa) ? S.rhPessoa : ms[0]?.id;
  if (!id) return `<div class="card empty">Nenhuma pessoa cadastrada.</div>`;
  const ate = mes === mesAtual() ? today() : fimDoMes(mes); const esc7 = escala(id);
  const linhas = []; let saldo = 0, totT = 0, totP = 0;
  for (let d = mes + "-01"; d <= ate; d = addDays(d, 1)) {
    const j = jornadaDe(id, d); const aus = (S.rhAus || []).find((a) => a.resp === id && a.ini <= d && a.fim >= d && a.diaInteiro !== false);
    const prev = aus && aus.tipo !== "falta" ? 0 : esc7[new Date(d + "T12:00:00").getDay()] || 0;
    const tr = minutosTrab(j?.marcas).tot; if (!j && !prev && !aus) continue;
    const s = d === today() ? 0 : tr - prev; saldo += s; totT += tr; totP += prev;
    linhas.push(`<tr><td>${fmtDate(d)} <small>${DIAS[new Date(d + "T12:00:00").getDay()]}</small></td><td>${(j?.marcas || []).map((m) => `${esc(m.h)}${m.ajustada ? "*" : ""} ${esc(MARCAS[m.t].split(" ")[0].toLowerCase())}`).join(" · ") || (aus ? esc(AUS[aus.tipo]) : `<span class="pill pendente">Sem marcação</span>`)}</td><td class="num">${hm(tr)}</td><td class="num">${hm(prev)}</td><td class="num" style="color:${s < 0 ? "var(--bad,#b33)" : "inherit"}">${d === today() ? "—" : hm(s)}</td><td><button class="btn sm ghost" data-act="rhJorAjuste" data-id="${esc(`${d}_${id}`)}">Ajustar</button></td></tr>`);
  }
  return `<div class="card"><div class="card-head"><h2>Registro de jornada</h2><div class="row"><select id="rhPessoa" aria-label="Pessoa" style="width:auto">${ms.map((p) => opt(p.id, p.nome, p.id === id)).join("")}</select><input type="month" id="rhMes" value="${esc(mes)}" style="width:auto" aria-label="Mês"></div></div>
    <p style="margin:0 0 8px;color:var(--muted);max-width:85ch">Controle interno (com até 20 pessoas a lei não exige ponto). Cada pessoa marca em Painel > Minha área; a hora é a do servidor. * = ajustada pela gestão (o motivo fica guardado).</p>
    <div class="kpis"><div class="kpi"><label>Trabalhado</label><b>${hm(totT)}</b></div><div class="kpi"><label>Previsto na escala</label><b>${hm(totP)}</b></div><div class="kpi ${saldo < 0 ? "alert" : ""}"><label>Banco de horas do mês</label><b>${hm(saldo)}</b></div></div>
    ${linhas.length ? `<div class="tbl-wrap"><table><thead><tr><th>Dia</th><th>Marcações</th><th class="num">Trabalhado</th><th class="num">Previsto</th><th class="num">Saldo</th><th></th></tr></thead><tbody>${linhas.reverse().join("")}</tbody></table></div>` : `<div class="empty">Nada no mês.</div>`}</div>`;
}
function jorAjusteModal(id) {
  const j = (S.rhJor || []).find((x) => x.id === id); const marcas = j?.marcas?.length ? j.marcas : [{ t: "entrada", h: "08:00" }, { t: "saida", h: "17:00" }];
  const linhas = [...marcas, ...Array(Math.max(0, 6 - marcas.length)).fill({ t: "", h: "" })];
  openModal({ title: `Ajustar jornada · ${nome1(id.slice(11))} · ${fmtDate(id.slice(0, 10))}`, submit: "Salvar ajuste",
    body: `${linhas.map((m, i) => `<div class="fgrid"><select name="t${i}" aria-label="Marcação ${i + 1}"><option value="">—</option>${Object.entries(MARCAS).map(([k, l]) => opt(k, l, m.t === k)).join("")}</select><input type="time" name="h${i}" value="${esc(m.h)}" aria-label="Hora ${i + 1}"></div>`).join("")}
      ${fld("ja_m", "Motivo do ajuste *", `<input id="ja_m" name="motivo" required maxlength="300" placeholder="ex.: esqueceu de marcar a saída, confirmado com a gerência">`)}
      ${(j?.ajustes || []).length ? `<p style="color:var(--muted);font-size:.82rem">Ajustes anteriores: ${j.ajustes.map((a) => `${fmtDate(a.em.slice(0, 10))} por ${esc(a.por)} (${esc(a.motivo)}; antes: ${esc(a.antes)})`).join(" · ")}</p>` : ""}`,
    onSubmit: async (fd) => {
      const marcasN = linhas.map((_, i) => ({ t: fd.get("t" + i), h: fd.get("h" + i) })).filter((m) => m.t && m.h);
      try { await api("PUT", `/api/rh/jornada/${encodeURIComponent(id)}`, { marcas: marcasN, motivo: fd.get("motivo") }); toast("Jornada ajustada"); return true; } catch (e) { toast(e.userMessage); return false; } } });
}

function tabCertificados() {
  const cert = (S.rhCert || []).slice().sort((a, b) => (a.validade || "9").localeCompare(b.validade || "9"));
  const ex = (S.rhExames || []).slice().sort((a, b) => (a.validade || "9").localeCompare(b.validade || "9"));
  const st = (v) => { const [c, t] = situacaoValidade(v); return c ? `<span class="pill ${c}">${esc(t)}</span>` : "Sem validade"; };
  return `<div class="card"><div class="card-head"><h2>Certificados e treinamentos</h2><button class="btn sm primary" data-act="rhCertNovo">Adicionar</button></div>
    <p style="margin:0 0 8px;color:var(--muted)">Curso de laser, biossegurança, primeiros socorros… A vigilância sanitária pode pedir. Aviso 60 dias antes de vencer.</p>
    ${cert.length ? `<div class="tbl-wrap"><table><thead><tr><th>Pessoa</th><th>Certificado</th><th>Emissor</th><th>Emissão</th><th>Situação</th><th></th></tr></thead><tbody>${cert.map((c) => `<tr><td>${esc(nome1(c.resp))}</td><td>${esc(c.nome)}</td><td>${esc(c.emissor || "")}</td><td>${c.emissao ? fmtDate(c.emissao) : "—"}</td><td>${st(c.validade)}</td><td><button class="btn sm ghost" data-act="rhCertEd" data-id="${esc(c.id)}">Editar</button></td></tr>`).join("")}</tbody></table></div>` : `<div class="empty">Nenhum certificado registrado.</div>`}</div>
    <div class="card"><div class="card-head"><h2>Exames ocupacionais (ASO)</h2><button class="btn sm primary" data-act="rhExNovo">Adicionar</button></div>
    <p style="margin:0 0 8px;color:var(--muted)">Guarde só tipo, data, validade e se está apta. Diagnóstico não entra no sistema (dado de saúde).</p>
    ${ex.length ? `<div class="tbl-wrap"><table><thead><tr><th>Pessoa</th><th>Tipo</th><th>Data</th><th>Resultado</th><th>Situação</th><th></th></tr></thead><tbody>${ex.map((c) => `<tr><td>${esc(nome1(c.resp))}</td><td>${esc(EXAMES[c.tipo] || c.tipo)}</td><td>${c.data ? fmtDate(c.data) : "—"}</td><td>${c.apto === false ? `<span class="pill vencido">Inapta</span>` : "Apta"}</td><td>${st(c.validade)}</td><td><button class="btn sm ghost" data-act="rhExEd" data-id="${esc(c.id)}">Editar</button></td></tr>`).join("")}</tbody></table></div>` : `<div class="empty">Nenhum exame registrado.</div>`}</div>`;
}
function certModal(c) {
  const n = !c; c = c || { resp: "", nome: "", emissor: "", emissao: "", validade: "" };
  openModal({ title: n ? "Novo certificado" : "Certificado", left: n ? "" : `<button type="button" class="btn danger" data-act="rhCertDel" data-id="${esc(c.id)}">Apagar</button>`,
    body: `<div class="fgrid">${fld("ce_p", "Pessoa *", `<select id="ce_p" name="resp" required><option value="">—</option>${membros().map((p) => opt(p.id, p.nome, p.id === c.resp)).join("")}</select>`)}${fld("ce_n", "Certificado *", `<input id="ce_n" name="nome" required maxlength="120" value="${esc(c.nome)}" placeholder="ex.: Curso de laser diodo">`)}</div>
      <div class="fgrid">${fld("ce_e", "Emissor", `<input id="ce_e" name="emissor" maxlength="120" value="${esc(c.emissor || "")}">`)}${fld("ce_d", "Emissão", `<input type="date" id="ce_d" name="emissao" value="${esc(c.emissao || "")}">`)}${fld("ce_v", "Validade", `<input type="date" id="ce_v" name="validade" value="${esc(c.validade || "")}">`)}</div>
      <p style="margin:0;color:var(--muted);font-size:.82rem">Para guardar o arquivo do certificado, anexe na ficha da pessoa (tipo "Certificados").</p>`,
    onSubmit: async (fd) => { const d = { resp: fd.get("resp"), nome: String(fd.get("nome")).trim(), emissor: String(fd.get("emissor") || "").trim(), emissao: fd.get("emissao") || "", validade: fd.get("validade") || "", criadoEm: c.criadoEm || today() }; const ok = await save("rhCertificados", n ? null : c.id, d); if (ok) toast("Certificado salvo"); return !!ok; } });
}
function exameModal(c) {
  const n = !c; c = c || { resp: "", tipo: "periodico", data: today(), validade: addDays(today(), 365), apto: true };
  openModal({ title: n ? "Novo exame ocupacional" : "Exame ocupacional", left: n ? "" : `<button type="button" class="btn danger" data-act="rhExDel" data-id="${esc(c.id)}">Apagar</button>`,
    body: `<div class="fgrid">${fld("ex_p", "Pessoa *", `<select id="ex_p" name="resp" required><option value="">—</option>${membros().map((p) => opt(p.id, p.nome, p.id === c.resp)).join("")}</select>`)}${fld("ex_t", "Tipo", `<select id="ex_t" name="tipo">${Object.entries(EXAMES).map(([k, l]) => opt(k, l, c.tipo === k)).join("")}</select>`)}</div>
      <div class="fgrid">${fld("ex_d", "Data", `<input type="date" id="ex_d" name="data" value="${esc(c.data || "")}">`)}${fld("ex_v", "Próximo exame até", `<input type="date" id="ex_v" name="validade" value="${esc(c.validade || "")}">`)}${fld("ex_a", "Resultado", `<select id="ex_a" name="apto">${opt("1", "Apta", c.apto !== false)}${opt("0", "Inapta", c.apto === false)}</select>`)}</div>`,
    onSubmit: async (fd) => { const d = { resp: fd.get("resp"), tipo: fd.get("tipo"), data: fd.get("data") || "", validade: fd.get("validade") || "", apto: fd.get("apto") === "1" }; const ok = await save("rhExames", n ? null : c.id, d); if (ok) toast("Exame salvo"); return !!ok; } });
}

function tabAvaliacoes() {
  const av = (S.rhAval || []).slice().sort((a, b) => (b.criadoEm || "").localeCompare(a.criadoEm || ""));
  const media = (a) => { const v = Object.values(a.notas || {}).map(Number).filter(Boolean); return v.length ? (v.reduce((s, x) => s + x, 0) / v.length).toFixed(1).replace(".", ",") : "—"; };
  const cl = (S.rhClima || []).slice().sort((a, b) => (b.criadoEm || "").localeCompare(a.criadoEm || ""));
  return `<div class="card"><div class="card-head"><h2>Avaliações e feedbacks</h2><div class="row"><button class="btn sm" data-act="rhAvalNova" data-t="feedback">Registrar feedback</button><button class="btn sm primary" data-act="rhAvalNova" data-t="avaliacao">Nova avaliação</button></div></div>
    <p style="margin:0 0 8px;color:var(--muted)">A pessoa vê a avaliação dela em Minha área e dá ciência (pode comentar).</p>
    ${av.length ? `<div class="tbl-wrap"><table><thead><tr><th>Pessoa</th><th>Tipo</th><th>Período</th><th class="num">Média</th><th>Ciência</th><th></th></tr></thead><tbody>${av.map((a) => `<tr><td>${esc(nome1(a.resp))}</td><td>${a.tipo === "feedback" ? "Feedback" : "Avaliação"}</td><td>${esc(a.titulo || a.periodo || "")}</td><td class="num">${a.tipo === "feedback" ? "—" : media(a)}</td><td>${a.ciencia ? `<span class="pill ${a.ciencia.acordo ? "realizado" : "pendente"}">${fmtDate(a.ciencia.em.slice(0, 10))}</span>` : `<span class="pill pendente">Aguardando</span>`}</td><td><button class="btn sm ghost" data-act="rhVerAval" data-id="${esc(a.id)}">Ver</button></td></tr>`).join("")}</tbody></table></div>` : `<div class="empty">Nenhuma avaliação ainda.</div>`}</div>
    <div class="card"><div class="card-head"><h2>Pesquisa de clima (anônima)</h2><button class="btn sm primary" data-act="rhClimaNova">Nova pesquisa</button></div>
    <p style="margin:0 0 8px;color:var(--muted);max-width:85ch">Ajuda a cumprir a NR-1 (riscos psicossociais: carga de trabalho, assédio, apoio da liderança). Ninguém vê quem respondeu o quê; o resultado aparece com 3 respostas ou mais.</p>
    ${cl.length ? `<div class="list">${cl.map((p) => `<div class="li"><div class="who"><b>${esc(p.titulo)}</b><small>${p.status === "aberta" ? "Aberta para respostas" : "Encerrada"} · ${fmtDate((p.criadoEm || "").slice(0, 10))}</small></div><button class="btn sm" data-act="rhClimaRes" data-id="${esc(p.id)}">Resultado</button><button class="btn sm ghost" data-act="rhClimaSt" data-id="${esc(p.id)}">${p.status === "aberta" ? "Encerrar" : "Reabrir"}</button></div>`).join("")}</div>` : `<div class="empty">Nenhuma pesquisa ainda.</div>`}</div>`;
}
function avalModal(tipo) {
  const crit = rhCfg().criterios || CRITERIOS_PADRAO; const fb = tipo === "feedback";
  openModal({ title: fb ? "Registrar feedback" : "Nova avaliação de desempenho", wide: true, submit: "Salvar",
    body: `<div class="fgrid">${fld("av_p", "Pessoa *", `<select id="av_p" name="resp" required><option value="">—</option>${membros().map((p) => opt(p.id, p.nome, false)).join("")}</select>`)}${fld("av_t", fb ? "Assunto *" : "Período *", `<input id="av_t" name="titulo" required maxlength="120" placeholder="${fb ? "ex.: atendimento da cliente X" : "ex.: 2º semestre de 2026"}">`)}</div>
      ${fb ? fld("av_x", "Feedback *", `<textarea id="av_x" name="texto" required maxlength="2000" placeholder="O que aconteceu, o impacto e o que se espera daqui para frente"></textarea>`)
    : `${crit.map((c, i) => `<div class="field"><span class="flabel">${esc(c)}</span><div class="row" style="gap:10px">${[1, 2, 3, 4, 5].map((n) => `<label style="display:flex;gap:4px;align-items:center"><input type="radio" name="c${i}" value="${n}" ${n === 3 ? "checked" : ""}> ${n}</label>`).join("")}</div></div>`).join("")}
      ${fld("av_f", "Pontos fortes", `<textarea id="av_f" name="fortes" maxlength="1000"></textarea>`)}${fld("av_m", "O que melhorar", `<textarea id="av_m" name="melhorar" maxlength="1000"></textarea>`)}${fld("av_c", "Combinado (plano para o próximo período)", `<textarea id="av_c" name="combinado" maxlength="1000"></textarea>`)}`}`,
    onSubmit: async (fd) => {
      const d = { resp: fd.get("resp"), tipo: fb ? "feedback" : "avaliacao", titulo: String(fd.get("titulo")).trim(), criadoEm: new Date().toISOString(), criadoPor: S.me?.nome || "" };
      if (fb) d.texto = String(fd.get("texto")).trim(); else { d.notas = Object.fromEntries(crit.map((c, i) => [c, +fd.get("c" + i) || 3])); for (const k of ["fortes", "melhorar", "combinado"]) d[k] = String(fd.get(k) || "").trim(); }
      const ok = await save("rhAvaliacoes", null, d); if (ok) toast("Salvo. A pessoa verá em Minha área"); return !!ok; } });
}
function climaNovaModal() {
  openModal({ title: "Nova pesquisa de clima", submit: "Abrir pesquisa",
    body: `${fld("cn_t", "Título *", `<input id="cn_t" name="titulo" required maxlength="80" value="Clima de ${esc(monthName(mesAtual()))}">`)}${fld("cn_p", "Perguntas (uma por linha, resposta de 1 a 5)", `<textarea id="cn_p" name="perguntas" rows="7">${esc(CLIMA_PADRAO.join("\n"))}</textarea>`)}`,
    onSubmit: async (fd) => { const perguntas = String(fd.get("perguntas")).split("\n").map((x) => x.trim()).filter(Boolean).slice(0, 15); if (!perguntas.length) { toast("Escreva ao menos uma pergunta"); return false; } const ok = await save("rhClima", null, { titulo: String(fd.get("titulo")).trim(), perguntas, status: "aberta", criadoEm: new Date().toISOString() }); if (ok) toast("Pesquisa aberta. A equipe responde em Minha área"); return !!ok; } });
}
async function climaResultado(id) {
  const p = (S.rhClima || []).find((x) => x.id === id);
  try {
    const r = await api("GET", `/api/rh/clima/${encodeURIComponent(id)}/resultado`);
    openModal({ title: `Resultado · ${p?.titulo || ""}`, wide: true, submit: "",
      body: r.poucas ? `<p>${r.n} resposta${r.n === 1 ? "" : "s"} até agora. O resultado aparece com ${r.minimo} ou mais, para ninguém ser identificado.</p>`
        : `<p style="margin:0 0 8px">${r.n} respostas. 1 = discordo totalmente, 5 = concordo totalmente.</p><div class="tbl-wrap"><table><thead><tr><th>Pergunta</th><th class="num">Média</th><th class="num">Notas 1 ou 2</th></tr></thead><tbody>${r.perguntas.map((q) => `<tr><td>${esc(q.t)}</td><td class="num"><b>${q.media ?? "—"}</b></td><td class="num">${q.baixas ? `<span class="pill vencido">${q.baixas}</span>` : 0}</td></tr>`).join("")}</tbody></table></div>
          ${r.comentarios.length ? `<h3>Comentários</h3><ul>${r.comentarios.map((c) => `<li>${esc(c)}</li>`).join("")}</ul>` : ""}<p style="color:var(--muted);font-size:.82rem">Média abaixo de 3 ou várias notas 1 e 2 pedem conversa com a equipe e um plano de ação (guarde no PGR com a empresa de segurança do trabalho).</p>` });
  } catch (e) { toast(e.userMessage); }
}

function tabRecrutamento() {
  const vagas = (S.rhVagas || []).slice().sort((a, b) => (b.criadoEm || "").localeCompare(a.criadoEm || ""));
  const cands = (S.rhCand || []);
  const velhos = cands.filter((c) => c.etapa === "reprovado" && c.encerradoEm && diasEntre(c.encerradoEm, today()) > 180);
  return `<div class="card"><div class="card-head"><h2>Vagas</h2><button class="btn sm primary" data-act="rhVagaNova">Nova vaga</button></div>
    ${vagas.length ? `<div class="list">${vagas.map((v) => { const cs = cands.filter((c) => c.vagaId === v.id); return `<div class="li"><div class="who"><b>${esc(v.cargo)}</b><small>${v.status === "aberta" ? "Aberta" : "Encerrada"} · ${cs.length} candidata${cs.length === 1 ? "" : "s"}</small></div><button class="btn sm" data-act="rhCandNovo" data-id="${esc(v.id)}">Adicionar candidata</button><button class="btn sm ghost" data-act="rhVagaSt" data-id="${esc(v.id)}">${v.status === "aberta" ? "Encerrar" : "Reabrir"}</button></div>`; }).join("")}</div>` : `<div class="empty">Nenhuma vaga.</div>`}</div>
    <div class="card"><div class="card-head"><h2>Candidatas</h2>${velhos.length ? `<button class="btn sm danger" data-act="rhCandLimpar">Apagar ${velhos.length} que não seguiram há mais de 6 meses</button>` : ""}</div>
    <p style="margin:0 0 8px;color:var(--muted)">LGPD: guarde currículo só enquanto houver processo seletivo; quem não seguiu pode ser apagada depois de 6 meses.</p>
    ${cands.length ? `<div class="tbl-wrap"><table><thead><tr><th>Nome</th><th>Vaga</th><th>Contato</th><th>Etapa</th><th>Entrevista</th><th></th></tr></thead><tbody>${cands.sort((a, b) => (b.criadoEm || "").localeCompare(a.criadoEm || "")).map((c) => { const cv = (S.rhDocs || []).find((d) => d.dono?.tipo === "candidato" && d.dono.id === c.id);
      return `<tr><td>${esc(c.nome)}</td><td>${esc((S.rhVagas || []).find((v) => v.id === c.vagaId)?.cargo || "")}</td><td>${esc(c.contato || "")}</td><td>${esc(ETAPAS[c.etapa] || "")}</td><td>${c.entrevista ? fmtDate(c.entrevista) : "—"}</td><td><div class="row" style="gap:4px">${cv ? `<a class="btn sm" href="/api/rh/arquivos/${encodeURIComponent(cv.id)}" target="_blank" rel="noopener">Currículo</a>` : `<label class="btn sm">Anexar currículo<input type="file" class="rcArq" data-id="${esc(c.id)}" accept="application/pdf,image/jpeg,image/png" hidden></label>`}<button class="btn sm ghost" data-act="rhCandEd" data-id="${esc(c.id)}">Editar</button></div></td></tr>`; }).join("")}</tbody></table></div>` : `<div class="empty">Nenhuma candidata.</div>`}</div>`;
}
function vagaModal() {
  openModal({ title: "Nova vaga", body: `${fld("vg_c", "Cargo *", `<input id="vg_c" name="cargo" required maxlength="80" placeholder="ex.: Recepcionista e vendas">`)}${fld("vg_d", "Descrição e requisitos", `<textarea id="vg_d" name="descricao" maxlength="2000"></textarea>`)}`,
    onSubmit: async (fd) => { const ok = await save("rhVagas", null, { cargo: String(fd.get("cargo")).trim(), descricao: String(fd.get("descricao") || "").trim(), status: "aberta", criadoEm: new Date().toISOString() }); if (ok) toast("Vaga criada"); return !!ok; } });
}
function candModal(c, vagaId) {
  const n = !c; c = c || { nome: "", contato: "", vagaId, etapa: "recebido", entrevista: "", notas: "" };
  openModal({ title: n ? "Nova candidata" : c.nome, left: n ? "" : `<button type="button" class="btn danger" data-act="rhCandDel" data-id="${esc(c.id)}">Apagar</button>`,
    body: `<div class="fgrid">${fld("cd_n", "Nome *", `<input id="cd_n" name="nome" required maxlength="120" value="${esc(c.nome)}">`)}${fld("cd_c", "Telefone ou e-mail", `<input id="cd_c" name="contato" maxlength="120" value="${esc(c.contato || "")}">`)}</div>
      <div class="fgrid">${fld("cd_e", "Etapa", `<select id="cd_e" name="etapa">${Object.entries(ETAPAS).map(([k, l]) => opt(k, l, c.etapa === k)).join("")}</select>`)}${fld("cd_i", "Entrevista", `<input type="date" id="cd_i" name="entrevista" value="${esc(c.entrevista || "")}">`)}</div>
      ${fld("cd_o", "Anotações da entrevista", `<textarea id="cd_o" name="notas" maxlength="2000">${esc(c.notas || "")}</textarea>`)}`,
    onSubmit: async (fd) => { const etapa = fd.get("etapa"); const d = { ...c, nome: String(fd.get("nome")).trim(), contato: String(fd.get("contato") || "").trim(), etapa, entrevista: fd.get("entrevista") || "", notas: String(fd.get("notas") || "").trim(), criadoEm: c.criadoEm || new Date().toISOString(), encerradoEm: ["aprovado", "reprovado"].includes(etapa) ? c.encerradoEm || today() : "" }; delete d.id; const ok = await save("rhCandidatos", n ? null : c.id, d); if (ok) toast("Candidata salva"); return !!ok; } });
}

function viewEquipe() {
  if (!ehRh()) return `<div class="card empty">Sem acesso.</div>`;
  const tab = TABS.some(([k]) => k === S.rhTab) ? S.rhTab : "pessoas";
  const body = { pessoas: tabPessoas, desempenho: tabDesempenho, ausencias: tabAusencias, jornada: tabJornada, certificados: tabCertificados, avaliacoes: tabAvaliacoes, recrutamento: tabRecrutamento, folha: tabFolha }[tab]();
  const alertas = membros().reduce((s, p) => s + alertasDe(p.id).filter(([c]) => c === "vencido").length, 0);
  return `<div class="page-head"><div><h1>Equipe</h1><p>Pessoas, desempenho, ausências, jornada, certificados, avaliações, recrutamento e cálculos de salário, férias, 13º e rescisão. A folha oficial e o eSocial continuam com o contador.</p></div></div>
    <div class="tabs" role="tablist" style="margin-top:0">${TABS.map(([k, l]) => `<button role="tab" class="${tab === k ? "on" : ""}" data-act="rhTab" data-t="${k}">${esc(l)}${k === "pessoas" && alertas ? ` <span class="badge">${alertas}</span>` : ""}</button>`).join("")}</div>${body}`;
}

const confirmar = (msg) => window.confirm(msg);
Object.assign(A, {
  rhTab: (d) => { S.rhTab = d.t; render(); },
  rhHolerite: (d) => holeriteModal(d.id),
  rhCalc: (d) => calcModal(d.t, d.id),
  rhMarcar: (d) => marcar(d.t),
  rhComissao: (d) => comissaoModal(d.id),
  rhVerAval: (d) => verAvalModal(d.id),
  rhClimaResp: (d) => climaRespModal(d.id),
  rhFicha: (d) => fichaModal(d.id),
  rhFichaDe: (d) => { location.hash = "#equipe"; S.rhTab = "pessoas"; setTimeout(() => fichaModal(d.id), 50); },
  rhModelos: () => modelosModal(),
  rhDocDel: async (d) => { if (!confirmar("Apagar este documento?")) return; try { await api("DELETE", `/api/rh/arquivos/${encodeURIComponent(d.id)}`); toast("Documento apagado"); closeModal(); } catch (e) { toast(e.userMessage); } },
  rhAusNova: () => ausModal(),
  rhAusDel: async (d) => { if (!confirmar("Apagar esta ausência? O bloqueio da agenda também sai.")) return; try { await api("DELETE", `/api/rh/ausencias/${encodeURIComponent(d.id)}`); toast("Ausência apagada"); } catch (e) { toast(e.userMessage); } },
  rhJorAjuste: (d) => jorAjusteModal(d.id),
  rhCertNovo: () => certModal(null),
  rhCertEd: (d) => certModal((S.rhCert || []).find((x) => x.id === d.id)),
  rhCertDel: async (d) => { if (confirmar("Apagar este certificado?") && await del("rhCertificados", d.id)) { toast("Apagado"); closeModal(); } },
  rhExNovo: () => exameModal(null),
  rhExEd: (d) => exameModal((S.rhExames || []).find((x) => x.id === d.id)),
  rhExDel: async (d) => { if (confirmar("Apagar este exame?") && await del("rhExames", d.id)) { toast("Apagado"); closeModal(); } },
  rhAvalNova: (d) => avalModal(d.t),
  rhClimaNova: () => climaNovaModal(),
  rhClimaRes: (d) => climaResultado(d.id),
  rhClimaSt: async (d) => { const p = (S.rhClima || []).find((x) => x.id === d.id); if (p && await patch("rhClima", d.id, { status: p.status === "aberta" ? "encerrada" : "aberta" })) toast("Pesquisa atualizada"); },
  rhVagaNova: () => vagaModal(),
  rhVagaSt: async (d) => { const v = (S.rhVagas || []).find((x) => x.id === d.id); if (v && await patch("rhVagas", d.id, { status: v.status === "aberta" ? "encerrada" : "aberta" })) toast("Vaga atualizada"); },
  rhCandNovo: (d) => candModal(null, d.id),
  rhCandEd: (d) => candModal((S.rhCand || []).find((x) => x.id === d.id)),
  rhCandDel: async (d) => { if (!confirmar("Apagar a candidata e o currículo?")) return; for (const cv of (S.rhDocs || []).filter((x) => x.dono?.tipo === "candidato" && x.dono.id === d.id)) await api("DELETE", `/api/rh/arquivos/${encodeURIComponent(cv.id)}`).catch(() => {}); if (await del("rhCandidatos", d.id)) { toast("Apagada"); closeModal(); } },
  rhCandLimpar: async () => {
    const velhos = (S.rhCand || []).filter((c) => c.etapa === "reprovado" && c.encerradoEm && diasEntre(c.encerradoEm, today()) > 180);
    if (!velhos.length) { toast("Só candidatas que não seguiram são apagadas"); return; }
    if (!confirmar(`Apagar ${velhos.length} candidata(s) que não seguiram há mais de 6 meses, com os currículos?`)) return;
    for (const c of velhos) { for (const cv of (S.rhDocs || []).filter((x) => x.dono?.tipo === "candidato" && x.dono.id === c.id)) await api("DELETE", `/api/rh/arquivos/${encodeURIComponent(cv.id)}`).catch(() => {}); await del("rhCandidatos", c.id); }
    toast("Candidatas antigas apagadas");
  },
});

return { viewEquipe, cardMinhaArea, feriasDe, minutosTrab, folhaDoMes };
};
