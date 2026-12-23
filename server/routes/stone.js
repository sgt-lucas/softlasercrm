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
    try { return JSON.parse((await segredos.ler('stone_conc_ids')) || '{}'); } catch { return {}; }
  }
  async function cliente() {
    const chave = await segredos.ler('stone_conc_chave');
    const ids = await identificadores();
    if (!chave || !(ids.stoneCode || ids.paymentProfileId)) {
      throw Object.assign(new ErroStone('A Stone ainda não está ligada. A administração informa a chave da Conciliação e o identificador da loja em Configurações > Integrações > Pagamentos.'), { codigo: 'stone_desligada' });
    }
    return { api: criarStoneConciliacao({ chave, base: cfg.stoneConcBase }), ids };
  }
  const responderErro = (reply, e) => {
    if (e instanceof ErroStone) return reply.code(e.codigo === 'stone_desligada' ? 409 : 502).send({ erro: e.message });
    throw e;
  };

  // O arquivo de um dia só fica pronto no dia seguinte, a partir das 5h (a Stone pede para buscar depois das 6h).
  const ultimoDiaPronto = () => somarDias(hojeLocal(), horaLocal() >= 6 ? -1 : -2);

  // Dias já fechados não mudam: guarda na memória para não pedir de novo à Stone.
  const cache = new Map();
  async function vendasDoDia(data) {
    if (data > ultimoDiaPronto()) return { data, situacao: 'ainda não disponível', transacoes: [] };
    if (cache.has(data)) return cache.get(data);
    const { api, ids } = await cliente();
    const xml = await api.arquivo({ ...ids, data });
    const r = xml ? { data, situacao: 'ok', transacoes: lerConciliacaoStone(xml).transacoes } : { data, situacao: 'sem arquivo', transacoes: [] };
    if (cache.size > 400) cache.clear();
    cache.set(data, r);
    return r;
  }
  ctx.stone = { vendasDoDia };

  // ---------- Credenciais (administração) ----------
  app.get('/api/admin/stone', { preHandler: soAdmin }, async () => {
    const ids = await identificadores();
    return { chave: await segredos.resumo('stone_conc_chave'), stoneCode: ids.stoneCode || '', paymentProfileId: ids.paymentProfileId || '', poiType: ids.poiType || '' };
  });

  // PUT (padrão) ou POST (o formulário da tela de Integrações envia por POST).
  const salvar = async (req, reply) => {
    const { chave, stoneCode, paymentProfileId, poiType } = req.body || {};
    const ids = {
      stoneCode: String(stoneCode ?? '').replace(/\D/g, ''),
      paymentProfileId: String(paymentProfileId ?? '').trim(),
      poiType: String(poiType ?? '').trim(),
    };
    if (ids.paymentProfileId && !/^[A-Za-z0-9_-]{1,80}$/.test(ids.paymentProfileId)) return reply.code(400).send({ erro: 'PaymentProfileId inválido.' });
    if (ids.poiType && !/^[A-Za-z0-9_-]{1,20}$/.test(ids.poiType)) return reply.code(400).send({ erro: 'PoiType inválido.' });
    if (ids.paymentProfileId && !ids.poiType) return reply.code(400).send({ erro: 'Com o PaymentProfileId, informe também o PoiType (a Stone passa os dois juntos).' });
    if (ids.stoneCode && ids.stoneCode.length > 20) return reply.code(400).send({ erro: 'StoneCode inválido.' });
    if (chave !== undefined) {
      const c = String(chave || '').trim();
      if (c && !/^[\x21-\x7e]{8,200}$/.test(c)) return reply.code(400).send({ erro: 'Essa não parece uma chave da Stone. Copie a chave inteira, sem espaços.' });
      await segredos.gravar('stone_conc_chave', c, req.usuario);
    }
    await segredos.gravar('stone_conc_ids', ids.stoneCode || ids.paymentProfileId ? JSON.stringify(ids) : '', req.usuario);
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
      return { ok: true, data: r.data, situacao: r.situacao, vendas: r.transacoes.length };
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
        dias: dias.map((d) => ({ data: d.data, situacao: d.situacao, vendas: d.transacoes.length })),
        transacoes: dias.flatMap((d) => d.transacoes),
      };
    } catch (e) { return responderErro(reply, e); }
  });

  // ---------- Rotina diária: depois das 6h, avisa quantas vendas da Stone do dia anterior há para conferir ----------
  ctx.rodadaStone = async () => {
    if (horaLocal() < 6) return;
    const dia = ultimoDiaPronto();
    if ((await segredos.ler('stone_conc_ultimo_aviso')) === dia) return;
    if (!(await segredos.ler('stone_conc_chave'))) return;
    let r;
    try { r = await vendasDoDia(dia); } catch (e) {
      if (e?.codigo === 'stone_desligada') return;
      throw e;
    }
    if (r.situacao !== 'ok') return;
    await segredos.gravar('stone_conc_ultimo_aviso', dia);
    const vendas = r.transacoes.filter((t) => !t.cancelado);
    if (!vendas.length) return;
    const total = vendas.reduce((s, t) => s + t.valor, 0);
    await ctx.avisos?.notificar({ papeis: ['admin', 'gerente'] }, {
      titulo: `Stone: ${vendas.length} ${vendas.length === 1 ? 'venda' : 'vendas'} de ontem para conferir`,
      corpo: `${BRL(total)} no total. Confira em Financeiro → Contas e extrato → Vendas da Stone.`,
      url: '/sistema#financeiro',
      tag: 'stone_conciliacao',
    }).catch(() => {});
  };
}
