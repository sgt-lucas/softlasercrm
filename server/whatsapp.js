// WhatsApp Cloud API oficial da Meta: enviar mensagens e ler os avisos (webhook) de mensagens recebidas.
// Documentação: developers.facebook.com/docs/whatsapp/cloud-api
import crypto from 'node:crypto';

const GRAPH = 'https://graph.facebook.com';
export const soDig = (s) => String(s || '').replace(/\D/g, '');

// Chave para achar a mesma pessoa por telefone: DDD + 8 últimos dígitos.
// O WhatsApp do Brasil às vezes manda o número sem o 9 da frente (55 61 9999-8888).
export function chaveTel(t) {
  let d = soDig(t);
  if (d.startsWith('55') && d.length >= 12) d = d.slice(2);
  if (d.length < 10) return '';
  return d.slice(0, 2) + d.slice(-8);
}

// Telefone para mostrar: (61) 99999-8888.
export function telBR(t) {
  let d = soDig(t);
  if (d.startsWith('55') && d.length >= 12) d = d.slice(2);
  if (d.length === 10) d = `${d.slice(0, 2)}9${d.slice(2)}`; // celular sem o 9
  return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : d;
}

// Confere a assinatura do aviso da Meta (X-Hub-Signature-256) com a chave secreta do app.
export function assinaturaValida(segredo, corpoBruto, cabecalho) {
  if (!segredo) return false;
  const esperado = `sha256=${crypto.createHmac('sha256', segredo).update(corpoBruto || '').digest('hex')}`;
  const veio = String(cabecalho || '');
  return veio.length === esperado.length && crypto.timingSafeEqual(Buffer.from(veio), Buffer.from(esperado));
}

// Lê o aviso da Meta e devolve as mensagens recebidas, já simplificadas.
// Tipos tratados: texto, resposta de botão e de lista. Áudio, foto etc. chegam como "outro".
export function mensagensDoAviso(corpo) {
  const out = [];
  for (const e of corpo?.entry || []) {
    for (const ch of e.changes || []) {
      if (ch.field !== 'messages') continue;
      const v = ch.value || {};
      const nomes = Object.fromEntries((v.contacts || []).map((c) => [soDig(c.wa_id), String(c.profile?.name || '').slice(0, 80)]));
      for (const m of v.messages || []) {
        const de = soDig(m.from);
        if (!de || !m.id) continue;
        let texto = ''; let tipo = m.type;
        if (m.type === 'text') texto = m.text?.body || '';
        else if (m.type === 'button') { texto = m.button?.text || ''; tipo = 'botao'; }
        else if (m.type === 'interactive') { texto = m.interactive?.button_reply?.title || m.interactive?.list_reply?.title || ''; tipo = 'botao'; }
        else if (m.type === 'reaction') continue;
        else tipo = 'outro';
        out.push({ de, nome: nomes[de] || '', waId: String(m.id).slice(0, 200), tipo, tipoOriginal: m.type, texto: String(texto).slice(0, 4000), em: m.timestamp ? new Date(Number(m.timestamp) * 1000).toISOString() : new Date().toISOString(), phoneNumberId: String(v.metadata?.phone_number_id || '') });
      }
    }
  }
  return out;
}

export function criarWhatsApp({ segredos, store, cfg }) {
  const versao = () => cfg.metaGraph || 'v23.0';
  const numeroId = () => String(store.config().robo?.phoneNumberId || '').replace(/\D/g, '');

  // Chamada à Graph API com o token salvo, para o próprio número (registro e conferência).
  async function graph(metodo, caminho, corpo) {
    const token = await segredos.ler('WHATSAPP_TOKEN');
    const id = numeroId();
    if (!token || !id) throw new Error('Falta salvar o token permanente e o ID do número.');
    const r = await fetch(`${GRAPH}/${versao()}/${id}${caminho}`, {
      method: metodo,
      headers: { Authorization: `Bearer ${token}`, ...(corpo ? { 'Content-Type': 'application/json' } : {}) },
      ...(corpo ? { body: JSON.stringify(corpo) } : {}),
      signal: AbortSignal.timeout(15000),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      const err = new Error(j.error?.error_user_msg || j.error?.message || `A Meta respondeu ${r.status}`);
      err.codigoMeta = j.error?.code;
      throw err;
    }
    return j;
  }

  async function chamar(corpo) {
    const token = await segredos.ler('WHATSAPP_TOKEN');
    const id = numeroId();
    if (!token || !id) throw new Error('WhatsApp não configurado (falta o token ou o ID do número).');
    const r = await fetch(`${GRAPH}/${versao()}/${id}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', ...corpo }),
      signal: AbortSignal.timeout(15000),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      const err = new Error(j.error?.message || `WhatsApp respondeu ${r.status}`);
      err.codigoMeta = j.error?.code;
      throw err;
    }
    return j;
  }

  return {
    // Registra o número na API (passo obrigatório depois de adicionar e confirmar o número na Meta).
    // O PIN de 6 dígitos vira a verificação em duas etapas do número; não é guardado no sistema.
    async registrar(pin) {
      const j = await graph('POST', '/register', { messaging_product: 'whatsapp', pin: String(pin) });
      return j.success !== false;
    },
    // Situação do número na Meta (nome aprovado, qualidade, se está conectado).
    async situacao() {
      return graph('GET', '?fields=display_phone_number,verified_name,name_status,quality_rating,code_verification_status,platform_type,throughput');
    },
    configurado: async () => !!(numeroId() && await segredos.ler('WHATSAPP_TOKEN')),
    // Texto livre: só dentro das 24 horas depois da última mensagem da cliente.
    async texto(para, texto) {
      const j = await chamar({ recipient_type: 'individual', to: soDig(para), type: 'text', text: { body: String(texto).slice(0, 4096), preview_url: true } });
      return String(j.messages?.[0]?.id || '');
    },
    // Modelo aprovado pela Meta (para iniciar conversa, ex.: lembrete da véspera).
    async modelo(para, nome, idioma, parametros = []) {
      const j = await chamar({
        to: soDig(para), type: 'template',
        template: { name: nome, language: { code: idioma || 'pt_BR' }, components: parametros.length ? [{ type: 'body', parameters: parametros.map((t) => ({ type: 'text', text: String(t).slice(0, 200) })) }] : [] },
      });
      return String(j.messages?.[0]?.id || '');
    },
    async marcarLida(waId) {
      try { await chamar({ status: 'read', message_id: waId }); } catch { /* não é importante */ }
    },
  };
}
