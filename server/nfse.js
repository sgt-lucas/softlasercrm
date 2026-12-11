// NFS-e Padrão Nacional, direto na API gratuita do governo (Sefin Nacional / ADN).
// Fluxo: monta a DPS (XML), assina com o certificado A1 da clínica, comprime (GZip+Base64)
// e envia por HTTPS com o mesmo certificado (mTLS). A resposta traz a chave de acesso da nota.
// Referências: manuais e esquemas em https://www.gov.br/nfse (Documentação técnica).
import https from 'node:https';
import zlib from 'node:zlib';
import forge from 'node-forge';
import { SignedXml } from 'xml-crypto';

export const AMBIENTES = {
  homologacao: { sefin: 'https://sefin.producaorestrita.nfse.gov.br/SefinNacional', adn: 'https://adn.producaorestrita.nfse.gov.br', tpAmb: '2', nome: 'Teste (produção restrita)', nt009: true },
  // Produção: os endereços atuais (Ambiente 1) seguem na versão 1.01 (leiaute NT 004) durante a transição;
  // a 1.02 (NT 009) só existe nos endereços novos /v2 (Ambiente 2). Mandar 1.02 aqui dá E1235 "versao invalid".
  producao: { sefin: 'https://sefin.nfse.gov.br/SefinNacional', adn: 'https://adn.nfse.gov.br', tpAmb: '1', nome: 'Produção', nt009: false },
};
const NS = 'http://www.sped.fazenda.gov.br/nfse';
export class ErroNfse extends Error {
  constructor(msg, extra = {}) { super(msg); Object.assign(this, extra); }
}

const soDig = (s) => String(s || '').replace(/\D/g, '');
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const txt = (s, max) => esc(String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max));
const dec = (n) => Number(n || 0).toFixed(2);

