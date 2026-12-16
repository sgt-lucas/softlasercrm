// Anúncios x vendas (dezembro/2026, pedido do Lucas): quanto foi investido em cada mídia no mês e quanto isso
// virou de leads, clientes novas e vendas. O investimento é lançado à mão (Google, panfleto, parceria...) ou,
// para os anúncios da Meta (Instagram/Facebook), importado da conta de anúncios (só leitura: o sistema
// nunca cria, pausa nem muda anúncio). Os números de leads e vendas são calculados na tela, com os dados do CRM.
import { papelDoUsuario, pode } from './permissions.js';

const MES_OK = /^\d{4}-(0[1-9]|1[0-2])$/;
const CONTA_OK = /^(act_)?\d{5,25}$/;
const txt = (v, max) => String(v ?? '').replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, max);
const arred = (n) => Math.round(Number(n || 0) * 100) / 100;
export const idInvest = (mes, midia) => `${mes}_${String(midia).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase()}`.slice(0, 80);
const fimDoMes = (m) => { const [a, n] = m.split('-').map(Number); return `${m}-${String(new Date(Date.UTC(a, n, 0)).getUTCDate()).padStart(2, '0')}`; };

export default async function rotasAnuncios(app, ctx) {
  const { store, segredos, cfg } = ctx;
  const papelDe = (req) => papelDoUsuario(req.usuario, store.config());
  const gerir = (req) => { const p = papelDe(req); return p === 'admin' || pode(p, 'financeiro', store.config()); };
  const conf = () => store.config().anuncios || {};
  const GRAPH = () => cfg.graphBase || 'https://graph.facebook.com';
  const versao = () => cfg.metaGraph || 'v23.0';

  app.get('/api/anuncios/config', async (req, reply) => {
    if (!gerir(req)) return reply.code(403).send({ erro: 'Só a administração ou o financeiro.', codigo: 'permissao' });
    const c = conf();
    return { metaConta: c.metaConta || '', metaMidia: c.metaMidia || '', token: await segredos.resumo('META_ADS_TOKEN'), podeConfigurar: papelDe(req) === 'admin' };
  });
  app.post('/api/anuncios/config', async (req, reply) => {
    if (papelDe(req) !== 'admin') return reply.code(403).send({ erro: 'Só a administração liga a conta de anúncios.', codigo: 'permissao' });
    const b = req.body || {};
    const conta = txt(b.metaConta, 40).replace(/\s/g, '');
    if (conta && !CONTA_OK.test(conta)) return reply.code(400).send({ erro: 'Número da conta de anúncios inválido (só números, como aparece no Gerenciador de Anúncios).' });
    if (b.token !== undefined && b.token !== '') {
      const t = String(b.token);
      if (t.length > 600 || /\s/.test(t)) return reply.code(400).send({ erro: 'Token inválido.' });
      await segredos.gravar('META_ADS_TOKEN', t, req.usuario);
    }
    await store.gravar('config', 'clinica', (a) => ({ ...(a || {}), anuncios: { metaConta: conta.replace(/^act_/, ''), metaMidia: txt(b.metaMidia, 80) } }), { usuario: req.usuario, ip: req.ip, acao: 'configurou a conta de anúncios da Meta' });
    return { ok: true };
  });

  // Importa o gasto do mês por campanha (Insights da Meta, só leitura) e grava como investimento da mídia escolhida.
  app.post('/api/anuncios/meta/importar', { config: { rateLimit: { max: 6, timeWindow: '1 minute' } } }, async (req, reply) => {
    if (!gerir(req)) return reply.code(403).send({ erro: 'Só a administração ou o financeiro.', codigo: 'permissao' });
    const mes = String(req.body?.mes || '');
    if (!MES_OK.test(mes)) return reply.code(400).send({ erro: 'Mês inválido.' });
    const c = conf(); const tk = await segredos.ler('META_ADS_TOKEN');
    if (!c.metaConta || !tk) return reply.code(409).send({ erro: 'Ligue antes a conta de anúncios da Meta (número da conta e token), em Anúncios x vendas > Conta de anúncios.' });
    const midia = c.metaMidia || 'Instagram/Facebook (anúncios)';
    const url = new URL(`${GRAPH()}/${versao()}/act_${encodeURIComponent(c.metaConta)}/insights`);
    url.searchParams.set('level', 'campaign');
    url.searchParams.set('fields', 'campaign_name,spend,impressions,clicks');
    url.searchParams.set('time_range', JSON.stringify({ since: `${mes}-01`, until: fimDoMes(mes) }));
    url.searchParams.set('limit', '500');
    let j;
    try {
      const r = await fetch(url, { headers: { Authorization: `Bearer ${tk}` }, signal: AbortSignal.timeout(20000) });
      j = await r.json().catch(() => ({}));
      if (!r.ok) {
        const code = j?.error?.code;
        return reply.code(502).send({ erro: code === 190 ? 'A Meta recusou o token (vencido ou sem permissão). Gere um novo token com a permissão ads_read.' : code === 200 || code === 10 ? 'O token não tem permissão para ler esta conta de anúncios (precisa de ads_read).' : `A Meta não respondeu como esperado (${String(j?.error?.message || r.status).slice(0, 120)}).` });
      }
    } catch { return reply.code(502).send({ erro: 'Não foi possível falar com a Meta agora. Tente de novo em instantes.' }); }
    const campanhas = (j.data || []).map((x) => ({ nome: txt(x.campaign_name, 120), valor: arred(x.spend), impressoes: Math.round(+x.impressions || 0), cliques: Math.round(+x.clicks || 0) })).filter((x) => x.valor > 0).sort((a, b) => b.valor - a.valor);
    const total = arred(campanhas.reduce((s, x) => s + x.valor, 0));
    const id = idInvest(mes, midia);
    await store.gravar('investimentosMidia', id, (a) => ({ ...(a || {}), mes, midia, valor: total, fonte: 'meta', campanhas, atualizadoEm: new Date().toISOString(), atualizadoPor: req.usuario.nome || '' }), { usuario: req.usuario, ip: req.ip, acao: `importou o gasto da Meta de ${mes}` });
    return { ok: true, total, campanhas: campanhas.length, midia };
  });
}
