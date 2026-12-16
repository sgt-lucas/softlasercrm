/* Agentes de IA (Configurações → Agentes de IA, só administração). Etapa 1 do plano (dezembro/2026):
   - Visão geral: interruptor geral, gasto do mês contra o teto de cada agente, tetos, modelos e chaves.
   - Base da clínica (o "cérebro"): textos aprovados que os agentes consultam, por seção.
   - WhatsApp: o cartão do robô (veio de Integrações).
   - Aprovações: o que os agentes pediram; os mesmos botões aparecem na missão de aprovação.
   - Relatórios: resumos e relatórios dos agentes, ações que viram missão e pautas do Instagram aprovadas.
   - Perguntar: conversa com o cérebro, o financeiro, a estratégia e o social media.
   - Registro: cada chamada dos agentes (90 dias).
   Carregado antes de app.js; o app chama window.SLAgentes(ctx). */
"use strict";
window.SLAgentes = function (X) {
const { S, A, esc, opt, fld, toast, render, openModal, papelReal, cardRobo } = X;
const api = (m, u, b) => SL.api(m, u, b);
const brl = (n) => (+n || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const quando = (iso) => { try { return new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }); } catch (e) { return ""; } };
const resumoChave = (r) => r?.configurado ? `salva (termina em ${esc(r.final)})` : "não informada";
const SUBS = [["geral", "Visão geral"], ["base", "Base da clínica"], ["whatsapp", "WhatsApp"], ["aprovacoes", "Aprovações"], ["relatorios", "Relatórios"], ["perguntar", "Perguntar"], ["registro", "Registro"]];

function carregar(chave, url) {
  if (S[chave] === undefined && !S[`_c_${chave}`]) {
    S[`_c_${chave}`] = true;
    api("GET", url).then((r) => { S[chave] = r; render(); }).catch((e) => { S[chave] = { erro: e.userMessage || "Não foi possível carregar." }; render(); }).finally(() => { S[`_c_${chave}`] = false; });
  }
  return S[chave];
}
function recarregar(...chaves) { for (const c of chaves) S[c] = undefined; render(); }

function tabAgentes() {
  if (papelReal() !== "admin") return `<div class="empty">Só a administração configura os agentes de IA.</div>`;
  const sub = S.agSub || "geral";
  const g = carregar("agGeral", "/api/admin/agentes");
  const pend = g?.aprovacoesPendentes || 0;
  const corpo = sub === "base" ? subBase() : sub === "whatsapp" ? (cardRobo ? cardRobo() : "") : sub === "aprovacoes" ? subAprovacoes() : sub === "registro" ? subRegistro() : sub === "relatorios" ? subRelatorios() : sub === "perguntar" ? subPerguntar(g) : subGeral(g);
  return `<p style="margin:0 0 10px;color:var(--muted);max-width:85ch">Os agentes de IA ajudam a equipe e as clientes, sempre com travas: cada um só usa as funções que o sistema libera para ele, tem teto de gasto por mês e pede aprovação para o que é público ou não tem volta.</p>
    ${g?.pausaGeral ? `<div class="note bad" style="margin-bottom:12px"><b>Todos os agentes estão pausados.</b> O WhatsApp passa as conversas para a equipe e nenhum agente chama a IA. <button type="button" class="btn sm" data-act="agPausa" data-v="0">Retomar os agentes</button></div>` : ""}
    <div class="tabs" role="tablist" style="margin-bottom:12px">${SUBS.map(([k, l]) => `<button type="button" class="tab ${sub === k ? "on" : ""}" data-act="agSub" data-t="${k}">${l}${k === "aprovacoes" && pend ? ` <span class="badge">${pend}</span>` : ""}</button>`).join("")}</div>
    ${corpo}`;
}

