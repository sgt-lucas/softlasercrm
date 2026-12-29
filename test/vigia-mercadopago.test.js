// Aviso de falha na conferência automática do Mercado Pago (parcelas e pedidos do site), com um Mercado Pago de mentira.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { lerConfig } from '../server/config.js';
import { criarApp } from '../server/app.js';

const TOKEN = 'TEST-1234567890123456789012345678901234';
let app, mock, admin, vendas, aplicadora;
let modo = 'ok'; // como o Mercado Pago responde à consulta de pagamentos
let buscas = [];
const pagamentosMP = {};
const avisos = []; // o que chegou na tela da administração

const cookieDe = (res) => [res.headers['set-cookie']].flat().find((x) => x?.startsWith('sl_sessao=')).split(';')[0];
const req = (method, url, cookie, payload) => app.inject({ method, url, payload, headers: { 'x-sl': '1', ...(cookie ? { cookie } : {}) } });
const colecoes = async (cookie = admin) => (await req('GET', '/api/dados', cookie)).json().colecoes;
const situacao = async () => (await colecoes()).monitor.find((m) => m.id === 'mercadopago');
const parcelas = () => app.conferirMercadoPago();
const pedidos = () => app.rodadaPedidosSite();

before(async () => {
  mock = http.createServer((rq, rs) => {
    rq.resume();
    rq.on('end', () => {
      const ok = (o, s = 200) => { rs.writeHead(s, { 'content-type': 'application/json' }); rs.end(JSON.stringify(o)); };
      const u = new URL(rq.url, 'http://x');
      if (u.pathname === '/users/me') return ok({ id: 1, nickname: 'CLINICA' });
      if (u.pathname === '/checkout/preferences') return ok({ id: 'pref-1', init_point: 'https://mp/checkout' }, 201);
      if (u.pathname !== '/v1/payments/search') return ok({ message: 'rota desconhecida' }, 404);
      const ref = u.searchParams.get('external_reference'); buscas.push(ref);
      if (modo === 'fora') return ok({ message: 'internal error' }, 500);
      if (modo === 'credencial') return ok({ message: 'invalid token' }, 401);
      if (modo === 'mudo') return rq.socket.destroy();
      if (modo === 'pagina') { rs.writeHead(200, { 'content-type': 'text/html' }); return rs.end('<html>manutenção</html>'); }
      ok({ results: Object.values(pagamentosMP).filter((p) => p.external_reference === ref) });
    });
  });
  await new Promise((r) => mock.listen(0, '127.0.0.1', r));
  app = await criarApp(lerConfig({ databaseUrl: process.env.TEST_DATABASE_URL || '', dataDir: 'memory://', logger: false, publicUrl: 'https://softlaser.exemplo.com.br', mpBase: `http://127.0.0.1:${mock.address().port}`, codigoInstalacao: '' }));
  admin = cookieDe(await req('POST', '/api/configurar', null, { nome: 'Admin', login: 'admin', senha: 'umaSenhaBoa1' }));
  await req('PUT', '/api/dados/config/clinica', admin, {
    nome: 'Clínica Teste', contas: [{ id: 'ct1', nome: 'Mercado Pago', tipo: 'gateway' }],
    profissionais: [{ id: 'm1', nome: 'Vera', funcao: 'vendas', ativo: true }, { id: 'm2', nome: 'Ana', funcao: 'aplicadora', ativo: true }],
    areas: [{ id: 'a1', nome: 'Axilas', preco: 120, duracao: 15 }], site: { whatsapp: '(61) 99999-0000' },
  });
  for (const [membroId, login] of [['m1', 'vera'], ['m2', 'ana']]) {
    const c = (await req('POST', '/api/admin/usuarios', admin, { membroId, login })).json();
    const ck = cookieDe(await req('POST', '/api/entrar', null, { login, senha: c.senhaTemporaria }));
    await req('POST', '/api/eu/senha', ck, { atual: c.senhaTemporaria, nova: 'senhaPessoal9' });
    if (login === 'vera') vendas = ck; else aplicadora = ck;
  }
  const { rows } = await app.db.query('select id, is_owner, ativo from usuarios where is_owner');
  app.store.assinantes.add({ usuario: rows[0], enviar: (evento, d) => { if (evento === 'aviso') avisos.push(d); }, fechar() {} });
});
after(async () => { await app.close(); mock.close(); });

