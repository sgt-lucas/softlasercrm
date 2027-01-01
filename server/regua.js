// E-mails automáticos para as clientes ("régua de relacionamento"), dezembro/2026, pedido do Lucas.
// Ficam PRONTOS e DESLIGADOS: nada sai até a administração ligar em Configurações > Integrações.
//
// Uma rodada por dia (na hora escolhida) manda, pela conta de e-mail da clínica (Hostinger):
//  1. lembrete da sessão de amanhã, com os botões "Confirmo" e "Preciso remarcar";
//  2. pedido de avaliação no Google, no dia seguinte à sessão (no máximo 1 a cada 180 dias por cliente);
//  3. "seu pacote está acabando", com a oferta de renovação (parcela e total, como pede o CDC);
//  4. feliz aniversário (com cupom, se escolhido);
//  5. "sentimos sua falta" para quem não vem há X dias e não tem horário marcado.
// Regras: cada e-mail sai uma vez só (registro em "reguaEnvios"); os de promoção (3, 4 e 5) e o pedido de
// avaliação não vão para quem pediu para não receber promoções, e todos esses têm o link "Não quero mais
// receber". Os botões dos e-mails abrem uma página com o botão de confirmar (um antivírus que abre o link
// sozinho não confirma nada). Os links são assinados (HMAC) e vencem.
import crypto from 'node:crypto';
import { papelDoUsuario } from './permissions.js';
import { agoraLocal, somarDias, ABERTO } from './agenda.js';

