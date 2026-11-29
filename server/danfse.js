// DANFSe gerado pelo próprio sistema a partir do XML autorizado da NFS-e.
// Desde a NT 008/2026 a Receita suspendeu a API que devolvia o PDF pronto (03/08/2026):
// a geração passou a ser responsabilidade do sistema emissor. A página sai pronta para
// imprimir ou "Salvar como PDF" pelo navegador.
import { DOMParser } from '@xmldom/xmldom';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const brl = (v) => (v === '' || v == null || Number.isNaN(Number(v)) ? '—' : Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }));
const doc = (d) => {
  const n = String(d || '').replace(/\D/g, '');
  if (n.length === 14) return n.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
  if (n.length === 11) return n.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');
  return d || '—';
};
const dataHora = (s) => {
  if (!s) return '—';
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? s : d.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
};
const data = (s) => (s && /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10).split('-').reverse().join('/') : s || '—');
const TRIB_ISSQN = { 1: 'Operação tributável', 2: 'Imunidade', 3: 'Exportação de serviço', 4: 'Não incidência' };
const RET_ISSQN = { 1: 'Não retido', 2: 'Retido pelo tomador', 3: 'Retido pelo intermediário' };
const SIMPLES = { 1: 'Não optante', 2: 'Optante - MEI', 3: 'Optante - ME/EPP' };

export function lerNfse(xml) {
  const d = new DOMParser().parseFromString(xml, 'text/xml');
  const um = (tag, raiz = d) => raiz?.getElementsByTagName?.(tag)?.[0] || null;
  const t = (tag, raiz = d) => um(tag, raiz)?.textContent?.trim() || '';
  const inf = um('infNFSe');
  const emit = um('emit', inf);
  const end = um('enderNac', emit);
  const dps = um('infDPS');
  const toma = um('toma', dps);
  const vNfse = inf ? [...Array.from(inf.childNodes)].find((n) => n.nodeName === 'valores') : null;
  return {
    chave: (inf?.getAttribute('Id') || '').replace(/^NFS/, ''),
    numero: t('nNFSe', inf), dhProc: t('dhProc', inf), ambGer: t('ambGer', inf), cStat: t('cStat', inf),
    local: t('xLocEmi', inf), localPrest: t('xLocPrestacao', inf), localIncid: t('xLocIncid', inf), xTribNac: t('xTribNac', inf),
    emit: {
      doc: t('CNPJ', emit) || t('CPF', emit), im: t('IM', emit), nome: t('xNome', emit), fone: t('fone', emit), email: t('email', emit),
      end: end ? [t('xLgr', end), t('nro', end), t('xCpl', end), t('xBairro', end)].filter(Boolean).join(', ') + (t('UF', end) ? ` - ${t('UF', end)}` : '') + (t('CEP', end) ? ` - CEP ${t('CEP', end)}` : '') : '',
    },
    dps: {
      serie: t('serie', dps), n: t('nDPS', dps), dhEmi: t('dhEmi', dps), dCompet: t('dCompet', dps), tpAmb: t('tpAmb', dps),
      simples: t('opSimpNac', dps),
    },
    toma: toma ? { doc: t('CNPJ', toma) || t('CPF', toma), nome: t('xNome', toma), email: t('email', toma), fone: t('fone', toma) } : null,
    serv: { cTribNac: t('cTribNac', dps), cNBS: t('cNBS', dps), desc: t('xDescServ', dps) },
    valores: {
      vServ: t('vServ', dps), tribISSQN: t('tribISSQN', dps), tpRetISSQN: t('tpRetISSQN', dps), pTotTribSN: t('pTotTribSN', dps),
      vBC: t('vBC', vNfse), pAliq: t('pAliqAplic', vNfse), vISSQN: t('vISSQN', vNfse), vTotalRet: t('vTotalRet', vNfse), vLiq: t('vLiq', vNfse),
    },
  };
}