// Cada teste começa com o Mercado Pago ligado e funcionando, sem falha anterior e sem cobrança em aberto.
beforeEach(async () => {
  modo = 'ok';
  await req('PUT', '/api/admin/mercadopago', admin, { token: TOKEN });
  await app.db.query("delete from docs where col in ('pagamentos', 'pedidosSite', 'monitor')");
  await parcelas(); await pedidos();
  avisos.length = 0; buscas = [];
});

const cobranca = (id) => req('PUT', `/api/dados/pagamentos/${id}`, admin, {
  valor: 200, status: 'pendente', vencimento: '2027-01-10', cobranca: { provedor: 'mercadopago', tipo: 'link', id: 'pref-1', criadaEm: new Date().toISOString() },
});
let n = 0;
async function novoPedido(nome) {
  n++;
  const r = await app.inject({ method: 'POST', url: '/api/publico/site/pedido', remoteAddress: `10.0.0.${n}`, payload: { nome, tel: `6199999${1000 + n}`, email: 'cliente@ex.com', cpf: '529.982.247-25', nasc: '1990-05-10', itens: [{ tipo: 'area', id: 'a1' }], aceite: true } });
  assert.equal(r.statusCode, 200, r.body);
  const { rows } = await app.db.query("select id from docs where col = 'pedidosSite' and data->>'token' = $1", [r.json().token]);
  return { id: rows[0].id };
}
const vencer = (id) => app.db.query("update docs set data = data || jsonb_build_object('expiraEm', $2::text) where col = 'pedidosSite' and id = $1", [id, new Date(Date.now() - 3600e3).toISOString()]);
const pedido = (id) => app.store.obter('pedidosSite', id);

test('um tropeço isolado não avisa; duas rodadas seguidas com falha avisam uma vez só', async () => {
  modo = 'fora';
  await parcelas();
  assert.equal(avisos.length, 0);
  assert.equal(await situacao(), undefined);
  modo = 'ok'; await parcelas();
  modo = 'fora'; await parcelas();
  assert.equal(avisos.length, 0, 'a rodada boa no meio zera a conta');
  await parcelas();
  assert.equal(avisos.length, 1);
  assert.match(avisos[0].titulo, /Mercado Pago/);
  assert.match(avisos[0].corpo, /não está respondendo/);
  const s = await situacao();
  assert.equal(s.falhando, true);
  assert.equal(s.motivo, 'fora');
  assert.ok(Date.now() - new Date(s.desde) < 60e3);
  await parcelas(); await pedidos();
  assert.equal(avisos.length, 1, 'a mesma falha não avisa de novo a cada rodada');
  assert.equal((await situacao()).desde, s.desde, 'guarda desde quando está falhando');
});

test('percebe a falha mesmo sem nenhuma cobrança em aberto e avisa quando volta', async () => {
  modo = 'fora'; await parcelas(); await parcelas();
  assert.equal(avisos.length, 1);
  modo = 'ok'; await pedidos();
  assert.equal((await situacao()).falhando, true, 'rodada sem pedidos não prova que voltou');
  await parcelas();
  assert.equal((await situacao()).falhando, false);
  assert.equal(avisos.length, 2);
  assert.match(avisos[1].titulo, /voltou/);
  await parcelas();
  assert.equal(avisos.length, 2);
});

test('credencial recusada diz onde arrumar', async () => {
  modo = 'credencial'; await parcelas(); await parcelas();
  assert.equal((await situacao()).motivo, 'credencial');
  assert.match(avisos[0].corpo, /credencial.*Configurações → Integrações/);
});

test('sem resposta nenhuma, ou uma página no lugar dos dados, também é falha', async () => {
  for (const m of ['mudo', 'pagina']) {
    modo = m; avisos.length = 0;
    await parcelas(); await parcelas();
    assert.equal((await situacao()).motivo, 'fora', m);
    assert.equal(avisos.length, 1, m);
    modo = 'ok'; await parcelas();
  }
});

test('com o Mercado Pago fora do ar a rodada para na primeira consulta', async () => {
  await cobranca('p1'); await cobranca('p2');
  modo = 'fora'; await parcelas();
  assert.equal(buscas.length, 1);
  modo = 'ok'; buscas = []; await parcelas();
  assert.deepEqual(buscas.slice(1).sort(), ['pag:p1', 'pag:p2']);
});

