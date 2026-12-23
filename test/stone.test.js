// Testes da Conciliação da Stone com uma "Stone de mentira" local (não acessa a internet).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import zlib from 'node:zlib';
import { lerConfig } from '../server/config.js';
import { criarApp } from '../server/app.js';
import { lerConciliacaoStone } from '../server/stone.js';

const H = { 'x-sl': '1' };
const CHAVE = 'chave-de-teste-12345';
let app, mock, admin, vendas;
const chamadas = [];

const XML = `<?xml version="1.0" encoding="utf-8"?>
<Conciliation xmlns:xsd="http://schemas.stone.com/">
  <Header><GenerationDateTime>20261202060000</GenerationDateTime><Document>00000000000000</Document><LayoutVersion>2.5</LayoutVersion><ReferenceDate>20261201</ReferenceDate></Header>
  <FinancialTransactions>
    <Transaction>
      <Events><Captures>1</Captures><Payments>0</Payments></Events>
      <AcquirerTransactionKey>ATK-0001</AcquirerTransactionKey>
      <CaptureLocalDateTime>2026-12-01T10:11:12</CaptureLocalDateTime>
      <AccountType>2</AccountType><NumberOfInstallments>3</NumberOfInstallments>
      <AuthorizedAmount>599.00</AuthorizedAmount><CapturedAmount>599.00</CapturedAmount>
      <PaymentMethod>CreditCard</PaymentMethod>
      <Installments>
        <Installment><InstallmentNumber>1</InstallmentNumber><GrossAmount>199.67</GrossAmount><NetAmount>192.00</NetAmount></Installment>
        <Installment><InstallmentNumber>2</InstallmentNumber><GrossAmount>199.67</GrossAmount><NetAmount>192.00</NetAmount></Installment>
        <Installment><InstallmentNumber>3</InstallmentNumber><GrossAmount>199.66</GrossAmount><NetAmount>192.00</NetAmount></Installment>
      </Installments>
    </Transaction>
    <Transaction>
      <Events><Captures>1</Captures></Events>
      <ChargeId>chrg_pix_0001</ChargeId>
      <CaptureLocalDateTime>2026-12-01T15:00:00</CaptureLocalDateTime>
      <CapturedAmount>69.90</CapturedAmount><PaymentMethod>Pix</PaymentMethod>
      <Payer><Name>Milena Teste</Name></Payer>
      <Installments><Installment><NetAmount>69.20</NetAmount></Installment></Installments>
    </Transaction>
    <Transaction>
      <Events><Captures>0</Captures><Payments>1</Payments></Events>
      <AcquirerTransactionKey>ATK-ANTIGA</AcquirerTransactionKey>
      <CaptureLocalDateTime>2026-10-01T10:00:00</CaptureLocalDateTime>
      <CapturedAmount>300.00</CapturedAmount>
    </Transaction>
  </FinancialTransactions>
</Conciliation>`;

function cookieDe(res) {
  const c = res.headers['set-cookie'];
  return (Array.isArray(c) ? c : [c]).find((x) => x && x.startsWith('sl_sessao=')).split(';')[0];
}
const req = (method, url, cookie, payload) => app.inject({ method, url, payload, headers: { ...H, ...(cookie ? { cookie } : {}) } });

before(async () => {
  mock = http.createServer((rq, rs) => {
    chamadas.push({ u: rq.url, auth: rq.headers.authorization, tipo: rq.headers['x-user-type'] });
    if (rq.headers.authorization !== 'Basic ' + Buffer.from(`${CHAVE}:`).toString('base64') || rq.headers['x-user-type'] !== 'client') { rs.writeHead(401); return rs.end(); }
    const u = new URL(rq.url, 'http://x');
    if (u.pathname === '/v2/merchant/123456/conciliation-file/20261201') {
      rs.writeHead(200, { 'content-type': 'application/gzip' });
      return rs.end(zlib.gzipSync(XML));
    }
    if (u.pathname.startsWith('/v2/merchant/123456/conciliation-file/')) { rs.writeHead(404); return rs.end(); }
    rs.writeHead(403); rs.end();
  });
  await new Promise((r) => mock.listen(0, '127.0.0.1', r));
  app = await criarApp(lerConfig({ databaseUrl: process.env.TEST_DATABASE_URL || '', dataDir: 'memory://', logger: false, stoneConcBase: `http://127.0.0.1:${mock.address().port}`, codigoInstalacao: '' }));
  admin = cookieDe(await req('POST', '/api/configurar', null, { nome: 'Admin', login: 'admin', senha: 'umaSenhaBoa1' }));
  await req('PUT', '/api/dados/config/clinica', admin, { nome: 'Clínica Teste', profissionais: [{ id: 'm1', nome: 'Vera', funcao: 'vendas', ativo: true }] });
  const c = (await req('POST', '/api/admin/usuarios', admin, { membroId: 'm1', login: 'vera' })).json();
  vendas = cookieDe(await req('POST', '/api/entrar', null, { login: 'vera', senha: c.senhaTemporaria }));
  await req('POST', '/api/eu/senha', vendas, { atual: c.senhaTemporaria, nova: 'senhaPessoal9' });
});
after(async () => { await app.close(); mock.close(); });

