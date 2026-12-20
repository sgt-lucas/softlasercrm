// Integrações: assinatura de contrato por link, busca de CEP e baixa automática de pagamentos.
import os from 'node:os';
import crypto from 'node:crypto';
import { token, sha256 } from '../seguranca.js';
import { podeEscrever, papelDoUsuario } from '../permissions.js';
import { idValido } from '../store.js';
import { lerSelfie, gravarSelfie } from './contratosArquivos.js';

// No PC, "localhost" só abre no próprio PC. Para o celular da cliente na mesma rede Wi-Fi,
// troca pelo endereço do PC na rede local.
function enderecoLocal() {
  for (const lista of Object.values(os.networkInterfaces())) {
    for (const i of lista || []) {
      if (i.family === 'IPv4' && !i.internal && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(i.address)) return i.address;
    }
  }
  return null;
}

export function urlBase(req, cfg) {
  if (cfg.publicUrl) return cfg.publicUrl;
  const host = String(req.headers.host || 'localhost');
  const [nome, porta] = host.split(':');
  if (['localhost', '127.0.0.1', '::1'].includes(nome)) {
    const ip = enderecoLocal();
    if (ip) return `${req.protocol}://${ip}${porta ? ':' + porta : ''}`;
  }
  return `${req.protocol}://${host}`;
}

const STATUS_PAGO = new Set(['paid', 'pago', 'approved', 'aprovado', 'confirmed', 'confirmado', 'received', 'recebido', 'settled', 'liquidado', 'completed', 'concluido', 'succeeded', 'captured']);

// Procura um campo em vários nomes possíveis, inclusive dentro de objetos (data.x, payment.x…).
function achar(obj, nomes, prof = 0) {
  if (!obj || typeof obj !== 'object' || prof > 3) return undefined;
  for (const n of nomes) if (obj[n] != null && typeof obj[n] !== 'object') return obj[n];
  for (const v of Object.values(obj)) {
    if (v && typeof v === 'object') {
      const r = achar(v, nomes, prof + 1);
      if (r !== undefined) return r;
    }
  }
  return undefined;
}

// O link guarda contrato e termo de ciência num texto só (o código de conferência cobre os dois);
// a separação abaixo nunca aparece para a cliente.
export const SEP_TERMO = '\n\n\u241ETERMO-DE-CIENCIA\u241E\n\n';
export const juntarTextos = (texto, termo) => (termo ? texto + SEP_TERMO + termo : texto);
export function separarTextos(t) {
  const i = String(t || '').indexOf(SEP_TERMO);
  return i < 0 ? { texto: String(t || ''), termo: '' } : { texto: t.slice(0, i), termo: t.slice(i + SEP_TERMO.length) };
}

