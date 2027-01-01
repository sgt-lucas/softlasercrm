// Central de avisos: cada aviso fica guardado por pessoa (90 dias), com o item a que se refere.
// Dados todos inventados.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { lerConfig } from '../server/config.js';
import { criarApp } from '../server/app.js';

let app, admin, gerente, vendas, aplicadora;
const ids = {};

function cookieDe(res) {
  const c = res.headers['set-cookie'];
  return (Array.isArray(c) ? c : [c]).find((x) => x && x.startsWith('sl_sessao=')).split(';')[0];
}
const req = (method, url, cookie, payload) => app.inject({ method, url, payload, headers: { 'x-sl': '1', ...(cookie ? { cookie } : {}) } });
const hoje = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
const lista = async (ck) => (await req('GET', '/api/avisos', ck)).json();
const novaMissao = async (titulo, extra = {}) => (await req('POST', '/api/missoes', gerente, { titulo, resp: ['m2'], prazo: hoje(), ...extra })).json().ids[0];

before(async () => {
  app = await criarApp(lerConfig({ databaseUrl: process.env.TEST_DATABASE_URL || '', dataDir: 'memory://', logger: false, publicUrl: 'https://crm.exemplo.com' }));
  admin = cookieDe(await req('POST', '/api/configurar', null, { nome: 'Admin', login: 'admin', senha: 'umaSenhaBoa1' }));
  await req('PUT', '/api/dados/config/clinica', admin, {
    nome: 'Clínica Teste',
    profissionais: [
      { id: 'm0', nome: 'Gina Gerente', funcao: 'gerente', ativo: true },
      { id: 'm1', nome: 'Vera Vendas', funcao: 'vendas', ativo: true },
      { id: 'm2', nome: 'Ana Aplicadora', funcao: 'aplicadora', ativo: true }],
  });
  const cks = {};
  for (const [membroId, login] of [['m0', 'gina'], ['m1', 'vera'], ['m2', 'ana']]) {
    const c = (await req('POST', '/api/admin/usuarios', admin, { membroId, login })).json();
    const ck = cookieDe(await req('POST', '/api/entrar', null, { login, senha: c.senhaTemporaria }));
    await req('POST', '/api/eu/senha', ck, { atual: c.senhaTemporaria, nova: 'senhaPessoal9' });
    cks[login] = ck;
  }
  ({ gina: gerente, vera: vendas, ana: aplicadora } = cks);
  for (const u of (await app.db.query('select id, login from usuarios')).rows) ids[u.login] = u.id;
});
after(() => app.close());

test('o aviso fica guardado só para quem recebeu, apontando o item', async () => {
  const missao = await novaMissao('Limpar as ponteiras');
  const daAna = await lista(aplicadora);
  assert.equal(daAna.naoLidos, 1);
  assert.equal(daAna.avisos.length, 1);
  const a = daAna.avisos[0];
  assert.equal(a.titulo, 'Nova missão');
  assert.equal(a.corpo, 'Limpar as ponteiras');
  assert.deepEqual(a.item, { tipo: 'missao', id: missao });
  assert.equal(a.lido, false);
  assert.equal(a.resolvido, false);
  assert.ok(a.em);
  assert.equal((await lista(vendas)).avisos.length, 0);
  assert.equal((await lista(gerente)).avisos.length, 0, 'quem criou não recebe');
});

test('abrir marca como lido; só sai das pendentes ao marcar como resolvido, e dá para reabrir', async () => {
  const [a] = (await lista(aplicadora)).avisos;
  assert.equal((await req('POST', `/api/avisos/${a.id}`, aplicadora, { lido: true })).statusCode, 200);
  let depois = await lista(aplicadora);
  assert.equal(depois.naoLidos, 0);
  assert.equal(depois.avisos[0].resolvido, false);
  await req('POST', `/api/avisos/${a.id}`, aplicadora, { resolvido: true });
  assert.equal((await lista(aplicadora)).avisos[0].resolvido, true);
  await req('POST', `/api/avisos/${a.id}`, aplicadora, { resolvido: false });
  assert.equal((await lista(aplicadora)).avisos[0].resolvido, false);
});

test('ninguém vê nem muda o aviso de outra pessoa', async () => {
  const [a] = (await lista(aplicadora)).avisos;
  for (const ck of [vendas, gerente, admin]) {
    assert.equal((await req('POST', `/api/avisos/${a.id}`, ck, { resolvido: true })).statusCode, 404);
  }
  assert.equal((await lista(aplicadora)).avisos[0].resolvido, false);
  assert.equal((await req('GET', '/api/avisos', null)).statusCode, 401);
  assert.equal((await req('POST', '/api/avisos/abc', aplicadora, { lido: true })).statusCode, 404);
});

test('o balão ao vivo leva ao aviso daquela pessoa', async () => {
  const recebidos = [];
  const tela = { usuario: { id: ids.ana }, enviar: (ev, d) => { if (ev === 'aviso') recebidos.push(d); } };
  app.store.assinantes.add(tela);
  await novaMissao('Repor lençóis');
  app.store.assinantes.delete(tela);
  const novo = (await lista(aplicadora)).avisos[0];
  assert.equal(recebidos.length, 1);
  assert.equal(recebidos[0].url, `/sistema#avisos/${novo.id}`);
});

test('o aviso de teste do aparelho não entra no histórico', async () => {
  const antes = (await lista(vendas)).avisos.length;
  await req('POST', '/api/push/teste', vendas);
  assert.equal((await lista(vendas)).avisos.length, antes);
});

test('aviso com mais de 90 dias sai da lista e é apagado', async () => {
  await app.db.query("insert into avisos (usuario_id, em, titulo) values ($1, now() - interval '91 days', 'Antigo')", [ids.ana]);
  assert.ok(!(await lista(aplicadora)).avisos.some((a) => a.titulo === 'Antigo'));
  await novaMissao('Conferir o estoque de gel');
  assert.equal((await app.db.query("select count(*)::int as n from avisos where titulo = 'Antigo'")).rows[0].n, 0);
});

test('se não der para guardar o aviso, o trabalho segue e o balão sai mesmo assim', async () => {
  const recebidos = [];
  const tela = { usuario: { id: ids.ana }, enviar: (ev, d) => { if (ev === 'aviso') recebidos.push(d); } };
  app.store.assinantes.add(tela);
  await app.db.query('alter table avisos rename to avisos_fora');
  try {
    const r = await req('POST', '/api/missoes', gerente, { titulo: 'Ligar o autoclave', resp: ['m2'], prazo: hoje() });
    assert.equal(r.statusCode, 200);
  } finally {
    await app.db.query('alter table avisos_fora rename to avisos');
    app.store.assinantes.delete(tela);
  }
  assert.equal(recebidos.length, 1);
  assert.equal(recebidos[0].url, '/sistema#missoes');
});

test('anonimizar a cliente apaga os avisos com o nome dela', async () => {
  await req('PUT', '/api/dados/clientes/c1', admin, { nome: 'Fulana de Teste', tel: '61900000000' });
  await novaMissao('Ligar para Fulana de Teste');
  await novaMissao('Organizar a recepção');
  const r = await req('POST', '/api/admin/lgpd/clientes/c1/anonimizar', admin, { confirmar: 'ANONIMIZAR', forcar: true });
  assert.equal(r.statusCode, 200, r.body);
  const corpos = (await lista(aplicadora)).avisos.map((a) => a.corpo);
  assert.ok(!corpos.some((c) => c.includes('Fulana')));
  assert.ok(corpos.includes('Organizar a recepção'));
});
