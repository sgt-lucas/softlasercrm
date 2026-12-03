// Site da clínica: vitrine, carrinho, compra com pagamento online e agendamento pelo WhatsApp
// (o agendamento online só aparece se for ligado em Configurações > Site).
(() => {
  "use strict";
  const $ = (s, el = document) => el.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const BRL = (n) => (Number(n) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const DIAS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
  const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
  const fmtData = (ymd) => { const [a, m, d] = ymd.split("-").map(Number); const dt = new Date(a, m - 1, d); return `${DIAS[dt.getDay()].toLowerCase()}, ${d} de ${MESES[m - 1]}`; };
  const soDig = (s) => String(s || "").replace(/\D/g, "");
  // Campanha do link (utm_source, utm_campaign…): guardada na visita e enviada junto com a compra.
  const UTM_K = ["source", "medium", "campaign", "content"];
  try { const q = new URLSearchParams(location.search); const u = {}; UTM_K.forEach((k) => { const v = q.get("utm_" + k); if (v) u[k] = v.slice(0, 80); }); if (!u.source && q.get("fbclid")) u.source = "facebook/instagram"; if (!u.source && q.get("gclid")) u.source = "google ads"; if (Object.keys(u).length) sessionStorage.setItem("sl_utm", JSON.stringify(u)); } catch (e) { /* segue */ }
  const lerUtm = () => { try { return JSON.parse(sessionStorage.getItem("sl_utm") || "{}"); } catch (e) { return {}; } };
  const ICONE_OK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.2 4L19 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  async function api(metodo, url, corpo) {
    const r = await fetch(url, { method: metodo, headers: corpo ? { "Content-Type": "application/json" } : {}, body: corpo ? JSON.stringify(corpo) : undefined });
    let j = {};
    try { j = await r.json(); } catch { /* sem corpo */ }
    if (!r.ok) throw new Error(j.erro || "Não foi possível falar com o servidor. Tente de novo.");
    return j;
  }
  let avisoT;
  function aviso(t) { const el = $("#aviso"); el.textContent = t; el.hidden = false; clearInterval(avisoT); avisoT = setTimeout(() => { el.hidden = true; }, 3200); }

  // ---------- Estado ----------
  let C = null; // catálogo
  const LS = "sl_carrinho";
  let carrinho = [];
  try { carrinho = JSON.parse(localStorage.getItem(LS) || "[]").filter((x) => x && x.tipo && x.id); } catch { carrinho = []; }
  let forma = "vista";
  const guardar = () => { try { localStorage.setItem(LS, JSON.stringify(carrinho)); } catch { /* sem armazenamento */ } };

  const areaPorId = (id) => C.areas.find((a) => a.id === id);
  const nomeArea = (id) => areaPorId(id)?.nome || "";
  const pacotePorId = (id) => C.pacotes.find((p) => p.id === id);
  const noCarrinho = (tipo, id) => carrinho.some((x) => x.tipo === tipo && x.id === id);
  const temPacote = () => carrinho.some((x) => x.tipo === "pacote");
  function linhas() {
    return carrinho.map((x) => {
      if (x.tipo === "pacote") { const p = pacotePorId(x.id); return p && { ...x, nome: p.nome, desc: `${p.sessoes} sessões · ${p.areas.map(nomeArea).join(", ")}`, valor: forma === "parcelado" ? p.precoPrazo : p.precoVista, areas: p.areas }; }
      const a = areaPorId(x.id); return a && { ...x, nome: a.nome, desc: `Sessão avulsa · cerca de ${a.duracao} min`, valor: a.preco, areas: [a.id] };
    }).filter(Boolean);
  }
  const total = () => linhas().reduce((s, x) => s + x.valor, 0);
  const maxParcelas = () => Math.max(1, ...carrinho.filter((x) => x.tipo === "pacote").map((x) => pacotePorId(x.id)?.maxParcelas || 1));
  const duracao = () => { const ids = new Set(linhas().flatMap((x) => x.areas)); return Math.max(15, [...ids].reduce((t, id) => t + (areaPorId(id)?.duracao || 15), 0)); };
  const online = () => C.agendamentoOnline === true;
  const MSG_AGENDAR = "Olá! Vim pelo site e gostaria de agendar uma sessão.";
  const zapLink = (txt) => (C.contato.whatsapp ? `https://wa.me/55${soDig(C.contato.whatsapp).replace(/^55(?=\d{10,11}$)/, "")}${txt ? `?text=${encodeURIComponent(txt)}` : ""}` : "");

  function alternar(tipo, id) {
    if (noCarrinho(tipo, id)) carrinho = carrinho.filter((x) => !(x.tipo === tipo && x.id === id));
    else { carrinho.push({ tipo, id }); aviso("Adicionado ao carrinho"); }
    if (!temPacote()) forma = "vista";
    guardar(); atualizarCarrinho(); marcarBotoes();
  }
  function marcarBotoes() {
    document.querySelectorAll("[data-add]").forEach((b) => {
      const ok = noCarrinho(b.dataset.add, b.dataset.id);
      b.classList.toggle("adicionado", ok);
      b.innerHTML = ok ? `${ICONE_OK.replace("<svg", '<svg width="18" height="18"')} No carrinho` : "Adicionar";
      b.setAttribute("aria-pressed", ok ? "true" : "false");
    });
  }

  // ---------- Página inicial ----------
  function inicio() {
    const c = C.contato;
    const menorPreco = C.areas.length ? Math.min(...C.areas.map((a) => a.preco)) : 0;
    const hoje = new Date().getDay();
    $("#conteudo").innerHTML = `
    <section class="hero"><div class="foto" role="img" aria-label="Mulher com a pele lisa e luminosa"></div><div class="secao"><div class="texto">
        <span class="selo">Clínica de Depilação e Estética</span>
        <h1>Depilação a laser com a <em>delicadeza</em> que a sua pele merece.</h1>
        <p class="sub">${esc(C.frase)}</p>
        <div class="acoes">
          <a class="btn dourado" href="#${C.pacotes.length ? "pacotes" : "areas"}">Ver pacotes e preços</a>
          ${online() ? `<a class="btn" href="#cliente">Já sou cliente: agendar</a>` : c.whatsapp ? `<a class="btn" href="${esc(zapLink(MSG_AGENDAR))}" target="_blank" rel="noopener">Agendar pelo WhatsApp</a>` : ""}
        </div>
        <div class="garantias">
          <span>${ICONE_OK} Pagamento online seguro</span>
          <span>${ICONE_OK} Pix ou cartão${C.pacotes.some((p) => p.maxParcelas > 1) ? ` em até ${Math.max(...C.pacotes.map((p) => p.maxParcelas))}x` : ""}</span>
          <span>${ICONE_OK} ${online() ? "Você escolhe o horário" : "Agendamento fácil pelo WhatsApp"}</span>
        </div>
        ${menorPreco ? `<p class="parcela" style="margin-top:14px">Sessões avulsas a partir de ${BRL(menorPreco)}.</p>` : ""}
    </div></div></section>

    ${C.pacotes.length ? `<section class="bloco alt" id="pacotes"><div class="secao">
      <div class="cabeca"><div><h2>Pacotes</h2><p>Para o laser funcionar bem são necessárias várias sessões. Nos pacotes cada sessão sai mais barata.</p></div></div>
      <div class="grade">${C.pacotes.map((p) => `
        <article class="cartao">
          <h3>${esc(p.nome)}</h3>
          <div class="etiquetas"><span class="etq">${p.sessoes} sessões</span>${p.areas.map((a) => `<span class="etq">${esc(nomeArea(a))}</span>`).join("")}</div>
          <div><div class="preco">${BRL(p.precoVista)} <small>à vista</small></div>
          ${p.maxParcelas > 1 ? `<div class="parcela">ou ${p.maxParcelas}x de ${BRL(p.precoPrazo / p.maxParcelas)} no cartão</div>` : ""}</div>
          ${p.economia > 0 ? `<div class="etiquetas"><span class="etq economia">Economia de ${BRL(p.economia)}</span></div>` : ""}
          <div class="rodape-cartao"><button type="button" class="btn primario largo" data-add="pacote" data-id="${esc(p.id)}">Adicionar</button></div>
        </article>`).join("")}</div>
    </div></section>` : ""}

    <section class="bloco" id="areas"><div class="secao">
      <div class="cabeca"><div><h2>Sessão avulsa por área</h2><p>Quer experimentar ou fazer só uma sessão? Escolha as áreas. Se marcar várias, elas são feitas no mesmo horário.</p></div></div>
      ${C.areas.length > 8 ? `<div class="filtro"><input type="search" id="buscaArea" placeholder="Buscar área (ex.: axilas)" aria-label="Buscar área"></div>` : ""}
      <div class="lista-areas" id="listaAreas">${C.areas.map((a) => `
        <div class="area" data-nome="${esc(a.nome.toLowerCase())}"><div><b>${esc(a.nome)}</b><small>cerca de ${a.duracao} min</small></div><span class="valor">${BRL(a.preco)}</span>
        <button type="button" class="btn pequeno" data-add="area" data-id="${esc(a.id)}">Adicionar</button></div>`).join("") || `<div class="vazio">Em breve.</div>`}</div>
    </div></section>

    <section class="bloco azul" id="como"><div class="secao como">
      <div class="foto" role="img" aria-label="Pele delicada e cuidada"></div>
      <div><div class="cabeca"><div><h2>Como funciona</h2><p>Simples, rápido e com pagamento seguro.</p></div></div>
      <div class="etapas">
        <div class="etapa"><h3>Escolha</h3><p>Monte o carrinho com o pacote ou as áreas que deseja e veja o valor na hora.</p></div>
        ${online()
          ? `<div class="etapa"><h3>Marque o horário e pague</h3><p>Escolha um dia e horário livres na nossa agenda e pague com Pix ou cartão em ambiente seguro.</p></div>
        <div class="etapa"><h3>Venha para a sessão</h3><p>Seu horário fica confirmado assim que o pagamento é aprovado. As próximas sessões você marca aqui mesmo.</p></div>`
          : `<div class="etapa"><h3>Pague online</h3><p>Pague com Pix ou cartão em ambiente seguro. Seu cadastro e o pacote ficam prontos na clínica na hora.</p></div>
        <div class="etapa"><h3>Agende pelo WhatsApp</h3><p>Fale com a nossa equipe pelo WhatsApp e escolha o melhor dia e horário para você. As próximas sessões também são marcadas por lá.</p></div>`}
      </div></div>
    </div></section>

    ${online() ? `<section class="bloco" id="cliente"><div class="secao">
      <div class="cabeca"><div><h2>Já sou cliente</h2><p>Marque a próxima sessão do seu pacote. Entre com o CPF e a data de nascimento do seu cadastro.</p></div></div>
      <div id="areaCliente"></div>
    </div></section>` : `<section class="bloco" id="cliente"><div class="secao">
      <div class="cartao chamada-zap"><div><h2>Já sou cliente</h2><p>Para marcar, remarcar ou tirar dúvidas sobre as suas sessões, fale com a nossa equipe pelo WhatsApp. Respondemos no horário de atendimento.</p></div>
      ${c.whatsapp ? `<a class="btn dourado" href="${esc(zapLink("Olá! Já sou cliente e gostaria de agendar minha próxima sessão."))}" target="_blank" rel="noopener">Agendar pelo WhatsApp</a>` : c.telefone ? `<a class="btn dourado" href="tel:${esc(soDig(c.telefone))}">Ligar para a clínica</a>` : ""}</div>
    </div></section>`}

    <section class="bloco alt" id="duvidas"><div class="secao">
      <div class="cabeca"><div><h2>Dúvidas frequentes</h2></div></div>
      <div class="duvidas">
        <details><summary>Quantas sessões são necessárias?</summary><p>Depende da área, da cor e espessura dos pelos e do tipo de pele. Em geral são necessárias várias sessões para um bom resultado. Na primeira sessão a profissional avalia e orienta você.</p></details>
        <details><summary>Qual o intervalo entre as sessões?</summary><p>Normalmente entre 30 e 45 dias, que é o tempo do ciclo de crescimento do pelo. ${online() ? `Por isso o site só deixa marcar a próxima sessão do mesmo pacote depois de ${esc(String(C.intervaloMin || 25))} dias.` : "A equipe acompanha esse intervalo ao marcar as suas sessões."}</p></details>
        <details><summary>Como faço para agendar?</summary><p>${online() ? "Você escolhe o horário na hora da compra e marca as próximas sessões em “Já sou cliente”." : "Pelo WhatsApp da clínica. Depois do pagamento, é só chamar a nossa equipe e escolher o melhor dia e horário."}</p></details>
        <details><summary>Preciso me preparar para a sessão?</summary><p>Raspe a área com lâmina de 1 a 2 dias antes, não use cera ou pinça, e evite sol forte e bronzeamento nas semanas anteriores. Avise a clínica se estiver usando algum medicamento ou se estiver grávida.</p></details>
        <details><summary>Posso remarcar ou cancelar?</summary><p>Sim. Fale com a clínica pelo WhatsApp com pelo menos 24 horas de antecedência. Veja as regras completas nos <a href="/termos">termos de compra</a>.</p></details>
        <details><summary>O pagamento é seguro?</summary><p>Sim. O pagamento é feito em ambiente seguro de uma instituição de pagamento autorizada pelo Banco Central, com Pix ou cartão. A clínica não recebe nem guarda os dados do seu cartão.</p></details>
      </div>
    </div></section>

    <section class="bloco" id="contato"><div class="secao">
      <div class="cabeca"><div><h2>Contato e endereço</h2></div></div>
      <div class="contato">
        <div class="cartao"><dl>
          ${c.endereco ? `<div><dt>Endereço</dt><dd>${esc(c.endereco)}<br><a href="${esc(c.mapa || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(c.endereco)}`)}" target="_blank" rel="noopener">Ver no mapa</a></dd></div>` : ""}
          ${c.whatsapp ? `<div><dt>WhatsApp</dt><dd><a href="${esc(zapLink("Olá! Vim pelo site."))}" target="_blank" rel="noopener">${esc(c.whatsapp)}</a></dd></div>` : ""}
          ${c.telefone ? `<div><dt>Telefone</dt><dd><a href="tel:${esc(soDig(c.telefone))}">${esc(c.telefone)}</a></dd></div>` : ""}
          ${c.email ? `<div><dt>E-mail</dt><dd><a href="mailto:${esc(c.email)}">${esc(c.email)}</a></dd></div>` : ""}
          ${c.instagram ? `<div><dt>Instagram</dt><dd><a href="https://instagram.com/${esc(c.instagram.replace(/^@/, ""))}" target="_blank" rel="noopener">@${esc(c.instagram.replace(/^@/, ""))}</a></dd></div>` : ""}
          ${C.sobre ? `<div><dt>Sobre nós</dt><dd>${esc(C.sobre)}</dd></div>` : ""}
        </dl></div>
        <div class="cartao"><h3>Horário de atendimento</h3>
          <table class="horarios"><tbody>${C.horarios.map((h) => `<tr class="${h.dia === hoje ? "hoje" : ""}"><td>${DIAS[h.dia]}</td><td>${h.aberto ? `${h.ini} às ${h.fim}` : "Fechado"}</td></tr>`).join("")}</tbody></table>
        </div>
      </div>
    </div></section>`;
    const busca = $("#buscaArea");
    if (busca) busca.addEventListener("input", () => { const q = busca.value.trim().toLowerCase(); document.querySelectorAll("#listaAreas .area").forEach((el) => { el.hidden = q && !el.dataset.nome.includes(q); }); });
    marcarBotoes();
    if (online()) clienteEntrar();
    if (location.hash) setTimeout(() => document.getElementById(location.hash.slice(1))?.scrollIntoView(), 50);
  }

  // ---------- Carrinho ----------
  function atualizarCarrinho() {
    const q = carrinho.length; const b = $("#qtdCarrinho");
    b.textContent = q; b.hidden = !q;
    if (!$("#gaveta").hidden) desenharGaveta();
  }
  function desenharGaveta() {
    const ls = linhas(); const corpo = $("#gavetaCorpo");
    if (!ls.length) { corpo.innerHTML = `<div class="vazio">Seu carrinho está vazio.</div><a class="btn" href="/#pacotes" data-fechar>Ver pacotes e áreas</a>`; return; }
    const mx = maxParcelas(); const pac = temPacote();
    const tVista = ls.reduce((s, x) => s + (x.tipo === "pacote" ? pacotePorId(x.id).precoVista : x.valor), 0);
    const tPrazo = ls.reduce((s, x) => s + (x.tipo === "pacote" ? pacotePorId(x.id).precoPrazo : x.valor), 0);
    corpo.innerHTML = `
      ${ls.map((x) => `<div class="item-car"><div><b>${esc(x.nome)}</b><small>${esc(x.desc)}</small><button type="button" class="remover" data-rm="${esc(x.tipo)}" data-id="${esc(x.id)}">Remover</button></div><b class="v">${BRL(x.valor)}</b></div>`).join("")}
      ${C.pagamentoOnline && pac && mx > 1 ? `<div class="formas" role="radiogroup" aria-label="Forma de pagamento">
        <label class="forma"><input type="radio" name="forma" value="vista" ${forma === "vista" ? "checked" : ""}><span><b>À vista: ${BRL(tVista)}</b><small>Pix ou cartão em 1x</small></span></label>
        <label class="forma"><input type="radio" name="forma" value="parcelado" ${forma === "parcelado" ? "checked" : ""}><span><b>Parcelado: até ${mx}x de ${BRL(tPrazo / mx)}</b><small>Cartão de crédito, total ${BRL(tPrazo)}</small></span></label>
      </div>` : ""}
      <div class="total"><span>Total</span><span>${BRL(total())}</span></div>
      ${C.pagamentoOnline
        ? `<button type="button" class="btn dourado largo" id="finalizar">Continuar</button><p class="parcela" style="text-align:center">${online() ? "Na próxima etapa você escolhe o horário da sessão." : "Depois do pagamento, você agenda a sessão pelo WhatsApp."}</p>`
        : `<div class="msg info">O pagamento online estará disponível em breve. Envie seu pedido pelo WhatsApp e a equipe confirma com você.</div>${C.contato.whatsapp ? `<a class="btn primario largo" target="_blank" rel="noopener" href="${esc(zapLink(`Olá! Quero comprar pelo site:\n${ls.map((x) => `• ${x.nome} (${BRL(x.valor)})`).join("\n")}\nTotal: ${BRL(total())}`))}">Enviar pedido pelo WhatsApp</a>` : ""}`}`;
  }
  function abrirGaveta() { $("#gaveta").hidden = false; desenharGaveta(); document.body.style.overflow = "hidden"; setTimeout(() => $("#gaveta .fechar").focus(), 30); }
  function fecharGaveta() { $("#gaveta").hidden = true; document.body.style.overflow = ""; }

  // ---------- Compra (janela em 3 passos) ----------
  const compra = { passo: 1, dados: {}, horario: null, depois: false };
  function abrirJanela(titulo) { $("#janelaTitulo").textContent = titulo; $("#janela").hidden = false; document.body.style.overflow = "hidden"; }
  function fecharJanela() { $("#janela").hidden = true; document.body.style.overflow = ""; }
  const nPassos = () => (online() ? 3 : 2);
  const passos = (n, de) => { $("#passos").innerHTML = Array.from({ length: de }, (_, i) => `<span class="${i < n ? "feito" : ""}"></span>`).join(""); };

  function iniciarCompra() {
    fecharGaveta();
    try { Object.assign(compra.dados, JSON.parse(sessionStorage.getItem("sl_dados") || "{}")); } catch { /* ignore */ }
    compra.passo = 1; compra.horario = null; compra.depois = false;
    abrirJanela("Seus dados"); passoDados();
  }

  function passoDados() {
    passos(1, nPassos()); $("#janelaTitulo").textContent = "Seus dados";
    const d = compra.dados;
    $("#janelaCorpo").innerHTML = `
      <form class="form" id="fDados" novalidate>
        <div class="campo"><label for="cNome">Nome completo</label><input id="cNome" name="nome" autocomplete="name" required value="${esc(d.nome || "")}"></div>
        <div class="duas">
          <div class="campo"><label for="cTel">WhatsApp com DDD</label><input id="cTel" name="tel" type="tel" inputmode="tel" autocomplete="tel" placeholder="(61) 90000-0000" required value="${esc(d.tel || "")}"></div>
          <div class="campo"><label for="cEmail">E-mail</label><input id="cEmail" name="email" type="email" autocomplete="email" required value="${esc(d.email || "")}"></div>
        </div>
        <div class="duas">
          <div class="campo"><label for="cCpf">CPF</label><input id="cCpf" name="cpf" inputmode="numeric" placeholder="000.000.000-00" required value="${esc(d.cpf || "")}"></div>
          <div class="campo"><label for="cNasc">Data de nascimento</label><input id="cNasc" name="nasc" type="date" required value="${esc(d.nasc || "")}"></div>
        </div>
        <p class="parcela">Usamos esses dados para o seu cadastro na clínica e para emitir a nota fiscal. Veja a <a href="/privacidade" target="_blank">política de privacidade</a>.</p>
        <div id="eDados" class="msg erro" hidden></div>
        <div class="acoes-janela"><button type="button" class="btn" data-voltar-carrinho>Voltar ao carrinho</button><button class="btn primario">Continuar</button></div>
      </form>`;
    mascaraCpf($("#cCpf")); mascaraTel($("#cTel"));
    $("#fDados").onsubmit = (e) => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.target));
      const erro = (t) => { const el = $("#eDados"); el.textContent = t; el.hidden = false; };
      if (String(f.nome).trim().split(/\s+/).length < 2) return erro("Informe o nome completo.");
      if (soDig(f.tel).length < 10) return erro("Informe o WhatsApp com DDD.");
      if (!/^\S+@\S+\.\S+$/.test(f.email)) return erro("Informe um e-mail válido.");
      if (!cpfOk(f.cpf)) return erro("Confira o CPF.");
      if (!f.nasc) return erro("Informe a data de nascimento.");
      compra.dados = f;
      try { sessionStorage.setItem("sl_dados", JSON.stringify(f)); } catch { /* ignore */ }
      if (online()) passoHorario(); else passoRevisao();
    };
    setTimeout(() => $("#cNome").focus(), 30);
  }

  function passoHorario() {
    passos(2, 3); $("#janelaTitulo").textContent = "Horário da primeira sessão";
    $("#janelaCorpo").innerHTML = `
      <p class="parcela">Sessão de cerca de ${duracao()} minutos. O horário fica reservado por ${C.reservaMinutos} minutos enquanto você paga e é confirmado quando o pagamento é aprovado.</p>
      <div id="seletor"></div>
      <label class="chk"><input type="checkbox" id="depois" ${compra.depois ? "checked" : ""}> Prefiro marcar o horário depois (pelo site ou WhatsApp)</label>
      <div class="acoes-janela"><button type="button" class="btn" id="voltar1">Voltar</button><button type="button" class="btn primario" id="ir3">Continuar</button></div>`;
    const sel = seletorHorario($("#seletor"), duracao(), (h) => { compra.horario = h; if (h) { compra.depois = false; $("#depois").checked = false; } }, compra.horario);
    $("#depois").onchange = (e) => { compra.depois = e.target.checked; if (compra.depois) { compra.horario = null; sel.limpar(); } };
    $("#voltar1").onclick = passoDados;
    $("#ir3").onclick = () => { if (!compra.horario && !compra.depois) { aviso("Escolha um horário ou marque para agendar depois"); return; } passoRevisao(); };
  }

  function passoRevisao() {
    passos(nPassos(), nPassos()); $("#janelaTitulo").textContent = "Revisar e pagar";
    const ls = linhas(); const d = compra.dados;
    $("#janelaCorpo").innerHTML = `
      <div class="resumo">
        ${ls.map((x) => `<div><span>${esc(x.nome)}</span><b>${BRL(x.valor)}</b></div>`).join("")}
        <div class="t"><span>Total ${forma === "parcelado" ? `(cartão em até ${maxParcelas()}x)` : "(Pix ou cartão 1x)"}</span><span>${BRL(total())}</span></div>
      </div>
      <div class="resumo">
        <div><span>Cliente</span><b>${esc(d.nome)}</b></div>
        <div><span>Primeira sessão</span><b>${!online() ? "Agendamento pelo WhatsApp" : compra.horario ? `${esc(fmtData(compra.horario.data))}, ${esc(compra.horario.hora)}` : "Vou marcar depois"}</b></div>
      </div>
      <label class="chk"><input type="checkbox" id="aceite"> <span>Li e aceito os <a href="/termos" target="_blank">termos de compra e cancelamento</a> e a <a href="/privacidade" target="_blank">política de privacidade</a>.</span></label>
      <div id="ePag" class="msg erro" hidden></div>
      <div class="acoes-janela"><button type="button" class="btn" id="voltar2">Voltar</button><button type="button" class="btn dourado" id="pagar">Ir para o pagamento</button></div>
      <p class="parcela" style="text-align:center">Você será levada ao ambiente seguro de pagamento (Pix ou cartão).</p>`;
    $("#voltar2").onclick = online() ? passoHorario : passoDados;
    $("#pagar").onclick = async (e) => {
      const b = e.currentTarget; const el = $("#ePag"); el.hidden = true;
      if (!$("#aceite").checked) { el.textContent = "Marque que aceita os termos para continuar."; el.hidden = false; return; }
      b.disabled = true; b.textContent = "Abrindo o pagamento…";
      try {
        const r = await api("POST", "/api/publico/site/pedido", { ...d, itens: carrinho, forma, horario: compra.horario, aceite: true, utm: lerUtm() });
        try { localStorage.setItem("sl_ultimo_pedido", r.token); } catch { /* ignore */ }
        carrinho = []; guardar();
        location.href = r.url;
      } catch (err) {
        el.textContent = err.message; el.hidden = false; b.disabled = false; b.textContent = "Ir para o pagamento";
        if (/horário/.test(err.message)) { compra.horario = null; setTimeout(passoHorario, 1800); }
        if (/Atualize/.test(err.message)) await carregar();
      }
    };
  }

  // ---------- Seletor de dia e horário ----------
  function seletorHorario(el, dur, aoEscolher, inicial) {
    let dias = []; let mes = null; let dia = inicial?.data || null; let hora = inicial?.hora || null;
    el.innerHTML = `<div class="vazio">Buscando dias livres…</div>`;
    const desenhar = async () => {
      if (!dias.length) { el.innerHTML = `<div class="vazio">Não há horários livres nos próximos ${C.diasAgenda} dias. Fale com a clínica pelo WhatsApp.</div>`; return; }
      const [a, m] = mes.split("-").map(Number);
      const primeiro = new Date(a, m - 1, 1).getDay(); const nDias = new Date(a, m, 0).getDate();
      const meses = [...new Set(dias.map((d) => d.slice(0, 7)))];
      const idx = meses.indexOf(mes);
      let cel = ["D", "S", "T", "Q", "Q", "S", "S"].map((x) => `<span class="sem">${x}</span>`).join("") + "<span></span>".repeat(primeiro);
      for (let i = 1; i <= nDias; i++) {
        const ymd = `${mes}-${String(i).padStart(2, "0")}`; const livre = dias.includes(ymd);
        cel += `<button type="button" ${livre ? `class="livre" data-dia="${ymd}"` : "disabled"} aria-pressed="${ymd === dia}" aria-label="${fmtData(ymd)}${livre ? "" : ", sem horário"}">${i}</button>`;
      }
      el.innerHTML = `<div class="calendario"><div class="cal-topo"><button type="button" data-mes="-1" ${idx <= 0 ? "disabled" : ""} aria-label="Mês anterior">‹</button><b>${MESES[m - 1]} ${a}</b><button type="button" data-mes="1" ${idx >= meses.length - 1 ? "disabled" : ""} aria-label="Próximo mês">›</button></div><div class="cal-grade">${cel}</div></div><div id="horasDia"></div>`;
      el.querySelectorAll("[data-mes]").forEach((b) => { b.onclick = () => { mes = meses[idx + Number(b.dataset.mes)]; desenhar(); }; });
      el.querySelectorAll("[data-dia]").forEach((b) => { b.onclick = () => { dia = b.dataset.dia; hora = null; aoEscolher(null); desenhar(); }; });
      if (dia) {
        const box = $("#horasDia", el); box.innerHTML = `<p class="parcela" style="margin-top:12px">Carregando horários…</p>`;
        try {
          const { horarios } = await api("GET", `/api/publico/site/horarios?data=${dia}&dur=${dur}`);
          box.innerHTML = horarios.length
            ? `<p style="margin-top:14px"><b>${esc(fmtData(dia))}</b></p><div class="horas">${horarios.map((h) => `<button type="button" data-hora="${h}" aria-pressed="${h === hora}">${h}</button>`).join("")}</div>`
            : `<div class="vazio" style="margin-top:12px">Esse dia acabou de lotar. Escolha outro.</div>`;
          box.querySelectorAll("[data-hora]").forEach((b) => { b.onclick = () => { hora = b.dataset.hora; box.querySelectorAll("[data-hora]").forEach((x) => x.setAttribute("aria-pressed", x === b)); aoEscolher({ data: dia, hora }); }; });
        } catch (e) { box.innerHTML = `<div class="msg erro">${esc(e.message)}</div>`; }
      }
    };
    api("GET", `/api/publico/site/dias?dur=${dur}`).then((r) => {
      dias = r.dias; if (dia && !dias.includes(dia)) { dia = null; hora = null; aoEscolher(null); }
      mes = (dia || dias[0] || new Date().toISOString().slice(0, 10)).slice(0, 7); desenhar();
    }).catch((e) => { el.innerHTML = `<div class="msg erro">${esc(e.message)}</div>`; });
    return { limpar() { dia = null; hora = null; desenhar(); } };
  }

  // ---------- Já sou cliente ----------
  let sessaoCli = null;
  function clienteEntrar() {
    const box = $("#areaCliente"); if (!box) return;
    if (sessaoCli) return clientePainel();
    box.innerHTML = `<div class="painel-cliente"><form class="form cartao" id="fCli" novalidate>
        <div class="campo"><label for="clCpf">CPF</label><input id="clCpf" name="cpf" inputmode="numeric" placeholder="000.000.000-00" required></div>
        <div class="campo"><label for="clNasc">Data de nascimento</label><input id="clNasc" name="nasc" type="date" required></div>
        <div id="eCli" class="msg erro" hidden></div>
        <button class="btn primario">Ver minhas sessões</button>
      </form>
      <div class="parcela">Ainda não é cliente? <a href="#pacotes">Veja os pacotes</a> e marque a primeira sessão na hora da compra.${C.contato.whatsapp ? ` Dúvidas? <a href="${esc(zapLink("Olá! Vim pelo site."))}" target="_blank" rel="noopener">Fale no WhatsApp</a>.` : ""}</div></div>`;
    mascaraCpf($("#clCpf"));
    $("#fCli").onsubmit = async (e) => {
      e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); const el = $("#eCli"); el.hidden = true;
      if (!cpfOk(f.cpf) || !f.nasc) { el.textContent = "Confira o CPF e a data de nascimento."; el.hidden = false; return; }
      const b = e.submitter || $("#fCli button"); b.disabled = true;
      try { sessaoCli = await api("POST", "/api/publico/site/cliente/entrar", f); sessaoCli.escolhido = null; clientePainel(); }
      catch (err) { el.textContent = err.message; el.hidden = false; }
      finally { b.disabled = false; }
    };
  }
  function clientePainel(msgOk) {
    const s = sessaoCli; const box = $("#areaCliente");
    const prox = s.proximas || [];
    box.innerHTML = `<div class="painel-cliente">
      <div class="form">
        <div class="cartao"><h3>Olá, ${esc(s.nome)}!</h3>
          ${msgOk ? `<div class="msg ok">${esc(msgOk)}</div>` : ""}
          <p class="parcela">Suas próximas sessões:</p>
          ${prox.length ? `<div class="proximas">${prox.map((a) => { const [, m, d] = a.data.split("-"); return `<div class="proxima"><div class="dia">${Number(d)}<small>${MESES[Number(m) - 1].slice(0, 3)}</small></div><div><b>${esc(a.hora)}</b> · ${esc(a.areas)}<small style="display:block;color:var(--muted)">${a.profissional ? `com ${esc(a.profissional)} · ` : ""}${a.status === "confirmado" ? "confirmada" : "agendada"}</small></div></div>`; }).join("")}</div>` : `<div class="vazio">Nenhuma sessão marcada.</div>`}
          <p class="parcela">Precisa remarcar ou cancelar? ${C.contato.whatsapp ? `<a href="${esc(zapLink("Olá! Preciso remarcar minha sessão."))}" target="_blank" rel="noopener">Fale no WhatsApp</a>` : "Fale com a clínica"}.</p>
          <button type="button" class="link" id="sairCli">Sair</button>
        </div>
      </div>
      <div class="form">
        <h3>Marcar nova sessão</h3>
        ${s.pacotes.length ? s.pacotes.map((p) => `<button type="button" class="pacote-cli" data-pac="${esc(p.id)}" aria-pressed="${s.escolhido === p.id}" ${p.disponiveis > 0 && !p.vencido ? "" : "disabled"}>
            <div><b>${esc(p.nome)}</b><small>${esc(p.areas.join(", "))}</small><small>${p.feitas} de ${p.total} sessões feitas${p.vencido ? " · validade terminou" : p.disponiveis > 0 ? ` · ${p.disponiveis} para marcar` : " · todas já marcadas"}</small><div class="barra"><i style="width:${Math.round((p.feitas / Math.max(1, p.total)) * 100)}%"></i></div></div></button>`).join("")
          : `<div class="vazio">Você não tem pacote com sessões disponíveis. <a href="#pacotes">Ver pacotes</a></div>`}
        <div id="selCli"></div>
        <div id="eAg" class="msg erro" hidden></div>
        <button type="button" class="btn primario" id="confAg" hidden>Confirmar horário</button>
      </div></div>`;
    $("#sairCli").onclick = () => { sessaoCli = null; clienteEntrar(); };
    let h = null;
    box.querySelectorAll("[data-pac]").forEach((b) => { b.onclick = () => { s.escolhido = b.dataset.pac; clientePainel(); }; });
    if (s.escolhido) {
      const p = s.pacotes.find((x) => x.id === s.escolhido);
      seletorHorario($("#selCli"), p.duracao, (x) => { h = x; $("#confAg").hidden = !x; });
      $("#confAg").onclick = async (e) => {
        const b = e.currentTarget; b.disabled = true; $("#eAg").hidden = true;
        try {
          const r = await api("POST", "/api/publico/site/cliente/agendar", { token: s.token, pacoteId: p.id, ...h });
          Object.assign(sessaoCli, { pacotes: r.pacotes, proximas: r.proximas, escolhido: null });
          clientePainel(`Sessão marcada para ${fmtData(h.data)}, às ${h.hora}.`);
          $("#cliente").scrollIntoView();
        } catch (err) {
          if (/sessão terminou/.test(err.message)) { sessaoCli = null; clienteEntrar(); aviso(err.message); return; }
          $("#eAg").textContent = err.message; $("#eAg").hidden = false; b.disabled = false;
        }
      };
    }
  }

  // ---------- Página de retorno do pagamento ----------
  async function paginaPedido(tk) {
    const main = $("#conteudo");
    let tentativas = 0;
    const mostrar = async () => {
      let p;
      try { p = await api("GET", `/api/publico/site/pedido/${encodeURIComponent(tk)}`); }
      catch (e) { main.innerHTML = `<div class="pagina"><div class="status-pedido"><div class="icone-status erro">!</div><h1>Pedido não encontrado</h1><p>${esc(e.message)}</p><a class="btn" href="/">Voltar ao site</a></div></div>`; return; }
      const zap = zapLink(`Olá! Fiz um pedido no site (${p.nome}).`);
      const zapPago = zapLink(`Olá! Sou ${p.nome} e acabei de comprar pelo site: ${p.itens.map((x) => x.nome).join(" + ")}. Gostaria de agendar minha primeira sessão.`);
      const itens = `<div class="resumo">${p.itens.map((x) => `<div><span>${esc(x.nome)}</span><b>${BRL(x.valor)}</b></div>`).join("")}<div class="t"><span>Total</span><span>${BRL(p.total)}</span></div></div>`;
      let html;
      if (p.status === "pago") {
        html = `<div class="icone-status ok">${ICONE_OK.replace("<svg", '<svg width="34" height="34"')}</div><h1>Pagamento aprovado, ${esc(p.nome)}!</h1>
          ${p.horario ? `<div class="msg ok">Sua sessão está confirmada para <b>${esc(fmtData(p.horario.data))}, às ${esc(p.horario.hora)}</b>${p.horario.profissional ? ` com ${esc(p.horario.profissional)}` : ""}.</div>` : p.semHorario ? `<div class="msg alerta">O horário escolhido foi liberado porque o pagamento demorou. A equipe vai falar com você pelo WhatsApp para marcar outro.</div>` : online() ? `<div class="msg info">Agora é só marcar sua primeira sessão em <a href="/#cliente">Já sou cliente</a>, com seu CPF e data de nascimento.</div>` : `<div class="msg info">Agora é só agendar a sua primeira sessão com a nossa equipe pelo WhatsApp.</div>`}
          ${itens}<p class="parcela">Chegue 10 minutos antes, com a área raspada de 1 a 2 dias antes. O comprovante do pagamento foi enviado para o seu e-mail.</p>
          <div class="acoes-janela"><a class="btn" href="/">Voltar ao site</a>${zapPago ? `<a class="btn ${p.horario ? "primario" : "dourado"}" href="${esc(zapPago)}" target="_blank" rel="noopener">${p.horario ? "Falar no WhatsApp" : "Agendar pelo WhatsApp"}</a>` : ""}</div>`;
      } else if (p.status === "aguardando") {
        html = `<div class="icone-status esperando">…</div><h1>Aguardando o pagamento</h1>
          <p>Assim que o pagamento for aprovado, esta página atualiza sozinha. Pagamentos por Pix costumam ser aprovados em poucos segundos.</p>
          ${p.horario ? `<div class="msg info">Horário reservado: <b>${esc(fmtData(p.horario.data))}, às ${esc(p.horario.hora)}</b>. A reserva vale até ${new Date(p.expiraEm).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}.</div>` : ""}
          ${itens}<div class="acoes-janela">${p.url ? `<a class="btn primario" href="${esc(p.url)}">Pagar agora</a>` : ""}<a class="btn" href="/">Voltar ao site</a></div>`;
      } else {
        html = `<div class="icone-status erro">!</div><h1>O prazo para pagamento terminou</h1>
          <p>Não recebemos a confirmação do pagamento a tempo e a reserva foi liberada. Se você pagou, fique tranquila: a equipe confere e entra em contato.</p>${itens}
          <div class="acoes-janela"><a class="btn primario" href="/#pacotes">Fazer novo pedido</a>${zap ? `<a class="btn" href="${esc(zap)}" target="_blank" rel="noopener">Falar no WhatsApp</a>` : ""}</div>`;
      }
      main.innerHTML = `<div class="pagina"><div class="status-pedido">${html}</div></div>`;
      if (p.status === "aguardando" && tentativas++ < 40) setTimeout(mostrar, tentativas < 12 ? 5000 : 15000);
    };
    main.innerHTML = `<div class="carregando">Conferindo o pagamento…</div>`;
    mostrar();
  }

  // ---------- Termos e privacidade ----------
  function paginaTexto(tipo) {
    const c = C.contato; const nome = c.razaoSocial || C.clinica;
    const ident = `${esc(nome)}${c.cnpj ? `, CNPJ ${esc(c.cnpj)}` : ""}${c.endereco ? `, ${esc(c.endereco)}` : ""}`;
    const contato = [c.whatsapp && `WhatsApp ${esc(c.whatsapp)}`, c.email && `e-mail ${esc(c.email)}`].filter(Boolean).join(" ou ") || "os canais da clínica";
    document.title = `${tipo === "termos" ? "Termos de compra" : "Política de privacidade"} · ${C.clinica}`;
    $("#conteudo").innerHTML = tipo === "termos" ? `<article class="pagina">
      <h1>Termos de compra e cancelamento</h1>
      <p>Estes termos valem para compras feitas neste site de ${ident}.</p>
      <h2>1. O que você compra</h2><p>Sessões de depilação a laser, avulsas ou em pacotes, nas áreas e quantidades descritas no pedido. Os preços são os exibidos no momento da compra. O pagamento é processado por instituição de pagamento autorizada, com Pix ou cartão.</p>
      <h2>2. Agendamento</h2><p>${online() ? `O horário escolhido na compra fica reservado por ${C.reservaMinutos} minutos e é confirmado quando o pagamento é aprovado. As demais sessões são marcadas pelo site, na área "Já sou cliente", ou com a equipe, respeitando o intervalo indicado entre sessões.` : `As sessões são agendadas com a equipe da clínica pelo WhatsApp ou telefone, conforme a disponibilidade da agenda e respeitando o intervalo indicado entre sessões.`}</p>
      <h2>3. Avaliação e segurança</h2><p>Antes da primeira sessão a profissional confirma se o procedimento é indicado para você (anamnese). Se houver contraindicação, a sessão não é realizada e você pode escolher entre crédito ou reembolso integral.</p>
      <h2>4. Remarcação e faltas</h2><p>Remarcações e cancelamentos de horário devem ser pedidos com pelo menos 24 horas de antecedência por ${contato}. Faltas sem aviso podem contar como sessão realizada do pacote.</p>
      <h2>5. Direito de arrependimento</h2><p>Em compras pela internet você pode desistir em até 7 dias após a compra (art. 49 do Código de Defesa do Consumidor), com devolução integral, desde que nenhuma sessão tenha sido realizada. Depois de iniciado o tratamento, o cancelamento do pacote devolve o valor das sessões não realizadas, descontadas as sessões já feitas pelo preço avulso.</p>
      <h2>6. Validade</h2><p>Salvo outra indicação no pedido, as sessões de pacote devem ser utilizadas em até 24 meses.</p>
      <h2>7. Contato</h2><p>Dúvidas e pedidos: ${contato}.</p>
      <p class="parcela" style="margin-top:28px">Última atualização: ${new Date().toLocaleDateString("pt-BR", { month: "long", year: "numeric" })}.</p>
      <p style="margin-top:20px"><a class="btn" href="/">Voltar ao site</a></p></article>`
      : `<article class="pagina">
      <h1>Política de privacidade</h1>
      <p>Esta política explica como ${ident} trata seus dados pessoais, conforme a Lei Geral de Proteção de Dados (Lei 13.709/2018).</p>
      <h2>Quais dados coletamos</h2><p>Nome, CPF, data de nascimento, WhatsApp e e-mail informados na compra ou no agendamento, os dados do pedido e, na clínica, as informações de saúde da anamnese necessárias para o atendimento seguro.</p>
      <h2>Para que usamos</h2><p>Para cadastrar você como cliente, agendar e realizar as sessões, emitir nota fiscal, confirmar pagamentos e falar com você sobre seus atendimentos. Não vendemos nem compartilhamos seus dados para publicidade.</p>
      <h2>Com quem compartilhamos</h2><p>Com a instituição de pagamento que processa a compra (a clínica não recebe os dados do cartão) e com a Receita/Prefeitura na emissão da nota fiscal.</p>
      <h2>Por quanto tempo guardamos</h2><p>Pelo tempo do tratamento e pelos prazos exigidos em lei (por exemplo, registros de saúde e fiscais).</p>
      <h2>Seus direitos</h2><p>Você pode pedir acesso, correção, cópia ou exclusão dos seus dados (quando a lei permitir) por ${contato}.</p>
      <h2>Cookies e armazenamento no navegador</h2><p>Este site não usa cookies de publicidade nem de rastreamento. O carrinho fica guardado apenas no seu próprio navegador para você não perder o que escolheu. A área da equipe usa um cookie de login, necessário para o funcionamento do sistema.</p>
      <h2>Segurança</h2><p>Os dados ficam em sistema próprio com acesso por login individual da equipe, conexão segura (HTTPS) e registro de todas as alterações.</p>
      <p style="margin-top:20px"><a class="btn" href="/">Voltar ao site</a></p></article>`;
  }

  // ---------- Rodapé ----------
  function rodape() {
    const c = C.contato;
    $("#rodape").innerHTML = `<div class="secao">
      <div><img class="logo-rodape" src="/marca/logo-dourado.png" alt="${esc(C.clinica)}" width="228" height="64"><p>${esc(C.frase)}</p></div>
      <div><h3>Site</h3><ul><li><a href="/#pacotes">Pacotes</a></li><li><a href="/#areas">Áreas</a></li><li><a href="/#cliente">Já sou cliente</a></li><li><a href="/termos">Termos de compra</a></li><li><a href="/privacidade">Privacidade</a></li></ul></div>
      <div><h3>Contato</h3><ul>${c.whatsapp ? `<li><a href="${esc(zapLink("Olá! Vim pelo site."))}" target="_blank" rel="noopener">WhatsApp ${esc(c.whatsapp)}</a></li>` : ""}${c.email ? `<li><a href="mailto:${esc(c.email)}">${esc(c.email)}</a></li>` : ""}${c.instagram ? `<li><a href="https://instagram.com/${esc(c.instagram.replace(/^@/, ""))}" target="_blank" rel="noopener">Instagram</a></li>` : ""}<li><a href="/entrar">Área da equipe</a></li></ul></div>
      <div class="legal">${esc(c.razaoSocial || C.clinica)}${c.cnpj ? ` · CNPJ ${esc(c.cnpj)}` : ""}${c.endereco ? ` · ${esc(c.endereco)}` : ""}</div>
    </div>`;
  }

  // ---------- Utilidades de formulário ----------
  function cpfOk(c) {
    const d = soDig(c); if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false;
    for (const n of [9, 10]) { let s = 0; for (let i = 0; i < n; i++) s += Number(d[i]) * (n + 1 - i); if (((s * 10) % 11) % 10 !== Number(d[n])) return false; }
    return true;
  }
  function mascaraCpf(el) { el.addEventListener("input", () => { const d = soDig(el.value).slice(0, 11); el.value = d.replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d{1,2})$/, "$1-$2"); }); }
  function mascaraTel(el) { el.addEventListener("input", () => { const d = soDig(el.value).slice(0, 11); el.value = d.length > 10 ? d.replace(/(\d{2})(\d{5})(\d{0,4})/, "($1) $2-$3") : d.replace(/(\d{2})(\d{0,4})(\d{0,4})/, (m, a, b, c) => `(${a}) ${b}${c ? "-" + c : ""}`); }); }

  // ---------- Eventos ----------
  document.addEventListener("click", (e) => {
    const t = e.target;
    const add = t.closest("[data-add]"); if (add) { alternar(add.dataset.add, add.dataset.id); return; }
    const rm = t.closest("[data-rm]"); if (rm) { alternar(rm.dataset.rm, rm.dataset.id); return; }
    if (t.closest("[data-fechar]")) { fecharGaveta(); return; }
    if (t.closest("#abrirCarrinho")) { abrirGaveta(); return; }
    if (t.closest("#finalizar")) { iniciarCompra(); return; }
    if (t.closest("[data-voltar-carrinho]")) { fecharJanela(); abrirGaveta(); return; }
    if (t.closest("#fecharJanela")) { fecharJanela(); }
  });
  document.addEventListener("change", (e) => { if (e.target.name === "forma") { forma = e.target.value; desenharGaveta(); } });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") { if (!$("#janela").hidden) fecharJanela(); else fecharGaveta(); } });

  async function carregar() {
    C = await api("GET", "/api/publico/site");
    const ids = new Set([...C.areas.map((a) => "area:" + a.id), ...C.pacotes.map((p) => "pacote:" + p.id)]);
    carrinho = carrinho.filter((x) => ids.has(`${x.tipo}:${x.id}`)); guardar();
  }

  (async () => {
    try { await carregar(); } catch (e) { $("#conteudo").innerHTML = `<div class="pausado"><h1>Site em manutenção</h1><p class="parcela" style="margin-top:12px">Voltamos em instantes.</p></div>`; return; }
    document.querySelectorAll("[data-nome]").forEach((el) => { el.textContent = C.clinica; });
    if (C.contato.whatsapp) { const z = $("#zap"); z.href = zapLink("Olá! Vim pelo site."); z.hidden = false; }
    rodape(); atualizarCarrinho();
    const caminho = location.pathname;
    if (caminho.startsWith("/pedido/")) return paginaPedido(caminho.split("/").pop());
    if (caminho === "/termos") return paginaTexto("termos");
    if (caminho === "/privacidade") return paginaTexto("privacidade");
    if (caminho !== "/") {
      $("#conteudo").innerHTML = `<div class="pagina"><div class="status-pedido"><h1>Página não encontrada</h1><p>O endereço pode ter mudado ou ter sido digitado errado.</p><div class="acoes-janela"><a class="btn primario" href="/">Ir para o início</a><a class="btn" href="/#pacotes">Ver pacotes</a></div></div></div>`;
      return;
    }
    if (!C.ativo) { $("#conteudo").innerHTML = `<div class="pausado"><h1>${esc(C.clinica)}</h1><p class="parcela" style="margin-top:12px">As vendas pelo site estão pausadas no momento.${C.contato.whatsapp ? ` <a href="${esc(zapLink("Olá! Vim pelo site."))}" target="_blank" rel="noopener">Fale com a gente no WhatsApp</a>.` : ""}</p></div>`; return; }
    inicio();
  })();
})();
