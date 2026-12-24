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
const CHAVE2 = 'chave-so-do-333333';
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

const XML2 = `<Conciliation><Header><ReferenceDate>20261201</ReferenceDate></Header><FinancialTransactions>
  <Transaction><Events><Captures>1</Captures></Events><AcquirerTransactionKey>ATK-0001</AcquirerTransactionKey><CaptureLocalDateTime>2026-12-01T10:11:12</CaptureLocalDateTime><CapturedAmount>599.00</CapturedAmount></Transaction>
  <Transaction><Events><Captures>1</Captures></Events><AcquirerTransactionKey>ATK-0002</AcquirerTransactionKey><CaptureLocalDateTime>2026-12-01T18:00:00</CaptureLocalDateTime><CapturedAmount>299.00</CapturedAmount><PaymentMethod>DebitCard</PaymentMethod></Transaction>
</FinancialTransactions></Conciliation>`;
const XML3 = `<Conciliation><Header><ReferenceDate>20261201</ReferenceDate></Header><FinancialTransactions>
  <Transaction><Events><Captures>1</Captures></Events><AcquirerTransactionKey>ATK-0003</AcquirerTransactionKey><CaptureLocalDateTime>2026-12-01T09:00:00</CaptureLocalDateTime><CapturedAmount>2990.00</CapturedAmount></Transaction>
</FinancialTransactions></Conciliation>`;
const basic = (k) => 'Basic ' + Buffer.from(`${k}:`).toString('base64');

function cookieDe(res) {
  const c = res.headers['set-cookie'];
  return (Array.isArray(c) ? c : [c]).find((x) => x && x.startsWith('sl_sessao=')).split(';')[0];
}
const req = (method, url, cookie, payload) => app.inject({ method, url, payload, headers: { ...H, ...(cookie ? { cookie } : {}) } });

