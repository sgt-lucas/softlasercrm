// Promoções do site, geridas no sistema (Comercial > Promoções do site):
// - desconto progressivo: ao comprar 2 ou mais pacotes de 10 sessões (ou mais), X% de desconto nesses pacotes;
// - pacotes promocionais (combos): vários pacotes da tabela juntos por um preço especial, com período
//   (Black Friday, fim de ano, Dia das Mães...).
// O preço vale sempre pelo que está aqui no servidor; o navegador só manda o que a cliente escolheu.
// As gravações passam só por estas rotas (coleção "soServidor"), com registro de quem mudou.
import crypto from 'node:crypto';
import { papelDoUsuario, pode } from './permissions.js';
import { idValido } from './store.js';
import { agoraLocal } from './agenda.js';

const YMD = /^\d{4}-\d{2}-\d{2}$/;
const txt = (v, max) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
const centavos = (v) => Math.round((+v || 0) * 100);
const reais = (c) => Math.round(c) / 100;
const dinheiro = (v) => Math.round((+v || 0) * 100) / 100;
const novoId = () => `pr${Date.now().toString(36)}${crypto.randomBytes(4).toString('hex')}`;
export const PROGRESSIVO_ID = 'progressivo';
export const PROGRESSIVO_PADRAO = { ativo: false, pct: 0, minPacotes: 2, minSessoes: 10 };

// Oferta "cadastre-se e ganhe": quem deixa nome e WhatsApp no site recebe um cupom individual de uso único.
export const CADASTRO_ID = 'cadastro';
export const CADASTRO_PADRAO = { ativo: true, pct: 15, minimo: 390, dias: 7 };
export function limparCadastro(b = {}) {
  const pct = dinheiro(b.pct); const dias = Math.floor(+b.dias || 0); const minimo = dinheiro(b.minimo);
  if (!(pct >= 1 && pct <= 50)) return { erro: 'Desconto do cadastro: de 1% a 50%.' };
  if (!(dias >= 1 && dias <= 90)) return { erro: 'Validade do cupom: de 1 a 90 dias.' };
  if (!(minimo >= 0 && minimo <= 100000)) return { erro: 'Confira a compra mínima.' };
  return { cadastro: { ativo: b.ativo === true, pct, minimo, dias } };
}
// Documentos fixos desta coleção: não são pacotes promocionais.
const FIXOS = [PROGRESSIVO_ID, CADASTRO_ID];

export const vigente = (x, hoje = agoraLocal().data) => x && x.ativo !== false && (!x.inicio || x.inicio <= hoje) && (!x.fim || x.fim >= hoje);

export function limparProgressivo(b = {}) {
  const pct = dinheiro(b.pct);
  const ativo = b.ativo === true;
  if (ativo && !(pct > 0 && pct <= 50)) return { erro: 'Desconto progressivo: de 1% a 50%.' };
  return {
    progressivo: {
      ativo, pct: Math.max(0, Math.min(50, pct)),
      minPacotes: Math.max(2, Math.min(10, Math.floor(+b.minPacotes || 2))),
      minSessoes: Math.max(1, Math.min(50, Math.floor(+b.minSessoes || 10))),
    },
  };
}

// Confere o combo contra a tabela de pacotes do CRM.
export function limparCombo(b = {}, pacotesTabela = []) {
  const nome = txt(b.nome, 80);
  if (nome.length < 3) return { erro: 'Dê um nome ao pacote promocional (ex.: Combo Black Friday).' };
  const ids = new Set(pacotesTabela.map((m) => m.id));
  const itens = [...new Set((Array.isArray(b.itens) ? b.itens : []).map(String))].filter((id) => ids.has(id)).slice(0, 10);
  if (itens.length < 1) return { erro: 'Escolha pelo menos 1 pacote da tabela para a promoção.' };
  const precoVista = dinheiro(b.precoVista);
  if (!(precoVista >= 1)) return { erro: 'Informe o preço à vista do combo.' };
  const precoPrazo = dinheiro(b.precoPrazo) || precoVista;
  if (precoPrazo < precoVista) return { erro: 'O preço parcelado não pode ser menor que o à vista.' };
  const inicio = YMD.test(b.inicio || '') ? b.inicio : '';
  const fim = YMD.test(b.fim || '') ? b.fim : '';
  if (inicio && fim && fim < inicio) return { erro: 'A data final precisa ser depois da inicial.' };
  return {
    combo: {
      tipo: 'combo', nome, descricao: txt(b.descricao, 200), selo: txt(b.selo, 30), itens, precoVista, precoPrazo,
      maxParcelas: Math.max(1, Math.min(24, Math.floor(+b.maxParcelas || 1))), inicio, fim, ativo: b.ativo !== false,
    },
  };
}

// Desconto progressivo sobre o carrinho já montado com os preços do CRM. Só vale para pacotes da
// tabela (combos já têm preço promocional). Devolve os itens com o desconto repartido.
export function aplicarProgressivo(prog, itens) {
  if (!prog?.ativo || !(prog.pct > 0)) return { itens, desconto: 0 };
  const idx = itens.map((it, i) => (it.tipo === 'pacote' && (+it.sessoes || 0) >= prog.minSessoes ? i : -1)).filter((i) => i >= 0);
  if (idx.length < prog.minPacotes) return { itens, desconto: 0 };
  let desc = 0;
  const out = itens.map((it, i) => {
    if (!idx.includes(i)) return it;
    const v = centavos(it.valor); const d = Math.round(v * prog.pct / 100);
    desc += d;
    return { ...it, valorTabela: it.valorTabela ?? it.valor, valor: reais(v - d), descontoProgressivo: reais(d) };
  });
  return { itens: out, desconto: reais(desc) };
}

