// Recursos para a equipe: notificações no celular, agenda da aplicadora no calendário do celular (link .ics)
// e consulta de CNPJ (fornecedores).
import { token, sha256 } from '../seguranca.js';
import { papelDoUsuario, pode } from '../permissions.js';
import { urlBase } from './integracoes.js';
import { agoraLocal, somarDias } from '../agenda.js';

const icsTxt = (s) => String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const iniciais = (n) => String(n || '?').trim().split(/\s+/).filter(Boolean).slice(0, 3).map((w) => `${w[0].toUpperCase()}.`).join('');
const dobra = (linha) => { const out = []; let l = linha; while (Buffer.byteLength(l) > 74) { let i = 74; while (Buffer.byteLength(l.slice(0, i)) > 74) i--; out.push(l.slice(0, i)); l = ` ${l.slice(i)}`; } out.push(l); return out.join('\r\n'); };
const dt = (ymd, hhmm) => `${ymd.replace(/-/g, '')}T${String(hhmm || '00:00').replace(':', '')}00`;
const somaMin = (ymd, hhmm, min) => {
  const [h, m] = String(hhmm || '00:00').split(':').map(Number);
  const t = h * 60 + m + min;
  const d = somarDias(ymd, Math.floor(t / 1440));
  const r = ((t % 1440) + 1440) % 1440;
  return dt(d, `${String(Math.floor(r / 60)).padStart(2, '0')}:${String(r % 60).padStart(2, '0')}`);
};
const ST = { agendado: 'Agendado', confirmado: 'Confirmado', compareceu: 'Chegou', andamento: 'Em andamento', realizado: 'Realizado', faltou: 'Faltou' };

