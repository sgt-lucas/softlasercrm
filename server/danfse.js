// DANFSe v2.0 no leiaute da Nota Técnica SE/CGNFS-e nº 008/2026 (versão 1.02), gerado a partir
// do XML autorizado. A NT 008 suspendeu a API oficial do PDF em 03/08/2026 e transferiu a geração
// para o sistema emissor, obrigando o modelo do Anexo I: A4 retrato, página única, borda de 1 pt,
// divisórias de 0,5 pt, cinza 5% no cabeçalho, nos títulos e em dois campos, Arial nos títulos e
// Microsoft Sans Serif no conteúdo, QR Code da Consulta Pública e marcas d'água previstas.
import { DOMParser } from '@xmldom/xmldom';
import QRCode from 'qrcode';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const vazio = (v) => v === undefined || v === null || String(v).trim() === '';
const ou = (v) => (vazio(v) ? '-' : v); // nota 12: campo sem informação no XML leva um traço
const corta = (s, n) => (vazio(s) ? s : (String(s).length > n ? `${String(s).slice(0, n - 3)}...` : String(s)));
const brl = (v) => (vazio(v) ? '-' : `R$ ${Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
const pct = (v) => (vazio(v) ? '-' : `${Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`);
const dig = (s) => String(s || '').replace(/\D/g, '');
const docFmt = (d) => {
  const n = dig(d);
  if (n.length === 14) return n.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
  if (n.length === 11) return n.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');
  return d;
};
const cepFmt = (c) => (dig(c).length === 8 ? dig(c).replace(/^(\d{2})(\d{3})(\d{3})$/, '$1.$2-$3') : c);
// Datas como estão no XML (horário local do emissor), sem conversão de fuso.
const dt = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}:\d{2}:\d{2}))?/.exec(s || ''); return m ? `${m[3]}/${m[2]}/${m[1]}${m[4] ? ` ${m[4]}` : ''}` : s; };
const tribNacFmt = (c) => (dig(c).length === 6 ? dig(c).replace(/^(\d{2})(\d{2})(\d{2})$/, '$1.$2.$3') : c);
const nbsFmt = (c) => (dig(c).length === 9 ? dig(c).replace(/^(\d)(\d{4})(\d{2})(\d{2})$/, '$1.$2.$3.$4') : c);
const UF_IBGE = { 11: 'RO', 12: 'AC', 13: 'AM', 14: 'RR', 15: 'PA', 16: 'AP', 17: 'TO', 21: 'MA', 22: 'PI', 23: 'CE', 24: 'RN', 25: 'PB', 26: 'PE', 27: 'AL', 28: 'SE', 29: 'BA', 31: 'MG', 32: 'ES', 33: 'RJ', 35: 'SP', 41: 'PR', 42: 'SC', 43: 'RS', 50: 'MS', 51: 'MT', 52: 'GO', 53: 'DF' };
const ufDe = (cMun) => UF_IBGE[String(cMun || '').slice(0, 2)] || '';

const D = {
  tpEmit: { 1: 'Prestador', 2: 'Tomador', 3: 'Intermediário' },
  cStat: { 100: 'NFS-e Gerada', 101: 'NFS-e de Substituição Gerada', 102: 'NFS-e de Decisão Judicial', 103: 'NFS-e Avulsa', 107: 'NFS-e MEI' },
  finNFSe: { 0: 'NFS-e regular' },
  ambGer: { 1: 'Prefeitura', 2: 'Sistema Nacional da NFS-e' },
  tpAmb: { 1: 'Produção', 2: 'Homologação' },
  opSimpNac: { 1: 'Não Optante', 2: 'Optante - Microempreendedor Individual (MEI)', 3: 'Optante - Microempresa ou Empresa de Pequeno Porte (ME/EPP)' },
  regApTribSN: {
    1: 'Regime de apuração dos tributos federais e municipal pelo Simples Nacional',
    2: 'Regime de apuração dos tributos federais pelo SN e ISSQN por fora do SN conforme respectiva legislação municipal do tributo',
    3: 'Regime de apuração dos tributos federais e municipal por fora do SN conforme respectivas legislações federal e municipal de cada tributo',
  },
  regEspTrib: { 0: 'Nenhum', 1: 'Ato Cooperado (Cooperativa)', 2: 'Estimativa', 3: 'Microempresa Municipal', 4: 'Notário ou Registrador', 5: 'Profissional Autônomo', 6: 'Sociedade de Profissionais', 9: 'Outros' },
  tribISSQN: { 1: 'Operação Tributável', 2: 'Imunidade', 3: 'Exportação de Serviço', 4: 'Não Incidência' },
  tpRetISSQN: { 1: 'Não Retido', 2: 'Retido pelo Tomador', 3: 'Retido pelo Intermediário' },
  tpImunidade: { 0: 'Imunidade (tipo não informado na nota de origem)', 1: 'Patrimônio, renda ou serviços, uns dos outros', 2: 'Templos de qualquer culto', 3: 'Patrimônio, renda ou serviços dos partidos políticos...', 4: 'Livros, jornais, periódicos e o papel destinado a sua impressão', 5: 'Fonogramas e videofonogramas musicais produzidos no Brasil...' },
};
const desc = (tab, v, n = 37) => (vazio(v) ? '-' : corta(D[tab]?.[v] || v, n));

export function lerNfse(xml) {
  const d = new DOMParser().parseFromString(xml, 'text/xml');
  const um = (tag, raiz = d) => (raiz ? raiz.getElementsByTagName(tag)[0] || null : null);
  const t = (tag, raiz = d) => um(tag, raiz)?.textContent?.trim() || '';
  const filho = (raiz, nome) => (raiz ? Array.from(raiz.childNodes).find((n) => n.nodeName === nome) || null : null);
  const inf = um('infNFSe');
  const dps = um('infDPS');
  const emit = filho(inf, 'emit');
  const prest = filho(dps, 'prest');
  const toma = filho(dps, 'toma');
  const interm = filho(dps, 'interm');
  const pessoa = (p, endNfse) => {
    if (!p) return null;
    const end = endNfse || um('end', p);
    const cMun = t('cMun', end);
    return {
      doc: t('CNPJ', p) || t('CPF', p) || t('NIF', p), im: t('IM', p), fone: t('fone', p), nome: t('xNome', p), email: t('email', p),
      cMun, uf: t('UF', end) || ufDe(cMun), cep: t('CEP', end),
      end: end ? [t('xLgr', end), t('nro', end), t('xCpl', end), t('xBairro', end)].filter(Boolean).join(', ') : '',
    };
  };
  const ibs = um('IBSCBS', inf) && Array.from(inf.getElementsByTagName('IBSCBS')).find((n) => n.parentNode === inf);
  const vNfse = filho(inf, 'valores');
  const vDps = filho(dps, 'valores');
  const prestador = pessoa(prest);
  const em = pessoa(emit, filho(emit, 'enderNac'));
  return {
    chave: (inf?.getAttribute('Id') || '').replace(/^NFS/, ''),
    nNFSe: t('nNFSe', inf), dhProc: t('dhProc', inf), ambGer: t('ambGer', inf), cStat: t('cStat', inf),
    xLocEmi: t('xLocEmi', inf), xLocPrestacao: t('xLocPrestacao', inf), xLocIncid: t('xLocIncid', inf),
    xTribNac: t('xTribNac', inf), xTribMun: t('xTribMun', inf),
    tpAmb: t('tpAmb', dps), dCompet: t('dCompet', dps), nDPS: t('nDPS', dps), serie: t('serie', dps), dhEmi: t('dhEmi', dps),
    tpEmit: t('tpEmit', dps), finNFSe: t('finNFSe', dps) || '0', chSubstda: t('chSubstda', dps),
    prest: { ...prestador, doc: prestador?.doc || em?.doc, im: prestador?.im || em?.im, nome: em?.nome || prestador?.nome, end: em?.end || prestador?.end, cMun: em?.cMun || prestador?.cMun, uf: em?.uf || prestador?.uf, cep: em?.cep || prestador?.cep, fone: prestador?.fone || em?.fone, email: prestador?.email || em?.email, xMun: t('xLocEmi', inf) },
    opSimpNac: t('opSimpNac', prest), regApTribSN: t('regApTribSN', prest), regEspTrib: t('regEspTrib', prest),
    toma: pessoa(toma), interm: pessoa(interm),
    indDest: t('indDest', dps), dest: pessoa(um('dest', dps)),
    cTribNac: t('cTribNac', dps), cTribMun: t('cTribMun', dps), cNBS: t('cNBS', dps), xDescServ: t('xDescServ', dps),
    cLocPrestacao: t('cLocPrestacao', dps), cPaisPrestacao: t('cPaisPrestacao', dps), xInfComp: t('xInfComp', dps),
    cObra: t('cObra', dps), inscImobFisc: t('inscImobFisc', dps), idAtvEvt: t('idAtvEvt', dps),
    tribISSQN: t('tribISSQN', vDps), tpRetISSQN: t('tpRetISSQN', vDps), tpImunidade: t('tpImunidade', vDps), cPaisResult: t('cPaisResult', vDps),
    tpSusp: t('tpSusp', vDps), nProcesso: t('nProcesso', vDps), nBM: t('nBM', vDps), vRedBCBM: t('vRedBCBM', vDps), pRedBCBM: t('pRedBCBM', vDps),
    vServ: t('vServ', vDps), vDescIncond: t('vDescIncond', vDps), vDescCond: t('vDescCond', vDps), vDR: t('vDR', vDps) || t('vCalcDR', vNfse),
    vRetIRRF: t('vRetIRRF', vDps), vRetCP: t('vRetCP', vDps), vRetCSLL: t('vRetCSLL', vDps), vPis: t('vPis', vDps), vCofins: t('vCofins', vDps), tpRetPisCofins: t('tpRetPisCofins', vDps),
    pTotTribSN: t('pTotTribSN', vDps), pTotTribFed: t('pTotTribFed', vDps), pTotTribEst: t('pTotTribEst', vDps), pTotTribMun: t('pTotTribMun', vDps),
    vTotTribFed: t('vTotTribFed', vDps), vTotTribEst: t('vTotTribEst', vDps), vTotTribMun: t('vTotTribMun', vDps),
    vBC: t('vBC', vNfse), pAliqAplic: t('pAliqAplic', vNfse), vISSQN: t('vISSQN', vNfse), vTotalRet: t('vTotalRet', vNfse), vLiq: t('vLiq', vNfse),
    ibs: ibs ? {
      cIndOp: t('cIndOp', dps), cLocalidadeIncid: t('cLocalidadeIncid', ibs), xLocalidadeIncid: t('xLocalidadeIncid', ibs),
      CST: t('CST', dps), cClassTrib: t('cClassTrib', dps), vBC: t('vBC', ibs), pRedAliqUF: t('pRedAliqUF', ibs), pRedAliqMun: t('pRedAliqMun', ibs), pRedAliqCBS: t('pRedAliqCBS', ibs),
      pIBSUF: t('pIBSUF', ibs), pIBSMun: t('pIBSMun', ibs), pAliqEfetMun: t('pAliqEfetMun', ibs), vIBSMun: t('vIBSMun', ibs), pAliqEfetUF: t('pAliqEfetUF', ibs), vIBSUF: t('vIBSUF', ibs),
      vIBSTot: t('vIBSTot', ibs), pCBS: t('pCBS', ibs), pAliqEfetCBS: t('pAliqEfetCBS', ibs), vCBS: t('vCBS', ibs), vTotNF: t('vTotNF', ibs), vCalcReeRepRes: t('vCalcReeRepRes', ibs),
    } : null,
  };
}

export async function htmlDanfse(xml, { cancelada = false, substituida = false } = {}) {
  const n = lerNfse(xml);
  const consulta = `https://www.nfse.gov.br/ConsultaPublica/?tpc=1&chave=${n.chave}`;
  const qr = n.chave ? await QRCode.toString(consulta, { type: 'svg', margin: 0, errorCorrectionLevel: 'M' }) : '';
  const homolog = n.tpAmb === '2';
  // Célula: rótulo em cima, conteúdo embaixo. w = colunas ocupadas (1 a 4).
  const c = (rot, val, { w = 1, cls = '' } = {}) => `<div class="c w${w} ${cls}"><i>${esc(rot)}</i><span>${esc(ou(val))}</span></div>`;
  const titulo = (txt, w = 1) => `<div class="c w${w} t"><b>${esc(txt)}</b></div>`;
  const aviso = (txt) => `<div class="blk"><div class="r"><div class="c w4 t"><b>${esc(txt)}</b></div></div></div>`;
  const munUf = (p) => (p && (p.xMun || p.uf) ? [p.xMun, p.uf].filter(Boolean).join(' / ') : '');
  const ibgeCep = (p) => (p && (p.cMun || p.cep) ? [p.cMun || '-', p.cep ? cepFmt(p.cep) : '-'].join(' / ') : '');
  const pessoaBloco = (rot, p, comIM = true) => `<div class="blk">
    <div class="r">${titulo(rot)}${c('CNPJ / CPF / NIF', p.doc && docFmt(p.doc))}${comIM ? c('Indicador Municipal (Inscrição)', p.im) : '<div class="c w1"></div>'}${c('Telefone', p.fone)}</div>
    <div class="r">${c('Nome / Nome Empresarial', corta(p.nome, 80), { w: 2 })}${c('Município / Sigla UF', corta(munUf(p), 37))}${c('Código IBGE / CEP', ibgeCep(p))}</div>
    <div class="r">${c('Endereço', corta(p.end, 80), { w: 2 })}${c('E-mail', corta(p.email, 80), { w: 2 })}</div></div>`;
  const ateFim2026 = !n.dCompet || n.dCompet.slice(0, 4) <= '2026';
  const localPrest = n.cLocPrestacao ? [n.xLocPrestacao, ufDe(n.cLocPrestacao), 'BR'].filter(Boolean).join(' / ') : (n.cPaisPrestacao || '');
  const localIncid = n.xLocIncid ? [n.xLocIncid, ufDe(n.cLocPrestacao) || n.prest.uf, n.cPaisResult || 'BR'].filter(Boolean).join(' / ') : '';
  const totIbsCbs = n.ibs && (!vazio(n.ibs.vIBSTot) || !vazio(n.ibs.vCBS)) ? Number(n.ibs.vIBSTot || 0) + Number(n.ibs.vCBS || 0) : '';
  const retFed = [n.vRetCSLL].filter((x) => !vazio(x));
  const aprox = (() => {
    const p = (v, pc) => (!vazio(v) ? brl(v) : !vazio(pc) ? pct(pc) : null);
    const fed = p(n.vTotTribFed, n.pTotTribFed); const est = p(n.vTotTribEst, n.pTotTribEst); const mun = p(n.vTotTribMun, n.pTotTribMun);
    if (fed || est || mun) return `Totais Aproximados dos Tributos cfe. Lei nº 12.741/2012: Federais: ${fed || '-'} ; Estaduais: ${est || '-'} ; Municipais: ${mun || '-'}`;
    if (!vazio(n.pTotTribSN)) return `Totais Aproximados dos Tributos cfe. Lei nº 12.741/2012: ${pct(n.pTotTribSN)} (alíquota do Simples Nacional)`;
    return 'Totais Aproximados dos Tributos cfe. Lei nº 12.741/2012: Federais: - ; Estaduais: - ; Municipais: -';
  })();
  const compl = [
    n.chSubstda && `NFS-e Subst.: ${n.chSubstda}`,
    n.cObra && `Cod. Obra: ${n.cObra}`, n.inscImobFisc && `Insc. Imob.: ${n.inscImobFisc}`, n.idAtvEvt && `Cod. Evt.: ${n.idAtvEvt}`,
    n.xInfComp, aprox,
  ].filter(Boolean);
  const marca = cancelada ? 'CANCELADA' : substituida ? 'SUBSTITUÍDA' : '';
  const issqnAplica = n.tribISSQN && n.tribISSQN !== '4';

  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>DANFSe ${esc(n.nNFSe)}</title>
<style>
@page{size:A4 portrait;margin:0}
*{box-sizing:border-box;margin:0;padding:0}
html{background:#e8e8e8}
body{font-family:"Microsoft Sans Serif",Arial,Helvetica,sans-serif;color:#000;font-size:7pt;line-height:1.2}
.bar{width:21cm;margin:12px auto;display:flex;justify-content:flex-end;gap:8px}
.bar button{font:600 13px Arial,sans-serif;padding:8px 14px;border-radius:6px;border:1px solid #333;background:#111;color:#fff;cursor:pointer}
.folha{width:21cm;height:29.7cm;margin:0 auto 24px;background:#fff;padding:.3cm;position:relative;overflow:hidden}
.pg{border:1pt solid #000;height:100%;display:flex;flex-direction:column;position:relative}
.blk{border-top:.5pt solid #000}
.blk:first-child{border-top:0}
.r{display:flex;min-height:.63cm}
.c{padding:.06cm .14cm;overflow:hidden}
.w1{width:25%}.w2{width:50%}.w3{width:75%}.w4{width:100%}
.c i{display:block;font:bold 6pt Arial,Helvetica,sans-serif;font-style:normal}
.c span{display:block;font-size:7pt;white-space:pre-wrap;word-break:break-word}
.t{background:#f2f2f2}
.t b{font:bold 7pt Arial,Helvetica,sans-serif;text-transform:uppercase}
.id .c i{font-size:7pt;text-transform:uppercase}
.cab{display:flex;height:1.16cm;background:#f2f2f2;border-bottom:.5pt solid #000}
.cab .logo{width:5.11cm;display:flex;align-items:center;padding-left:.19cm}
.cab .logo img{width:4cm;height:.85cm;object-fit:contain;object-position:left center}
.cab .tit{width:10.21cm;text-align:center;font:bold 9pt Arial,Helvetica,sans-serif;display:flex;flex-direction:column;justify-content:center}
.cab .tit .sv{color:#e00000}
.cab .amb{width:5.09cm;padding:.06cm .1cm}
.cab .amb .m{font-size:8pt}.cab .amb small{display:block;font-size:6pt}
.id{display:flex}
.id .campos{width:15.3cm}
.id .qr{width:5.1cm;display:flex;flex-direction:column;align-items:center;padding-top:.15cm}
.id .qr svg{width:1.52cm;height:1.52cm}
.id .qr p{font-size:6pt;text-align:center;width:4.72cm;margin-top:.12cm;line-height:1.15}
.chave span{font-size:8pt;letter-spacing:.02em}
.desc{min-height:2.2cm}
.compl{flex:1;border-top:.5pt solid #000;padding:.06cm .14cm}
.compl b{font:bold 7pt Arial,Helvetica,sans-serif;text-transform:uppercase;display:block;margin-bottom:.06cm}
.compl p{font-size:7pt;margin-bottom:.04cm}
.vl{background:#f2f2f2}
.marca{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;pointer-events:none;z-index:2}
.marca span{transform:rotate(-38deg);font:72pt Arial,Helvetica,sans-serif;color:#a6a6a6;opacity:.55;letter-spacing:.05em}
@media print{html{background:#fff}.bar{display:none}.folha{margin:0}}
@media screen and (max-width:22cm){.folha{zoom:.9}}
</style></head><body>
<div class="bar"><button type="button" id="imprimir">Imprimir / salvar PDF</button></div>
<div class="folha"><div class="pg">
${marca ? `<div class="marca"><span>${marca}</span></div>` : ''}
<div class="cab">
  <div class="logo"><img src="/img/logo-nfse.png" alt="NFS-e"></div>
  <div class="tit"><div>DANFSe v2.0</div><div>Documento Auxiliar da NFS-e</div>${homolog ? '<div class="sv">NFS-e SEM VALIDADE JURÍDICA</div>' : ''}</div>
  <div class="amb"><div class="m">Município: ${esc(corta([n.xLocEmi, n.prest.uf].filter(Boolean).join(' - '), 37) || '-')}</div><small>Ambiente Gerador: ${esc(desc('ambGer', n.ambGer))}</small><small>Tipo de Ambiente: ${esc(desc('tpAmb', n.tpAmb))}</small></div>
</div>
<div class="id">
  <div class="campos">
    <div class="r chave">${c('Chave de Acesso da NFS-e', n.chave, { w: 4 })}</div>
    <div class="r">${c('Número da NFS-e', n.nNFSe, { w: 1 }).replace('w1', 'w1x')}${c('Competência da NFS-e', dt(n.dCompet)).replace('w1', 'w1x')}${c('Data e Hora da Emissão da NFS-e', dt(n.dhProc)).replace('w1', 'w1x')}</div>
    <div class="r">${c('Número da DPS', n.nDPS).replace('w1', 'w1x')}${c('Série da DPS', n.serie).replace('w1', 'w1x')}${c('Data e Hora da Emissão da DPS', dt(n.dhEmi)).replace('w1', 'w1x')}</div>
    <div class="r">${c('Emitente da NFS-e', desc('tpEmit', n.tpEmit, 13), { cls: 't' }).replace('w1', 'w1x')}${c('Situação da NFS-e', desc('cStat', n.cStat)).replace('w1', 'w1x')}${c('Finalidade', desc('finNFSe', n.finNFSe)).replace('w1', 'w1x')}</div>
  </div>
  <div class="qr">${qr}<p>A autenticidade desta NFS-e pode ser verificada pela leitura deste código QR ou pela consulta da chave de acesso no portal nacional da NFS-e</p></div>
</div>
<style>.w1x{width:33.333%}.id .t i{text-transform:uppercase}</style>
<div class="blk">
  <div class="r">${titulo('Prestador / Fornecedor')}${c('CNPJ / CPF / NIF', n.prest.doc && docFmt(n.prest.doc))}${c('Indicador Municipal (Inscrição)', n.prest.im)}${c('Telefone', n.prest.fone)}</div>
  <div class="r">${c('Nome / Nome Empresarial', corta(n.prest.nome, 80), { w: 2 })}${c('Município / Sigla UF', corta(munUf(n.prest), 37))}${c('Código IBGE / CEP', ibgeCep(n.prest))}</div>
  <div class="r">${c('Endereço', corta(n.prest.end, 80), { w: 2 })}${c('E-mail', corta(n.prest.email, 80), { w: 2 })}</div>
  <div class="r">${c('Simples Nacional na Data de Competência', desc('opSimpNac', n.opSimpNac))}${c('Regime de Apuração Tributária pelo SN', desc('regApTribSN', n.regApTribSN, 80), { w: 3 })}</div>
</div>
${n.toma ? pessoaBloco('Tomador / Adquirente', n.toma) : aviso('TOMADOR/ADQUIRENTE DA OPERAÇÃO NÃO IDENTIFICADO NA NFS-e')}
${n.indDest === '1' && n.dest ? pessoaBloco('Destinatário da Operação', n.dest, false) : n.toma ? aviso('O DESTINATÁRIO É O PRÓPRIO TOMADOR/ADQUIRENTE DA OPERAÇÃO') : aviso('DESTINATÁRIO DA OPERAÇÃO NÃO IDENTIFICADO NA NFS-e')}
${n.interm ? pessoaBloco('Intermediário da Operação', n.interm) : aviso('INTERMEDIÁRIO DA OPERAÇÃO NÃO IDENTIFICADO NA NFS-e')}
<div class="blk">
  <div class="r">${titulo('Serviço Prestado')}${c('Código de Tributação Nacional / Municipal', [tribNacFmt(n.cTribNac), n.cTribMun].filter(Boolean).join(' / '))}${c('Código da NBS', n.cNBS && nbsFmt(n.cNBS))}${c('Local da Prestação / Sigla UF / País', corta(localPrest, 42))}</div>
  <div class="r" style="min-height:.38cm"><div class="c w4"><span>${esc(corta(n.xTribMun || n.xTribNac, 170) || '-')}</span></div></div>
  <div class="r desc">${c('Descrição do Serviço', corta(n.xDescServ, 1300), { w: 4 })}</div>
</div>
${issqnAplica ? `<div class="blk">
  <div class="r">${titulo('Tributação Municipal (ISSQN)')}${c('Tipo de Tributação do ISSQN', desc('tribISSQN', n.tribISSQN, 21))}${c('Município / Sigla UF / País de Incidência do ISSQN', corta(localIncid, 42), { w: 2 })}</div>
  <div class="r">${c('Regime Especial de Tributação do ISSQN', desc('regEspTrib', n.regEspTrib))}${c('Tipo de Imunidade do ISSQN', desc('tpImunidade', n.tpImunidade, 40))}${c('Suspensão da Exigibilidade do ISSQN', n.tpSusp ? (n.tpSusp === '1' ? 'Decisão Judicial' : 'Processo Administrativo') : '')}${c('Número Processo Suspensão', n.nProcesso)}</div>
  ${[n.nBM, n.vRedBCBM, n.pRedBCBM, n.vDR, n.vDescIncond].some((x) => !vazio(x)) ? `<div class="r">${c('Benefício Municipal', n.nBM)}${c('Cálculo do BM', !vazio(n.vRedBCBM) ? brl(n.vRedBCBM) : pct(n.pRedBCBM))}${c('Total Deduções/Reduções', brl(n.vDR))}${c('Desconto Incondicionado', brl(n.vDescIncond))}</div>` : ''}
  <div class="r">${c('BC ISSQN', brl(n.vBC))}${c('Alíquota Aplicada', pct(n.pAliqAplic))}${c('Retenção do ISSQN', desc('tpRetISSQN', n.tpRetISSQN, 25))}${c('ISSQN Apurado', brl(n.vISSQN))}</div>
</div>` : aviso('TRIBUTAÇÃO MUNICIPAL (ISSQN) - OPERAÇÃO NÃO SUJEITA AO ISSQN')}
<div class="blk">
  <div class="r">${titulo('Tributação Federal (Exceto CBS)')}${c('IRRF', brl(n.vRetIRRF))}${c('Contribuição Previdenciária - Retida', brl(n.vRetCP))}${c('Contribuições Sociais - Retidas', retFed.length ? brl(retFed.reduce((a, b) => a + Number(b), 0)) : '-')}</div>
  ${ateFim2026 ? `<div class="r">${c('PIS - Débito Apuração Própria', n.tpRetPisCofins === '1' ? brl(0) : brl(n.vPis))}${c('COFINS - Débito Apuração Própria', n.tpRetPisCofins === '1' ? brl(0) : brl(n.vCofins))}${c('Descrição Contrib. Sociais - Retidas', n.tpRetPisCofins, { w: 2 })}</div>` : ''}
</div>
<div class="blk">
  <div class="r">${titulo('Tributação IBS / CBS')}${c('CST / cClassTrib', n.ibs && [n.ibs.CST, n.ibs.cClassTrib].filter(Boolean).join(' / '))}${c('Indicador de Operação / Código IBGE Incidência / Município Incidência / Sigla UF', n.ibs && [n.ibs.cIndOp, n.ibs.cLocalidadeIncid, n.ibs.xLocalidadeIncid, ufDe(n.ibs.cLocalidadeIncid)].filter(Boolean).join(' / '), { w: 2 })}</div>
  <div class="r">${c('Exclusões e Reduções da Base de Cálculo', n.ibs && brl(n.ibs.vCalcReeRepRes))}${c('Base de Cálculo Após Exclusões e Reduções', n.ibs && brl(n.ibs.vBC))}${c('Red. Alíquota IBS / Red. Alíquota CBS', n.ibs && [n.ibs.pRedAliqUF, n.ibs.pRedAliqMun, n.ibs.pRedAliqCBS].some((x) => !vazio(x)) ? [pct(n.ibs.pRedAliqUF), pct(n.ibs.pRedAliqMun), pct(n.ibs.pRedAliqCBS)].join(' / ') : '')}${c('Alíquota - IBS UF / IBS Mun', n.ibs && (n.ibs.pIBSUF || n.ibs.pIBSMun) ? `${pct(n.ibs.pIBSUF)} / ${pct(n.ibs.pIBSMun)}` : '')}</div>
  <div class="r">${c('Alíq. Efetiva Municipal - IBS', n.ibs && pct(n.ibs.pAliqEfetMun))}${c('Valor Apurado Municipal - IBS', n.ibs && brl(n.ibs.vIBSMun))}${c('Alíq. Efetiva Estadual - IBS', n.ibs && pct(n.ibs.pAliqEfetUF))}${c('Valor Apurado Estadual - IBS', n.ibs && brl(n.ibs.vIBSUF))}</div>
  <div class="r">${c('Valor Total Apurado - IBS', n.ibs && brl(n.ibs.vIBSTot))}${c('Alíquota - CBS', n.ibs && pct(n.ibs.pCBS))}${c('Alíquota Efetiva - CBS', n.ibs && pct(n.ibs.pAliqEfetCBS))}${c('Valor Total Apurado - CBS', n.ibs && brl(n.ibs.vCBS))}</div>
</div>
<div class="blk">
  <div class="r">${titulo('Valor Total da NFS-e')}${c('Valor da Operação / Serviço', brl(n.vServ)).replace('<i>', '<i style="font-size:7pt;text-transform:uppercase">')}${c('Desconto Incondicionado', brl(n.vDescIncond))}${c('Desconto Condicionado', brl(n.vDescCond))}</div>
  <div class="r">${c('Total das Retenções (ISSQN / Federais)', brl(n.vTotalRet))}${c('Valor Líquido da NFS-e', brl(n.vLiq)).replace('<i>', '<i style="font-size:7pt;text-transform:uppercase">')}${c('Total do IBS/CBS', vazio(totIbsCbs) ? '-' : brl(totIbsCbs))}${c('Valor Líquido da NFS-e + IBS/CBS', n.ibs && brl(n.ibs.vTotNF), { cls: 'vl' }).replace('<i>', '<i style="font-size:7pt;text-transform:uppercase">')}</div>
</div>
<div class="compl"><b>Informações Complementares</b>${compl.map((x) => `<p>${esc(corta(x, 2000))}</p>`).join('')}</div>
</div></div>
<script src="/js/imprimir.js"></script></body></html>`;
}
