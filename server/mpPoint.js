// Maquininha Mercado Pago Point (Point Smart) integrada: o valor da parcela vai do sistema para a maquininha
// e, quando a cliente paga, a parcela baixa sozinha. Usa a API Orders (type "point").
// Documentação: https://www.mercadopago.com.br/developers/pt/docs/mp-point/payment-processing
import crypto from 'node:crypto';
import { papelDoUsuario, podeEscrever } from './permissions.js';
import { idValido } from './store.js';

const hoje = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
const FORMA = { credit_card: 'credito', debit_card: 'debito', qr: 'pix', voucher_card: 'debito', account_money: 'pix' };
const TIPOS = ['credit_card', 'debit_card', 'qr'];

export function criarMpPoint({ cfg, store, segredos }) {
  async function chamar(metodo, caminho, corpo, extra = {}) {
    const token = await segredos.ler('mp_token');
    if (!token) throw Object.assign(new Error('O Mercado Pago ainda não está ligado (Configurações > Integrações).'), { status: 409 });
    const r = await fetch((cfg.mpBase || 'https://api.mercadopago.com') + caminho, {
      method: metodo,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(metodo !== 'GET' ? { 'X-Idempotency-Key': crypto.randomUUID() } : {}), ...extra },
      body: corpo ? JSON.stringify(corpo) : undefined,
      signal: AbortSignal.timeout(20000),
    });
    let j = {};
    try { j = await r.json(); } catch { /* sem corpo */ }
    if (!r.ok) {
      const det = j.errors?.[0]?.message || j.message || j.error || `erro ${r.status}`;
      throw Object.assign(new Error(`Mercado Pago: ${det}`), { status: r.status === 404 ? 404 : 502 });
    }
    return j;
  }

  // Aplica o resultado de uma ordem na parcela ligada a ela.
  async function aplicarOrdem(o) {
    const alvo = (await store.listarPor('pagamentos', 'pointOrdem', String(o.id)))[0];
    if (!alvo) return { resultado: `ordem ${o.id} sem parcela ligada` };
    const pay = o.transactions?.payments?.[0] || {};
    let baixou = false;
    await store.gravar('pagamentos', alvo.id, (p) => {
      if (!p) return p;
      const point = { ...(p.point || {}), status: o.status, detalhe: o.status_detail || pay.status_detail || '', atualizadoEm: new Date().toISOString() };
      if (o.status !== 'processed' || p.status === 'pago' || p.status === 'validado' || p.status === 'cancelado') return { ...p, point };
      baixou = true;
      const tipo = pay.payment_method?.type;
      return {
        ...p, point, status: 'validado', pagoEm: hoje(), validadoEm: hoje(), validadoPor: 'Maquininha Mercado Pago (automático)', forma: FORMA[tipo] || p.forma || 'credito', formaPrevista: p.formaPrevista || p.forma || '',
        ...(pay.payment_method?.installments > 1 ? { parcelasCartao: pay.payment_method.installments } : {}),
        contaId: p.contaId || ((store.config().contas || []).find((c) => c.tipo === 'gateway') || {}).id || '',
        comprovante: String(pay.id || o.id),
        baixaAutomatica: { provedor: 'mercadopago-point', em: new Date().toISOString(), cobrancaId: String(o.id), origem: 'maquininha' },
      };
    }, { usuario: { id: null, nome: 'Maquininha Mercado Pago' }, acao: o.status === 'processed' ? 'pago na maquininha' : `maquininha: ${o.status}` });
    return { resultado: baixou ? `parcela ${alvo.id} paga na maquininha` : `ordem ${o.id}: ${o.status}`, baixou };
  }

  return {
    chamar,
    aplicarOrdem,
    async processarOrdem(id) { return aplicarOrdem(await chamar('GET', `/v1/orders/${encodeURIComponent(id)}`)); },
  };
}

