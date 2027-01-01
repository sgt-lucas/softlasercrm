// Integração com a Meta (Instagram e Facebook):
// 1) Leads dos anúncios de formulário entram sozinhos em Leads e orçamentos (webhook "leadgen").
// 2) Quando um lead que veio de anúncio compra, o sistema avisa a Meta (API de Conversões para CRM),
//    para os anúncios aprenderem quem realmente compra. Só vai o evento de compra e o valor, com telefone
//    e e-mail cifrados (SHA-256) — nada de dado de saúde.
import crypto from 'node:crypto';
import { papelDoUsuario } from './permissions.js';
import { urlBase } from './routes/integracoes.js';
import { agoraLocal } from './agenda.js';

const GRAPH = 'https://graph.facebook.com';
const sha = (t) => crypto.createHash('sha256').update(String(t)).digest('hex');
const soDig = (s) => String(s || '').replace(/\D/g, '');
const telE164 = (t) => { const d = soDig(t); if (!d) return ''; return d.length <= 11 ? `55${d}` : d; };
const telBR = (t) => { let d = soDig(t); if (d.startsWith('55') && d.length >= 12) d = d.slice(2); return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : d.length === 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : String(t || ''); };

// field_data da Meta → campos do lead.
export function leadDaMeta(j, origem) {
  const campos = Object.fromEntries((j.field_data || []).map((f) => [String(f.name || '').toLowerCase(), (f.values || []).join(', ')]));
  const nome = campos.full_name || campos.nome_completo || campos.nome || [campos.first_name, campos.last_name].filter(Boolean).join(' ') || 'Lead do anúncio';
  const tel = campos.phone_number || campos.telefone || campos.whatsapp || campos.celular || '';
  const email = campos.email || '';
  const conhecidos = new Set(['full_name', 'nome_completo', 'nome', 'first_name', 'last_name', 'phone_number', 'telefone', 'whatsapp', 'celular', 'email']);
  const extras = Object.entries(campos).filter(([k]) => !conhecidos.has(k)).map(([k, v]) => `${k.replace(/_/g, ' ')}: ${v}`);
  const hoje = agoraLocal().data;
  return {
    nome: String(nome).slice(0, 120), tel: telBR(tel).slice(0, 30), email: String(email).slice(0, 120).toLowerCase(),
    origem: origem || 'Anúncio Instagram/Facebook', etapa: 'novo', proximoContato: hoje, interesse: [], temperatura: 'quente',
    campanha: String(j.campaign_name || '').slice(0, 120), anuncio: String(j.ad_name || '').slice(0, 120),
    metaLeadId: String(j.id || ''), metaFormId: String(j.form_id || ''),
    obs: extras.join('\n').slice(0, 2000), historico: [], criadoEm: new Date().toISOString(),
  };
}

