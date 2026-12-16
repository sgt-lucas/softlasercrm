// Contabilidade: comprovante em cada despesa, fechamento do mês (trava o que tem data nele),
// "pacote do contador" (planilha + XML das notas + comprovantes num ZIP) e envio mensal por e-mail.
// A escrituração, o DAS e as declarações continuam com o contador.
import * as XLSX from 'xlsx';
import { papelDoUsuario, pode } from '../permissions.js';
import { idValido } from '../store.js';
import { agoraLocal } from '../agenda.js';
import { conteudoConfere } from './arquivos.js';
import { montarZip } from '../zip.js';
import '../../public/js/folha.js'; // define globalThis.SLFolha (mesmo cálculo da tela)
const Folha = globalThis.SLFolha;

const MES = /^\d{4}-(0[1-9]|1[0-2])$/;
const TIPOS_ARQ = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const MAX_BYTES = 5 * 1024 * 1024;
const MAX_EMAIL = 18 * 1024 * 1024; // provedores costumam recusar anexos acima de ~20 MB
const NOMES_MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const FORMAS = { pix: 'PIX', credito: 'Cartão de crédito', recorrente: 'Cartão recorrente', boleto: 'Boleto', debito: 'Cartão de débito', dinheiro: 'Dinheiro' };
export const nomeMes = (m) => `${NOMES_MES[+m.slice(5, 7) - 1]} de ${m.slice(0, 4)}`;
const arred = (v) => Math.round((Number(v) || 0) * 100) / 100;
const txt = (v, max) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
const seguro = (v) => String(v || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w.\- ]+/g, '_').trim().slice(0, 60) || 'arquivo';
const mesAnterior = (m) => { const [a, n] = m.split('-').map(Number); return n === 1 ? `${a - 1}-12` : `${a}-${String(n - 1).padStart(2, '0')}`; };
export const CONTAB_PADRAO = { aliquota: 6, aliquotaModo: 'auto', rbt12Manual: null, base: 'recebido', envioAutomatico: false, diaEnvio: 5, emailContador: '' };

// Junta os números do mês (regime de caixa: o que entrou e saiu com data no mês).
export async function dadosDoMes(db, mes) {
  const q = async (col, campo) => (await db.query(`select id, data from docs where col = $1 and data->>'${campo}' like $2`, [col, `${mes}%`])).rows;
  const pags = (await q('pagamentos', 'pagoEm')).filter((r) => ['pago', 'validado'].includes(r.data.status));
  const desp = (await q('despesas', 'pagoEm')).filter((r) => r.data.status === 'pago');
  const rec = await q('receitas', 'data');
  const com = (await db.query("select id, data from docs where col = 'comissoes' and id like $1", [`${mes}_%`])).rows;
  const notas = (await db.query("select id, data from docs where col = 'pagamentos' and data->'nf'->>'data' like $1", [`${mes}%`])).rows
    .filter((r) => r.data.nf && ['emitida', 'cancelada'].includes(r.data.nf.status) && r.data.nf.ambiente !== 'homologacao');
  return { pags, desp, rec, com, notas };
}

// Alíquota do Simples (Anexo III) do mês: pela faixa do faturamento dos 12 meses anteriores (ou o informado
// pelo contador), ou a fixa, se a clínica escolheu assim. Mesmo cálculo da tela (public/js/folha.js).
export async function aliquotaDoMes(db, mes, conf) {
  if (conf.aliquotaModo === 'fixa') return { aliquota: Number(conf.aliquota) || 0, rbt12: null, fixa: true };
  let rbt12 = Number(conf.rbt12Manual) > 0 ? Number(conf.rbt12Manual) : null;
  if (rbt12 == null) {
    const meses = []; let m = mes; for (let i = 0; i < 12; i++) { m = mesAnterior(m); meses.unshift(m); }
    const r = (await db.query(`select data->>'pagoEm' as d, data->>'valor' as v from docs where col = 'pagamentos' and data->>'status' in ('pago','validado') and data->>'pagoEm' >= $1 and data->>'pagoEm' < $2`, [`${meses[0]}-01`, `${mes}-01`])).rows;
    const por = Object.fromEntries(meses.map((x) => [x, 0])); for (const x of r) { const k = String(x.d).slice(0, 7); if (k in por) por[k] += Number(x.v) || 0; }
    rbt12 = Folha.rbt12De(meses.map((x) => por[x]));
  }
  const sn = Folha.simples(rbt12);
  return { aliquota: sn.efetiva, rbt12: arred(rbt12), faixa: sn.faixa, fixa: false };
}

