// Rotas do Mercado Pago: credenciais (administração), cobrar uma parcela, cobrança recorrente
// de uma venda, conferência manual e aviso automático de pagamento (webhook).
import { criarMP, avisoAutentico, avisoFormatoAntigo, motivoRecusa, rotulo, urlAviso, pagador, ErroMP } from '../mercadopago.js';
import { podeEscrever, papelDoUsuario } from '../permissions.js';
import { idValido } from '../store.js';
import { urlBase } from './integracoes.js';

const FORMA_MP = { pix: 'pix', bank_transfer: 'pix', ticket: 'boleto', credit_card: 'credito', debit_card: 'debito', account_money: 'pix', prepaid_card: 'debito' };
const hojeLocal = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
const dia = (iso) => (iso ? new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }) : hojeLocal());
const arred = (n) => Math.round(Number(n || 0) * 100) / 100;

export default async function rotasMercadoPago(app, ctx) {
  const { db, cfg, store, segredos } = ctx;
  const mp = async () => {
    const token = await segredos.ler('mp_token');
    if (!token) throw Object.assign(new ErroMP('O Mercado Pago ainda não está ligado. A administração cola o Access Token em Configurações > Integrações.'), { codigo: 'mp_desligado' });
    return criarMP({ token, base: cfg.mpBase });
  };
  // Conta de teste do Mercado Pago: o pagador não pode ser uma pessoa real (e-mail/CPF da cliente),
  // senão o checkout recusa com "uma das partes é de teste". Guardado por token.
  const testeCache = new Map();
  const ehContaTeste = async (api) => {
    const token = await segredos.ler('mp_token');
    if (!testeCache.has(token)) {
      try { const u = await api.eu(); testeCache.set(token, /^TEST/i.test(u.nickname || '') || (u.tags || []).includes('test_user')); }
      catch { return false; }
    }
    return testeCache.get(token);
  };
  const responderErro = (reply, e) => {
    if (e instanceof ErroMP) return reply.code(e.codigo === 'mp_desligado' ? 409 : 502).send({ erro: e.message });
    throw e;
  };
  const papel = (req) => papelDoUsuario(req.usuario, store.config());
  const soAdmin = async (req, reply) => {
    if (papel(req) !== 'admin') return reply.code(403).send({ erro: 'Somente a administração pode fazer isso.', codigo: 'permissao' });
  };
  const contaGateway = () => {
    const cs = store.config().contas || [];
    return (cs.find((c) => c.tipo === 'gateway') || cs.find((c) => c.tipo === 'banco') || cs[0])?.id || '';
  };
  // Endereço para cadastrar no painel do Mercado Pago (o das cobranças é urlAviso).
  const avisoUrl = (req) => `${urlBase(req, cfg)}/api/webhooks/mercadopago`;
  // O Mercado Pago só aceita avisos para endereços públicos com https.
  const avisoAceito = (url) => url.startsWith('https://');

  // ---------- Baixa de um pagamento aprovado ----------
  async function darBaixa(pagamentoId, pay, origem) {
    let aplicado = false;
    await store.gravar('pagamentos', pagamentoId, (p) => {
      if (!p || p.status === 'pago' || p.status === 'validado' || p.status === 'cancelado') return p;
      const recebido = arred(pay.transaction_amount);
      // Pagamento menor que a parcela (ou em outra moeda) não dá baixa: fica marcado para a equipe conferir.
      if ((pay.currency_id && pay.currency_id !== 'BRL') || recebido + 0.01 < arred(p.valor)) {
        if (p.divergenciaGateway?.cobrancaId === String(pay.id)) return p;
        return { ...p, divergenciaGateway: { provedor: 'mercadopago', cobrancaId: String(pay.id), valor: recebido, moeda: pay.currency_id || '', em: new Date().toISOString() } };
      }
      aplicado = true;
      const liquido = pay.transaction_details?.net_received_amount;
      const forma = p.formaPrevista === 'recorrente' && pay.payment_type_id === 'credit_card' ? 'recorrente' : (FORMA_MP[pay.payment_type_id] || p.forma || p.formaPrevista || 'pix');
      return {
        ...p,
        // Aprovado conferido na API do Mercado Pago (não só o aviso): já entra como validado, sem conferência manual.
        status: 'validado',
        pagoEm: dia(pay.date_approved),
        validadoEm: dia(pay.date_approved),
        validadoPor: 'Mercado Pago (automático)',
        forma,
        formaPrevista: p.formaPrevista || p.forma || '',
        contaId: p.contaId || contaGateway(),
        ...(Math.abs(recebido - (+p.valor || 0)) > 0.01 ? { valorRecebidoGateway: recebido } : {}),
        ...(liquido != null ? { valorLiquido: arred(liquido), taxaGateway: arred(recebido - liquido) } : {}),
        baixaAutomatica: { provedor: 'mercadopago', em: new Date().toISOString(), cobrancaId: String(pay.id), origem },
      };
    }, { usuario: { id: null, nome: 'Mercado Pago' }, acao: 'baixa automática' });
    return aplicado;
  }

  async function jaBaixado(payId) {
    const { rows } = await db.query("select id from docs where col = 'pagamentos' and data->'baixaAutomatica'->>'cobrancaId' = $1 limit 1", [String(payId)]);
    return rows[0]?.id || null;
  }

  // Pagamento de cobrança recorrente: cai na parcela em aberto mais antiga da venda.
  async function baixaRecorrente(vendaId, pay, origem) {
    if (await jaBaixado(pay.id)) return { resultado: 'já registrado' };
    const { rows } = await db.query(
      "select id from docs where col = 'pagamentos' and data->>'vendaId' = $1 and data->>'status' = 'pendente' order by data->>'vencimento', id limit 1",
      [vendaId],
    );
    if (!rows[0]) return { resultado: `venda ${vendaId} sem parcela em aberto` };
    await darBaixa(rows[0].id, pay, origem);
    return { resultado: `baixa na parcela ${rows[0].id}`, pagamentoId: rows[0].id };
  }

  // Analisa um pagamento do Mercado Pago e aplica no CRM.
  async function processarPagamento(pay, origem) {
    if (pay.status !== 'approved') return { resultado: `ignorado (situação "${pay.status}")` };
    const ref = String(pay.external_reference || '');
    if (ref.startsWith('site:')) return ctx.site.confirmar(ref.slice(5), pay, origem);
    if (ref.startsWith('venda:')) return baixaRecorrente(ref.slice(6), pay, origem);
    if (ref.startsWith('pag:') || idValido(ref)) {
      const id = ref.replace(/^pag:/, '');
      if (!(await store.obter('pagamentos', id))) return { resultado: `parcela ${id} não encontrada` };
      const ok = await darBaixa(id, pay, origem);
      return { resultado: ok ? `baixa na parcela ${id}` : `parcela ${id} já estava paga`, pagamentoId: id };
    }
    const pre = pay.metadata?.preapproval_id || pay.point_of_interaction?.transaction_data?.subscription_id;
    if (pre) {
      const { rows } = await db.query("select id from docs where col = 'vendas' and data->'recorrente'->>'id' = $1 limit 1", [String(pre)]);
      if (rows[0]) return baixaRecorrente(rows[0].id, pay, origem);
    }
    return { resultado: `referência desconhecida "${ref}"` };
  }

  const registrarEvento = (valido, resultado, payload, headers) => db.query(
    'insert into webhook_eventos (provedor, valido, resultado, payload, headers) values ($1,$2,$3,$4::jsonb,$5::jsonb)',
    ['mercadopago', valido, String(resultado).slice(0, 300), JSON.stringify(payload ?? null), JSON.stringify(headers ?? null)],
  );

  // ---------- Aviso automático (webhook) ----------
  // O aviso só diz "o pagamento X mudou". O sistema sempre consulta o Mercado Pago para saber
  // a situação real, então um aviso falso não consegue dar baixa em nada.
  app.post('/api/webhooks/mercadopago', { config: { rateLimit: { max: 300, timeWindow: '1 minute' } } }, async (req, reply) => {
    const q = req.query || {};
    const b = req.body || {};
    const tipo = String(b.type || q.type || q.topic || b.topic || '');
    const id = String(b.data?.id || q['data.id'] || q.id || '');
    const cab = { 'x-request-id': req.headers['x-request-id'], 'user-agent': req.headers['user-agent'] };
    const segredo = await segredos.ler('mp_webhook_segredo');
    // O manifesto da assinatura usa só o data.id da URL; quando ele não vem na URL (ex.: teste do painel), fica de fora.
    if (segredo && !avisoAutentico(segredo, req.headers, q['data.id'])) {
      // Formato antigo: não dá para saber se é verdadeiro, então não consulta nem baixa nada. Responde 200
      // porque com 401 o Mercado Pago repete o mesmo aviso por dias. O pagamento entra pelo aviso assinado
      // ou pela conferência periódica. Guarda só o resumo, já que qualquer pessoa pode chamar este endereço.
      if (avisoFormatoAntigo(q, b)) {
        const topico = rotulo(q.topic || b.topic);
        await registrarEvento(false, `ignorado, sem problema: formato antigo do Mercado Pago, que não dá para conferir. Os pagamentos entram pelo aviso assinado ou pela consulta automática (aviso de ${topico})`, { formato: 'ipn', topico, id: q.id ? rotulo(q.id) : '' }, cab);
        return { ok: true, ignorado: true };
      }
      await registrarEvento(false, motivoRecusa(req.headers, q['data.id'], tipo), b, cab);
      return reply.code(401).send({ erro: 'Assinatura inválida.' });
    }
    if (!id || !/^[A-Za-z0-9_-]{1,64}$/.test(id)) { await registrarEvento(true, `ignorado (${tipo || 'sem tipo'})`, b, cab); return { ok: true }; }
    try {
      const api = await mp();
      let r;
      if (tipo === 'payment') r = await processarPagamento(await api.pagamento(id), 'aviso');
      else if (tipo === 'subscription_authorized_payment') {
        const ap = await api.pagamentoAutorizado(id);
        const { rows } = await db.query("select id from docs where col = 'vendas' and data->'recorrente'->>'id' = $1 limit 1", [String(ap.preapproval_id)]);
        if (ap.payment?.id && rows[0]) r = await processarPagamento({ ...(await api.pagamento(ap.payment.id)), external_reference: `venda:${rows[0].id}` }, 'aviso');
        else r = { resultado: 'cobrança recorrente sem pagamento aprovado ou venda não encontrada' };
      } else if (tipo === 'subscription_preapproval' || tipo === 'preapproval') {
        const a = await api.assinatura(id);
        const { rows } = await db.query("select id from docs where col = 'vendas' and data->'recorrente'->>'id' = $1 limit 1", [String(a.id)]);
        if (rows[0]) {
          await store.gravar('vendas', rows[0].id, (v) => ({ ...v, recorrente: { ...(v.recorrente || {}), status: a.status, atualizadoEm: new Date().toISOString() } }),
            { usuario: { id: null, nome: 'Mercado Pago' }, acao: `cobrança recorrente: ${a.status}` });
        }
        r = { resultado: `assinatura ${a.status}` };
      } else if (tipo === 'order' && ctx.mpPoint) r = await ctx.mpPoint.processarOrdem(id); // maquininha Point
      else r = { resultado: `ignorado (${tipo || 'sem tipo'})` };
      await registrarEvento(true, r.resultado, b, cab);
      return { ok: true, ...r };
    } catch (e) {
      // Aviso de um pagamento que não existe nesta conta (ex.: "Simular notificação" do painel do MP,
      // que manda um id fictício): responde 200 para o teste aparecer como entregue, sem dar baixa em nada.
      if (e instanceof ErroMP && e.status === 404) {
        await registrarEvento(true, `aviso recebido; pagamento ${id} não existe nesta conta (teste do painel?)`, b, cab);
        return { ok: true, resultado: 'pagamento não encontrado nesta conta' };
      }
      await registrarEvento(true, `erro: ${e.message}`, b, cab);
      // 500 faz o Mercado Pago tentar de novo mais tarde.
      return reply.code(500).send({ erro: 'Falha ao consultar o Mercado Pago.' });
    }
  });

  // O que está ligado (para as telas mostrarem só os botões que funcionam).
  app.get('/api/integracoes/ativas', async () => ({
    mercadopago: !!(await segredos.ler('mp_token')),
    nfse: !!(await segredos.ler('nfse_pfx')),
  }));

  // ---------- Credenciais (administração) ----------
  app.get('/api/admin/mercadopago', { preHandler: soAdmin }, async (req) => ({
    token: await segredos.resumo('mp_token'),
    webhookSegredo: await segredos.resumo('mp_webhook_segredo'),
    avisoUrl: avisoUrl(req),
    avisoAceito: avisoAceito(avisoUrl(req)),
  }));

  app.put('/api/admin/mercadopago', { preHandler: soAdmin }, async (req, reply) => {
    const { token, webhookSegredo } = req.body || {};
    if (token !== undefined) {
      const t = String(token || '').trim();
      if (t && !/^(APP_USR|TEST)-[A-Za-z0-9-]{20,}$/.test(t)) return reply.code(400).send({ erro: 'Esse não parece um Access Token do Mercado Pago (começa com APP_USR- ou TEST-).' });
      if (t) {
        try { await criarMP({ token: t, base: cfg.mpBase }).eu(); } catch (e) { return responderErro(reply, e); }
      }
      await segredos.gravar('mp_token', t, req.usuario);
      testeCache.clear();
    }
    if (webhookSegredo !== undefined) await segredos.gravar('mp_webhook_segredo', String(webhookSegredo || '').trim(), req.usuario);
    await store.registrar({ usuario: req.usuario, acao: 'alterou as credenciais do Mercado Pago', ip: req.ip });
    return { ok: true };
  });

  app.post('/api/admin/mercadopago/testar', { preHandler: soAdmin }, async (req, reply) => {
    try {
      const u = await (await mp()).eu();
      return { ok: true, conta: u.nickname || u.email || String(u.id), teste: /^TEST/i.test(u.nickname || '') || (u.tags || []).includes('test_user') };
    } catch (e) { return responderErro(reply, e); }
  });

  // ---------- Cobrar uma parcela: link (Pix/boleto/cartão) ou Pix copia e cola ----------
  const podeCobrar = (req) => podeEscrever('pagamentos', papel(req), store.config());

  // Gera o link (Pix/boleto/cartão) ou o Pix copia e cola de uma parcela. Usado pela tela e pelo robô do WhatsApp.
  // Erros de regra voltam como { erro, status }; falha do Mercado Pago lança ErroMP.
  async function gerarCobranca(id, tipo, { usuario, ip, aviso }) {
    if (!idValido(id)) return { erro: 'Parcela inválida.', status: 400 };
    const p = await store.obter('pagamentos', id);
    if (!p) return { erro: 'Parcela não encontrada.', status: 404 };
    if (p.status !== 'pendente') return { erro: 'Esta parcela não está em aberto.', status: 409 };
    if (p.canal && p.canal !== 'mercadopago') return { erro: 'Esta parcela é cobrada por outro canal (baixa manual). Para cobrar pelo Mercado Pago, mude o canal em Editar.', status: 409 };
    const valor = arred(p.valor);
    if (!(valor >= 1)) return { erro: 'Valor da parcela inválido.', status: 400 };
    const cliente = (p.clienteId && await store.obter('clientes', p.clienteId)) || {};
    const clinica = store.config().nome || 'Soft Laser';
    const descricao = `${clinica} - ${p.parcela || p.descricao || 'Pagamento'}`.slice(0, 120);
    const api = await mp();
    const teste = await ehContaTeste(api);
    let cobranca;
    if (tipo === 'pix') {
      const pg = teste ? { email: `test_user_${Date.now()}@testuser.com` } : pagador(cliente);
      if (!pg.email) return { erro: 'Para gerar Pix direto, o Mercado Pago exige o e-mail da cliente. Cadastre o e-mail na ficha ou use o link de pagamento.', status: 400 };
      const expira = new Date(Date.now() + 3 * 24 * 3600e3);
      const r = await api.criarPagamento({
        transaction_amount: valor, description: descricao, payment_method_id: 'pix', payer: pg,
        external_reference: `pag:${id}`, date_of_expiration: expira.toISOString().replace('Z', '-00:00'),
        ...(avisoAceito(aviso) ? { notification_url: aviso } : {}),
      }, `pix-${id}-${Date.now()}`);
      const t = r.point_of_interaction?.transaction_data || {};
      cobranca = { provedor: 'mercadopago', tipo: 'pix', id: String(r.id), url: t.ticket_url || '', pixCopiaCola: t.qr_code || '', qr: t.qr_code_base64 || '', criadaEm: new Date().toISOString(), expiraEm: expira.toISOString() };
    } else {
      const pg = teste ? {} : pagador(cliente);
      const r = await api.criarPreferencia({
        items: [{ id, title: descricao, quantity: 1, unit_price: valor, currency_id: 'BRL' }],
        external_reference: `pag:${id}`,
        ...(teste ? {} : { payer: { name: pg.first_name, surname: pg.last_name, ...(pg.email ? { email: pg.email } : {}), ...(pg.identification ? { identification: pg.identification } : {}) } }),
        statement_descriptor: clinica.replace(/[^A-Za-z0-9 ]/g, '').slice(0, 13) || undefined,
        ...(avisoAceito(aviso) ? { notification_url: aviso } : {}),
        expires: true, expiration_date_to: new Date(Date.now() + 15 * 24 * 3600e3).toISOString().replace('Z', '-00:00'),
      });
      cobranca = { provedor: 'mercadopago', tipo: 'link', id: String(r.id), url: r.init_point, criadaEm: new Date().toISOString() };
    }
    await store.gravar('pagamentos', id, (a) => ({ ...a, cobranca }), { usuario, ip, acao: tipo === 'pix' ? 'gerou Pix no Mercado Pago' : 'gerou link de pagamento no Mercado Pago' });
    return { cobranca, avisoAutomatico: avisoAceito(aviso) };
  }
  ctx.mp = { gerarCobranca: (id, tipo, o = {}) => gerarCobranca(id, tipo, { aviso: cfg.publicUrl ? urlAviso(cfg.publicUrl) : '', ...o }) };

  app.post('/api/pagamentos/:id/cobrar', async (req, reply) => {
    if (!podeCobrar(req)) return reply.code(403).send({ erro: 'Seu perfil não pode gerar cobranças.', codigo: 'permissao' });
    try {
      const r = await gerarCobranca(req.params.id, req.body?.tipo === 'pix' ? 'pix' : 'link', { usuario: req.usuario, ip: req.ip, aviso: urlAviso(urlBase(req, cfg)) });
      if (r.erro) return reply.code(r.status).send({ erro: r.erro });
      return { ok: true, ...r };
    } catch (e) { return responderErro(reply, e); }
  });

  // Conferência manual (útil quando o sistema roda no PC e o aviso automático não chega).
  async function conferirParcela(id) {
    const api = await mp();
    const r = await api.buscarPorReferencia(`pag:${id}`);
    const aprovado = (r.results || []).find((x) => x.status === 'approved');
    if (!aprovado) return { pago: false, situacao: r.results?.[0]?.status || 'sem pagamento' };
    const res = await processarPagamento(aprovado, 'conferência');
    return { pago: true, ...res };
  }

  app.post('/api/pagamentos/:id/conferir', async (req, reply) => {
    if (!podeCobrar(req)) return reply.code(403).send({ erro: 'Seu perfil não pode conferir cobranças.', codigo: 'permissao' });
    if (!idValido(req.params.id)) return reply.code(400).send({ erro: 'Parcela inválida.' });
    try { return { ok: true, ...(await conferirParcela(req.params.id)) }; } catch (e) { return responderErro(reply, e); }
  });

  // ---------- Cobrança recorrente no cartão (assinatura mensal) ----------
  app.post('/api/vendas/:id/recorrente', async (req, reply) => {
    if (!podeCobrar(req)) return reply.code(403).send({ erro: 'Seu perfil não pode gerar cobranças.', codigo: 'permissao' });
    const id = req.params.id;
    if (!idValido(id)) return reply.code(400).send({ erro: 'Venda inválida.' });
    const v = await store.obter('vendas', id);
    if (!v) return reply.code(404).send({ erro: 'Venda não encontrada.' });
    if (v.canal && v.canal !== 'mercadopago') return reply.code(409).send({ erro: 'Esta venda foi fechada em outro canal de pagamento (baixa manual).' });
    if (v.recorrente?.id && ['pending', 'authorized'].includes(v.recorrente.status)) return reply.code(409).send({ erro: 'Esta venda já tem cobrança recorrente. Cancele a atual para gerar outra.' });
    const { rows } = await db.query(
      "select data from docs where col = 'pagamentos' and data->>'vendaId' = $1 and data->>'status' = 'pendente' and coalesce(data->>'canal', 'mercadopago') = 'mercadopago' order by data->>'vencimento'",
      [id],
    );
    if (!rows.length) return reply.code(409).send({ erro: 'A venda não tem parcelas em aberto.' });
    const valor = arred(rows[0].data.valor);
    const cliente = (v.clienteId && await store.obter('clientes', v.clienteId)) || {};
    const email = String(req.body?.email || cliente.email || '').trim();
    if (!/^\S+@\S+\.\S+$/.test(email)) return reply.code(400).send({ erro: 'A cobrança recorrente precisa do e-mail da cliente (o mesmo da conta Mercado Pago dela, se tiver).' });
    const inicio = new Date(`${rows[0].data.vencimento || hojeLocal()}T12:00:00-03:00`);
    if (inicio < new Date()) inicio.setTime(Date.now() + 10 * 60e3);
    const fim = new Date(inicio); fim.setMonth(fim.getMonth() + rows.length - 1); fim.setDate(fim.getDate() + 5);
    const clinica = store.config().nome || 'Soft Laser';
    try {
      const a = await (await mp()).criarAssinatura({
        reason: `${clinica} - pacote em ${rows.length}x`.slice(0, 120),
        external_reference: `venda:${id}`,
        payer_email: email,
        back_url: urlBase(req, cfg).startsWith('https://') ? urlBase(req, cfg) : 'https://www.mercadopago.com.br',
        auto_recurring: { frequency: 1, frequency_type: 'months', start_date: inicio.toISOString(), end_date: fim.toISOString(), transaction_amount: valor, currency_id: 'BRL' },
        status: 'pending',
      });
      const recorrente = { provedor: 'mercadopago', id: String(a.id), url: a.init_point, status: a.status || 'pending', valor, parcelas: rows.length, criadaEm: new Date().toISOString() };
      await store.gravar('vendas', id, (x) => ({ ...x, recorrente }), { usuario: req.usuario, ip: req.ip, acao: 'gerou cobrança recorrente no Mercado Pago' });
      return { ok: true, recorrente };
    } catch (e) { return responderErro(reply, e); }
  });

  app.post('/api/vendas/:id/recorrente/cancelar', async (req, reply) => {
    if (!podeCobrar(req)) return reply.code(403).send({ erro: 'Seu perfil não pode alterar cobranças.', codigo: 'permissao' });
    if (!idValido(req.params.id)) return reply.code(400).send({ erro: 'Venda inválida.' });
    const v = await store.obter('vendas', req.params.id);
    if (!v?.recorrente?.id) return reply.code(404).send({ erro: 'Esta venda não tem cobrança recorrente.' });
    try {
      await (await mp()).cancelarAssinatura(v.recorrente.id);
      await store.gravar('vendas', req.params.id, (x) => ({ ...x, recorrente: { ...x.recorrente, status: 'cancelled', canceladaEm: new Date().toISOString() } }),
        { usuario: req.usuario, ip: req.ip, acao: 'cancelou a cobrança recorrente no Mercado Pago' });
      return { ok: true };
    } catch (e) { return responderErro(reply, e); }
  });

  // ---------- Conferência automática a cada 10 minutos ----------
  // Garante a baixa mesmo sem o aviso automático (sistema no PC, internet instável, aviso perdido).
  async function conferirTudo() {
    const falhas = new Map(); // o que falhar é tentado de novo na próxima rodada; o vigia avisa se continuar
    if (await segredos.ler('mp_token')) {
      // Consulta de teste: mostra se o Mercado Pago responde mesmo sem cobrança em aberto. Sem resposta, nem tenta as parcelas.
      try { await (await mp()).buscarPorReferencia('conferencia-automatica'); } catch (e) { falhas.set('mercadopago', e); }
      const { rows } = falhas.size ? { rows: [] } : await db.query(
        `select id from docs where col = 'pagamentos' and data->>'status' = 'pendente'
           and data->'cobranca'->>'provedor' = 'mercadopago' and (data->'cobranca'->>'criadaEm')::timestamptz > now() - interval '45 days'
         limit 200`,
      );
      for (const r of rows) {
        try { await conferirParcela(r.id); } catch (e) { falhas.set(r.id, e); }
      }
    }
    await ctx.vigiaMP.fimDaRodada('parcelas', falhas);
  }
  ctx.mp.conferirTudo = conferirTudo;
  if (cfg.dataDir !== 'memory://') {
    const t = setInterval(() => conferirTudo().catch((e) => console.error('conferência do Mercado Pago', e?.message || e)), 10 * 60e3);
    t.unref?.();
    app.addHook('onClose', async () => clearInterval(t));
  }
}