test('lê o arquivo: só as vendas capturadas no dia, com taxa e forma', () => {
  const { referencia, transacoes } = lerConciliacaoStone(XML);
  assert.equal(referencia, '2026-12-01');
  assert.equal(transacoes.length, 2);
  const [cartao, pix] = transacoes;
  assert.deepEqual([cartao.fitid, cartao.data, cartao.valor, cartao.parcelas, cartao.forma], ['stone_ATK-0001', '2026-12-01', 599, 3, 'credito']);
  assert.equal(cartao.liquido, 576);
  assert.equal(cartao.taxa, 23);
  assert.equal(pix.forma, 'pix');
  assert.match(pix.memo, /Pix · Milena Teste/);
  assert.throws(() => lerConciliacaoStone('<outro/>'), /formato/);
});

test('sem credencial explica o que falta', async () => {
  const r = await req('GET', '/api/stone/vendas?de=2026-12-01&ate=2026-12-01', admin);
  assert.equal(r.statusCode, 409);
  assert.match(r.json().erro, /Conciliação/);
});

test('só a administração salva a chave, que fica cifrada e nunca volta para a tela', async () => {
  assert.equal((await req('PUT', '/api/admin/stone', vendas, { chave: CHAVE, stoneCode: '123456' })).statusCode, 403);
  assert.equal((await req('PUT', '/api/admin/stone', admin, { chave: 'curta', stoneCode: '123456' })).statusCode, 400);
  assert.equal((await req('PUT', '/api/admin/stone', admin, { chave: CHAVE, paymentProfileId: 'abc' })).statusCode, 400, 'falta o PoiType');
  assert.equal((await req('POST', '/api/admin/stone', admin, { chave: CHAVE, stoneCode: '123456' })).statusCode, 200);
  const s = (await req('GET', '/api/admin/stone', admin)).json();
  assert.equal(s.chave.configurado, true);
  assert.equal(s.stoneCode, '123456');
  assert.ok(!JSON.stringify(s).includes(CHAVE));
  const { rows } = await app.db.query("select valor from segredos where chave = 'stone_conc_chave'");
  assert.ok(!rows[0].valor.includes(CHAVE), 'guardado cifrado');
  // Salvar de novo sem a chave mantém a chave.
  assert.equal((await req('POST', '/api/admin/stone', admin, { stoneCode: '123456' })).statusCode, 200);
  assert.equal((await req('GET', '/api/admin/stone', admin)).json().chave.configurado, true);
});

test('busca as vendas de um período; quem não vê o financeiro não pode', async () => {
  assert.equal((await req('GET', '/api/stone/vendas?de=2026-12-01&ate=2026-12-02', vendas)).statusCode, 403);
  const r = await req('GET', '/api/stone/vendas?de=2026-12-01&ate=2026-12-02', admin);
  assert.equal(r.statusCode, 200);
  const j = r.json();
  assert.equal(j.transacoes.length, 2);
  assert.deepEqual(j.dias.map((d) => d.situacao), ['ok', 'sem arquivo']);
  const c = chamadas.find((x) => x.u.includes('20261201'));
  assert.equal(c.tipo, 'client');
  assert.match(c.u, /layout=2\.2/);
  // O dia já fechado fica guardado: não pede de novo à Stone.
  const antes = chamadas.length;
  await req('GET', '/api/stone/vendas?de=2026-12-01&ate=2026-12-01', admin);
  assert.equal(chamadas.length, antes);
  // Hoje ainda não tem arquivo; período longo demais é recusado.
  const hoje = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
  assert.equal((await req('GET', `/api/stone/vendas?de=${hoje}&ate=${hoje}`, admin)).json().dias[0].situacao, 'ainda não disponível');
  assert.equal((await req('GET', '/api/stone/vendas?de=2026-01-01&ate=2026-03-01', admin)).statusCode, 400);
});

test('chave recusada pela Stone vira mensagem clara', async () => {
  await req('PUT', '/api/admin/stone', admin, { chave: 'outra-chave-errada', stoneCode: '123456' });
  const r = await req('GET', '/api/stone/vendas?de=2026-12-03&ate=2026-12-03', admin);
  assert.equal(r.statusCode, 502);
  assert.match(r.json().erro, /recusou a chave/);
});
