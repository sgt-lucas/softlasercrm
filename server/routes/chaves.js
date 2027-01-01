// Entrar com Face ID, digital ou Windows Hello (chave de acesso, padrão WebAuthn/passkey).
// O rosto nunca chega aqui: o aparelho confere a pessoa e assina um desafio que só vale uma vez, por 5 minutos,
// e só no endereço oficial do sistema. Por isso a entrada dispensa a senha e o código de 2 etapas.
// Liberado só para o login principal da administração (decisão do Lucas, 28/12/2026).
import {
  generateRegistrationOptions, verifyRegistrationResponse, generateAuthenticationOptions, verifyAuthenticationResponse,
} from '@simplewebauthn/server';
import { conferirSenha, conferirTotp, criarSessao, gravarCookie, novoId } from '../seguranca.js';
import { papelDoUsuario } from '../permissions.js';
import { criarContarFalha } from './auth.js';

const ALGORITMOS = [-7, -257]; // ES256 (iPhone, Android, Mac) e RS256 (Windows Hello)
const MAXIMO = 10;
const nomeAparelho = (ua) => (String(ua || '').match(/iPhone|iPad|Android|Windows|Macintosh/)?.[0] || 'Aparelho').replace('Macintosh', 'Mac');

export default async function rotasChaves(app, { db, cfg, store, segredos, avisos }) {
  const limite = { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } };
  const contarFalha = criarContarFalha({ db, store, avisos });
  // A chave fica presa a este endereço exato (www...): nenhum outro site, nem outro subdomínio, consegue usá-la.
  const site = URL.canParse(cfg.publicUrl) ? new URL(cfg.publicUrl) : null;
  const semEndereco = (reply) => reply.code(409).send({ erro: 'Entrar com o aparelho só funciona no endereço oficial do sistema.' });

  const soDono = async (req, reply) => {
    if (!req.usuario.is_owner) return reply.code(403).send({ erro: 'Entrar com Face ID está liberado só para o login principal da administração.', codigo: 'permissao' });
  };

  // usuarioId vazio = desafio de entrada (ainda não se sabe quem é); preenchido = cadastro, já com a senha conferida.
  async function guardarDesafio(desafio, usuarioId = null) {
    await db.query('delete from desafios_chave where expira_em < now()');
    await db.query("insert into desafios_chave (desafio, usuario_id, expira_em) values ($1, $2, now() + interval '5 minutes')", [desafio, usuarioId]);
  }
  // Apaga ao conferir: o mesmo desafio nunca vale duas vezes.
  async function usarDesafio(desafio, usuarioId = null) {
    const { rows } = await db.query('delete from desafios_chave where desafio = $1 and usuario_id is not distinct from $2 and expira_em > now() returning desafio', [String(desafio), usuarioId]);
    return rows.length === 1;
  }

  // ---------- entrar ----------
  app.post('/api/entrar/chave/opcoes', limite, async (req, reply) => {
    if (!site) return semEndereco(reply);
    const opcoes = await generateAuthenticationOptions({ rpID: site.hostname, userVerification: 'required', timeout: 120000 });
    await guardarDesafio(opcoes.challenge);
    return opcoes;
  });

  app.post('/api/entrar/chave', limite, async (req, reply) => {
    if (!site) return semEndereco(reply);
    const r = req.body || {};
    const { rows } = await db.query(
      `select c.id as chave_id, c.credencial, c.chave_publica, c.contador, c.nome as aparelho, u.*
       from chaves_acesso c join usuarios u on u.id = c.usuario_id where c.credencial = $1 and u.is_owner`,
      [String(r.id || '')],
    );
    const u = rows[0];
    if (!u) return reply.code(401).send({ erro: 'Este aparelho não está cadastrado. Entre com o usuário e a senha.', codigo: 'chave_desconhecida' });
    const v = await verifyAuthenticationResponse({
      response: r,
      expectedChallenge: (d) => usarDesafio(d),
      expectedOrigin: site.origin,
      expectedRPID: site.hostname,
      requireUserVerification: true,
      credential: { id: u.credencial, publicKey: new Uint8Array(Buffer.from(u.chave_publica, 'base64url')), counter: Number(u.contador) },
    }).catch(() => null);
    const dona = Buffer.from(String(r.response?.userHandle || ''), 'base64url').toString();
    if (!v?.verified || dona !== u.id) {
      await store.registrar({ usuario: u, acao: `não conseguiu entrar com o aparelho cadastrado (${u.aparelho})`, ip: req.ip });
      return reply.code(401).send({ erro: 'Não foi possível confirmar este aparelho. Tente de novo ou entre com o usuário e a senha.' });
    }
    if (!u.ativo || !papelDoUsuario(u, store.config())) return reply.code(403).send({ erro: 'Seu acesso está desativado. Fale com a administração da clínica.' });
    await db.query('update chaves_acesso set contador = $1, usado_em = now() where id = $2', [v.authenticationInfo.newCounter, u.chave_id]);
    await db.query('update usuarios set ultimo_login = now() where id = $1', [u.id]);
    await store.registrar({ usuario: u, acao: `entrou com o aparelho cadastrado (${u.aparelho})`, ip: req.ip });
    const s = await criarSessao(db, cfg, u.id, req);
    gravarCookie(reply, cfg, s.token, s.expira);
    return { ok: true };
  });

  // ---------- aparelhos cadastrados (Minha conta) ----------
  app.get('/api/eu/chaves', { preHandler: soDono }, async (req) => {
    const { rows } = await db.query('select id, nome, criado_em as "criadoEm", usado_em as "usadoEm" from chaves_acesso where usuario_id = $1 order by criado_em', [req.usuario.id]);
    return rows;
  });

  // Cadastrar um aparelho dá acesso sem senha, então exige a senha e, com as 2 etapas ligadas, um código novo.
  app.post('/api/eu/chaves/opcoes', { ...limite, preHandler: soDono }, async (req, reply) => {
    if (!site) return semEndereco(reply);
    const u = req.usuario;
    const { senha, codigo } = req.body || {};
    if (u.bloqueado_ate && new Date(u.bloqueado_ate) > new Date()) return reply.code(429).send({ erro: 'Muitas tentativas erradas. Espere 15 minutos.' });
    if (!(await conferirSenha(senha, u.senha_hash))) {
      await contarFalha(u, req.ip, 'errou a senha ao cadastrar um aparelho', 'senhas erradas');
      return reply.code(400).send({ erro: 'A senha não confere.' });
    }
    if (u.totp_segredo) {
      const passo = conferirTotp(segredos.decifrar(u.totp_segredo), codigo, Number(u.totp_ultimo ?? -1));
      if (passo === null) {
        await contarFalha(u, req.ip, 'errou o código de 2 etapas ao cadastrar um aparelho', 'códigos de 2 etapas errados');
        return reply.code(400).send({ erro: 'Código incorreto ou já usado. Espere aparecer o próximo no aplicativo e digite de novo.' });
      }
      await db.query('update usuarios set totp_ultimo = $1 where id = $2', [passo, u.id]);
    }
    const { rows } = await db.query('select credencial from chaves_acesso where usuario_id = $1', [u.id]);
    if (rows.length >= MAXIMO) return reply.code(400).send({ erro: `Você já tem ${MAXIMO} aparelhos cadastrados. Remova um antes.` });
    const opcoes = await generateRegistrationOptions({
      rpName: store.config().nome || 'Soft Laser', rpID: site.hostname,
      userID: new TextEncoder().encode(u.id), userName: u.login, userDisplayName: u.nome,
      authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
      excludeCredentials: rows.map((c) => ({ id: c.credencial })),
      supportedAlgorithmIDs: ALGORITMOS, timeout: 120000,
    });
    await guardarDesafio(opcoes.challenge, u.id);
    return opcoes;
  });

  app.post('/api/eu/chaves', { ...limite, preHandler: soDono }, async (req, reply) => {
    if (!site) return semEndereco(reply);
    const u = req.usuario;
    const v = await verifyRegistrationResponse({
      response: req.body || {}, expectedChallenge: (d) => usarDesafio(d, u.id), expectedOrigin: site.origin, expectedRPID: site.hostname,
      requireUserVerification: true, supportedAlgorithmIDs: ALGORITMOS,
    }).catch(() => null);
    if (!v?.verified) return reply.code(400).send({ erro: 'Não foi possível cadastrar este aparelho. Comece de novo.' });
    const { credential } = v.registrationInfo;
    const id = novoId(); const nome = nomeAparelho(req.headers['user-agent']);
    const { rows } = await db.query(
      'insert into chaves_acesso (id, usuario_id, credencial, chave_publica, contador, nome) values ($1,$2,$3,$4,$5,$6) on conflict (credencial) do nothing returning id',
      [id, u.id, credential.id, Buffer.from(credential.publicKey).toString('base64url'), credential.counter, nome],
    );
    if (!rows.length) return reply.code(409).send({ erro: 'Este aparelho já está cadastrado.' });
    await store.registrar({ usuario: u, acao: `cadastrou um aparelho para entrar com Face ID ou digital (${nome})`, ip: req.ip });
    avisos?.notificar({ usuarios: [u.id] }, { titulo: `${nome} cadastrado no seu login`, corpo: 'Não foi você? Remova em Minha conta.', url: '/sistema#painel', tag: 'seguranca', item: { tipo: 'tela', id: 'conta' } });
    return { ok: true, id };
  });

  // Aparelho perdido ou trocado: além de não entrar mais, as sessões abertas nos outros aparelhos terminam.
  app.delete('/api/eu/chaves/:id', { preHandler: soDono }, async (req, reply) => {
    const { rows } = await db.query('delete from chaves_acesso where id = $1 and usuario_id = $2 returning nome', [req.params.id, req.usuario.id]);
    if (!rows.length) return reply.code(404).send({ erro: 'Aparelho não encontrado.' });
    await db.query('delete from sessoes where usuario_id = $1 and token_hash <> $2', [req.usuario.id, req.usuario.token_hash]);
    await store.registrar({ usuario: req.usuario, acao: `removeu um aparelho cadastrado (${rows[0].nome})`, ip: req.ip });
    return { ok: true };
  });
}