// Data/hora de Brasília no formato AAAA-MM-DDThh:mm:ss-03:00 (1 minuto no passado: a Sefin recusa horário futuro).
export function dataHoraBrasilia(d = new Date(Date.now() - 60e3)) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}-03:00`;
}

// ---------- Certificado A1 (.pfx / .p12) ----------
export function lerCertificado(pfxBase64, senha) {
  let p12;
  try {
    const der = forge.util.decode64(pfxBase64);
    p12 = forge.pkcs12.pkcs12FromAsn1(forge.asn1.fromDer(der), String(senha || ''));
  } catch (e) {
    if (/password|mac|Invalid/i.test(e.message)) throw new ErroNfse('Senha do certificado incorreta (ou arquivo danificado).');
    throw new ErroNfse('Não foi possível ler o certificado. Envie o arquivo .pfx ou .p12 do certificado A1.');
  }
  const chave = (p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag })[forge.pki.oids.pkcs8ShroudedKeyBag] || [])[0]?.key
    || (p12.getBags({ bagType: forge.pki.oids.keyBag })[forge.pki.oids.keyBag] || [])[0]?.key;
  const certs = (p12.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag] || []).map((b) => b.cert).filter(Boolean);
  if (!chave || !certs.length) throw new ErroNfse('O arquivo não tem a chave privada do certificado. Exporte o certificado A1 com a chave.');
  // O certificado da empresa é o que corresponde à chave privada.
  const mod = chave.n.toString(16);
  const cert = certs.find((c) => c.publicKey?.n?.toString(16) === mod) || certs[0];
  const titular = cert.subject.getField('CN')?.value || '';
  const cnpj = (titular.match(/:(\d{14})/) || [])[1] || soDig(titular).slice(-14);
  return {
    chavePem: forge.pki.privateKeyToPem(chave),
    certPem: forge.pki.certificateToPem(cert),
    cadeiaPem: certs.map((c) => forge.pki.certificateToPem(c)).join(''),
    titular,
    cnpj: cnpj.length === 14 ? cnpj : '',
    validoDe: cert.validity.notBefore.toISOString(),
    validoAte: cert.validity.notAfter.toISOString(),
  };
}

// ---------- DPS ----------
// Id: "DPS" + município(7) + tipo de inscrição(1: CPF, 2: CNPJ) + CNPJ(14) + série(5) + número(15)
export function idDps({ municipio, cnpj, serie, numero }) {
  return `DPS${String(municipio).padStart(7, '0')}2${soDig(cnpj).padStart(14, '0')}${String(serie).padStart(5, '0')}${String(numero).padStart(15, '0')}`;
}

/**
 * Monta o XML da DPS (versão 1.02 no leiaute NT 009, usado na produção restrita; 1.01 no anterior, usado na produção).
 * cfg: { ambiente, cnpj, im, municipio, opSimpNac (1 não optante, 2 MEI, 3 ME/EPP), regApTribSN, pTotTribSN, cTribNac, cNBS, serie }
 * nota: { numero, valor, descricao, tomador: { cpf, cnpj, nome, email } }
 */
export function montarDps(cfg, nota) {
  const amb = AMBIENTES[cfg.ambiente] || AMBIENTES.homologacao;
  const id = idDps({ municipio: cfg.municipio, cnpj: cfg.cnpj, serie: cfg.serie || '1', numero: nota.numero });
  const dh = nota.dhEmi || dataHoraBrasilia();
  const t = nota.tomador || {};
  const cpf = soDig(t.cpf); const cnpjT = soDig(t.cnpj);
  const op = String(cfg.opSimpNac || '3');
  const im = soDig(cfg.im);
  let toma = '';
  if (cpf.length === 11 || cnpjT.length === 14) {
    toma = `<toma>${cpf.length === 11 ? `<CPF>${cpf}</CPF>` : `<CNPJ>${cnpjT}</CNPJ>`}<xNome>${txt(t.nome, 150)}</xNome>${t.email ? `<email>${txt(t.email, 80)}</email>` : ''}</toma>`;
  }
  const totTrib = op === '3'
    ? `<pTotTribSN>${dec(cfg.pTotTribSN || 6)}</pTotTribSN>`
    : '<pTotTrib><pTotTribFed>0.00</pTotTribFed><pTotTribEst>0.00</pTotTribEst><pTotTribMun>0.00</pTotTribMun></pTotTrib>';
  // Leiaute NT 009 (Reforma Tributária, versao="1.02"): a produção restrita exige desde 07/12/2026
  // (conferido com o certificado real; com 1.01 recusa E1235 "TVerNFSe - The Pattern constraint failed").
  // Nele, finNFSe vem logo após tpEmit e indDest (0 = o destinatário é o próprio tomador) logo após toma.
  // A produção, nos endereços atuais (Ambiente 1), continua só na 1.01 com o leiaute anterior (NT 004)
  // até o fim da transição (adequação até 01/01/2027); a 1.02 lá só nos endereços novos /v2.
  // Forçar um leiaute: cfg.leiaute = 'nt009' ou 'anterior'.
  const nt009 = cfg.leiaute ? cfg.leiaute === 'nt009' : !!amb.nt009;
  const xml = `<DPS xmlns="${NS}" versao="${nt009 ? '1.02' : '1.01'}"><infDPS Id="${id}">`
    + `<tpAmb>${amb.tpAmb}</tpAmb><dhEmi>${dh}</dhEmi><verAplic>softlasercrm-1</verAplic>`
    + `<serie>${esc(String(cfg.serie || '1'))}</serie><nDPS>${Number(nota.numero)}</nDPS><dCompet>${dh.slice(0, 10)}</dCompet>`
    + `<tpEmit>1</tpEmit>${nt009 ? '<finNFSe>0</finNFSe>' : ''}<cLocEmi>${cfg.municipio}</cLocEmi>`
    + `<prest><CNPJ>${soDig(cfg.cnpj)}</CNPJ>${im ? `<IM>${im}</IM>` : ''}`
    + `<regTrib><opSimpNac>${op}</opSimpNac>${op === '3' ? `<regApTribSN>${cfg.regApTribSN || 1}</regApTribSN>` : ''}<regEspTrib>0</regEspTrib></regTrib></prest>`
    + toma + (nt009 ? '<indDest>0</indDest>' : '')
    + `<serv><locPrest><cLocPrestacao>${cfg.municipio}</cLocPrestacao></locPrest>`
    + `<cServ><cTribNac>${soDig(cfg.cTribNac).padStart(6, '0')}</cTribNac>${cfg.cNBS ? `<cNBS>${soDig(cfg.cNBS)}</cNBS>` : ''}<xDescServ>${txt(nota.descricao, 2000)}</xDescServ></cServ></serv>`
    + `<valores><vServPrest><vServ>${dec(nota.valor)}</vServ></vServPrest>`
    + `<trib><tribMun><tribISSQN>1</tribISSQN><tpRetISSQN>1</tpRetISSQN></tribMun><totTrib>${totTrib}</totTrib></trib></valores>`
    + '</infDPS></DPS>';
  return { id, xml };
}

// Evento de cancelamento (e101101). cMotivo: 1 erro na emissão, 2 serviço não prestado, 4 duplicidade.
export function montarCancelamento({ ambiente, chave, cnpj, codigo = 1, motivo }) {
  const amb = AMBIENTES[ambiente] || AMBIENTES.homologacao;
  const id = `PRE${chave}101101`;
  const xml = `<pedRegEvento xmlns="${NS}" versao="1.00"><infPedReg Id="${id}">`
    + `<tpAmb>${amb.tpAmb}</tpAmb><verAplic>softlasercrm-1</verAplic><dhEvento>${dataHoraBrasilia()}</dhEvento>`
    + `<CNPJAutor>${soDig(cnpj)}</CNPJAutor><chNFSe>${chave}</chNFSe>`
    + `<e101101><xDesc>Cancelamento de NFS-e</xDesc><cMotivo>${Number(codigo)}</cMotivo><xMotivo>${txt(motivo, 255)}</xMotivo></e101101>`
    + '</infPedReg></pedRegEvento>';
  return { id, xml };
}

// Assinatura XMLDSig envelopada (RSA-SHA256), referenciando o Id do infDPS/infPedReg.
export function assinar(xml, cert, idRef) {
  const sig = new SignedXml({
    privateKey: cert.chavePem,
    publicCert: cert.certPem,
    signatureAlgorithm: 'http://www.w3.org/2001/04/xmldsig-more#rsa-sha256',
    canonicalizationAlgorithm: 'http://www.w3.org/TR/2001/REC-xml-c14n-20010315',
  });
  sig.addReference({
    xpath: `//*[@Id='${idRef}']`,
    transforms: ['http://www.w3.org/2000/09/xmldsig#enveloped-signature', 'http://www.w3.org/TR/2001/REC-xml-c14n-20010315'],
    digestAlgorithm: 'http://www.w3.org/2001/04/xmlenc#sha256',
    uri: `#${idRef}`,
  });
  sig.computeSignature(xml, { location: { reference: `//*[@Id='${idRef}']`, action: 'after' } });
  return sig.getSignedXml();
}

