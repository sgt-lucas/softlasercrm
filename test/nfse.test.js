// Testes da NFS-e Padrão Nacional com uma "Receita de mentira" local (não acessa a internet)
// e um certificado A1 gerado na hora.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import zlib from 'node:zlib';
import forge from 'node-forge';
import { SignedXml } from 'xml-crypto';
import { DOMParser } from '@xmldom/xmldom';
import { lerConfig } from '../server/config.js';
import { criarApp } from '../server/app.js';
import { montarDps, idDps, lerCertificado, assinar } from '../server/nfse.js';

const H = { 'x-sl': '1' };
let app, mock, admin, vendas, aplicadora, pfxB64, pemCert;
const recebidos = [];

function gerarPfx(cnpj, senha) {
  const chaves = forge.pki.rsa.generateKeyPair(1024);
  const cert = forge.pki.createCertificate();
  cert.publicKey = chaves.publicKey;
  cert.serialNumber = '01';
  cert.validity.notBefore = new Date(Date.now() - 864e5);
  cert.validity.notAfter = new Date(Date.now() + 365 * 864e5);
  const nome = [{ name: 'commonName', value: `CLINICA TESTE LTDA:${cnpj}` }];
  cert.setSubject(nome); cert.setIssuer(nome);
  cert.sign(chaves.privateKey, forge.md.sha256.create());
  const p12 = forge.pkcs12.toPkcs12Asn1(chaves.privateKey, [cert], senha, { algorithm: '3des' });
  return { b64: forge.util.encode64(forge.asn1.toDer(p12).getBytes()), pem: forge.pki.certificateToPem(cert) };
}
function cookieDe(res) {
  const c = res.headers['set-cookie'];
  return (Array.isArray(c) ? c : [c]).find((x) => x && x.startsWith('sl_sessao=')).split(';')[0];
}
const req = (method, url, cookie, payload) => app.inject({ method, url, payload, headers: { ...H, ...(cookie ? { cookie } : {}) } });

function assinaturaValida(xml) {
  const doc = new DOMParser().parseFromString(xml, 'text/xml');
  const sigEl = doc.getElementsByTagNameNS('http://www.w3.org/2000/09/xmldsig#', 'Signature')[0];
  const v = new SignedXml({ publicCert: pemCert });
  v.loadSignature(sigEl);
  return v.checkSignature(xml);
}

