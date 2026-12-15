// Vale-presente (dezembro/2026, pedido do Lucas): a cliente compra um valor para dar de presente, pelo site
// (Mercado Pago) ou no balcão da clínica. Quem ganha usa o vale na clínica: a equipe "resgata" o código na
// ficha da presenteada e o valor vira crédito dela, usado como desconto na venda (mesmo crédito das indicações).
//
// Regras de dinheiro (tudo decidido aqui no servidor):
// - o código é aleatório (8 letras/números, sem os que se confundem) e só as rotas abaixo gravam a coleção;
// - o valor do vale do site vem da lista de valores configurada (ou do valor livre, dentro do mínimo e do máximo);
// - o resgate acontece uma vez só (conferido dentro da gravação, mesmo com dois cliques ao mesmo tempo);
// - a compra do vale entra no caixa como "entrada que não é venda" (é um adiantamento); quando a presenteada
//   usa o crédito, a venda sai com o desconto do crédito. Assim o dinheiro não é contado duas vezes.
import crypto from 'node:crypto';
import { papelDoUsuario, pode } from './permissions.js';
import { idValido } from './store.js';
import { agoraLocal } from './agenda.js';
import { token } from './seguranca.js';

export const VALE_PADRAO = {
  site: true, // vender pelo site (aparece a seção "Vale-presente" e o item no menu)
  valores: [100, 150, 200, 300],
  livre: true, minimo: 50, maximo: 2000, // valor digitado pela cliente
  validadeMeses: 12, // 0 = sem validade
  titulo: 'Dê de presente mais tempo livre',
  texto: 'Um vale para a pessoa escolher as áreas e usar em sessões de depilação a laser na clínica.',
};
const ALFABETO = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODIGO_OK = /^[A-Z0-9]{8}$/;
const TOKEN_OK = /^[A-Za-z0-9_-]{16,40}$/;
const FORMAS = ['pix', 'credito', 'debito', 'dinheiro', 'boleto'];
const txt = (v, max) => String(v ?? '').replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, max);
const arred = (n) => Math.round(Number(n || 0) * 100) / 100;
const soDig = (s) => String(s || '').replace(/\D/g, '');
const escH = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const brl = (n) => Number(n || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const dataBR = (s) => (s ? String(s).slice(0, 10).split('-').reverse().join('/') : '');
const novoId = () => `vp${Date.now().toString(36)}${crypto.randomBytes(4).toString('hex')}`;

export const normalizarCodigoVale = (v) => String(v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
export const mostrarCodigo = (c) => (c && c.length === 8 ? `${c.slice(0, 4)}-${c.slice(4)}` : c || '');
export function gerarCodigoVale() {
  const b = crypto.randomBytes(8);
  return Array.from(b, (x) => ALFABETO[x % ALFABETO.length]).join('');
}

// Junta a configuração salva com o padrão e limpa o que veio da tela.
export function confVale(c) {
  const v = { ...VALE_PADRAO, ...(c || {}) };
  const valores = [...new Set((Array.isArray(v.valores) ? v.valores : String(v.valores ?? '').split(/[;,\s]+/)).map((x) => arred(x)).filter((x) => x >= 10 && x <= 20000))].sort((a, b) => a - b).slice(0, 8);
  const minimo = Math.max(10, arred(v.minimo) || 50);
  return {
    site: v.site !== false,
    valores,
    livre: v.livre !== false,
    minimo, maximo: Math.max(minimo, Math.min(20000, arred(v.maximo) || 2000)),
    validadeMeses: Math.max(0, Math.min(60, Math.floor(+v.validadeMeses || 0))),
    titulo: txt(v.titulo, 80) || VALE_PADRAO.titulo,
    texto: txt(v.texto, 300) || VALE_PADRAO.texto,
  };
}

// Valor pedido pela cliente no site: um dos valores da lista ou o valor livre dentro dos limites.
export function valorValido(conf, valor) {
  const v = arred(valor);
  if (conf.valores.includes(v)) return v;
  if (conf.livre && v >= conf.minimo && v <= conf.maximo && Number.isInteger(v)) return v;
  return null;
}

const somarMeses = (ymd, n) => {
  const [a, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(a, m - 1 + n, 1));
  const ult = new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 0)).getUTCDate();
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(Math.min(d, ult)).padStart(2, '0')}`;
};
export const validadeDe = (hoje, meses) => (meses > 0 ? somarMeses(hoje, meses) : '');
// Situação para a tela: o "vencido" é calculado (o documento continua "ativo").
export const situacaoVale = (v, hoje = agoraLocal().data) => (v.status === 'ativo' && v.validade && v.validade < hoje ? 'vencido' : v.status);

export function criarVales({ store, db, cfg }) {
  const conf = () => confVale(store.config().valePresente);

  async function codigoNovo() {
    for (let i = 0; i < 20; i++) {
      const c = gerarCodigoVale();
      const { rows } = await db.query("select 1 from docs where col = 'valesPresente' and data->>'codigo' = $1 limit 1", [c]);
      if (!rows.length) return c;
    }
    throw new Error('não foi possível gerar um código de vale');
  }

  // Cria o vale já pago (balcão ou pagamento do site aprovado) e lança a entrada no caixa.
  async function criar({ valor, comprador, para, mensagem, origem, forma, contaId, pedidoId, usuario, ip, extraReceita }) {
    const hoje = agoraLocal().data;
    const c = conf();
    const id = novoId();
    const codigo = await codigoNovo();
    const contas = store.config().contas || [];
    const conta = contaId && contas.some((x) => x.id === contaId) ? contaId
      : (origem === 'site' ? (contas.find((x) => x.tipo === 'gateway') || contas.find((x) => x.tipo === 'banco') || contas[0])?.id : '') || '';
    const receitaId = `rv${id.slice(2)}`;
    const vale = {
      codigo, valor: arred(valor), status: 'ativo', validade: validadeDe(hoje, c.validadeMeses),
      comprador: { nome: txt(comprador?.nome, 100), tel: soDig(comprador?.tel).slice(0, 13), email: txt(comprador?.email, 120).toLowerCase(), clienteId: comprador?.clienteId || '' },
      para: { nome: txt(para, 100), mensagem: String(mensagem ?? '').replace(/[\u0000-\u0008\u000b-\u001f<>]/g, ' ').trim().slice(0, 300) },
      clienteId: comprador?.clienteId || '', // quem comprou (pedidos da LGPD acham o vale por aqui)
      origem: origem === 'site' ? 'site' : 'balcao', forma: FORMAS.includes(forma) ? forma : 'pix', contaId: conta, receitaId,
      ...(pedidoId ? { pedidoId } : {}),
      token: token(18), criadoEm: new Date().toISOString(), data: hoje, criadoPor: usuario?.nome || '',
    };
    await store.gravar('valesPresente', id, () => vale, { usuario, ip, acao: `vale-presente ${mostrarCodigo(codigo)} criado (${brl(vale.valor)})` });
    await store.gravar('receitas', receitaId, () => ({
      descricao: `Vale-presente ${mostrarCodigo(codigo)}${vale.para.nome ? ` para ${vale.para.nome}` : ''} (comprado por ${vale.comprador.nome || 'cliente'})`,
      categoria: 'Vale-presente', valor: vale.valor, data: hoje, forma: vale.forma, contaId: conta, valeId: id,
      obs: `Adiantamento: o valor vira crédito da presenteada quando o vale é usado na clínica.${extraReceita ? ` ${extraReceita}` : ''}`,
      criadoEm: vale.criadoEm, criadoPor: usuario?.nome || '',
    }), { usuario, ip, acao: 'entrada do vale-presente' });
    return { id, ...vale };
  }

  // Pagamento do site aprovado (pedido com tipo "vale").
  async function ativarPedido(pedidoId, p, { formaPaga, recebido, liquido, quem }) {
    if (p.valeId) return store.obter('valesPresente', p.valeId).then((v) => (v ? { id: p.valeId, ...v } : null));
    const taxa = liquido != null ? ` Recebido no Mercado Pago: ${brl(recebido)}, líquido ${brl(liquido)}.` : '';
    return criar({
      valor: p.total, comprador: { nome: p.nome, tel: p.tel, email: p.email, clienteId: p.clienteId }, para: p.vale?.para, mensagem: p.vale?.mensagem,
      origem: 'site', forma: formaPaga, pedidoId, usuario: quem, extraReceita: taxa,
    });
  }

  async function porToken(tk) {
    if (!TOKEN_OK.test(String(tk || ''))) return null;
    const { rows } = await db.query("select id, data from docs where col = 'valesPresente' and data->>'token' = $1 limit 1", [String(tk)]);
    return rows[0] ? { id: rows[0].id, ...rows[0].data } : null;
  }

  return { conf, criar, ativarPedido, porToken };
}

// Página do vale para imprimir ou mandar pelo WhatsApp (link com código secreto, sem índice no Google).
export function paginaVale(v, config, base) {
  const nome = escH(config.nome || 'Soft Laser');
  const sit = situacaoVale(v);
  const zap = String(config.site?.whatsapp || '').replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '');
  const aviso = sit === 'ativo' ? '' : `<p class="aviso">${sit === 'resgatado' ? 'Este vale já foi usado.' : sit === 'vencido' ? 'Este vale está fora da validade. Fale com a clínica.' : 'Este vale foi cancelado.'}</p>`;
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>Vale-presente · ${nome}</title><link rel="icon" href="/marca/favicon.png">
<link rel="stylesheet" href="/css/fontes.css">
<style>
body{margin:0;background:#f4f0ea;font-family:Inter,Arial,sans-serif;color:#101B39;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:20px;box-sizing:border-box}
.vale{background:#101B39;color:#fff;border-radius:18px;max-width:560px;width:100%;overflow:hidden;box-shadow:0 18px 50px rgba(16,27,57,.25)}
.topo{padding:28px 28px 0;display:flex;justify-content:space-between;align-items:center;gap:12px}
.topo img{height:46px}
.topo span{color:#E7D3A0;letter-spacing:.14em;text-transform:uppercase;font-size:12px}
.meio{padding:18px 28px 26px}
.meio h1{font-family:"Cormorant Garamond",Georgia,serif;font-weight:600;font-size:40px;margin:6px 0 0;color:#E7D3A0}
.para{font-size:18px;margin:14px 0 4px}
.msg{font-style:italic;color:#d8dbe6;margin:0 0 4px;white-space:pre-wrap}
.cod{background:#fff;color:#101B39;padding:18px 28px;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap}
.cod b{font-size:26px;letter-spacing:.12em;font-family:ui-monospace,Consolas,monospace}
.cod small{display:block;color:#6b6b6b}
.como{padding:16px 28px 22px;background:#faf8f4;color:#101B39;font-size:14px;line-height:1.5}
.aviso{background:#fde8e8;color:#8a1c1c;padding:10px 28px;margin:0}
.acoes{display:flex;gap:10px;justify-content:center;margin-top:16px}
.acoes a,.acoes button{font:inherit;border:0;border-radius:8px;padding:10px 16px;background:#101B39;color:#E7D3A0;text-decoration:none;cursor:pointer}
@media print{body{background:#fff}.acoes{display:none}.vale{box-shadow:none}}
</style></head><body><div>
<div class="vale">
  <div class="topo"><img src="/marca/logo-dourado-360.webp" alt="${nome}"><span>Vale-presente</span></div>
  <div class="meio"><h1>${brl(v.valor)}</h1>
    ${v.para?.nome ? `<p class="para">Para <b>${escH(v.para.nome)}</b></p>` : ''}
    ${v.para?.mensagem ? `<p class="msg">“${escH(v.para.mensagem)}”</p>` : ''}
    ${v.comprador?.nome ? `<p class="msg" style="font-style:normal">Com carinho, ${escH(String(v.comprador.nome).split(' ')[0])}</p>` : ''}
  </div>
  ${aviso}
  <div class="cod"><div><small>Código do vale</small><b>${escH(mostrarCodigo(v.codigo))}</b></div><div><small>Válido até</small><b style="font-size:16px;letter-spacing:0">${v.validade ? dataBR(v.validade) : 'sem prazo'}</b></div></div>
  <div class="como"><b>Como usar:</b> fale com a ${nome}${zap.length >= 10 ? ` pelo WhatsApp (${escH(config.site.whatsapp)})` : ''}, informe o código e agende. O valor vira crédito no seu cadastro e é descontado na compra de sessões ou pacotes. Não é trocado por dinheiro.</div>
</div>
<div class="acoes"><button type="button" id="imprimir">Imprimir</button>${zap.length >= 10 ? `<a href="https://wa.me/55${zap}?text=${encodeURIComponent(`Olá! Ganhei um vale-presente (código ${mostrarCodigo(v.codigo)}) e quero agendar.`)}" rel="noopener">Agendar pelo WhatsApp</a>` : ''}${base ? `<a href="${escH(base)}/">Conhecer a clínica</a>` : ''}</div>
</div><script src="/js/imprimir.js"></script></body></html>`;
}

