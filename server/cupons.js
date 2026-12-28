// Cupons de desconto do site. A equipe cria e acompanha os cupons no sistema (Comercial > Cupons);
// o site só manda o código digitado. Tudo que vale dinheiro é decidido aqui no servidor:
// - o desconto é calculado sobre os preços do CRM, nunca sobre valores vindos do navegador;
// - o uso só conta quando o pagamento é confirmado, mas os pedidos aguardando pagamento já
//   ocupam a vaga (assim o limite não estoura com várias compras ao mesmo tempo);
// - código errado repetido bloqueia o IP por um tempo (contra quem tenta adivinhar códigos);
// - as gravações passam só por estas rotas (a coleção é "soServidor"), com registro de quem mudou.
import crypto from 'node:crypto';
import { papelDoUsuario, pode } from './permissions.js';
import { idValido } from './store.js';
import { agoraLocal, somarDias } from './agenda.js';

const CODIGO_OK = /^[A-Z0-9][A-Z0-9_-]{3,29}$/;
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const APLICA = ['tudo', 'pacotes', 'areas'];
const txt = (v, max) => String(v ?? '').trim().slice(0, max);
const centavos = (v) => Math.round((+v || 0) * 100);
const reais = (c) => Math.round(c) / 100;
const novoId = () => `cp${Date.now().toString(36)}${crypto.randomBytes(4).toString('hex')}`;
// Sem letras e números que se confundem (O/0, I/1/L).
const ALFABETO = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const normalizarCodigo = (v) => String(v ?? '').trim().toUpperCase().replace(/\s+/g, '').slice(0, 30);
export function gerarCodigo(n = 8) {
  const b = crypto.randomBytes(n);
  return Array.from(b, (x) => ALFABETO[x % ALFABETO.length]).join('');
}

// Mensagem única para código inexistente, pausado, fora da validade ou esgotado:
// quem tenta adivinhar não descobre quais códigos existem.
export const ERRO_GENERICO = 'Cupom inválido ou fora da validade.';

// Confere e limpa o que a equipe digitou no sistema.
export function limparCupom(b, antigo = {}) {
  const codigo = normalizarCodigo(b.codigo ?? antigo.codigo);
  if (!CODIGO_OK.test(codigo)) return { erro: 'Código: de 4 a 30 letras ou números, sem espaço nem acento (pode usar - e _).' };
  const tipo = b.tipo === 'valor' ? 'valor' : 'pct';
  const valor = Math.round((+b.valor || 0) * 100) / 100;
  if (tipo === 'pct' && !(valor > 0 && valor <= 90)) return { erro: 'Desconto em porcentagem: de 1% a 90%.' };
  if (tipo === 'valor' && !(valor >= 1 && valor <= 100000)) return { erro: 'Desconto em reais: informe um valor a partir de R$ 1,00.' };
  const inicio = YMD.test(b.inicio || '') ? b.inicio : '';
  const fim = YMD.test(b.fim || '') ? b.fim : '';
  if (inicio && fim && fim < inicio) return { erro: 'A data final precisa ser depois da inicial.' };
  const inteiro = (v, max) => Math.max(0, Math.min(max, Math.floor(+v || 0)));
  return {
    cupom: {
      codigo, tipo, valor,
      descricao: txt(b.descricao, 200),
      ativo: b.ativo !== false,
      inicio, fim,
      limiteTotal: inteiro(b.limiteTotal, 100000),         // 0 = sem limite
      limitePorCliente: inteiro(b.limitePorCliente ?? 1, 100), // 0 = sem limite
      minimo: Math.max(0, Math.round((+b.minimo || 0) * 100) / 100),
      descontoMax: tipo === 'pct' ? Math.max(0, Math.round((+b.descontoMax || 0) * 100) / 100) : 0, // 0 = sem teto
      aplicaA: APLICA.includes(b.aplicaA) ? b.aplicaA : 'tudo',
      soVista: b.soVista === true,
      // Divulgado no site: o código, o desconto, o mínimo e o prazo aparecem na faixa do site e no carrinho.
      divulgar: b.divulgar === true,
      usos: Array.isArray(antigo.usos) ? antigo.usos : [],
    },
  };
}

