// Login, primeiro acesso (criar a administração), sair e trocar senha.
import {
  gerarHash, conferirSenha, criarSessao, gravarCookie, COOKIE, sha256, novoId, senhaFraca,
  novoSegredoTotp, conferirTotp,
} from '../seguranca.js';
import QRCode from 'qrcode';
import crypto from 'node:crypto';
import { papelDoUsuario } from '../permissions.js';

const iguais = (a, b) => {
  const x = Buffer.from(sha256(a)); const y = Buffer.from(sha256(b));
  return crypto.timingSafeEqual(x, y);
};

const LOGIN_OK = /^[a-z0-9._-]{3,40}$/;
export const normalizarLogin = (s) => String(s || '').trim().toLowerCase();

export function perfilPublico(u, config) {
  return {
    id: u.id, nome: u.nome, login: u.login, isOwner: !!u.is_owner, membroId: u.membro_id || null,
    papel: papelDoUsuario(u, config), trocarSenha: !!u.trocar_senha, doisFatores: !!u.totp_segredo,
  };
}

// Senha ou código errado: na 5ª vez seguida o login trava por 15 minutos e a administração é avisada (possível tentativa de invasão).
export const criarContarFalha = ({ db, store, avisos }) => async (u, ip, acao, motivo) => {
  const falhas = u.falhas + 1; const travou = falhas >= 5;
  await db.query('update usuarios set falhas = $1, bloqueado_ate = $2 where id = $3', [travou ? 0 : falhas, travou ? new Date(Date.now() + 15 * 60e3) : null, u.id]);
  await store.registrar({ usuario: u, acao, ip });
  if (!travou) return;
  await store.registrar({ usuario: u, acao: `login bloqueado por 15 minutos (5 ${motivo})`, ip });
  avisos?.notificar({ papeis: ['admin'] }, { titulo: 'Login bloqueado por tentativas', corpo: `${u.nome} (${u.login}): 5 ${motivo} seguidos. IP ${ip}. Se não foi a pessoa, troque a senha dela.`, url: '/sistema#config', tag: 'seguranca', item: { tipo: 'tela', id: 'usuarios' } });
};

