// Entrar com Face ID / digital (chave de acesso): só o login principal cadastra, e nada passa sem a assinatura do aparelho.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { lerConfig } from '../server/config.js';
import { criarApp } from '../server/app.js';
import { codigoTotp } from '../server/seguranca.js';

const ORIGEM = 'https://crm.exemplo.com';
const SENHA = 'umaSenhaBoa1';
let app, dono, vendas, ip = 0;
const sha = (b) => crypto.createHash('sha256').update(b).digest();
const cookieDe = (res) => [].concat(res.headers['set-cookie'] || []).find((x) => x.startsWith('sl_sessao='))?.split(';')[0];
// Cada pedido sai de um IP diferente, para não esbarrar no limite de tentativas por minuto.
const req = (method, url, cookie, payload, extra = {}) => app.inject({
  method, url, payload, headers: { 'x-sl': '1', ...(cookie ? { cookie } : {}), ...extra }, remoteAddress: `198.51.100.${(ip = (ip + 1) % 250) + 1}`,
});
const chaves = async () => (await req('GET', '/api/eu/chaves', dono)).json();

// Celular de mentira: faz o mesmo que o iPhone (guarda a chave privada e assina o desafio do servidor).
class Celular {
  constructor() {
    this.id = crypto.randomBytes(20);
    const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
    this.priv = privateKey;
    const { x, y } = publicKey.export({ format: 'jwk' });
    this.cose = Buffer.concat([Buffer.from('a5010203262001215820', 'hex'), Buffer.from(x, 'base64url'), Buffer.from('225820', 'hex'), Buffer.from(y, 'base64url')]);
  }
  dados(tipo, desafio, origem) { return Buffer.from(JSON.stringify({ type: tipo, challenge: desafio, origin: origem, crossOrigin: false })); }
  auth(rp, flags, resto = Buffer.alloc(0)) { return Buffer.concat([sha(rp), Buffer.from([flags]), Buffer.alloc(4), resto]); }
  cadastrar(op, { origem = ORIGEM, flags = 0x45 } = {}) {
    this.dono = op.user.id;
    const tam = Buffer.alloc(2); tam.writeUInt16BE(this.id.length);
    const auth = this.auth(op.rp.id, flags, Buffer.concat([Buffer.alloc(16), tam, this.id, this.cose]));
    const attestationObject = Buffer.concat([Buffer.from('a363666d74646e6f6e656761747453746d74a068617574684461746158', 'hex'), Buffer.from([auth.length]), auth]);
    return this.pacote({ clientDataJSON: this.dados('webauthn.create', op.challenge, origem), attestationObject });
  }
  entrar(op, { origem = ORIGEM, rp = op.rpId, flags = 0x05, dono = this.dono, priv = this.priv } = {}) {
    const authenticatorData = this.auth(rp, flags);
    const clientDataJSON = this.dados('webauthn.get', op.challenge, origem);
    const signature = crypto.sign('sha256', Buffer.concat([authenticatorData, sha(clientDataJSON)]), priv);
    return this.pacote({ clientDataJSON, authenticatorData, signature, userHandle: Buffer.from(dono, 'base64url') });
  }
  pacote(resposta) {
    const id = this.id.toString('base64url');
    return { id, rawId: id, type: 'public-key', clientExtensionResults: {}, response: Object.fromEntries(Object.entries(resposta).map(([k, v]) => [k, v.toString('base64url')])) };
  }
}
const IPHONE = { 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X)' };
const opcoesEntrar = async () => (await req('POST', '/api/entrar/chave/opcoes', null, {})).json();
async function cadastrar(cel, corpo = { senha: SENHA }) {
  const op = await req('POST', '/api/eu/chaves/opcoes', dono, corpo);
  assert.equal(op.statusCode, 200, op.body);
  return req('POST', '/api/eu/chaves', dono, cel.cadastrar(op.json()), IPHONE);
}