export default async function rotasVales(app, ctx) {
  const { store, cfg } = ctx;
  ctx.vales = criarVales(ctx);
  const papelDe = (req) => papelDoUsuario(req.usuario, store.config());
  const tem = (req, ...mods) => { const p = papelDe(req); return p === 'admin' || mods.some((m) => pode(p, m, store.config())); };
  const gerir = (req) => tem(req, 'financeiro');
  const ver = (req) => tem(req, 'pacotes', 'pagamentos', 'financeiro');
  const meta = (req, acao) => ({ usuario: req.usuario, ip: req.ip, acao });

  app.get('/api/vales/config', async (req, reply) => {
    if (!ver(req)) return reply.code(403).send({ erro: 'Seu perfil não vê os vales-presente.', codigo: 'permissao' });
    return { ...ctx.vales.conf(), podeGerir: gerir(req) };
  });
  app.put('/api/vales/config', async (req, reply) => {
    if (!gerir(req)) return reply.code(403).send({ erro: 'Só a administração ou o financeiro mudam o vale-presente.', codigo: 'permissao' });
    const b = req.body || {};
    const c = confVale({ ...ctx.vales.conf(), ...b, valores: Array.isArray(b.valores) ? b.valores : String(b.valores ?? '').split(/[;,\s]+/) });
    if (!c.valores.length && !c.livre) return reply.code(400).send({ erro: 'Informe pelo menos um valor ou permita o valor livre.' });
    await store.gravar('config', 'clinica', (a) => ({ ...(a || {}), valePresente: c }), meta(req, 'configurou o vale-presente'));
    return { ok: true, ...c };
  });

  // Venda no balcão: a equipe recebeu o dinheiro e entrega o código (ou o link do vale) para a cliente.
  app.post('/api/vales', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req, reply) => {
    if (!tem(req, 'pacotes', 'pagamentos')) return reply.code(403).send({ erro: 'Seu perfil não vende vale-presente.', codigo: 'permissao' });
    const b = req.body || {};
    const valor = arred(b.valor);
    if (!(valor >= 10 && valor <= 20000)) return reply.code(400).send({ erro: 'Valor do vale: de R$ 10,00 a R$ 20.000,00.' });
    if (txt(b.compradorNome, 100).split(/\s+/).length < 2) return reply.code(400).send({ erro: 'Informe o nome completo de quem comprou.' });
    if (!FORMAS.includes(b.forma)) return reply.code(400).send({ erro: 'Escolha a forma de pagamento.' });
    let clienteId = '';
    if (b.compradorClienteId) { if (!idValido(b.compradorClienteId) || !(await store.obter('clientes', b.compradorClienteId))) return reply.code(400).send({ erro: 'Cliente não encontrada.' }); clienteId = b.compradorClienteId; }
    const v = await ctx.vales.criar({
      valor, comprador: { nome: b.compradorNome, tel: b.compradorTel, email: b.compradorEmail, clienteId }, para: b.paraNome, mensagem: b.mensagem,
      origem: 'balcao', forma: b.forma, contaId: String(b.contaId || ''), usuario: req.usuario, ip: req.ip,
    });
    return { ok: true, id: v.id, codigo: v.codigo, token: v.token };
  });

  // Usar o vale: o valor vira crédito da cliente escolhida (uma vez só).
  app.post('/api/vales/:id/resgatar', async (req, reply) => {
    if (!tem(req, 'pacotes')) return reply.code(403).send({ erro: 'Seu perfil não registra o uso de vale-presente.', codigo: 'permissao' });
    const id = req.params.id; const clienteId = String(req.body?.clienteId || '');
    if (!idValido(id)) return reply.code(404).send({ erro: 'Vale não encontrado.' });
    const cli = idValido(clienteId) && await store.obter('clientes', clienteId);
    if (!cli) return reply.code(400).send({ erro: 'Escolha a cliente que vai usar o vale.' });
    const hoje = agoraLocal().data;
    const creditoId = `cv${id.slice(2)}`;
    let erro = null;
    const v = await store.gravar('valesPresente', id, (a) => {
      if (!a) { erro = [404, 'Vale não encontrado.']; throw new Error('x'); }
      const s = situacaoVale(a, hoje);
      if (s !== 'ativo') { erro = [409, s === 'resgatado' ? `Este vale já foi usado por ${a.resgate?.nome || 'outra cliente'} em ${dataBR(a.resgate?.em)}.` : s === 'vencido' ? 'Este vale está fora da validade. Só a administração pode prorrogar.' : 'Este vale foi cancelado.']; throw new Error('x'); }
      return { ...a, status: 'resgatado', resgate: { clienteId, nome: cli.nome || '', em: new Date().toISOString(), por: req.usuario.nome || '', creditoId } };
    }, meta(req, 'vale-presente usado')).catch((e) => { if (erro) return null; throw e; });
    if (!v) return reply.code(erro[0]).send({ erro: erro[1] });
    await store.gravar('creditos', creditoId, () => ({
      clienteId, valor: v.valor, tipo: 'vale', valeId: id, motivo: `Vale-presente ${mostrarCodigo(v.codigo)}${v.comprador?.nome ? ` (presente de ${v.comprador.nome})` : ''}`,
      validade: v.validade || '', data: hoje, criadoEm: new Date().toISOString(), criadoPor: req.usuario.nome || '',
    }), meta(req, 'crédito do vale-presente'));
    return { ok: true, creditoId, valor: v.valor };
  });

  // Cancelar (ex.: devolução do dinheiro a quem comprou). Só antes de ser usado.
  app.post('/api/vales/:id/cancelar', async (req, reply) => {
    if (!gerir(req)) return reply.code(403).send({ erro: 'Só a administração ou o financeiro cancelam vale-presente.', codigo: 'permissao' });
    const id = req.params.id; const motivo = txt(req.body?.motivo, 200);
    if (!motivo) return reply.code(400).send({ erro: 'Informe o motivo do cancelamento.' });
    let erro = null;
    const v = idValido(id) && await store.gravar('valesPresente', id, (a) => {
      if (!a) { erro = [404, 'Vale não encontrado.']; throw new Error('x'); }
      if (a.status !== 'ativo') { erro = [409, a.status === 'resgatado' ? 'Este vale já foi usado: estorne o crédito na ficha da cliente.' : 'Este vale já está cancelado.']; throw new Error('x'); }
      return { ...a, status: 'cancelado', cancelamento: { em: new Date().toISOString(), por: req.usuario.nome || '', motivo } };
    }, meta(req, 'vale-presente cancelado')).catch((e) => { if (erro) return null; throw e; });
    if (!v) return reply.code(erro?.[0] || 404).send({ erro: erro?.[1] || 'Vale não encontrado.' });
    return { ok: true };
  });

  // Prorrogar a validade (só a administração).
  app.post('/api/vales/:id/validade', async (req, reply) => {
    if (papelDe(req) !== 'admin') return reply.code(403).send({ erro: 'Só a administração prorroga um vale.', codigo: 'permissao' });
    const id = req.params.id; const nova = String(req.body?.validade || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(nova) && nova !== '') return reply.code(400).send({ erro: 'Data inválida.' });
    let erro = null;
    const v = idValido(id) && await store.gravar('valesPresente', id, (a) => {
      if (!a || a.status !== 'ativo') { erro = [409, 'Só vale ainda não usado pode ter a validade mudada.']; throw new Error('x'); }
      return { ...a, validade: nova };
    }, meta(req, `validade do vale-presente mudou para ${nova || 'sem prazo'}`)).catch((e) => { if (erro) return null; throw e; });
    if (!v) return reply.code(erro?.[0] || 404).send({ erro: erro?.[1] || 'Vale não encontrado.' });
    return { ok: true };
  });

  // Página pública do vale (link secreto), para imprimir ou mandar pelo WhatsApp.
  app.get('/vale/:token', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req, reply) => {
    const v = await ctx.vales.porToken(req.params.token);
    reply.header('X-Robots-Tag', 'noindex, nofollow').header('Cache-Control', 'no-store').header('Referrer-Policy', 'no-referrer');
    if (!v) return reply.code(404).type('text/html; charset=utf-8').send('<!doctype html><meta charset="utf-8"><title>Vale não encontrado</title><p style="font-family:Arial;padding:24px">Vale não encontrado. Confira o link ou fale com a clínica.</p>');
    return reply.type('text/html; charset=utf-8').send(paginaVale(v, store.config(), String(cfg.publicUrl || '').replace(/\/+$/, '')));
  });
}
