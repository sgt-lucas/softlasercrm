// Rotas dos agentes de IA (Configurações → Agentes de IA, só administração) e das aprovações
// (botões Aprovar e Recusar das missões).
import { papelDoUsuario } from '../permissions.js';
import { AGENTES, IDS_AGENTES, segredoDe, confAgentes, baseDaClinica, limparSecoes, SECOES_PADRAO } from '../agentes.js';
import { MODELOS } from '../robo.js';
import { confSocial } from '../social.js';

const num = (v, min, max, pad) => { const n = Number(v); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : pad; };
const CHAVE_OK = /^sk-ant-[A-Za-z0-9_-]{20,300}$/;

export default async function rotasAgentes(app, ctx) {
  const { store, segredos } = ctx;
  const ag = ctx.agentes;
  const papel = (req) => papelDoUsuario(req.usuario, store.config());
  const soAdmin = async (req, reply) => { if (papel(req) !== 'admin') return reply.code(403).send({ erro: 'Só a administração.', codigo: 'permissao' }); };

  // ---------- visão geral ----------
  app.get('/api/admin/agentes', { preHandler: soAdmin }, async () => {
    const config = store.config();
    const c = confAgentes(config);
    const lista = [];
    for (const id of IDS_AGENTES) {
      const a = AGENTES[id];
      const u = await ag.uso(id);
      lista.push({
        id, nome: a.nome, resumo: a.resumo, etapa: a.etapa, sozinho: a.sozinho, aprovacao: a.aprovacao, nunca: a.nunca,
        disponivel: ['whatsapp', 'social'].includes(id), // os outros chegam nas próximas etapas do plano
        ativo: ag.ativo(id, config), teto: ag.tetoDe(id, config),
        modelo: id === 'whatsapp' ? (config.robo?.modelo || a.modelo) : c.por[id].modelo,
        ...(a.tetoFotos ? { tetoFotos: c.por[id].tetoFotos } : {}),
        uso: u,
        chavePropria: await segredos.resumo(segredoDe(id)),
      });
    }
    const pendentes = (await ag.listarAprovacoes({ status: 'pendente' })).length;
    return {
      pausaGeral: c.pausaGeral, cotacaoDolar: c.cotacaoDolar, meta: c.meta, social: confSocial(config),
      chaveGeral: await segredos.resumo('ANTHROPIC_API_KEY'),
      modelos: Object.entries(MODELOS).map(([id, m]) => ({ id, nome: m.nome })),
      agentes: lista, aprovacoesPendentes: pendentes,
    };
  });

  app.post('/api/admin/agentes', { preHandler: soAdmin }, async (req, reply) => {
    const b = req.body || {};
    // Chaves: a geral e uma por agente (opcional). Vazio mantém; "apagar" remove a chave própria.
    const chaves = [['chaveGeral', 'ANTHROPIC_API_KEY'], ...IDS_AGENTES.map((id) => [`chave_${id}`, segredoDe(id)])];
    for (const [campo, nome] of chaves) {
      const v = b[campo];
      if (v === undefined || v === '') continue;
      if (v === 'apagar' && campo !== 'chaveGeral') { await segredos.gravar(nome, '', req.usuario); continue; }
      const s = String(v).trim();
      if (!CHAVE_OK.test(s)) return reply.code(400).send({ erro: 'A chave da Anthropic começa com sk-ant-. Copie de novo do console da Anthropic.' });
      await segredos.gravar(nome, s, req.usuario);
    }
    const atual = confAgentes(store.config());
    const por = {};
    for (const id of IDS_AGENTES) {
      if (id === 'whatsapp') continue;
      const x = b.por?.[id] || {};
      const p = atual.por[id];
      por[id] = {
        ativo: id === 'social' ? (x.ativo === undefined ? p.ativo : !!x.ativo) : false, // os demais ligam na etapa de cada um
        teto: num(x.teto, 0, 100000, p.teto),
        modelo: MODELOS[x.modelo] ? x.modelo : p.modelo,
        ...(p.tetoFotos !== undefined ? { tetoFotos: num(x.tetoFotos, 0, 100000, p.tetoFotos) } : {}),
      };
    }
    const agentes = {
      pausaGeral: b.pausaGeral === undefined ? atual.pausaGeral : !!b.pausaGeral,
      cotacaoDolar: num(b.cotacaoDolar, 1, 20, atual.cotacaoDolar),
      meta: { teto: num(b.meta?.teto, 0, 100000, atual.meta.teto), custoLembreteUSD: num(b.meta?.custoLembreteUSD, 0, 1, atual.meta.custoLembreteUSD) },
      por,
      social: b.social ? { dias: (Array.isArray(b.social.dias) ? b.social.dias : []).map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6), hora: /^([01]\d|2[0-3]):[0-5]\d$/.test(b.social.hora || '') ? b.social.hora : '07:00', porDia: num(b.social.porDia, 1, 3, 1) } : (store.config().agentes?.social || undefined),
    };
    const tetoWa = b.tetoWhatsapp === undefined ? null : num(b.tetoWhatsapp, 0, 100000, 50);
    await store.gravar('config', 'clinica', (a) => {
      const c = a || {};
      return { ...c, agentes, ...(tetoWa !== null ? { robo: { ...(c.robo || {}), tetoMensal: tetoWa, cotacaoDolar: agentes.cotacaoDolar } } : { robo: { ...(c.robo || {}), cotacaoDolar: agentes.cotacaoDolar } }) };
    }, { usuario: req.usuario, ip: req.ip, acao: agentes.pausaGeral && !atual.pausaGeral ? 'pausou todos os agentes de IA' : 'configurou os agentes de IA' });
    return { ok: true };
  });

  // Interruptor geral (botão de emergência): separado para ser um toque só.
  app.post('/api/admin/agentes/pausa', { preHandler: soAdmin }, async (req) => {
    const pausar = !!req.body?.pausar;
    await store.gravar('config', 'clinica', (a) => ({ ...(a || {}), agentes: { ...((a || {}).agentes || {}), pausaGeral: pausar } }), { usuario: req.usuario, ip: req.ip, acao: pausar ? 'pausou todos os agentes de IA' : 'retomou os agentes de IA' });
    await ag.registrar('geral', { funcao: pausar ? 'pausa_geral' : 'retomada', quem: req.usuario.nome }).catch(() => {});
    return { ok: true, pausaGeral: pausar };
  });

  // ---------- Base da clínica ----------
  app.get('/api/admin/agentes/base', { preHandler: soAdmin }, async () => {
    const base = baseDaClinica(store.config(), ctx.basePadraoRobo || '');
    return { ...base, agentes: IDS_AGENTES.map((id) => ({ id, nome: AGENTES[id].nome })), modelos: SECOES_PADRAO.map((s) => ({ id: s.id, titulo: s.titulo })) };
  });
  app.post('/api/admin/agentes/base', { preHandler: soAdmin }, async (req, reply) => {
    const secoes = limparSecoes(req.body?.secoes);
    if (!secoes.length) return reply.code(400).send({ erro: 'A base precisa de pelo menos uma seção.' });
    const versaoVista = req.body?.versao;
    let conflito = false;
    await store.gravar('config', 'clinica', (a) => {
      const c = a || {};
      const atual = baseDaClinica(c, ctx.basePadraoRobo || '');
      if (versaoVista !== undefined && Number(versaoVista) !== Number(atual.versao || 0)) { conflito = true; return c; }
      return { ...c, baseClinica: { versao: (atual.versao || 0) + 1, atualizadoEm: new Date().toISOString(), atualizadoPor: req.usuario.nome || '', secoes } };
    }, { usuario: req.usuario, ip: req.ip, acao: 'editou a Base da clínica' });
    if (conflito) return reply.code(409).send({ erro: 'Outra pessoa salvou a base enquanto você editava. Recarregue a tela e refaça a mudança.' });
    return { ok: true };
  });

  // ---------- registro ----------
  app.get('/api/admin/agentes/registro', { preHandler: soAdmin }, async (req) => {
    const agente = IDS_AGENTES.includes(req.query?.agente) ? req.query.agente : '';
    return { registros: await ag.ultimosRegistros({ agente, limite: 300 }) };
  });

  // ---------- aprovações ----------
  app.get('/api/admin/agentes/aprovacoes', { preHandler: soAdmin }, async (req) => {
    const status = ['pendente', 'aprovado', 'recusado'].includes(req.query?.status) ? req.query.status : '';
    return { aprovacoes: (await ag.listarAprovacoes({ status })).map((a) => ({ ...a, agenteNome: AGENTES[a.agente]?.nome || a.agente })) };
  });
  app.post('/api/admin/agentes/aprovacoes/:id', { preHandler: soAdmin }, async (req, reply) => {
    const b = req.body || {};
    if (!['aprovar', 'recusar'].includes(b.decisao)) return reply.code(400).send({ erro: 'Escolha aprovar ou recusar.' });
    if (b.decisao === 'recusar' && !String(b.motivo || '').trim()) return reply.code(400).send({ erro: 'Diga o motivo da recusa (o agente aprende com ele).' });
    const r = await ag.decidir(req.params.id, { aprovar: b.decisao === 'aprovar', usuario: req.usuario, motivo: b.motivo });
    if (r.erro) return reply.code(r.code || 400).send({ erro: r.erro });
    return r;
  });
}