export function resumoDoMes({ pags, desp, rec, com }, conf) {
  const recebido = arred(pags.reduce((s, r) => s + (+r.data.valor || 0), 0));
  const taxas = arred(pags.reduce((s, r) => s + (+r.data.taxaGateway || 0), 0));
  const outras = arred(rec.reduce((s, r) => s + (+r.data.valor || 0), 0));
  const porCat = {};
  for (const r of desp) { const k = r.data.categoria || 'Outros'; porCat[k] = arred((porCat[k] || 0) + (+r.data.valor || 0)); }
  const despesas = arred(desp.reduce((s, r) => s + (+r.data.valor || 0), 0));
  const imposto = arred(recebido * (Number(conf.aliquota) || 0) / 100);
  return {
    recebido, taxas, outrasEntradas: outras, despesas, porCategoria: porCat,
    comissoes: arred(com.reduce((s, r) => s + (+r.data.valor || 0), 0)),
    impostoEstimado: imposto, aliquota: Number(conf.aliquota) || 0, rbt12: conf.rbt12 ?? null,
    resultado: arred(recebido + outras - despesas - taxas),
    semComprovante: desp.filter((r) => !r.data.comprovante).length,
    pendentesValidar: pags.filter((r) => r.data.status === 'pago').length,
    nRecebimentos: pags.length, nDespesas: desp.length,
  };
}

