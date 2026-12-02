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
    const aberto = j.parcelas.filter((p) => !p.pago).reduce((s, p) => s + p.valor, 0);
    $("#conteudo").innerHTML = `
      <p style="margin:0">Olá${j.cliente ? ", " + esc(j.cliente) : ""}! Este é o resumo da sua compra de ${esc(data(j.data))}.${j.status === "cancelada" ? ' <span class="tag ve">Venda cancelada</span>' : ""}</p>
      <h2>Seus tratamentos</h2>
      <table class="rs-t"><thead><tr><th>Item</th><th class="n">Sessões</th><th>Próxima</th></tr></thead><tbody>
      ${j.itens.map((i) => `<tr><td><b>${esc(i.nome)}</b>${i.cancelado ? ' <span class="tag ve">cancelado</span>' : ""}${i.validade ? `<br><small class="muted">válido até ${esc(data(i.validade))}</small>` : ""}<div class="bar" aria-hidden="true"><i style="width:${i.sessoes ? Math.min(100, (i.feitas / i.sessoes) * 100) : 0}%"></i></div></td><td class="n">${i.feitas} de ${i.sessoes}</td><td>${i.proxima ? esc(data(i.proxima) + " às " + i.proxima.slice(11, 16)) : "—"}</td></tr>`).join("")}
      </tbody></table>
      <div class="rs-tot"><span>Subtotal ${brl(j.subtotal)}</span>${j.desconto ? `<span>Desconto ${brl(j.desconto)}</span>` : ""}<b>Total ${brl(j.total)}</b></div>
      ${j.parcelas.length ? `<h2>Pagamentos</h2><table class="rs-t"><thead><tr><th>Parcela</th><th>Vencimento</th><th>Forma</th><th class="n">Valor</th><th>Situação</th></tr></thead><tbody>
      ${j.parcelas.map((p) => `<tr><td>${esc(p.parcela)}</td><td>${esc(data(p.vencimento))}</td><td>${esc(FORMAS[p.forma] || "—")}</td><td class="n">${brl(p.valor)}</td><td>${p.pago ? `<span class="tag ok">Pago${p.pagoEm ? " " + esc(data(p.pagoEm)) : ""}</span>` : p.vencimento && p.vencimento < hoje ? '<span class="tag ve">Vencido</span>' : '<span class="tag ab">A vencer</span>'}</td></tr>`).join("")}
      </tbody></table><div class="rs-tot"><span>Pago ${brl(pago)}</span><span>Em aberto ${brl(aberto)}</span></div>` : ""}
      <p class="muted" style="font-size:.85rem">Contrato: ${j.contratoAssinado ? "assinado" : "aguardando assinatura"}. Dúvidas? Fale com a clínica${j.telefone ? " pelo " + esc(j.telefone) : ""}.</p>`;
    $("#conteudo").hidden = false;
    $("#conteudo").style.cssText = "display:flex;flex-direction:column;gap:12px";
  })();
})();
