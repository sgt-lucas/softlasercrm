// Senhas (scrypt, nativo do Node), tokens e sessões.
import crypto from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(crypto.scrypt);
const N = 16384, R = 8, P = 1, LEN = 64;

export async function gerarHash(senha) {
  const sal = crypto.randomBytes(16);
  const h = await scrypt(String(senha), sal, LEN, { N, r: R, p: P });
  return `scrypt$${N}$${R}$${P}$${sal.toString('base64')}$${h.toString('base64')}`;
}

export async function conferirSenha(senha, armazenado) {
  try {
    const [alg, n, r, p, sal, hash] = String(armazenado).split('$');
    if (alg !== 'scrypt') return false;
    const esperado = Buffer.from(hash, 'base64');
    const h = await scrypt(String(senha), Buffer.from(sal, 'base64'), esperado.length, { N: +n, r: +r, p: +p });
    return crypto.timingSafeEqual(h, esperado);
  } catch {
    return false;
  }
}

export const token = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url');
export const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
export const novoId = () => crypto.randomBytes(10).toString('base64url');

// Senha temporária fácil de ditar: 3 grupos de letras e números sem caracteres ambíguos.
export function senhaTemporaria() {
  const abc = 'abcdefghjkmnpqrstuvwxyz23456789';
  const b = crypto.randomBytes(12);
  let s = '';
  for (let i = 0; i < 12; i++) s += abc[b[i] % abc.length] + (i === 3 || i === 7 ? '-' : '');
  return s;
}

// Senhas muito usadas (e variações com números no fim) que caem em segundos num ataque.
const COMUNS = /^(12345678|87654321|senha|password|qwerty|abc123|softlaser|laser|clinica|depilacao|admin|mudar|trocar|brasil|iloveyou)[\d!@#.]*$/i;

export function senhaFraca(s) {
  s = String(s || '');
  if (s.length < 8) return 'A senha precisa ter pelo menos 8 caracteres.';
  if (/^(.)\1+$/.test(s) || COMUNS.test(s) || /^\d+$/.test(s)) return 'Escolha uma senha menos óbvia (não use só números nem senhas comuns).';
  return null;
}

export const COOKIE = 'sl_sessao';

export async function criarSessao(db, cfg, usuarioId, req) {
  const t = token();
  const expira = new Date(Date.now() + cfg.sessaoHoras * 3600e3);
  await db.query(
    'insert into sessoes (token_hash, usuario_id, expira_em, ip, user_agent) values ($1,$2,$3,$4,$5)',
    [sha256(t), usuarioId, expira, req.ip, String(req.headers['user-agent'] || '').slice(0, 300)],
  );
  await db.query('delete from sessoes where expira_em < now()');
  return { token: t, expira };
}

export function gravarCookie(reply, cfg, t, expira) {
  reply.setCookie(COOKIE, t, {
    path: '/', httpOnly: true, sameSite: 'strict', secure: cfg.cookieSecure, expires: expira,
  });
}

// Lê a sessão do cookie e renova o prazo (no máximo a cada 5 min): a sessão só vence
// depois de "sessaoHoras" sem uso, e não mais no meio do expediente. Mesmo em uso, toda sessão
// termina "sessaoMaxDias" depois do login (um aparelho esquecido logado não fica aberto para sempre).
export async function sessaoDaRequisicao(db, cfg, req, reply) {
  const t = req.cookies?.[COOKIE];
  if (!t) return null;
  const { rows } = await db.query(
    `select s.token_hash, s.expira_em, u.* from sessoes s join usuarios u on u.id = s.usuario_id
     where s.token_hash = $1 and s.expira_em > now() and s.criado_em > now() - make_interval(days => $2)`,
    [sha256(t), cfg.sessaoMaxDias || 7],
  );
  const u = rows[0];
  if (!u || !u.ativo) return null;
  const restante = new Date(u.expira_em).getTime() - Date.now();
  if (restante < cfg.sessaoHoras * 3600e3 - 5 * 60e3) {
    const expira = new Date(Date.now() + cfg.sessaoHoras * 3600e3);
    await db.query('update sessoes set expira_em = $1 where token_hash = $2', [expira, u.token_hash]);
    if (reply) gravarCookie(reply, cfg, t, expira);
  }
  return u;
}

// ---------- Verificação em 2 etapas (TOTP, RFC 6238) ----------
// Código de 6 números que muda a cada 30 s, gerado por um aplicativo no celular
// (Google Authenticator, Microsoft Authenticator, Authy…). Sem dependências externas.
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32(buf) {
  let bits = 0, valor = 0, out = '';
  for (const b of buf) {
    valor = (valor << 8) | b; bits += 8;
    while (bits >= 5) { out += B32[(valor >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += B32[(valor << (5 - bits)) & 31];
  return out;
}

export function deBase32(s) {
  const limpo = String(s || '').toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0, valor = 0; const out = [];
  for (const c of limpo) {
    valor = (valor << 5) | B32.indexOf(c); bits += 5;
    if (bits >= 8) { out.push((valor >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}

export const novoSegredoTotp = () => base32(crypto.randomBytes(20));

export function codigoTotp(segredo, passo) {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(passo));
  const h = crypto.createHmac('sha1', deBase32(segredo)).update(msg).digest();
  const o = h[h.length - 1] & 15;
  const n = ((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 1e6).padStart(6, '0');
}

// Confere o código aceitando 30 s de diferença no relógio do celular. Devolve o passo usado
// (para impedir que o mesmo código seja usado duas vezes) ou null.
export function conferirTotp(segredo, codigo, ultimoPasso = -1, agora = Date.now()) {
  const c = String(codigo || '').replace(/\D/g, '');
  if (c.length !== 6 || !segredo) return null;
  const atual = Math.floor(agora / 30000);
  for (const d of [0, -1, 1]) {
    const passo = atual + d;
    if (passo <= ultimoPasso) continue;
    if (crypto.timingSafeEqual(Buffer.from(codigoTotp(segredo, passo)), Buffer.from(c))) return passo;
  }
  return null;
}
