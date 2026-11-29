// Monta o servidor web: segurança, login, API e as telas (pasta public/).
import path from 'node:path';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import estatico from '@fastify/static';
import { ROOT } from './config.js';
import { abrirBanco } from './db.js';
import { criarStore } from './store.js';
import { sessaoDaRequisicao } from './seguranca.js';
import { papelDoUsuario } from './permissions.js';
import rotasAuth from './routes/auth.js';
import rotasDados from './routes/dados.js';
import rotasAdmin from './routes/admin.js';
import rotasMigracao from './migracao.js';
import rotasIntegracoes from './routes/integracoes.js';

// Rotas da API que não exigem login.
const PUBLICAS = ['/api/estado', '/api/configurar', '/api/entrar', '/api/sair', '/api/publico/', '/api/webhooks/', '/api/saude'];

export async function criarApp(cfg) {
  const db = await abrirBanco(cfg);
  const store = criarStore(db);
  await store.carregarConfig();

  const app = Fastify({ logger: cfg.logger, bodyLimit: 5 * 1024 * 1024, trustProxy: cfg.trustProxy });
  app.decorate('db', db);
  app.decorate('store', store);
  app.decorateRequest('usuario', null);
  app.addHook('onClose', async () => { await db.close(); });

  // Guarda o corpo original (necessário para conferir a assinatura dos webhooks).
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (req, body, done) => {
    req.corpoBruto = body;
    if (!body) return done(null, {});
    try { done(null, JSON.parse(body)); } catch (e) { e.statusCode = 400; done(e); }
  });

  await app.register(cookie);
  await app.register(rateLimit, { global: false });
  await app.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com'],
        imgSrc: ["'self'", 'data:', 'blob:'],
        connectSrc: ["'self'"],
        frameAncestors: ["'none'"],
        formAction: ["'self'"],
        objectSrc: ["'none'"],
        upgradeInsecureRequests: cfg.cookieSecure ? [] : null,
      },
    },
    strictTransportSecurity: cfg.cookieSecure,
    crossOriginEmbedderPolicy: false,
  });

  // Login obrigatório na API e proteção contra requisições forjadas de outros sites (CSRF).
  app.addHook('preHandler', async (req, reply) => {
    const url = req.url.split('?')[0];
    if (!url.startsWith('/api/')) return;
    const publica = PUBLICAS.some((p) => (p.endsWith('/') ? url.startsWith(p) : url === p));
    const muda = !['GET', 'HEAD', 'OPTIONS'].includes(req.method);
    if (muda && !url.startsWith('/api/webhooks/') && !url.startsWith('/api/publico/') && req.headers['x-sl'] !== '1') {
      return reply.code(403).send({ erro: 'Requisição bloqueada.' });
    }
    if (publica) return;
    const u = await sessaoDaRequisicao(db, cfg, req, reply);
    if (!u) return reply.code(401).send({ erro: 'Sua sessão terminou. Entre de novo.', codigo: 'sessao' });
    if (!papelDoUsuario(u, store.config())) return reply.code(403).send({ erro: 'Seu acesso está desativado.', codigo: 'sem_acesso' });
    // Quem entrou com senha temporária só pode trocar a senha (ou sair).
    if (u.trocar_senha && !['/api/eu', '/api/eu/senha'].includes(url)) {
      return reply.code(403).send({ erro: 'Crie sua senha pessoal antes de continuar.', codigo: 'trocar_senha' });
    }
    req.usuario = u;
  });

  app.setErrorHandler((err, req, reply) => {
    if (err.statusCode && err.statusCode < 500) return reply.code(err.statusCode).send({ erro: err.statusCode === 429 ? 'Muitas tentativas. Espere um minuto.' : 'Requisição inválida.' });
    req.log.error(err);
    return reply.code(500).send({ erro: 'Erro interno. Tente de novo; se continuar, avise a administração.' });
  });

  app.get('/api/saude', async () => ({ ok: true, banco: db.tipo }));

  const ctx = { db, cfg, store };
  await app.register(rotasAuth, ctx);
  await app.register(rotasDados, ctx);
  await app.register(rotasIntegracoes, ctx);
  await app.register(async (sub) => { await rotasAdmin(sub, ctx); await rotasMigracao(sub, ctx); });

  // Sem cache das telas: depois de atualizar o sistema, todos já recebem a versão nova.
  app.addHook('onSend', async (req, reply, payload) => {
    if (!reply.getHeader('cache-control')) reply.header('Cache-Control', 'no-cache');
    return payload;
  });
  await app.register(estatico, { root: path.join(ROOT, 'public'), index: ['index.html'], cacheControl: false });
  app.get('/assinar/:token', (req, reply) => reply.sendFile('assinar.html'));
  app.get('/entrar', (req, reply) => reply.sendFile('entrar.html'));

  return app;
}
