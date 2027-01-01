// Missões: a administração e a gerência distribuem demandas para a equipe; cada pessoa registra um despacho
// (resolvido, em parte, fica para amanhã, preciso de ajuda, não se aplica). Também gera as missões que se repetem
// (rotinas) e as automáticas (parcela atrasada, lead sem contato…).
import crypto from 'node:crypto';
import { papelDoUsuario, pode } from '../permissions.js';
import { idValido } from '../store.js';
import { ORIGEM_CADASTRO } from './site.js';
import { planejarCobrancas, textoCobranca, TITULO_COBRANCA } from '../missoesCobranca.js';
import { agoraLocal, diaSemana, somarDias, horariosClinica } from '../agenda.js';

const YMD = /^\d{4}-\d{2}-\d{2}$/;
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const novoId = () => `m${Date.now().toString(36)}${crypto.randomBytes(4).toString('hex')}`;
const txt = (v, max) => String(v ?? '').trim().slice(0, max);
const VINCULOS = ['cliente', 'venda', 'agendamento', 'lead'];
// Telas que quem cria a missão pode escolher para ela abrir.
const TELAS = ['agenda', 'clientes', 'conversas', 'comercial', 'pacotes', 'pagamentos', 'financeiro', 'relacionamento', 'estoque', 'equipe', 'relatorios'];

const devolvida = (m) => (m.despachos || []).some((d) => d.tipo === 'devolvida');
// A ação pedida foi feita: encerra, ou manda para conferência quando a missão pede.
function feitaPeloSistema(a, tipo, texto) {
  const em = new Date().toISOString();
  return { ...a, status: a.conferir ? 'conferir' : 'encerrada', ...(a.conferir ? {} : { encerradaEm: em }), ajuda: false, alerta: false, despachos: [...(a.despachos || []), { tipo, texto, por: 'sistema', porNome: 'Sistema (automática)', em }] };
}
export const DESPACHOS = {
  resolvido: 'Resolvido',
  parcial: 'Resolvido em parte',
  amanha: 'Fica para amanhã',
  ajuda: 'Preciso de ajuda',
  naoaplica: 'Não se aplica',
  ciente: 'Li e estou ciente',
};

// Próximo dia em que a clínica abre, depois de `ymd`.
export function proximoDiaUtil(config, ymd) {
  const h = horariosClinica(config);
  let d = somarDias(ymd, 1);
  for (let i = 0; i < 7 && !h[diaSemana(d)]?.aberto; i++) d = somarDias(d, 1);
  return d;
}

const gerir = (papel, config) => papel === 'admin' || pode(papel, 'missoes', config);
const membrosAtivos = (config) => (config.profissionais || []).filter((p) => p.ativo !== false);

function limparPassos(passos, antigos = []) {
  if (!Array.isArray(passos)) return antigos;
  return passos.slice(0, 30).map((p, i) => {
    const t = txt(typeof p === 'string' ? p : p?.t, 200);
    const ant = antigos.find((a) => a.t === t);
    return t ? { t, ok: !!(ant?.ok) } : null;
  }).filter(Boolean);
}

function limparVinculo(v) {
  if (!v || !VINCULOS.includes(v.tipo) || !idValido(v.id)) return null;
  return { tipo: v.tipo, id: v.id, nome: txt(v.nome, 200) };
}

// Monta uma missão nova para uma pessoa (usado pelas telas, rotinas e regras automáticas).
export function montarMissao(base, membro, criador) {
  return {
    titulo: txt(base.titulo, 200),
    desc: txt(base.desc, 4000),
    tipo: base.tipo === 'aviso' ? 'aviso' : 'tarefa',
    resp: membro.id,
    respNome: membro.nome || '',
    criadoPor: criador.id,
    criadoPorNome: criador.nome,
    criadoEm: new Date().toISOString(),
    prazo: YMD.test(base.prazo || '') ? base.prazo : agoraLocal().data,
    hora: HORA.test(base.hora || '') ? base.hora : '',
    prioridade: base.prioridade === 'urgente' ? 'urgente' : 'normal',
    vinculo: limparVinculo(base.vinculo),
    ...(TELAS.includes(base.tela) ? { tela: base.tela } : {}),
    passos: limparPassos(base.passos),
    conferir: base.tipo === 'aviso' ? false : !!base.conferir,
    status: 'aberta',
    adiamentos: 0,
    despachos: [],
    ...(base.grupo ? { grupo: base.grupo } : {}),
    ...(base.rotinaId ? { rotinaId: base.rotinaId } : {}),
    ...(base.auto ? { auto: base.auto } : {}),
    // Pedido de aprovação de um agente de IA: a missão mostra os botões Aprovar e Recusar.
    ...(base.aprovacao && idValido(base.aprovacao) ? { aprovacao: base.aprovacao } : {}),
  };
}

