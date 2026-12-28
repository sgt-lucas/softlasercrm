// Avisos no celular (Web Push): o servidor só se conecta aos serviços de aviso dos navegadores.
// Antes, qualquer login cadastrava um endereço https qualquer (rede interna, IP da nuvem) e o servidor
// abria conexão para ele a cada aviso.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import crypto from 'node:crypto';
import { lerConfig } from '../server/config.js';
import { criarApp } from '../server/app.js';
import { endpointPushValido } from '../server/avisos.js';

let app, alvo, aplicadora; const conexoes = [];
const H = { 'x-sl': '1' };
const cookieDe = (res) => { const c = res.headers['set-cookie']; return (Array.isArray(c) ? c : [c]).find((x) => x && x.startsWith('sl_sessao=')).split(';')[0]; };
const req = (m, u, ck, p) => app.inject({ method: m, url: u, payload: p, headers: { ...H, ...(ck ? { cookie: ck } : {}) } });
const ecdh = crypto.createECDH('prime256v1'); ecdh.generateKeys();
const KEYS = { p256dh: ecdh.getPublicKey().toString('base64url'), auth: crypto.randomBytes(16).toString('base64url') };

before(async () => {
  alvo = net.createServer((s) => { conexoes.push(1); s.destroy(); });
  await new Promise((r) => alvo.listen(0, '127.0.0.1', r));
  app = await criarApp(lerConfig({ databaseUrl: process.env.TEST_DATABASE_URL || '', dataDir: 'memory://', logger: false, publicUrl: 'https://crm.exemplo.com', codigoInstalacao: '' }));
  const admin = cookieDe(await req('POST', '/api/configurar', null, { nome: 'Admin', login: 'admin', senha: 'umaSenhaBoa1' }));
  await req('PUT', '/api/dados/config/clinica', admin, { nome: 'Teste', profissionais: [{ id: 'ma', nome: 'Ana', funcao: 'aplicadora', ativo: true }] });
  const c = (await req('POST', '/api/admin/usuarios', admin, { membroId: 'ma', login: 'ana' })).json();
  const ck = cookieDe(await req('POST', '/api/entrar', null, { login: 'ana', senha: c.senhaTemporaria }));
  await req('POST', '/api/eu/senha', ck, { atual: c.senhaTemporaria, nova: 'senhaPessoal9' });
  aplicadora = ck;
});
after(async () => { await app.close(); alvo.close(); });

test('endereços dos serviços de aviso dos navegadores valem', () => {
  for (const ep of [
    'https://fcm.googleapis.com/fcm/send/abc', 'https://fcm.googleapis.com/wp/abc', 'https://android.googleapis.com/gcm/send/abc',
    'https://updates.push.services.mozilla.com/wpush/v2/abc', 'https://updates.push.services.mozilla.com:443/wpush/v2/abc',
    'https://web.push.apple.com/QGabc', 'https://wns2-par02p.notify.windows.com/w/?token=abc',
  ]) assert.equal(endpointPushValido(ep), true, ep);
});

test('endereço interno, IP, porta, http ou domínio parecido não valem', () => {
  for (const ep of [
    'https://169.254.169.254/latest/meta-data/', 'https://10.0.0.1:8443/admin', 'https://127.0.0.1:5432/', 'https://localhost/',
    'http://fcm.googleapis.com/fcm/send/abc', 'https://fcm.googleapis.com:8443/x', 'https://fcm.googleapis.com.atacante.com/x',
    'https://atacantefcm.googleapis.com.evil/x', 'https://user:senha@fcm.googleapis.com/x', 'https://push.apple.com.evil.com/x', 'nada', '',
  ]) assert.equal(endpointPushValido(ep), false, ep);
});

test('a inscrição com endereço interno é recusada', async () => {
  for (const ep of ['https://169.254.169.254/latest/meta-data/', `https://127.0.0.1:${alvo.address().port}/x`]) {
    assert.equal((await req('POST', '/api/push/inscrever', aplicadora, { sub: { endpoint: ep, keys: KEYS } })).statusCode, 400, ep);
  }
});

test('inscrição antiga com endereço interno é apagada e o servidor não se conecta', async () => {
  const ep = `https://127.0.0.1:${alvo.address().port}/servico-interno`;
  const { rows } = await app.db.query("select id from usuarios where login = 'ana'");
  await app.db.query("insert into docs (col, id, data) values ('_push', 'antiga', $1::jsonb)", [JSON.stringify({ userId: rows[0].id, sub: { endpoint: ep, keys: KEYS } })]);
  const antes = conexoes.length;
  await req('POST', '/api/push/teste', aplicadora);
  await new Promise((r) => setTimeout(r, 1000));
  assert.equal(conexoes.length, antes, 'nenhuma conexão para o endereço interno');
  assert.equal((await app.db.query("select count(*)::int n from docs where col = '_push' and id = 'antiga'")).rows[0].n, 0, 'inscrição ruim apagada');
});
