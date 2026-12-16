// Equipe (RH): registro de jornada, ausências ligadas à agenda, ciência de avaliações e comissões,
// documentos da equipe e dos candidatos e pesquisa de clima anônima.
// Folha de pagamento, eSocial, FGTS e INSS ficam com o contador: aqui só o que organiza a gestão.
import crypto from 'node:crypto';
import { papelDoUsuario, pode } from '../permissions.js';
import { idValido } from '../store.js';
import { novoId } from '../seguranca.js';
import { agoraLocal } from '../agenda.js';
import { conteudoConfere } from './arquivos.js';

const YMD = /^\d{4}-\d{2}-\d{2}$/;
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const txt = (v, max) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
const nomeArq = (v, max) => String(v ?? '').replace(/[\u0000-\u001f<>"\\/]/g, ' ').trim().slice(0, max);
const TIPOS_ARQ = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const MAX_BYTES = 5 * 1024 * 1024;

// Marcações do registro de jornada e o que pode vir depois de cada uma.
export const MARCAS = { entrada: 'Entrada', pausa: 'Saída para intervalo', volta: 'Volta do intervalo', saida: 'Saída' };
const PROXIMA = { '': ['entrada'], entrada: ['pausa', 'saida'], pausa: ['volta'], volta: ['pausa', 'saida'], saida: ['entrada'] };

// Tipos de ausência. "Motivo na agenda" é o que a equipe vê no bloqueio: atestado e afastamento
// são dados de saúde, então a agenda mostra só "Ausência".
export const AUSENCIAS = {
  ferias: { nome: 'Férias', agenda: 'Férias' },
  folga: { nome: 'Folga', agenda: 'Folga' },
  atestado: { nome: 'Atestado médico', agenda: 'Ausência' },
  falta: { nome: 'Falta', agenda: 'Ausência' },
  afastamento: { nome: 'Afastamento', agenda: 'Ausência' },
  licenca: { nome: 'Licença', agenda: 'Ausência' },
  curso: { nome: 'Curso ou treinamento', agenda: 'Treinamento' },
};

// Marcações em ordem: confere se a sequência faz sentido (entrada → intervalo → volta → saída).
export function marcasValidas(marcas) {
  let ant = '';
  for (const m of marcas) {
    if (!PROXIMA[ant]?.includes(m.t)) return false;
    ant = m.t;
  }
  for (let i = 1; i < marcas.length; i++) if (marcas[i].h < marcas[i - 1].h) return false;
  return true;
}

// Minutos trabalhados num dia (entrada até saída, sem os intervalos). Dia em aberto conta até a última marcação.
export function minutosTrabalhados(marcas) {
  const min = (h) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
  let total = 0; let ini = null;
  for (const m of marcas || []) {
    if (m.t === 'entrada' || m.t === 'volta') ini = min(m.h);
    else if (ini != null) { total += Math.max(0, min(m.h) - ini); ini = null; }
  }
  return total;
}

// Dados pessoais da equipe saíram das configurações (que toda a equipe lê) para "rhFichas" (só RH).
// Roda uma vez ao ligar o servidor; não apaga nada que já esteja na ficha.
export async function migrarDadosEquipe(store, log = console) {
  const c = store.config() || {};
  const com = (c.profissionais || []).filter((p) => p && p.id && p.dados && Object.values(p.dados).some(Boolean));
  if (!(c.profissionais || []).some((p) => p && 'dados' in p)) return 0;
  const meta = { usuario: { id: null, nome: 'Sistema (dados da equipe para o RH)' }, acao: 'moveu os dados pessoais da equipe para Gestão > Equipe' };
  for (const p of com) {
    if (!idValido(p.id)) continue;
    await store.gravar('rhFichas', p.id, (a) => {
      const f = { ...(a || {}) };
      for (const [k, v] of Object.entries(p.dados)) if (v && !f[k]) f[k] = v;
      return f;
    }, meta);
  }
  await store.gravar('config', 'clinica', (a) => ({ ...a, profissionais: (a.profissionais || []).map((p) => { if (!p || !('dados' in p)) return p; const { dados, ...r } = p; return r; }) }), meta);
  log.log?.(`Dados pessoais de ${com.length} pessoa(s) da equipe movidos para o RH.`);
  return com.length;
}

export default async function rotasRh(app, { db, store }) {
  const papel = (req) => papelDoUsuario(req.usuario, store.config());
  const ehRh = (req) => pode(papel(req), 'rh', store.config());
  const negar = (reply, msg = 'Só a administração e quem cuida da equipe podem fazer isto.') => reply.code(403).send({ erro: msg, codigo: 'permissao' });
  const meta = (req, acao) => ({ usuario: req.usuario, ip: req.ip, acao });
  const membroOk = (id) => (store.config().profissionais || []).some((p) => p.id === id);

  // ---------- registro de jornada (controle interno) ----------
  // A hora vem do servidor (horário de Brasília): ninguém escolhe a hora da própria marcação.
  app.post('/api/rh/jornada', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (req, reply) => {
    const membroId = req.usuario.membro_id;
    if (!membroId) return reply.code(400).send({ erro: 'Este login não está ligado a uma pessoa da equipe.' });
    const t = String(req.body?.tipo || '');
    if (!MARCAS[t]) return reply.code(400).send({ erro: 'Marcação inválida.' });
    const { data, min } = agoraLocal();
    const h = `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
    try {
      const doc = await store.gravar('rhJornada', `${data}_${membroId}`, (a) => {
        const d = a || { resp: membroId, data, marcas: [] };
        const ult = d.marcas[d.marcas.length - 1]?.t || '';
        if (!PROXIMA[ult].includes(t)) throw Object.assign(new Error('seq'), { status: 409, ult });
        return { ...d, marcas: [...d.marcas, { t, h, em: new Date().toISOString() }] };
      }, meta(req, `registrou ${MARCAS[t].toLowerCase()} às ${h}`));
      return { ok: true, h, doc };
    } catch (e) {
      if (e.status === 409) return reply.code(409).send({ erro: e.ult ? `A última marcação de hoje foi "${MARCAS[e.ult]}". Escolha a próxima marcação.` : 'Comece o dia com a entrada.' });
      throw e;
    }
  });

  // Ajuste pelo RH (esqueceu de marcar, marcou errado): fica registrado quem ajustou, quando e por quê.
  app.put('/api/rh/jornada/:id', async (req, reply) => {
    if (!ehRh(req)) return negar(reply);
    const id = String(req.params.id);
    const m = /^(\d{4}-\d{2}-\d{2})_(.+)$/.exec(id);
    if (!m || !idValido(id) || !membroOk(m[2])) return reply.code(400).send({ erro: 'Dia ou pessoa inválidos.' });
    const motivo = txt(req.body?.motivo, 300);
    if (motivo.length < 10) return reply.code(400).send({ erro: 'Explique o motivo do ajuste (mínimo 10 letras).' });
    const marcas = Array.isArray(req.body?.marcas) ? req.body.marcas.slice(0, 12).map((x) => ({ t: String(x?.t || ''), h: String(x?.h || '') })) : null;
    if (!marcas || marcas.some((x) => !MARCAS[x.t] || !HORA.test(x.h)) || !marcasValidas(marcas)) {
      return reply.code(400).send({ erro: 'Confira as marcações: horários em ordem, começando pela entrada e terminando na saída (intervalo e volta aos pares).' });
    }
    const doc = await store.gravar('rhJornada', id, (a) => {
      const d = a || { resp: m[2], data: m[1], marcas: [] };
      const ajustes = [...(d.ajustes || []), { em: new Date().toISOString(), por: req.usuario.nome, motivo, antes: d.marcas.map((x) => `${x.h} ${MARCAS[x.t]}`).join(', ') || 'sem marcações' }].slice(-20);
      return { ...d, marcas: marcas.map((x) => ({ ...x, ajustada: true })), ajustes };
    }, meta(req, `ajustou o registro de jornada de ${m[1]}`));
    return { ok: true, doc };
  });

  // ---------- ausências (férias, folgas, atestados…) ----------
  app.post('/api/rh/ausencias', async (req, reply) => {
    if (!ehRh(req)) return negar(reply);
    const b = req.body || {};
    const tipo = String(b.tipo || '');
    if (!AUSENCIAS[tipo]) return reply.code(400).send({ erro: 'Tipo de ausência inválido.' });
    if (!idValido(b.membroId) || !membroOk(b.membroId)) return reply.code(400).send({ erro: 'Escolha a pessoa da equipe.' });
    const ini = String(b.ini || ''); const fim = String(b.fim || ini);
    if (!YMD.test(ini) || !YMD.test(fim) || fim < ini) return reply.code(400).send({ erro: 'Confira as datas de início e fim.' });
    const diaInteiro = b.diaInteiro !== false;
    const horaIni = String(b.horaIni || ''); const horaFim = String(b.horaFim || '');
    if (!diaInteiro && (!HORA.test(horaIni) || !HORA.test(horaFim) || horaFim <= horaIni || ini !== fim)) return reply.code(400).send({ erro: 'Ausência de parte do dia: um dia só, com hora de início e de fim.' });
    const id = novoId();
    let bloqueioId = '';
    if (b.bloquearAgenda !== false) {
      bloqueioId = `aus-${id}`;
      await store.gravar('bloqueios', bloqueioId, () => ({
        data: ini, dataFim: fim > ini ? fim : '', diaInteiro, horaIni: diaInteiro ? '' : horaIni, horaFim: diaInteiro ? '' : horaFim,
        profissionalId: b.membroId, motivo: AUSENCIAS[tipo].agenda, ausenciaId: id, criadoEm: agoraLocal().data,
      }), meta(req, 'bloqueou a agenda por ausência da equipe'));
    }
    const doc = {
      resp: b.membroId, tipo, ini, fim, diaInteiro, horaIni: diaInteiro ? '' : horaIni, horaFim: diaInteiro ? '' : horaFim,
      obs: txt(b.obs, 500), bloqueioId, criadoEm: new Date().toISOString(), criadoPor: req.usuario.nome,
    };
    await store.gravar('rhAusencias', id, () => doc, meta(req, `registrou ${AUSENCIAS[tipo].nome.toLowerCase()}`));
    // Sessões já marcadas com a pessoa no período: a tela avisa para remarcar.
    const { rows } = await db.query(
      "select id from docs where col = 'agendamentos' and data->>'profissionalId' = $1 and data->>'data' >= $2 and data->>'data' <= $3 and coalesce(data->>'status', '') not in ('cancelado', 'realizado', 'faltou')",
      [b.membroId, ini, fim],
    );
    return { ok: true, id, conflitos: rows.length };
  });

  app.delete('/api/rh/ausencias/:id', async (req, reply) => {
    if (!ehRh(req)) return negar(reply);
    if (!idValido(req.params.id)) return reply.code(400).send({ erro: 'Identificador inválido.' });
    const a = await store.obter('rhAusencias', req.params.id);
    if (!a) return reply.code(404).send({ erro: 'Ausência não encontrada.' });
    if (a.bloqueioId && idValido(a.bloqueioId) && await store.obter('bloqueios', a.bloqueioId)) await store.apagar('bloqueios', a.bloqueioId, meta(req));
    await store.apagar('rhAusencias', req.params.id, meta(req));
    return { ok: true };
  });

  // ---------- ciência da pessoa (avaliação, feedback, comissão do mês) ----------
  app.post('/api/rh/ciente', async (req, reply) => {
    const membroId = req.usuario.membro_id;
    const { col, id } = req.body || {};
    if (!membroId || !idValido(id) || !['rhAvaliacoes', 'comissoes'].includes(col)) return reply.code(400).send({ erro: 'Pedido inválido.' });
    const doc = await store.obter(col, id);
    const dono = col === 'comissoes' ? doc?.membroId : doc?.resp;
    if (!doc || dono !== membroId) return reply.code(404).send({ erro: 'Registro não encontrado.' });
    const resp = { em: new Date().toISOString(), por: req.usuario.nome, acordo: req.body.acordo !== false, obs: txt(req.body.obs, 500) };
    if (!resp.acordo && resp.obs.length < 5) return reply.code(400).send({ erro: 'Conte o que não confere, para a gestão conferir.' });
    // Gravação pelo servidor: a pessoa não tem acesso de escrita a estas coleções, só à própria ciência.
    await store.gravar(col, id, (a) => ({ ...a, ciencia: resp }), meta(req, resp.acordo ? 'deu ciência / de acordo' : 'contestou'));
    return { ok: true };
  });

  // Comissões já fechadas da própria pessoa (ela não lê o financeiro).
  app.get('/api/rh/minhas-comissoes', async (req) => {
    const membroId = req.usuario.membro_id;
    if (!membroId) return [];
    const { rows } = await db.query("select id, data from docs where col = 'comissoes' and data->>'membroId' = $1", [membroId]);
    return rows.map((r) => ({ id: r.id, mes: r.data.periodo || r.id.slice(0, 7), base: r.data.valorBase, pct: r.data.pct, bonus: r.data.bonus || 0, bonusObs: r.data.bonusObs || '', valor: r.data.valor, status: r.data.status, pagoEm: r.data.pagoEm || '', ciencia: r.data.ciencia || null, itens: (r.data.itens || []).slice(0, 400) }))
      .sort((a, b) => b.mes.localeCompare(a.mes)).slice(0, 12);
  });

  // ---------- documentos da equipe e dos candidatos ----------
  app.post('/api/rh/arquivos', { bodyLimit: 8 * 1024 * 1024, config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (req, reply) => {
    if (!ehRh(req)) return negar(reply);
    const b = req.body || {};
    const dono = { tipo: b.dono?.tipo === 'candidato' ? 'candidato' : 'membro', id: String(b.dono?.id || '') };
    if (!idValido(dono.id) || (dono.tipo === 'membro' ? !membroOk(dono.id) : !(await store.obter('rhCandidatos', dono.id)))) return reply.code(400).send({ erro: 'Pessoa não encontrada.' });
    const m = /^data:(application\/pdf|image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(b.arquivo || ''));
    if (!m) return reply.code(400).send({ erro: 'Envie um PDF ou uma imagem (JPG, PNG ou WEBP).' });
    const bytes = Buffer.from(m[2], 'base64');
    if (!bytes.length || bytes.length > MAX_BYTES) return reply.code(413).send({ erro: 'O arquivo é grande demais (máximo de 5 MB).' });
    if (!conteudoConfere(m[1], bytes)) return reply.code(400).send({ erro: 'O conteúdo do arquivo não confere com o tipo.' });
    const id = novoId();
    await db.query('insert into docs (col, id, data, atualizado_por) values ($1, $2, $3::jsonb, $4)', ['rhArquivosDados', id, JSON.stringify({ tipo: m[1], dados: m[2] }), req.usuario.id]);
    await store.gravar('rhDocs', id, () => ({
      dono, nome: nomeArq(b.nome, 120) || `documento.${TIPOS_ARQ[m[1]]}`, pasta: nomeArq(b.pasta, 60) || 'Documentos', validade: YMD.test(String(b.validade || '')) ? b.validade : '',
      tipo: m[1], bytes: bytes.length, criadoEm: new Date().toISOString(), criadoPor: req.usuario.nome,
    }), meta(req, 'anexou documento da equipe'));
    return { ok: true, id };
  });

  // O RH abre qualquer documento; a própria pessoa abre os dela (direito de acesso, LGPD art. 18).
  app.get('/api/rh/arquivos/:id', async (req, reply) => {
    if (!idValido(req.params.id)) return reply.code(400).send({ erro: 'Identificador inválido.' });
    const m = await store.obter('rhDocs', req.params.id);
    const proprio = m?.dono?.tipo === 'membro' && m.dono.id && m.dono.id === req.usuario.membro_id;
    if (!ehRh(req) && !proprio) return negar(reply, 'Sem acesso a este documento.');
    const { rows } = await db.query("select data from docs where col = 'rhArquivosDados' and id = $1", [req.params.id]);
    if (!rows[0] || !m || !TIPOS_ARQ[rows[0].data.tipo]) return reply.code(404).send({ erro: 'Documento não encontrado.' });
    const nome = String(m.nome || 'documento').replace(/[^\w.\- ]/g, '_');
    return reply.header('Cache-Control', 'private, no-store').header('X-Content-Type-Options', 'nosniff')
      .header('Content-Disposition', `${req.query?.baixar ? 'attachment' : 'inline'}; filename="${nome}"`).type(rows[0].data.tipo).send(Buffer.from(rows[0].data.dados, 'base64'));
  });

  app.delete('/api/rh/arquivos/:id', async (req, reply) => {
    if (!ehRh(req)) return negar(reply);
    if (!idValido(req.params.id)) return reply.code(400).send({ erro: 'Identificador inválido.' });
    await db.query("delete from docs where col = 'rhArquivosDados' and id = $1", [req.params.id]);
    if (await store.obter('rhDocs', req.params.id)) await store.apagar('rhDocs', req.params.id, meta(req));
    return { ok: true };
  });

  // ---------- pesquisa de clima (anônima) ----------
  // Quem respondeu fica guardado à parte, só como um código (para não responder duas vezes);
  // a resposta não leva nome, login nem hora. O resultado só aparece com 3 respostas ou mais.
  const quem = (pesquisaId, usuarioId) => `${pesquisaId}_${crypto.createHash('sha256').update(`${pesquisaId}:${usuarioId}`).digest('hex').slice(0, 24)}`;
  const MIN_RESPOSTAS = 3;

  app.get('/api/rh/clima/pendentes', async (req) => {
    const { rows } = await db.query("select id, data from docs where col = 'rhClima'");
    const abertas = rows.filter((r) => r.data.status === 'aberta' && Array.isArray(r.data.perguntas));
    const out = [];
    for (const r of abertas) if (!(await store.obter('rhClimaQuem', quem(r.id, req.usuario.id)))) out.push({ id: r.id, titulo: r.data.titulo, perguntas: r.data.perguntas });
    return out;
  });

  app.post('/api/rh/clima/:id/responder', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req, reply) => {
    if (!idValido(req.params.id)) return reply.code(400).send({ erro: 'Pesquisa inválida.' });
    const p = await store.obter('rhClima', req.params.id);
    if (!p || p.status !== 'aberta') return reply.code(404).send({ erro: 'Esta pesquisa não está aberta.' });
    const n = (p.perguntas || []).length;
    const notas = Array.isArray(req.body?.notas) ? req.body.notas.slice(0, n).map((x) => Number(x)) : [];
    if (notas.length !== n || notas.some((x) => !Number.isInteger(x) || x < 1 || x > 5)) return reply.code(400).send({ erro: 'Responda todas as perguntas (nota de 1 a 5).' });
    const qid = quem(req.params.id, req.usuario.id);
    if (await store.obter('rhClimaQuem', qid)) return reply.code(409).send({ erro: 'Você já respondeu esta pesquisa. Obrigado!' });
    // Grava direto no banco: sem histórico e sem aviso ao vivo (a hora da chegada poderia indicar quem respondeu).
    const ins = "insert into docs (col, id, data) values ($1, $2, $3::jsonb) on conflict (col, id) do nothing";
    await db.query(ins, ['rhClimaQuem', qid, JSON.stringify({ pesquisaId: req.params.id })]);
    await db.query(ins, ['rhClimaRespostas', novoId(), JSON.stringify({ pesquisaId: req.params.id, notas, comentario: txt(req.body?.comentario, 1000) })]);
    return { ok: true };
  });

  app.get('/api/rh/clima/:id/resultado', async (req, reply) => {
    if (!ehRh(req)) return negar(reply);
    if (!idValido(req.params.id)) return reply.code(400).send({ erro: 'Pesquisa inválida.' });
    const p = await store.obter('rhClima', req.params.id);
    if (!p) return reply.code(404).send({ erro: 'Pesquisa não encontrada.' });
    const { rows } = await db.query("select data from docs where col = 'rhClimaRespostas' and data->>'pesquisaId' = $1", [req.params.id]);
    if (rows.length < MIN_RESPOSTAS) return { n: rows.length, minimo: MIN_RESPOSTAS, poucas: true };
    const perguntas = (p.perguntas || []).map((t, i) => {
      const ns = rows.map((r) => r.data.notas?.[i]).filter((x) => Number.isInteger(x));
      return { t, media: ns.length ? Math.round(ns.reduce((s, x) => s + x, 0) / ns.length * 10) / 10 : null, baixas: ns.filter((x) => x <= 2).length };
    });
    // Comentários embaralhados: a ordem de chegada poderia indicar quem escreveu.
    const comentarios = rows.map((r) => r.data.comentario).filter(Boolean).sort(() => Math.random() - 0.5);
    return { n: rows.length, perguntas, comentarios };
  });
}