export default async function rotasPromocoes(app, ctx) {
  const { store } = ctx;
  const papelDe = (req) => papelDoUsuario(req.usuario, store.config());
  // Mesmas regras dos cupons: quem cuida do dinheiro cria e altera; o comercial só consulta.
  const gerir = (req) => { const p = papelDe(req); return p === 'admin' || pode(p, 'financeiro', store.config()); };
  const ver = (req) => { const p = papelDe(req); return gerir(req) || ['comercial', 'relatorios'].some((m) => pode(p, m, store.config())); };
  const meta = (req, acao) => ({ usuario: req.usuario, ip: req.ip, acao });
  const todos = async () => (await store.listar('promocoes')).map((r) => ({ id: r.id, ...r.data }));
  const tabela = () => (store.config().pacotesModelo || []).filter((m) => !m.vitalicio);

  async function progressivo() {
    const p = (await todos()).find((x) => x.id === PROGRESSIVO_ID);
    return { ...PROGRESSIVO_PADRAO, ...(p || {}) };
  }
  async function cadastro() {
    const p = (await todos()).find((x) => x.id === CADASTRO_ID);
    return { ...CADASTRO_PADRAO, ...(p || {}) };
  }
  const combos = async () => (await todos()).filter((x) => x.tipo === 'combo');
  const combosVigentes = async () => (await combos()).filter((c) => vigente(c));
  ctx.promocoes = { progressivo, cadastro, combosVigentes, aplicarProgressivo };

  app.get('/api/promocoes', async (req, reply) => {
    if (!ver(req)) return reply.code(403).send({ erro: 'Seu perfil não vê as promoções.', codigo: 'permissao' });
    return { progressivo: await progressivo(), cadastro: await cadastro(), combos: await combos(), podeGerir: gerir(req) };
  });

  app.put('/api/promocoes/progressivo', async (req, reply) => {
    if (!gerir(req)) return reply.code(403).send({ erro: 'Só a administração ou o financeiro alteram promoções.', codigo: 'permissao' });
    const r = limparProgressivo(req.body || {});
    if (r.erro) return reply.code(400).send({ erro: r.erro });
    await store.gravar('promocoes', PROGRESSIVO_ID, (a) => ({ ...(a || {}), tipo: 'progressivo', ...r.progressivo, alteradoEm: new Date().toISOString(), alteradoPor: req.usuario.nome }),
      meta(req, `desconto progressivo do site ${r.progressivo.ativo ? `ligado (${r.progressivo.pct}%)` : 'desligado'}`));
    return { ok: true };
  });

  app.put('/api/promocoes/cadastro', async (req, reply) => {
    if (!gerir(req)) return reply.code(403).send({ erro: 'Só a administração ou o financeiro alteram promoções.', codigo: 'permissao' });
    const r = limparCadastro(req.body || {});
    if (r.erro) return reply.code(400).send({ erro: r.erro });
    await store.gravar('promocoes', CADASTRO_ID, (a) => ({ ...(a || {}), tipo: 'cadastro', ...r.cadastro, alteradoEm: new Date().toISOString(), alteradoPor: req.usuario.nome }),
      meta(req, `cupom de cadastro do site ${r.cadastro.ativo ? `ligado (${r.cadastro.pct}%)` : 'desligado'}`));
    return { ok: true };
  });

  app.post('/api/promocoes', async (req, reply) => {
    if (!gerir(req)) return reply.code(403).send({ erro: 'Só a administração ou o financeiro criam promoções.', codigo: 'permissao' });
    const r = limparCombo(req.body || {}, tabela());
    if (r.erro) return reply.code(400).send({ erro: r.erro });
    const id = novoId();
    await store.gravar('promocoes', id, () => ({ ...r.combo, criadoEm: new Date().toISOString(), criadoPor: req.usuario.nome }), meta(req, `pacote promocional "${r.combo.nome}" criado`));
    return { ok: true, id };
  });

  app.put('/api/promocoes/:id', async (req, reply) => {
    if (!gerir(req)) return reply.code(403).send({ erro: 'Só a administração ou o financeiro alteram promoções.', codigo: 'permissao' });
    const id = req.params.id;
    const antigo = idValido(id) && !FIXOS.includes(id) && await store.obter('promocoes', id);
    if (!antigo) return reply.code(404).send({ erro: 'Promoção não encontrada.' });
    const r = limparCombo(req.body || {}, tabela());
    if (r.erro) return reply.code(400).send({ erro: r.erro });
    await store.gravar('promocoes', id, (a) => ({ ...a, ...r.combo, alteradoEm: new Date().toISOString(), alteradoPor: req.usuario.nome }), meta(req, `pacote promocional "${r.combo.nome}" alterado`));
    return { ok: true };
  });

  app.delete('/api/promocoes/:id', async (req, reply) => {
    if (!gerir(req)) return reply.code(403).send({ erro: 'Só a administração ou o financeiro apagam promoções.', codigo: 'permissao' });
    const id = req.params.id;
    const c = idValido(id) && !FIXOS.includes(id) && await store.obter('promocoes', id);
    if (!c) return reply.code(404).send({ erro: 'Promoção não encontrada.' });
    await store.apagar('promocoes', id, { usuario: req.usuario, ip: req.ip });
    return { ok: true };
  });
}
