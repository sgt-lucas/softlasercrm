// Rotas da inadimplência no cartão recorrente: notificar a cliente (cláusula 11.4) e rescindir
// o contrato depois do prazo (cláusulas 11.5 e 11.6). A marcação e a suspensão são automáticas
// (contas em ../inadimplencia.js); aqui ficam só os atos da equipe, conferidos no servidor.
import { podeEscrever, papelDoUsuario } from '../permissions.js';
import { idValido } from '../store.js';
import { novoId } from '../seguranca.js';
import { ABERTO } from '../agenda.js';
import { criarMP } from '../mercadopago.js';
import { situacao, acerto, textoNotificacao, somarDias } from '../inadimplencia.js';

const hojeLocal = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
const emailOk = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(e || ''));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export default async function rotasInadimplencia(app, ctx) {
  const { store, segredos, cfg } = ctx;
  const listarPor = async (col, campo, valor) => (await store.listarPor(col, campo, valor)).map((r) => ({ id: r.id, ...r.data }));
  const papel = (req) => papelDoUsuario(req.usuario, store.config());
  const nomeDe = (req) => req.usuario?.nome || req.usuario?.login || '';
  const hoje = hojeLocal;
  const emRescisao = new Set(); // evita duas rescisões simultâneas da mesma venda (cobrança do acerto em dobro)

  async function carregar(id) {
    const v = await store.obter('vendas', id);
    if (!v) return null;
    const venda = { id, ...v };
    const pagamentos = await listarPor('pagamentos', 'vendaId', id);
    return { venda, pagamentos, sit: situacao(venda, pagamentos, hoje(), store.config()) };
  }

  // ---------- Situação e prévia do acerto (para a tela confirmar antes de rescindir) ----------
  app.get('/api/vendas/:id/inadimplencia', async (req, reply) => {
    if (!podeEscrever('pagamentos', papel(req), store.config())) return reply.code(403).send({ erro: 'Seu perfil não pode ver cobranças.', codigo: 'permissao' });
    if (!idValido(req.params.id)) return reply.code(400).send({ erro: 'Venda inválida.' });
    const x = await carregar(req.params.id);
    if (!x) return reply.code(404).send({ erro: 'Venda não encontrada.' });
    const [pacotes, ags] = await Promise.all([listarPor('pacotes', 'vendaId', x.venda.id), listarPor('agendamentos', 'clienteId', x.venda.clienteId)]);
    const { vencidas, ...sit } = x.sit;
    return { ...sit, vencidas: vencidas.map((p) => ({ id: p.id, parcela: p.parcela || '', vencimento: p.vencimento, valor: p.valor })), acerto: acerto({ venda: x.venda, pacotes, agendamentos: ags, pagamentos: x.pagamentos, config: store.config() }) };
  });

  // ---------- Notificar a cliente ----------
  app.post('/api/vendas/:id/inadimplencia/notificar', async (req, reply) => {
    if (!podeEscrever('pagamentos', papel(req), store.config())) return reply.code(403).send({ erro: 'Seu perfil não pode notificar clientes sobre cobranças.', codigo: 'permissao' });
    const id = req.params.id;
    if (!idValido(id)) return reply.code(400).send({ erro: 'Venda inválida.' });
    const x = await carregar(id);
    if (!x) return reply.code(404).send({ erro: 'Venda não encontrada.' });
    const { venda, sit } = x;
    if (venda.status === 'cancelada') return reply.code(409).send({ erro: 'Esta venda já está cancelada.' });
    if (!sit.clausula) return reply.code(409).send({ erro: 'O contrato desta venda foi assinado sem a cláusula de inadimplência (11.4 e 11.5). Ela só vale para contratos novos: cobre pelo caminho comum.' });
    if (!sit.suspensa) return reply.code(409).send({ erro: `A notificação é para contratos com ${sit.regras.parcelas} ou mais parcelas do cartão recorrente vencidas. Esta venda tem ${sit.qtd}.` });
    const cliente = (venda.clienteId && await store.obter('clientes', venda.clienteId)) || {};
    const config = store.config();
    const clinica = config.nome || 'Soft Laser Clinic';
    const prazoAte = somarDias(hoje(), sit.regras.prazoDias);
    const texto = textoNotificacao({ cliente, venda, sit, prazoAte, clinica, numero: String(venda.numero || venda.codigoAntigo || '').trim() });

    const canais = [];
    let emailErro = '';
    const para = cliente.email || cliente.resp?.email;
    if (req.body?.email !== false && emailOk(para) && ctx.email && config.email?.ativo) {
      try {
        await ctx.email.enviar({ para, nomePara: cliente.nome, assunto: `Notificação de parcelas em aberto · ${clinica}`, html: ctx.email.moldura(config, 'Parcelas em aberto', `<p style="white-space:pre-wrap">${esc(texto)}</p>`) });
        canais.push('email');
      } catch (e) { emailErro = String(e.message || e).slice(0, 200); }
    }
    if (req.body?.whatsapp !== false) canais.push('whatsapp');
    if (!canais.length) return reply.code(409).send({ erro: emailErro || 'Escolha pelo menos um canal (WhatsApp ou e-mail).' });

    const notificacao = {
      em: new Date().toISOString(), prazoAte, por: nomeDe(req), canais, ...(canais.includes('email') ? { email: para } : {}),
      qtd: sit.qtd, valor: sit.valor, valorAtualizado: sit.valorAtualizado, parcelas: sit.vencidas.map((p) => p.id), texto,
    };
    await store.gravar('vendas', id, (v) => ({ ...v, inadimplencia: { ...(v.inadimplencia || {}), notificacoes: [...(v.inadimplencia?.notificacoes || []), notificacao] } }),
      { usuario: req.usuario, ip: req.ip, acao: `notificou inadimplência (${sit.qtd} parcelas, prazo até ${prazoAte}) por ${canais.join(' e ')}` });
    return { ok: true, notificacao, texto, telefone: cliente.tel || cliente.celular || '', emailErro };
  });

  // ---------- Rescindir por inadimplência ----------
  // Só administração e gerência; só depois do prazo da notificação e com a venda ainda suspensa.
  app.post('/api/vendas/:id/inadimplencia/rescindir', async (req, reply) => {
    const p = papel(req);
    if (p !== 'admin' && p !== 'gerente') return reply.code(403).send({ erro: 'Somente a administração ou a gerência pode rescindir contratos.', codigo: 'permissao' });
    const id = req.params.id;
    if (!idValido(id)) return reply.code(400).send({ erro: 'Venda inválida.' });
    if (emRescisao.has(id)) return reply.code(409).send({ erro: 'A rescisão desta venda já está em andamento.' });
    emRescisao.add(id);
    try { return await rescindir(req, reply, id); } finally { emRescisao.delete(id); }
  });

  async function rescindir(req, reply, id) {
    const x = await carregar(id);
    if (!x) return reply.code(404).send({ erro: 'Venda não encontrada.' });
    const { venda, pagamentos, sit } = x;
    if (venda.status === 'cancelada') return reply.code(409).send({ erro: 'Esta venda já está cancelada.' });
    if (!sit.clausula) return reply.code(409).send({ erro: 'O contrato desta venda foi assinado sem a cláusula de inadimplência (11.4 e 11.5): não cabe esta rescisão.' });
    if (!sit.suspensa) return reply.code(409).send({ erro: `A venda não tem mais ${sit.regras.parcelas} parcelas vencidas no recorrente: não cabe rescisão por inadimplência.` });
    if (!sit.notificacao) return reply.code(409).send({ erro: 'Antes de rescindir é preciso notificar a cliente (cláusula 11.4).' });
    if (!sit.prazoVencido) return reply.code(409).send({ erro: `O prazo da notificação vai até ${sit.notificacao.prazoAte.split('-').reverse().join('/')}. A rescisão só pode ser feita depois dessa data.` });
    const obs = String(req.body?.obs || '').trim().slice(0, 500);

    const [pacotes, agsTodos] = await Promise.all([listarPor('pacotes', 'vendaId', id), listarPor('agendamentos', 'clienteId', venda.clienteId)]);
    const conta = acerto({ venda, pacotes, agendamentos: agsTodos, pagamentos, config: store.config() });

    // 1) Para a cobrança no cartão antes de tudo: se o Mercado Pago não confirmar, nada é alterado.
    if (venda.recorrente?.id && ['pending', 'authorized', 'paused'].includes(venda.recorrente.status)) {
      const token = await segredos.ler('mp_token');
      if (!token) return reply.code(409).send({ erro: 'A venda tem cobrança recorrente ativa, mas o Mercado Pago não está ligado. Cancele a recorrência no painel do Mercado Pago e tente de novo.' });
      try { await criarMP({ token, base: cfg.mpBase }).cancelarAssinatura(venda.recorrente.id); }
      catch (e) { return reply.code(502).send({ erro: `O Mercado Pago não confirmou o cancelamento da recorrência (${String(e.message || e).slice(0, 120)}). Nada foi alterado.` }); }
    }

    const quem = { usuario: req.usuario, ip: req.ip };
    const hj = hoje();
    // 2) Parcelas em aberto saem; o que a cliente ainda deve vira uma cobrança única do acerto (cláusula 11.6, IV).
    for (const pg of pagamentos.filter((q) => q.status === 'pendente')) {
      await store.gravar('pagamentos', pg.id, (q) => ({ ...q, status: 'cancelado', canceladoEm: hj, obs: [q.obs, 'Rescisão por inadimplência'].filter(Boolean).join(' · ') }), { ...quem, acao: 'cancelou parcela (rescisão por inadimplência)' });
    }
    let cobrancaId = null;
    if (!conta.manual && conta.cobrar > 0) {
      cobrancaId = novoId();
      await store.gravar('pagamentos', cobrancaId, () => ({
        clienteId: venda.clienteId, vendaId: id, pacoteId: '', agendamentoId: '', descricao: 'Acerto da rescisão por inadimplência (cláusula 11.6)', parcela: '',
        valor: conta.cobrar, vencimento: hj, forma: 'pix', formaPrevista: 'pix', canal: venda.canal || '', status: 'pendente', acertoRescisao: true, criadoEm: hj,
      }), { ...quem, acao: 'gerou cobrança do acerto da rescisão' });
    }
    // 3) Pacotes cancelados e sessões futuras desmarcadas.
    for (const pc of pacotes.filter((q) => q.status !== 'cancelado')) {
      await store.gravar('pacotes', pc.id, (q) => ({ ...q, status: 'cancelado' }), { ...quem, acao: 'cancelou pacote (rescisão por inadimplência)' });
      for (const a of agsTodos.filter((a) => a.pacoteId === pc.id && a.data >= hj && ABERTO(a.status))) {
        await store.gravar('agendamentos', a.id, (q) => ({ ...q, status: 'cancelado', obs: [q.obs, '[contrato rescindido por inadimplência]'].filter(Boolean).join(' ') }), { ...quem, acao: 'desmarcou sessão (rescisão por inadimplência)' });
      }
    }
    // 4) A venda.
    const rescisao = { em: new Date().toISOString(), por: nomeDe(req), parcelasVencidas: sit.qtd, valorVencido: sit.valor, notificadaEm: sit.notificacao.em, prazoAte: sit.notificacao.prazoAte, acerto: conta, cobrancaId, ...(obs ? { obs } : {}) };
    await store.gravar('vendas', id, (v) => ({
      ...v, status: 'cancelada', canceladaEm: hj, canceladaPor: nomeDe(req),
      motivoCancel: `Rescisão por inadimplência (cláusula 11.5): ${sit.qtd} parcelas vencidas, notificada em ${sit.notificacao.em.slice(0, 10).split('-').reverse().join('/')}, prazo até ${sit.notificacao.prazoAte.split('-').reverse().join('/')}.${obs ? ` ${obs}` : ''}`,
      ...(v.recorrente?.id ? { recorrente: { ...v.recorrente, status: 'cancelled', canceladaEm: new Date().toISOString() } } : {}),
      inadimplencia: { ...(v.inadimplencia || {}), rescisao },
    }), { ...quem, acao: 'rescindiu contrato por inadimplência' });
    return { ok: true, rescisao };
  }
}
