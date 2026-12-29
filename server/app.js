// Monta o servidor web: segurança, login, API e as telas (pasta public/).
import path from 'node:path';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import compress from '@fastify/compress';
import helmet from '@fastify/helmet';
// Endereços dos scripts de medição (Meta Pixel e Google Analytics), liberados só para quando a cliente consentir.
const RASTREIO = {
  script: ['https://connect.facebook.net', 'https://www.googletagmanager.com'],
  img: ['https://www.facebook.com', 'https://www.google-analytics.com', 'https://www.googletagmanager.com'],
  connect: ['https://www.facebook.com', 'https://connect.facebook.net', 'https://*.google-analytics.com', 'https://*.analytics.google.com', 'https://www.googletagmanager.com'],
};

// Tradutor de Libras (VLibras, Governo Federal). Só as páginas públicas do site recebem estes endereços extras,
// e só se "Tradutor de Libras" estiver ligado em Configurações > Site. O sistema da equipe, o login e a assinatura
// do contrato continuam com a política de segurança original. O plugin só é baixado quando a visitante pede.
// O vlibras.gov.br entrega os arquivos pelo cdn.jsdelivr.net (redireciona), por isso os dois endereços.
const LIBRAS = ['https://vlibras.gov.br', 'https://cdn.jsdelivr.net'];
const PAGINAS_COM_LIBRAS = new Set(['/', '/termos', '/privacidade', '/cancelamento', '/cookies', '/acessibilidade']);
export function cspComLibras(csp) {
  let c = csp;
  const add = (dir, hosts) => {
    const re = new RegExp(`(^|;)\\s*${dir}\\s+([^;]*)`);
    c = re.test(c) ? c.replace(re, (m, ini, v) => `${ini}${dir} ${v} ${hosts.join(' ')}`) : `${c};${dir} ${["'self'", ...hosts].join(' ')}`;
  };
  for (const dir of ['script-src', 'img-src', 'font-src', 'connect-src']) add(dir, LIBRAS);
  add('frame-src', ['https://vlibras.gov.br']);
  return c;
}
export function cspComMapa(csp) {
  const re = /(^|;)\s*frame-src\s+([^;]*)/;
  return re.test(csp) ? csp.replace(re, (m, ini, v) => `${ini}frame-src ${v} https://www.google.com`) : `${csp};frame-src 'self' https://www.google.com`;
}
import rateLimit from '@fastify/rate-limit';
import estatico from '@fastify/static';
import { ROOT } from './config.js';
import { abrirBanco } from './db.js';
import { criarStore } from './store.js';
import { sessaoDaRequisicao, token } from './seguranca.js';
import { iniciarAgendador } from './copias.js';
import { papelDoUsuario } from './permissions.js';
import rotasAuth from './routes/auth.js';
import rotasChaves from './routes/chaves.js';
import rotasDados from './routes/dados.js';
import rotasAdmin from './routes/admin.js';
import rotasMigracao from './migracao.js';
import rotasNomesAntigos, { corrigirAplicadoras } from './nomesAntigos.js';
import rotasIntegracoes from './routes/integracoes.js';
import rotasMercadoPago from './routes/mercadopago.js';
import rotasStone from './routes/stone.js';
import rotasInadimplencia from './routes/inadimplencia.js';
import rotasNotas from './routes/notas.js';
import rotasSite from './routes/site.js';
import rotasMetricas from './routes/metricas.js';
import rotasFotos from './routes/fotos.js';
import rotasArquivos from './routes/arquivos.js';
import rotasContratosArquivos from './routes/contratosArquivos.js';
import rotasPaginas, { NAO_INDEXAR } from './paginas.js';
import { criarSegredos } from './segredos.js';
import { criarAvisos } from './avisos.js';
import { criarVigiaMP } from './vigiaMP.js';
import { criarEmail } from './email.js';
import rotasEmail from './email.js';
import rotasMissoes from './routes/missoes.js';
import rotasEquipe from './routes/equipe.js';
import rotasMeta from './meta.js';
import rotasMpPoint, { criarMpPoint } from './mpPoint.js';
import rotasConversas from './routes/conversas.js';
import rotasAgentes from './routes/agentes.js';
import rotasSocial from './routes/social.js';
import rotasCupons from './cupons.js';
import rotasPromocoes from './promocoes.js';
import rotasVales from './vales.js';
import rotasRegua from './regua.js';
import rotasAnuncios from './anuncios.js';
import { criarAgentes } from './agentes.js';
import { criarTrabalhoAgentes } from './agentesTrabalho.js';
import { aplicarCorrecoes } from './correcoes.js';
import rotasRh, { migrarDadosEquipe } from './routes/rh.js';
import rotasContab from './routes/contab.js';

