// Conversas do WhatsApp: recebe as mensagens (webhook da Meta), deixa o robô responder, e a equipe
// acompanha, assume e responde pela tela Conversas. Também tem o modo teste (conversar com o robô
// dentro do CRM, sem WhatsApp) e o lembrete da véspera com modelo aprovado pela Meta.
//
// A coleção "conversas" só é gravada por estas rotas (ninguém grava direto pela API de dados).
import crypto from 'node:crypto';
import { papelDoUsuario, pode } from '../permissions.js';
import { idValido } from '../store.js';
import { novoId } from '../seguranca.js';
import { urlBase } from './integracoes.js';
import { agoraLocal, somarDias } from '../agenda.js';
import { criarRobo, confRobo, ROBO, ROBO_PADRAO, MODELOS, BASE_PADRAO, situacaoClinica } from '../robo.js';
import { criarWhatsApp, mensagensDoAviso, assinaturaValida, soDig, telBR, chaveTel } from '../whatsapp.js';

const texto = (v, max = 4000) => String(v ?? '').replace(/[\u0000-\u0008\u000b-\u001f]/g, ' ').trim().slice(0, max);
const primeiro = (n) => String(n || '').trim().split(/\s+/)[0] || '';
const JANELA_MS = 24 * 3600e3; // o WhatsApp só aceita texto livre até 24 h depois da última mensagem da cliente