/* ---------- visão geral ---------- */
function situacao(a, g) {
  if (g.pausaGeral) return `<span class="pill vencido">Pausado</span>`;
  return a.ativo ? `<span class="pill realizado">Ligado</span>` : `<span class="pill pendente">Desligado</span>`;
}
function barra(u, teto) {
  const pct = teto ? Math.min(100, Math.round((u / teto) * 100)) : 0;
  return `<div class="meta-bar ${pct >= 100 ? "" : ""}" title="${pct}% do teto"><i style="width:${pct}%;${pct >= 80 ? "background:#b3261e" : ""}"></i></div><small style="color:var(--muted)">${brl(u)} de ${brl(teto)} (${pct}%)</small>`;
}
function subGeral(g) {
  if (!g) return `<div class="empty">Carregando…</div>`;
  if (g.erro) return `<div class="note bad">${esc(g.erro)}</div>`;
  const ags = g.agentes || [];
  const totalUso = ags.reduce((s, a) => s + (+a.uso?.reais || 0) + (+a.uso?.fotosReais || 0), 0);
  const totalTeto = ags.reduce((s, a) => s + (+a.teto || 0) + (+a.tetoFotos || 0), 0);
  const wa = ags.find((a) => a.id === "whatsapp");
  const linhas = ags.map((a) => `<tr><td><b>${esc(a.nome)}</b><br><small style="color:var(--muted)">${esc(a.resumo)}</small></td><td>${situacao(a, g)}</td>
      <td style="min-width:170px">${barra(a.uso?.reais || 0, a.teto)}${a.tetoFotos !== undefined ? `<div style="margin-top:6px"><small>Fotos:</small> ${barra(a.uso?.fotosReais || 0, a.tetoFotos)}</div>` : ""}</td>
      <td><small>${esc((g.modelos || []).find((m) => m.id === a.modelo)?.nome || a.modelo)}</small></td>
      <td><small>${a.chavePropria?.configurado ? `própria (…${esc(a.chavePropria.final)})` : "usa a geral"}</small></td></tr>`).join("");
  const tetoIn = (a) => a.id === "whatsapp"
    ? fld("ag_t_whatsapp", `${esc(a.nome)}: teto (R$/mês)`, `<input type="number" id="ag_t_whatsapp" name="tetoWhatsapp" min="0" step="1" value="${esc(a.teto)}">`)
    : fld(`ag_t_${a.id}`, `${esc(a.nome)}: teto (R$/mês)`, `<input type="number" id="ag_t_${a.id}" name="teto_${a.id}" min="0" step="1" value="${esc(a.teto)}">`)
      + (a.tetoFotos !== undefined ? fld(`ag_tf_${a.id}`, "Fotos do gerador: teto (R$/mês)", `<input type="number" id="ag_tf_${a.id}" name="tetoFotos_${a.id}" min="0" step="1" value="${esc(a.tetoFotos)}">`) : "");
  const ligarIn = (a) => a.id === "whatsapp" ? "" : `<label style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="ativo_${a.id}" ${a.ativo ? "checked" : ""}> ${esc(a.nome)}</label>`;
  const modeloIn = (a) => a.id === "whatsapp" ? "" : fld(`ag_m_${a.id}`, `${esc(a.nome)}: modelo de IA`, `<select id="ag_m_${a.id}" name="modelo_${a.id}">${(g.modelos || []).map((m) => opt(m.id, m.nome, m.id === a.modelo)).join("")}</select>`);
  return `<div class="card"><div class="card-head"><h2>Gasto do mês</h2><span>${brl(totalUso)} de ${brl(totalTeto)}</span></div>
      <div class="note info" style="margin-bottom:10px">Lembretes do WhatsApp cobrados pela Meta neste mês: <b>${wa?.uso?.lembretes || 0}</b> (cerca de ${brl(wa?.uso?.lembretesReais || 0)} de ${brl(g.meta?.teto)}). Ao chegar em 80% do teto de um agente, a administração recebe aviso no celular; no teto, o agente para até o mês virar.</div>
      <div class="tbl-wrap"><table><thead><tr><th>Agente</th><th>Situação</th><th>Gasto no mês</th><th>Modelo</th><th>Chave</th></tr></thead><tbody>${linhas}</tbody></table></div>
      ${g.aprovacoesPendentes ? `<div class="row" style="margin-top:10px"><button type="button" class="btn sm primary" data-act="agSub" data-t="aprovacoes">${g.aprovacoesPendentes} pedido(s) aguardando aprovação</button></div>` : ""}
      <div class="row" style="margin-top:12px">${g.pausaGeral ? `<button type="button" class="btn" data-act="agPausa" data-v="0">Retomar os agentes</button>` : `<button type="button" class="btn danger" data-act="agPausa" data-v="1">Pausar todos os agentes agora</button>`}<small style="color:var(--muted)">Botão de emergência: vale na hora para todos.</small></div></div>
    <div class="card"><div class="card-head"><h2>Tetos, modelos e chaves</h2></div>
      <form id="agForm">
        <h3 style="margin:6px 0">Agentes ligados</h3>
        <p style="margin:0 0 6px;color:var(--muted);max-width:85ch">Ligado, o agente faz as rotinas dele (financeiro: balcão sem baixa todo dia e resumo na segunda; cérebro: perguntas sem resposta na terça; social: pauta na quinta; estratégia: relatório a partir do dia 2) e responde na aba Perguntar. O WhatsApp liga na aba WhatsApp.</p>
        <div class="row" style="gap:16px;flex-wrap:wrap;margin-bottom:8px">${ags.map(ligarIn).join("")}</div>
        <h3 style="margin:6px 0">Tetos por mês</h3>
        <div class="fgrid">${ags.map(tetoIn).join("")}
          ${fld("ag_meta", "Lembretes pagos à Meta: teto (R$/mês)", `<input type="number" id="ag_meta" name="metaTeto" min="0" step="1" value="${esc(g.meta?.teto)}">`)}
          ${fld("ag_cot", "Cotação do dólar usada nas contas", `<input type="number" id="ag_cot" name="cotacaoDolar" min="1" max="20" step="0.01" value="${esc(g.cotacaoDolar)}">`)}</div>
        <h3 style="margin:6px 0">Social media (Instagram)</h3>
        <p style="margin:0 0 6px;color:var(--muted);max-width:85ch">Ligado, o agente escreve rascunhos nos dias e no horário abaixo. Eles aparecem em <a href="#comercial" data-act="comTab" data-t="instagram" data-go="1">Comercial → Instagram</a> e chegam como missão de aprovação. Nada é publicado pelo sistema: depois de aprovado, a equipe posta.</p>
        <label style="display:flex;gap:8px;align-items:center;margin-bottom:8px"><input type="checkbox" name="socialAtivo" ${ags.find((a) => a.id === "social")?.ativo ? "checked" : ""}> Ligar o agente de social media</label>
        <div class="row" style="gap:10px;flex-wrap:wrap;margin-bottom:8px">${["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"].map((d, i) => `<label style="display:flex;gap:4px;align-items:center"><input type="checkbox" name="socialDia" value="${i}" ${(g.social?.dias || []).includes(i) ? "checked" : ""}> ${d}</label>`).join("")}</div>
        <div class="fgrid">${fld("ag_sh", "Horário dos rascunhos", `<input type="time" id="ag_sh" name="socialHora" value="${esc(g.social?.hora || "07:00")}">`)}
          ${fld("ag_sn", "Rascunhos por dia", `<select id="ag_sn" name="socialPorDia">${[1, 2, 3].map((n) => opt(String(n), String(n), n === (g.social?.porDia || 1))).join("")}</select>`)}</div>
        <h3 style="margin:6px 0">Modelos</h3>
        <p style="margin:0 0 6px;color:var(--muted)">Haiku 5.5 é o econômico; Sonnet 5.5 escreve melhor e custa 20 vezes mais (recomendado no social media e no relatório de estratégia). O modelo do WhatsApp fica na aba WhatsApp.</p>
        <div class="fgrid">${ags.map(modeloIn).join("")}</div>
        <h3 style="margin:6px 0">Chaves da Anthropic</h3>
        <p style="margin:0 0 6px;color:var(--muted);max-width:85ch">Recomendado: no console da Anthropic, um espaço de trabalho (workspace) por agente, cada um com limite de gasto e chave própria. Se uma chave vazar, apaga só aquela. Sem chave própria, o agente usa a chave geral.</p>
        <div class="fgrid">${fld("ag_cg", `Chave geral <small style="color:var(--muted)">${resumoChave(g.chaveGeral)}</small>`, `<input type="password" id="ag_cg" name="chaveGeral" autocomplete="off" placeholder="${g.chaveGeral?.configurado ? "deixe vazio para manter" : "sk-ant-..."}">`)}
          ${ags.map((a) => fld(`ag_c_${a.id}`, `${esc(a.nome)} <small style="color:var(--muted)">${resumoChave(a.chavePropria)}</small>`, `<input type="password" id="ag_c_${a.id}" name="chave_${a.id}" autocomplete="off" placeholder="deixe vazio para manter">`)).join("")}</div>
        <div class="row" style="margin-top:10px"><button type="submit" class="btn primary">Salvar</button></div>
      </form></div>
    <div class="card"><div class="card-head"><h2>O que cada agente faz</h2></div>
      <p style="margin:0 0 8px;color:var(--muted);max-width:85ch">O que não está nestas listas o agente não consegue fazer, mesmo que alguém peça: as funções são travadas no servidor. Pedidos de aprovação chegam como missão para a administração.</p>
      ${ags.map((a) => `<details style="margin-bottom:8px"><summary><b>${esc(a.nome)}</b> </summary>
        <div class="fgrid" style="margin-top:8px">${[["Faz sozinho", a.sozinho], ["Só com aprovação", a.aprovacao], ["Nunca faz", a.nunca]].map(([t, l]) => `<div><b>${t}</b><ul style="margin:4px 0 0;padding-left:18px">${(l || []).map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>`).join("")}</div></details>`).join("")}</div>`;
}