export default async function rotasMeta(app, { db, cfg, store, segredos, avisos }) {
  const versao = () => cfg.metaGraph || 'v23.0';
  const conf = () => store.config().meta || {};
  const soAdmin = async (req, reply) => {
    if (papelDoUsuario(req.usuario, store.config()) !== 'admin') return reply.code(403).send({ erro: 'Só a administração.', codigo: 'permissao' });
  };
  const SISTEMA = { id: 'sistema', nome: 'Anúncio (Meta)' };

  async function verifyToken() {
    let v = await segredos.ler('META_VERIFY');
    if (!v) { v = crypto.randomBytes(18).toString('base64url'); await segredos.gravar('META_VERIFY', v); }
    return v;
  }

  // ---------- configuração ----------
  app.get('/api/admin/meta', { preHandler: soAdmin }, async (req) => ({
    ...conf(),
    webhook: `${urlBase(req, cfg)}/api/webhooks/meta`,
    verifyToken: await verifyToken(),
    appSecret: await segredos.resumo('META_APP_SECRET'),
    pageToken: await segredos.resumo('META_PAGE_TOKEN'),
    capiToken: await segredos.resumo('META_CAPI_TOKEN'),
  }));
  app.post('/api/admin/meta', { preHandler: soAdmin }, async (req, reply) => {
    const b = req.body || {};
    for (const [campo, nome] of [['appSecret', 'META_APP_SECRET'], ['pageToken', 'META_PAGE_TOKEN'], ['capiToken', 'META_CAPI_TOKEN']]) {
      if (b[campo] === undefined) continue;
      const v = String(b[campo] || '').trim();
      if (v && !/^[A-Za-z0-9_|-]{16,600}$/.test(v)) return reply.code(400).send({ erro: 'Chave inválida. Copie de novo do painel da Meta.' });
      await segredos.gravar(nome, v, req.usuario);
    }
    const datasetId = soDig(b.datasetId).slice(0, 30);
    const meta = { leads: !!b.leads, capi: !!b.capi, datasetId, origem: String(b.origem || '').trim().slice(0, 60) };
    await store.gravar('config', 'clinica', (a) => ({ ...(a || {}), meta }), { usuario: req.usuario, ip: req.ip, acao: 'configurou a integração com a Meta' });
    return { ok: true };
  });

  // ---------- webhook ----------
  app.get('/api/webhooks/meta', async (req, reply) => {
    const q = req.query || {};
    if (q['hub.mode'] === 'subscribe' && q['hub.verify_token'] && q['hub.verify_token'] === await verifyToken()) {
      return reply.type('text/plain').send(String(q['hub.challenge'] || ''));
    }
    return reply.code(403).send('');
  });

  async function buscarLead(leadgenId) {
    const tokenPagina = await segredos.ler('META_PAGE_TOKEN');
    if (!tokenPagina) throw new Error('falta o token da página');
    const u = `${GRAPH}/${versao()}/${encodeURIComponent(leadgenId)}?fields=id,created_time,field_data,ad_id,ad_name,campaign_id,campaign_name,form_id&access_token=${encodeURIComponent(tokenPagina)}`;
    const r = await fetch(u, { signal: AbortSignal.timeout(10000) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error?.message || `Meta respondeu ${r.status}`);
    return j;
  }

  app.post('/api/webhooks/meta', { config: { rateLimit: { max: 120, timeWindow: '1 minute' } } }, async (req, reply) => {
    const segredo = await segredos.ler('META_APP_SECRET');
    const assinatura = String(req.headers['x-hub-signature-256'] || '');
    const esperado = segredo ? `sha256=${crypto.createHmac('sha256', segredo).update(req.corpoBruto || '').digest('hex')}` : '';
    const valido = !!segredo && assinatura.length === esperado.length && crypto.timingSafeEqual(Buffer.from(assinatura), Buffer.from(esperado));
    const resultados = [];
    if (valido && conf().leads) {
      for (const e of req.body?.entry || []) {
        for (const ch of e.changes || []) {
          if (ch.field !== 'leadgen' || !ch.value?.leadgen_id) continue;
          const lid = String(ch.value.leadgen_id).replace(/\D/g, '');
          if (!lid) continue;
          try {
            const j = await buscarLead(lid);
            const lead = leadDaMeta(j, conf().origem);
            let novo = false;
            await store.gravar('leads', `meta_${lid}`, (a) => { if (a) return a; novo = true; return lead; }, { usuario: SISTEMA, ip: req.ip, acao: 'lead do anúncio' });
            if (novo) await avisos.notificar({ papeis: ['admin', 'gerente', 'vendas'] }, { titulo: 'Novo lead do anúncio', corpo: `${lead.nome}${lead.campanha ? ` · ${lead.campanha}` : ''}`, url: '/sistema#comercial', tag: 'lead', item: { tipo: 'lead', id: `meta_${lid}` } });
            resultados.push(novo ? `lead ${lid} criado` : `lead ${lid} já existia`);
          } catch (err) { resultados.push(`lead ${lid}: ${err.message}`); }
        }
      }
    }
    await db.query('insert into webhook_eventos (provedor, valido, resultado, payload) values ($1,$2,$3,$4::jsonb)',
      ['meta', valido, valido ? (resultados.join('; ') || 'sem leads') : 'assinatura inválida', JSON.stringify(req.body || {}).slice(0, 20000)]).catch(() => {});
    if (!valido) return reply.code(401).send({ erro: 'assinatura inválida' });
    return { ok: true };
  });

  // ---------- API de Conversões: compra de lead que veio de anúncio ----------
  async function enviarCompra(vendaId, venda) {
    const c = conf();
    const tokenCapi = await segredos.ler('META_CAPI_TOKEN');
    if (!c.capi || !c.datasetId || !tokenCapi || !venda.clienteId) return;
    const cliente = await store.obter('clientes', venda.clienteId);
    let lead = cliente?.leadId ? await store.obter('leads', cliente.leadId) : null;
    if (!lead?.metaLeadId) {
      const { rows } = await db.query("select data from docs where col = 'leads' and data->>'clienteId' = $1 and coalesce(data->>'metaLeadId','') <> '' limit 1", [venda.clienteId]);
      lead = rows[0]?.data || null;
    }
    if (!lead?.metaLeadId) return; // só compras de quem veio de anúncio
    const ud = { lead_id: Number(lead.metaLeadId) || lead.metaLeadId };
    const tel = telE164(cliente?.tel || lead.tel);
    if (tel) ud.ph = [sha(tel)];
    const em = String(cliente?.email || lead.email || '').trim().toLowerCase();
    if (em) ud.em = [sha(em)];
    const corpo = { data: [{ event_name: 'Purchase', event_time: Math.floor(Date.now() / 1000), action_source: 'system_generated', event_id: `venda_${vendaId}`, user_data: ud, custom_data: { currency: 'BRL', value: Number(venda.total) || 0, event_source: 'crm', lead_event_source: 'Soft Laser CRM' } }] };
    const r = await fetch(`${GRAPH}/${versao()}/${c.datasetId}/events?access_token=${encodeURIComponent(tokenCapi)}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo), signal: AbortSignal.timeout(10000),
    });
    const j = await r.json().catch(() => ({}));
    await store.registrar({ usuario: SISTEMA, acao: r.ok ? 'enviou a compra para a Meta' : `Meta recusou a compra: ${String(j.error?.message || r.status).slice(0, 200)}`, col: 'vendas', id: vendaId });
  }
  store.aoGravar(async ({ col, id, antigo, novo }) => {
    if (col === 'vendas' && novo && !antigo) await enviarCompra(id, novo);
  });
}
