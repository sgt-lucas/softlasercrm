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
    });
    let j = {};
    try { j = await r.json(); } catch { /* sem corpo */ }
    if (!r.ok) {
      const det = j.cause?.[0]?.description || j.message || j.error || `erro ${r.status}`;
      if (r.status === 401) throw new ErroMP('O Mercado Pago recusou a credencial (Access Token). Confira em Configurações > Integrações.');
      throw Object.assign(new ErroMP(`Mercado Pago: ${det}`), { status: r.status });
    }
    return j;
  }
  return {
    criarPreferencia: (dados) => chamar('POST', '/checkout/preferences', dados),
    criarPagamento: (dados, idem) => chamar('POST', '/v1/payments', dados, idem),
    pagamento: (id) => chamar('GET', `/v1/payments/${encodeURIComponent(id)}`),
    buscarPorReferencia: (ref) => chamar('GET', `/v1/payments/search?external_reference=${encodeURIComponent(ref)}&sort=date_created&criteria=desc&limit=20`),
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