export function htmlDanfse(xml, { cancelada = false } = {}) {
  const n = lerNfse(xml);
  const teste = n.ambGer === '2' || n.dps.tpAmb === '2';
  const linha = (rot, val) => `<div class="c"><small>${esc(rot)}</small><b>${esc(val || '—')}</b></div>`;
  const consulta = `https://www.nfse.gov.br/ConsultaPublica/?tpc=1&chave=${encodeURIComponent(n.chave)}`;
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>DANFSe ${esc(n.numero)}</title>
<style>
*{box-sizing:border-box}body{font:12px/1.35 Arial,Helvetica,sans-serif;color:#111;background:#eee;margin:0;padding:16px}
.pg{background:#fff;max-width:800px;margin:0 auto;padding:18px 20px;border:1px solid #bbb;position:relative;overflow:hidden}
h1{font-size:15px;margin:0}h2{font-size:11px;margin:12px 0 4px;padding:3px 6px;background:#e9e9e9;text-transform:uppercase;letter-spacing:.03em}
.top{display:flex;justify-content:space-between;gap:12px;border-bottom:2px solid #111;padding-bottom:8px}
.g{display:grid;grid-template-columns:repeat(4,1fr);border:1px solid #ccc;border-width:1px 0 0 1px}
.c{border:1px solid #ccc;border-width:0 1px 1px 0;padding:4px 6px;min-height:34px}.c small{display:block;color:#555;font-size:9.5px;text-transform:uppercase}
.c b{font-weight:600;word-break:break-word}.w2{grid-column:span 2}.w4{grid-column:span 4}
.desc{border:1px solid #ccc;padding:6px;white-space:pre-wrap;min-height:48px}
.chave{font:600 12px/1.4 monospace;letter-spacing:.04em}
.marca{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;pointer-events:none}
.marca span{transform:rotate(-30deg);font:700 64px Arial;color:rgba(200,0,0,.14);white-space:nowrap}
.bar{max-width:800px;margin:0 auto 10px;display:flex;gap:8px;justify-content:flex-end}
.bar button{font:600 13px Arial;padding:8px 14px;border-radius:6px;border:1px solid #333;background:#111;color:#fff;cursor:pointer}
@media print{body{background:#fff;padding:0}.bar{display:none}.pg{border:0;max-width:none}}
</style></head><body>
<div class="bar"><button type="button" id="imprimir">Imprimir / salvar PDF</button></div>
<div class="pg">
${teste || cancelada ? `<div class="marca"><span>${cancelada ? 'CANCELADA' : 'SEM VALOR FISCAL'}</span></div>` : ''}
<div class="top"><div><h1>DANFSe - Documento Auxiliar da NFS-e</h1><div>${teste ? 'Ambiente de teste (produção restrita): sem valor fiscal' : 'Nota Fiscal de Serviço eletrônica - padrão nacional'}</div></div>
<div style="text-align:right"><small>Número da NFS-e</small><div style="font:700 20px Arial">${esc(n.numero || '—')}</div></div></div>
<h2>Chave de acesso</h2><div class="chave">${esc(n.chave.replace(/(\d{4})(?=\d)/g, '$1 '))}</div>
<div style="font-size:10.5px;margin-top:2px">Consulte a autenticidade em ${esc(consulta)}</div>
<h2>Nota</h2><div class="g">${linha('Emitida em', dataHora(n.dhProc))}${linha('Competência', data(n.dps.dCompet))}${linha('Série / nº da DPS', `${n.dps.serie} / ${n.dps.n}`)}${linha('Emissão da DPS', dataHora(n.dps.dhEmi))}</div>
<h2>Prestador do serviço</h2><div class="g">${linha('Nome / razão social', n.emit.nome).replace('class="c"', 'class="c w2"')}${linha('CNPJ / CPF', doc(n.emit.doc))}${linha('Inscrição municipal', n.emit.im)}
${linha('Endereço', n.emit.end).replace('class="c"', 'class="c w2"')}${linha('Telefone', n.emit.fone)}${linha('Simples Nacional', SIMPLES[n.dps.simples] || n.dps.simples)}</div>
<h2>Tomador do serviço</h2><div class="g">${n.toma ? `${linha('Nome / razão social', n.toma.nome).replace('class="c"', 'class="c w2"')}${linha('CPF / CNPJ', doc(n.toma.doc))}${linha('E-mail', n.toma.email)}` : '<div class="c w4"><b>Não identificado</b></div>'}</div>
<h2>Serviço prestado</h2><div class="g">${linha('Código de tributação nacional', n.serv.cTribNac)}${linha('Descrição do código', n.xTribNac).replace('class="c"', 'class="c w2"')}${linha('Local da prestação', n.localPrest)}</div>
<div class="desc">${esc(n.serv.desc)}</div>
<h2>Tributação e valores</h2><div class="g">${linha('Valor do serviço', brl(n.valores.vServ))}${linha('Base de cálculo', brl(n.valores.vBC))}${linha('Alíquota ISSQN', n.valores.pAliq ? `${n.valores.pAliq}%` : '—')}${linha('Valor do ISSQN', brl(n.valores.vISSQN))}
${linha('Tributação do ISSQN', TRIB_ISSQN[n.valores.tribISSQN] || n.valores.tribISSQN)}${linha('Retenção do ISSQN', RET_ISSQN[n.valores.tpRetISSQN] || n.valores.tpRetISSQN)}${linha('Município de incidência', n.localIncid)}${linha('Tributos aprox. (Simples)', n.valores.pTotTribSN ? `${n.valores.pTotTribSN}%` : '—')}
<div class="c w2"><small>Total retido</small><b>${esc(brl(n.valores.vTotalRet || 0))}</b></div><div class="c w2"><small>Valor líquido da nota</small><b style="font-size:15px">${esc(brl(n.valores.vLiq || n.valores.vServ))}</b></div></div>
<p style="font-size:10px;color:#555;margin:10px 0 0">Documento gerado pelo sistema emissor a partir do XML autorizado pela Sefin Nacional (NT 008/2026).</p>
</div><script src="/js/imprimir.js"></script></body></html>`;
}
