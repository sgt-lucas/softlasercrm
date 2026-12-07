/* Página pública com o resumo da venda (link enviado à cliente pela clínica). Só leitura. */
(function () {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const brl = (v) => (+v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const data = (d) => (d ? d.slice(0, 10).split("-").reverse().join("/") : "—");
  const FORMAS = { pix: "Pix", dinheiro: "Dinheiro", credito: "Cartão de crédito", debito: "Cartão de débito", boleto: "Boleto", recorrente: "Recorrente no cartão", transferencia: "Transferência", link: "Link de pagamento" };
  const msg = (t, tipo = "erro") => { const m = $("#msg"); m.textContent = t || ""; m.className = "msg " + tipo; m.hidden = !t; };
  const tk = location.pathname.split("/").pop();
  (async () => {
    let r, j;
    try { r = await fetch("/api/publico/resumo/" + encodeURIComponent(tk)); j = await r.json().catch(() => ({})); } catch { msg("Sem conexão. Tente de novo em instantes."); return; }
    if (!r.ok) { msg(j.erro || "Link inválido."); return; }
    $("#clinica").textContent = j.clinica;
    document.title = "Resumo da sua compra · " + j.clinica;
    const hoje = new Date().toISOString().slice(0, 10);
    const pago = j.parcelas.filter((p) => p.pago).reduce((s, p) => s + p.valor, 0);
    const aberto = j.parcelas.length ? j.parcelas.filter((p) => !p.pago).reduce((s, p) => s + p.valor, 0) : Math.max(0, j.total - pago);
    const linha = (k, v) => (v ? `<div><b>${esc(k)}:</b> ${esc(v)}</div>` : "");
    $("#conteudo").innerHTML = `
      <div class="rs-dados">
        ${linha("Venda Cód", j.numero)}${linha("Unidade", j.unidade)}${linha("CNPJ", j.cnpj)}
        <div style="height:8px"></div>
        ${linha("Vendedor", j.vendedor)}${linha("Status", j.status === "cancelada" ? "Cancelada" : j.emDia ? "Em dia" : "Em atraso")}${linha("Cliente", j.clienteNome)}${linha("CPF/RNE", j.cpf)}${linha("Data", data(j.data))}${linha("Parcelamento", (j.parcelas.length || 1) + " x")}
      </div>
      <table class="rs-t"><thead><tr><th>Nome</th><th class="n">Qtde.</th><th class="n">Valor</th><th class="n">Total</th></tr></thead><tbody>
      ${j.itens.map((i) => `<tr><td>${esc(i.nome)}${i.cancelado ? ' <span class="tag ve">cancelado</span>' : ""}</td><td class="n">1</td><td class="n">${brl(i.valor)}</td><td class="n">${brl(i.valor)}</td></tr>`).join("")}
      </tbody></table>
      <div class="rs-dados">
        ${j.desconto ? linha("Subtotal", brl(j.subtotal)) + linha("Desconto", brl(j.desconto)) : ""}${linha("Total", brl(j.total))}${linha("Status da Venda", j.status === "cancelada" ? "Cancelada" : aberto <= 0.004 ? "Quitada" : pago > 0 ? "Em pagamento" : "Pendente de pagamento")}${linha("Total Pago", brl(pago))}${linha("Valor a Receber", brl(aberto))}
      </div>
      <p style="font-weight:700;font-size:1.05rem;margin:4px 0 0">Obrigado por comprar conosco.</p>
      <h2>Suas sessões</h2>
      <table class="rs-t"><thead><tr><th>Tratamento</th><th class="n">Sessões</th><th>Próxima</th></tr></thead><tbody>
      ${j.itens.map((i) => `<tr><td><b>${esc(i.nome)}</b>${i.validade ? `<br><small class="muted">válido até ${esc(data(i.validade))}</small>` : ""}${i.vitalicio ? "<br><small class=\"muted\">sessões ilimitadas, sem validade</small>" : ""}<div class="bar" aria-hidden="true"><i style="width:${i.vitalicio ? 0 : i.sessoes ? Math.min(100, (i.feitas / i.sessoes) * 100) : 0}%"></i></div></td><td class="n">${i.vitalicio ? `${i.feitas} · vitalício` : `${i.feitas} de ${i.sessoes}`}</td><td>${i.proxima ? esc(data(i.proxima) + " às " + i.proxima.slice(11, 16)) : "—"}</td></tr>`).join("")}
      </tbody></table>
      ${j.parcelas.length ? `<h2>Parcelas</h2><table class="rs-t"><thead><tr><th>Parcela</th><th>Vencimento</th><th>Forma</th><th class="n">Valor</th><th>Situação</th></tr></thead><tbody>
      ${j.parcelas.map((p) => `<tr><td>${esc(p.parcela)}</td><td>${esc(data(p.vencimento))}</td><td>${esc(FORMAS[p.forma] || "—")}</td><td class="n">${brl(p.valor)}</td><td>${p.pago ? `<span class="tag ok">Pago${p.pagoEm ? " " + esc(data(p.pagoEm)) : ""}</span>` : p.vencimento && p.vencimento < hoje ? '<span class="tag ve">Vencido</span>' : '<span class="tag ab">A vencer</span>'}</td></tr>`).join("")}
      </tbody></table>` : ""}
      <p class="muted" style="font-size:.85rem">Contrato: ${j.contratoAssinado ? "assinado" : "aguardando assinatura"}. Dúvidas? Fale com a clínica${j.telefone ? " pelo " + esc(j.telefone) : ""}.</p>
      <button type="button" class="btn" id="imprimir" style="align-self:flex-start">Imprimir ou salvar em PDF</button>`;
    $("#imprimir").onclick = () => window.print();
    $("#conteudo").hidden = false;
    $("#conteudo").style.cssText = "display:flex;flex-direction:column;gap:12px";
  })();
})();
