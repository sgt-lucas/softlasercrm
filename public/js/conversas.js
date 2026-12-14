/* Conversas do WhatsApp (Dia a dia → Conversas) e o cartão do robô em Configurações → Agentes de IA → WhatsApp.
   - A equipe vê as conversas, assume, responde e devolve para o robô.
   - "Testar o robô": conversa com o robô dentro do CRM, sem WhatsApp (nada é gravado).
   - "Assistente de respostas": a recepção cola a conversa, a IA escreve e a recepção envia pelo número de sempre.
   Carregado antes de app.js; o app chama window.SLConversas(ctx). */
"use strict";
window.SLConversas = function (X) {
const { S, A, esc, opt, fld, toast, render, pode, papelReal, cli } = X;
const api = (m, u, b) => SL.api(m, u, b);
const quando = (iso) => { try { const d = new Date(iso); const hoje = new Date().toDateString() === d.toDateString(); return d.toLocaleString("pt-BR", hoje ? { hour: "2-digit", minute: "2-digit" } : { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }); } catch (e) { return ""; } };
const DE = { cliente: "Cliente", robo: "Robô", equipe: "Equipe", sistema: "" };
const lista = () => (S.conversas || []).filter((c) => !c.teste);
const aguardando = () => lista().filter((c) => c.aguardando);
const badge = () => { const n = aguardando().length; return n ? `<span class="badge" title="Conversas esperando a equipe">${n}</span>` : ""; };
const nomeConv = (c) => {
  const ids = c.clienteIds || [];
  if (ids.length) return ids.map((x) => cli(x.id)?.nome || x.nome).join(" / ");
  return c.nome || c.telFmt || "Contato";
};
const situ = (c) => c.aguardando ? `<span class="pill pendente">Esperando a equipe</span>` : c.modo === "humano" ? `<span class="pill">Com ${esc((c.atendente?.nome || "a equipe").split(" ")[0])}</span>` : `<span class="pill realizado">Com o robô</span>`;

function bolhas(c) {
  const ms = c.mensagens || [];
  if (!ms.length) return `<div class="empty">Sem mensagens.</div>`;
  return ms.map((m) => m.de === "sistema"
    ? `<div class="cv-sis">${esc(m.texto)} · ${esc(quando(m.em))}</div>`
    : `<div class="cv-msg ${m.de === "cliente" ? "in" : "out"} ${m.de}"><div class="cv-txt">${esc(m.texto).replace(/\n/g, "<br>")}</div><small>${m.de === "equipe" ? esc((m.por || "Equipe").split(" ")[0]) : DE[m.de]}${m.modelo ? " (modelo)" : ""} · ${esc(quando(m.em))}${m.erro ? ` · <b style="color:#b3261e">não enviada: ${esc(m.erro)}</b>` : ""}</small></div>`).join("");
}
function focarDepois(id) {
  setTimeout(() => {
    const ch = document.getElementById("cvChat"); if (ch) ch.scrollTop = ch.scrollHeight;
    if (S._cvFoco === id) { const t = document.getElementById("cvTexto"); if (t) { t.focus(); t.setSelectionRange(t.value.length, t.value.length); } }
  }, 0);
}

function tabConversas() {
  const f = S.cvFiltro || "aguardando";
  const base = f === "aguardando" ? aguardando() : f === "robo" ? lista().filter((c) => c.modo !== "humano") : f === "equipe" ? lista().filter((c) => c.modo === "humano") : lista();
  const ord = [...base].sort((a, b) => String(b.ultimaEm || "").localeCompare(String(a.ultimaEm || "")));
  const sel = (S.conversas || []).find((c) => c.id === S.cvSel && !c.teste) || null;
  const filtros = [["aguardando", `Esperando a equipe (${aguardando().length})`], ["robo", "Com o robô"], ["equipe", "Com a equipe"], ["todas", "Todas"]];
  const listaHtml = ord.length ? ord.slice(0, 200).map((c) => `<button type="button" class="cv-item ${c.id === S.cvSel ? "on" : ""}" data-act="cvAbrir" data-id="${esc(c.id)}">
      <span class="cv-top"><b>${esc(nomeConv(c))}</b><small>${esc(quando(c.ultimaEm))}</small></span>
      <span class="cv-prev">${c.naoLidas ? `<span class="badge">${c.naoLidas}</span>` : ""}${esc(c.ultimoTexto || "")}</span>
      <span>${situ(c)}</span></button>`).join("")
    : `<div class="empty" style="padding:16px">${f === "aguardando" ? "Ninguém esperando a equipe." : "Nenhuma conversa."}</div>`;
  let painel = `<div class="empty" style="padding:24px">Escolha uma conversa.</div>`;
  if (sel) {
    if (sel.naoLidas && !S._cvLendo) { S._cvLendo = true; api("POST", `/api/conversas/${encodeURIComponent(sel.id)}/lida`, {}).catch(() => {}).finally(() => { S._cvLendo = false; }); }
    const fichas = (sel.clienteIds || []).map((x) => `<a href="#clientes" data-act="openCli" data-id="${esc(x.id)}">${esc(cli(x.id)?.nome || x.nome)}</a>`).join(" · ");
    const janela = Date.now() - new Date(sel.ultimaClienteEm || 0).getTime() < 24 * 3600e3;
    painel = `<div class="cv-head"><div><b>${esc(nomeConv(sel))}</b><small>${esc(sel.telFmt || "")}${fichas ? ` · Ficha: ${fichas}` : " · sem cadastro"}</small>${sel.motivo && sel.aguardando ? `<small>Motivo: ${esc(sel.motivo)}</small>` : ""}</div>
        <div class="row">${situ(sel)}${sel.modo === "humano" ? `<button type="button" class="btn sm" data-act="cvDevolver" data-id="${esc(sel.id)}" title="O robô volta a responder esta pessoa">Devolver ao robô</button>` : `<button type="button" class="btn sm" data-act="cvAssumir" data-id="${esc(sel.id)}" title="O robô para de responder esta pessoa">Assumir</button>`}</div></div>
      <div class="cv-chat" id="cvChat">${bolhas(sel)}</div>
      ${janela ? `<form id="cvForm" class="cv-form" data-id="${esc(sel.id)}"><textarea id="cvTexto" name="texto" rows="2" placeholder="Escreva a resposta… (Enter envia, Shift+Enter quebra a linha)" aria-label="Resposta">${esc((S.cvRasc || {})[sel.id] || "")}</textarea><button type="submit" class="btn primary">Enviar</button></form><small style="color:var(--muted)">Ao responder, você assume a conversa e o robô fica calado até alguém devolver.</small>`
        : `<div class="note warn">Passaram 24 horas desde a última mensagem desta pessoa: o WhatsApp só deixa a clínica escrever de novo depois que ela mandar mensagem (ou por um modelo aprovado). Fale pelo celular da clínica se precisar.</div>`}`;
    focarDepois(sel.id);
  }
  return `<div class="tabs" role="tablist" style="margin-bottom:10px">${filtros.map(([k, l]) => `<button type="button" class="tab ${f === k ? "on" : ""}" data-act="cvFiltro" data-f="${k}">${esc(l)}</button>`).join("")}</div>
    <div class="cv-grid ${sel ? "aberta" : ""}"><div class="card cv-lista">${listaHtml}</div><div class="card cv-painel">${sel ? `<button type="button" class="btn sm ghost cv-voltar" data-act="cvAbrir" data-id="">← Conversas</button>` : ""}${painel}</div></div>`;
}

function tabTeste() {
  const meu = (S.conversas || []).find((c) => c.teste && c.teste.usuarioId === S.me?.id);
  return `<div class="card"><div class="card-head"><h2>Testar o robô</h2><button type="button" class="btn sm ghost" data-act="cvTesteLimpar">Começar de novo</button></div>
    <p style="margin:0 0 10px;color:var(--muted);max-width:80ch">Converse com o robô como se fosse uma cliente. Ele usa a agenda, os preços e a base de dúvidas de verdade, mas <b>nada é gravado</b> (agendar, remarcar e segunda via são só simulação) e nada vai para o WhatsApp. O teste conta no gasto do mês.</p>
    <div class="fgrid">${fld("cvComo", "Simular como (opcional)", `<input type="tel" id="cvComo" value="${esc(S.cvComo || "")}" placeholder="WhatsApp de uma cliente, ex.: (61) 99999-1111">`)}</div>
    <div class="cv-chat" id="cvChat" style="max-height:420px">${meu ? bolhas(meu) : `<div class="empty">Mande uma mensagem para começar.</div>`}</div>
    <form id="cvTesteForm" class="cv-form"><textarea id="cvTexto" name="texto" rows="2" placeholder="Ex.: Quanto custa axila? / Quero remarcar minha sessão" aria-label="Mensagem de teste"></textarea><button type="submit" class="btn primary" ${S._cvTestando ? "disabled" : ""}>${S._cvTestando ? "Pensando…" : "Enviar"}</button></form></div>`;
}

/* Assistente de respostas: a recepção cola a conversa, a IA escreve, a recepção confere e envia pelo WhatsApp da clínica. */
function telWa(t) { let d = String(t || "").replace(/\D/g, ""); if (d.length === 10 || d.length === 11) d = "55" + d; return d.length >= 12 ? d : ""; }
function tabAssistente() {
  const a = S.cvAss || {};
  const r = S._cvAssRes;
  const tel = telWa(a.tel);
  return `<div class="card"><div class="card-head"><h2>Assistente de respostas</h2>${r || a.conversa ? `<button type="button" class="btn sm ghost" data-act="cvAssLimpar">Limpar</button>` : ""}</div>
    <p style="margin:0 0 10px;color:var(--muted);max-width:80ch">Cole a conversa do WhatsApp (ou só a última mensagem da cliente). A IA escreve a resposta com os preços, os horários livres e a Base da clínica. <b>Você confere e envia</b> pelo WhatsApp de sempre. Nada é agendado nem cobrado sozinho.</p>
    <form id="cvAssForm">
      ${fld("cvAssConv", "Conversa da cliente", `<textarea id="cvAssConv" name="conversa" rows="6" maxlength="20000" placeholder="Ex.: Oi, quanto fica o pacote de axila? Tem horário sexta à tarde?">${esc(a.conversa || "")}</textarea>`)}
      <div class="fgrid">${fld("cvAssTel", "WhatsApp da cliente (opcional: mostra as sessões e pacotes dela)", `<input type="tel" id="cvAssTel" name="tel" value="${esc(a.tel || "")}" placeholder="(61) 99999-1111">`)}</div>
      <small style="display:block;color:var(--muted);margin:4px 0 10px">CPF e número de cartão são apagados antes de ir para a IA. Não cole fotos nem documentos.</small>
      <button type="submit" class="btn primary" ${S._cvAssPensando ? "disabled" : ""}>${S._cvAssPensando ? "Escrevendo…" : r ? "Escrever outra resposta" : "Sugerir resposta"}</button>
    </form>
    ${r ? `<hr style="border:0;border-top:1px solid var(--line);margin:14px 0">
      ${r.cliente ? `<small style="color:var(--muted)">Cliente encontrada no cadastro: ${esc(r.cliente)}</small>` : ""}
      ${fld("cvAssTxt", "Resposta sugerida (pode editar)", `<textarea id="cvAssTxt" rows="5">${esc(r.texto || "")}</textarea>`)}
      ${r.nota ? `<div class="note warn" style="margin:0 0 10px"><b>Para a recepção:</b> ${esc(r.nota)}</div>` : ""}
      <div class="row" style="gap:8px;flex-wrap:wrap"><button type="button" class="btn primary" data-act="cvAssCopiar">Copiar</button>${tel ? `<button type="button" class="btn" data-act="cvAssWa">Abrir no WhatsApp</button>` : ""}</div>
      <small style="display:block;color:var(--muted);margin-top:6px">Confira preço, data e horário antes de enviar. Se a cliente escolher um horário, marque na Agenda.</small>` : ""}</div>`;
}

function viewConversas() {
  const r = S.config.robo || {};
  const podeTestar = pode("config");
  const tab = S.cvTab || (r.ativo ? "conversas" : "assistente");
  const aviso = !r.ativo && tab !== "assistente" ? `<div class="note info" style="margin-bottom:12px">O robô ainda não está ligado no WhatsApp. ${papelReal() === "admin" ? `Configure em <a href="#config" data-act="cfgGo" data-t="agentes">Configurações → Agentes de IA → WhatsApp</a> e use <b>Testar o robô</b> antes de ligar.` : "A administração liga em Configurações."}</div>` : "";
  if (tab === "teste") focarDepois(null);
  const abas = [["assistente", "Assistente de respostas"], ["conversas", "Conversas do robô"], ...(podeTestar ? [["teste", "Testar o robô"]] : [])];
  const corpo = tab === "assistente" ? tabAssistente() : tab === "teste" && podeTestar ? tabTeste() : tabConversas();
  return `<div class="page-head"><div><h1>Conversas</h1><p>${r.ativo ? "WhatsApp da clínica: o robô atende e chama a equipe quando precisa." : "WhatsApp da clínica: a IA escreve a resposta e a recepção envia."}</p></div></div>
    ${aviso}<div class="tabs" role="tablist" style="margin-bottom:12px">${abas.map(([k, l]) => `<button type="button" class="tab ${tab === k ? "on" : ""}" data-act="cvTab" data-t="${k}">${esc(l)}</button>`).join("")}</div>
    ${corpo}`;
}

/* ---------- Configurações → Agentes de IA → WhatsApp ---------- */
function carregar() { if (!S._robo && !S._cRobo) { S._cRobo = true; api("GET", "/api/admin/robo").then((r) => { S._robo = r; render(); }).catch(() => { S._robo = { erro: true }; render(); }); } return S._robo; }
const resumo = (r) => r?.configurado ? `<small style="color:var(--muted)">salva (termina em ${esc(r.final)})</small>` : `<small style="color:var(--muted)">não informada</small>`;
const chk = (n, l, v) => `<label style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="${n}" ${v ? "checked" : ""}> ${esc(l)}</label>`;
function cardRobo() {
  if (papelReal() !== "admin") return "";
  const r = carregar();
  if (!r) return `<div class="card"><div class="card-head"><h2>Robô do WhatsApp</h2></div><div class="empty">Carregando…</div></div>`;
  if (r.erro) return "";
  const u = r.uso || {};
  const pct = r.tetoMensal ? Math.min(100, Math.round((u.reais / r.tetoMensal) * 100)) : 0;
  const brl = (n) => (+n || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  return `<div class="card" id="roboCard"><div class="card-head"><h2>Robô do WhatsApp</h2>${r.ativo ? `<span class="pill realizado">Ligado</span>` : `<span class="pill pendente">Desligado</span>`}</div>
    <p style="margin:0 0 10px;color:var(--muted);max-width:80ch">Atendente virtual no WhatsApp oficial da clínica (API da Meta), com IA da Anthropic. Ele só consulta e muda a agenda e as cobranças da própria pessoa que está escrevendo, e chama a equipe em <a href="#conversas">Conversas</a> quando precisa. Teste em <b>Conversas → Testar o robô</b> antes de ligar.</p>
    <div class="note info" style="margin-bottom:12px">Gasto de IA em ${esc(u.mes || "")}: <b>${brl(u.reais)}</b> de ${brl(r.tetoMensal)} (${pct}%) · ${u.conversas || 0} conversa(s), ${u.chamadas || 0} chamada(s) à IA. Ao chegar no teto, o robô para e as conversas vão para a equipe.</div>
    <form id="roboForm">
      <h3 style="margin:6px 0">1. Contas</h3>
      <div class="fgrid">${fld("rb_ia", `Chave da Anthropic ${resumo(r.chaveIA)}`, `<input type="password" id="rb_ia" name="chaveIA" autocomplete="off" placeholder="${r.chaveIA?.configurado ? "deixe vazio para manter" : "sk-ant-..."}">`)}
        ${fld("rb_tk", `Token permanente do WhatsApp ${resumo(r.token)}`, `<input type="password" id="rb_tk" name="token" autocomplete="off" placeholder="deixe vazio para manter">`)}
        ${fld("rb_id", "ID do número de telefone (Meta)", `<input type="text" id="rb_id" name="phoneNumberId" inputmode="numeric" value="${esc(r.phoneNumberId || "")}">`)}
        ${fld("rb_as", `Chave secreta do app ${resumo(r.appSecret)}${!r.appSecret?.configurado && r.metaAppSecret?.configurado ? ' <small style="color:var(--muted)">(usa a da integração Meta)</small>' : ""}`, `<input type="password" id="rb_as" name="appSecret" autocomplete="off" placeholder="deixe vazio para manter">`)}</div>
      <div class="note info" style="margin:0 0 12px">No app da Meta, em <b>WhatsApp → Configuração → Webhook</b>, cadastre o endereço <code>${esc(r.webhook || "")}</code> com o token de verificação <code>${esc(r.verifyToken || "")}</code> e assine o campo <b>messages</b>.</div>
      <div class="row" style="margin:0 0 12px;gap:8px;flex-wrap:wrap"><label for="rb_pin" style="display:flex;gap:6px;align-items:center">PIN de 6 números <input type="password" id="rb_pin" inputmode="numeric" maxlength="6" autocomplete="new-password" style="width:9ch"></label><button type="button" class="btn sm" data-act="roboRegistrar">Registrar o número na Meta</button><button type="button" class="btn sm ghost" data-act="roboSituacao">Conferir a conexão</button></div>
      ${S._roboSit ? `<div class="note ${S._roboSit.erro ? "warn" : "info"}" style="margin:0 0 12px">${S._roboSit.erro ? esc(S._roboSit.erro) : `Número ${esc(S._roboSit.numero)} · nome ${esc(S._roboSit.nome)} (${esc(S._roboSit.nomeSituacao || "-")}) · conexão: ${S._roboSit.plataforma === "CLOUD_API" ? "<b>registrado na API</b>" : `<b>${esc(S._roboSit.plataforma || "não registrado")}</b> (falta Registrar o número)`} · qualidade ${esc(S._roboSit.qualidade || "-")}`}</div>` : ""}
      <h3 style="margin:6px 0">2. Jeito de falar</h3>
      <div class="fgrid">${fld("rb_nm", "Nome do robô", `<input type="text" id="rb_nm" name="nome" maxlength="40" value="${esc(r.nome || "")}">`)}
        ${fld("rb_md", "Modelo de IA", `<select id="rb_md" name="modelo">${(r.modelos || []).map((m) => opt(m.id, m.nome, m.id === r.modelo)).join("")}</select>`)}</div>
      ${fld("rb_tom", "Tom de voz", `<textarea id="rb_tom" name="tom" rows="2">${esc(r.tom || "")}</textarea>`)}
      <h3 style="margin:6px 0">3. O que ele faz sozinho</h3>
      <div class="stack" style="margin-bottom:8px">${chk("agendaSozinho", "Agenda avaliações e sessões de pacote sozinho", r.agendaSozinho)}${chk("remarcaSozinho", "Remarca sozinho (com a antecedência abaixo)", r.remarcaSozinho)}${chk("cancelaSozinho", "Cancela horário sozinho", r.cancelaSozinho)}${chk("informaPrecos", "Informa os preços da tabela", r.informaPrecos)}</div>
      <div class="fgrid">${fld("rb_ant", "Antecedência mínima para remarcar (horas)", `<input type="number" id="rb_ant" name="antecedenciaRemarcar" min="0" max="168" value="${esc(r.antecedenciaRemarcar)}">`)}
        ${fld("rb_av", "Duração da avaliação (min)", `<input type="number" id="rb_av" name="duracaoAvaliacao" min="15" max="120" value="${esc(r.duracaoAvaliacao)}">`)}
        ${fld("rb_hr", "Quando o robô responde", `<select id="rb_hr" name="modoHorario">${opt("sempre", "24 horas por dia", r.modoHorario !== "foraDoHorario")}${opt("foraDoHorario", "Só fora do horário da clínica", r.modoHorario === "foraDoHorario")}</select>`)}</div>
      <h3 style="margin:6px 0">4. Limites de gasto</h3>
      <div class="fgrid">${fld("rb_teto", "Teto de gasto por mês (R$)", `<input type="number" id="rb_teto" name="tetoMensal" min="0" step="1" value="${esc(r.tetoMensal)}">`)}
        ${fld("rb_dol", "Cotação do dólar usada na conta", `<input type="number" id="rb_dol" name="cotacaoDolar" min="1" max="20" step="0.01" value="${esc(r.cotacaoDolar)}">`)}
        ${fld("rb_lim", "Mensagens de uma pessoa por dia", `<input type="number" id="rb_lim" name="limiteDiario" min="5" max="500" value="${esc(r.limiteDiario)}">`)}</div>
      <h3 style="margin:6px 0">5. O que ele sabe</h3>
      <p style="margin:0 0 6px;color:var(--muted);max-width:80ch">O robô responde dúvidas com as seções da <a href="#config" data-act="agSub" data-t="base">Base da clínica</a> marcadas para o WhatsApp (preparo, cuidados, contraindicações, formas de pagamento, políticas). Revise lá com a equipe.</p>
      ${fld("rb_nunca", "O robô nunca deve dizer ou prometer (opcional)", `<textarea id="rb_nunca" name="nunca" rows="3" placeholder="Ex.: prometer resultado definitivo; falar de outras clínicas">${esc(r.nunca || "")}</textarea>`)}
      <h3 style="margin:6px 0">6. Lembrete da véspera (opcional)</h3>
      <p style="margin:0 0 6px;color:var(--muted);max-width:80ch">Precisa de um modelo de mensagem aprovado pela Meta, com 3 campos no texto: {{1}} nome, {{2}} data, {{3}} hora, e botões de resposta rápida "Confirmar" e "Remarcar". Quem tocar em Confirmar fica confirmada na agenda.</p>
      <div class="fgrid">${fld("rb_lm", "Nome do modelo na Meta", `<input type="text" id="rb_lm" name="lembrete_modelo" value="${esc(r.lembrete?.modelo || "")}" placeholder="lembrete_sessao">`)}${fld("rb_lh", "Enviar a partir de", `<input type="time" id="rb_lh" name="lembrete_hora" value="${esc(r.lembrete?.hora || "10:00")}">`)}</div>
      ${chk("lembrete_ativo", "Enviar o lembrete da véspera para quem está com horário agendado", r.lembrete?.ativo)}
      <h3 style="margin:10px 0 6px">7. Aviso de parcela em aberto (opcional)</h3>
      <p style="margin:0 0 6px;color:var(--muted);max-width:80ch">Modelo da Meta com 3 campos: {{1}} nome, {{2}} mês da parcela, {{3}} valor. Sai 1 vez por parcela, a partir de 1 dia depois do vencimento e até ${esc(String(r.parcelaAviso?.diasMax || 30))} dias, só em horário de atendimento. Quem já tem 4 ou mais parcelas vencidas não recebe (vale o aviso formal do contrato).</p>
      <div class="fgrid">${fld("rb_pm", "Nome do modelo na Meta", `<input type="text" id="rb_pm" name="parcela_modelo" value="${esc(r.parcelaAviso?.modelo || "")}" placeholder="parcela_em_aberto">`)}</div>
      ${chk("parcela_ativo", "Avisar quem está com parcela em aberto", r.parcelaAviso?.ativo)}
      <hr style="border:0;border-top:1px solid var(--line);margin:14px 0">
      ${chk("ativo", "Ligar o robô no WhatsApp", r.ativo)}
      <div class="row" style="margin-top:10px"><button type="submit" class="btn primary">Salvar</button><a href="#conversas" class="btn" data-act="cvTab" data-t="teste">Testar o robô</a></div>
    </form></div>`;
}

async function enviarResposta(f) {
  const id = f.dataset.id; const t = f.texto.value.trim();
  if (!t || S._cvEnviando) return;
  S._cvEnviando = true;
  try { await api("POST", `/api/conversas/${encodeURIComponent(id)}/responder`, { texto: t }); (S.cvRasc || {})[id] = ""; f.texto.value = ""; }
  catch (e) { toast(e.userMessage); }
  finally { S._cvEnviando = false; }
}
async function sugerirResposta(f) {
  const conversa = f.conversa.value.trim();
  S.cvAss = { conversa: f.conversa.value, tel: f.tel.value };
  if (!conversa) { toast("Cole a conversa ou a última mensagem da cliente."); return; }
  if (S._cvAssPensando) return;
  S._cvAssPensando = true; render();
  try { S._cvAssRes = await api("POST", "/api/conversas/assistente", { conversa, tel: f.tel.value }); }
  catch (e) { toast(e.userMessage); }
  finally { S._cvAssPensando = false; render(); }
}
const textoSugerido = () => (document.getElementById("cvAssTxt")?.value ?? S._cvAssRes?.texto ?? "").trim();
async function enviarTeste(f) {
  const t = f.texto.value.trim();
  if (!t || S._cvTestando) return;
  S._cvTestando = true; S.cvComo = document.getElementById("cvComo")?.value || "";
  const conv = (S.conversas || []).find((c) => c.teste && c.teste.usuarioId === S.me?.id);
  if (conv) conv.mensagens = [...(conv.mensagens || []), { de: "cliente", texto: t, em: new Date().toISOString() }];
  render();
  try { await api("POST", "/api/conversas/teste", { texto: t, comoTel: S.cvComo }); }
  catch (e) { toast(e.userMessage); }
  finally { S._cvTestando = false; render(); }
}

document.addEventListener("submit", async (e) => {
  const f = e.target;
  if (f.id === "cvForm") { e.preventDefault(); await enviarResposta(f); }
  else if (f.id === "cvTesteForm") { e.preventDefault(); await enviarTeste(f); }
  else if (f.id === "cvAssForm") { e.preventDefault(); await sugerirResposta(f); }
  else if (f.id === "roboForm") {
    e.preventDefault();
    const o = {};
    for (const el of f.elements) { if (!el.name) continue; o[el.name] = el.type === "checkbox" ? el.checked : el.value; }
    o.lembrete = { ativo: o.lembrete_ativo, modelo: o.lembrete_modelo, hora: o.lembrete_hora, idioma: S._robo?.lembrete?.idioma || "pt_BR" };
    delete o.lembrete_ativo; delete o.lembrete_modelo; delete o.lembrete_hora;
    o.parcelaAviso = { ativo: o.parcela_ativo, modelo: o.parcela_modelo, idioma: S._robo?.parcelaAviso?.idioma || "pt_BR", diasMin: S._robo?.parcelaAviso?.diasMin || 1, diasMax: S._robo?.parcelaAviso?.diasMax || 30 };
    delete o.parcela_ativo; delete o.parcela_modelo;
    try { await api("POST", "/api/admin/robo", o); toast("Robô salvo"); S._robo = null; S._cRobo = false; render(); } catch (err) { toast(err.userMessage); }
  }
});
document.addEventListener("keydown", (e) => {
  if (e.target.id === "cvTexto" && e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); e.target.form?.requestSubmit(); }
});
document.addEventListener("input", (e) => {
  if (e.target.id === "cvTexto") { const f = e.target.form; if (f?.dataset.id) { S.cvRasc = S.cvRasc || {}; S.cvRasc[f.dataset.id] = e.target.value; } }
});
document.addEventListener("focusin", (e) => { if (e.target.id === "cvTexto") S._cvFoco = e.target.form?.dataset.id || null; });
document.addEventListener("focusout", (e) => { if (e.target.id === "cvTexto") setTimeout(() => { if (document.activeElement?.id !== "cvTexto") S._cvFoco = undefined; }, 0); });

Object.assign(A, {
  roboRegistrar: async () => {
    const campo = document.getElementById("rb_pin");
    const pin = (campo?.value || "").trim();
    if (!/^\d{6}$/.test(pin)) { toast("Digite um PIN de 6 números (anote e guarde só com você; o sistema não guarda)."); return; }
    try { await api("POST", "/api/admin/robo/registrar", { pin }); if (campo) campo.value = ""; toast("Número registrado na Meta"); A.roboSituacao(); } catch (e) { toast(e.userMessage); }
  },
  roboSituacao: async () => { try { S._roboSit = await api("GET", "/api/admin/robo/situacao"); } catch (e) { S._roboSit = { erro: e.userMessage }; } render(); },
  cvAssLimpar: () => { S.cvAss = {}; S._cvAssRes = null; render(); },
  cvAssCopiar: async () => {
    const t = textoSugerido(); if (!t) return;
    try { await navigator.clipboard.writeText(t); toast("Resposta copiada. Cole no WhatsApp e envie."); }
    catch (e) { const el = document.getElementById("cvAssTxt"); if (el) { el.select(); document.execCommand("copy"); toast("Resposta copiada."); } }
  },
  cvAssWa: () => {
    const tel = telWa(S.cvAss?.tel); const t = textoSugerido();
    if (!tel || !t) return;
    window.open(`https://wa.me/${tel}?text=${encodeURIComponent(t)}`, "_blank", "noopener");
  },
  cvAbrir: (d) => { S.cvSel = d.id || null; S._cvFoco = undefined; render(); },
  cvFiltro: (d) => { S.cvFiltro = d.f; render(); },
  cvTab: (d) => { S.cvTab = d.t; if (location.hash !== "#conversas") location.hash = "conversas"; else render(); },
  cvAssumir: async (d) => { try { await api("POST", `/api/conversas/${encodeURIComponent(d.id)}/assumir`, {}); toast("Você assumiu a conversa"); } catch (e) { toast(e.userMessage); } },
  cvDevolver: async (d) => { try { await api("POST", `/api/conversas/${encodeURIComponent(d.id)}/devolver`, {}); toast("O robô volta a responder"); } catch (e) { toast(e.userMessage); } },
  cvTesteLimpar: async () => { try { await api("POST", "/api/conversas/teste", { limpar: true }); } catch (e) { toast(e.userMessage); } },
  roboBasePadrao: () => { const t = document.getElementById("rb_base"); if (t && S._robo?.padrao?.base) { t.value = S._robo.padrao.base; toast("Texto inicial colocado. Clique em Salvar para guardar."); } },
});

return { viewConversas, badge, cardRobo };
};