export default async function rotasMpPoint(app, { store, mpPoint }) {
  const papel = (req) => papelDoUsuario(req.usuario, store.config());
  const soAdmin = async (req, reply) => { if (papel(req) !== 'admin') return reply.code(403).send({ erro: 'Somente a administração.', codigo: 'permissao' }); };
  const falha = (reply, e) => reply.code(e.status === 409 ? 409 : e.status === 404 ? 404 : 502).send({ erro: e.message });

  app.get('/api/admin/mp-point/terminais', { preHandler: soAdmin }, async (req, reply) => {
    try {
      const j = await mpPoint.chamar('GET', '/terminals/v1/list?limit=50&offset=0');
      return { terminais: (j.data?.terminals || []).map((t) => ({ id: t.id, modo: t.operating_mode, loja: t.store_id, caixa: t.pos_id })), escolhido: store.config().mpPoint || {} };
    } catch (e) { return falha(reply, e); }
  });
  app.post('/api/admin/mp-point', { preHandler: soAdmin }, async (req, reply) => {
    const terminalId = String(req.body?.terminalId || '').trim();
    if (terminalId && !/^[A-Za-z0-9_-]{4,80}$/.test(terminalId)) return reply.code(400).send({ erro: 'Maquininha inválida.' });
    try {
      if (terminalId && req.body?.pdv) await mpPoint.chamar('PATCH', '/terminals/v1/setup', { terminals: [{ id: terminalId, operating_mode: 'PDV' }] });
    } catch (e) { return falha(reply, e); }
    await store.gravar('config', 'clinica', (a) => ({ ...(a || {}), mpPoint: { terminalId, nome: String(req.body?.nome || '').slice(0, 60) } }), { usuario: req.usuario, ip: req.ip, acao: 'configurou a maquininha' });
    return { ok: true };
  });

  // Manda a parcela para a maquininha.
  app.post('/api/pagamentos/:id/maquininha', async (req, reply) => {
    if (!podeEscrever('pagamentos', papel(req), store.config())) return reply.code(403).send({ erro: 'Seu perfil não pode cobrar.', codigo: 'permissao' });
    const { id } = req.params;
    if (!idValido(id)) return reply.code(400).send({ erro: 'Parcela inválida.' });
    const terminal = store.config().mpPoint?.terminalId;
    if (!terminal) return reply.code(409).send({ erro: 'Escolha a maquininha em Configurações > Integrações > Mercado Pago.' });
    const p = await store.obter('pagamentos', id);
    if (!p) return reply.code(404).send({ erro: 'Parcela não encontrada.' });
    if (p.status !== 'pendente') return reply.code(409).send({ erro: 'Esta parcela não está em aberto.' });
    const valor = Math.round(Number(req.body?.valor || p.valor) * 100) / 100;
    if (!(valor >= 1)) return reply.code(400).send({ erro: 'Valor inválido.' });
    const tipo = TIPOS.includes(req.body?.tipo) ? req.body.tipo : '';
    const parcelas = Math.max(1, Math.min(12, Number(req.body?.parcelas) || 1));
    const ref = `pg_${id}_${Date.now().toString(36)}`.slice(0, 64);
    const corpo = {
      type: 'point', external_reference: ref, expiration_time: 'PT15M',
      description: String(store.config().nome || 'Soft Laser').slice(0, 60),
      transactions: { payments: [{ amount: valor.toFixed(2) }] },
      config: {
        point: { terminal_id: terminal, print_on_terminal: 'seller_ticket' },
        ...(tipo ? { payment_method: { default_type: tipo, ...(tipo === 'credit_card' && parcelas > 1 ? { default_installments: parcelas, installments_cost: 'buyer' } : {}) } } : {}),
      },
    };
    try {
      const o = await mpPoint.chamar('POST', '/v1/orders', corpo);
      await store.gravar('pagamentos', id, (a) => ({ ...a, pointOrdem: String(o.id), point: { ordemId: String(o.id), status: o.status, ref, valor, em: new Date().toISOString(), por: req.usuario.nome } }), { usuario: req.usuario, ip: req.ip, acao: 'enviou para a maquininha' });
      return { ok: true, ordemId: o.id, status: o.status };
    } catch (e) { return falha(reply, e); }
  });

  // Situação da cobrança na maquininha (a tela consulta enquanto a janela está aberta).
  app.get('/api/pagamentos/:id/maquininha', async (req, reply) => {
    if (!podeEscrever('pagamentos', papel(req), store.config())) return reply.code(403).send({ erro: 'Sem permissão.', codigo: 'permissao' });
    if (!idValido(req.params.id)) return reply.code(400).send({ erro: 'Parcela inválida.' });
    const p = await store.obter('pagamentos', req.params.id);
    if (!p?.pointOrdem) return reply.code(404).send({ erro: 'Nenhuma cobrança na maquininha.' });
    try {
      const r = await mpPoint.processarOrdem(p.pointOrdem);
      const atual = await store.obter('pagamentos', req.params.id);
      return { ok: true, status: atual.point?.status, pago: atual.status === 'pago' || atual.status === 'validado', ...r };
    } catch (e) { return falha(reply, e); }
  });

  app.post('/api/pagamentos/:id/maquininha/cancelar', async (req, reply) => {
    if (!podeEscrever('pagamentos', papel(req), store.config())) return reply.code(403).send({ erro: 'Sem permissão.', codigo: 'permissao' });
    if (!idValido(req.params.id)) return reply.code(400).send({ erro: 'Parcela inválida.' });
    const p = await store.obter('pagamentos', req.params.id);
    if (!p?.pointOrdem) return reply.code(404).send({ erro: 'Nenhuma cobrança na maquininha.' });
    try {
      await mpPoint.chamar('POST', `/v1/orders/${encodeURIComponent(p.pointOrdem)}/cancel`, null, { 'x-allow-cancelable-status': 'at_terminal' });
      await mpPoint.processarOrdem(p.pointOrdem);
      return { ok: true };
    } catch (e) { return falha(reply, e); }
  });
}
