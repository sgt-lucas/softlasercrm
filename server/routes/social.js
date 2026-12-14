// Comercial → Instagram: rascunhos do agente de social media.
// Administração e gerência veem, pedem rascunhos, editam, arquivam e marcam como postado.
// Aprovar ou recusar é só da administração (rotas de /api/admin/agentes/aprovacoes).
import { papelDoUsuario } from '../permissions.js';
import { criarSocial, FORMATOS } from '../social.js';

const ERROS = {
  pausa: 'Os agentes de IA estão pausados (Configurações → Agentes de IA).',
  teto: 'O teto de gasto do mês do social media foi atingido (Configurações → Agentes de IA).',
  sem_chave: 'Falta a chave da Anthropic (Configurações → Agentes de IA).',
  ia: 'A IA não respondeu agora. Tente de novo em instantes.',
};

export default async function rotasSocial(app, ctx) {
  const { store } = ctx;
  const social = criarSocial(ctx);
  ctx.social = social;
  const papel = (req) => papelDoUsuario(req.usuario, store.config());
  const gestao = async (req, reply) => { if (!['admin', 'gerente'].includes(papel(req))) return reply.code(403).send({ erro: 'Só a administração e a gerência.', codigo: 'permissao' }); };

  app.get('/api/social', { preHandler: gestao }, async (req) => ({
    posts: (await social.lista()).slice(0, 300),
    ativo: ctx.agentes.ativo('social'),
    podeAprovar: papel(req) === 'admin',
  }));

  app.post('/api/social/gerar', { preHandler: gestao, config: { rateLimit: { max: 10, timeWindow: '10 minutes' } } }, async (req, reply) => {
    const r = await social.gerar({ quantidade: req.body?.quantidade, tema: req.body?.tema, usuario: req.usuario });
    if (r.erro) return reply.code(503).send({ erro: ERROS[r.erro] || ERROS.ia });
    return { criados: r.criados };
  });

  app.post('/api/social/:id', { preHandler: gestao }, async (req, reply) => {
    const b = req.body || {};
    const campos = {};
    for (const k of ['titulo', 'gancho', 'legenda', 'arte', 'dia', 'hora']) if (b[k] !== undefined) campos[k] = String(b[k]);
    if (b.formato !== undefined && FORMATOS.includes(b.formato)) campos.formato = b.formato;
    if (Array.isArray(b.roteiro)) campos.roteiro = b.roteiro.map(String);
    if (Array.isArray(b.hashtags)) campos.hashtags = b.hashtags.map(String);
    const r = await social.editar(req.params.id, campos, req.usuario);
    if (r.erro) return reply.code(r.code || 400).send({ erro: r.erro });
    return r;
  });

  app.post('/api/social/:id/status', { preHandler: gestao }, async (req, reply) => {
    const st = req.body?.status;
    if (!['publicado', 'arquivado'].includes(st)) return reply.code(400).send({ erro: 'Escolha postado ou arquivar.' });
    const r = await social.mudarStatus(req.params.id, st, req.usuario);
    if (r.erro) return reply.code(r.code || 400).send({ erro: r.erro });
    return r;
  });
}