export default async function rotasMissoes(app, ctx) {
  const { store, avisos } = ctx;
  const SISTEMA = { id: 'sistema', nome: 'Sistema (automática)' };
  const papelDe = (req) => papelDoUsuario(req.usuario, store.config());
  const meta = (req) => ({ usuario: req.usuario, ip: req.ip });
  const url = '/sistema#missoes';
  const erro = (reply, code, msg) => reply.code(code).send({ erro: msg });

  const sobre = (id) => ({ tipo: 'missao', id });
  async function avisarNova(m, id) {
    await avisos.notificar({ membros: [m.resp] }, {
      titulo: m.tipo === 'aviso' ? 'Novo aviso' : m.prioridade === 'urgente' ? 'Missão urgente' : 'Nova missão',
      corpo: m.titulo, url, tag: 'missao', item: sobre(id),
    });
  }

  // Grava uma missão nova (não sobrescreve se o id já existir: usado pelas rotinas e regras).
  async function criar(id, m, usuario) {
    let criada = false;
    await store.gravar('missoes', id, (antigo) => { if (antigo) return antigo; criada = true; return m; }, { usuario, acao: 'criou' });
    if (criada) await avisarNova(m, id);
    return criada;
  }
  ctx.criarMissao = criar;

  // ---------- criar ----------
  app.post('/api/missoes', async (req, reply) => {
    const config = store.config();
    const papel = papelDe(req);
    const b = req.body || {};
    if (!txt(b.titulo, 200)) return erro(reply, 400, 'Escreva o título da missão.');
    if (b.prazo && !YMD.test(b.prazo)) return erro(reply, 400, 'Prazo inválido.');
    if (b.hora && !HORA.test(b.hora)) return erro(reply, 400, 'Hora inválida.');
    const todos = membrosAtivos(config);
    let alvo = [];
    if (b.funcao) alvo = todos.filter((p) => (p.funcao || 'aplicadora') === b.funcao);
    if (Array.isArray(b.resp)) for (const id of b.resp.slice(0, 50)) { const p = todos.find((x) => x.id === id); if (p && !alvo.includes(p)) alvo.push(p); }
    if (!alvo.length) return erro(reply, 400, 'Escolha para quem é a missão.');
    const proprio = alvo.length === 1 && alvo[0].id === req.usuario.membro_id;
    if (!gerir(papel, config) && !(proprio && config.missoes?.criarParaSi)) {
      return reply.code(403).send({ erro: 'Seu perfil não pode criar missões para outras pessoas.', codigo: 'permissao' });
    }
    const grupo = alvo.length > 1 ? novoId() : '';
    const ids = [];
    for (const p of alvo) {
      const id = novoId();
      await criar(id, montarMissao({ ...b, grupo }, p, req.usuario), req.usuario);
      ids.push(id);
    }
    return { ok: true, ids };
  });

  async function carregar(req, reply) {
    const { id } = req.params;
    if (!idValido(id)) { erro(reply, 400, 'Identificador inválido.'); return null; }
    const m = await store.obter('missoes', id);
    if (!m || m.apagada) { erro(reply, 404, 'Missão não encontrada.'); return null; }
    return m;
  }
  const ehResp = (req, m) => !!req.usuario.membro_id && m.resp === req.usuario.membro_id;
  const podeConferir = (req, m) => gerir(papelDe(req), store.config()) || m.criadoPor === req.usuario.id;

  // ---------- editar (quem criou ou quem gerencia) ----------
  app.patch('/api/missoes/:id', async (req, reply) => {
    const m = await carregar(req, reply); if (!m) return;
    if (!podeConferir(req, m)) return reply.code(403).send({ erro: 'Só quem criou ou a gerência altera esta missão.', codigo: 'permissao' });
    const b = req.body || {};
    if (b.prazo && !YMD.test(b.prazo)) return erro(reply, 400, 'Prazo inválido.');
    if (b.hora && !HORA.test(b.hora)) return erro(reply, 400, 'Hora inválida.');
    let novoResp = null;
    if (b.resp && b.resp !== m.resp) {
      novoResp = membrosAtivos(store.config()).find((p) => p.id === b.resp);
      if (!novoResp) return erro(reply, 400, 'Pessoa inválida.');
    }
    const r = await store.gravar('missoes', req.params.id, (a) => {
      const o = { ...a };
      if (b.titulo !== undefined) { const t = txt(b.titulo, 200); if (t) o.titulo = t; }
      if (b.desc !== undefined) o.desc = txt(b.desc, 4000);
      if (b.prazo) o.prazo = b.prazo;
      if (b.hora !== undefined) o.hora = HORA.test(b.hora || '') ? b.hora : '';
      if (b.prioridade) o.prioridade = b.prioridade === 'urgente' ? 'urgente' : 'normal';
      if (b.conferir !== undefined && o.tipo !== 'aviso') o.conferir = !!b.conferir;
      if (b.passos !== undefined) o.passos = limparPassos(b.passos, a.passos || []);
      if (b.vinculo !== undefined) o.vinculo = limparVinculo(b.vinculo);
      if (b.tela !== undefined) { if (TELAS.includes(b.tela)) o.tela = b.tela; else delete o.tela; }
      if (novoResp) { o.resp = novoResp.id; o.respNome = novoResp.nome || ''; }
      return o;
    }, meta(req));
    if (novoResp) await avisarNova(r);
    return { ok: true };
  });

  // ---------- cancelar (fica no histórico) ----------
  app.delete('/api/missoes/:id', async (req, reply) => {
    const m = await carregar(req, reply); if (!m) return;
    if (!podeConferir(req, m)) return reply.code(403).send({ erro: 'Só quem criou ou a gerência cancela esta missão.', codigo: 'permissao' });
    await store.gravar('missoes', req.params.id, (a) => ({ ...a, status: 'cancelada', despachos: [...(a.despachos || []), { tipo: 'cancelada', texto: txt(req.body?.texto, 500), por: req.usuario.id, porNome: req.usuario.nome, em: new Date().toISOString() }] }), meta(req));
    return { ok: true };
  });

  // ---------- apagar de vez (só administração) ----------
  // A missão que nasce sozinha (regra ou rotina) deixa só uma marca vazia e escondida, para o sistema não criar de novo.
  app.post('/api/missoes/:id/apagar', async (req, reply) => {
    const m = await carregar(req, reply); if (!m) return;
    if (papelDe(req) !== 'admin') return reply.code(403).send({ erro: 'Só a administração apaga missões.', codigo: 'permissao' });
    if (m.aprovacao && m.status === 'aberta') return erro(reply, 409, 'Aprove ou recuse o pedido antes de apagar esta missão.');
    if (m.auto || m.rotinaId) {
      const auto = m.auto && { ...m.auto, ...(m.auto.regra === 'atraso' && !m.auto.parcelas ? { parcelas: [req.params.id.slice('a_atraso_'.length)], cliente: m.vinculo?.id || '' } : {}) };
      await store.gravar('missoes', req.params.id, () => ({ apagada: true, status: 'apagada', apagadaEm: new Date().toISOString(), ...(auto ? { auto } : {}), ...(m.rotinaId ? { rotinaId: m.rotinaId } : {}) }), { ...meta(req), acao: 'apagou' });
    } else await store.apagar('missoes', req.params.id, meta(req));
    return { ok: true };
  });

  // ---------- passos (quem é responsável marca) ----------
  app.post('/api/missoes/:id/passo', async (req, reply) => {
    const m = await carregar(req, reply); if (!m) return;
    if (!ehResp(req, m)) return reply.code(403).send({ erro: 'Esta missão não é sua.', codigo: 'permissao' });
    if (m.status !== 'aberta') return erro(reply, 409, 'Esta missão não está aberta.');
    const i = Number(req.body?.i);
    if (!Number.isInteger(i) || !m.passos?.[i]) return erro(reply, 400, 'Passo inválido.');
    await store.gravar('missoes', req.params.id, (a) => ({ ...a, passos: a.passos.map((p, k) => (k === i ? { ...p, ok: !!req.body.ok } : p)) }), meta(req));
    return { ok: true };
  });

  // ---------- despacho ----------
  app.post('/api/missoes/:id/despacho', async (req, reply) => {
    const m = await carregar(req, reply); if (!m) return;
    if (!ehResp(req, m)) return reply.code(403).send({ erro: 'Esta missão não é sua.', codigo: 'permissao' });
    const tipo = req.body?.tipo;
    const texto = txt(req.body?.texto, 2000);
    if (!DESPACHOS[tipo]) return erro(reply, 400, 'Escolha uma opção de despacho.');
    if (m.status === 'conferir') return erro(reply, 409, 'Esta missão está aguardando a conferência de quem criou.');
    if (m.status !== 'aberta') return erro(reply, 409, 'Esta missão já foi encerrada.');
    if (m.aprovacao && ['resolvido', 'naoaplica'].includes(tipo)) return erro(reply, 400, 'Esta missão é um pedido de aprovação: use os botões Aprovar ou Recusar.');
    if ((tipo === 'ciente') !== (m.tipo === 'aviso')) return erro(reply, 400, m.tipo === 'aviso' ? 'Confirme que leu o aviso.' : 'Opção inválida.');
    if (['parcial', 'amanha', 'ajuda', 'naoaplica'].includes(tipo) && !texto) return erro(reply, 400, 'Escreva o despacho: o que foi feito ou o motivo.');
    const config = store.config();
    const hoje = agoraLocal().data;
    let alertaAdiamento = false;
    const r = await store.gravar('missoes', req.params.id, (a) => {
      const o = { ...a };
      const d = { tipo, texto, por: req.usuario.id, porNome: req.usuario.nome, em: new Date().toISOString() };
      if (tipo === 'resolvido') o.status = a.conferir ? 'conferir' : 'encerrada';
      else if (tipo === 'naoaplica') o.status = 'conferir';
      else if (tipo === 'ciente') o.status = 'encerrada';
      else if (tipo === 'amanha') {
        d.prazoAntes = a.prazo;
        o.prazo = proximoDiaUtil(config, hoje);
        d.prazoNovo = o.prazo;
        o.adiamentos = (a.adiamentos || 0) + 1;
        if (o.adiamentos >= 3) { o.alerta = true; alertaAdiamento = o.adiamentos === 3; }
      } else if (tipo === 'ajuda') o.ajuda = true;
      if (tipo !== 'ajuda' && tipo !== 'amanha') o.ajuda = false;
      if (o.status === 'encerrada') o.encerradaEm = d.em;
      o.despachos = [...(a.despachos || []), d];
      return o;
    }, meta(req));
    // Avisos para quem criou e para a gerência.
    const criador = r.criadoPor && r.criadoPor !== 'sistema' ? [r.criadoPor] : [];
    const nome = req.usuario.nome;
    if (tipo === 'ajuda') await avisos.notificar({ usuarios: criador, papeis: ['admin', 'gerente'] }, { titulo: `${nome} pediu ajuda`, corpo: `${r.titulo}: ${texto}`, url, tag: 'missao', item: sobre(req.params.id) }, { excetoUsuario: req.usuario.id });
    else if (alertaAdiamento) await avisos.notificar({ usuarios: criador, papeis: ['admin', 'gerente'] }, { titulo: 'Missão adiada 3 vezes', corpo: `${nome}: ${r.titulo}`, url, tag: 'missao', item: sobre(req.params.id) }, { excetoUsuario: req.usuario.id });
    else if (r.status === 'conferir') await avisos.notificar({ usuarios: criador.length ? criador : [], papeis: criador.length ? [] : ['admin', 'gerente'] }, { titulo: 'Missão para conferir', corpo: `${nome}: ${r.titulo} (${DESPACHOS[tipo]})`, url, tag: 'missao', item: sobre(req.params.id) }, { excetoUsuario: req.usuario.id });
    return { ok: true, status: r.status, prazo: r.prazo };
  });

  // ---------- conferência (quem criou ou a gerência): encerrar ou devolver ----------
  app.post('/api/missoes/:id/conferir', async (req, reply) => {
    const m = await carregar(req, reply); if (!m) return;
    if (!podeConferir(req, m)) return reply.code(403).send({ erro: 'Só quem criou ou a gerência confere esta missão.', codigo: 'permissao' });
    const acao = req.body?.acao;
    const texto = txt(req.body?.texto, 2000);
    if (!['encerrar', 'devolver'].includes(acao)) return erro(reply, 400, 'Ação inválida.');
    if (m.status === 'encerrada' || m.status === 'cancelada') return erro(reply, 409, 'Esta missão já foi encerrada.');
    if (acao === 'devolver' && !texto) return erro(reply, 400, 'Diga o que falta para devolver a missão.');
    const r = await store.gravar('missoes', req.params.id, (a) => {
      const em = new Date().toISOString();
      const o = { ...a, status: acao === 'encerrar' ? 'encerrada' : 'aberta', despachos: [...(a.despachos || []), { tipo: acao === 'encerrar' ? 'conferida' : 'devolvida', texto, por: req.usuario.id, porNome: req.usuario.nome, em }] };
      if (acao === 'encerrar') o.encerradaEm = em;
      return o;
    }, meta(req));
    if (acao === 'devolver') await avisos.notificar({ membros: [r.resp] }, { titulo: 'Missão devolvida', corpo: `${r.titulo}: ${texto}`, url, tag: 'missao', item: sobre(req.params.id) });
    return { ok: true };
  });

  // ---------- rotinas e missões automáticas ----------
  async function rodada() {
    const config = store.config();
    const { data: hoje } = agoraLocal();
    let criadas = 0;
    const membros = membrosAtivos(config);
    // Rotinas (missões que se repetem).
    const h = horariosClinica(config);
    const dw = diaSemana(hoje);
    const ultimoDia = new Date(Date.UTC(+hoje.slice(0, 4), +hoje.slice(5, 7), 0)).getUTCDate();
    for (const { id, data: r } of await store.listar('rotinas')) {
      if (!r || r.ativo === false) continue;
      let hojeSim = false;
      if (r.freq === 'semanal') hojeSim = (r.dias || []).map(Number).includes(dw);
      else if (r.freq === 'mensal') hojeSim = Math.min(Number(r.diaMes) || 1, ultimoDia) === +hoje.slice(8, 10);
      else hojeSim = !!h[dw]?.aberto;
      if (!hojeSim) continue;
      const alvo = r.funcao ? membros.filter((p) => (p.funcao || 'aplicadora') === r.funcao) : membros.filter((p) => (r.resp || []).includes(p.id));
      for (const p of alvo) {
        const mid = `r_${id}_${hoje}_${p.id}`.slice(0, 80);
        if (!idValido(mid)) continue;
        if (await criar(mid, montarMissao({ ...r, prazo: hoje, rotinaId: id }, p, { id: r.criadoPor || 'sistema', nome: r.criadoPorNome || SISTEMA.nome }), SISTEMA)) criadas++;
      }
    }
    criadas += await regrasAutomaticas(config, hoje, membros);
    await concluirFeitas();
    return criadas;
  }

  // ---------- concluir sozinha ----------
  // Só as ações que o sistema consegue conferir; abrir a tela não conta. As escritas à mão seguem no Despachar.
  const um = async (sql, params) => (await ctx.db.query(sql, params)).rows[0];
  const FEITA = {
    atraso: async (m) => !(await um("select 1 from docs where col = 'pagamentos' and id = any($1::text[]) and data->>'status' = 'pendente' and data->>'vencimento' < $2 limit 1",
      [m.auto.parcelas || [m.id.slice('a_atraso_'.length)], agoraLocal().data])),
    lead: async (m) => {
      const l = m.vinculo?.tipo === 'lead' ? await store.obter('leads', m.vinculo.id) : null;
      return !!l && (!!l.ultimoContato || (l.etapa || 'novo') !== 'novo' || (l.historico || []).some((h) => h.canal));
    },
    semagenda: async (m) => !!(await um("select 1 from docs where col = 'agendamentos' and data->>'pacoteId' = $1 and coalesce(data->>'status','') <> 'cancelado' limit 1", [m.id.slice('a_semagenda_'.length)])),
    estoque: async (m) => {
      const p = await store.obter('produtos', m.auto.produto);
      if (!p || !/^[0-9.]+$/.test(String(p.minimo ?? ''))) return false;
      const { saldo } = await um("select coalesce(sum((data->>'qtd')::numeric), 0) as saldo from docs where col = 'movEstoque' and data->>'produtoId' = $1 and (data->>'qtd') ~ '^-?[0-9.]+$'", [m.auto.produto]);
      return Number(saldo) > Number(p.minimo);
    },
    // O identificador da missão é d_<pedido>_<pessoa>.
    pedidoDireito: async (m) => (await store.obter('pedidosDireitos', m.id.split('_')[1] || ''))?.status === 'respondido',
  };

  async function concluirFeitas(regra) {
    const { rows } = await ctx.db.query("select id, data from docs where col = 'missoes' and data->>'status' = 'aberta' and data->'auto'->>'regra' = any($1::text[])", [regra ? [regra] : Object.keys(FEITA)]);
    for (const { id, data: m } of rows) {
      // Quem conferiu e devolveu disse que ainda falta: só o despacho fecha.
      if (devolvida(m) || !(await FEITA[m.auto.regra]({ ...m, id }))) continue;
      let mudou = false;
      const r = await store.gravar('missoes', id, (a) => { if (a?.status !== 'aberta') return a; mudou = true; return m.auto.regra === 'atraso' ? feitaPeloSistema(a, 'paga', 'As parcelas desta missão não estão mais em atraso.') : feitaPeloSistema(a, 'feita', 'A ação pedida foi registrada no sistema.'); }, { usuario: SISTEMA, acao: 'concluiu (ação feita)' });
      if (mudou && r.status === 'conferir') await avisos.notificar({ papeis: ['admin', 'gerente'] }, { titulo: 'Missão para conferir', corpo: r.titulo, url, tag: 'missao', item: sobre(id) });
    }
  }
  const GATILHO = { pagamentos: 'atraso', leads: 'lead', agendamentos: 'semagenda', movEstoque: 'estoque', produtos: 'estoque', pedidosDireitos: 'pedidoDireito' };
  store.aoGravar(({ col }) => (GATILHO[col] ? concluirFeitas(GATILHO[col]) : null));

  // Cobrança: uma missão por cliente, que acompanha as parcelas e fecha sozinha quando a dívida acaba.
  // O fechamento vale mesmo com a regra desligada, para não sobrar missão de parcela já paga.
  async function cobrancas(r, hoje, respDe, desde) {
    const { rows: ms } = await ctx.db.query("select id, data from docs where col = 'missoes' and id like 'a\\_atraso\\_%' order by id");
    const missoes = ms.map((m) => ({ ...m.data, id: m.id }));
    if (!r.on && !missoes.some((m) => m.status === 'aberta' || m.status === 'conferir')) return 0;
    const dias = Math.max(1, Math.min(60, Number(r.dias) || 3));
    const [ate, de] = r.on ? [somarDias(hoje, -dias), somarDias(desde(r), -dias)] : ['', '9999-12-31'];
    const jaCobradas = missoes.flatMap((m) => m.auto?.parcelas || [m.id.slice('a_atraso_'.length)]);
    const { rows } = await ctx.db.query(
      `select id, data from docs where col = 'pagamentos' and data->>'status' = 'pendente' and data->>'vencimento' < $1
         and ((data->>'vencimento' <= $2 and data->>'vencimento' >= $3) or id = any($4::text[])) order by data->>'vencimento', id`, [hoje, ate, de, jaCobradas]);
    const atrasadas = rows.map(({ id, data: p }) => ({ ...p, id, nova: p.vencimento <= ate && p.vencimento >= de }));
    const porId = new Map(atrasadas.map((p) => [p.id, p]));
    const plano = planejarCobrancas({ atrasadas, missoes });
    const nomeDe = async (id) => (id && idValido(id) ? (await store.obter('clientes', id))?.nome || '' : '');
    const texto = async (x) => textoCobranca(x.parcelas.map((i) => porId.get(i)).filter(Boolean), await nomeDe(x.clienteId));
    const grava = (id, fn, acao) => store.gravar('missoes', id, (a) => (a && ['aberta', 'conferir'].includes(a.status) ? fn(a) : a), { usuario: SISTEMA, acao });
    const nota = (a, tipo, t) => ({ despachos: [...(a.despachos || []), { tipo, texto: t, por: 'sistema', porNome: SISTEMA.nome, em: new Date().toISOString() }] });
    for (const id of plano.fechar) await grava(id, (a) => (a.status === 'conferir' || (a.conferir && devolvida(a)) ? a : feitaPeloSistema(a, 'paga', 'As parcelas desta missão não estão mais em atraso.')), 'fechou (parcelas pagas)');
    for (const { id } of plano.juntar) await grava(id, (a) => ({ ...a, ...nota(a, 'cancelada', 'Juntada na missão única de cobrança desta cliente.'), status: 'cancelada' }), 'juntou na cobrança da cliente');
    for (const x of plano.atualizar) {
      const t = await texto(x);
      // Título ou descrição que a gerência reescreveu ficam como estão.
      await grava(x.id, (a) => ({ ...a, ...(TITULO_COBRANCA.test(a.titulo || '') ? t : {}), auto: { regra: 'atraso', cliente: x.clienteId, parcelas: x.parcelas } }), 'atualizou as parcelas');
    }
    let n = 0;
    const p = respDe({ ...r, funcaoPadrao: 'vendas' });
    for (const x of p ? plano.criar : []) {
      const t = await texto(x);
      const m = montarMissao({
        ...t, prazo: hoje, passos: ['Contato feito com a cliente', 'Combinado novo pagamento ou registrado o motivo'],
        vinculo: x.clienteId ? { tipo: 'cliente', id: x.clienteId, nome: await nomeDe(x.clienteId) } : null,
        auto: { regra: 'atraso', cliente: x.clienteId, parcelas: x.parcelas },
      }, p, SISTEMA);
      if (idValido(x.id) && await criar(x.id, m, SISTEMA)) n++;
    }
    return n;
  }

  // Cada regra mantém no máximo 30 missões abertas (as próximas entram conforme alguma fecha) e só olha registros criados depois de ser ligada,
  // para não inundar a equipe com o passado migrado do sistema antigo.
  async function regrasAutomaticas(config, hoje, membros) {
    const auto = config.missoes?.auto || {};
    const db = ctx.db;
    let n = 0;
    const respDe = (regra, preferido) => membros.find((p) => p.id === preferido) || membros.find((p) => p.id === regra.resp)
      || membros.find((p) => (p.funcao || 'aplicadora') === (regra.funcaoPadrao || 'vendas'));
    const desde = (regra) => (YMD.test(regra.desde || '') ? regra.desde : hoje);
    const nomeCli = async (id) => (id && idValido(id) ? (await store.obter('clientes', id))?.nome || '' : '');
    // Quantas ainda cabem: 30 menos as que a equipe ainda não fechou.
    const vagas = async (regra) => Math.max(0, 30 - (await db.query("select count(*)::int as n from docs where col = 'missoes' and data->'auto'->>'regra' = $1 and data->>'status' in ('aberta','conferir')", [regra])).rows[0].n);
    async function nova(chave, regra, base, preferido) {
      const p = respDe(regra, preferido);
      if (!p) return;
      const id = `a_${chave}`.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 80);
      if (await criar(id, montarMissao({ prioridade: 'normal', prazo: hoje, ...base, auto: { regra: chave.split('_')[0] } }, p, SISTEMA), SISTEMA)) n++;
    }

    n += await cobrancas(auto.atraso || {}, hoje, respDe, desde);
    if (auto.semAgenda?.on) {
      const r = auto.semAgenda;
      const { rows } = await db.query(
        `select p.id, p.data from docs p where p.col = 'pacotes' and coalesce(p.data->>'status','') <> 'cancelado' and coalesce(p.data->>'importado','') <> 'true'
           and p.criado_em >= $1::date and p.criado_em < now() - interval '2 days'
           and not exists (select 1 from docs a where a.col = 'agendamentos' and a.data->>'pacoteId' = p.id)
           and not exists (select 1 from docs m where m.col = 'missoes' and m.id = left('a_semagenda_' || p.id, 80)) order by p.criado_em limit $2`, [desde(r), await vagas('semagenda')]);
      for (const { id, data: p } of rows) {
        const nome = await nomeCli(p.clienteId);
        await nova(`semagenda_${id}`, { ...r, funcaoPadrao: 'vendas' }, {
          titulo: `Agendar 1ª sessão${nome ? `: ${nome}` : ''}`,
          desc: `A cliente comprou ${p.nome || 'um pacote'} e ainda não tem sessão marcada.`,
          vinculo: p.clienteId ? { tipo: 'cliente', id: p.clienteId, nome } : null,
        }, p.vendedorId);
      }
    }
    // Cadastro do site com cupom: sem contato registrado em 24h, vira missão para vendas (vale mesmo com a regra geral
    // desligada, porque o cupom vence em poucos dias). A chave é a mesma da regra geral, então não duplica.
    {
      const { rows } = await db.query(
        `select id, data from docs where col = 'leads' and data->>'origem' = $1 and coalesce(data->>'etapa','novo') = 'novo'
           and coalesce(data->>'ultimoContato','') = '' and coalesce(data->'cupomSite'->>'usadoEm','') = ''
           and data->'consentimentos'->'marketing'->>'aceito' = 'true'
           and data->'cupomSite'->>'fim' >= $2 and data->>'cadastroSiteEm' < $3
           and not exists (select 1 from docs m where m.col = 'missoes' and m.id = left('a_lead_' || docs.id, 80)) limit 30`, [ORIGEM_CADASTRO, hoje, new Date(Date.now() - 24 * 3600e3).toISOString()]);
      for (const { id, data: l } of rows) {
        await nova(`lead_${id}`, { ...(auto.leadSemContato || {}), funcaoPadrao: 'vendas' }, {
          titulo: `Fazer o primeiro contato: ${l.nome || 'lead'}`,
          desc: `Cadastrou-se no site há mais de 24 horas e ainda não tem contato registrado. Cupom ${l.cupomSite.codigo}, válido até ${l.cupomSite.fim.split('-').reverse().join('/')}.${l.tel ? ` Telefone: ${l.tel}.` : ''}`,
          vinculo: { tipo: 'lead', id, nome: l.nome || '' },
          passos: ['Contato feito', 'Registrado no histórico do lead'],
        }, l.responsavelId);
      }
    }
    if (auto.leadSemContato?.on) {
      const r = auto.leadSemContato; const horas = Math.max(1, Math.min(240, Number(r.horas) || 24));
      const { rows } = await db.query(
        `select id, data from docs where col = 'leads' and coalesce(data->>'etapa','novo') = 'novo'
           and jsonb_array_length(coalesce(data->'historico','[]'::jsonb)) = 0
           and criado_em >= $1::date and criado_em < now() - ($2::text || ' hours')::interval
           and not exists (select 1 from docs m where m.col = 'missoes' and m.id = left('a_lead_' || docs.id, 80)) order by criado_em limit $3`, [desde(r), String(horas), await vagas('lead')]);
      for (const { id, data: l } of rows) {
        await nova(`lead_${id}`, { ...r, funcaoPadrao: 'vendas' }, {
          titulo: `Fazer o primeiro contato: ${l.nome || 'lead'}`,
          desc: `Lead${l.origem ? ` de ${l.origem}` : ''} sem nenhum contato registrado há mais de ${horas} horas.${l.tel ? ` Telefone: ${l.tel}.` : ''}`,
          vinculo: { tipo: 'lead', id, nome: l.nome || '' },
          passos: ['Contato feito', 'Registrado no histórico do lead'],
        }, l.responsavelId);
      }
    }
    if (auto.npsBaixo?.on) {
      const r = auto.npsBaixo;
      const { rows } = await db.query(
        `select id, data from docs where col = 'nps' and (data->>'nota') ~ '^[0-9]+$' and (data->>'nota')::int <= 6
           and coalesce(data->>'data','') >= $1
           and not exists (select 1 from docs m where m.col = 'missoes' and m.id = left('a_nps_' || docs.id, 80)) order by criado_em limit $2`, [desde(r), await vagas('nps')]);
      for (const { id, data: x } of rows) {
        const nome = await nomeCli(x.clienteId);
        await nova(`nps_${id}`, { ...r, funcaoPadrao: 'gerente' }, {
          titulo: `Ligar para cliente insatisfeita${nome ? `: ${nome}` : ''}`,
          desc: `Nota ${x.nota} no NPS${x.comentario ? `: "${String(x.comentario).slice(0, 300)}"` : ''}. Entenda o que aconteceu e registre o combinado.`,
          vinculo: x.clienteId ? { tipo: 'cliente', id: x.clienteId, nome } : null,
          prioridade: 'urgente',
        });
      }
    }
    if (auto.estoque?.on) {
      const r = auto.estoque;
      const { rows } = await db.query(
        `select p.id, p.data, coalesce((select sum((m.data->>'qtd')::numeric) from docs m where m.col = 'movEstoque' and m.data->>'produtoId' = p.id and (m.data->>'qtd') ~ '^-?[0-9.]+$'), 0) as saldo
           from docs p where p.col = 'produtos' and coalesce(p.data->>'ativo','true') <> 'false' and (p.data->>'minimo') ~ '^[0-9.]+$'`);
      // Compra que a administração apagou só volta depois que o estoque subir e cair de novo.
      const apagadas = (await db.query("select id, data->'auto'->>'produto' as produto from docs where col = 'missoes' and data->>'status' = 'apagada' and data->'auto'->>'regra' = 'estoque'")).rows;
      for (const { id, data: p, saldo } of rows) {
        const marcas = apagadas.filter((x) => x.produto === id);
        if (Number(saldo) > Number(p.minimo)) { for (const x of marcas) await store.apagar('missoes', x.id, { usuario: SISTEMA }); continue; }
        if (marcas.length) continue;
        const { rows: abertas } = await db.query(
          "select 1 from docs where col = 'missoes' and data->'auto'->>'produto' = $1 and data->>'status' in ('aberta','conferir') limit 1", [id]);
        if (abertas.length) continue;
        const pp = respDe({ ...r, funcaoPadrao: 'gerente' });
        if (!pp) continue;
        const mid = `a_estoque_${id}_${Date.now().toString(36)}`.slice(0, 80);
        if (await criar(mid, montarMissao({ titulo: `Comprar ${p.nome || 'insumo'}`, desc: `Saldo ${Number(saldo)} ${p.unidade || ''}, mínimo ${p.minimo}.`, prazo: hoje, auto: { regra: 'estoque', produto: id } }, pp, SISTEMA), SISTEMA)) n++;
      }
    }
    return n;
  }

  // Configuração das missões (quem gerencia): regras automáticas e se a equipe cria missões para si.
  const REGRAS = ['atraso', 'semAgenda', 'leadSemContato', 'npsBaixo', 'estoque'];
  app.post('/api/missoes/config', async (req, reply) => {
    const config = store.config();
    if (!gerir(papelDe(req), config)) return reply.code(403).send({ erro: 'Sem permissão.', codigo: 'permissao' });
    const b = req.body || {};
    const antes = config.missoes?.auto || {};
    const { data: hoje } = agoraLocal();
    const auto = {};
    for (const k of REGRAS) {
      const r = b.auto?.[k] || {};
      const on = !!r.on;
      auto[k] = {
        on,
        desde: on ? (antes[k]?.on && antes[k]?.desde ? antes[k].desde : hoje) : '',
        resp: membrosAtivos(config).some((p) => p.id === r.resp) ? r.resp : '',
        ...(k === 'atraso' ? { dias: Math.max(1, Math.min(60, Number(r.dias) || 3)) } : {}),
        ...(k === 'leadSemContato' ? { horas: Math.max(1, Math.min(240, Number(r.horas) || 24)) } : {}),
      };
    }
    const missoes = { criarParaSi: !!b.criarParaSi, auto };
    await store.gravar('config', 'clinica', (a) => ({ ...(a || {}), missoes }), { usuario: req.usuario, ip: req.ip, acao: 'configurou as missões' });
    rodada().catch(() => {});
    return { ok: true };
  });

  ctx.rodadaMissoes = rodada;
  app.post('/api/missoes/rodar', async (req, reply) => {
    if (!gerir(papelDe(req), store.config())) return reply.code(403).send({ erro: 'Sem permissão.', codigo: 'permissao' });
    return { ok: true, criadas: await rodada() };
  });
}