test('pagamento aprovado que o sistema não consegue registrar avisa, mesmo com as outras parcelas certas', async () => {
  await cobranca('p1'); await cobranca('p2');
  for (const [id, ref] of [[1, 'pag:p1'], [2, 'pag:p2']]) pagamentosMP[id] = { id, status: 'approved', external_reference: ref, transaction_amount: 200, payment_type_id: 'pix' };
  const gravar = app.store.gravar;
  app.store.gravar = function (col, id, ...r) { if (id === 'p1') return Promise.reject(new Error('erro de teste')); return gravar.call(this, col, id, ...r); };
  try { await parcelas(); await parcelas(); } finally { app.store.gravar = gravar; }
  assert.equal((await app.store.obter('pagamentos', 'p2')).status, 'validado');
  assert.equal((await situacao()).motivo, 'registro');
  assert.equal(avisos.length, 1);
  assert.match(avisos[0].corpo, /registrar/);
  assert.ok(!avisos[0].corpo.includes('erro de teste'), 'detalhe técnico fica só no registro do servidor');
  await parcelas();
  assert.equal((await app.store.obter('pagamentos', 'p1')).status, 'validado');
  assert.equal((await situacao()).falhando, false);
});

test('falha que continua é lembrada de novo depois de 6 horas', async () => {
  modo = 'fora'; await parcelas(); await parcelas();
  await app.db.query("update docs set data = data || jsonb_build_object('avisadoEm', $1::text) where col = 'monitor'", [new Date(Date.now() - 7 * 3600e3).toISOString()]);
  await parcelas();
  assert.equal(avisos.length, 2);
  await parcelas();
  assert.equal(avisos.length, 2);
});

test('pedido do site que vence sem conferência fica marcado; o resto acontece como antes', async () => {
  const p = await novoPedido('Maria Souza');
  modo = 'fora'; await pedidos(); await pedidos();
  assert.equal(avisos.length, 1, 'avisa antes de o pedido vencer');
  assert.equal((await pedido(p.id)).status, 'aguardando');
  await vencer(p.id); await pedidos();
  const v = await pedido(p.id);
  assert.equal(v.status, 'expirado');
  assert.equal(v.motivo, 'não pagou no prazo');
  assert.ok(v.leadId, 'continua virando lead');
  assert.equal(v.semConferencia, true);
  modo = 'ok'; await pedidos(); await parcelas();
  assert.match(avisos.at(-1).titulo, /Confira 1 pedido do site/);
  assert.match(avisos.at(-1).corpo, /Painel/);

});

test('botão Conferir do Painel: diz se foi pago, e o pedido sai da lista', async () => {
  const [a, b] = [await novoPedido('Paula Pagou'), await novoPedido('Nina Desistiu')];
  modo = 'fora'; await vencer(a.id); await vencer(b.id); await pedidos();
  const conferir = (id, quem = vendas) => req('POST', `/api/pedidos-site/${id}/conferir`, quem);
  assert.equal((await conferir(a.id, aplicadora)).statusCode, 403);
  assert.equal((await conferir('nao-existe')).statusCode, 404);
  assert.equal((await conferir(a.id)).statusCode, 502, 'Mercado Pago ainda fora do ar');
  assert.equal((await pedido(a.id)).semConferencia, true);
  modo = 'ok';
  pagamentosMP[9] = { id: 9, status: 'approved', external_reference: `site:${a.id}`, transaction_amount: 120, payment_type_id: 'pix' };
  assert.equal((await conferir(a.id)).json().status, 'pago');
  assert.ok((await pedido(a.id)).vendaId);
  assert.equal((await conferir(b.id)).json().status, 'expirado');
  assert.equal((await pedido(b.id)).semConferencia, undefined, 'conferido: não foi pago');
});

test('pedido vencido com o Mercado Pago funcionando não fica marcado', async () => {
  const p = await novoPedido('Carla Lima');
  await vencer(p.id); await pedidos();
  assert.equal((await pedido(p.id)).status, 'expirado');
  assert.equal((await pedido(p.id)).semConferencia, undefined);
  assert.equal(avisos.length, 0);
});

test('desligar o Mercado Pago encerra o aviso sem dizer que voltou', async () => {
  modo = 'fora'; await parcelas(); await parcelas();
  await req('PUT', '/api/admin/mercadopago', admin, { token: '' });
  await parcelas();
  assert.equal((await situacao()).falhando, false);
  assert.equal(avisos.length, 1);
});

test('quem cuida de pagamentos vê a situação; ninguém altera pela tela', async () => {
  modo = 'fora'; await parcelas(); await parcelas();
  assert.equal((await colecoes(vendas)).monitor.length, 1);
  assert.deepEqual((await colecoes(aplicadora)).monitor, []);
  assert.equal((await req('PUT', '/api/dados/monitor/mercadopago', admin, { falhando: false })).statusCode, 403);
});