/* ---------- Base da clínica ---------- */
function subBase() {
  const b = carregar("agBase", "/api/admin/agentes/base");
  if (!b) return `<div class="empty">Carregando…</div>`;
  if (b.erro) return `<div class="note bad">${esc(b.erro)}</div>`;
  if (!S.agSecoes || S.agSecoesVersao !== b.versao) { S.agSecoes = (b.secoes || []).map((s) => ({ ...s, usaEm: [...(s.usaEm || [])] })); S.agSecoesVersao = b.versao; }
  const ags = b.agentes || [];
  return `<div class="card"><div class="card-head"><h2>Base da clínica</h2><small style="color:var(--muted)">${b.atualizadoEm ? `Atualizada em ${esc(quando(b.atualizadoEm))}${b.atualizadoPor ? ` por ${esc(b.atualizadoPor)}` : ""}` : "Ainda não salva: mostrando o texto inicial"}</small></div>
    <p style="margin:0 0 10px;color:var(--muted);max-width:85ch">É o "cérebro" da clínica: os agentes só respondem com o que está aqui. Escreva em frases simples e marque em cada seção quais agentes podem usá-la. Nada de dado pessoal de cliente nesta base.</p>
    <form id="agBaseForm">
      ${S.agSecoes.map((s, i) => `<div class="card" style="background:var(--bg,#fafafa);margin-bottom:10px">
        <div class="row" style="justify-content:space-between;gap:8px">${fld(`agb_t_${i}`, "Título da seção", `<input type="text" id="agb_t_${i}" data-i="${i}" data-k="titulo" class="agb" maxlength="120" value="${esc(s.titulo)}">`)}<button type="button" class="btn sm ghost" data-act="agBaseTirar" data-i="${i}" aria-label="Tirar a seção ${esc(s.titulo)}">Tirar seção</button></div>
        ${fld(`agb_x_${i}`, "Texto", `<textarea id="agb_x_${i}" data-i="${i}" data-k="texto" class="agb" rows="${Math.min(14, Math.max(4, Math.ceil((s.texto || "").length / 110)))}">${esc(s.texto)}</textarea>`)}
        <div class="row" style="gap:14px;flex-wrap:wrap"><small style="color:var(--muted)">Usada por:</small>${ags.map((a) => `<label style="display:flex;gap:6px;align-items:center"><input type="checkbox" class="agb-usa" data-i="${i}" data-a="${esc(a.id)}" ${(s.usaEm || []).includes(a.id) ? "checked" : ""}> ${esc(a.nome)}</label>`).join("")}</div>
      </div>`).join("")}
      <div class="row" style="margin-top:6px"><button type="submit" class="btn primary">Salvar a base</button><button type="button" class="btn" data-act="agBaseNova">Nova seção</button><button type="button" class="btn ghost" data-act="agBaseDesfazer">Desfazer mudanças não salvas</button></div>
    </form></div>`;
}