export const REGUA_PADRAO = {
  ativo: false, hora: '09:00', limiteDia: 300,
  lembrete: { ativo: false },
  avaliacao: { ativo: false },
  acabando: { ativo: false, restantes: 1, cupom: '' },
  aniversario: { ativo: false, cupom: '' },
  inativas: { ativo: false, dias: 60, repetirDias: 90 },
};
export const TIPOS_REGUA = {
  lembrete: 'Lembrete da sessão de amanhã',
  avaliacao: 'Pedido de avaliação no Google',
  acabando: 'Pacote acabando (renovação)',
  aniversario: 'Feliz aniversário',
  inativas: 'Sentimos sua falta',
};
const PROMO = new Set(['avaliacao', 'acabando', 'aniversario', 'inativas']);
const HORA_OK = /^([01]\d|2[0-3]):[0-5]\d$/;
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const brl = (n) => Number(n || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const dataBR = (s) => (s ? String(s).slice(0, 10).split('-').reverse().join('/') : '');
const emailOk = (e) => /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(String(e || '')) && String(e).length <= 200;
const primeiro = (n) => String(n || '').trim().split(/\s+/)[0] || '';
const DIAS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const diaSemana = (ymd) => { const [a, m, d] = ymd.split('-').map(Number); return DIAS[new Date(Date.UTC(a, m - 1, d)).getUTCDay()]; };

export function confRegua(c) {
  const r = c || {};
  const int = (v, min, max, pad) => { const n = Math.floor(+v); return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : pad; };
  const cupom = (v) => String(v || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 30);
  return {
    ativo: r.ativo === true,
    hora: HORA_OK.test(r.hora || '') ? r.hora : REGUA_PADRAO.hora,
    limiteDia: int(r.limiteDia, 10, 900, 300),
    lembrete: { ativo: r.lembrete?.ativo === true },
    avaliacao: { ativo: r.avaliacao?.ativo === true },
    acabando: { ativo: r.acabando?.ativo === true, restantes: int(r.acabando?.restantes, 1, 3, 1), cupom: cupom(r.acabando?.cupom) },
    aniversario: { ativo: r.aniversario?.ativo === true, cupom: cupom(r.aniversario?.cupom) },
    inativas: { ativo: r.inativas?.ativo === true, dias: int(r.inativas?.dias, 30, 365, 60), repetirDias: int(r.inativas?.repetirDias, 30, 365, 90) },
  };
}

// Pode receber e-mail de promoção (LGPD: respeita o "não quero mais receber" e o consentimento negado).
export const aceitaPromo = (c) => !c?.tags?.semPromo && c?.consentimentos?.marketing?.aceito !== false && !c?.anonimizado;
const emailDe = (c) => (emailOk(c?.email) ? c.email : emailOk(c?.resp?.email) ? c.resp.email : '');

export function criarRegua(ctx) {
  const { db, store, segredos, cfg } = ctx;
  const conf = () => confRegua(store.config().regua);
  const base = () => String(cfg.publicUrl || '').replace(/\/+$/, '');

  // ---------- links assinados ----------
  let chave = null;
  async function chaveHmac() {
    if (chave) return chave;
    let k = await segredos.ler('REGUA_CHAVE');
    if (!k) { k = crypto.randomBytes(32).toString('base64url'); await segredos.gravar('REGUA_CHAVE', k); }
    chave = k; return k;
  }
  async function assinar(acao, id, dias) {
    const corpo = Buffer.from(JSON.stringify({ a: acao, i: id, e: Date.now() + dias * 864e5 })).toString('base64url');
    const sig = crypto.createHmac('sha256', await chaveHmac()).update(corpo).digest('base64url').slice(0, 32);
    return `${corpo}.${sig}`;
  }
  async function conferir(tk) {
    const [corpo, sig] = String(tk || '').split('.');
    if (!corpo || !sig || corpo.length > 300) return null;
    const certo = crypto.createHmac('sha256', await chaveHmac()).update(corpo).digest('base64url').slice(0, 32);
    if (sig.length !== certo.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(certo))) return null;
    try { const d = JSON.parse(Buffer.from(corpo, 'base64url').toString()); return d.e > Date.now() && /^[A-Za-z0-9_-]{1,80}$/.test(d.i || '') ? d : null; } catch { return null; }
  }
  const link = async (acao, id, dias) => `${base()}/c/${await assinar(acao, id, dias)}`;

  // ---------- quem recebe hoje ----------
  const listar = async (col) => (await store.listar(col)).map((r) => ({ id: r.id, ...r.data }));
  const linhas = async (sql, p) => (await db.query(sql, p)).rows;
  const enviado = async (id) => !!(await store.obter('reguaEnvios', id));

  async function candidatos(hoje = agoraLocal().data) {
    const c = conf(); const config = store.config();
    const clientes = new Map((await listar('clientes')).map((x) => [x.id, x]));
    const out = { lembrete: [], avaliacao: [], acabando: [], aniversario: [], inativas: [] };
    const add = (tipo, cli, ref, dados = {}) => {
      const email = emailDe(cli);
      if (!email || (PROMO.has(tipo) && !aceitaPromo(cli))) return;
      out[tipo].push({ id: `${tipo}_${ref}`.slice(0, 80), tipo, clienteId: cli.id, nome: cli.nome || '', email, ...dados });
    };
    // 1. Lembrete: sessões de amanhã ainda abertas.
    const amanha = somarDias(hoje, 1);
    for (const a of (await store.listarPor('agendamentos', 'data', amanha)).map((r) => ({ id: r.id, ...r.data }))) {
      if (!['agendado', 'confirmado'].includes(a.status)) continue;
      const cli = clientes.get(a.clienteId); if (cli) add('lembrete', cli, a.id, { agendamentoId: a.id, data: a.data, hora: a.hora, areas: (a.areas || []).map((id) => (config.areas || []).find((x) => x.id === id)?.nome).filter(Boolean) });
    }
    // 2. Avaliação no Google: sessão realizada ontem (precisa do link em Integrações > Avaliações no Google).
    const g = /^https:\/\//.test(config.google?.link || '') ? config.google.link : '';
    if (g) {
      const ontem = somarDias(hoje, -1);
      const vistos = new Set();
      for (const a of (await store.listarPor('agendamentos', 'data', ontem)).map((r) => r.data)) {
        if (a.status !== 'realizado' || a.tipo === 'avaliacao' || vistos.has(a.clienteId)) continue;
        vistos.add(a.clienteId);
        const cli = clientes.get(a.clienteId); if (!cli) continue;
        const ult = (await linhas("select data->>'em' as em from docs where col = 'reguaEnvios' and data->>'tipo' = 'avaliacao' and data->>'clienteId' = $1 order by data->>'em' desc limit 1", [cli.id]))[0]?.em;
        if (ult && ult.slice(0, 10) > somarDias(hoje, -180)) continue;
        add('avaliacao', cli, `${cli.id}_${hoje}`, { link: g });
      }
    }
    // 3. Pacote acabando: restantes <= N (sem contar as já marcadas), sem outro pacote ativo com folga.
    const feitas = new Map((await linhas("select data->>'pacoteId' as p, count(*)::int as n from docs where col = 'agendamentos' and data->>'status' = 'realizado' and coalesce(data->>'pacoteId','') <> '' group by 1")).map((r) => [r.p, r.n]));
    const pacotes = await listar('pacotes');
    const restam = (p) => (+p.sessoes || 0) + (+p.extras || 0) - (feitas.get(p.id) || 0) - (+p.jaRealizadas || 0) - Object.values(p.jaRealizadasArea || {}).reduce((t, n) => t + (+n || 0), 0);
    const porCliente = new Map();
    for (const p of pacotes) { if (p.status === 'cancelado' || p.vitalicio) continue; (porCliente.get(p.clienteId) || porCliente.set(p.clienteId, []).get(p.clienteId)).push(p); }
    for (const [cid, ps] of porCliente) {
      const ativos = ps.filter((p) => restam(p) > 0 && (!p.validade || p.validade >= hoje));
      const acabando = ativos.filter((p) => restam(p) <= c.acabando.restantes);
      if (!acabando.length || ativos.some((p) => restam(p) > c.acabando.restantes)) continue;
      const cli = clientes.get(cid); if (!cli) continue;
      const p = acabando[0];
      const m = (config.pacotesModelo || []).find((x) => x.id === p.modeloId && !x.vitalicio)
        || (config.pacotesModelo || []).find((x) => !x.vitalicio && (x.areas || []).length && [...(x.areas || [])].sort().join() === [...(p.areas || [])].sort().join());
      add('acabando', cli, p.id, { pacoteId: p.id, pacote: p.nome || '', restantes: restam(p), modelo: m ? { nome: m.nome, sessoes: +m.sessoes || 0, vista: +m.precoVista || 0, prazo: +m.precoPrazo || +m.precoVista || 0, parcelas: +m.maxParcelas || 1 } : null, cupom: c.acabando.cupom });
    }
    // 4. Aniversário (29/02 comemora em 28/02 nos anos comuns).
    const [ano, mes, dia] = hoje.split('-');
    const bissexto = (+ano % 4 === 0 && +ano % 100 !== 0) || +ano % 400 === 0;
    for (const cli of clientes.values()) {
      const n = String(cli.nasc || '');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(n)) continue;
      const md = n.slice(5);
      if (md === `${mes}-${dia}` || (!bissexto && md === '02-29' && `${mes}-${dia}` === '02-28')) add('aniversario', cli, `${cli.id}_${ano}`, { cupom: c.aniversario.cupom });
    }
    // 5. Inativas: última sessão há X dias ou mais, nada marcado, e sem este e-mail nos últimos Y dias.
    const ultima = await linhas("select data->>'clienteId' as c, max(data->>'data') as d from docs where col = 'agendamentos' and data->>'status' = 'realizado' and coalesce(data->>'tipo','') <> 'avaliacao' group by 1");
    const futuras = new Set((await linhas("select data->>'clienteId' as c, data->>'status' as s from docs where col = 'agendamentos' and data->>'data' >= $1", [hoje])).filter((r) => ABERTO(r.s)).map((r) => r.c));
    const ultEnvio = new Map((await linhas("select data->>'clienteId' as c, max(data->>'em') as em from docs where col = 'reguaEnvios' and data->>'tipo' = 'inativas' group by 1")).map((r) => [r.c, r.em]));
    const limite = somarDias(hoje, -c.inativas.dias);
    for (const r of ultima) {
      if (!r.d || r.d > limite || futuras.has(r.c)) continue;
      const e = ultEnvio.get(r.c); if (e && e.slice(0, 10) > somarDias(hoje, -c.inativas.repetirDias)) continue;
      const cli = clientes.get(r.c); if (!cli) continue;
      const saldo = (porCliente.get(r.c) || []).filter((p) => !p.validade || p.validade >= hoje).reduce((t, p) => t + Math.max(0, restam(p)), 0);
      add('inativas', cli, `${cli.id}_${hoje}`, { ultima: r.d, saldo });
    }
    return out;
  }

  // ---------- e-mails ----------
  async function montar(item) {
    const config = store.config(); const site = config.site || {};
    const zap = String(site.whatsapp || '').replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '');
    const wa = (t) => (zap.length >= 10 ? `https://wa.me/55${zap}?text=${encodeURIComponent(t)}` : '');
    const botao = (href, txt, claro) => (href ? `<a href="${esc(href)}" style="display:inline-block;margin:4px 6px 4px 0;background:${claro ? '#ffffff' : '#101B39'};color:${claro ? '#101B39' : '#E7D3A0'};border:1px solid #101B39;padding:12px 18px;border-radius:6px;text-decoration:none">${esc(txt)}</a>` : '');
    const ola = `<p>Olá, ${esc(primeiro(item.nome))}!</p>`;
    const sair = PROMO.has(item.tipo) ? `<p style="font-size:12px;color:#6b6b6b;margin-top:22px">Não quer mais receber nossas novidades por e-mail? <a href="${esc(await link('sair', item.clienteId, 365))}" style="color:#6b6b6b">Clique aqui</a>.</p>` : '';
    const cupomTxt = (cp) => (cp ? `<p style="background:#F6ECE5;border-radius:8px;padding:12px">Use o cupom <b style="font-family:monospace;font-size:16px">${esc(cp)}</b> no site${base() ? ` (<a href="${esc(base())}/">${esc(base().replace(/^https?:\/\//, ''))}</a>)` : ''} ou mostre este e-mail na clínica. Sujeito às regras e à validade do cupom.</p>` : '');
    if (item.tipo === 'lembrete') {
      return {
        assunto: `Sua sessão é amanhã, às ${item.hora}`, titulo: 'Lembrete da sua sessão',
        corpo: `${ola}<p>Sua sessão está marcada para <b>amanhã, ${diaSemana(item.data)}, ${dataBR(item.data)}, às ${esc(item.hora)}</b>${item.areas?.length ? ` (${esc(item.areas.join(', '))})` : ''}.</p>
<p>${botao(await link('conf', item.agendamentoId, 3), 'Confirmo minha sessão')}${botao(await link('rem', item.agendamentoId, 3), 'Preciso remarcar', true)}</p>
<p style="font-size:14px"><b>Para a sessão:</b> depile a área com lâmina, creme ou máquina 1 dia antes (sem cera nem pinça), venha sem cremes ou desodorante na área e evite sol forte nos dias antes. Chegue 10 minutos antes.</p>
${site.remarcarHoras ? `<p style="font-size:12px;color:#6b6b6b">Remarcações com menos de ${esc(site.remarcarHoras)} horas de antecedência podem contar como sessão feita, conforme o contrato.</p>` : ''}`,
      };
    }
    if (item.tipo === 'avaliacao') {
      return {
        assunto: 'Como foi a sua sessão?', titulo: 'Sua opinião é muito importante',
        corpo: `${ola}<p>Obrigada por vir à ${esc(config.nome || 'clínica')} ontem. Se puder, conte como foi a sua experiência no Google: leva menos de um minuto e ajuda outras pessoas a nos conhecer.</p><p>${botao(item.link, 'Avaliar no Google')}</p><p style="font-size:14px">Se algo não saiu como você esperava, responda este e-mail ou fale com a gente${zap.length >= 10 ? ' pelo WhatsApp' : ''}: queremos resolver.</p>${sair}`,
      };
    }
    if (item.tipo === 'acabando') {
      const m = item.modelo;
      const oferta = m ? `<div style="border:1px solid #e5e1d8;border-radius:10px;padding:14px;margin:14px 0"><b>Renove: ${esc(m.nome)}</b><br>${m.parcelas > 1 ? `<span style="font-size:22px;font-weight:bold">${m.parcelas}x de ${brl(m.prazo / m.parcelas)}</span><br><span style="color:#6b6b6b;font-size:13px">Total de ${brl(m.prazo)} no cartão ou ${brl(m.vista)} à vista</span>` : `<span style="font-size:22px;font-weight:bold">${brl(m.vista)}</span> à vista`}</div>` : '';
      return {
        assunto: item.restantes === 1 ? 'Falta só 1 sessão do seu pacote' : `Faltam ${item.restantes} sessões do seu pacote`, titulo: 'Seu pacote está acabando',
        corpo: `${ola}<p>Falta${item.restantes === 1 ? '' : 'm'} <b>${item.restantes} ${item.restantes === 1 ? 'sessão' : 'sessões'}</b> do seu pacote <b>${esc(item.pacote)}</b>. Para manter o resultado, o ideal é seguir as sessões no intervalo certo, sem parar no meio.</p>${oferta}${cupomTxt(item.cupom)}<p>${botao(wa(`Olá! Sou ${item.nome} e quero renovar meu pacote${item.pacote ? ` (${item.pacote})` : ''}.`), 'Quero renovar')}${base() ? botao(`${base()}/#pacotes`, 'Ver pacotes no site', true) : ''}</p>${sair}`,
      };
    }
    if (item.tipo === 'aniversario') {
      return {
        assunto: `Feliz aniversário, ${primeiro(item.nome)}!`, titulo: 'Feliz aniversário!',
        corpo: `${ola}<p>Toda a equipe da ${esc(config.nome || 'clínica')} deseja um dia lindo e um novo ano cheio de coisas boas.</p>${item.cupom ? `<p>Preparamos um presente para você:</p>${cupomTxt(item.cupom)}` : ''}<p>${base() ? botao(`${base()}/`, 'Ver pacotes e promoções') : ''}</p>${sair}`,
      };
    }
    return {
      assunto: 'Sentimos sua falta', titulo: 'Que tal voltar?',
      corpo: `${ola}<p>Faz um tempinho que você não vem à ${esc(config.nome || 'clínica')}.${item.saldo > 0 ? ` <b>Você ainda tem ${item.saldo} ${item.saldo === 1 ? 'sessão' : 'sessões'}</b> no seu cadastro.` : ''} Manter o intervalo entre as sessões ajuda no resultado.</p><p>${botao(wa(`Olá! Sou ${item.nome} e quero agendar minha próxima sessão.`), 'Agendar pelo WhatsApp')}${base() ? botao(`${base()}/`, 'Ver o site', true) : ''}</p>${sair}`,
    };
  }

  async function enviarItem(item, { teste, para } = {}) {
    const m = await montar(item);
    await ctx.email.enviar({ para: para || item.email, nomePara: item.nome, assunto: teste ? `[Teste] ${m.assunto}` : m.assunto, html: ctx.email.moldura(store.config(), m.titulo, m.corpo) });
  }

  // Rodada do dia. forcar = ignora a hora e o "já rodou hoje" (botão da tela e testes).
  async function rodada({ forcar = false, hoje: hojeX } = {}) {
    const c = conf();
    if (!c.ativo) return { enviados: 0, motivo: 'desligado' };
    const agora = agoraLocal(); const hoje = hojeX || agora.data;
    const est = (await linhas("select data from docs where col = '_regua' and id = 'estado'"))[0]?.data || {};
    if (!forcar) {
      const [h, mi] = c.hora.split(':').map(Number);
      if (est.ultimoDia === hoje || agora.min < h * 60 + mi) return { enviados: 0, motivo: 'fora da hora' };
    }
    const email = ctx.email.conf();
    if (!email.ativo) return { enviados: 0, motivo: 'e-mail automático desligado' };
    await db.query("insert into docs (col, id, data) values ('_regua', 'estado', $1::jsonb) on conflict (col, id) do update set data = excluded.data", [JSON.stringify({ ...est, ultimoDia: hoje, em: new Date().toISOString() })]);
    const cands = await candidatos(hoje);
    let n = 0; const falhas = [];
    for (const tipo of Object.keys(TIPOS_REGUA)) {
      if (!c[tipo].ativo) continue;
      for (const item of cands[tipo]) {
        if (n >= c.limiteDia) break;
        if (await enviado(item.id)) continue;
        try {
          await enviarItem(item);
          await store.gravar('reguaEnvios', item.id, () => ({ tipo, clienteId: item.clienteId, nome: item.nome, para: item.email, em: new Date().toISOString(), ref: item.agendamentoId || item.pacoteId || '' }), { usuario: { id: null, nome: 'E-mail automático' }, acao: `e-mail: ${TIPOS_REGUA[tipo]}`, semHistorico: true });
          n++;
        } catch (e) { falhas.push(`${tipo}: ${String(e.message).slice(0, 120)}`); if (e.status === 409 || e.status === 502) break; }
      }
    }
    if (falhas.length) await store.registrar({ usuario: { id: null, nome: 'E-mail automático' }, acao: `régua de e-mails: ${falhas.length} falha(s)`, depois: { falhas: falhas.slice(0, 20) } }).catch(() => {});
    return { enviados: n, falhas: falhas.length };
  }

  return { conf, candidatos, rodada, conferir, montar, enviarItem, link };
}

// Páginas que abrem pelos botões do e-mail (sem login).
function pagina(config, titulo, corpo) {
  const nome = esc(config.nome || 'Soft Laser');
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${esc(titulo)} · ${nome}</title><link rel="icon" href="/marca/favicon.png">
<style>body{margin:0;background:#f4f0ea;font-family:Arial,Helvetica,sans-serif;color:#101B39;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:20px;box-sizing:border-box}.c{background:#fff;border-radius:14px;max-width:460px;width:100%;padding:28px;box-shadow:0 10px 30px rgba(16,27,57,.12)}h1{font-size:22px;margin:0 0 12px}p{line-height:1.5}button,a.b{font:inherit;border:0;border-radius:8px;padding:12px 18px;background:#101B39;color:#E7D3A0;text-decoration:none;cursor:pointer;display:inline-block;margin:6px 6px 0 0}a.l{color:#101B39}</style></head>
<body><div class="c"><p style="color:#8E5240;font-weight:bold;margin:0 0 6px">${nome}</p><h1>${esc(titulo)}</h1>${corpo}</div></body></html>`;
}

export default async function rotasRegua(app, ctx) {
  const { store, db } = ctx;
  ctx.regua = criarRegua(ctx);
  const soAdmin = async (req, reply) => {
    if (papelDoUsuario(req.usuario, store.config()) !== 'admin') return reply.code(403).send({ erro: 'Só a administração.', codigo: 'permissao' });
  };

  app.get('/api/admin/regua', { preHandler: soAdmin }, async () => {
    const cands = await ctx.regua.candidatos();
    const envios = (await db.query("select data from docs where col = 'reguaEnvios' order by data->>'em' desc limit 30")).rows.map((r) => r.data);
    const email = ctx.email.conf();
    return {
      ...ctx.regua.conf(), tipos: TIPOS_REGUA, emailLigado: !!email.ativo, temGoogle: /^https:\/\//.test(store.config().google?.link || ''),
      previa: Object.fromEntries(Object.entries(cands).map(([k, l]) => [k, { total: l.length, nomes: l.slice(0, 8).map((x) => x.nome) }])),
      envios,
    };
  });
  app.post('/api/admin/regua', { preHandler: soAdmin }, async (req) => {
    const c = confRegua(req.body || {});
    await store.gravar('config', 'clinica', (a) => ({ ...(a || {}), regua: c }), { usuario: req.usuario, ip: req.ip, acao: c.ativo ? 'ligou/ajustou os e-mails para as clientes' : 'ajustou os e-mails para as clientes (desligados)' });
    return { ok: true, ...c };
  });
  // Exemplo de cada e-mail: com uma cliente de verdade da prévia (se houver) ou com dados de exemplo.
  const exemplo = async (tipo) => {
    const cands = await ctx.regua.candidatos();
    const real = cands[tipo]?.[0];
    if (real) return real;
    const hoje = agoraLocal().data;
    const m = (store.config().pacotesModelo || []).find((x) => !x.vitalicio && +x.precoVista > 0);
    return { tipo, clienteId: 'exemplo', agendamentoId: 'exemplo', nome: 'Maria Exemplo', email: '', data: somarDias(hoje, 1), hora: '10:00', areas: ['Axilas'], link: store.config().google?.link || 'https://g.page/', pacote: m?.nome || 'Axilas 10 sessões', restantes: 1, modelo: m ? { nome: m.nome, sessoes: +m.sessoes || 0, vista: +m.precoVista || 0, prazo: +m.precoPrazo || +m.precoVista, parcelas: +m.maxParcelas || 1 } : null, cupom: ctx.regua.conf()[tipo]?.cupom || '', saldo: 3, ultima: somarDias(hoje, -70) };
  };
  app.get('/api/admin/regua/exemplo/:tipo', { preHandler: soAdmin }, async (req, reply) => {
    const tipo = req.params.tipo; if (!TIPOS_REGUA[tipo]) return reply.code(404).send({ erro: 'Tipo desconhecido.' });
    const m = await ctx.regua.montar(await exemplo(tipo));
    reply.header('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'");
    return reply.type('text/html; charset=utf-8').send(ctx.email.moldura(store.config(), m.titulo, `<p style="font-size:12px;color:#8E5240">Exemplo · assunto: <b>${esc(m.assunto)}</b> (os botões deste exemplo funcionam de verdade só no e-mail enviado)</p>${m.corpo}`));
  });
  app.post('/api/admin/regua/teste', { preHandler: soAdmin, config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req, reply) => {
    const tipo = String(req.body?.tipo || ''); const para = String(req.body?.para || '').trim();
    if (!TIPOS_REGUA[tipo]) return reply.code(400).send({ erro: 'Escolha o e-mail.' });
    if (!emailOk(para)) return reply.code(400).send({ erro: 'Informe o seu e-mail para o teste.' });
    try { await ctx.regua.enviarItem(await exemplo(tipo), { teste: true, para }); return { ok: true }; } catch (e) { return reply.code(e.status || 502).send({ erro: e.message }); }
  });
  app.post('/api/admin/regua/rodar', { preHandler: soAdmin, config: { rateLimit: { max: 3, timeWindow: '1 minute' } } }, async () => ctx.regua.rodada({ forcar: true }));

  // ---------- botões dos e-mails ----------
  const limite = { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } };
  const html = (reply, t, c, code = 200) => reply.code(code).header('X-Robots-Tag', 'noindex, nofollow').header('Cache-Control', 'no-store').header('Referrer-Policy', 'no-referrer').type('text/html; charset=utf-8').send(pagina(store.config(), t, c));
  const invalido = (reply) => html(reply, 'Link vencido', '<p>Este link não vale mais. Fale com a clínica pelo WhatsApp ou telefone.</p>', 410);
  const zapDe = (t) => { const z = String(store.config().site?.whatsapp || '').replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, ''); return z.length >= 10 ? `https://wa.me/55${z}?text=${encodeURIComponent(t)}` : ''; };
  const TEXTOS = {
    conf: ['Confirmar sua sessão', 'Toque no botão para confirmar que você vem.', 'Confirmo minha sessão'],
    rem: ['Remarcar sua sessão', 'Toque no botão para avisar a clínica. A equipe vai falar com você para escolher outro horário.', 'Preciso remarcar'],
    sair: ['Não receber mais e-mails de novidades', 'Toque no botão para não receber mais novidades e promoções da clínica por e-mail. Os avisos das suas sessões continuam.', 'Não quero mais receber'],
  };
  // Formulário simples (POST no mesmo endereço); o corpo não é usado.
  app.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string', bodyLimit: 1024 }, (req, body, done) => done(null, {}));
  app.get('/c/:tk', limite, async (req, reply) => {
    const d = await ctx.regua.conferir(req.params.tk);
    if (!d || !TEXTOS[d.a]) return invalido(reply);
    const [t, p, b] = TEXTOS[d.a];
    return html(reply, t, `<p>${p}</p><form method="post"><button type="submit">${b}</button></form>`);
  });
  app.post('/c/:tk', limite, async (req, reply) => {
    const d = await ctx.regua.conferir(req.params.tk);
    if (!d || !TEXTOS[d.a]) return invalido(reply);
    const quem = { id: null, nome: 'Cliente (link do e-mail)' };
    if (d.a === 'sair') {
      const c = await store.obter('clientes', d.i);
      if (c) await store.gravar('clientes', d.i, (a) => ({ ...a, tags: { ...(a.tags && typeof a.tags === 'object' ? a.tags : {}), semPromo: true }, consentimentos: { ...(a.consentimentos || {}), marketing: { aceito: false, em: new Date().toISOString(), origem: 'e-mail (não quero mais receber)' } } }), { usuario: quem, ip: req.ip, acao: 'pediu para não receber promoções (link do e-mail)' });
      return html(reply, 'Pronto', '<p>Você não vai mais receber novidades e promoções por e-mail. Se mudar de ideia, é só avisar a clínica.</p>');
    }
    const ag = await store.obter('agendamentos', d.i);
    if (!ag || !ABERTO(ag.status)) return html(reply, 'Horário não encontrado', `<p>Este horário não está mais marcado. Fale com a clínica para agendar.</p>${zapDe('Olá! Quero agendar minha sessão.') ? `<a class="b" href="${esc(zapDe('Olá! Quero agendar minha sessão.'))}">Falar no WhatsApp</a>` : ''}`);
    const quando = `${dataBR(ag.data)}, às ${esc(ag.hora)}`;
    if (d.a === 'conf') {
      if (ag.status === 'agendado') await store.gravar('agendamentos', d.i, (a) => ({ ...a, status: a.status === 'agendado' ? 'confirmado' : a.status, confirmacao: { em: new Date().toISOString(), via: 'e-mail' } }), { usuario: quem, ip: req.ip, acao: 'cliente confirmou pelo e-mail' });
      return html(reply, 'Sessão confirmada', `<p>Obrigada! Sua sessão de <b>${quando}</b> está confirmada. Até lá!</p>`);
    }
    if (!ag.pediuRemarcar) {
      await store.gravar('agendamentos', d.i, (a) => ({ ...a, pediuRemarcar: { em: new Date().toISOString(), via: 'e-mail' } }), { usuario: quem, ip: req.ip, acao: 'cliente pediu para remarcar pelo e-mail' });
      const c = await store.obter('clientes', ag.clienteId);
      try { await ctx.avisos?.notificar({ papeis: ['admin', 'gerente', 'vendas'] }, { titulo: 'Cliente pediu para remarcar', corpo: `${c?.nome || 'Cliente'} · ${quando}`, url: '/sistema#agenda', tag: 'remarcar', item: { tipo: 'agendamento', id: d.i } }); } catch { /* segue */ }
    }
    const z = zapDe(`Olá! Preciso remarcar minha sessão de ${dataBR(ag.data)}, às ${ag.hora}.`);
    return html(reply, 'Pedido enviado', `<p>Avisamos a clínica que você precisa remarcar a sessão de <b>${quando}</b>. A equipe vai falar com você.</p>${z ? `<p>Se preferir, já chame a gente:</p><a class="b" href="${esc(z)}">Falar no WhatsApp</a>` : ''}`);
  });

  if (ctx.cfg.dataDir !== 'memory://') {
    const rodar = () => ctx.regua.rodada().catch((e) => console.error('régua de e-mails', e?.message || e));
    const t = setInterval(rodar, 10 * 60e3); t.unref?.();
    app.addHook('onClose', async () => clearInterval(t));
  }
}