export default async function rotasAuth(app, { db, cfg, store, segredos, avisos }) {
  const contarFalha = criarContarFalha({ db, store, avisos });
  const limiteLogin = { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } };

  app.get('/api/estado', async () => {
    const { rows } = await db.query('select count(*)::int as n from usuarios');
    const precisaConfigurar = rows[0].n === 0;
    return { precisaConfigurar, pedeCodigo: precisaConfigurar && !!cfg.codigoInstalacao, clinica: store.config().nome || 'Soft Laser' };
  });

  // Só funciona enquanto não existe nenhum login: cria a conta de administração.
  app.post('/api/configurar', limiteLogin, async (req, reply) => {
    const { nome, login, senha, codigo } = req.body || {};
    if (cfg.codigoInstalacao && !iguais(String(codigo || '').trim(), cfg.codigoInstalacao)) {
      return reply.code(403).send({ erro: 'Código de instalação incorreto. Ele está no painel da hospedagem (variável CODIGO_INSTALACAO).' });
    }
    const l = normalizarLogin(login);
    if (!String(nome || '').trim()) return reply.code(400).send({ erro: 'Informe seu nome.' });
    if (!LOGIN_OK.test(l)) return reply.code(400).send({ erro: 'Usuário: use de 3 a 40 letras minúsculas, números, ponto ou traço.' });
    const fraca = senhaFraca(senha);
    if (fraca) return reply.code(400).send({ erro: fraca });
    const id = novoId();
    const hash = await gerarHash(senha);
    const criado = await db.tx(async (q) => {
      const { rows } = await q.query('select count(*)::int as n from usuarios');
      if (rows[0].n > 0) return false;
      await q.query('insert into usuarios (id, login, nome, senha_hash, is_owner) values ($1,$2,$3,$4,true)', [id, l, String(nome).trim(), hash]);
      return true;
    });
    if (!criado) return reply.code(409).send({ erro: 'O sistema já foi configurado. Entre com seu usuário.' });
    await store.registrar({ usuario: { id, nome }, acao: 'configurou o sistema', ip: req.ip });
    const s = await criarSessao(db, cfg, id, req);
    gravarCookie(reply, cfg, s.token, s.expira);
    return { ok: true };
  });

  app.post('/api/entrar', limiteLogin, async (req, reply) => {
    const { login, senha, codigo } = req.body || {};
    const { rows } = await db.query('select * from usuarios where login = $1', [normalizarLogin(login)]);
    const u = rows[0];
    const negar = () => reply.code(401).send({ erro: 'Usuário ou senha incorretos.' });
    if (!u) { await conferirSenha(senha, 'scrypt$16384$8$1$AAAA$AAAA'); return negar(); }
    if (u.bloqueado_ate && new Date(u.bloqueado_ate) > new Date()) {
      return reply.code(429).send({ erro: 'Muitas tentativas erradas. Espere 15 minutos ou peça à administração para redefinir a senha.' });
    }
    if (!(await conferirSenha(senha, u.senha_hash))) {
      await contarFalha(u, req.ip, 'errou a senha', 'senhas erradas');
      return negar();
    }
    if (!u.ativo || !papelDoUsuario(u, store.config())) {
      return reply.code(403).send({ erro: 'Seu acesso está desativado. Fale com a administração da clínica.' });
    }
    // Verificação em 2 etapas: com a senha certa, pede o código do aplicativo do celular.
    let passo = null;
    if (u.totp_segredo) {
      if (!String(codigo || '').trim()) return { ok: false, precisaCodigo: true };
      passo = conferirTotp(segredos.decifrar(u.totp_segredo), codigo, Number(u.totp_ultimo ?? -1));
      if (passo === null) {
        await contarFalha(u, req.ip, 'errou o código de 2 etapas', 'códigos de 2 etapas errados');
        return reply.code(401).send({ erro: 'Código incorreto ou vencido. Confira o código atual no aplicativo.', precisaCodigo: true });
      }
    }
    await db.query('update usuarios set falhas = 0, bloqueado_ate = null, ultimo_login = now()' + (passo !== null ? ', totp_ultimo = $2' : '') + ' where id = $1',
      passo !== null ? [u.id, passo] : [u.id]);
    await store.registrar({ usuario: u, acao: 'entrou', ip: req.ip });
    const s = await criarSessao(db, cfg, u.id, req);
    gravarCookie(reply, cfg, s.token, s.expira);
    // temChave: no celular, a próxima entrada já oferece o Face ID.
    const { rows: ch } = await db.query('select 1 from chaves_acesso where usuario_id = $1 limit 1', [u.id]);
    return { ok: true, trocarSenha: !!u.trocar_senha, temChave: ch.length > 0 };
  });

  app.post('/api/sair', async (req, reply) => {
    const t = req.cookies?.[COOKIE];
    if (t) await db.query('delete from sessoes where token_hash = $1', [sha256(t)]);
    reply.clearCookie(COOKIE, { path: '/' });
    return { ok: true };
  });

  app.get('/api/eu', async (req) => perfilPublico(req.usuario, store.config()));

  app.post('/api/eu/senha', limiteLogin, async (req, reply) => {
    const { atual, nova } = req.body || {};
    const u = req.usuario;
    if (!(await conferirSenha(atual, u.senha_hash))) return reply.code(400).send({ erro: 'A senha atual não confere.' });
    const fraca = senhaFraca(nova);
    if (fraca) return reply.code(400).send({ erro: fraca });
    if (nova === atual) return reply.code(400).send({ erro: 'A nova senha precisa ser diferente da atual.' });
    await db.query('update usuarios set senha_hash = $1, trocar_senha = false where id = $2', [await gerarHash(nova), u.id]);
    // Encerra as outras sessões abertas desse login.
    await db.query('delete from sessoes where usuario_id = $1 and token_hash <> $2', [u.id, u.token_hash]);
    await store.registrar({ usuario: u, acao: 'trocou a senha', ip: req.ip });
    return { ok: true };
  });

  // ---------- Verificação em 2 etapas (cada pessoa liga na própria conta) ----------
  // 1) iniciar: confere a senha e devolve o QR code para o aplicativo; 2) ativar: confere o primeiro código.
  app.post('/api/eu/2fa/iniciar', limiteLogin, async (req, reply) => {
    const u = req.usuario;
    if (!(await conferirSenha(req.body?.senha, u.senha_hash))) return reply.code(400).send({ erro: 'A senha não confere.' });
    const segredo = novoSegredoTotp();
    await db.query('update usuarios set totp_pendente = $1 where id = $2', [segredos.cifrar(segredo), u.id]);
    const emissor = (store.config().nome || 'Soft Laser').replace(/[:]/g, '');
    const uri = `otpauth://totp/${encodeURIComponent(emissor)}:${encodeURIComponent(u.login)}?secret=${segredo}&issuer=${encodeURIComponent(emissor)}&algorithm=SHA1&digits=6&period=30`;
    const qr = await QRCode.toDataURL(uri, { margin: 1, width: 220 });
    return { ok: true, segredo: segredo.replace(/(.{4})/g, '$1 ').trim(), qr };
  });

  app.post('/api/eu/2fa/ativar', limiteLogin, async (req, reply) => {
    const { rows } = await db.query('select totp_pendente from usuarios where id = $1', [req.usuario.id]);
    const segredo = rows[0]?.totp_pendente ? segredos.decifrar(rows[0].totp_pendente) : '';
    if (!segredo) return reply.code(400).send({ erro: 'Comece de novo: leia o QR code no aplicativo.' });
    const passo = conferirTotp(segredo, req.body?.codigo);
    if (passo === null) return reply.code(400).send({ erro: 'Código incorreto. Confira se o relógio do celular está certo e digite o código atual.' });
    await db.query('update usuarios set totp_segredo = totp_pendente, totp_pendente = null, totp_ultimo = $1 where id = $2', [passo, req.usuario.id]);
    // Encerra as outras sessões: dali em diante, só entra quem tiver o celular.
    await db.query('delete from sessoes where usuario_id = $1 and token_hash <> $2', [req.usuario.id, req.usuario.token_hash]);
    await store.registrar({ usuario: req.usuario, acao: 'ligou a verificação em 2 etapas', ip: req.ip });
    return { ok: true };
  });

  app.post('/api/eu/2fa/desligar', limiteLogin, async (req, reply) => {
    const u = req.usuario;
    if (!u.totp_segredo) return { ok: true };
    if (!(await conferirSenha(req.body?.senha, u.senha_hash))) return reply.code(400).send({ erro: 'A senha não confere.' });
    if (conferirTotp(segredos.decifrar(u.totp_segredo), req.body?.codigo) === null) return reply.code(400).send({ erro: 'Código incorreto.' });
    await db.query('update usuarios set totp_segredo = null, totp_pendente = null, totp_ultimo = -1 where id = $1', [u.id]);
    await store.registrar({ usuario: u, acao: 'desligou a verificação em 2 etapas', ip: req.ip });
    return { ok: true };
  });
}