// Aplica o cupom ao carrinho já montado com os preços do CRM.
// ocupados = usos pagos + pedidos aguardando pagamento; doCliente = o mesmo, só desta cliente (null = ainda não sabemos).
export function aplicarCupom(cupom, car, forma, { ocupados = 0, doCliente = null, hoje = agoraLocal().data } = {}) {
  if (!cupom || cupom.ativo === false) return { erro: ERRO_GENERICO };
  if ((cupom.inicio && hoje < cupom.inicio) || (cupom.fim && hoje > cupom.fim)) return { erro: ERRO_GENERICO };
  if (cupom.limiteTotal > 0 && ocupados >= cupom.limiteTotal) return { erro: ERRO_GENERICO };
  if (doCliente != null && cupom.limitePorCliente > 0 && doCliente >= cupom.limitePorCliente) {
    return { erro: cupom.limitePorCliente === 1 ? 'Este cupom já foi usado no seu CPF.' : `Este cupom pode ser usado ${cupom.limitePorCliente} vezes por CPF, e esse limite já foi atingido.` };
  }
  if (cupom.soVista && forma === 'parcelado') return { erro: 'Este cupom vale só para pagamento à vista.' };
  // Cupom não soma com outra promoção: itens de pacote promocional (combo) ou com desconto progressivo ficam de fora.
  // O cupom de cadastro do site (valeCombos) vale nos combos, mas também não soma com o progressivo.
  const promo = (it) => (!!it.comboId && !cupom.valeCombos) || +it.descontoProgressivo > 0;
  const vale = (it) => !promo(it) && (cupom.aplicaA === 'tudo' || (cupom.aplicaA === 'pacotes' ? it.tipo === 'pacote' : it.tipo === 'area'));
  const idx = car.itens.map((it, i) => (vale(it) ? i : -1)).filter((i) => i >= 0);
  if (!idx.length) {
    if (car.itens.some(promo)) return { erro: 'Os itens do carrinho já estão com preço promocional: o cupom não soma com outra promoção.' };
    return { erro: cupom.aplicaA === 'pacotes' ? 'Este cupom vale só para pacotes.' : 'Este cupom vale só para sessões avulsas.' };
  }
  const base = idx.reduce((s, i) => s + centavos(car.itens[i].valor), 0);
  if (cupom.minimo > 0 && base < centavos(cupom.minimo)) return { erro: `Este cupom vale para compras a partir de R$ ${cupom.minimo.toFixed(2).replace('.', ',')}.` };
  let desc = cupom.tipo === 'pct' ? Math.round(base * cupom.valor / 100) : centavos(cupom.valor);
  if (cupom.tipo === 'pct' && cupom.descontoMax > 0) desc = Math.min(desc, centavos(cupom.descontoMax));
  const totalAntes = car.itens.reduce((s, it) => s + centavos(it.valor), 0);
  desc = Math.max(0, Math.min(desc, base, totalAntes - 100)); // o pagamento online precisa de pelo menos R$ 1,00
  if (desc <= 0) return { erro: ERRO_GENERICO };
  // Reparte o desconto entre os itens que valem, proporcional ao preço; o último fica com o arredondamento.
  // A soma dos itens fica igual ao total (o Mercado Pago cobra a soma dos itens).
  const itens = car.itens.map((it) => ({ ...it, valorTabela: it.valorTabela ?? it.valor }));
  let resta = desc;
  idx.forEach((i, k) => {
    const v = centavos(itens[i].valor);
    const parte = k === idx.length - 1 ? resta : Math.min(resta, Math.floor(desc * v / base));
    itens[i].valor = reais(v - parte); itens[i].desconto = reais(parte); resta -= parte;
  });
  const total = itens.reduce((s, it) => s + centavos(it.valor), 0);
  return { itens, total: reais(total), subtotal: reais(totalAntes), desconto: reais(desc) };
}