export const comprimir = (xml) => zlib.gzipSync(Buffer.from(`<?xml version="1.0" encoding="UTF-8"?>${xml}`, 'utf8')).toString('base64');
export const descomprimir = (b64) => zlib.gunzipSync(Buffer.from(b64, 'base64')).toString('utf8');

// Mensagem legível a partir da resposta de erro da Sefin.
function mensagemErro(j, status) {
  const lista = j?.erros || j?.erro || (j?.codigo ? [j] : []);
  const arr = Array.isArray(lista) ? lista : [lista];
  const msg = arr.map((e) => [e.codigo || e.Codigo, e.descricao || e.Descricao || e.mensagem, e.complemento || e.Complemento].filter(Boolean).join(' - ')).filter(Boolean).join(' | ');
  return msg || `a Receita respondeu com erro ${status}`;
}

// Cliente HTTP com o certificado da clínica (mTLS).
export function criarClienteNfse({ ambiente, cert, base }) {
  const amb = AMBIENTES[ambiente] || AMBIENTES.homologacao;
  const agente = new https.Agent({ key: cert.chavePem, cert: cert.cadeiaPem || cert.certPem, keepAlive: false });
  async function chamar(metodo, url, corpo, binario = false) {
    const u = new URL(url);
    const opts = { method: metodo, headers: { Accept: binario ? 'application/pdf' : 'application/json' }, timeout: 45e3 };
    if (u.protocol === 'https:') opts.agent = agente;
    const payload = corpo ? Buffer.from(JSON.stringify(corpo)) : null;
    if (payload) Object.assign(opts.headers, { 'Content-Type': 'application/json', 'Content-Length': payload.length });
    const mod = u.protocol === 'https:' ? https : await import('node:http');
    return new Promise((ok, falha) => {
      const r = mod.request(u, opts, (res) => {
        const partes = [];
        res.on('data', (c) => partes.push(c));
        res.on('end', () => {
          let buf = Buffer.concat(partes);
          if (/gzip/.test(res.headers['content-encoding'] || '')) { try { buf = zlib.gunzipSync(buf); } catch { /* ignore */ } }
          if (binario && res.statusCode < 300) return ok(buf);
          let j = {};
          try { j = JSON.parse(buf.toString('utf8') || '{}'); } catch { j = { mensagem: buf.toString('utf8').slice(0, 300) }; }
          ok({ status: res.statusCode, j });
        });
      });
      r.on('timeout', () => r.destroy(new ErroNfse('A Receita demorou para responder. Tente de novo em alguns minutos.')));
      r.on('error', (e) => falha(e instanceof ErroNfse ? e : new ErroNfse(`Sem conexão com a Receita: ${e.message}`)));
      if (payload) r.write(payload);
      r.end();
    });
  }
  const sefin = base?.sefin || amb.sefin;
  const adn = base?.adn || amb.adn;
  return {
    async emitir(dpsAssinada) {
      const { status, j } = await chamar('POST', `${sefin}/nfse`, { dpsXmlGZipB64: comprimir(dpsAssinada) });
      if (j?.chaveAcesso) {
        let xml = null; let numero = j.nNFSe || null;
        if (j.nfseXmlGZipB64) {
          try { xml = descomprimir(j.nfseXmlGZipB64); numero = numero || (xml.match(/<nNFSe>(\d+)<\/nNFSe>/) || [])[1] || null; } catch { /* ignore */ }
        }
        return { chave: j.chaveAcesso, numero, xml, idDps: j.idDps || null };
      }
      throw new ErroNfse(`Nota recusada: ${mensagemErro(j, status)}`, { status, resposta: j });
    },
    async consultarPorDps(id) {
      const { status, j } = await chamar('GET', `${sefin}/dps/${encodeURIComponent(id)}`);
      if (status === 404) return null;
      if (j?.chaveAcesso) return { chave: j.chaveAcesso };
      throw new ErroNfse(mensagemErro(j, status));
    },
    async cancelar(eventoAssinado, chave) {
      const { status, j } = await chamar('POST', `${sefin}/nfse/${chave}/eventos`, { pedidoRegistroEventoXmlGZipB64: comprimir(eventoAssinado) });
      if (status < 300 && !j?.erro && !j?.erros) return { ok: true, resposta: j };
      throw new ErroNfse(`Cancelamento recusado: ${mensagemErro(j, status)}`);
    },
    // XML autorizado da nota, guardado no Ambiente de Dados Nacional (usado para gerar o DANFSe).
    async buscarXml(chave) {
      const { status, j } = await chamar('GET', `${adn}/contribuintes/NFSe/${chave}`);
      if (j?.nfseXmlGZipB64) return descomprimir(j.nfseXmlGZipB64);
      throw new ErroNfse(`Não foi possível buscar a nota na Receita: ${mensagemErro(j, status)}`);
    },
  };
}