export default async function rotasIntegracoes(app, { db, cfg, store }) {
  // ---------- Assinatura de contrato por link ----------
  // A recepção gera o link no sistema e envia por WhatsApp; a cliente lê e assina no celular.
  app.post('/api/contratos/link', async (req, reply) => {
    const { col, id, texto, termo } = req.body || {};
    if (!['vendas', 'pacotes'].includes(col) || !idValido(id)) return reply.code(400).send({ erro: 'Venda inválida.' });
    if (!podeEscrever(col, papelDoUsuario(req.usuario, store.config()), store.config())) {
      return reply.code(403).send({ erro: 'Seu perfil não pode enviar contratos.', codigo: 'permissao' });
    }
    const doc = await store.obter(col, id);
    if (!doc) return reply.code(404).send({ erro: 'Venda não encontrada.' });
    if (doc.contrato?.status === 'assinado') return reply.code(409).send({ erro: 'Este contrato já está assinado.' });
    const t1 = String(texto || '').trim();
    const t2 = String(termo || '').trim();
    if (t1.length < 50 || t1.length > 50000) return reply.code(400).send({ erro: 'Texto do contrato inválido.' });
    if (t2.length > 30000 || t1.includes(SEP_TERMO.trim()) || t2.includes(SEP_TERMO.trim())) return reply.code(400).send({ erro: 'Texto do termo de ciência inválido.' });
    const t = juntarTextos(t1, t2);
    const tk = token(24);
    const expira = new Date(Date.now() + 7 * 24 * 3600e3);
    await db.query(
      'insert into links_assinatura (token_hash, col, doc_id, texto, texto_hash, criado_por, expira_em) values ($1,$2,$3,$4,$5,$6,$7)',
      [sha256(tk), col, id, t, sha256(t), req.usuario.id, expira],
    );
    await store.gravar(col, id, (antigo) => ({ ...antigo, contrato: { ...(antigo.contrato || {}), linkEnviadoEm: new Date().toISOString() } }),
      { usuario: req.usuario, ip: req.ip, acao: 'gerou link de assinatura' });
    return { ok: true, url: `${urlBase(req, cfg)}/assinar/${tk}`, expiraEm: expira };
  });

  async function linkValido(tk) {
    const { rows } = await db.query('select * from links_assinatura where token_hash = $1', [sha256(tk)]);
    const l = rows[0];
    if (!l) return { erro: 'Link inválido.', code: 404 };
    if (l.usado_em) return { erro: 'Este contrato já foi assinado. Obrigado!', code: 410, assinado: true };
    if (new Date(l.expira_em) < new Date()) return { erro: 'Este link expirou. Peça um novo à clínica.', code: 410 };
    return { l };
  }

  const limitePublico = { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } };

  app.get('/api/publico/contrato/:token', limitePublico, async (req, reply) => {
    const r = await linkValido(req.params.token);
    if (r.erro) return reply.code(r.code).send({ erro: r.erro, assinado: !!r.assinado });
    const doc = await store.obter(r.l.col, r.l.doc_id);
    if (!doc) return reply.code(404).send({ erro: 'Contrato não encontrado.' });
    const cliente = doc.clienteId ? await store.obter('clientes', doc.clienteId) : null;
    const idade = cliente?.nasc ? Math.floor((Date.now() - new Date(cliente.nasc).getTime()) / (365.25 * 864e5)) : null;
    const menor = idade != null && idade < 18 && cliente?.resp?.nome;
    return {
      clinica: store.config().nome || 'Soft Laser',
      ...separarTextos(r.l.texto),
      nome: menor ? cliente.resp.nome : (cliente?.nome || ''),
      menor: !!menor,
    };
  });

  app.post('/api/publico/contrato/:token', { ...limitePublico, bodyLimit: 2 * 1024 * 1024 }, async (req, reply) => {
    const r = await linkValido(req.params.token);
    if (r.erro) return reply.code(r.code).send({ erro: r.erro });
    const { nome, cpf, assinatura, aceite, aceiteTermo, selfie } = req.body || {};
    if (aceite !== true) return reply.code(400).send({ erro: 'Marque que leu e concorda com o contrato.' });
    const partes = separarTextos(r.l.texto);
    if (partes.termo && aceiteTermo !== true) return reply.code(400).send({ erro: 'Marque que está ciente do termo de ciência.' });
    if (String(nome || '').trim().length < 3) return reply.code(400).send({ erro: 'Informe seu nome completo.' });
    if (!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(String(assinatura || '')) || assinatura.length > 600000) {
      return reply.code(400).send({ erro: 'Faça sua assinatura no quadro.' });
    }
    const sf = lerSelfie(selfie);
    if (sf.erro) return reply.code(400).send({ erro: sf.erro });
    const { l } = r;
    const agora = new Date().toISOString();
    const usou = await db.query('update links_assinatura set usado_em = now() where token_hash = $1 and usado_em is null returning token_hash', [l.token_hash]);
    if (!usou.rows.length) return reply.code(410).send({ erro: 'Este contrato já foi assinado.' });
    await store.gravar(l.col, l.doc_id, (antigo) => {
      if (!antigo) throw Object.assign(new Error('sumiu'), { status: 404 });
      return {
        ...antigo,
        contrato: {
          ...(antigo.contrato || {}),
          status: 'assinado', assinadoEm: agora, via: 'link',
          nomeAssinante: String(nome).trim().slice(0, 200), cpfAssinante: String(cpf || '').trim().slice(0, 20),
          assinatura, selfie: true, texto: partes.texto, ...(partes.termo ? { termo: partes.termo } : {}), textoSha256: l.texto_hash,
          ip: req.ip, navegador: String(req.headers['user-agent'] || '').slice(0, 300),
        },
      };
    }, { usuario: { id: null, nome: `Cliente (link): ${String(nome).trim().slice(0, 80)}` }, ip: req.ip, acao: 'assinou o contrato pelo link' });
    const docAss = await store.obter(l.col, l.doc_id);
    await gravarSelfie(db, { col: l.col, id: l.doc_id, clienteId: docAss?.clienteId, b64: sf.b64, por: `Cliente (link): ${String(nome).trim().slice(0, 80)}` });
    // Termo de ciência assinado: marca o consentimento na ficha da cliente (aba Anamnese), se ainda não houver data.
    if (partes.termo) {
      const doc = await store.obter(l.col, l.doc_id);
      const cid = doc?.clienteId;
      const cli = cid ? await store.obter('clientes', cid) : null;
      if (cli && !cli.termoData) {
        await store.gravar('clientes', cid, (a) => (a ? { ...a, termoData: new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }) } : a),
          { usuario: { id: null, nome: 'Cliente (link)' }, ip: req.ip, acao: 'assinou o termo de ciência pelo link' });
      }
    }
    return { ok: true };
  });

  // ---------- Resumo da venda por link ----------
  // A cliente recebe um link (WhatsApp) com o que comprou, as sessões feitas e as parcelas. Só leitura,
  // sem CPF nem dados de saúde. Vale 60 dias; gerar de novo invalida o link anterior.
  app.post('/api/vendas/:id/resumo-link', async (req, reply) => {
    const id = req.params.id;
    if (!idValido(id)) return reply.code(400).send({ erro: 'Venda inválida.' });
    if (!podeEscrever('vendas', papelDoUsuario(req.usuario, store.config()), store.config())) {
      return reply.code(403).send({ erro: 'Seu perfil não pode enviar o resumo da venda.', codigo: 'permissao' });
    }
    const v = await store.obter('vendas', id);
    if (!v) return reply.code(404).send({ erro: 'Venda não encontrada.' });
    const tk = token(24);
    const expira = new Date(Date.now() + 60 * 24 * 3600e3).toISOString();
    await store.gravar('vendas', id, (a) => ({ ...a, resumoLink: { hash: sha256(tk), criadoEm: new Date().toISOString(), expiraEm: expira } }),
      { usuario: req.usuario, ip: req.ip, acao: 'gerou link do resumo da venda' });
    return { ok: true, url: `${urlBase(req, cfg)}/resumo/${tk}`, expiraEm: expira };
  });

  app.get('/api/publico/resumo/:token', limitePublico, async (req, reply) => {
    const tk = String(req.params.token || '');
    if (!/^[A-Za-z0-9_-]{16,80}$/.test(tk)) return reply.code(404).send({ erro: 'Link inválido.' });
    const { rows } = await db.query("select id, data from docs where col = 'vendas' and data->'resumoLink'->>'hash' = $1 limit 1", [sha256(tk)]);
    const v = rows[0]?.data;
    if (!v) return reply.code(404).send({ erro: 'Link inválido ou substituído por um mais novo. Peça o link atualizado à clínica.' });
    if (new Date(v.resumoLink.expiraEm) < new Date()) return reply.code(410).send({ erro: 'Este link expirou. Peça um novo à clínica.' });
    const cliente = v.clienteId ? await store.obter('clientes', v.clienteId) : null;
    const itens = [];
    // Vendas antigas (importadas) podem não ter a lista de itens: usa os pacotes ligados à venda.
    let lista = Array.isArray(v.itens) && v.itens.length ? v.itens : [];
    if (!lista.length) {
      const { rows: pk } = await db.query("select id, data from docs where col = 'pacotes' and data->>'vendaId' = $1", [rows[0].id]);
      lista = pk.map((x) => ({ pacoteId: x.id, nome: x.data.nome || 'Pacote', sessoes: x.data.sessoes }));
    }
    for (const it of lista) {
      const p = it.pacoteId ? await store.obter('pacotes', it.pacoteId) : null;
      const { rows: r } = await db.query("select count(*)::int as n from docs where col = 'agendamentos' and data->>'pacoteId' = $1 and data->>'status' = 'realizado'", [it.pacoteId || '-']);
      const { rows: nx } = await db.query("select data->>'data' as d, data->>'hora' as h from docs where col = 'agendamentos' and data->>'pacoteId' = $1 and data->>'status' in ('agendado','confirmado') and data->>'data' >= $2 order by 1, 2 limit 1",
        [it.pacoteId || '-', new Date().toISOString().slice(0, 10)]);
      const total = (+(p?.sessoes ?? it.sessoes) || 0) + (+p?.extras || 0);
      itens.push({ nome: it.nome, valor: +(it.valor ?? p?.valor) || 0, vendedorId: it.vendedorId || p?.vendedorId || '', sessoes: total, feitas: (r[0]?.n || 0) + (+p?.jaRealizadas || 0) + Object.values(p?.jaRealizadasArea || {}).reduce((t, n) => t + (+n || 0), 0), validade: p?.vitalicio ? '' : p?.validade || '', vitalicio: !!p?.vitalicio, cancelado: p?.status === 'cancelado', proxima: nx[0] ? `${nx[0].d} ${nx[0].h}` : '' });
    }
    const { rows: pg } = await db.query("select data from docs where col = 'pagamentos' and data->>'vendaId' = $1", [rows[0].id]);
    const parcelas = pg.map((x) => x.data).filter((x) => x.status !== 'cancelado')
      .map((x) => ({ parcela: x.parcela || 'única', vencimento: x.vencimento || '', valor: +x.valor || 0, forma: x.forma || '', pago: x.status === 'pago' || x.status === 'validado', pagoEm: x.pagoEm || '' }))
      .sort((a, b) => a.vencimento.localeCompare(b.vencimento));
    const conf = store.config();
    const profs = conf.profissionais || [];
    const vendedor = [...new Set(itens.map((i) => profs.find((x) => x.id === i.vendedorId)?.nome).filter(Boolean))].join(', ');
    itens.forEach((i) => delete i.vendedorId);
    const hoje = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
    // CPF só com os dígitos do meio: confirma para a cliente sem expor o documento inteiro num link.
    const cpfD = String(cliente?.cpf || '').replace(/\D/g, '');
    return {
      clinica: conf.nome || 'Soft Laser',
      telefone: conf.docTelefone || '',
      numero: String(v.numero || v.codigoAntigo || ''),
      unidade: conf.site?.razaoSocial || conf.nome || '',
      cnpj: conf.site?.cnpj || conf.docCnpj || conf.nfse?.cnpj || '',
      vendedor,
      // Nome com o sobrenome abreviado (Joana S.): o link pode ser encaminhado, então não expõe o nome inteiro.
      clienteNome: ((n) => (n.length > 1 ? `${n[0]} ${n[n.length - 1][0].toUpperCase()}.` : n[0] || ''))(String(cliente?.nomeSocial || cliente?.nome || '').trim().split(/\s+/)),
      cpf: cpfD.length === 11 ? `***.${cpfD.slice(3, 6)}.${cpfD.slice(6, 9)}-**` : '',
      emDia: !parcelas.some((x) => !x.pago && x.vencimento && x.vencimento < hoje),
      cliente: String(cliente?.nomeSocial || cliente?.nome || '').split(' ')[0],
      data: v.data || v.criadoEm || '', status: v.status === 'cancelada' ? 'cancelada' : 'ativa',
      subtotal: +v.subtotal || 0, desconto: +v.desconto || 0, total: +v.total || 0,
      contratoAssinado: v.contrato?.status === 'assinado',
      itens, parcelas,
    };
  });

  // ---------- Busca de endereço pelo CEP (ViaCEP) ----------
  app.get('/api/cep/:cep', async (req, reply) => {
    const cep = String(req.params.cep || '').replace(/\D/g, '');
    if (cep.length !== 8) return reply.code(400).send({ erro: 'CEP precisa ter 8 números.' });
    try {
      const r = await fetch(`https://viacep.com.br/ws/${cep}/json/`, { signal: AbortSignal.timeout(6000) });
      const j = await r.json();
      if (j.erro) return reply.code(404).send({ erro: 'CEP não encontrado.' });
      return { logradouro: j.logradouro || '', bairro: j.bairro || '', cidade: j.localidade || '', uf: j.uf || '' };
    } catch {
      return reply.code(502).send({ erro: 'Não foi possível consultar o CEP agora.' });
    }
  });

  // ---------- Baixa automática: webhooks PagoLivre e Afinz ----------
  // IMPORTANTE: formato genérico até recebermos a documentação oficial dos dois provedores.
  // Segurança: exige o segredo configurado (WEBHOOK_SECRET_PAGOLIVRE / WEBHOOK_SECRET_AFINZ),
  // enviado como assinatura HMAC-SHA256 do corpo (cabeçalho x-signature) ou como ?token= na URL.
  app.post('/api/webhooks/:provedor', { config: { rateLimit: { max: 120, timeWindow: '1 minute' } } }, async (req, reply) => {
    const provedor = String(req.params.provedor);
    if (!['pagolivre', 'afinz'].includes(provedor)) return reply.code(404).send({ erro: 'Provedor desconhecido.' });
    const segredo = cfg.webhookSecrets[provedor];
    const cabecalhos = { 'content-type': req.headers['content-type'], 'user-agent': req.headers['user-agent'] };
    // Tentativa inválida guarda só o resumo (sem o conteúdo enviado): qualquer pessoa pode chamar este endereço,
    // e guardar o corpo inteiro de cada tentativa enchia o banco aos poucos.
    const registrar = (valido, resultado) => db.query(
      'insert into webhook_eventos (provedor, valido, resultado, payload, headers) values ($1,$2,$3,$4::jsonb,$5::jsonb)',
      [provedor, valido, resultado, JSON.stringify(valido ? (req.body ?? null) : { tamanho: String(req.corpoBruto || '').length }), JSON.stringify(cabecalhos)],
    );
    if (!segredo) { await registrar(false, 'segredo não configurado'); return reply.code(503).send({ erro: 'Integração não configurada.' }); }
    const assinatura = String(req.headers['x-signature'] || req.headers['x-hub-signature-256'] || '').replace(/^sha256=/, '');
    const esperado = crypto.createHmac('sha256', segredo).update(req.corpoBruto || '').digest('hex');
    const igual = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
    const valido = (assinatura && igual(assinatura, esperado)) || igual(String(req.query?.token || ''), segredo);
    if (!valido) { await registrar(false, 'assinatura inválida'); return reply.code(401).send({ erro: 'Assinatura inválida.' }); }

    const b = req.body || {};
    const ref = achar(b, ['pagamentoId', 'external_reference', 'externalReference', 'external_id', 'externalId', 'reference', 'referencia', 'order_id', 'orderId']);
    const cobranca = achar(b, ['charge_id', 'chargeId', 'id_cobranca', 'transaction_id', 'transactionId', 'id']);
    const status = String(achar(b, ['status', 'situacao', 'event', 'evento']) || '').toLowerCase().replace(/^.*[._]/, '');
    const valorPago = Number(achar(b, ['paid_amount', 'valor_pago', 'amount_paid', 'amount', 'valor']));
    if (!STATUS_PAGO.has(status)) { await registrar(true, `ignorado (status "${status || 'vazio'}")`); return { ok: true, ignorado: true }; }

    // Acha a parcela: pelo id do pagamento no CRM (referência enviada na cobrança) ou pelo id da cobrança.
    let alvo = ref && /^[A-Za-z0-9_-]{1,80}$/.test(String(ref)) ? String(ref) : null;
    if (alvo && !(await store.obter('pagamentos', alvo))) alvo = null;
    if (!alvo && cobranca) {
      const { rows } = await db.query("select id from docs where col = 'pagamentos' and data->>'cobrancaId' = $1 limit 1", [String(cobranca)]);
      alvo = rows[0]?.id || null;
    }
    if (!alvo) { await registrar(true, `parcela não encontrada (ref ${ref ?? '-'}, cobrança ${cobranca ?? '-'})`); return { ok: true, encontrado: false }; }
    const hoje = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
    await store.gravar('pagamentos', alvo, (p) => {
      if (p.status === 'pago' || p.status === 'validado') return p;
      return {
        ...p, status: 'pago', pagoEm: hoje,
        ...(Number.isFinite(valorPago) && valorPago > 0 && Math.abs(valorPago - (+p.valor || 0)) > 0.01 ? { valorRecebidoGateway: valorPago } : {}),
        baixaAutomatica: { provedor, em: new Date().toISOString(), cobrancaId: cobranca ?? null },
      };
    }, { usuario: { id: null, nome: `Webhook ${provedor}` }, ip: req.ip, acao: 'baixa automática' });
    await registrar(true, `baixa na parcela ${alvo}`);
    return { ok: true, pagamentoId: alvo };
  });
}