// Cupom individual de quem se cadastrou no site ("cadastre-se e ganhe"): uso único, ligado ao lead.
export const ORIGEM_CUPOM_CADASTRO = 'cadastro';
const PENDENTES_MAX = 3; // compras abertas ao mesmo tempo, pela mesma cliente, com o cupom individual

// Protege contra quem tenta adivinhar códigos: depois de várias tentativas erradas, o IP espera.
export function criarTrava({ max = 8, janelaMin = 15, bloqueioMin = 15 } = {}) {
  const m = new Map();
  const limpar = (agora) => { if (m.size > 5000) for (const [k, v] of m) if (v.ate < agora && v.desde + janelaMin * 60e3 < agora) m.delete(k); };
  return {
    bloqueado(ip) { const v = m.get(ip); return !!v && v.ate > Date.now(); },
    falhou(ip) {
      const agora = Date.now(); limpar(agora);
      let v = m.get(ip);
      if (!v || v.desde + janelaMin * 60e3 < agora) v = { n: 0, desde: agora, ate: 0 };
      v.n += 1;
      if (v.n >= max) { v.ate = agora + bloqueioMin * 60e3; v.n = 0; v.desde = agora; }
      m.set(ip, v);
    },
    // Acertar um cupom NÃO apaga os erros anteriores. Se apagasse, quem já tem um cupom válido (o do cadastro,
    // que qualquer pessoa ganha, ou um divulgado no site) intercalava esse cupom entre os palpites e a trava
    // nunca fechava. Os erros vencem sozinhos depois de "janelaMin" minutos.
    acertou() {},
  };
}

