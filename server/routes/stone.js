// Rotas da Stone (API de Conciliação): chave e identificador da loja (administração), vendas de um
// período para conferir as parcelas (financeiro) e a rotina diária que avisa as vendas do dia anterior.
import { criarStoneConciliacao, lerConciliacaoStone, ErroStone } from '../stone.js';
import { papelDoUsuario, pode } from '../permissions.js';

const hojeLocal = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
const horaLocal = () => Number(new Date().toLocaleString('en-US', { timeZone: 'America/Sao_Paulo', hour: 'numeric', hour12: false })) % 24;
const somarDias = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const dataValida = (d) => /^\d{4}-\d{2}-\d{2}$/.test(String(d || '')) && !Number.isNaN(Date.parse(`${d}T12:00:00Z`));
const BRL = (n) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const MAX_DIAS = 31;

export default async function rotasStone(app, ctx) {
  const { cfg, store, segredos } = ctx;
  const papel = (req) => papelDoUsuario(req.usuario, store.config());
  const soAdmin = async (req, reply) => {
    if (papel(req) !== 'admin') return reply.code(403).send({ erro: 'Somente a administração pode fazer isso.', codigo: 'permissao' });
  };
  const soFinanceiro = async (req, reply) => {
    if (!pode(papel(req), 'financeiro', store.config())) return reply.code(403).send({ erro: 'Seu perfil não vê o financeiro.', codigo: 'permissao' });
  };

  // Cada StoneCode tem a sua linha nas configurações, com a própria chave (guardadas juntas e cifradas em
  // "stone_conc_contas"). Pela documentação da Stone, uma chave vale para todos os StoneCodes do mesmo CNPJ, então a
  // mesma chave pode se repetir, e uma linha sem chave tenta as chaves das outras. O Pix (layout 2.5) usa o
  // PaymentProfileId + PoiType, com chave própria opcional.
  const lerJson = async (nome, padrao) => { try { return JSON.parse((await segredos.ler(nome)) || '') ?? padrao; } catch { return padrao; } };
  async function configuracao() {
    let contas = await lerJson('stone_conc_contas', null);
    let pix = await lerJson('stone_conc_pix', null);
    if (!Array.isArray(contas)) {
      // Formato das versões anteriores: StoneCode(s) num campo e uma lista de chaves à parte.
      const ids = await lerJson('stone_conc_ids', {});
      const antigas = [...((await lerJson('stone_conc_chaves', [])) || []), ...((await segredos.ler('stone_conc_chave')) ? [await segredos.ler('stone_conc_chave')] : [])];
      const codigos = Array.isArray(ids.stoneCodes) ? ids.stoneCodes : ids.stoneCode ? [ids.stoneCode] : [];
      contas = codigos.map((stoneCode, i) => ({ stoneCode, chave: antigas[i] || antigas[0] || '' }));
      if (!pix && ids.paymentProfileId) pix = { paymentProfileId: ids.paymentProfileId, poiType: ids.poiType || '', chave: '' };
    }
    return { contas: contas.filter((c) => c && c.stoneCode), pix: pix?.paymentProfileId ? pix : null };
  }
  const alvos = ({ contas, pix }) => [
    ...contas.map((c) => ({ rotulo: `StoneCode ${c.stoneCode}`, codigo: c.stoneCode, stoneCode: c.stoneCode, chave: c.chave })),
    ...(pix ? [{ rotulo: `PaymentProfileId ${pix.paymentProfileId}`, codigo: 'pix', paymentProfileId: pix.paymentProfileId, poiType: pix.poiType, chave: pix.chave }] : []),
  ];
  const chaveQueServe = new Map();
  async function cliente() {
    const conf = await configuracao();
    const env = await segredos.ler('stone_conc_chave'); // variável de ambiente STONE_CONCILIACAO_CHAVE (opcional)
    const todas = [...new Set([...alvos(conf).map((a) => a.chave), env].filter(Boolean))];
    if (!todas.length || !alvos(conf).length) {
      throw Object.assign(new ErroStone('A Stone ainda não está ligada. A administração informa cada StoneCode com a sua chave da Conciliação em Configurações > Integrações > Pagamentos.'), { codigo: 'stone_desligada' });
    }
    const api = {
      // Tenta primeiro a chave da própria linha (ou a que já serviu), depois as outras.
      async arquivo(alvo) {
        const primeira = chaveQueServe.get(alvo.rotulo) || alvo.chave;
        const ordem = [...new Set([primeira, alvo.chave, ...todas].filter(Boolean))];
        let ultimo;
        for (const chave of ordem) {
          try {
            const xml = await criarStoneConciliacao({ chave, base: cfg.stoneConcBase }).arquivo(alvo);
            chaveQueServe.set(alvo.rotulo, chave);
            return xml;
          } catch (e) {
            if (!(e instanceof ErroStone) || ![401, 403].includes(e.status)) throw e;
            ultimo = e;
          }
        }
        throw ultimo;
      },
    };
    return { api, conf };
  }
  const responderErro = (reply, e) => {
    if (e instanceof ErroStone) return reply.code(e.codigo === 'stone_desligada' ? 409 : 502).send({ erro: e.message });
    throw e;
  };

  // O arquivo de um dia só fica pronto no dia seguinte, a partir das 5h (a Stone pede para buscar depois das 6h).
  const ultimoDiaPronto = () => somarDias(hojeLocal(), horaLocal() >= 6 ? -1 : -2);

  // Dias já fechados não mudam: guarda na memória para não pedir de novo à Stone.
  const cache = new Map();
  // Junta os arquivos de todos os StoneCodes do dia. Uma venda que aparece em mais de um arquivo conta uma vez só.
  // Um StoneCode com erro não impede os outros; se todos falharem, o erro sobe.
  async function vendasDoDia(data) {
    if (data > ultimoDiaPronto()) return { data, situacao: 'ainda não disponível', transacoes: [], porCodigo: [] };
    if (cache.has(data)) return cache.get(data);
    const { api, conf } = await cliente();
    const porCodigo = [];
    const vistas = new Map();
    let primeiroErro = null;
    for (const alvo of alvos(conf)) {
      try {
        const xml = await api.arquivo({ ...alvo, data });
        if (!xml) { porCodigo.push({ rotulo: alvo.rotulo, codigo: alvo.codigo, situacao: 'sem arquivo', vendas: 0 }); continue; }
        const lidas = lerConciliacaoStone(xml).transacoes;
        for (const t of lidas) if (!vistas.has(t.fitid)) vistas.set(t.fitid, { ...t, origem: alvo.rotulo });
        porCodigo.push({ rotulo: alvo.rotulo, codigo: alvo.codigo, situacao: 'ok', vendas: lidas.length });
      } catch (e) {
        if (!(e instanceof ErroStone)) throw e;
        primeiroErro ||= e;
        porCodigo.push({ rotulo: alvo.rotulo, codigo: alvo.codigo, situacao: 'erro', erro: e.message });
      }
    }
    if (primeiroErro && porCodigo.every((c) => c.situacao === 'erro')) throw primeiroErro;
    const algumOk = porCodigo.some((c) => c.situacao === 'ok');
    const r = { data, situacao: algumOk ? 'ok' : primeiroErro ? 'erro' : 'sem arquivo', transacoes: [...vistas.values()], porCodigo };
    if (!primeiroErro) {
      if (cache.size > 400) cache.clear();
      cache.set(data, r);
    }
    return r;
  }
  ctx.stone = { vendasDoDia };

  // ---------- Credenciais (administração) ----------
  const resumoChave = (k) => ({ configurado: !!k, final: k ? k.slice(-4) : '' });
  app.get('/api/admin/stone', { preHandler: soAdmin }, async () => {
    const { contas, pix } = await configuracao();
    return {
      contas: contas.map((c) => ({ stoneCode: c.stoneCode, chave: resumoChave(c.chave) })),
      pix: pix ? { paymentProfileId: pix.paymentProfileId, poiType: pix.poiType, chave: resumoChave(pix.chave) } : { paymentProfileId: '', poiType: '', chave: resumoChave('') },
    };
  });

  // PUT ou POST: { contas: [{ stoneCode, chave }], pix: { paymentProfileId, poiType, chave } }.
  // Chave vazia mantém a que já estava salva para aquele StoneCode; linha que não vem é removida.
  const CHAVE_OK = /^[\x21-\x7e]{8,200}$/;
  const salvar = async (req, reply) => {
    const corpo = req.body || {};
    const atual = await configuracao();
    const contas = [];
    for (const linha of Array.isArray(corpo.contas) ? corpo.contas.slice(0, 10) : []) {
      const stoneCode = String(linha?.stoneCode ?? '').trim();
      const chave = String(linha?.chave ?? '').trim();
      if (!stoneCode && !chave) continue;
      if (!/^\d{6,12}$/.test(stoneCode)) return reply.code(400).send({ erro: `"${stoneCode.slice(0, 30) || '(vazio)'}" não parece um StoneCode. Use só os números do StoneCode, um por linha.` });
      if (chave && !CHAVE_OK.test(chave)) return reply.code(400).send({ erro: `A chave do StoneCode ${stoneCode} não parece uma chave da Stone. Copie a chave inteira, sem espaços.` });
      if (contas.some((c) => c.stoneCode === stoneCode)) return reply.code(400).send({ erro: `O StoneCode ${stoneCode} aparece duas vezes.` });
      contas.push({ stoneCode, chave: chave || atual.contas.find((c) => c.stoneCode === stoneCode)?.chave || '' });
    }
    if (contas.length > 5) return reply.code(400).send({ erro: 'No máximo 5 StoneCodes.' });
    const p = corpo.pix || {};
    const pix = { paymentProfileId: String(p.paymentProfileId ?? '').trim(), poiType: String(p.poiType ?? '').trim(), chave: String(p.chave ?? '').trim() };
    if (pix.paymentProfileId && !/^[A-Za-z0-9_-]{1,80}$/.test(pix.paymentProfileId)) return reply.code(400).send({ erro: 'PaymentProfileId inválido.' });
    if (pix.poiType && !/^[A-Za-z0-9_-]{1,20}$/.test(pix.poiType)) return reply.code(400).send({ erro: 'PoiType inválido.' });
    if (pix.paymentProfileId && !pix.poiType) return reply.code(400).send({ erro: 'Com o PaymentProfileId, informe também o PoiType (a Stone passa os dois juntos).' });
    if (pix.chave && !CHAVE_OK.test(pix.chave)) return reply.code(400).send({ erro: 'A chave do Pix não parece uma chave da Stone. Copie a chave inteira, sem espaços.' });
    if (!pix.chave && pix.paymentProfileId === atual.pix?.paymentProfileId) pix.chave = atual.pix?.chave || '';
    if (contas.length && contas.every((c) => !c.chave) && !pix.chave && !cfg.env?.stone_conc_chave) return reply.code(400).send({ erro: 'Informe a chave da Conciliação em pelo menos um StoneCode.' });
    await segredos.gravar('stone_conc_contas', JSON.stringify(contas), req.usuario);
    await segredos.gravar('stone_conc_pix', pix.paymentProfileId ? JSON.stringify(pix) : '', req.usuario);
    // Formatos antigos saem de cena para não voltarem a valer.
    for (const velho of ['stone_conc_ids', 'stone_conc_chaves']) await segredos.gravar(velho, '', req.usuario);
    if (!cfg.env?.stone_conc_chave) await segredos.gravar('stone_conc_chave', '', req.usuario);
    chaveQueServe.clear();
    cache.clear();
    await store.registrar({ usuario: req.usuario, acao: 'alterou os StoneCodes e chaves da Conciliação da Stone', ip: req.ip });
    return { ok: true };
  };
  app.put('/api/admin/stone', { preHandler: soAdmin }, salvar);
  app.post('/api/admin/stone', { preHandler: soAdmin }, salvar);

  // Testa buscando o último dia já fechado.
  app.post('/api/admin/stone/testar', { preHandler: soAdmin }, async (req, reply) => {
    try {
      cache.delete(ultimoDiaPronto());
      const r = await vendasDoDia(ultimoDiaPronto());
      return { ok: true, data: r.data, situacao: r.situacao, vendas: r.transacoes.length, porCodigo: r.porCodigo };
    } catch (e) { return responderErro(reply, e); }
  });

  // ---------- Vendas de um período, para conferir (Financeiro > Contas e extrato) ----------
  app.get('/api/stone/vendas', { preHandler: soFinanceiro }, async (req, reply) => {
    const ate = dataValida(req.query?.ate) ? req.query.ate : ultimoDiaPronto();
    const de = dataValida(req.query?.de) ? req.query.de : ate;
    if (de > ate) return reply.code(400).send({ erro: 'A data inicial é depois da final.' });
    if (somarDias(de, MAX_DIAS - 1) < ate) return reply.code(400).send({ erro: `Escolha no máximo ${MAX_DIAS} dias por vez.` });
    try {
      const dias = [];
      for (let d = de; d <= ate; d = somarDias(d, 1)) dias.push(await vendasDoDia(d));
      return {
        dias: dias.map((d) => ({ data: d.data, situacao: d.situacao, vendas: d.transacoes.length, falhas: (d.porCodigo || []).filter((c) => c.situacao === 'erro') })),
        transacoes: dias.flatMap((d) => d.transacoes),
      };
    } catch (e) { return responderErro(reply, e); }
  });

  // ---------- Rotina diária: depois das 6h, avisa quantas vendas da Stone do dia anterior há para conferir ----------
  ctx.rodadaStone = async () => {
    if (horaLocal() < 6) return;
    const dia = ultimoDiaPronto();
    if ((await segredos.ler('stone_conc_ultimo_aviso')) === dia) return;
    if (!(await configuracao()).contas.length && !(await configuracao()).pix) return;
    let r;
    try { r = await vendasDoDia(dia); } catch (e) {
      if (e?.codigo === 'stone_desligada') return;
      throw e;
    }
    if (r.situacao !== 'ok') return;
    await segredos.gravar('stone_conc_ultimo_aviso', dia);
    const vendas = r.transacoes.filter((t) => !t.cancelado);
    const falhas = r.porCodigo.filter((c) => c.situacao === 'erro');
    if (!vendas.length && !falhas.length) return;
    const total = vendas.reduce((s, t) => s + t.valor, 0);
    await ctx.avisos?.notificar({ papeis: ['admin', 'gerente'] }, {
      titulo: `Stone: ${vendas.length} ${vendas.length === 1 ? 'venda' : 'vendas'} de ontem para conferir`,
      corpo: `${BRL(total)} no total. Confira em Financeiro → Contas e extrato → Vendas da Stone.${falhas.length ? ` Não foi possível ler: ${falhas.map((c) => c.rotulo).join(', ')}.` : ''}`,
      url: '/sistema#financeiro',
      tag: 'stone_conciliacao',
      item: { tipo: 'tela', id: 'stone' },
    }).catch(() => {});
  };
}
