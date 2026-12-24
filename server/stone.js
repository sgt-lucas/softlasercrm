// Stone: API de Conciliação, com a chave do próprio cliente Stone (criada pelo titular no Portal Stone,
// em Perfil > Chaves de Autenticação > "API de Conciliação Stone"). Não precisa de parceria nem de consentimento.
// O arquivo de um dia fica pronto no dia seguinte (D+1), a partir das 5h, e traz as vendas de cartão,
// Pix e link de pagamento. Não avisa na hora: serve para conferir as parcelas no dia seguinte.
// Documentação: https://conciliacao.stone.com.br/reference/overview-da-api-cliente-stone
import zlib from 'node:zlib';
import { DOMParser } from '@xmldom/xmldom';

export class ErroStone extends Error {}

export function criarStoneConciliacao({ chave, base = 'https://conciliation.stone.com.br' }) {
  const auth = 'Basic ' + Buffer.from(`${chave}:`).toString('base64');
  return {
    // Baixa o arquivo de um dia (data AAAA-MM-DD). Devolve o XML, ou null quando a Stone não tem arquivo.
    async arquivo({ stoneCode, paymentProfileId, poiType, data }) {
      const ref = String(data).replace(/-/g, '');
      const url = paymentProfileId
        ? `${base}/v2/merchant/conciliation-file?${new URLSearchParams({ paymentProfileId, poiType: String(poiType || ''), referenceDate: ref, layout: '2.5' })}`
        : `${base}/v2/merchant/${encodeURIComponent(stoneCode)}/conciliation-file/${ref}?layout=2.2`;
      let r;
      try {
        r = await fetch(url, { headers: { Authorization: auth, 'Accept-Encoding': 'gzip', 'x-user-type': 'client' }, signal: AbortSignal.timeout(70000) });
      } catch (e) {
        throw new ErroStone(`Não foi possível falar com a Stone (${e?.name === 'TimeoutError' ? 'demorou demais' : 'sem conexão'}).`);
      }
      const buf = Buffer.from(await r.arrayBuffer());
      if (!r.ok) {
        if (r.status === 401) throw Object.assign(new ErroStone('A Stone recusou a chave da Conciliação. Confira a chave em Configurações > Integrações > Pagamentos.'), { status: 401 });
        if (r.status === 403) throw Object.assign(new ErroStone(`Nenhuma chave salva vale para ${paymentProfileId ? 'esse PaymentProfileId' : `o StoneCode ${stoneCode}`}. Confira o número ou crie no Portal Stone uma chave com esse StoneCode selecionado e adicione aqui.`), { status: 403 });
        if (r.status === 404) return null;
        throw Object.assign(new ErroStone(`A Stone respondeu com erro ${r.status}. Tente de novo mais tarde.`), { status: r.status });
      }
      const bruto = buf[0] === 0x1f && buf[1] === 0x8b ? zlib.gunzipSync(buf) : buf;
      return bruto.toString('utf8');
    },
  };
}

// ---------- Leitura do arquivo (XML <Conciliation>) ----------
const nomeDe = (n) => n.localName || String(n.nodeName || '').split(':').pop();
const filhos = (el, nome) => (el ? Array.from(el.childNodes || []).filter((n) => n.nodeType === 1 && nomeDe(n) === nome) : []);
const filho = (el, nome) => filhos(el, nome)[0] || null;
const txt = (el, nome) => (filho(el, nome)?.textContent || '').trim();
const num = (s) => {
  const t = String(s ?? '').trim();
  if (!t) return NaN;
  return Number(t.includes(',') && !t.includes('.') ? t.replace(',', '.') : t);
};
const arred = (n) => Math.round(n * 100) / 100;
// Datas da Stone chegam como 2026-04-06T10:11:12 ou 20260406101112.
function dataDe(s) {
  const t = String(s || '').trim();
  let m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = t.match(/^(\d{4})(\d{2})(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : '';
}
function formaDe(tr) {
  const pm = txt(tr, 'PaymentMethod');
  if (/pix/i.test(pm)) return 'pix';
  if (/slip|boleto/i.test(pm)) return 'boleto';
  if (/debit/i.test(pm)) return 'debito';
  if (/credit/i.test(pm)) return 'credito';
  return 'cartao';
}
const ROTULO = { pix: 'Pix', boleto: 'Boleto', debito: 'Débito', credito: 'Crédito', cartao: 'Cartão' };

// Devolve as vendas capturadas no dia do arquivo: { fitid, data, valor, liquido, taxa, forma, parcelas, memo }.
export function lerConciliacaoStone(xml) {
  const doc = new DOMParser({ onError: () => {} }).parseFromString(String(xml || ''), 'text/xml');
  const raiz = doc?.documentElement;
  if (!raiz || nomeDe(raiz) !== 'Conciliation') throw new ErroStone('O arquivo da Stone veio num formato que o sistema não reconhece.');
  const header = filho(raiz, 'Header');
  const referencia = dataDe(txt(header, 'ReferenceDate'));
  const out = [];
  for (const tr of filhos(filho(raiz, 'FinancialTransactions'), 'Transaction')) {
    const id = txt(tr, 'AcquirerTransactionKey') || txt(tr, 'ChargeId') || txt(tr, 'InitiatorTransactionKey');
    const data = dataDe(txt(tr, 'CaptureLocalDateTime')) || dataDe(txt(tr, 'AuthorizationDateTime'));
    const capturas = num(txt(filho(tr, 'Events'), 'Captures'));
    // O arquivo também traz vendas antigas que tiveram outro evento no dia (parcela paga, cancelamento).
    // Só entram as vendas capturadas no dia do arquivo.
    if (Number.isFinite(capturas) ? capturas <= 0 : referencia && data && data !== referencia) continue;
    let valor = num(txt(tr, 'CapturedAmount'));
    if (!Number.isFinite(valor)) valor = num(txt(tr, 'AuthorizedAmount'));
    if (!id || !data || !(valor > 0)) continue;
    const parcelasStone = filhos(filho(tr, 'Installments'), 'Installment');
    const liq = parcelasStone.reduce((s, p) => s + (num(txt(p, 'NetAmount')) || 0), 0);
    const forma = formaDe(tr);
    const parcelas = Math.max(1, num(txt(tr, 'NumberOfInstallments')) || parcelasStone.length || 1);
    const cancelado = num(txt(tr, 'CanceledAmount')) || 0;
    const pagador = txt(filho(tr, 'Payer'), 'Name');
    out.push({
      fitid: `stone_${id}`,
      data,
      valor: arred(valor),
      ...(liq > 0 ? { liquido: arred(liq), taxa: arred(valor - liq) } : {}),
      forma,
      parcelas,
      ...(cancelado > 0 ? { cancelado: arred(cancelado) } : {}),
      memo: `Stone · ${ROTULO[forma]}${parcelas > 1 ? ` ${parcelas}x` : ''}${pagador ? ` · ${pagador}` : ''}${cancelado > 0 ? ' · cancelada' : ''}`.slice(0, 120),
    });
  }
  return { referencia, transacoes: out };
}