export default async function rotasCupons(app, ctx) {
  const { db, store } = ctx;
  const papelDe = (req) => papelDoUsuario(req.usuario, store.config());
  // Quem cuida do dinheiro (administração e quem tem o Financeiro) cria e altera cupons; o comercial só consulta.
  const gerir = (req) => { const p = papelDe(req); return p === 'admin' || pode(p, 'financeiro', store.config()); };
  const ver = (req) => { const p = papelDe(req); return gerir(req) || ['comercial', 'relatorios'].some((m) => pode(p, m, store.config())); };
  const meta = (req, acao) => ({ usuario: req.usuario, ip: req.ip, acao });
  const todos = async () => (await store.listar('cupons')).map((r) => ({ id: r.id, ...r.data }));

  async function pendentes() {
    const { rows } = await db.query("select data from docs where col = 'pedidosSite' and data->>'status' = 'aguardando' and data->'cupom' is not null limit 2000");
    return rows.map((r) => (typeof r.data === 'string' ? JSON.parse(r.data) : r.data));
  }

  // Busca o cupom pelo código e conta as vagas ocupadas (pagos + aguardando pagamento).
  async function buscar(codigo, clienteId = null) {
    const c = normalizarCodigo(codigo);
    if (!CODIGO_OK.test(c)) return null;
    const achado = (await store.listarPor('cupons', 'codigo', c))[0];
    if (!achado) return null;
    const cupom = { id: achado.id, ...achado.data };
    const pend = (await pendentes()).filter((p) => p.cupom?.id === cupom.id);
    const usos = cupom.usos || [];
    // Cupom individual: a própria cliente pode refazer a compra (trocar a forma de pagamento, mudar o carrinho)
    // sem esperar o pedido anterior vencer. O uso pago continua valendo uma vez só para pedidos novos.
    const minhas = clienteId ? pend.filter((p) => p.clienteId === clienteId).length : 0;
    if (cupom.origem === ORIGEM_CUPOM_CADASTRO) {
      const presas = clienteId ? pend.length - minhas + (minhas >= PENDENTES_MAX ? 1 : 0) : 0;
      return { cupom, ocupados: usos.length + presas, doCliente: null };
    }
    const ocupados = usos.length + pend.length;
    const doCliente = clienteId ? usos.filter((u) => u.clienteId === clienteId).length + minhas : null;
    return { cupom, ocupados, doCliente };
  }

  // Chamado quando o pagamento do pedido é confirmado: registra o uso (uma vez por pedido).
  async function registrarUso(pedidoId, p, quem) {
    if (!p.cupom?.id) return;
    await store.gravar('cupons', p.cupom.id, (a) => {
      if (!a) return a;
      const usos = a.usos || [];
      if (usos.some((u) => u.pedidoId === pedidoId)) return a;
      return { ...a, usos: [...usos, { pedidoId, clienteId: p.clienteId, nome: p.nome, desconto: p.descontoCupom ?? p.desconto, total: p.total, em: new Date().toISOString() }] };
    }, { usuario: quem, acao: `cupom ${p.cupom.codigo} usado no site` });
    // Cupom de cadastro: a situação aparece no lead de quem recebeu.
    const c = await store.obter('cupons', p.cupom.id);
    if (c?.origem === ORIGEM_CUPOM_CADASTRO && c.leadId) {
      const em = new Date().toISOString();
      await store.gravar('leads', c.leadId, (a) => (!a || a.cupomSite?.id !== p.cupom.id || a.cupomSite.usadoEm ? a : {
        ...a, cupomSite: { ...a.cupomSite, usadoEm: em }, historico: [...(a.historico || []), { em, texto: `Cupom ${c.codigo} usado em uma compra paga no site${p.nome ? ` (${p.nome})` : ''}.` }],
      }), { usuario: quem, acao: 'lead: cupom de cadastro usado' });
    }
  }

  // Cria o cupom individual de um lead do site. O código é sorteado (não dá para adivinhar em sequência).
  async function criarDoCadastro({ leadId, pct, minimo, dias }) {
    let codigo; do codigo = `SL${Math.round(pct)}-${gerarCodigo(6)}`; while ((await store.listarPor('cupons', 'codigo', codigo)).length);
    const id = novoId(); const hoje = agoraLocal().data; const fim = somarDias(hoje, dias);
    const { cupom } = limparCupom({ codigo, tipo: 'pct', valor: pct, minimo, inicio: hoje, fim, limiteTotal: 1, limitePorCliente: 1, aplicaA: 'tudo', descricao: 'Cadastro do site' });
    await store.gravar('cupons', id, () => ({ ...cupom, valeCombos: true, origem: ORIGEM_CUPOM_CADASTRO, leadId, criadoEm: new Date().toISOString(), criadoPor: 'Site' }), { usuario: { id: null, nome: 'Site' }, acao: `cupom de cadastro ${codigo} criado` });
    return { id, codigo, valor: cupom.valor, minimo: cupom.minimo, fim };
  }

  const vigente = (c, h) => c.ativo !== false && (!c.inicio || c.inicio <= h) && (!c.fim || c.fim >= h);
  // O cupom marcado "Mostrar no site" (o mais novo, se houver mais de um), em vigor e com vaga.
  // Só ele é público: os outros códigos continuam sem aparecer no site.
  async function divulgado() {
    const h = agoraLocal().data;
    const lista = (await todos()).filter((c) => c.divulgar === true && vigente(c, h)).sort((a, b) => String(b.criadoEm || '').localeCompare(String(a.criadoEm || '')));
    for (const c of lista) {
      if (c.limiteTotal > 0) { const pend = (await pendentes()).filter((p) => p.cupom?.id === c.id).length; if ((c.usos || []).length + pend >= c.limiteTotal) continue; }
      return { codigo: c.codigo, tipo: c.tipo, valor: c.valor, minimo: c.minimo || 0, fim: c.fim || '', soVista: !!c.soVista, aplicaA: c.aplicaA || 'tudo' };
    }
    return null;
  }
  ctx.cupons = { buscar, registrarUso, criarDoCadastro, aplicar: aplicarCupom, divulgado, temAtivo: async () => { const h = agoraLocal().data; return (await todos()).some((c) => vigente(c, h)); } };

  app.get('/api/cupons', async (req, reply) => {
    if (!ver(req)) return reply.code(403).send({ erro: 'Seu perfil não vê os cupons.', codigo: 'permissao' });
    const pend = await pendentes();
    const lista = (await todos()).map((c) => ({ ...c, aguardando: pend.filter((p) => p.cupom?.id === c.id).length }));
    return { cupons: lista, podeGerir: gerir(req) };
  });

  app.get('/api/cupons/gerar', async (req, reply) => {
    if (!gerir(req)) return reply.code(403).send({ erro: 'Só a administração ou o financeiro criam cupons.', codigo: 'permissao' });
    const usados = new Set((await todos()).map((c) => c.codigo));
    let c; do c = gerarCodigo(8); while (usados.has(c));
    return { codigo: c };
  });

  app.post('/api/cupons', async (req, reply) => {
    if (!gerir(req)) return reply.code(403).send({ erro: 'Só a administração ou o financeiro criam cupons.', codigo: 'permissao' });
    const r = limparCupom(req.body || {});
    if (r.erro) return reply.code(400).send({ erro: r.erro });
    if ((await todos()).some((c) => c.codigo === r.cupom.codigo)) return reply.code(409).send({ erro: 'Já existe um cupom com esse código.' });
    const id = novoId();
    await store.gravar('cupons', id, () => ({ ...r.cupom, usos: [], criadoEm: new Date().toISOString(), criadoPor: req.usuario.nome }), meta(req, `cupom ${r.cupom.codigo} criado`));
    return { ok: true, id };
  });

  app.put('/api/cupons/:id', async (req, reply) => {
    if (!gerir(req)) return reply.code(403).send({ erro: 'Só a administração ou o financeiro alteram cupons.', codigo: 'permissao' });
    const id = req.params.id;
    const antigo = idValido(id) && await store.obter('cupons', id);
    if (!antigo) return reply.code(404).send({ erro: 'Cupom não encontrado.' });
    const b = req.body || {};
    // Depois de usado, o código fica fixo (os relatórios e as vendas citam ele).
    if ((antigo.usos || []).length && normalizarCodigo(b.codigo ?? antigo.codigo) !== antigo.codigo) return reply.code(400).send({ erro: 'Este cupom já foi usado: o código não pode mudar. Pause e crie outro.' });
    const r = limparCupom(b, antigo);
    if (r.erro) return reply.code(400).send({ erro: r.erro });
    if ((await todos()).some((c) => c.id !== id && c.codigo === r.cupom.codigo)) return reply.code(409).send({ erro: 'Já existe um cupom com esse código.' });
    await store.gravar('cupons', id, (a) => ({ ...a, ...r.cupom, usos: a.usos || [], alteradoEm: new Date().toISOString(), alteradoPor: req.usuario.nome }), meta(req, `cupom ${r.cupom.codigo} alterado`));
    return { ok: true };
  });

  app.delete('/api/cupons/:id', async (req, reply) => {
    if (!gerir(req)) return reply.code(403).send({ erro: 'Só a administração ou o financeiro apagam cupons.', codigo: 'permissao' });
    const id = req.params.id;
    const c = idValido(id) && await store.obter('cupons', id);
    if (!c) return reply.code(404).send({ erro: 'Cupom não encontrado.' });
    const aguardando = (await pendentes()).some((p) => p.cupom?.id === id);
    if ((c.usos || []).length || aguardando) return reply.code(409).send({ erro: 'Este cupom já foi usado ou tem compra aguardando pagamento. Pause em vez de apagar, para manter o histórico.' });
    await store.apagar('cupons', id, { usuario: req.usuario, ip: req.ip });
    return { ok: true };
  });
}
