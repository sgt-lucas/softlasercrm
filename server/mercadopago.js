// Mercado Pago: link de pagamento (Pix, boleto ou cartão), Pix copia e cola, cobrança recorrente
// no cartão (assinatura) e confirmação dos pagamentos (aviso automático + conferência periódica).
// Documentação: https://www.mercadopago.com.br/developers/pt/reference
import crypto from 'node:crypto';

export class ErroMP extends Error {}

export function criarMP({ token, base = 'https://api.mercadopago.com' }) {
  async function chamar(metodo, caminho, corpo, idem) {
    const r = await fetch(base + caminho, {
      method: metodo,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        ...(idem ? { 'X-Idempotency-Key': idem } : {}),
      },
      body: corpo ? JSON.stringify(corpo) : undefined,
      signal: AbortSignal.timeout(20000),
    }).catch(() => { throw new ErroMP('O Mercado Pago não respondeu. Tente de novo em instantes.'); });
    let j = {};
    try { j = await r.json(); } catch { /* sem corpo */ }
    if (!r.ok) {
      const det = j.cause?.[0]?.description || j.message || j.error || `erro ${r.status}`;
      if (r.status === 401) throw Object.assign(new ErroMP('O Mercado Pago recusou a credencial (Access Token). Confira em Configurações > Integrações.'), { status: 401 });
      throw Object.assign(new ErroMP(`Mercado Pago: ${det}`), { status: r.status });
    }
    return j;
  }
  return {
    criarPreferencia: (dados) => chamar('POST', '/checkout/preferences', dados),
    criarPagamento: (dados, idem) => chamar('POST', '/v1/payments', dados, idem),
    pagamento: (id) => chamar('GET', `/v1/payments/${encodeURIComponent(id)}`),
    async buscarPorReferencia(ref) {
      const j = await chamar('GET', `/v1/payments/search?external_reference=${encodeURIComponent(ref)}&sort=date_created&criteria=desc&limit=20`);
      // Sem a lista não dá para dizer "não foi pago" (ex.: página de manutenção no lugar da resposta).
      if (!Array.isArray(j.results)) throw new ErroMP('O Mercado Pago respondeu sem os dados. Tente de novo em instantes.');
      return j;
    },
    criarAssinatura: (dados) => chamar('POST', '/preapproval', dados),
    assinatura: (id) => chamar('GET', `/preapproval/${encodeURIComponent(id)}`),
    cancelarAssinatura: (id) => chamar('PUT', `/preapproval/${encodeURIComponent(id)}`, { status: 'cancelled' }),
    pagamentoAutorizado: (id) => chamar('GET', `/authorized_payments/${encodeURIComponent(id)}`),
    eu: () => chamar('GET', '/users/me'),
  };
}

// Confere a assinatura do aviso (cabeçalho x-signature: "ts=...,v1=...").
// Modelo oficial: "id:<data.id>;request-id:<x-request-id>;ts:<ts>;" com HMAC-SHA256 da chave secreta.
export function avisoAutentico(segredo, headers, dataId) {
  const partes = Object.fromEntries(String(headers['x-signature'] || '').split(',').map((p) => p.trim().split('=')));
  if (!partes.ts || !partes.v1) return false;
  let manifesto = '';
  if (dataId) manifesto += `id:${/^[a-z0-9]+$/i.test(dataId) ? String(dataId).toLowerCase() : dataId};`;
  if (headers['x-request-id']) manifesto += `request-id:${headers['x-request-id']};`;
  manifesto += `ts:${partes.ts};`;
  const esperado = crypto.createHmac('sha256', segredo).update(manifesto).digest('hex');
  return esperado.length === partes.v1.length && crypto.timingSafeEqual(Buffer.from(esperado), Buffer.from(partes.v1));
}

// Endereço de aviso que vai em cada cobrança criada pelo sistema. "source_news=webhooks" pede ao Mercado
// Pago só os avisos assinados; sem isso ele manda também o formato antigo (IPN), que não dá para conferir.
export const urlAviso = (base) => `${base}/api/webhooks/mercadopago?source_news=webhooks`;

// Formato antigo (IPN): "?topic=payment&id=123", sem data.id na URL. Pela documentação ele também traz o
// cabeçalho x-signature, mas a chave secreta NÃO serve para conferir, então nunca passaria em avisoAutentico.
export const avisoFormatoAntigo = (q, b) => !q?.['data.id'] && !!(q?.topic || (b?.topic && b?.resource));

// Texto de fora (tipo do aviso) que entra no registro: só letras, números, ponto, traço e sublinhado.
export const rotulo = (s) => String(s || '').replace(/[^\w.-]/g, '').slice(0, 40) || 'sem tipo';

// Formato de um aviso já guardado, para a lista do painel dizer o que chegou (vale também para os antigos).
// O aviso assinado sempre traz "type" no corpo; o antigo (IPN) traz "topic" e "resource", ou corpo vazio.
export function formatoGuardado({ tipo, topico }) {
  if (tipo) return `formato novo, ${rotulo(tipo)}`;
  return topico ? `formato antigo, ${rotulo(topico)}` : 'sem conteúdo';
}

// Por que o aviso foi recusado, em palavras que ajudam a achar o problema (sem mostrar chave nem assinatura).
export function motivoRecusa(headers, dataId, tipo) {
  const qual = `aviso de ${rotulo(tipo)}`;
  if (!headers['x-signature']) return `recusado: veio sem assinatura (${qual})`;
  if (!dataId) return `recusado: a assinatura não confere e veio sem data.id na URL. Se foi o teste do painel do Mercado Pago, confira a assinatura secreta (${qual})`;
  return `recusado: a assinatura não confere. Se o aviso é mesmo do Mercado Pago, a assinatura secreta salva aqui está diferente da do painel dele (${qual})`;
}

const soDigitos = (s) => String(s || '').replace(/\D/g, '');

// Dados do pagador a partir da ficha da cliente (ou do responsável, se menor).
export function pagador(cliente = {}) {
  const r = cliente.resp?.nome && cliente.resp?.cpf ? cliente.resp : null;
  const nome = String(r?.nome || cliente.nome || '').trim();
  const [first, ...resto] = nome.split(/\s+/);
  const cpf = soDigitos(r?.cpf || cliente.cpf);
  const out = { first_name: first || undefined, last_name: resto.join(' ') || undefined };
  if (cliente.email) out.email = String(cliente.email).trim();
  if (cpf.length === 11) out.identification = { type: 'CPF', number: cpf };
  return out;
}