export default async function rotasConversas(app, ctx) {
  const { db, cfg, store, segredos, avisos } = ctx;
  const robo = criarRobo(ctx);
  ctx.basePadraoRobo = BASE_PADRAO;
  const wa = criarWhatsApp(ctx);
  ctx.robo = robo; ctx.whatsapp = wa;
  const conf = () => confRobo(store.config());
  const papel = (req) => papelDoUsuario(req.usuario, store.config());
  const soAdmin = async (req, reply) => { if (papel(req) !== 'admin') return reply.code(403).send({ erro: 'Só a administração.', codigo: 'permissao' }); };
  const podeAtender = (req) => pode(papel(req), 'comercial', store.config());
  const atendente = async (req, reply) => { if (!podeAtender(req)) return reply.code(403).send({ erro: 'Seu perfil não atende as conversas do WhatsApp.', codigo: 'permissao' }); };
  const podeTestar = (req) => pode(papel(req), 'config', store.config());
  const esperaMs = cfg.dataDir === 'memory://' ? 0 : 2500; // junta mensagens mandadas em sequência

  // ---------- gravação da conversa ----------
  const gravar = (id, fn, usuario = ROBO) => store.gravar('conversas', id, fn, { usuario, semHistorico: true });
  async function anexar(id, msgs, extra = {}, usuario) {
    let arquivo = null;
    const r = await gravar(id, (a) => {
      const c = a || {};
      let mensagens = [...(c.mensagens || []), ...msgs.map((m) => ({ id: novoId(), em: new Date().toISOString(), ...m }))];
      if (mensagens.length > robo.MAX_MSGS_DOC) { arquivo = mensagens.slice(0, mensagens.length - robo.MAX_MSGS_DOC); mensagens = mensagens.slice(-robo.MAX_MSGS_DOC); }
      const ult = msgs[msgs.length - 1];
      return {
        ...c, ...(typeof extra === 'function' ? extra(c) : extra), mensagens,
        ...(ult ? { ultimaEm: new Date().toISOString(), ultimoTexto: texto(ult.texto, 140), ultimoDe: ult.de } : {}),
      };
    }, usuario);
    // Mensagens antigas saem da conversa (para a tela continuar leve) e ficam guardadas no arquivo.
    if (arquivo?.length) await store.gravar('conversasArquivo', `${id}_${Date.now()}`, () => ({ conversaId: id, mensagens: arquivo }), { usuario: ROBO, semHistorico: true }).catch(() => {});
    return r;
  }

  // ---------- fila: uma resposta por conversa de cada vez ----------
  const filas = new Map();
  function agendarResposta(id) {
    const f = filas.get(id) || { pendente: false, rodando: null };
    f.pendente = true;
    filas.set(id, f);
    if (!f.rodando) {
      f.rodando = (async () => {
        if (esperaMs) await new Promise((r) => setTimeout(r, esperaMs));
        while (f.pendente) {
          f.pendente = false;
          try { await responder(id); } catch (e) { console.error('robô', id, e?.message || e); }
        }
      })().finally(() => { f.rodando = null; if (!f.pendente) filas.delete(id); });
    }
    return f.rodando;
  }
  ctx.roboOcioso = async () => { while (filas.size) await Promise.all([...filas.values()].map((f) => f.rodando).filter(Boolean)); };

  async function passarParaEquipe(id, motivo, { avisarCliente } = {}) {
    const c = await store.obter('conversas', id);
    if (!c) return;
    const jaEstava = c.modo === 'humano' && c.aguardando;
    await anexar(id, [{ de: 'sistema', texto: `Passada para a equipe: ${motivo}` }], { modo: 'humano', aguardando: true, motivo: texto(motivo, 300), passadaEm: new Date().toISOString() });
    if (avisarCliente && !c.teste) await enviar(id, avisarCliente);
    if (!jaEstava && !c.teste) {
      await avisos.notificar({ papeis: ['admin', 'gerente', 'vendas'] }, { titulo: 'WhatsApp: cliente aguardando a equipe', corpo: `${c.nome || telBR(c.tel)} · ${texto(motivo, 120)}`, url: '/sistema#conversas', tag: `wa_${id}`, item: { tipo: 'conversa', id } });
    }
  }

  // Envia texto pelo WhatsApp e guarda na conversa (com erro, se a Meta recusar).
  async function enviar(id, msg, { de = 'robo', por = '', usuario } = {}) {
    const c = await store.obter('conversas', id);
    if (!c) return false;
    if (c.teste) { await anexar(id, [{ de, texto: msg, por }], {}, usuario); return true; }
    try {
      const waId = await wa.texto(c.tel, msg);
      await anexar(id, [{ de, texto: msg, por, waId }], {}, usuario);
      return true;
    } catch (e) {
      await anexar(id, [{ de, texto: msg, por, erro: texto(e.message, 200) }], {}, usuario);
      return false;
    }
  }

  // Texto para a cliente quando a conversa passa para a equipe: fora do horário, diz quando a equipe volta.
  function avisoEquipe() {
    const s = situacaoClinica(store.config());
    return s.aberta ? 'Vou chamar uma pessoa da equipe para continuar com você por aqui.' : `Nossa equipe volta ${s.volta} e continua com você por aqui.`;
  }

  // Apresentação automática (transparência: atendimento automático). Sai uma vez por conversa.
  async function apresentar(id, c) {
    if (!c || c.teste || c.avisoInicial) return false;
    const r = conf();
    const clinica = store.config().nome || 'Soft Laser';
    const priv = cfg.publicUrl ? ` Como cuidamos dos seus dados: ${cfg.publicUrl}/privacidade` : '';
    await enviar(id, `Olá! Aqui é ${r.nome}, secretária virtual da ${clinica}. Este atendimento é automático e, se preferir falar com alguém da equipe, é só pedir.${priv}`);
    await gravar(id, (a) => ({ ...a, avisoInicial: true }));
    return true;
  }

  // ---------- resposta do robô ----------
  async function responder(id) {
    const c = await store.obter('conversas', id);
    if (!c || c.modo === 'humano') return;
    const r = conf();
    // Só responde se a última mensagem for da cliente.
    const ult = [...(c.mensagens || [])].reverse().find((m) => m.de !== 'sistema');
    if (!ult || ult.de !== 'cliente') return;
    // Robô desligado: a mensagem fica esperando a equipe e a equipe é avisada (uma vez por espera).
    if (!c.teste && !r.ativo) {
      if (!c.aguardando) {
        await gravar(id, (a) => ({ ...a, aguardando: true, motivo: 'Robô desligado: a equipe responde', passadaEm: new Date().toISOString() }));
        await avisos.notificar({ papeis: ['admin', 'gerente', 'vendas'] }, { titulo: 'WhatsApp: cliente aguardando a equipe', corpo: `${c.nome || telBR(c.tel)} · robô desligado`, url: '/sistema#conversas', tag: `wa_${id}`, item: { tipo: 'conversa', id } });
      }
      return;
    }
    if (!c.teste && r.modoHorario === 'foraDoHorario' && situacaoClinica(store.config()).aberta) {
      return passarParaEquipe(id, 'Mensagem no horário de atendimento (a equipe responde)');
    }
    if (!c.teste && (c.msgsHoje?.dia === agoraLocal().data ? c.msgsHoje.n : 0) > (+r.limiteDiario || 40)) {
      return passarParaEquipe(id, 'Muitas mensagens hoje (limite diário do robô)');
    }
    // Atualiza quem é a pessoa (pode ter sido cadastrada desde a última mensagem).
    const ident = c.teste && c.simulaTel === '' ? { clientes: [], lead: null } : await robo.identificar(c.tel);
    const conv = { ...c, id, clienteIds: ident.clientes, lead: ident.lead };
    // Esperava a equipe só porque o robô estava desligado: com o robô ligado de novo, ele volta a atender.
    if (c.aguardando && c.modo !== 'humano') await gravar(id, (a) => ({ ...a, aguardando: false, motivo: '' }));
    if (await apresentar(id, c)) conv.avisoInicial = true;
    const res = await robo.pensar(conv, { teste: !!c.teste });
    if (conv._conferirPagamento && !c.teste) {
      const { clienteId, nome } = conv._conferirPagamento;
      await anexar(id, [{ de: 'sistema', texto: `Cadastro pelo WhatsApp: confira o pagamento de ${primeiro(nome)} e ligue a venda.` }]);
      await avisos.notificar({ papeis: ['admin', 'gerente', 'vendas'] }, { titulo: 'WhatsApp: confira um pagamento', corpo: `${texto(nome, 80)} se cadastrou pelo WhatsApp dizendo que já pagou. Confira o pagamento e ligue a venda.`, url: '/sistema#conversas', tag: `cad_${clienteId}`, item: { tipo: 'conversa', id } });
    }
    await gravar(id, (a) => ({ ...a, clienteIds: (conv.clienteIds || []).map((x) => ({ id: x.id, nome: x.nome })), leadId: conv.lead?.id || a.leadId || '' }));
    if (res.erro) {
      if (res.erro === 'teto') {
        const u = await robo.usoDoMes();
        if (!u.avisadoTeto && !c.teste) {
          await store.gravar('roboUso', u.mes, (a) => ({ ...(a || {}), avisadoTeto: true }), { usuario: ROBO, semHistorico: true });
          await avisos.notificar({ papeis: ['admin'] }, { titulo: 'Robô do WhatsApp parou: teto do mês', corpo: `O gasto de IA chegou a R$ ${u.reais.toFixed(2).replace('.', ',')}. As conversas vão para a equipe até o mês virar ou o teto subir.`, url: '/sistema#config', tag: 'robo_teto', item: { tipo: 'tela', id: 'agentes' } });
        }
        return passarParaEquipe(id, 'Teto mensal de gasto do robô atingido', { avisarCliente: 'Obrigada pela mensagem! Uma pessoa da nossa equipe vai continuar o atendimento por aqui.' });
      }
      if (res.erro === 'vazio') return;
      if (res.erro === 'pausa') {
        if (c.teste) { await anexar(id, [{ de: 'sistema', texto: 'Os agentes de IA estão pausados (Configurações → Agentes de IA).' }]); return; }
        return passarParaEquipe(id, 'Agentes de IA pausados pela administração', { avisarCliente: 'Obrigada pela mensagem! Uma pessoa da nossa equipe vai continuar o atendimento por aqui.' });
      }
      const motivo = res.erro === 'sem_chave' ? 'Robô sem a chave da Anthropic' : 'Falha ao falar com a IA';
      if (c.teste) { await anexar(id, [{ de: 'sistema', texto: `${motivo}${res.detalhe ? `: ${res.detalhe}` : ''}` }]); return; }
      return passarParaEquipe(id, motivo, { avisarCliente: 'Tive um probleminha para responder agora. Já chamei a equipe, que continua por aqui.' });
    }
    if (res.texto) await enviar(id, res.texto);
    if (res.acoes?.length) await anexar(id, res.acoes.map((t) => ({ de: 'sistema', texto: `Robô: ${t}` })));
    if (res.chamouEquipe) {
      await passarParaEquipe(id, res.chamouEquipe, { avisarCliente: res.texto ? '' : avisoEquipe() });
    }
  }

  // Conversa já existente do mesmo telefone (o WhatsApp às vezes manda o número sem o 9).
  async function idPorTel(tel) {
    const k = chaveTel(tel);
    if (k) {
      const { rows } = await db.query("select id, data->>'tel' as tel from docs where col = 'conversas' and id like 'wa\\_%' and right(coalesce(data->>'tel', ''), 8) = $1", [k.slice(-8)]);
      const r = rows.find((x) => chaveTel(x.tel) === k);
      if (r) return r.id;
    }
    return `wa_${soDig(tel)}`;
  }

  // ---------- lead automático ----------
  // Só cria se o número não for de cliente nem de lead já cadastrado (inclusive descartado).
  async function leadAutomatico(convId, m) {
    const k = chaveTel(m.de);
    if (!k) return null;
    const { rows } = await db.query(
      "select col, data->>'tel' as tel from docs where col in ('clientes','leads') and right(regexp_replace(coalesce(data->>'tel', ''), '[^0-9]', '', 'g'), 8) = $1",
      [k.slice(-8)]);
    if (rows.some((r) => chaveTel(r.tel) === k)) return null;
    const leadId = novoId();
    const hoje = agoraLocal().data;
    const nome = texto(m.nome, 80) || `WhatsApp ${telBR(m.de)}`;
    const primeiraMsg = m.tipo === 'outro' ? '' : texto(m.texto, 300);
    await store.gravar('leads', leadId, () => ({
      nome, tel: telBR(m.de), origem: 'WhatsApp', etapa: 'novo', temperatura: 'morno', interesse: [],
      criadoEm: hoje, cadastradoPor: 'Automático (WhatsApp)', automatico: true,
      historico: [{ em: new Date().toISOString(), texto: `Lead criado automaticamente na primeira mensagem pelo WhatsApp${primeiraMsg ? `: "${primeiraMsg}"` : '.'}` }],
    }), { usuario: ROBO, acao: 'lead cadastrado automaticamente (primeira conversa no WhatsApp)' });
    await gravar(convId, (a) => ({ ...a, leadId }));
    await anexar(convId, [{ de: 'sistema', texto: `Novo contato: lead "${nome}" cadastrado automaticamente em Comercial.` }]);
    return leadId;
  }

  // ---------- mensagem recebida ----------
  async function receber(m) {
    const id = await idPorTel(m.de);
    const antes = await store.obter('conversas', id);
    if (antes?.mensagens?.some((x) => x.waId === m.waId)) return; // a Meta reenviou o mesmo aviso
    const hoje = agoraLocal().data;
    const conteudo = m.tipo === 'outro'
      ? `[${m.tipoOriginal === 'audio' ? 'Áudio enviado' : m.tipoOriginal === 'image' ? 'Foto enviada' : m.tipoOriginal === 'document' ? 'Arquivo enviado' : 'Mensagem enviada'} pelo WhatsApp: abra no celular da clínica]`
      : m.texto;
    // Primeira conversa de um número desconhecido: cadastra o lead sozinho (origem WhatsApp).
    if (!antes) await leadAutomatico(id, m).catch((e) => console.error('whatsapp lead automático', e?.message || e));
    await anexar(id, [{ de: 'cliente', texto: conteudo, waId: m.waId, tipo: m.tipo }], (c) => ({
      canal: 'whatsapp', tel: soDig(m.de), telFmt: telBR(m.de), nome: m.nome || c.nome || '', criadoEm: c.criadoEm || new Date().toISOString(),
      modo: c.modo || 'robo', ultimaClienteEm: new Date().toISOString(), naoLidas: (c.naoLidas || 0) + 1,
      msgsHoje: { dia: hoje, n: (c.msgsHoje?.dia === hoje ? c.msgsHoje.n : 0) + 1 },
    }));
    wa.marcarLida(m.waId);
    const c = await store.obter('conversas', id);
    // Resposta ao botão do lembrete da véspera: confirma sem passar pela IA.
    if (m.tipo === 'botao' && /confirm/i.test(m.texto) && c.lembrete?.agendamentoId) {
      const ag = await store.obter('agendamentos', c.lembrete.agendamentoId);
      if (ag && ag.status === 'agendado') {
        await store.gravar('agendamentos', c.lembrete.agendamentoId, (a) => ({ ...a, status: 'confirmado', confirmadoEm: new Date().toISOString(), confirmadoPor: 'WhatsApp' }), { usuario: ROBO, acao: 'confirmado pela cliente no WhatsApp' });
        await enviar(id, `Presença confirmada! Te esperamos ${ag.data === somarDias(hoje, 1) ? 'amanhã' : `em ${ag.data.split('-').reverse().join('/')}`} às ${ag.hora}.`);
        await anexar(id, [{ de: 'sistema', texto: 'Robô: confirmou a presença pelo botão do lembrete' }], { lembrete: null });
        return;
      }
    }
    // Conversa que ficou com a equipe e a equipe não escreve nela há muitas horas: volta para o robô,
    // para a pessoa não ficar sem resposta. O robô ainda chama a equipe se o assunto for dela.
    const horasVolta = +conf().voltaRoboHoras || 0;
    if (c.modo === 'humano' && conf().ativo && horasVolta > 0 && !(conf().modoHorario === 'foraDoHorario' && situacaoClinica(store.config()).aberta)) {
      const ultEquipe = [...(c.mensagens || [])].reverse().find((x) => x.de === 'equipe' || x.de === 'sistema');
      const desde = ultEquipe?.em || c.passadaEm;
      if (desde && Date.now() - new Date(desde).getTime() > horasVolta * 3600e3) {
        await anexar(id, [{ de: 'sistema', texto: `Voltou para o robô: a equipe não escrevia nesta conversa havia mais de ${horasVolta} horas` }], { modo: 'robo', aguardando: false, atendente: null, motivo: '' });
        c.modo = 'robo'; c.aguardando = false;
      }
    }
    // Áudio, foto ou arquivo: o robô não entende. Na primeira vez pede para escrever; se vier de novo
    // no mesmo dia, passa para a equipe. No modo "só fora do horário", a equipe responde no horário.
    if (m.tipo === 'outro' && c.modo !== 'humano' && conf().ativo) {
      if (conf().modoHorario === 'foraDoHorario' && situacaoClinica(store.config()).aberta) return passarParaEquipe(id, 'Mensagem no horário de atendimento (a equipe responde)');
      const rotulo = m.tipoOriginal === 'audio' ? 'um áudio' : m.tipoOriginal === 'image' ? 'uma foto' : m.tipoOriginal === 'document' ? 'um arquivo' : 'uma mensagem que o robô não lê';
      if (c.avisoMidiaEm && Date.now() - new Date(c.avisoMidiaEm) < 864e5) {
        return passarParaEquipe(id, `Mandou ${rotulo} de novo (o robô não ouve áudio nem vê foto)`, { avisarCliente: avisoEquipe() });
      }
      await apresentar(id, c);
      await enviar(id, 'Ainda não consigo ouvir áudios nem ver fotos por aqui. Pode me escrever? Se preferir, peço para alguém da equipe ver sua mensagem.');
      await gravar(id, (a) => ({ ...a, avisoMidiaEm: new Date().toISOString() }));
      return;
    }
    if (c.modo === 'humano') {
      if (!c.aguardando) await gravar(id, (a) => ({ ...a, aguardando: true }));
      return;
    }
    agendarResposta(id);
  }

  // ---------- webhook ----------
  async function verifyToken() {
    let v = await segredos.ler('WHATSAPP_VERIFY');
    if (!v) { v = crypto.randomBytes(18).toString('base64url'); await segredos.gravar('WHATSAPP_VERIFY', v); }
    return v;
  }
  app.get('/api/webhooks/whatsapp', async (req, reply) => {
    const q = req.query || {};
    if (q['hub.mode'] === 'subscribe' && q['hub.verify_token'] && q['hub.verify_token'] === await verifyToken()) return reply.type('text/plain').send(String(q['hub.challenge'] || ''));
    return reply.code(403).send('');
  });
  app.post('/api/webhooks/whatsapp', { config: { rateLimit: { max: 600, timeWindow: '1 minute' } } }, async (req, reply) => {
    const segredo = (await segredos.ler('WHATSAPP_APP_SECRET')) || (await segredos.ler('META_APP_SECRET'));
    const valido = assinaturaValida(segredo, req.corpoBruto, req.headers['x-hub-signature-256']);
    const msgs = valido ? mensagensDoAviso(req.body) : [];
    const nossoNumero = String(conf().phoneNumberId || '');
    const nossas = msgs.filter((m) => !nossoNumero || !m.phoneNumberId || m.phoneNumberId === nossoNumero);
    await db.query('insert into webhook_eventos (provedor, valido, resultado, payload) values ($1,$2,$3,$4::jsonb)',
      ['whatsapp', valido, valido ? `${nossas.length} mensagem(ns)` : 'assinatura inválida', JSON.stringify({ mensagens: nossas.length, tipos: nossas.map((m) => m.tipoOriginal) })]).catch(() => {});
    if (!valido) return reply.code(401).send({ erro: 'assinatura inválida' });
    // Responde logo para a Meta (ela reenvia se demorar) e trata as mensagens em seguida.
    for (const m of nossas) await receber(m).catch((e) => console.error('whatsapp receber', e?.message || e));
    return { ok: true };
  });

  // ---------- equipe ----------
  async function conversa(req, reply) {
    const id = String(req.params.id || '');
    if (!idValido(id)) { reply.code(400).send({ erro: 'Conversa inválida.' }); return null; }
    const c = await store.obter('conversas', id);
    if (!c) { reply.code(404).send({ erro: 'Conversa não encontrada.' }); return null; }
    return { id, ...c };
  }
  const quem = (req) => ({ id: req.usuario.id, nome: req.usuario.nome });

  app.post('/api/conversas/:id/responder', { preHandler: atendente }, async (req, reply) => {
    const c = await conversa(req, reply); if (!c) return;
    const t = texto(req.body?.texto, 4000);
    if (!t) return reply.code(400).send({ erro: 'Escreva a mensagem.' });
    if (!c.teste && Date.now() - new Date(c.ultimaClienteEm || 0).getTime() > JANELA_MS) {
      return reply.code(409).send({ erro: 'Já passaram 24 horas desde a última mensagem da cliente: o WhatsApp não deixa mandar texto livre. Fale com ela pelo celular da clínica ou espere ela escrever.' });
    }
    // Quem responde assume a conversa (o robô fica calado até alguém devolver).
    await gravar(c.id, (a) => ({ ...a, modo: 'humano', aguardando: false, atendente: quem(req), naoLidas: 0 }), req.usuario);
    const ok = await enviar(c.id, t, { de: 'equipe', por: req.usuario.nome, usuario: req.usuario });
    if (!ok) return reply.code(502).send({ erro: 'O WhatsApp recusou a mensagem. Veja o erro na conversa.' });
    return { ok: true };
  });
  app.post('/api/conversas/:id/assumir', { preHandler: atendente }, async (req, reply) => {
    const c = await conversa(req, reply); if (!c) return;
    await anexar(c.id, [{ de: 'sistema', texto: `${primeiro(req.usuario.nome)} assumiu a conversa` }], { modo: 'humano', aguardando: false, atendente: quem(req), naoLidas: 0 }, req.usuario);
    return { ok: true };
  });
  app.post('/api/conversas/:id/devolver', { preHandler: atendente }, async (req, reply) => {
    const c = await conversa(req, reply); if (!c) return;
    await anexar(c.id, [{ de: 'sistema', texto: `${primeiro(req.usuario.nome)} devolveu a conversa para o robô` }], { modo: 'robo', aguardando: false, atendente: null, motivo: '' }, req.usuario);
    return { ok: true };
  });
  app.post('/api/conversas/:id/lida', { preHandler: atendente }, async (req, reply) => {
    const c = await conversa(req, reply); if (!c) return;
    if (c.naoLidas) await gravar(c.id, (a) => ({ ...a, naoLidas: 0 }), req.usuario);
    return { ok: true };
  });

  // ---------- modo teste (dentro do CRM, sem WhatsApp) ----------
  app.post('/api/conversas/teste', async (req, reply) => {
    if (!podeTestar(req)) return reply.code(403).send({ erro: 'Só quem cuida das configurações testa o robô.', codigo: 'permissao' });
    const id = `teste_${String(req.usuario.id).replace(/[^A-Za-z0-9_-]/g, '')}`.slice(0, 80);
    const b = req.body || {};
    if (b.limpar) { await db.query("delete from docs where col = 'conversas' and id = $1", [id]); store.publicar('conversas', id, null); return { ok: true }; }
    const t = texto(b.texto, 2000);
    if (!t) return reply.code(400).send({ erro: 'Escreva a mensagem.' });
    // Simular como cliente: telefone de uma cliente do cadastro (só leitura, as ações não gravam).
    const simula = soDig(b.comoTel).slice(0, 13);
    await anexar(id, [{ de: 'cliente', texto: t }], (c) => ({
      canal: 'teste', teste: { usuarioId: req.usuario.id }, tel: simula, simulaTel: simula, telFmt: simula ? telBR(simula) : 'Teste',
      nome: `Teste de ${primeiro(req.usuario.nome)}`, modo: 'robo', criadoEm: c.criadoEm || new Date().toISOString(), naoLidas: 0,
    }), req.usuario);
    await responder(id);
    return { ok: true, conversa: await store.obter('conversas', id) };
  });

  // ---------- configuração (administração) ----------
  app.get('/api/admin/robo', { preHandler: soAdmin }, async (req) => ({
    ...conf(),
    padrao: { base: BASE_PADRAO, tom: ROBO_PADRAO.tom },
    modelos: Object.entries(MODELOS).map(([id, m]) => ({ id, nome: m.nome })),
    webhook: `${urlBase(req, cfg)}/api/webhooks/whatsapp`,
    verifyToken: await verifyToken(),
    token: await segredos.resumo('WHATSAPP_TOKEN'),
    appSecret: await segredos.resumo('WHATSAPP_APP_SECRET'),
    metaAppSecret: await segredos.resumo('META_APP_SECRET'),
    chaveIA: await segredos.resumo('ANTHROPIC_API_KEY'),
    uso: await robo.usoDoMes(),
  }));
  app.post('/api/admin/robo', { preHandler: soAdmin }, async (req, reply) => {
    const b = req.body || {};
    const segs = [['token', 'WHATSAPP_TOKEN', /^[A-Za-z0-9_|-]{20,1000}$/], ['appSecret', 'WHATSAPP_APP_SECRET', /^[A-Za-z0-9]{16,100}$/], ['chaveIA', 'ANTHROPIC_API_KEY', /^sk-ant-[A-Za-z0-9_-]{20,300}$/]];
    for (const [campo, nome, re] of segs) {
      if (b[campo] === undefined || b[campo] === '') continue;
      const v = String(b[campo]).trim();
      if (!re.test(v)) return reply.code(400).send({ erro: campo === 'chaveIA' ? 'A chave da Anthropic começa com sk-ant-. Copie de novo do console.anthropic.com.' : 'Chave inválida. Copie de novo do painel da Meta.' });
      await segredos.gravar(nome, v, req.usuario);
    }
    const num = (v, min, max, pad) => { const n = Number(v); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : pad; };
    const hora = /^([01]\d|2[0-3]):[0-5]\d$/.test(String(b.lembrete?.hora || '')) ? b.lembrete.hora : '10:00';
    const robo = {
      ativo: !!b.ativo,
      nome: texto(b.nome, 40) || ROBO_PADRAO.nome,
      tom: texto(b.tom, 600) || ROBO_PADRAO.tom,
      modelo: MODELOS[b.modelo] ? b.modelo : ROBO_PADRAO.modelo,
      tetoMensal: num(b.tetoMensal, 0, 100000, ROBO_PADRAO.tetoMensal),
      cotacaoDolar: num(b.cotacaoDolar, 1, 20, ROBO_PADRAO.cotacaoDolar),
      limiteDiario: num(b.limiteDiario, 5, 500, ROBO_PADRAO.limiteDiario),
      agendaSozinho: !!b.agendaSozinho, remarcaSozinho: !!b.remarcaSozinho, cancelaSozinho: !!b.cancelaSozinho, informaPrecos: !!b.informaPrecos,
      antecedenciaRemarcar: num(b.antecedenciaRemarcar, 0, 168, ROBO_PADRAO.antecedenciaRemarcar),
      duracaoAvaliacao: num(b.duracaoAvaliacao, 15, 120, ROBO_PADRAO.duracaoAvaliacao),
      modoHorario: b.modoHorario === 'foraDoHorario' ? 'foraDoHorario' : 'sempre',
      voltaRoboHoras: num(b.voltaRoboHoras, 0, 168, ROBO_PADRAO.voltaRoboHoras),
      base: b.base === undefined ? conf().base : (texto(b.base, 20000) || BASE_PADRAO), // a base agora fica na Base da clínica
      nunca: texto(b.nunca, 3000),
      phoneNumberId: soDig(b.phoneNumberId).slice(0, 30),
      lembrete: { ativo: !!b.lembrete?.ativo, modelo: String(b.lembrete?.modelo || '').replace(/[^a-z0-9_]/g, '').slice(0, 100), idioma: String(b.lembrete?.idioma || 'pt_BR').replace(/[^A-Za-z_]/g, '').slice(0, 10) || 'pt_BR', hora },
      parcelaAviso: { ativo: !!b.parcelaAviso?.ativo, modelo: String(b.parcelaAviso?.modelo || '').replace(/[^a-z0-9_]/g, '').slice(0, 100), idioma: String(b.parcelaAviso?.idioma || 'pt_BR').replace(/[^A-Za-z_]/g, '').slice(0, 10) || 'pt_BR', diasMin: num(b.parcelaAviso?.diasMin, 1, 30, 1), diasMax: num(b.parcelaAviso?.diasMax, 1, 60, 30) },
    };
    if (robo.ativo && !(await (ctx.agentes ? ctx.agentes.chave('whatsapp') : segredos.ler('ANTHROPIC_API_KEY')))) return reply.code(400).send({ erro: 'Para ligar o robô, cole antes a chave da Anthropic.' });
    if (robo.ativo && !(robo.phoneNumberId && await segredos.ler('WHATSAPP_TOKEN'))) return reply.code(400).send({ erro: 'Para ligar o robô no WhatsApp, informe o ID do número e o token da Meta.' });
    await store.gravar('config', 'clinica', (a) => ({ ...(a || {}), robo }), { usuario: req.usuario, ip: req.ip, acao: 'configurou o robô do WhatsApp' });
    return { ok: true };
  });

  // Botões do cartão do robô: registrar o número na API e conferir a situação dele na Meta.
  app.post('/api/admin/robo/registrar', { preHandler: soAdmin, config: { rateLimit: { max: 5, timeWindow: '10 minutes' } } }, async (req, reply) => {
    const pin = String(req.body?.pin || '');
    if (!/^\d{6}$/.test(pin)) return reply.code(400).send({ erro: 'O PIN tem 6 números.' });
    try {
      await wa.registrar(pin);
      await store.registrar({ usuario: req.usuario, acao: 'registrou o número do WhatsApp na API da Meta', col: 'config', id: 'clinica', ip: req.ip }).catch(() => {});
      return { ok: true };
    } catch (e) { return reply.code(502).send({ erro: `A Meta recusou: ${texto(e.message, 300)}` }); }
  });
  app.get('/api/admin/robo/situacao', { preHandler: soAdmin, config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (req, reply) => {
    try {
      const j = await wa.situacao();
      return {
        ok: true, numero: texto(j.display_phone_number, 30), nome: texto(j.verified_name, 80), nomeSituacao: texto(j.name_status, 40),
        qualidade: texto(j.quality_rating, 20), plataforma: texto(j.platform_type, 30), verificacao: texto(j.code_verification_status, 30),
      };
    } catch (e) { return reply.code(502).send({ erro: `A Meta respondeu: ${texto(e.message, 300)}` }); }
  });

  // ---------- lembrete da véspera (modelo aprovado pela Meta) ----------
  async function rodadaLembretes() {
    const r = conf();
    if (!r.lembrete.ativo || !r.lembrete.modelo || !(await wa.configurado())) return 0;
    const a = agoraLocal();
    const [hh, mm] = r.lembrete.hora.split(':').map(Number);
    if (a.min < hh * 60 + mm) return 0;
    const amanha = somarDias(a.data, 1);
    const ags = (await store.listarPor('agendamentos', 'data', amanha)).map((x) => ({ id: x.id, ...x.data }))
      .filter((x) => x.status === 'agendado' && x.clienteId && x.lembreteWa !== a.data);
    let n = 0;
    for (const ag of ags) {
      // Teto das mensagens pagas à Meta (Configurações → Agentes de IA) e interruptor geral.
      if (ctx.agentes && !(await ctx.agentes.podeLembrete())) break;
      const c = await store.obter('clientes', ag.clienteId);
      const tel = soDig(c?.tel);
      if (tel.length < 10) continue;
      const para = tel.length <= 11 ? `55${tel}` : tel;
      // Marca antes de enviar: se cair no meio, não manda duas vezes.
      await store.gravar('agendamentos', ag.id, (x) => ({ ...x, lembreteWa: a.data }), { usuario: ROBO, acao: 'lembrete da véspera pelo WhatsApp' });
      const id = await idPorTel(para);
      const resumo = `Lembrete: ${primeiro(c.nome)}, ${amanha.split('-').reverse().join('/')} às ${ag.hora}`;
      try {
        const waId = await wa.modelo(para, r.lembrete.modelo, r.lembrete.idioma, [primeiro(c.nome), amanha.split('-').reverse().slice(0, 2).join('/'), ag.hora]);
        await ctx.agentes?.somarLembrete();
        await anexar(id, [{ de: 'robo', texto: resumo, waId, modelo: true }], (cv) => ({ canal: 'whatsapp', tel: cv.tel || para, telFmt: telBR(para), nome: cv.nome || c.nome || '', modo: cv.modo || 'robo', criadoEm: cv.criadoEm || new Date().toISOString(), lembrete: { agendamentoId: ag.id, em: new Date().toISOString() } }));
        n++;
      } catch (e) {
        await anexar(id, [{ de: 'robo', texto: resumo, erro: texto(e.message, 200), modelo: true }], (cv) => ({ canal: 'whatsapp', tel: cv.tel || para, telFmt: telBR(para), nome: cv.nome || c.nome || '', modo: cv.modo || 'robo', criadoEm: cv.criadoEm || new Date().toISOString() }));
      }
    }
    return n;
  }
  ctx.rodadaLembretesWhatsApp = rodadaLembretes;

  // ---------- aviso de parcela em aberto (modelo aprovado pela Meta) ----------
  // 1 aviso por parcela, só de 2 a 30 dias depois do vencimento (2 dias para a clínica conferir e dar baixa) (parcela antiga, como as vindas da migração, fica com a equipe),
  // só em horário de atendimento, e nunca para quem já tem 4 ou mais parcelas vencidas (aí vale o aviso formal da cláusula 11.4).
  const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  async function rodadaParcelas(op = {}) {
    const r = conf();
    const pa = r.parcelaAviso;
    if (!pa.ativo || !pa.modelo || !(await wa.configurado())) return 0;
    if (!op.ignorarHorario && !situacaoClinica(store.config()).aberta) return 0;
    const hoje = agoraLocal().data;
    const de = somarDias(hoje, -Math.max(pa.diasMin, pa.diasMax)); const ate = somarDias(hoje, -Math.max(2, pa.diasMin));
    const pend = (await store.listarPor('pagamentos', 'status', 'pendente')).map((x) => ({ id: x.id, ...x.data }));
    const vencidas = pend.filter((p) => p.clienteId && p.vencimento && p.vencimento < hoje);
    const porCliente = new Map();
    for (const p of vencidas) porCliente.set(p.clienteId, (porCliente.get(p.clienteId) || 0) + 1);
    // Cartão de crédito, débito e dinheiro são pagos na hora, no balcão: se ficaram "pendentes", falta a
    // baixa da equipe, não o pagamento. Esses nunca recebem o aviso. O recorrente continua recebendo.
    const pagoNoBalcao = (p) => ['credito', 'debito', 'dinheiro'].includes(p.formaPrevista || p.forma);
    const alvo = vencidas.filter((p) => !pagoNoBalcao(p) && p.vencimento >= de && p.vencimento <= ate && !p.avisoAtrasoWa && (porCliente.get(p.clienteId) || 0) < 4)
      .sort((a, b) => String(a.vencimento).localeCompare(String(b.vencimento))).slice(0, 25);
    let n = 0;
    for (const p of alvo) {
      if (ctx.agentes && !(await ctx.agentes.podeLembrete())) break;
      const c = await store.obter('clientes', p.clienteId);
      const tel = soDig(c?.tel);
      if (!c || tel.length < 10) continue;
      const para = tel.length <= 11 ? `55${tel}` : tel;
      // Marca antes de enviar: se cair no meio, não manda duas vezes.
      await store.gravar('pagamentos', p.id, (x) => ({ ...x, avisoAtrasoWa: new Date().toISOString() }), { usuario: ROBO, acao: 'aviso de parcela em aberto pelo WhatsApp' });
      const [ano, mes] = String(p.vencimento).split('-').map(Number);
      const parcela = `${MESES[(mes || 1) - 1]}/${ano}`;
      const valor = `R$ ${(Math.round((+p.valor || 0) * 100) / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
      const id = await idPorTel(para);
      const resumo = `Aviso de parcela em aberto: ${primeiro(c.nome)}, ${parcela}, ${valor}`;
      try {
        const waId = await wa.modelo(para, pa.modelo, pa.idioma, [primeiro(c.nome), parcela, valor]);
        await ctx.agentes?.somarLembrete();
        await anexar(id, [{ de: 'robo', texto: resumo, waId, modelo: true }], (cv) => ({ canal: 'whatsapp', tel: cv.tel || para, telFmt: telBR(para), nome: cv.nome || c.nome || '', modo: cv.modo || 'robo', criadoEm: cv.criadoEm || new Date().toISOString() }));
        n++;
      } catch (e) {
        await anexar(id, [{ de: 'robo', texto: resumo, erro: texto(e.message, 200), modelo: true }], (cv) => ({ canal: 'whatsapp', tel: cv.tel || para, telFmt: telBR(para), nome: cv.nome || c.nome || '', modo: cv.modo || 'robo', criadoEm: cv.criadoEm || new Date().toISOString() }));
      }
    }
    return n;
  }
  ctx.rodadaParcelasWhatsApp = rodadaParcelas;
  if (cfg.dataDir !== 'memory://') {
    const t = setInterval(() => { rodadaLembretes().catch((e) => console.error('lembretes WhatsApp', e?.message || e)); rodadaParcelas().catch((e) => console.error('avisos de parcela WhatsApp', e?.message || e)); }, 15 * 60e3);
    t.unref?.();
    app.addHook('onClose', async () => clearInterval(t));
  }
}
