// Métricas do site: contador próprio, SEM dados pessoais.
// Guarda só números por dia (acessos, carrinhos, compras iniciadas, pedidos de ajuda pelo WhatsApp) e por origem (Instagram, Google, direto…).
// Não grava IP, cookie, identificador nem texto livre: o servidor só aceita nomes de uma lista fixa.
// Os pedidos (pagos e expirados) vêm da própria tabela de pedidos do site, que já existe.
import { papelDoUsuario, pode } from '../permissions.js';
import { criarSiteAoVivo, podeVer } from '../siteAoVivo.js';

export const EVENTOS = ['acesso', 'carrinho', 'checkout', 'ajuda'];
export const ORIGENS = ['instagram', 'facebook', 'google', 'google_ads', 'direto', 'outros'];
const ROBO = /bot|crawl|spider|slurp|headless|lighthouse|pagespeed|preview|monitor|curl|wget/i;
const hojeBR = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
const dataOk = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
const diaDe = (iso) => new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });

export default async function rotasMetricas(app, ctx) {
  const { db, store } = ctx;
  const lim = (max) => ({ config: { rateLimit: { max, timeWindow: '1 minute' } } });

  // Público: o site avisa "aconteceu X" (só o nome do evento e a origem, ambos de listas fixas).
  app.post('/api/publico/site/metrica', { ...lim(60), bodyLimit: 512 }, async (req, reply) => {
    const b = req.body && typeof req.body === 'object' ? req.body : {};
    if (!EVENTOS.includes(b.evento)) return reply.code(400).send({ erro: 'Evento inválido.' });
    if (ROBO.test(String(req.headers['user-agent'] || ''))) return reply.code(204).send();
    const origem = ORIGENS.includes(b.origem) ? b.origem : 'outros';
    const dia = hojeBR();
    await db.query(
      `insert into contadores (nome, valor) values ($1, 1), ($2, 1)
       on conflict (nome) do update set valor = contadores.valor + 1`,
      [`mx|${dia}|${b.evento}|total`, `mx|${dia}|${b.evento}|${origem}`],
    );
    return reply.code(204).send();
  });

  // Site ao vivo: o site avisa cada passo da visita (só na memória; ver server/siteAoVivo.js).
  const aoVivo = criarSiteAoVivo({ store, combos: async () => (ctx.promocoes?.combosVigentes ? ctx.promocoes.combosVigentes() : []) });
  app.addHook('onClose', async () => aoVivo.parar());
  app.post('/api/publico/site/passo', { ...lim(120), bodyLimit: 512 }, async (req, reply) => {
    if (ROBO.test(String(req.headers['user-agent'] || ''))) return reply.code(204).send();
    // Aviso vindo de outro site é ignorado (o navegador sempre manda a origem num POST).
    const origem = req.headers.origin;
    if (origem) { try { if (new URL(origem).host !== req.headers.host) return reply.code(204).send(); } catch { return reply.code(204).send(); } }
    if (!(await aoVivo.registrar(req.body))) return reply.code(400).send({ erro: 'Passo inválido.' });
    return reply.code(204).send();
  });
  app.get('/api/site-ao-vivo', async (req, reply) => {
    if (!podeVer(req.usuario, store.config())) return reply.code(403).send({ erro: 'Sem permissão.', codigo: 'permissao' });
    reply.header('Cache-Control', 'no-store');
    return { visitas: aoVivo.lista(), agora: Date.now() };
  });

  // Painel (CRM): quem tem Relatórios, Comercial ou Financeiro.
  app.get('/api/metricas-site', async (req, reply) => {
    const papel = papelDoUsuario(req.usuario, store.config());
    if (papel !== 'admin' && !['relatorios', 'comercial', 'financeiro'].some((m) => pode(papel, m, store.config()))) {
      return reply.code(403).send({ erro: 'Sem permissão.', codigo: 'permissao' });
    }
    const q = req.query || {};
    const ate = dataOk(q.ate) ? q.ate : hojeBR();
    let de = dataOk(q.de) ? q.de : ate.slice(0, 8) + '01';
    if (de > ate) de = ate;
    if ((Date.parse(ate) - Date.parse(de)) / 864e5 > 400) return reply.code(400).send({ erro: 'Período de no máximo 400 dias.' });

    const { rows } = await db.query(
      "select nome, valor from contadores where nome like 'mx|%' and split_part(nome, '|', 2) between $1 and $2",
      [de, ate],
    );
    const dias = {}; const origens = {};
    const tot = { acesso: 0, carrinho: 0, checkout: 0, ajuda: 0 };
    for (const r of rows) {
      const [, dia, ev, org] = r.nome.split('|'); const v = Number(r.valor);
      if (!EVENTOS.includes(ev)) continue;
      if (org === 'total') {
        (dias[dia] ||= { dia, acesso: 0, carrinho: 0, checkout: 0, ajuda: 0, pedidos: 0, pagos: 0, expirados: 0, valorPago: 0 })[ev] += v; tot[ev] += v;
      } else { (origens[org] ||= { origem: org, acesso: 0, carrinho: 0, checkout: 0, ajuda: 0 })[ev] += v; }
    }
    const ped = { criados: 0, pagos: 0, expirados: 0, aguardando: 0, valorPago: 0 };
    for (const { data: p } of await store.listar('pedidosSite')) {
      const d = p.criadoEm ? diaDe(p.criadoEm) : '';
      if (!d || d < de || d > ate) continue;
      const linha = (dias[d] ||= { dia: d, acesso: 0, carrinho: 0, checkout: 0, ajuda: 0, pedidos: 0, pagos: 0, expirados: 0, valorPago: 0 });
      ped.criados += 1; linha.pedidos += 1;
      if (p.status === 'pago') { ped.pagos += 1; linha.pagos += 1; ped.valorPago += Number(p.total) || 0; linha.valorPago += Number(p.total) || 0; }
      else if (p.status === 'expirado') { ped.expirados += 1; linha.expirados += 1; } else ped.aguardando += 1;
    }
    return {
      de, ate, totais: { ...tot, ...ped },
      dias: Object.values(dias).sort((a, b) => (a.dia < b.dia ? 1 : -1)),
      origens: Object.values(origens).sort((a, b) => b.acesso - a.acesso),
    };
  });
}