before(async () => {
  app = await criarApp(lerConfig({ databaseUrl: process.env.TEST_DATABASE_URL || '', dataDir: 'memory://', logger: false, publicUrl: ORIGEM }));
  dono = cookieDe(await req('POST', '/api/configurar', null, { nome: 'Dono', login: 'dono', senha: SENHA }));
  await req('PUT', '/api/dados/config/clinica', dono, { nome: 'Clínica Teste', profissionais: [{ id: 'm1', nome: 'Vera', funcao: 'vendas', ativo: true }, { id: 'm2', nome: 'Bia', funcao: 'admin', ativo: true }] });
  const c = await req('POST', '/api/admin/usuarios', dono, { membroId: 'm1', login: 'vera' });
  vendas = cookieDe(await req('POST', '/api/entrar', null, { login: 'vera', senha: c.json().senhaTemporaria }));
  await req('POST', '/api/eu/senha', vendas, { atual: c.json().senhaTemporaria, nova: 'senhaPessoal9' });
});
after(async () => { await app.close(); });

test('cadastra o celular e entra só com ele, sem senha nem código', async () => {
  const cel = new Celular();
  assert.equal((await cadastrar(cel)).statusCode, 200);
  const [c] = await chaves();
  assert.equal(c.nome, 'iPhone');
  assert.equal(c.credencial, undefined, 'a tela não recebe a credencial nem a chave pública');

  const op = await opcoesEntrar();
  assert.equal(op.rpId, 'crm.exemplo.com');
  assert.equal(op.userVerification, 'required');
  assert.equal(op.allowCredentials?.length || 0, 0, 'quem não entrou não descobre quais aparelhos existem');
  const resposta = cel.entrar(op);
  const r = await req('POST', '/api/entrar/chave', null, resposta);
  assert.equal(r.statusCode, 200, r.body);
  assert.match([].concat(r.headers['set-cookie'])[0], /HttpOnly; Secure; SameSite=Strict/);
  assert.equal((await req('GET', '/api/eu', cookieDe(r))).json().login, 'dono');
  assert.ok((await chaves())[0].usadoEm);
  assert.ok((await req('GET', '/api/admin/historico', dono)).json().some((h) => /entrou com o aparelho cadastrado \(iPhone\)/.test(h.acao)));

  const de_novo = await req('POST', '/api/entrar/chave', null, resposta);
  assert.equal(de_novo.statusCode, 401, 'a mesma resposta não vale duas vezes');
  assert.equal(cookieDe(de_novo), undefined);
});

test('recusa página falsa, outro endereço, sem o rosto, assinatura errada e aparelho desconhecido', async () => {
  const cel = new Celular();
  assert.equal((await cadastrar(cel)).statusCode, 200);
  const outro = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey;
  const casos = {
    'página falsa': { origem: 'https://crm-exemplo.com' },
    'endereço vizinho': { origem: 'https://painel.exemplo.com' },
    'chave de outro endereço': { rp: 'exemplo.com' },
    'sem conferir o rosto': { flags: 0x01 },
    'assinatura de outra chave': { priv: outro },
    'chave dizendo ser de outra pessoa': { dono: Buffer.from('outra').toString('base64url') },
  };
  for (const [nome, op] of Object.entries(casos)) {
    const r = await req('POST', '/api/entrar/chave', null, cel.entrar(await opcoesEntrar(), op));
    assert.equal(r.statusCode, 401, nome);
    assert.equal(cookieDe(r), undefined, nome);
  }
  const inventado = await req('POST', '/api/entrar/chave', null, cel.entrar({ challenge: crypto.randomBytes(32).toString('base64url'), rpId: 'crm.exemplo.com' }));
  assert.equal(inventado.statusCode, 401, 'desafio que o servidor não criou');
  const estranho = new Celular(); estranho.dono = cel.dono;
  const r = await req('POST', '/api/entrar/chave', null, estranho.entrar(await opcoesEntrar()));
  assert.equal(r.statusCode, 401);
  assert.equal(r.json().codigo, 'chave_desconhecida');
  for (const lixo of [{}, { id: {} }, { id: cel.id.toString('base64url') }, { id: cel.id.toString('base64url'), rawId: cel.id.toString('base64url'), type: 'public-key', response: { clientDataJSON: 'x' } }]) {
    assert.equal((await req('POST', '/api/entrar/chave', null, lixo)).statusCode, 401);
  }
  // Desafio vencido.
  const op = await opcoesEntrar();
  await app.db.query("update desafios_chave set expira_em = now() - interval '1 second'");
  assert.equal((await req('POST', '/api/entrar/chave', null, cel.entrar(op))).statusCode, 401);
  // Desafio de cadastro não serve para entrar.
  const cad = (await req('POST', '/api/eu/chaves/opcoes', dono, { senha: SENHA })).json();
  assert.equal((await req('POST', '/api/entrar/chave', null, cel.entrar({ challenge: cad.challenge, rpId: 'crm.exemplo.com' }))).statusCode, 401);
  // E o certo continua entrando.
  assert.equal((await req('POST', '/api/entrar/chave', null, cel.entrar(await opcoesEntrar()))).statusCode, 200);
});