export default async function rotasEquipe(app, { db, cfg, store, avisos }) {
  // ---------- notificações no celular ----------
  app.get('/api/push/chave', async () => ({ chave: (await avisos.vapid()).pub }));
  app.get('/api/push/estado', async (req) => ({ inscricoes: await avisos.inscricoes(req.usuario) }));
  app.post('/api/push/inscrever', async (req, reply) => {
    try { await avisos.inscrever(req.usuario, req.body?.sub, req.headers['user-agent']); } catch (e) { return reply.code(e.status || 500).send({ erro: 'Não foi possível ativar as notificações neste aparelho.' }); }
    return { ok: true };
  });
  app.post('/api/push/sair', async (req) => { await avisos.sair(req.usuario, String(req.body?.endpoint || '')); return { ok: true }; });
  app.post('/api/push/teste', async (req) => ({ ok: true, enviados: await avisos.notificar({ usuarios: [req.usuario.id] }, { titulo: 'Notificações ativadas', corpo: 'Você vai receber aqui os avisos do sistema da clínica.', url: '/sistema#missoes', tag: 'teste', semHistorico: true }) }));

  // ---------- central de avisos (cada pessoa só vê e muda os próprios) ----------
  app.get('/api/avisos', async (req) => avisos.listar(req.usuario));
  app.post('/api/avisos/:id', async (req, reply) => {
    const bool = (v) => (typeof v === 'boolean' ? v : null);
    const ok = await avisos.marcar(req.usuario, req.params.id, { lido: bool(req.body?.lido), resolvido: bool(req.body?.resolvido) });
    return ok ? { ok: true } : reply.code(404).send({ erro: 'Aviso não encontrado.' });
  });

  // ---------- agenda no calendário do celular ----------
  // Cada pessoa gera o próprio link. Gerar de novo invalida o anterior. O link mostra só as iniciais
  // da cliente, as áreas e a sala (nada de telefone nem dado de saúde).
  app.post('/api/agenda/link', async (req, reply) => {
    const config = store.config();
    const papel = papelDoUsuario(req.usuario, config);
    let membroId = req.usuario.membro_id;
    if (req.body?.membroId && req.body.membroId !== membroId) {
      if (papel !== 'admin' && !pode(papel, 'config', config)) return reply.code(403).send({ erro: 'Só a administração gera o link de outra pessoa.', codigo: 'permissao' });
      membroId = req.body.membroId;
    }
    const m = (config.profissionais || []).find((p) => p.id === membroId);
    if (!m) return reply.code(400).send({ erro: 'Seu login não está ligado a uma pessoa da equipe com agenda.' });
    await db.query("delete from docs where col = '_ics' and data->>'membroId' = $1", [membroId]);
    if (req.body?.desligar) return { ok: true };
    const tk = token(24);
    await db.query("insert into docs (col, id, data) values ('_ics', $1, $2::jsonb)", [sha256(tk).slice(0, 64), JSON.stringify({ membroId, por: req.usuario.id, em: new Date().toISOString() })]);
    const base = urlBase(req, cfg);
    return { ok: true, url: `${base}/api/publico/agenda/${tk}.ics`, webcal: `${base.replace(/^https?:/, 'webcal:')}/api/publico/agenda/${tk}.ics` };
  });

  app.get('/api/publico/agenda/:arq', { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (req, reply) => {
    const tk = String(req.params.arq || '').replace(/\.ics$/, '');
    if (!/^[A-Za-z0-9_-]{20,64}$/.test(tk)) return reply.code(404).send('');
    const { rows } = await db.query("select data from docs where col = '_ics' and id = $1", [sha256(tk).slice(0, 64)]);
    const config = store.config();
    const m = rows[0] && (config.profissionais || []).find((p) => p.id === rows[0].data.membroId && p.ativo !== false);
    if (!m) return reply.code(404).send('');
    const hoje = agoraLocal().data;
    const de = somarDias(hoje, -7); const ate = somarDias(hoje, 60);
    const ags = (await store.listarPor('agendamentos', 'profissionalId', m.id)).filter((r) => r.data.data >= de && r.data.data <= ate && r.data.status !== 'cancelado');
    const areas = new Map((config.areas || []).map((a) => [a.id, a.nome]));
    const salas = new Map((config.salas || []).map((s) => [s.id, s.nome]));
    const nomes = new Map();
    for (const { data: a } of ags) if (a.clienteId && !nomes.has(a.clienteId)) nomes.set(a.clienteId, (await store.obter('clientes', a.clienteId))?.nome || '');
    const agora = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
    const linhas = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Soft Laser//Agenda//PT-BR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
      `X-WR-CALNAME:${icsTxt(`${config.nome || 'Clínica'} · ${m.nome}`)}`, 'X-WR-TIMEZONE:America/Sao_Paulo', 'REFRESH-INTERVAL;VALUE=DURATION:PT1H', 'X-PUBLISHED-TTL:PT1H',
      'BEGIN:VTIMEZONE', 'TZID:America/Sao_Paulo', 'BEGIN:STANDARD', 'DTSTART:19700101T000000', 'TZOFFSETFROM:-0300', 'TZOFFSETTO:-0300', 'TZNAME:-03', 'END:STANDARD', 'END:VTIMEZONE'];
    for (const { id, data: a } of ags) {
      const oque = a.tipo === 'avaliacao' ? 'Avaliação' : (a.areas || []).map((x) => areas.get(x)).filter(Boolean).join(', ') || 'Sessão';
      linhas.push('BEGIN:VEVENT', `UID:${id}@softlaser`, `DTSTAMP:${agora}`,
        `DTSTART;TZID=America/Sao_Paulo:${dt(a.data, a.hora)}`, `DTEND;TZID=America/Sao_Paulo:${somaMin(a.data, a.hora, Number(a.duracao) || 30)}`,
        `SUMMARY:${icsTxt(`${iniciais(nomes.get(a.clienteId))} · ${oque}`)}`,
        `DESCRIPTION:${icsTxt(`${ST[a.status] || a.status || ''}${a.salaId && salas.get(a.salaId) ? ` · ${salas.get(a.salaId)}` : ''}`)}`,
        ...(a.salaId && salas.get(a.salaId) ? [`LOCATION:${icsTxt(salas.get(a.salaId))}`] : []),
        `STATUS:${a.status === 'faltou' ? 'CANCELLED' : 'CONFIRMED'}`, 'END:VEVENT');
    }
    linhas.push('END:VCALENDAR');
    reply.header('Content-Type', 'text/calendar; charset=utf-8').header('Cache-Control', 'no-store').header('X-Robots-Tag', 'noindex');
    return linhas.map(dobra).join('\r\n') + '\r\n';
  });

  // ---------- CNPJ (BrasilAPI, gratuita) ----------
  app.get('/api/cnpj/:cnpj', async (req, reply) => {
    const n = String(req.params.cnpj || '').replace(/\D/g, '');
    if (n.length !== 14) return reply.code(400).send({ erro: 'CNPJ precisa ter 14 números.' });
    try {
      const r = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${n}`, { signal: AbortSignal.timeout(8000), headers: { 'User-Agent': 'softlaser-crm' } });
      if (r.status === 404) return reply.code(404).send({ erro: 'CNPJ não encontrado.' });
      if (!r.ok) throw new Error(String(r.status));
      const j = await r.json();
      const tel = String(j.ddd_telefone_1 || '').replace(/\D/g, '');
      return {
        nome: j.nome_fantasia || j.razao_social || '', razao: j.razao_social || '', situacao: j.descricao_situacao_cadastral || '',
        tel, email: String(j.email || '').toLowerCase(),
        endereco: [j.descricao_tipo_de_logradouro, j.logradouro, j.numero, j.complemento, j.bairro, j.municipio && `${j.municipio}/${j.uf}`, j.cep].filter(Boolean).join(', '),
      };
    } catch {
      return reply.code(502).send({ erro: 'Não foi possível consultar o CNPJ agora.' });
    }
  });

  // ---------- avisos automáticos ----------
  store.aoGravar(async ({ col, id, antigo, novo }) => {
    if (!novo) return;
    // Cliente chegou: avisa a aplicadora do horário.
    if (col === 'agendamentos' && novo.status === 'compareceu' && antigo?.status !== 'compareceu' && novo.profissionalId) {
      const c = novo.clienteId ? await store.obter('clientes', novo.clienteId) : null;
      await avisos.notificar({ membros: [novo.profissionalId] }, { titulo: 'Cliente chegou', corpo: `${c?.nome || 'Sua cliente'} chegou para o horário das ${novo.hora || ''}.`, url: '/sistema#agenda', tag: 'chegada', item: { tipo: 'agendamento', id } });
    }
    // Compra paga pelo site.
    if (col === 'pedidosSite' && novo.status === 'pago' && antigo?.status !== 'pago') {
      await avisos.notificar({ papeis: ['admin', 'gerente', 'vendas'] }, { titulo: novo.tipo === 'vale' ? 'Vale-presente pago pelo site' : 'Venda paga pelo site', corpo: `${novo.nome || 'Cliente'} · R$ ${Number(novo.total || 0).toFixed(2).replace('.', ',')}`, url: '/sistema#pacotes', tag: 'site', item: novo.tipo === 'vale' ? { tipo: 'vale', id: novo.valeId } : { tipo: 'venda', id: novo.vendaId } });
    }
  });
}