// Rotas da API que não exigem login.
const PUBLICAS = ['/api/estado', '/api/configurar', '/api/entrar', '/api/entrar/chave', '/api/entrar/chave/opcoes', '/api/sair', '/api/publico/', '/api/webhooks/', '/api/saude'];

export async function criarApp(cfg) {
  const db = await abrirBanco(cfg);
  const store = criarStore(db);
  await store.carregarConfig();
  // Troca única de 05/12/2026: a frase antiga do topo do site prometia "resultado de verdade"
  // (propaganda de saúde não pode prometer resultado). Só troca se ainda estiver exatamente o texto antigo.
  const FRASE_ANTIGA = 'Depilação a laser com tecnologia de ponta, conforto e resultado de verdade. Mais liberdade para sua pele.';
  if (store.config().site?.frase === FRASE_ANTIGA) {
    await store.gravar('config', 'clinica', (c) => ({ ...c, site: { ...c.site, frase: 'Depilação a laser com tecnologia de ponta, conforto e acompanhamento profissional em cada sessão.' } }), { acao: 'alterou' })
      .catch((e) => console.error('frase do site', e?.message || e));
  }

  // Correções únicas do catálogo (preços, parcelas e nomes padronizados de 09/12/2026). Roda uma vez só.
  await aplicarCorrecoes(store).catch((e) => console.error('correção do catálogo', e?.message || e));
  // Quem atendeu nas sessões do sistema antigo (24/12/2026). Roda uma vez só, sem segurar a entrada do sistema.
  corrigirAplicadoras(store, db).catch((e) => console.error('quem atendeu nas sessões antigas', e?.message || e));
  await migrarDadosEquipe(store).catch((e) => console.error('dados da equipe', e?.message || e));

  // Servidor na internet sem código de instalação definido: gera um e mostra no registro (log)
  // enquanto ninguém configurou o sistema. Assim só quem tem acesso ao painel da hospedagem cria a administração.
  if (cfg.producao && !cfg.codigoInstalacao) {
    const { rows } = await db.query('select count(*)::int as n from usuarios');
    if (rows[0].n === 0) {
      cfg.codigoInstalacao = token(9);
      console.log(`\n  CÓDIGO DE INSTALAÇÃO (use no primeiro acesso): ${cfg.codigoInstalacao}\n`);
    }
  }

  // Atrás do proxy da hospedagem, confia só no último salto (o próprio proxy). Com "confiar em todos",
  // qualquer pessoa mandava um X-Forwarded-For inventado e escapava do limite de tentativas.
  // Emergência (variável RESETAR_2FA no painel da hospedagem): desliga a verificação em 2 etapas
  // de um login, para quem perdeu o celular, e apaga os aparelhos que entravam com Face ID. Depois de entrar, apague a variável.
  if (cfg.resetar2fa) {
    const r = await db.query('update usuarios set totp_segredo = null, totp_pendente = null, totp_ultimo = -1 where login = $1 returning id', [String(cfg.resetar2fa).trim().toLowerCase()]);
    if (r.rows.length) await db.query('delete from chaves_acesso where usuario_id = $1', [r.rows[0].id]);
    if (r.rows.length) console.log(`\n  Verificação em 2 etapas desligada para "${cfg.resetar2fa}". Apague a variável RESETAR_2FA.\n`);
  }

  const app = Fastify({ logger: cfg.logger, bodyLimit: 5 * 1024 * 1024, trustProxy: cfg.trustProxy ? (addr, i) => i === 0 : false });
  app.decorate('db', db);
  app.decorate('store', store);
  app.decorateRequest('usuario', null);
  const pararAgendador = cfg.dataDir === 'memory://' ? () => {} : iniciarAgendador(db, cfg, console);
  app.addHook('onClose', async () => { pararAgendador(); await db.close(); });
  // Atualização sem parada: por alguns segundos a versão nova e a antiga rodam juntas. As configurações
  // ficam guardadas na memória de cada uma; relê do banco a cada minuto para uma não ficar com a
  // configuração velha se alguém salvar bem nessa hora.
  if (cfg.dataDir !== 'memory://') {
    const tCfg = setInterval(() => store.carregarConfig().catch((e) => console.error('configurações', e?.message || e)), 60e3);
    tCfg.unref?.();
    app.addHook('onClose', async () => clearInterval(tCfg));
  }
  // Ligado quando a hospedagem pede para esta cópia desligar (versão nova assumindo):
  // a verificação de saúde passa a responder 503 para o proxy parar de mandar visitantes para cá.
  app.decorate('encerrando', false);
  // Desligando: cada resposta fecha a ligação com o proxy, para ele não reaproveitar uma ligação
  // com esta cópia no instante em que ela fecha (o próximo visitante já abre ligação com a nova).
  app.addHook('onSend', async (req, reply, payload) => { if (app.encerrando) reply.header('Connection', 'close'); return payload; });

  // IP real de quem acessa (usado no limite de tentativas e no histórico): o proxy da hospedagem
  // (Traefik do Coolify) acrescenta o IP da conexão no FIM do X-Forwarded-For, e só esse último valor
  // vale (trustProxy acima). O CF-Connecting-IP NÃO é usado: não há Cloudflare na frente do servidor,
  // então quem mandasse esse cabeçalho escolhia o próprio IP e escapava do limite (conferido em
  // produção em 10/12/2026). Se um dia a Cloudflare (proxy laranja) for ligada, reveja este ponto.
  // Atrás do proxy com HTTPS, quem chegar por http:// é mandado para https://.
  if (cfg.trustProxy && cfg.publicUrl.startsWith('https://')) {
    app.addHook('onRequest', async (req, reply) => {
      if (req.headers['x-forwarded-proto'] === 'http' && req.url !== '/api/saude') {
        return reply.redirect(`${cfg.publicUrl}${req.url}`, 301);
      }
    });
  }

  // Guarda o corpo original (necessário para conferir a assinatura dos webhooks).
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (req, body, done) => {
    req.corpoBruto = body;
    if (!body) return done(null, {});
    try { done(null, JSON.parse(body)); } catch (e) { e.statusCode = 400; done(e); }
  });

  // Compacta as respostas (os dados da clínica chegam a dezenas de MB sem isso). O ao vivo (SSE) fica de fora.
  await app.register(compress, { global: true, threshold: 2048, encodings: ['br', 'gzip', 'deflate'], brotliOptions: { params: { 1: 4 } } });
  await app.register(cookie);
  // Limite geral na API (por IP): uso normal fica muito abaixo; rotas sensíveis têm limites próprios menores.
  await app.register(rateLimit, {
    global: true, max: 600, timeWindow: '1 minute',
    allowList: (req) => !req.url.startsWith('/api/') || req.url.startsWith('/api/ao-vivo'),
  });
  await app.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        // Meta Pixel e Google Analytics: só carregam no site se estiverem configurados E a visitante aceitar
        // os cookies de medição (aviso de cookies). Sem isso, nenhum script de fora é carregado.
        scriptSrc: ["'self'", ...RASTREIO.script],
        styleSrc: ["'self'", "'unsafe-inline'"],
        fontSrc: ["'self'"],
        imgSrc: ["'self'", 'data:', 'blob:', ...RASTREIO.img],
        connectSrc: ["'self'", ...RASTREIO.connect],
        frameAncestors: ["'none'"],
        formAction: ["'self'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        upgradeInsecureRequests: cfg.cookieSecure ? [] : null,
      },
    },
    // HTTPS obrigatório por 1 ano no navegador (só quando o sistema está na internet com HTTPS).
    strictTransportSecurity: cfg.cookieSecure ? { maxAge: 31536000, includeSubDomains: true, preload: true } : false,
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    crossOriginEmbedderPolicy: false,
  });
  // Libras: amplia a política de segurança só nas páginas públicas (veja cspComLibras).
  app.addHook('onSend', async (req, reply, payload) => {
    const url = req.url.split('?')[0];
    if (!PAGINAS_COM_LIBRAS.has(url) || store.config().site?.vlibras === false) return payload;
    const atual = reply.getHeader('content-security-policy');
    if (typeof atual === 'string') reply.header('content-security-policy', cspComLibras(atual));
    return payload;
  });
  // Mapa do Google: só a página "Como chegar" pode abrir o mapa incorporado (e ele só é carregado após o clique).
  app.addHook('onSend', async (req, reply, payload) => {
    if (req.url.split('?')[0] !== '/depilacao-a-laser-sobradinho') return payload;
    const atual = reply.getHeader('content-security-policy');
    if (typeof atual === 'string') reply.header('content-security-policy', cspComMapa(atual));
    return payload;
  });
  // Recursos do aparelho que o site não usa ficam bloqueados.
  app.addHook('onRequest', async (req, reply) => {
    const url = req.url.split('?')[0];
    // Câmera liberada só no sistema e na página de assinatura (selfie da cliente ao assinar o contrato).
    const camera = url === '/sistema' || url.startsWith('/sistema/') || url.startsWith('/assinar/') ? 'camera=(self)' : 'camera=()';
    reply.header('Permissions-Policy', `${camera}, microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()`);
    if (NAO_INDEXAR.some((p) => url === p.replace(/\/$/, '') || url.startsWith(p))) reply.header('X-Robots-Tag', 'noindex, nofollow');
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

  // Usado pela hospedagem e pelo monitor de disponibilidade: confere também o banco.
  app.get('/api/saude', async (req, reply) => {
    if (app.encerrando) return reply.code(503).send({ ok: false, erro: 'desligando (versão nova assumindo)' });
    try {
      await db.query('select 1');
      return { ok: true, banco: db.tipo, versao: cfg.versao };
    } catch {
      return reply.code(503).send({ ok: false, erro: 'banco indisponível' });
    }
  });

  const segredos = criarSegredos(db, cfg);
  app.decorate('segredos', segredos);
  const ctx = { db, cfg, store, segredos, site: {} };
  ctx.avisos = criarAvisos(ctx);
  ctx.vigiaMP = criarVigiaMP(ctx);
  ctx.email = criarEmail(ctx);
  ctx.mpPoint = criarMpPoint(ctx);
  await app.register(rotasAuth, ctx);
  await app.register(rotasChaves, ctx);
  await app.register(rotasDados, ctx);
  await app.register(rotasIntegracoes, ctx);
  await app.register(async (sub) => rotasMercadoPago(sub, ctx));
  await app.register(async (sub) => rotasStone(sub, ctx));
  await app.register(async (sub) => rotasInadimplencia(sub, ctx));
  await app.register(async (sub) => rotasCupons(sub, ctx));
  await app.register(async (sub) => rotasPromocoes(sub, ctx));
  await app.register(async (sub) => rotasVales(sub, ctx));
  await app.register(async (sub) => rotasSite(sub, ctx));
  await app.register(async (sub) => rotasMetricas(sub, ctx));
  app.decorate('rodadaPedidosSite', () => ctx.site.rodada());
  app.decorate('conferirMercadoPago', () => ctx.mp.conferirTudo());
  app.decorate('resumoCliente', (id) => ctx.site.resumoCliente(id));
  await app.register(async (sub) => rotasNotas(sub, ctx));
  await app.register(async (sub) => rotasFotos(sub, ctx));
  await app.register(async (sub) => rotasArquivos(sub, ctx));
  await app.register(async (sub) => rotasContratosArquivos(sub, ctx));
  await app.register(async (sub) => { await rotasAdmin(sub, ctx); await rotasMigracao(sub, ctx); await rotasNomesAntigos(sub, ctx); });
  await app.register(async (sub) => rotasMissoes(sub, ctx));
  await app.register(async (sub) => rotasEquipe(sub, ctx));
  await app.register(async (sub) => rotasRh(sub, ctx));
  await app.register(async (sub) => rotasContab(sub, ctx));
  await app.register(async (sub) => rotasEmail(sub, ctx));
  await app.register(async (sub) => rotasRegua(sub, ctx));
  await app.register(async (sub) => rotasAnuncios(sub, ctx));
  await app.register(async (sub) => rotasMeta(sub, ctx));
  await app.register(async (sub) => rotasMpPoint(sub, ctx));
  ctx.agentes = criarAgentes(ctx);
  ctx.trabalhoAgentes = criarTrabalhoAgentes(ctx);
  await app.register(async (sub) => rotasConversas(sub, ctx));
  await app.register(async (sub) => rotasAgentes(sub, ctx));
  await app.register(async (sub) => rotasSocial(sub, ctx));
  app.decorate('rodadaSocial', () => ctx.social.rodadaDiaria());
  app.decorate('agentes', ctx.agentes);
  app.decorate('roboOcioso', () => ctx.roboOcioso());
  app.decorate('rodadaLembretesWhatsApp', () => ctx.rodadaLembretesWhatsApp());
  app.decorate('rodadaParcelasWhatsApp', (op) => ctx.rodadaParcelasWhatsApp(op));
  app.decorate('rodadaMissoes', () => ctx.rodadaMissoes());
  app.decorate('trabalhoAgentes', ctx.trabalhoAgentes);
  // Rotinas e missões automáticas: confere a cada 15 minutos (e logo depois de ligar).
  if (cfg.dataDir !== 'memory://') {
    const rodar = () => {
      ctx.rodadaMissoes().catch((e) => console.error('missões', e?.message || e));
    };
    const t1 = setTimeout(rodar, 30000); const t2 = setInterval(rodar, 15 * 60 * 1000);
    app.addHook('onClose', async () => { clearTimeout(t1); clearInterval(t2); });
    // Registro das chamadas dos agentes de IA: guardado por 90 dias.
    const limparIA = () => ctx.agentes.limparRegistro().catch((e) => console.error('registro IA', e?.message || e));
    const t3 = setTimeout(limparIA, 60000); const t4 = setInterval(limparIA, 12 * 3600e3);
    app.addHook('onClose', async () => { clearTimeout(t3); clearInterval(t4); });
    // Pacote do contador: confere de hora em hora se já é dia de enviar o mês anterior (se ligado).
    const contab = () => ctx.rodadaContab().catch((e) => console.error('contabilidade', e?.message || e));
    const t5 = setTimeout(contab, 90000); const t6 = setInterval(contab, 3600e3);
    app.addHook('onClose', async () => { clearTimeout(t5); clearInterval(t6); });
    // Stone: depois das 6h, avisa as vendas do dia anterior para conferir (se a Conciliação estiver ligada).
    const stone = () => ctx.rodadaStone().catch((e) => console.error('stone', e?.message || e));
    const t7 = setTimeout(stone, 120000); const t8 = setInterval(stone, 30 * 60e3);
    app.addHook('onClose', async () => { clearTimeout(t7); clearInterval(t8); });
  }

  // Sem cache das telas: depois de atualizar o sistema, todos já recebem a versão nova.
  app.addHook('onSend', async (req, reply, payload) => {
    // Imagens da marca mudam pouco: o navegador guarda por 30 dias (site mais rápido).
    if ((req.url.startsWith('/marca/') || req.url.startsWith('/fontes/')) && reply.statusCode === 200) reply.header('Cache-Control', 'public, max-age=2592000');
    // CSS e JS do site com a versão no endereço (?v=...): guardados por 1 ano (o endereço muda quando o arquivo muda).
    if (/^\/(css|js)\/[\w.-]+\.(css|js)\?v=[0-9a-f-]+$/.test(req.url) && reply.statusCode === 200) reply.header('Cache-Control', 'public, max-age=31536000, immutable');
    if (!reply.getHeader('cache-control')) reply.header('Cache-Control', 'no-cache');
    return payload;
  });
  // Endereço principal (/) = site da clínica; sistema da equipe em /sistema.
  await app.register(estatico, { root: path.join(ROOT, 'public'), index: false, cacheControl: false });
  await rotasPaginas(app, ctx);
  app.get('/site.html', (req, reply) => reply.redirect('/', 301));
  app.get('/sistema', (req, reply) => reply.sendFile('index.html'));
  app.get('/index.html', (req, reply) => reply.redirect('/sistema'));
  app.get('/assinar/:token', (req, reply) => reply.sendFile('assinar.html'));
  app.get('/resumo/:token', (req, reply) => reply.sendFile('resumo.html'));
  app.get('/entrar', (req, reply) => reply.sendFile('entrar.html'));

  return app;
}