before(async () => {
  mock = http.createServer((rq, rs) => {
    chamadas.push({ u: rq.url, auth: rq.headers.authorization, tipo: rq.headers['x-user-type'] });
    const auth = rq.headers.authorization;
    if (![basic(CHAVE), basic(CHAVE2)].includes(auth) || rq.headers['x-user-type'] !== 'client') { rs.writeHead(401); return rs.end(); }
    const u = new URL(rq.url, 'http://x');
    const [, , , codigo, , data] = u.pathname.split('/');
    // A chave principal vale para 111111 e 222222; o 333333 só aceita a segunda chave.
    if ((codigo === '333333') !== (auth === basic(CHAVE2))) { rs.writeHead(403); return rs.end(); }
    const xml = { 111111: XML, 222222: XML2, 333333: XML3 }[codigo];
    if (xml && data === '20261201') {
      rs.writeHead(200, { 'content-type': 'application/gzip' });
      return rs.end(zlib.gzipSync(xml));
    }
    if (xml) { rs.writeHead(404); return rs.end(); }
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

test('o formato salvo pela primeira versão (um StoneCode e uma chave) continua valendo', async () => {
  await app.segredos.gravar('stone_conc_chave', CHAVE);
  await app.segredos.gravar('stone_conc_ids', JSON.stringify({ stoneCode: '111111', paymentProfileId: '', poiType: '' }));
  const s = (await req('GET', '/api/admin/stone', admin)).json();
  assert.deepEqual(s.contas.map((c) => [c.stoneCode, c.chave.configurado]), [['111111', true]]);
  const r = (await req('GET', '/api/stone/vendas?de=2026-12-01&ate=2026-12-01', admin)).json();
  assert.equal(r.transacoes.length, 2);
});

test('cada StoneCode tem a sua linha e a sua chave, que fica cifrada e nunca volta para a tela', async () => {
  const linhas = (...xs) => ({ contas: xs.map(([stoneCode, chave]) => ({ stoneCode, chave })) });
  assert.equal((await req('PUT', '/api/admin/stone', vendas, linhas(['111111', CHAVE]))).statusCode, 403);
  assert.equal((await req('PUT', '/api/admin/stone', admin, linhas(['111111', 'curta']))).statusCode, 400);
  assert.equal((await req('PUT', '/api/admin/stone', admin, linhas(['111111222222333333', CHAVE]))).statusCode, 400, 'StoneCodes grudados');
  assert.equal((await req('PUT', '/api/admin/stone', admin, linhas(['111111', CHAVE], ['111111', CHAVE]))).statusCode, 400, 'repetido');
  assert.equal((await req('PUT', '/api/admin/stone', admin, { ...linhas(['111111', CHAVE]), pix: { paymentProfileId: 'abc' } })).statusCode, 400, 'falta o PoiType');
  // A mesma chave pode se repetir em vários StoneCodes.
  assert.equal((await req('POST', '/api/admin/stone', admin, linhas(['111111', CHAVE], ['222222', CHAVE]))).statusCode, 200);
  const s = (await req('GET', '/api/admin/stone', admin)).json();
  assert.deepEqual(s.contas.map((c) => [c.stoneCode, c.chave.configurado, c.chave.final]), [['111111', true, CHAVE.slice(-4)], ['222222', true, CHAVE.slice(-4)]]);
  assert.ok(!JSON.stringify(s).includes(CHAVE));
  const { rows } = await app.db.query("select valor from segredos where chave = 'stone_conc_contas'");
  assert.ok(!rows[0].valor.includes(CHAVE), 'guardado cifrado');
  // O formato antigo sai de cena.
  assert.equal((await app.db.query("select 1 from segredos where chave in ('stone_conc_ids','stone_conc_chave')")).rows.length, 0);
  // Salvar de novo sem digitar a chave mantém a de cada linha.
  assert.equal((await req('POST', '/api/admin/stone', admin, linhas(['111111', ''], ['222222', '']))).statusCode, 200);
  assert.ok((await req('GET', '/api/admin/stone', admin)).json().contas.every((c) => c.chave.configurado));
});

test('junta os StoneCodes sem contar a mesma venda duas vezes; quem não vê o financeiro não pode', async () => {
  assert.equal((await req('GET', '/api/stone/vendas?de=2026-12-01&ate=2026-12-02', vendas)).statusCode, 403);
  const r = await req('GET', '/api/stone/vendas?de=2026-12-01&ate=2026-12-02', admin);
  assert.equal(r.statusCode, 200);
  const j = r.json();
  assert.deepEqual(j.transacoes.map((t) => t.fitid).sort(), ['stone_ATK-0001', 'stone_ATK-0002', 'stone_chrg_pix_0001']);
  assert.equal(j.transacoes.find((t) => t.fitid === 'stone_ATK-0001').origem, 'StoneCode 111111');
  assert.deepEqual(j.dias.map((d) => d.situacao), ['ok', 'sem arquivo']);
  const c = chamadas.find((x) => x.u.includes('111111') && x.u.includes('20261201'));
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

test('um StoneCode com a chave errada não impede os outros, e o teste mostra o resultado de cada linha', async () => {
  // O 333333 só aceita a segunda chave; com a chave principal ele falha.
  await req('POST', '/api/admin/stone', admin, { contas: [{ stoneCode: '111111', chave: CHAVE }, { stoneCode: '222222', chave: CHAVE }, { stoneCode: '333333', chave: CHAVE }] });
  const t = (await req('POST', '/api/admin/stone/testar', admin)).json();
  assert.equal(t.ok, true);
  assert.deepEqual(t.porCodigo.map((c) => c.codigo), ['111111', '222222', '333333']);
  assert.equal(t.porCodigo.find((c) => c.codigo === '333333').situacao, 'erro');
  const r = (await req('GET', '/api/stone/vendas?de=2026-12-01&ate=2026-12-01', admin)).json();
  assert.equal(r.transacoes.length, 3);
  assert.equal(r.dias[0].falhas.length, 1);
  assert.match(r.dias[0].falhas[0].erro, /333333/);
  // Com a chave certa na linha do 333333, ele também entra.
  await req('POST', '/api/admin/stone', admin, { contas: [{ stoneCode: '111111' }, { stoneCode: '222222' }, { stoneCode: '333333', chave: CHAVE2 }] });
  const r2 = (await req('GET', '/api/stone/vendas?de=2026-12-01&ate=2026-12-01', admin)).json();
  assert.equal(r2.transacoes.length, 4);
  assert.equal(r2.dias[0].falhas.length, 0);
  // Uma linha sem chave tenta as chaves das outras linhas.
  await req('POST', '/api/admin/stone', admin, { contas: [{ stoneCode: '111111' }, { stoneCode: '333333' }] });
  await req('POST', '/api/admin/stone', admin, { contas: [{ stoneCode: '111111' }, { stoneCode: '333333' }, { stoneCode: '222222' }] });
  const s = (await req('GET', '/api/admin/stone', admin)).json();
  assert.equal(s.contas.find((c) => c.stoneCode === '222222').chave.configurado, false);
  const r3 = (await req('GET', '/api/stone/vendas?de=2026-12-01&ate=2026-12-01', admin)).json();
  assert.equal(r3.dias[0].falhas.length, 0);
  assert.equal(r3.transacoes.length, 4);
});

test('chave recusada pela Stone vira mensagem clara', async () => {
  await req('POST', '/api/admin/stone', admin, { contas: [{ stoneCode: '111111', chave: 'outra-chave-errada' }] });
  const r = await req('GET', '/api/stone/vendas?de=2026-12-03&ate=2026-12-03', admin);
  assert.equal(r.statusCode, 502);
  assert.match(r.json().erro, /recusou a chave/);
});