test('só o login principal cadastra, e com a senha', async () => {
  for (const [m, u] of [['GET', '/api/eu/chaves'], ['POST', '/api/eu/chaves/opcoes'], ['POST', '/api/eu/chaves'], ['DELETE', '/api/eu/chaves/x']]) {
    assert.equal((await req(m, u, vendas, m === 'POST' ? { senha: 'senhaPessoal9' } : undefined)).statusCode, 403, `${m} ${u} para a equipe`);
    assert.equal((await req(m, u, null, m === 'POST' ? {} : undefined)).statusCode, 401, `${m} ${u} sem entrar`);
  }
  // Outra pessoa com perfil de administração também não.
  const c = await req('POST', '/api/admin/usuarios', dono, { membroId: 'm2', login: 'bia' });
  const bia = cookieDe(await req('POST', '/api/entrar', null, { login: 'bia', senha: c.json().senhaTemporaria }));
  await req('POST', '/api/eu/senha', bia, { atual: c.json().senhaTemporaria, nova: 'senhaPessoal9' });
  assert.equal((await req('GET', '/api/admin/usuarios', bia)).statusCode, 200);
  assert.equal((await req('POST', '/api/eu/chaves/opcoes', bia, { senha: 'senhaPessoal9' })).statusCode, 403);

  assert.equal((await req('POST', '/api/eu/chaves/opcoes', dono, { senha: 'errada' })).statusCode, 400);
  // Sem passar pela senha não há desafio válido para o cadastro.
  const antes = (await chaves()).length;
  const cel = new Celular();
  const op = await opcoesEntrar();
  assert.equal((await req('POST', '/api/eu/chaves', dono, cel.cadastrar({ ...op, rp: { id: op.rpId }, user: { id: 'eA' } }))).statusCode, 400);
  // Cadastro sem conferir o rosto é recusado.
  const ok = (await req('POST', '/api/eu/chaves/opcoes', dono, { senha: SENHA })).json();
  assert.equal((await req('POST', '/api/eu/chaves', dono, cel.cadastrar(ok, { flags: 0x41 }))).statusCode, 400);
  assert.equal((await chaves()).length, antes);
  // Pedido vindo de outro site (sem o cabeçalho do sistema) é bloqueado.
  assert.equal((await app.inject({ method: 'POST', url: '/api/entrar/chave/opcoes', payload: {} })).statusCode, 403);
});

test('com as 2 etapas ligadas, cadastrar pede o código e a senha com código segue como reserva', async () => {
  const seg = (await req('POST', '/api/eu/2fa/iniciar', dono, { senha: SENHA })).json().segredo.replace(/\s/g, '');
  const passo = Math.floor(Date.now() / 30000);
  assert.equal((await req('POST', '/api/eu/2fa/ativar', dono, { codigo: codigoTotp(seg, passo - 1) })).statusCode, 200);
  assert.equal((await req('POST', '/api/eu/chaves/opcoes', dono, { senha: SENHA })).statusCode, 400, 'sem o código');
  assert.equal((await req('POST', '/api/eu/chaves/opcoes', dono, { senha: SENHA, codigo: codigoTotp(seg, passo - 1) })).statusCode, 400, 'código já usado');
  const cel = new Celular();
  assert.equal((await cadastrar(cel, { senha: SENHA, codigo: codigoTotp(seg, passo) })).statusCode, 200);
  assert.equal((await req('POST', '/api/entrar/chave', null, cel.entrar(await opcoesEntrar()))).statusCode, 200, 'o celular entra sem código');
  // Reserva: a senha sozinha continua pedindo o código.
  const r = await req('POST', '/api/entrar', null, { login: 'dono', senha: SENHA });
  assert.equal(r.json().precisaCodigo, true);
  assert.equal(cookieDe(r), undefined);
  const e = await req('POST', '/api/entrar', null, { login: 'dono', senha: SENHA, codigo: codigoTotp(seg, passo + 1) });
  assert.equal(e.json().temChave, true);
});

