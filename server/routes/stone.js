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

  async function identificadores() {
    let ids = {};
    try { ids = JSON.parse((await segredos.ler('stone_conc_ids')) || '{}'); } catch { /* vazio */ }
    // Versão antiga guardava um StoneCode só.
    const stoneCodes = Array.isArray(ids.stoneCodes) ? ids.stoneCodes : ids.stoneCode ? [ids.stoneCode] : [];
    return { stoneCodes, paymentProfileId: ids.paymentProfileId || '', poiType: ids.poiType || '' };
  }
  // Cada StoneCode (e o PaymentProfileId, se houver) é pedido à parte; a mesma chave vale para todos
  // os StoneCodes do mesmo CNPJ.
  const alvos = (ids) => [
    ...ids.stoneCodes.map((stoneCode) => ({ rotulo: `StoneCode ${stoneCode}`, stoneCode })),
    ...(ids.paymentProfileId ? [{ rotulo: `PaymentProfileId ${ids.paymentProfileId}`, paymentProfileId: ids.paymentProfileId, poiType: ids.poiType }] : []),
  ];
  // Chaves da Conciliação: pela documentação, uma chave vale para todos os StoneCodes do mesmo CNPJ, mas o Portal
  // lista as chaves por StoneCode. Por isso dá para guardar mais de uma: para cada StoneCode o sistema usa a primeira
  // que a Stone aceitar e lembra qual foi.
  async function chaves() {
    let lista = [];
    try { lista = JSON.parse((await segredos.ler('stone_conc_chaves')) || '[]'); } catch { /* vazio */ }
    const env = await segredos.ler('stone_conc_chave'); // variável de ambiente STONE_CONCILIACAO_CHAVE
    return [...new Set([...(env ? [env] : []), ...lista])];
  }
  const chaveQueServe = new Map();
  async function cliente() {
    const ks = await chaves();
    const ids = await identificadores();
    if (!ks.length || !alvos(ids).length) {
      throw Object.assign(new ErroStone('A Stone ainda não está ligada. A administração informa a chave da Conciliação e os StoneCodes em Configurações > Integrações > Pagamentos.'), { codigo: 'stone_desligada' });
    }
    const api = {
      async arquivo(alvo) {
        const ordem = [...ks].sort((a, b) => (b === chaveQueServe.get(alvo.rotulo)) - (a === chaveQueServe.get(alvo.rotulo)));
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
    return { api, ids };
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
    const { api, ids } = await cliente();
    const porCodigo = [];
    const vistas = new Map();
    let primeiroErro = null;
    for (const alvo of alvos(ids)) {
      try {
        const xml = await api.arquivo({ ...alvo, data });
        if (!xml) { porCodigo.push({ rotulo: alvo.rotulo, situacao: 'sem arquivo', vendas: 0 }); continue; }
        const lidas = lerConciliacaoStone(xml).transacoes;
        for (const t of lidas) if (!vistas.has(t.fitid)) vistas.set(t.fitid, { ...t, origem: alvo.rotulo });
        porCodigo.push({ rotulo: alvo.rotulo, situacao: 'ok', vendas: lidas.length });
      } catch (e) {
        if (!(e instanceof ErroStone)) throw e;
        primeiroErro ||= e;
        porCodigo.push({ rotulo: alvo.rotulo, situacao: 'erro', erro: e.message });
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
  app.get('/api/admin/stone', { preHandler: soAdmin }, async () => {
    const ids = await identificadores();
    const ks = await chaves();
    return { chaves: ks.map((k) => ({ final: k.slice(-4) })), chave: { configurado: ks.length > 0, final: ks.length ? ks[ks.length - 1].slice(-4) : '' }, stoneCodes: ids.stoneCodes, paymentProfileId: ids.paymentProfileId, poiType: ids.poiType };
  });

  // PUT (padrão) ou POST (o formulário da tela de Integrações envia por POST).
  const salvar = async (req, reply) => {
    const { chave, apagarChaves, stoneCodes, stoneCode, paymentProfileId, poiType } = req.body || {};
    // StoneCodes: um por linha ou separados por vírgula, espaço ou ponto e vírgula. Números grudados viram erro,
    // em vez de um número errado.
    const brutos = (Array.isArray(stoneCodes) ? stoneCodes : String(stoneCodes ?? stoneCode ?? '').split(/[\s,;]+/)).map((x) => String(x).trim()).filter(Boolean);
    const ruim = brutos.find((x) => !/^\d{6,12}$/.test(x));
    if (ruim) return reply.code(400).send({ erro: `"${ruim.slice(0, 30)}" não parece um StoneCode. Informe cada StoneCode separado por vírgula ou em uma linha.` });
    const ids = {
      stoneCodes: [...new Set(brutos)].slice(0, 10),
      paymentProfileId: String(paymentProfileId ?? '').trim(),
      poiType: String(poiType ?? '').trim(),
    };
    if (ids.paymentProfileId && !/^[A-Za-z0-9_-]{1,80}$/.test(ids.paymentProfileId)) return reply.code(400).send({ erro: 'PaymentProfileId inválido.' });
    if (ids.poiType && !/^[A-Za-z0-9_-]{1,20}$/.test(ids.poiType)) return reply.code(400).send({ erro: 'PoiType inválido.' });
    if (ids.paymentProfileId && !ids.poiType) return reply.code(400).send({ erro: 'Com o PaymentProfileId, informe também o PoiType (a Stone passa os dois juntos).' });
    const c = String(chave || '').trim();
    if (c && !/^[\x21-\x7e]{8,200}$/.test(c)) return reply.code(400).send({ erro: 'Essa não parece uma chave da Stone. Copie a chave inteira, sem espaços.' });
    if (apagarChaves === true || apagarChaves === 'true' || c) {
      let lista = [];
      try { lista = JSON.parse((await segredos.ler('stone_conc_chaves')) || '[]'); } catch { /* vazio */ }
      if (apagarChaves === true || apagarChaves === 'true') {
        lista = [];
        await segredos.gravar('stone_conc_chave', '', req.usuario); // chave única da primeira versão
      }
      if (c && !lista.includes(c)) lista.push(c);
      if (lista.length > 5) return reply.code(400).send({ erro: 'No máximo 5 chaves. Apague as chaves salvas e adicione de novo.' });
      await segredos.gravar('stone_conc_chaves', lista.length ? JSON.stringify(lista) : '', req.usuario);
      chaveQueServe.clear();
    }
    await segredos.gravar('stone_conc_ids', ids.stoneCodes.length || ids.paymentProfileId ? JSON.stringify(ids) : '', req.usuario);
    cache.clear();
    await store.registrar({ usuario: req.usuario, acao: 'alterou a chave da Conciliação da Stone', ip: req.ip });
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
    if (!(await chaves()).length) return;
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
    }).catch(() => {});
  };
}