export default async function rotasContab(app, ctx) {
  const { db, store } = ctx;
  const papel = (req) => papelDoUsuario(req.usuario, store.config());
  const ehFin = (req) => pode(papel(req), 'financeiro', store.config());
  const negar = (reply, msg = 'Só quem cuida do financeiro pode fazer isto.') => reply.code(403).send({ erro: msg, codigo: 'permissao' });
  const meta = (req, acao) => ({ usuario: req.usuario, ip: req.ip, acao });
  const conf = async () => ({ ...CONTAB_PADRAO, ...((await store.obter('contabConfig', 'geral')) || {}) });

  // ---------- comprovante da despesa ----------
  app.post('/api/contab/comprovantes', { bodyLimit: 8 * 1024 * 1024, config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (req, reply) => {
    if (!ehFin(req)) return negar(reply);
    const b = req.body || {};
    if (!idValido(b.despesaId) || !(await store.obter('despesas', b.despesaId))) return reply.code(400).send({ erro: 'Despesa não encontrada. Salve a despesa antes de anexar.' });
    const m = /^data:(application\/pdf|image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(b.arquivo || ''));
    if (!m) return reply.code(400).send({ erro: 'Envie um PDF ou uma foto (JPG, PNG ou WEBP).' });
    const bytes = Buffer.from(m[2], 'base64');
    if (!bytes.length || bytes.length > MAX_BYTES) return reply.code(413).send({ erro: 'O arquivo é grande demais (máximo de 5 MB).' });
    if (!conteudoConfere(m[1], bytes)) return reply.code(400).send({ erro: 'O conteúdo do arquivo não confere com o tipo.' });
    await db.query(
      `insert into docs (col, id, data, atualizado_por) values ('comprovantesDados', $1, $2::jsonb, $3)
       on conflict (col, id) do update set data = excluded.data, atualizado_em = now(), atualizado_por = excluded.atualizado_por`,
      [b.despesaId, JSON.stringify({ tipo: m[1], dados: m[2] }), req.usuario.id],
    );
    const info = { nome: txt(b.nome, 120).replace(/[<>"\\/]/g, ' ') || `comprovante.${TIPOS_ARQ[m[1]]}`, tipo: m[1], bytes: bytes.length, em: new Date().toISOString(), por: req.usuario.nome };
    // Anexar o comprovante não muda valor nem data: vale mesmo com o mês fechado.
    await store.gravar('despesas', b.despesaId, (a) => ({ ...a, comprovante: info }), meta(req, 'anexou o comprovante da despesa'));
    return { ok: true, comprovante: info };
  });

  app.get('/api/contab/comprovantes/:id', async (req, reply) => {
    if (!ehFin(req)) return negar(reply);
    if (!idValido(req.params.id)) return reply.code(400).send({ erro: 'Identificador inválido.' });
    const { rows } = await db.query("select data from docs where col = 'comprovantesDados' and id = $1", [req.params.id]);
    const d = await store.obter('despesas', req.params.id);
    if (!rows[0] || !TIPOS_ARQ[rows[0].data.tipo]) return reply.code(404).send({ erro: 'Comprovante não encontrado.' });
    const nome = seguro(d?.comprovante?.nome || `comprovante.${TIPOS_ARQ[rows[0].data.tipo]}`);
    return reply.header('Cache-Control', 'private, no-store').header('X-Content-Type-Options', 'nosniff')
      .header('Content-Disposition', `${req.query?.baixar ? 'attachment' : 'inline'}; filename="${nome}"`).type(rows[0].data.tipo).send(Buffer.from(rows[0].data.dados, 'base64'));
  });

  app.delete('/api/contab/comprovantes/:id', async (req, reply) => {
    if (!ehFin(req)) return negar(reply);
    if (!idValido(req.params.id)) return reply.code(400).send({ erro: 'Identificador inválido.' });
    const d = await store.obter('despesas', req.params.id);
    if (d?.pagoEm) { const f = await store.obter('contabMeses', d.pagoEm.slice(0, 7)); if (f?.status === 'fechado') return reply.code(423).send({ erro: 'O mês desta despesa está fechado: o comprovante faz parte do que foi entregue ao contador.' }); }
    await db.query("delete from docs where col = 'comprovantesDados' and id = $1", [req.params.id]);
    if (d) await store.gravar('despesas', req.params.id, (a) => { const { comprovante, ...r } = a; return r; }, meta(req, 'tirou o comprovante da despesa'));
    return { ok: true };
  });

  // ---------- fechamento do mês ----------
  app.post('/api/contab/meses/:mes/fechar', async (req, reply) => {
    if (!ehFin(req)) return negar(reply);
    const mes = String(req.params.mes);
    if (!MES.test(mes)) return reply.code(400).send({ erro: 'Mês inválido.' });
    if (mes >= agoraLocal().data.slice(0, 7)) return reply.code(400).send({ erro: 'Só dá para fechar um mês que já terminou.' });
    const atual = await store.obter('contabMeses', mes);
    if (atual?.status === 'fechado') return reply.code(409).send({ erro: 'Este mês já está fechado.' });
    const c0 = await conf(); const c = { ...c0, ...(await aliquotaDoMes(db, mes, c0)) };
    const dados = await dadosDoMes(db, mes);
    const resumo = resumoDoMes(dados, c);
    if (resumo.pendentesValidar) return reply.code(409).send({ erro: `Há ${resumo.pendentesValidar} recebimento(s) de ${nomeMes(mes)} ainda sem conferência. Valide em Contas a receber (confira no extrato ou na maquininha) e feche de novo.`, codigo: 'pendentes' });
    const doc = await store.gravar('contabMeses', mes, (a) => ({
      ...(a || {}), mes, status: 'fechado', fechadoEm: new Date().toISOString(), fechadoPor: req.usuario.nome, resumo,
      historico: [...(a?.historico || []), { em: new Date().toISOString(), por: req.usuario.nome, acao: 'fechou', obs: txt(req.body?.obs, 300) }].slice(-30),
    }), meta(req, `fechou o mês de ${nomeMes(mes)} na contabilidade`));
    return { ok: true, doc };
  });

  app.post('/api/contab/meses/:mes/reabrir', async (req, reply) => {
    if (papel(req) !== 'admin') return negar(reply, 'Só a administração reabre um mês fechado.');
    const mes = String(req.params.mes);
    if (!MES.test(mes)) return reply.code(400).send({ erro: 'Mês inválido.' });
    const motivo = txt(req.body?.motivo, 300);
    if (motivo.length < 10) return reply.code(400).send({ erro: 'Explique por que o mês precisa ser reaberto (mínimo 10 letras). Se o contador já recebeu o pacote, avise-o da mudança.' });
    const a = await store.obter('contabMeses', mes);
    if (a?.status !== 'fechado') return reply.code(409).send({ erro: 'Este mês não está fechado.' });
    await store.gravar('contabMeses', mes, (x) => ({ ...x, status: 'aberto', historico: [...(x.historico || []), { em: new Date().toISOString(), por: req.usuario.nome, acao: 'reabriu', obs: motivo }].slice(-30) }), meta(req, `reabriu o mês de ${nomeMes(mes)}`));
    return { ok: true };
  });

  // ---------- pacote do contador ----------
  async function montarPacote(mes) {
    const c0 = await conf(); const c = { ...c0, ...(await aliquotaDoMes(db, mes, c0)) };
    const config = store.config();
    const dados = await dadosDoMes(db, mes);
    const r = resumoDoMes(dados, c);
    const fechado = (await store.obter('contabMeses', mes))?.status === 'fechado';
    const nomeCli = async (id) => (id && idValido(id) ? (await store.obter('clientes', id))?.nome || '' : '');
    const linhaPag = async (x) => [x.data.pagoEm || '', await nomeCli(x.data.clienteId), x.data.descricao || '', x.data.parcela || '', FORMAS[x.data.forma] || x.data.forma || '', x.data.canal || '', +x.data.valor || 0, +x.data.taxaGateway || 0, x.data.valorLiquido != null ? +x.data.valorLiquido : arred((+x.data.valor || 0) - (+x.data.taxaGateway || 0)), x.data.status === 'validado' ? 'Conferido' : 'Recebido', x.data.nf?.numero || ''];
    const pagRows = []; for (const x of dados.pags.sort((a, b) => (a.data.pagoEm || '').localeCompare(b.data.pagoEm || ''))) pagRows.push(await linhaPag(x));
    const despRows = dados.desp.sort((a, b) => (a.data.pagoEm || '').localeCompare(b.data.pagoEm || '')).map((x) => [x.data.pagoEm || '', x.data.descricao || '', x.data.categoria || '', x.data.centroCusto || '', x.data.fornecedor || '', x.data.numNF || '', x.data.numDoc || '', FORMAS[x.data.forma] || x.data.forma || '', +x.data.valor || 0, x.data.comprovante ? `comprovantes/${x.data.pagoEm}-${seguro(x.data.descricao)}.${TIPOS_ARQ[x.data.comprovante.tipo] || 'pdf'}` : 'SEM COMPROVANTE']);
    const recRows = dados.rec.map((x) => [x.data.data || '', x.data.categoria || '', x.data.descricao || '', FORMAS[x.data.forma] || x.data.forma || '', +x.data.valor || 0]);
    const comRows = dados.com.map((x) => [x.data.membroNome || '', x.data.funcao || '', +x.data.valorBase || 0, +x.data.pct || 0, +x.data.bonus || 0, +x.data.valor || 0, x.data.status === 'pago' ? `Paga em ${x.data.pagoEm || ''}` : 'A pagar']);
    const nfRows = []; for (const x of dados.notas) nfRows.push([x.data.nf.data || '', x.data.nf.numero || '', x.data.nf.chave || '', await nomeCli(x.data.clienteId), +x.data.nf.valor || +x.data.valor || 0, x.data.nf.status === 'cancelada' ? 'Cancelada' : 'Emitida']);

    const wb = XLSX.utils.book_new();
    const aba = (nome, cab, linhas) => XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([cab, ...linhas]), nome);
    aba('Resumo', ['Item', 'Valor'], [
      ['Clínica', config.site?.razaoSocial || config.nome || ''], ['CNPJ', config.site?.cnpj || config.nfse?.cnpj || ''], ['Mês', nomeMes(mes)], ['Mês fechado no sistema', fechado ? 'Sim' : 'Não (números podem mudar)'],
      ['Recebido de clientes (caixa)', r.recebido], ['Taxas de cartão/Pix descontadas (Mercado Pago)', r.taxas], ['Outras entradas (não são venda)', r.outrasEntradas],
      ['Despesas pagas', r.despesas], ...Object.entries(r.porCategoria).map(([k, v]) => [`  ${k}`, v]),
      ['Comissões do mês', r.comissoes], [`Simples Nacional estimado (${String(r.aliquota).replace('.', ',')}% do recebido${r.rbt12 != null ? `, faturamento de 12 meses R$ ${r.rbt12.toFixed(2).replace('.', ',')}` : ''} — conferir com o DAS)`, r.impostoEstimado],
      ['Resultado de caixa (entradas − despesas − taxas)', r.resultado], ['Despesas sem comprovante', r.semComprovante],
    ]);
    aba('Recebimentos', ['Data', 'Cliente', 'Descrição', 'Parcela', 'Forma', 'Canal', 'Valor (R$)', 'Taxa (R$)', 'Líquido (R$)', 'Situação', 'Nota fiscal'], pagRows);
    aba('Despesas', ['Pago em', 'Descrição', 'Categoria', 'Centro de custo', 'Fornecedor', 'Nº NF', 'Nº documento', 'Forma', 'Valor (R$)', 'Comprovante'], despRows);
    aba('Outras entradas', ['Data', 'Categoria', 'Descrição', 'Forma', 'Valor (R$)'], recRows);
    aba('Comissões', ['Pessoa', 'Função', 'Base (R$)', '%', 'Bônus (R$)', 'Total (R$)', 'Situação'], comRows);
    aba('Notas fiscais', ['Data', 'Número', 'Chave', 'Tomador', 'Valor (R$)', 'Situação'], nfRows);
    const arquivos = [{ nome: `planilha-${mes}.xlsx`, conteudo: XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) }];

    // XML autorizado de cada nota (guardado no histórico quando a nota foi emitida).
    for (const x of dados.notas) {
      const { rows } = await db.query("select depois from historico where acao = 'xml da nota fiscal' and doc_id = $1 order by id desc", [x.id]);
      const xml = rows.map((h) => h.depois).find((d) => d?.chave === x.data.nf.chave)?.xml;
      if (xml) arquivos.push({ nome: `notas-fiscais/NFSe-${seguro(x.data.nf.numero || x.data.nf.chave)}.xml`, conteudo: xml });
    }
    for (const x of dados.desp) {
      if (!x.data.comprovante) continue;
      const { rows } = await db.query("select data from docs where col = 'comprovantesDados' and id = $1", [x.id]);
      if (rows[0]) arquivos.push({ nome: `comprovantes/${x.data.pagoEm}-${seguro(x.data.descricao)}.${TIPOS_ARQ[rows[0].data.tipo] || 'pdf'}`, conteudo: Buffer.from(rows[0].data.dados, 'base64') });
    }
    arquivos.push({ nome: 'LEIA-ME.txt', conteudo: [
      `Pacote do contador — ${config.nome || 'Soft Laser'} — ${nomeMes(mes)}`, '',
      `Gerado em ${new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })} pelo sistema da clínica.`,
      fechado ? 'O mês está FECHADO no sistema: estes números não mudam mais.' : 'ATENÇÃO: o mês ainda NÃO foi fechado no sistema; os números podem mudar.', '',
      '- planilha: resumo, recebimentos (com taxas do Mercado Pago), despesas, outras entradas, comissões e notas fiscais;',
      '- notas-fiscais: XML autorizado de cada NFS-e emitida no mês;',
      '- comprovantes: comprovante de cada despesa paga (o nome do arquivo traz a data do pagamento).', '',
      `O "Simples Nacional estimado" usa a alíquota efetiva do Anexo III (${String(r.aliquota).replace('.', ',')}%) calculada pelo sistema, apenas como reserva; o valor oficial é o do DAS calculado pela contabilidade.`,
    ].join('\r\n') });
    return { zip: montarZip(arquivos), resumo: r, fechado, nArquivos: arquivos.length };
  }

  app.get('/api/contab/pacote/:mes', async (req, reply) => {
    if (!ehFin(req)) return negar(reply);
    const mes = String(req.params.mes);
    if (!MES.test(mes)) return reply.code(400).send({ erro: 'Mês inválido.' });
    const p = await montarPacote(mes);
    return reply.header('Cache-Control', 'private, no-store').header('Content-Disposition', `attachment; filename="pacote-contador-${mes}.zip"`).type('application/zip').send(p.zip);
  });

  async function enviarPacote(mes, usuario) {
    const c = await conf();
    if (!c.emailContador) throw Object.assign(new Error('Informe o e-mail do contador em Financeiro > Fechamento do mês > Ajustes.'), { status: 409 });
    const p = await montarPacote(mes);
    if (p.zip.length > MAX_EMAIL) throw Object.assign(new Error('O pacote ficou grande demais para e-mail. Baixe o arquivo e envie por um link (Google Drive, por exemplo).'), { status: 413 });
    const config = store.config();
    const corpo = `<p>Olá! Segue o fechamento de <b>${nomeMes(mes)}</b> da ${config.nome || 'clínica'}.</p>
      <p>Recebido de clientes: <b>R$ ${p.resumo.recebido.toFixed(2).replace('.', ',')}</b> · Despesas pagas: <b>R$ ${p.resumo.despesas.toFixed(2).replace('.', ',')}</b></p>
      <p>No anexo: planilha com recebimentos, despesas, comissões e notas; o XML de cada nota fiscal; e os comprovantes das despesas.${p.fechado ? '' : '<br><b>Atenção:</b> o mês ainda não foi fechado no sistema.'}</p>
      <p>Qualquer dúvida, é só responder este e-mail.</p>`;
    await ctx.email.enviar({ para: c.emailContador, assunto: `Fechamento de ${nomeMes(mes)} · ${config.nome || 'Soft Laser'}`, html: ctx.email.moldura(config, `Fechamento de ${nomeMes(mes)}`, corpo), anexos: [{ nome: `pacote-contador-${mes}.zip`, conteudo: p.zip }] });
    await store.gravar('contabMeses', mes, (a) => ({ ...(a || { mes, status: 'aberto' }), envios: [...(a?.envios || []), { em: new Date().toISOString(), para: c.emailContador, por: usuario?.nome || 'Envio automático', fechado: p.fechado }].slice(-20) }),
      { usuario, acao: `enviou o pacote de ${nomeMes(mes)} ao contador` });
    return { ok: true, para: c.emailContador };
  }

  app.post('/api/contab/pacote/:mes/enviar', { config: { rateLimit: { max: 5, timeWindow: '1 minute' } } }, async (req, reply) => {
    if (!ehFin(req)) return negar(reply);
    const mes = String(req.params.mes);
    if (!MES.test(mes)) return reply.code(400).send({ erro: 'Mês inválido.' });
    try { return await enviarPacote(mes, req.usuario); } catch (e) { return reply.code(e.status || 500).send({ erro: e.message }); }
  });

  // Envio automático: a partir do dia escolhido, manda o mês anterior, uma vez, e só se ele estiver fechado
  // (números definitivos). Mês não fechado não sai sozinho: aparece um aviso no Fechamento do mês.
  ctx.rodadaContab = async () => {
    const c = await conf();
    if (!c.envioAutomatico || !c.emailContador) return null;
    const hoje = agoraLocal().data;
    if (Number(hoje.slice(8, 10)) < (Number(c.diaEnvio) || 5)) return null;
    const mes = mesAnterior(hoje.slice(0, 7));
    const f = await store.obter('contabMeses', mes);
    if (f?.status !== 'fechado' || (f.envios || []).length) return null;
    try { return await enviarPacote(mes, { id: null, nome: 'Envio automático' }); } catch (e) { console.error('envio ao contador', e?.message || e); return null; }
  };
}