/* ---------- aprovações ---------- */
function subAprovacoes() {
  const r = carregar("agAprov", "/api/admin/agentes/aprovacoes");
  if (!r) return `<div class="empty">Carregando…</div>`;
  if (r.erro) return `<div class="note bad">${esc(r.erro)}</div>`;
  const lista = r.aprovacoes || [];
  const pend = lista.filter((a) => a.status === "pendente");
  const hist = lista.filter((a) => a.status !== "pendente").slice(0, 50);
  const item = (a) => `<div class="li"><div class="who"><b>${esc(a.titulo)}</b><small>${esc(a.agenteNome)} · pedido em ${esc(quando(a.criadoEm))}${a.status !== "pendente" ? ` · ${a.status === "aprovado" ? "aprovado" : "recusado"} por ${esc(a.decididoPorNome || "")} em ${esc(quando(a.decididoEm))}${a.motivo ? `: ${esc(a.motivo)}` : ""}` : ""}</small>${a.descricao ? `<small style="white-space:pre-wrap;display:block;margin-top:4px">${esc(a.descricao)}</small>` : ""}</div>
    ${a.status === "pendente" ? `<div class="row" style="flex-wrap:nowrap"><button type="button" class="btn sm primary" data-act="iaAprovar" data-id="${esc(a.id)}">Aprovar</button><button type="button" class="btn sm" data-act="iaRecusar" data-id="${esc(a.id)}">Recusar</button></div>` : `<span class="pill ${a.status === "aprovado" ? "realizado" : "cancelado"}">${a.status === "aprovado" ? "Aprovado" : "Recusado"}</span>`}</div>`;
  return `<div class="card"><div class="card-head"><h2>Aguardando aprovação</h2><span>${pend.length}</span></div>
      ${pend.length ? `<div class="list">${pend.map(item).join("")}</div>` : `<div class="empty">Nenhum pedido aguardando. Os pedidos também chegam como missão em Dia a dia → Missões.</div>`}</div>
    ${hist.length ? `<div class="card"><div class="card-head"><h2>Decididos</h2></div><div class="list">${hist.map(item).join("")}</div></div>` : ""}`;
}

/* ---------- registro ---------- */
function subRegistro() {
  const r = carregar("agReg", `/api/admin/agentes/registro${S.agRegAg ? `?agente=${encodeURIComponent(S.agRegAg)}` : ""}`);
  const g = S.agGeral;
  const filtro = `<select id="agRegAg" style="width:auto" aria-label="Agente">${opt("", "Todos os agentes", !S.agRegAg)}${(g?.agentes || []).map((a) => opt(a.id, a.nome, S.agRegAg === a.id)).join("")}</select>`;
  if (!r) return `<div class="empty">Carregando…</div>`;
  if (r.erro) return `<div class="note bad">${esc(r.erro)}</div>`;
  const nome = (id) => id === "geral" ? "Geral" : (g?.agentes || []).find((a) => a.id === id)?.nome || id;
  const regs = r.registros || [];
  return `<div class="card"><div class="card-head"><h2>Registro das chamadas</h2>${filtro}</div>
    <p style="margin:0 0 8px;color:var(--muted)">Cada resposta ou ação de um agente fica aqui por 90 dias: o que foi usado, para quem e quanto custou. O texto das conversas não entra no registro.</p>
    ${regs.length ? `<div class="tbl-wrap"><table><thead><tr><th>Quando</th><th>Agente</th><th>O que fez</th><th>Para quem</th><th>Custo</th></tr></thead><tbody>${regs.map((x) => `<tr><td>${esc(quando(x.em))}</td><td>${esc(nome(x.agente))}</td><td>${x.erro ? `<b style="color:#b3261e">${esc(x.funcao)}</b>` : esc(x.funcao)}${x.detalhe ? `<br><small style="color:var(--muted)">${esc(x.detalhe)}</small>` : ""}</td><td><small>${esc(x.quem || "")}</small></td><td><small>${x.usd ? `US$ ${(+x.usd).toFixed(4)}` : "—"}</small></td></tr>`).join("")}</tbody></table></div>` : `<div class="empty">Nenhuma chamada registrada ainda.</div>`}</div>`;
}

/* ---------- relatórios ---------- */
const ROTINAS = [["financeiro_balcao", "Financeiro: balcão sem baixa"], ["financeiro_semana", "Financeiro: resumo da semana"], ["cerebro_semana", "Cérebro: perguntas sem resposta"], ["social_semana", "Social: pauta da próxima semana"], ["estrategia_mes", "Estratégia: relatório do mês passado"]];
function subRelatorios() {
  const r = carregar("agRel", "/api/admin/agentes/relatorios");
  if (!r) return `<div class="empty">Carregando…</div>`;
  if (r.erro) return `<div class="note bad">${esc(r.erro)}</div>`;
  const nome = (id) => (S.agGeral?.agentes || []).find((a) => a.id === id)?.nome || id;
  const rels = r.relatorios || [];
  const acoes = (x) => (x.acoes || []).length ? `<h3 style="margin:10px 0 4px">Ações propostas</h3><div class="list">${x.acoes.map((a, i) => `<div class="li"><div class="who"><b>${esc(a.titulo)}</b><small>${esc(a.porque)}</small><small style="color:var(--muted)">Como medir: ${esc(a.como_medir)}</small></div>${a.missaoId ? `<span class="pill realizado">Virou missão</span>` : `<button type="button" class="btn sm" data-act="agAcao" data-id="${esc(x.id)}" data-n="${i}">Virar missão</button>`}</div>`).join("")}</div>` : "";
  const lotes = (r.conteudo || []).map((l) => `<details style="margin-bottom:8px"><summary><b>Semana de ${esc((l.semana?.de || "").split("-").reverse().join("/"))}</b> <small style="color:var(--muted)">${(l.posts || []).length} publicações · aprovada por ${esc(l.aprovadoPor || "")}</small></summary>
      ${(l.posts || []).map((p) => `<div class="card" style="margin:8px 0"><b>${esc((p.dia || "").split("-").reverse().join("/"))} · ${esc(p.formato)} · ${esc(p.tema)}</b><p style="white-space:pre-wrap;margin:6px 0">${esc(p.legenda)}\n${esc((p.hashtags || []).join(" "))}</p><small style="color:var(--muted)">Arte: ${esc(p.ideia_arte)}</small><div class="row" style="margin-top:6px"><button type="button" class="btn sm" data-act="agCopiar" data-t="${esc(`${p.legenda}\n\n${(p.hashtags || []).join(" ")}`)}">Copiar legenda</button></div></div>`).join("")}</details>`).join("");
  return `<div class="card"><div class="card-head"><h2>Rodar uma rotina agora</h2></div>
      <p style="margin:0 0 8px;color:var(--muted)">As rotinas rodam sozinhas nos dias certos. Use para testar depois de ligar um agente (cada uma gasta do teto do agente).</p>
      <div class="row" style="flex-wrap:wrap;gap:8px">${ROTINAS.map(([k, l]) => `<button type="button" class="btn sm" data-act="agRodar" data-t="${k}">${l}</button>`).join("")}</div></div>
    <div class="card"><div class="card-head"><h2>Relatórios</h2><span>${rels.length}</span></div>
      ${rels.length ? rels.map((x) => `<details style="margin-bottom:10px" ${x === rels[0] ? "open" : ""}><summary><b>${esc(x.titulo)}</b> <small style="color:var(--muted)">${esc(nome(x.agente))} · ${esc(quando(x.criadoEm))}</small></summary><div style="white-space:pre-wrap;margin:8px 0">${esc(x.texto)}</div>${acoes(x)}</details>`).join("") : `<div class="empty">Nenhum relatório ainda. Ligue o agente financeiro ou o de estratégia na Visão geral.</div>`}</div>
    <div class="card"><div class="card-head"><h2>Pautas do Instagram aprovadas</h2></div>
      <p style="margin:0 0 8px;color:var(--muted)">A publicação é feita pela equipe, à mão, no Instagram. O agente só sugere o texto e a ideia da arte.</p>
      ${lotes || `<div class="empty">Nenhuma pauta aprovada ainda. As pautas chegam como pedido de aprovação toda quinta.</div>`}</div>`;
}