before(async () => {
  const g = gerarPfx('66818218000166', 'senha-cert');
  pfxB64 = g.b64; pemCert = g.pem;
  mock = http.createServer((rq, rs) => {
    let corpo = '';
    rq.on('data', (c) => { corpo += c; });
    rq.on('end', () => {
      const ok = (o, s = 200) => { rs.writeHead(s, { 'content-type': 'application/json' }); rs.end(JSON.stringify(o)); };
      const u = new URL(rq.url, 'http://x');
      if (rq.method === 'POST' && u.pathname === '/SefinNacional/nfse') {
        const xml = zlib.gunzipSync(Buffer.from(JSON.parse(corpo).dpsXmlGZipB64, 'base64')).toString('utf8');
        recebidos.push(xml);
        if (!assinaturaValida(xml)) return ok({ erros: [{ codigo: 'E0714', descricao: 'Assinatura inválida' }] }, 400);
        if (xml.includes('<vServ>13.00</vServ>')) return ok({ erros: [{ codigo: 'E0312', descricao: 'Código de tributação não permitido' }] }, 400);
        const nota = `<NFSe xmlns="http://www.sped.fazenda.gov.br/nfse"><infNFSe Id="NFS53001082266818218000166000000000000126110123456789"><nNFSe>${recebidos.length}</nNFSe><ambGer>2</ambGer><DPS><infDPS><tpAmb>2</tpAmb></infDPS></DPS><emit><CNPJ>66818218000166</CNPJ><xNome>SOFT &lt;LASER&gt;</xNome></emit><valores><vLiq>350.00</vLiq></valores></infNFSe></NFSe>`;
        return ok({ chaveAcesso: '53001082266818218000166000000000000126110123456789'.slice(0, 50), idDps: 'x', nfseXmlGZipB64: zlib.gzipSync(nota).toString('base64') }, 201);
      }
      if (rq.method === 'POST' && u.pathname.endsWith('/eventos')) {
        const xml = zlib.gunzipSync(Buffer.from(JSON.parse(corpo).pedidoRegistroEventoXmlGZipB64, 'base64')).toString('utf8');
        recebidos.push(xml);
        return assinaturaValida(xml) ? ok({ retEvento: { cStat: 135 } }, 201) : ok({ erro: [{ codigo: 'E1', descricao: 'assinatura' }] }, 400);
      }
      if (u.pathname.startsWith('/danfse/')) { rs.writeHead(200, { 'content-type': 'application/pdf' }); return rs.end('%PDF-1.4 teste'); }
      return ok({ mensagem: 'não encontrado' }, 404);
    });
  });
  await new Promise((r) => mock.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${mock.address().port}`;
  app = await criarApp(lerConfig({ databaseUrl: process.env.TEST_DATABASE_URL || '', dataDir: 'memory://', logger: false, codigoInstalacao: '', nfseBase: { sefin: `${base}/SefinNacional`, adn: base } }));
  admin = cookieDe(await req('POST', '/api/configurar', null, { nome: 'Admin', login: 'admin', senha: 'umaSenhaBoa1' }));
  await req('PUT', '/api/dados/config/clinica', admin, { nome: 'Clínica Teste', profissionais: [{ id: 'm1', nome: 'Vera', funcao: 'vendas', ativo: true }, { id: 'm2', nome: 'Ana', funcao: 'aplicadora', ativo: true }] });
  for (const [membroId, login] of [['m1', 'vera'], ['m2', 'ana']]) {
    const c = (await req('POST', '/api/admin/usuarios', admin, { membroId, login })).json();
    const ck = cookieDe(await req('POST', '/api/entrar', null, { login, senha: c.senhaTemporaria }));
    await req('POST', '/api/eu/senha', ck, { atual: c.senhaTemporaria, nova: 'senhaPessoal9' });
    if (login === 'vera') vendas = ck; else aplicadora = ck;
  }
  await req('PUT', '/api/dados/clientes/c1', admin, { nome: 'Joana Silva', cpf: '529.982.247-25', email: 'joana@exemplo.com' });
  await req('PUT', '/api/dados/clientes/c2', admin, { nome: 'Sem CPF' });
  await req('PUT', '/api/dados/pagamentos/r1', admin, { clienteId: 'c1', valor: 350, status: 'pago', pagoEm: '2026-11-20', descricao: 'Pacote axila' });
  await req('PUT', '/api/dados/pagamentos/r2', admin, { clienteId: 'c2', valor: 100, status: 'pago', pagoEm: '2026-11-20' });
  await req('PUT', '/api/dados/pagamentos/r3', admin, { clienteId: 'c1', valor: 13, status: 'pago', pagoEm: '2026-11-20' });
});
after(async () => { await app.close(); mock.close(); });

test('DPS segue o leiaute nacional e a assinatura confere', () => {
  const cfg = { ambiente: 'homologacao', cnpj: '66818218000166', municipio: '5300108', opSimpNac: '3', regApTribSN: '1', pTotTribSN: 6, cTribNac: '060201', serie: '900' };
  const { id, xml } = montarDps(cfg, { numero: 7, valor: 350, descricao: 'Depilação <axila> & virilha', tomador: { nome: 'Joana', cpf: '529.982.247-25' } });
  assert.equal(id, idDps({ municipio: '5300108', cnpj: '66818218000166', serie: '900', numero: 7 }));
  assert.equal(id.length, 45);
  assert.match(xml, /<tpAmb>2<\/tpAmb>/);
  assert.match(xml, /<opSimpNac>3<\/opSimpNac><regApTribSN>1<\/regApTribSN>/);
  assert.match(xml, /<CPF>52998224725<\/CPF>/);
  assert.match(xml, /<cTribNac>060201<\/cTribNac>/);
  // Produção restrita já usa o leiaute NT 009: finNFSe após tpEmit e indDest após toma.
  assert.match(xml, /<tpEmit>1<\/tpEmit><finNFSe>0<\/finNFSe><cLocEmi>/);
  assert.match(xml, /<\/toma><indDest>0<\/indDest><serv>/);
  // Produção também no leiaute NT 009 desde 07/12/2026 (antes recusava com E1235).
  const prod = montarDps({ ...cfg, ambiente: 'producao' }, { numero: 1, valor: 1, descricao: 'x', tomador: { nome: 'J', cpf: '52998224725' } }).xml;
  assert.match(prod, /<tpAmb>1<\/tpAmb>/);
  assert.match(prod, /^<DPS [^>]*versao="1.02"/);
  assert.match(xml, /^<DPS [^>]*versao="1.02"/);
  assert.match(prod, /<tpEmit>1<\/tpEmit><finNFSe>0<\/finNFSe><cLocEmi>/);
  assert.match(prod, /<\/toma><indDest>0<\/indDest><serv>/);
  // Leiaute anterior só se forçado.
  const ant = montarDps({ ...cfg, ambiente: 'producao', leiaute: 'anterior' }, { numero: 1, valor: 1, descricao: 'x', tomador: { nome: 'J', cpf: '52998224725' } }).xml;
  assert.doesNotMatch(ant, /finNFSe|indDest/);
  assert.match(ant, /^<DPS [^>]*versao="1.01"/);
  assert.match(montarDps({ ...cfg, cNBS: '123456789' }, { numero: 1, valor: 1, descricao: 'x', tomador: {} }).xml, /<\/cTribNac><cNBS>123456789<\/cNBS><xDescServ>/);
  assert.match(xml, /<vServ>350.00<\/vServ>/);
  assert.match(xml, /&lt;axila&gt; &amp; virilha/);
  const cert = lerCertificado(pfxB64, 'senha-cert');
  assert.equal(cert.cnpj, '66818218000166');
  assert.ok(assinaturaValida(assinar(xml, cert, id)));
});

test('certificado: só administração envia; senha errada é recusada; nada sensível volta para a tela', async () => {
  assert.equal((await req('POST', '/api/admin/nfse/certificado', vendas, { pfx: pfxB64, senha: 'senha-cert' })).statusCode, 403);
  const errada = await req('POST', '/api/admin/nfse/certificado', admin, { pfx: pfxB64, senha: 'outra' });
  assert.equal(errada.statusCode, 422);
  assert.match(errada.json().erro, /Senha do certificado/);
  const ok = await req('POST', '/api/admin/nfse/certificado', admin, { pfx: pfxB64, senha: 'senha-cert' });
  assert.equal(ok.statusCode, 200);
  assert.equal(ok.json().cnpj, '66818218000166');
  const st = (await req('GET', '/api/admin/nfse', admin)).json();
  assert.equal(st.certificado.ok, true);
  assert.equal(st.config.cnpj, '66818218000166', 'CNPJ preenchido pelo certificado');
  assert.ok(!JSON.stringify(st).includes(pfxB64.slice(0, 40)));
  assert.ok(!JSON.stringify(st).includes('senha-cert'));
  // Salvar a tela de Configurações não apaga a configuração da nota.
  const { nfse, ...resto } = (await req('GET', '/api/dados', admin)).json().config;
  assert.ok(nfse);
  await req('PUT', '/api/dados/config/clinica', admin, resto);
  assert.equal((await req('GET', '/api/admin/nfse', admin)).json().config.cnpj, '66818218000166');
});

test('emite nota de teste, baixa o PDF e cancela', async () => {
  assert.equal((await req('POST', '/api/pagamentos/r1/nfse', aplicadora, {})).statusCode, 403);
  const semCpf = await req('POST', '/api/pagamentos/r2/nfse', vendas, {});
  assert.equal(semCpf.statusCode, 400);
  const r = await req('POST', '/api/pagamentos/r1/nfse', vendas, {});
  assert.equal(r.statusCode, 200, r.body);
  assert.equal(r.json().nf.status, 'emitida');
  assert.equal(r.json().nf.ambiente, 'homologacao');
  const p = (await req('GET', '/api/dados', admin)).json().colecoes.pagamentos.find((x) => x.id === 'r1');
  assert.equal(p.nf, undefined, 'nota de teste não conta como nota de verdade');
  assert.equal(p.nfTeste.chave.length, 50);
  assert.equal((await req('POST', '/api/pagamentos/r1/nfse', vendas, {})).statusCode, 409, 'não emite duas vezes');
  const pdf = await req('GET', '/api/pagamentos/r1/nfse/pdf?teste=1', vendas);
  assert.equal(pdf.statusCode, 200);
  assert.match(pdf.headers['content-type'], /text\/html/);
  assert.match(pdf.body, /DANFSe/);
  assert.match(pdf.body, /DANFSe v2.0/);
  assert.match(pdf.body, /<svg/, 'tem QR Code');
  assert.match(pdf.body, /NFS-e SEM VALIDADE JURÍDICA/);
  assert.match(pdf.body, /SOFT &lt;LASER&gt;/, 'dados da nota escapados');
  assert.match(pdf.body, /66\.818\.218\/0001-66/);
  assert.equal((await req('POST', '/api/pagamentos/r1/nfse/cancelar', vendas, { teste: true, motivo: 'curto' })).statusCode, 400);
  const c = await req('POST', '/api/pagamentos/r1/nfse/cancelar', vendas, { teste: true, codigo: 1, motivo: 'Erro no valor informado na nota' });
  assert.equal(c.statusCode, 200);
  assert.match(recebidos.at(-1), /<e101101>.*<cMotivo>1<\/cMotivo>/);
});

test('nota recusada mostra o motivo da Receita e numeração não repete', async () => {
  const r = await req('POST', '/api/pagamentos/r3/nfse', vendas, {});
  assert.equal(r.statusCode, 422);
  assert.match(r.json().erro, /E0312/);
  const p = (await req('GET', '/api/dados', admin)).json().colecoes.pagamentos.find((x) => x.id === 'r3');
  assert.equal(p.nfTeste.status, 'erro');
  const nums = recebidos.filter((x) => x.includes('<DPS')).map((x) => x.match(/<nDPS>(\d+)<\/nDPS>/)[1]);
  assert.equal(new Set(nums).size, nums.length);
});