test('errar a senha no cadastro também trava o login, mas o celular cadastrado ainda entra', async () => {
  await app.db.query('update usuarios set totp_segredo = null, falhas = 0 where is_owner');
  const cel = new Celular();
  assert.equal((await cadastrar(cel)).statusCode, 200);
  for (let i = 0; i < 5; i++) assert.equal((await req('POST', '/api/eu/chaves/opcoes', dono, { senha: 'errada' })).statusCode, 400);
  assert.equal((await req('POST', '/api/eu/chaves/opcoes', dono, { senha: SENHA })).statusCode, 429);
  assert.equal((await req('POST', '/api/entrar', null, { login: 'dono', senha: SENHA })).statusCode, 429);
  assert.equal((await req('POST', '/api/entrar/chave', null, cel.entrar(await opcoesEntrar()))).statusCode, 200);
  await app.db.query('update usuarios set bloqueado_ate = null');
});

test('remover o aparelho tira o acesso dele e encerra as outras sessões; nova senha pela administração apaga todos', async () => {
  const cel = new Celular();
  const { id } = (await cadastrar(cel)).json();
  const sessao = cookieDe(await req('POST', '/api/entrar/chave', null, cel.entrar(await opcoesEntrar())));
  assert.equal((await req('DELETE', `/api/eu/chaves/${id}`, dono)).statusCode, 200);
  assert.equal((await req('GET', '/api/eu', sessao)).statusCode, 401, 'celular perdido sai na hora');
  assert.equal((await req('GET', '/api/eu', dono)).statusCode, 200);
  assert.equal((await req('POST', '/api/entrar/chave', null, cel.entrar(await opcoesEntrar()))).statusCode, 401);
  assert.equal((await req('DELETE', `/api/eu/chaves/${id}`, dono)).statusCode, 404);

  assert.ok((await chaves()).length > 0);
  const eu = (await req('GET', '/api/eu', dono)).json();
  await req('POST', `/api/admin/usuarios/${eu.id}/redefinir`, dono, {});
  assert.equal((await app.db.query('select 1 from chaves_acesso')).rows.length, 0);
});

test('emergência do celular perdido (RESETAR_2FA) apaga os aparelhos cadastrados', async (t) => {
  if (process.env.TEST_DATABASE_URL) return t.skip('usa o banco embutido em pasta');
  const { mkdtempSync, rmSync } = await import('node:fs');
  const pasta = mkdtempSync(`${(await import('node:os')).tmpdir()}/sl-chave-`);
  const conf = (o = {}) => lerConfig({ databaseUrl: '', dataDir: pasta, logger: false, publicUrl: ORIGEM, copiaAutomatica: false, ...o });
  let a = await criarApp(conf());
  try {
    await a.inject({ method: 'POST', url: '/api/configurar', payload: { nome: 'Dono', login: 'dono', senha: SENHA }, headers: { 'x-sl': '1' } });
    await a.db.query("insert into chaves_acesso (id, usuario_id, credencial, chave_publica, nome) select 'c1', id, 'cred', 'pub', 'iPhone' from usuarios");
    await a.close();
    a = await criarApp(conf({ resetar2fa: 'dono' }));
    assert.equal((await a.db.query('select 1 from chaves_acesso')).rows.length, 0);
  } finally { await a.close(); rmSync(pasta, { recursive: true, force: true }); }
});