/* ---------- perguntar ---------- */
function chatHtml(agente, escopo) {
  const hist = (S.agChat = S.agChat || {})[agente] || [];
  return `<div class="list" style="max-height:420px;overflow:auto;margin-bottom:8px">${hist.length ? hist.map((m) => `<div class="li" style="${m.de === "ia" ? "" : "background:var(--bg,#f6f6f6)"}"><div class="who"><b>${m.de === "ia" ? "Agente" : "Você"}</b><small style="white-space:pre-wrap;display:block">${esc(m.texto)}</small></div></div>`).join("") : `<div class="empty">Faça uma pergunta.</div>`}${S.agChatEspera === agente ? `<div class="empty">Pensando…</div>` : ""}</div>
    <form class="agPergForm" data-ag="${esc(agente)}" data-escopo="${esc(escopo)}"><div class="row" style="gap:8px;align-items:flex-end"><textarea name="pergunta" rows="2" class="grow" maxlength="2000" required aria-label="Pergunta" placeholder="Escreva sua pergunta"></textarea><button type="submit" class="btn primary" ${S.agChatEspera ? "disabled" : ""}>Perguntar</button>${hist.length ? `<button type="button" class="btn ghost" data-act="agChatLimpar" data-ag="${esc(agente)}">Limpar</button>` : ""}</div></form>`;
}
function subPerguntar(g) {
  const ags = (g?.agentes || []).filter((a) => a.id !== "whatsapp");
  const ag = S.agPergAg || "cerebro";
  const a = ags.find((x) => x.id === ag);
  const dicas = { cerebro: "Ex.: qual o preparo antes da sessão de axila?", financeiro: "Ex.: quanto entrou em novembro e quanto está vencido?", estrategia: "Ex.: por que as avaliações caíram no mês passado?", social: "Ex.: escreva 3 legendas sobre depilação no verão." };
  return `<div class="card"><div class="card-head"><h2>Perguntar a um agente</h2><select id="agPergAg" style="width:auto" aria-label="Agente">${ags.map((x) => opt(x.id, x.nome, x.id === ag)).join("")}</select></div>
    ${a && !a.ativo ? `<div class="note info" style="margin-bottom:8px">Este agente está desligado. Ligue em Visão geral → Agentes ligados.</div>` : ""}
    <p style="margin:0 0 8px;color:var(--muted)">${esc(dicas[ag] || "")} A conversa não fica guardada: some ao sair da tela.</p>
    ${chatHtml(ag, "admin")}</div>`;
}
// Cartão do cérebro para toda a equipe (Missões → Procedimentos), quando ele está ligado.
window.SLCerebroCard = function () {
  if (S._cerebroOn === undefined && !S._cCerebro) { S._cCerebro = true; api("GET", "/api/agentes/perguntar").then((r) => { S._cerebroOn = !!r.cerebro; render(); }).catch(() => { S._cerebroOn = false; }); }
  if (!S._cerebroOn) return "";
  return `<div class="card" style="margin-bottom:12px"><div class="card-head"><h2>Perguntar ao cérebro</h2></div><p style="margin:0 0 8px;color:var(--muted)">Responde com a Base da clínica e os procedimentos. Se a resposta não estiver lá, ele avisa e anota a pergunta para a administração.</p>${chatHtml("cerebro", "equipe")}</div>`;
};
async function perguntar(agente, texto) {
  const hist = (S.agChat = S.agChat || {})[agente] = (S.agChat[agente] || []);
  const anterior = hist.slice(-10);
  hist.push({ de: "eu", texto });
  S.agChatEspera = agente; render();
  try {
    const r = await api("POST", "/api/agentes/perguntar", { agente, pergunta: texto, historico: anterior });
    hist.push({ de: "ia", texto: r.texto || "(sem resposta)" });
  } catch (e) { hist.pop(); toast(e.userMessage); }
  S.agChatEspera = null; render();
}

/* ---------- ações ---------- */
async function decidir(id, decisao, motivo) {
  try {
    await api("POST", `/api/admin/agentes/aprovacoes/${encodeURIComponent(id)}`, { decisao, motivo });
    toast(decisao === "aprovar" ? "Aprovado" : "Recusado");
    recarregar("agAprov", "agGeral", "agBase", "igDados");
    return true;
  } catch (e) { toast(e.userMessage); return false; }
}

document.addEventListener("submit", async (e) => {
  const f = e.target;
  if (f.id === "agForm") {
    e.preventDefault();
    const v = (n) => f.elements[n]?.value;
    const o = { cotacaoDolar: v("cotacaoDolar"), meta: { teto: v("metaTeto") }, tetoWhatsapp: v("tetoWhatsapp"), chaveGeral: v("chaveGeral"), por: {} };
    for (const a of S.agGeral?.agentes || []) {
      if (f.elements[`chave_${a.id}`]?.value) o[`chave_${a.id}`] = f.elements[`chave_${a.id}`].value;
      if (a.id === "whatsapp") continue;
      o.por[a.id] = { ativo: !!f.elements[`ativo_${a.id}`]?.checked, teto: v(`teto_${a.id}`), modelo: v(`modelo_${a.id}`), ...(a.tetoFotos !== undefined ? { tetoFotos: v(`tetoFotos_${a.id}`) } : {}) };
    }
    if (o.por.social) o.por.social.ativo = !!f.elements.socialAtivo?.checked;
    o.social = { dias: [...f.querySelectorAll('input[name="socialDia"]:checked')].map((x) => +x.value), hora: v("socialHora"), porDia: v("socialPorDia") };
    try { await api("POST", "/api/admin/agentes", o); toast("Agentes salvos"); S._robo = null; S._cRobo = false; recarregar("agGeral"); } catch (err) { toast(err.userMessage); }
  } else if (f.classList?.contains("agPergForm")) {
    e.preventDefault();
    const t = String(f.elements.pergunta?.value || "").trim();
    if (t && !S.agChatEspera) perguntar(f.dataset.ag, t);
  } else if (f.id === "agBaseForm") {
    e.preventDefault();
    try { await api("POST", "/api/admin/agentes/base", { versao: S.agBase?.versao || 0, secoes: S.agSecoes }); toast("Base da clínica salva"); S.agSecoes = null; recarregar("agBase"); } catch (err) { toast(err.userMessage); }
  }
});
document.addEventListener("input", (e) => {
  const t = e.target;
  if (t.classList?.contains("agb") && S.agSecoes) { const s = S.agSecoes[+t.dataset.i]; if (s) s[t.dataset.k] = t.value; }
});
document.addEventListener("change", (e) => {
  const t = e.target;
  if (t.classList?.contains("agb-usa") && S.agSecoes) {
    const s = S.agSecoes[+t.dataset.i]; if (!s) return;
    const set = new Set(s.usaEm || []); if (t.checked) set.add(t.dataset.a); else set.delete(t.dataset.a); s.usaEm = [...set];
  } else if (t.id === "agRegAg") { S.agRegAg = t.value; recarregar("agReg"); }
  else if (t.id === "agPergAg") { S.agPergAg = t.value; render(); }
});

Object.assign(A, {
  agSub: (d) => { S.agSub = d.t; if (d.t === "aprovacoes") S.agAprov = undefined; if (d.t === "registro") S.agReg = undefined; if (d.t === "relatorios") S.agRel = undefined; render(); },
  agRodar: async (d, ev) => {
    const el = ev?.target?.closest?.("[data-act]"); if (el) el.disabled = true;
    try {
      const r = await api("POST", "/api/admin/agentes/rodar", { tarefa: d.t });
      const res = r.resultado || {};
      toast(res.erro ? `Não rodou: ${res.erro}` : res.pulou ? `Nada a fazer: ${res.pulou}` : res.itens === 0 || res.perguntas === 0 ? "Nada pendente agora" : "Rotina feita");
      recarregar("agRel", "agAprov", "agGeral");
    } catch (e) { toast(e.userMessage); if (el) el.disabled = false; }
  },
  agAcao: async (d) => { try { await api("POST", `/api/admin/agentes/relatorios/${encodeURIComponent(d.id)}/acoes/${d.n}`, {}); toast("Missão criada"); recarregar("agRel"); } catch (e) { toast(e.userMessage); } },
  agCopiar: async (d) => { try { await navigator.clipboard.writeText(d.t || ""); toast("Legenda copiada"); } catch (e) { toast("Não foi possível copiar"); } },
  agChatLimpar: (d) => { if (S.agChat) S.agChat[d.ag] = []; render(); },
  agPausa: async (d, ev) => {
    const pausar = d.v === "1";
    const el = ev?.target?.closest?.("[data-act]");
    if (pausar && el && !el.dataset.sure) { el.dataset.sure = "1"; el.textContent = "Toque de novo para pausar todos"; return; }
    try { await api("POST", "/api/admin/agentes/pausa", { pausar }); toast(pausar ? "Todos os agentes pausados" : "Agentes retomados"); recarregar("agGeral"); } catch (e) { toast(e.userMessage); }
  },
  agBaseNova: () => { (S.agSecoes = S.agSecoes || []).push({ id: "", titulo: "Nova seção", texto: "", usaEm: ["cerebro"] }); render(); },
  agBaseTirar: (d) => { if (!S.agSecoes) return; S.agSecoes.splice(+d.i, 1); toast("Seção tirada. Clique em Salvar a base para confirmar."); render(); },
  agBaseDesfazer: () => { S.agSecoes = null; S.agSecoesVersao = undefined; render(); },
  iaAprovar: async (d) => { await decidir(d.id, "aprovar"); },
  iaRecusar: (d) => openModal({
    title: "Recusar pedido", submit: "Recusar",
    body: fld("ia_mot", "Motivo da recusa", `<textarea id="ia_mot" name="motivo" required maxlength="500" placeholder="Ex.: o texto promete resultado; o horário não serve"></textarea>`),
    onSubmit: async (fd) => decidir(d.id, "recusar", fd.get("motivo")),
  }),
});

/* ---------- Comercial → Instagram (rascunhos do social media) ---------- */
const FMT = { post: "Post", carrossel: "Carrossel", reels: "Reels", story: "Story" };
const ST = { bloqueado: ["Corrigir antes", "vencido"], aguardando: ["Aguardando aprovação", "pendente"], aprovado: ["Pronto para postar", "realizado"], recusado: ["Recusado", "contra"], publicado: ["Postado", "confirmado"], arquivado: ["Arquivado", ""] };
const FILTROS = [["abertos", "Para decidir"], ["aprovado", "Prontos para postar"], ["publicado", "Postados"], ["todos", "Todos"]];
const dataBR = (d) => (d || "").split("-").reverse().join("/");
function viewInstagram() {
  const r = carregar("igDados", "/api/social");
  if (!r) return `<div class="empty">Carregando…</div>`;
  if (r.erro) return `<div class="note bad">${esc(r.erro)}</div>`;
  const f = S.igFiltro || "abertos";
  const posts = (r.posts || []).filter((p) => f === "todos" ? p.status !== "arquivado" : f === "abertos" ? ["bloqueado", "aguardando", "recusado"].includes(p.status) : p.status === f);
  const cartao = (p) => {
    const ed = S.igEdit === p.id;
    const st = ST[p.status] || [p.status, ""];
    const corpo = ed
      ? `<form class="igForm" data-id="${esc(p.id)}">
          <div class="fgrid">${fld(`ig_t_${p.id}`, "Título", `<input type="text" id="ig_t_${p.id}" name="titulo" maxlength="80" value="${esc(p.titulo)}">`)}
            ${fld(`ig_f_${p.id}`, "Formato", `<select id="ig_f_${p.id}" name="formato">${Object.entries(FMT).map(([k, l]) => opt(k, l, k === p.formato)).join("")}</select>`)}
            ${fld(`ig_d_${p.id}`, "Dia", `<input type="date" id="ig_d_${p.id}" name="dia" value="${esc(p.dia)}">`)}
            ${fld(`ig_h_${p.id}`, "Horário", `<input type="time" id="ig_h_${p.id}" name="hora" value="${esc(p.hora)}">`)}</div>
          ${fld(`ig_g_${p.id}`, "Gancho (capa ou 1ª frase)", `<input type="text" id="ig_g_${p.id}" name="gancho" maxlength="300" value="${esc(p.gancho)}">`)}
          ${fld(`ig_l_${p.id}`, "Legenda", `<textarea id="ig_l_${p.id}" name="legenda" rows="7" maxlength="2200">${esc(p.legenda)}</textarea>`)}
          ${fld(`ig_r_${p.id}`, "Roteiro (um slide ou cena por linha)", `<textarea id="ig_r_${p.id}" name="roteiro" rows="4">${esc((p.roteiro || []).join("\n"))}</textarea>`)}
          ${fld(`ig_a_${p.id}`, "Arte", `<textarea id="ig_a_${p.id}" name="arte" rows="2" maxlength="800">${esc(p.arte)}</textarea>`)}
          ${fld(`ig_x_${p.id}`, "Hashtags (separadas por espaço)", `<input type="text" id="ig_x_${p.id}" name="hashtags" value="${esc((p.hashtags || []).join(" "))}">`)}
          <div class="row" style="gap:8px"><button type="submit" class="btn primary">Salvar e enviar para aprovação</button><button type="button" class="btn ghost" data-act="igEditar" data-id="">Cancelar</button></div></form>`
      : `<p style="margin:6px 0"><b>${esc(p.gancho)}</b></p>
        <div style="white-space:pre-wrap;margin:6px 0">${esc(p.legenda)}</div>
        ${p.hashtags?.length ? `<p style="margin:6px 0;color:var(--muted)">${esc(p.hashtags.join(" "))}</p>` : ""}
        ${p.roteiro?.length ? `<details style="margin:6px 0"><summary>Roteiro (${p.roteiro.length} ${p.formato === "carrossel" ? "slides" : "cenas"})</summary><ol style="margin:6px 0 0;padding-left:20px">${p.roteiro.map((x) => `<li>${esc(x)}</li>`).join("")}</ol></details>` : ""}
        <p style="margin:6px 0"><small style="color:var(--muted)"><b>Arte:</b> ${esc(p.arte)}</small></p>
        ${p.objetivo ? `<p style="margin:6px 0"><small style="color:var(--muted)"><b>Por que vende:</b> ${esc(p.objetivo)}</small></p>` : ""}`;
    const acoes = ed ? "" : [
      ["bloqueado", "aguardando", "recusado", "aprovado"].includes(p.status) ? `<button type="button" class="btn sm" data-act="igEditar" data-id="${esc(p.id)}">Editar</button>` : "",
      p.status === "aguardando" && r.podeAprovar && p.aprovacaoId ? `<button type="button" class="btn sm primary" data-act="iaAprovar" data-id="${esc(p.aprovacaoId)}">Aprovar</button><button type="button" class="btn sm" data-act="iaRecusar" data-id="${esc(p.aprovacaoId)}">Recusar</button>` : "",
      ["aprovado", "publicado"].includes(p.status) ? `<button type="button" class="btn sm" data-act="igCopiar" data-id="${esc(p.id)}">Copiar legenda</button>` : "",
      p.status === "aprovado" ? `<button type="button" class="btn sm primary" data-act="igStatus" data-id="${esc(p.id)}" data-s="publicado">Já postei</button>` : "",
      !["publicado", "arquivado"].includes(p.status) ? `<button type="button" class="btn sm ghost" data-act="igStatus" data-id="${esc(p.id)}" data-s="arquivado">Arquivar</button>` : "",
    ].join("");
    return `<div class="card" style="margin-bottom:10px"><div class="card-head"><h3 style="margin:0">${esc(p.titulo)}</h3><span class="row" style="gap:6px"><span class="pill">${esc(FMT[p.formato] || p.formato)}</span><span class="pill ${st[1]}">${esc(st[0])}</span></span></div>
      <small style="color:var(--muted)">Sugerido para ${esc(dataBR(p.dia))} às ${esc(p.hora)} · ${p.origem === "agente" ? "escrito pelo agente" : "pedido pela equipe"}${p.editadoPor ? ` · editado por ${esc(p.editadoPor.split(" ")[0])}` : ""}${p.aprovadoPor ? ` · aprovado por ${esc(p.aprovadoPor.split(" ")[0])}` : ""}</small>
      ${p.precisaRT ? `<div class="note warn" style="margin:8px 0">Fala de pele ou saúde: <b>a responsável técnica revisa antes de postar</b>.</div>` : ""}
      ${p.status === "bloqueado" ? `<div class="note bad" style="margin:8px 0"><b>Não foi para aprovação.</b> Corrija e salve: ${esc((p.motivos || []).join(" "))}</div>` : ""}
      ${p.status === "recusado" ? `<div class="note warn" style="margin:8px 0">Recusado${p.recusadoPor ? ` por ${esc(p.recusadoPor.split(" ")[0])}` : ""}: ${esc(p.motivoRecusa || "")}. Edite para mandar de novo ou arquive.</div>` : ""}
      ${corpo}<div class="row" style="gap:8px;flex-wrap:wrap;margin-top:8px">${acoes}</div></div>`;
  };
  return `<p style="margin:0 0 10px;color:var(--muted);max-width:85ch">Rascunhos do agente de social media. <b>Nada é publicado pelo sistema</b>: a administração aprova, a responsável técnica revisa o que fala de pele ou saúde, e a equipe posta no Instagram e marca "Já postei". ${r.ativo ? "" : `O agente está desligado: liga em <a href="#config" data-act="cfgGo" data-t="agentes">Configurações → Agentes de IA</a>. Mesmo desligado, dá para pedir rascunhos aqui.`}</p>
    <form id="igGerar" class="card" style="margin-bottom:12px"><div class="fgrid">${fld("igTema", "Tema (opcional)", `<input type="text" id="igTema" name="tema" maxlength="300" placeholder="Ex.: preparo da 1ª sessão; pacote de axila; dezembro é época de começar">`)}
      ${fld("igQtd", "Quantos", `<select id="igQtd" name="quantidade">${[1, 2, 3].map((n) => opt(String(n), String(n), n === 1)).join("")}</select>`)}</div>
      <button type="submit" class="btn primary" ${S._igGerando ? "disabled" : ""}>${S._igGerando ? "Escrevendo…" : "Pedir rascunho"}</button></form>
    <div class="tabs" role="tablist" style="margin-bottom:10px">${FILTROS.map(([k, l]) => `<button type="button" class="tab ${f === k ? "on" : ""}" data-act="igFiltro" data-f="${k}">${esc(l)}</button>`).join("")}</div>
    ${posts.length ? posts.map(cartao).join("") : `<div class="empty">Nenhum rascunho aqui.</div>`}`;
}
document.addEventListener("submit", async (e) => {
  const f = e.target;
  if (f.id === "igGerar") {
    e.preventDefault();
    if (S._igGerando) return;
    S._igGerando = true; render();
    try { const r = await api("POST", "/api/social/gerar", { tema: f.tema.value, quantidade: f.quantidade.value }); toast(`${r.criados?.length || 0} rascunho(s) novo(s)`); S.igFiltro = "abertos"; recarregar("igDados"); }
    catch (err) { toast(err.userMessage); }
    finally { S._igGerando = false; render(); }
  } else if (f.classList?.contains("igForm")) {
    e.preventDefault();
    const v = (n) => f.elements[n]?.value ?? "";
    const corpo = { titulo: v("titulo"), formato: v("formato"), dia: v("dia"), hora: v("hora"), gancho: v("gancho"), legenda: v("legenda"), arte: v("arte"), roteiro: v("roteiro").split("\n").map((x) => x.trim()).filter(Boolean), hashtags: v("hashtags").split(/\s+/).map((x) => x.replace(/^#/, "")).filter(Boolean) };
    try { const r = await api("POST", `/api/social/${encodeURIComponent(f.dataset.id)}`, corpo); toast(r.post?.status === "bloqueado" ? "Salvo, mas ainda quebra uma regra: veja o aviso." : "Salvo e enviado para aprovação"); S.igEdit = null; recarregar("igDados"); }
    catch (err) { toast(err.userMessage); }
  }
});
Object.assign(A, {
  igFiltro: (d) => { S.igFiltro = d.f; render(); },
  igEditar: (d) => { S.igEdit = d.id || null; render(); },
  igStatus: async (d) => { try { await api("POST", `/api/social/${encodeURIComponent(d.id)}/status`, { status: d.s }); toast(d.s === "publicado" ? "Marcado como postado" : "Arquivado"); recarregar("igDados"); } catch (e) { toast(e.userMessage); } },
  igCopiar: async (d) => {
    const p = (S.igDados?.posts || []).find((x) => x.id === d.id); if (!p) return;
    const t = [p.legenda, (p.hashtags || []).join(" ")].filter(Boolean).join("\n\n");
    try { await navigator.clipboard.writeText(t); toast("Legenda copiada"); } catch (e) { toast("Não deu para copiar: selecione o texto e copie."); }
  },
});

return { tabAgentes, viewInstagram, recarregarInstagram: () => recarregar("igDados") };
};
