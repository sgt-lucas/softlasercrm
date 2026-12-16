// Agente de social media (etapa 1 do plano de marketing, dezembro/2026).
//
// - Escreve rascunhos de posts, carrosséis, reels e stories para o Instagram: gancho, legenda, roteiro,
//   descrição da arte, hashtags e o dia sugerido. Usa a Base da clínica (seções marcadas para o social)
//   e os preços do site no momento do rascunho.
// - NUNCA publica. Cada rascunho que passa na conferência vira um pedido de aprovação (missão para a
//   administração). Aprovado, fica "pronto para postar" e a equipe posta à mão.
// - Conferência automática (não depende da IA obedecer): promessa de resultado, antes e depois,
//   urgência falsa e parcela sem o total ou o preço à vista bloqueiam o envio para aprovação.
// - Rodada diária às 7h nos dias marcados (padrão: segunda, quarta e sexta), só com o agente ligado.
import Anthropic from '@anthropic-ai/sdk';
import { novoId } from './seguranca.js';
import { idValido } from './store.js';
import { agoraLocal, diaSemana, somarDias } from './agenda.js';
import { textoDaBase, SISTEMA_IA } from './agentes.js';
import { custoUSD } from './robo.js';

export const FORMATOS = ['post', 'carrossel', 'reels', 'story'];
export const STATUS = ['bloqueado', 'aguardando', 'aprovado', 'recusado', 'publicado', 'arquivado'];
export const SOCIAL_PADRAO = { dias: [1, 3, 5], hora: '07:00', porDia: 1 };
const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const limpa = (v, max) => String(v ?? '').replace(/[\u0000-\u0008\u000b-\u001f]/g, ' ').trim().slice(0, max);
const limpaTexto = (v, max) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ' ').trim().slice(0, max);

export function confSocial(config) {
  const s = config.agentes?.social || {};
  const dias = Array.isArray(s.dias) ? [...new Set(s.dias.map(Number).filter((d) => d >= 0 && d <= 6))] : SOCIAL_PADRAO.dias;
  return {
    dias,
    hora: /^([01]\d|2[0-3]):[0-5]\d$/.test(s.hora || '') ? s.hora : SOCIAL_PADRAO.hora,
    porDia: Math.min(3, Math.max(1, Math.round(+s.porDia || SOCIAL_PADRAO.porDia))),
  };
}

// ---------- conferência (regras de saúde, Meta e CDC) ----------
const PROIBIDOS = [
  [/100\s*%/i, 'Usa "100%" (promessa de resultado).'],
  [/definitiv/i, 'Fala em resultado "definitivo".'],
  [/garant(id|e|ia)/i, 'Fala em garantia de resultado.'],
  [/sem\s+dor|indolor|n[ãa]o\s+d[óo]i/i, 'Promete que não dói.'],
  [/elimin[ae]|acab[ae]\s+com\s+(os\s+)?pelos|para\s+sempre|nunca\s+mais/i, 'Promete eliminar os pelos.'],
  [/antes\s+e\s+depois/i, 'Fala em antes e depois.'],
  [/s[óo]\s+hoje|[úu]ltimas?\s+vagas?|[úu]ltim[ao]\s+chance|corr[ae]\b|acaba\s+(hoje|amanh[ãa])/i, 'Urgência que a clínica não confirmou.'],
  [/\b(cansad[ao]|vergonha)\b.{0,40}\b(pelos?|corpo|pele)\b/i, 'Fala do corpo da pessoa de forma negativa (a Meta reprova).'],
];
// Parcela ("10x de R$ 90" ou "10x R$ 90") sem o total ou o preço à vista no mesmo texto.
const PARCELA = /\b\d{1,2}\s*x\s*(de\s*)?R\$\s*\d/i;
const TOTAL = /total|[àa]\s+vista|valor\s+cheio/i;

export function conferir(r) {
  const t = [r.gancho, r.legenda, ...(r.roteiro || []), r.arte].filter(Boolean).join('\n');
  const motivos = PROIBIDOS.filter(([re]) => re.test(t)).map(([, m]) => m);
  if (PARCELA.test(t) && !TOTAL.test(t)) motivos.push('Mostra a parcela sem o total ou o preço à vista (CDC).');
  return motivos;
}

// Saúde: textos sobre pele, contraindicação, cuidados ou segurança passam pela responsável técnica.
const SAUDE = /gestante|gr[áa]vida|isotretino[íi]na|roacutan|c[âa]ncer|epilep|contraindica|rea[çc][ãa]o|queimad|mancha|sensibil|cuidados?\s+(antes|depois|p[óo]s)|bronze|protetor\s+solar|pele\s+(negra|morena|clara)|fototipo/i;
export const precisaRT = (r) => !!r.precisaRT || SAUDE.test([r.legenda, ...(r.roteiro || [])].join('\n'));

const FERRAMENTA = {
  name: 'salvar_rascunho',
  description: 'Salva um rascunho de publicação do Instagram para a clínica aprovar.',
  input_schema: {
    type: 'object',
    properties: {
      formato: { type: 'string', enum: FORMATOS },
      titulo: { type: 'string', description: 'Nome curto do rascunho, para a lista (até 60 caracteres)' },
      gancho: { type: 'string', description: 'Primeira frase ou texto da capa, que prende a atenção' },
      legenda: { type: 'string', description: 'Legenda completa do Instagram, com a chamada para ação no fim' },
      roteiro: { type: 'array', items: { type: 'string' }, description: 'Carrossel: um item por slide. Reels/story: uma cena por item. Post: pode ficar vazio.' },
      arte: { type: 'string', description: 'Como deve ser a arte (fundo, texto em destaque, foto), na marca da clínica' },
      hashtags: { type: 'array', items: { type: 'string' } },
      dia: { type: 'string', description: 'Dia sugerido para postar, AAAA-MM-DD' },
      hora: { type: 'string', description: 'Horário sugerido, HH:MM' },
      objetivo: { type: 'string', description: 'Por que este conteúdo vende (uma frase)' },
      precisaRT: { type: 'boolean', description: 'true se fala de pele, saúde, contraindicação, cuidados ou segurança' },
    },
    required: ['formato', 'titulo', 'gancho', 'legenda', 'arte', 'hashtags', 'dia', 'hora', 'objetivo', 'precisaRT'],
    additionalProperties: false,
  },
};

export function montarSistemaSocial(config, { precos, recentes, recusas, hoje }) {
  const site = config.site || {};
  return `Você é a social media da ${config.nome || 'Soft Laser Clinic'}, clínica de depilação a laser em Sobradinho, Brasília. Você escreve rascunhos para o Instagram que a administração aprova antes de qualquer publicação. O objetivo é gerar conversa no WhatsApp e venda pelo site.

Regras fixas (o sistema confere e bloqueia o que quebrar):
1. Nunca prometa resultado: nada de "100%", "definitivo", "garantido", "sem dor", "elimina os pelos", "para sempre". Use "redução progressiva dos pelos" e "resultado satisfatório por volta de 10 sessões, varia de pessoa para pessoa".
2. Nunca antes e depois, depoimento inventado ou foto de cliente.
3. Preço só da tabela abaixo. Se mostrar parcela, mostre no mesmo texto o total ou o preço à vista (ex.: "10x de R$ 90,00 (total R$ 900,00)").
4. Sem urgência falsa ("só hoje", "últimas vagas"). As promoções do site não têm data de fim.
5. Não fale do corpo da pessoa de forma negativa ("cansada dos seus pelos?"). Fale do serviço e do benefício.
6. Pele, cuidados, contraindicação e segurança: escreva com cuidado e marque precisaRT = true.
7. Não diga que dá para agendar pelo site: a compra é pelo site e o agendamento é pelo WhatsApp.
8. Chamada para ação: link do site na bio para comprar, ou WhatsApp para tirar dúvidas e agendar a avaliação gratuita.
9. Varie o formato e o tema; não repita os rascunhos recentes.

Use a ferramenta salvar_rascunho uma vez para cada rascunho pedido.

Hoje: ${DIAS[diaSemana(hoje)]}, ${hoje.split('-').reverse().join('/')}.
Site: ${config._siteUrl || 'site da clínica'}.${site.instagram ? ` Instagram: ${site.instagram}.` : ''}

Tabela de preços atual do site (única fonte de preço):
${precos || '(sem preços cadastrados: não cite valores)'}

Base da clínica (tom, marca, campanhas aprovadas):
${textoDaBase(config, 'social') || '(vazia)'}

Rascunhos recentes (não repita):
${recentes.length ? recentes.map((r) => `- ${r}`).join('\n') : '(nenhum)'}
${recusas.length ? `\nO que a administração recusou e por quê (aprenda com isso):\n${recusas.map((r) => `- ${r}`).join('\n')}\n` : ''}`;
}

const brl = (n) => `R$ ${(+n || 0).toFixed(2).replace('.', ',')}`;
export function tabelaPrecos({ areas = [], pacotes = [] }, area = () => null) {
  const l = [];
  for (const m of pacotes) {
    const total = +m.precoPrazo || +m.precoVista;
    const n = Math.max(1, +m.maxParcelas || 1);
    l.push(`Pacote ${m.nome} (${+m.sessoes || 1} sessões${m.areas?.length ? `, ${m.areas.map((id) => area(id)?.nome).filter(Boolean).join(', ')}` : ''}): à vista ${brl(m.precoVista)}; parcelado ${n}x de ${brl(total / n)} (total ${brl(total)})`);
  }
  for (const a of areas) l.push(`Sessão avulsa ${a.nome}: ${brl(a.preco)}`);
  return l.slice(0, 80).join('\n');
}

export function criarSocial(ctx) {
  const { store, cfg } = ctx;
  const ag = () => ctx.agentes;
  const listar = async () => (await store.listar('socialPosts')).map((r) => ({ id: r.id, ...r.data }));

  function normalizar(i, hoje) {
    const formato = FORMATOS.includes(i.formato) ? i.formato : 'post';
    const dia = /^\d{4}-\d{2}-\d{2}$/.test(i.dia || '') && i.dia >= hoje ? i.dia : somarDias(hoje, 1);
    return {
      formato, titulo: limpa(i.titulo, 80) || 'Rascunho', gancho: limpaTexto(i.gancho, 300), legenda: limpaTexto(i.legenda, 2200),
      roteiro: (Array.isArray(i.roteiro) ? i.roteiro : []).slice(0, 12).map((x) => limpaTexto(x, 500)).filter(Boolean),
      arte: limpaTexto(i.arte, 800), objetivo: limpa(i.objetivo, 300),
      hashtags: [...new Set((Array.isArray(i.hashtags) ? i.hashtags : []).map((h) => `#${String(h).replace(/[^\p{L}\p{N}_]/gu, '')}`).filter((h) => h.length > 1))].slice(0, 15),
      dia, hora: /^([01]\d|2[0-3]):[0-5]\d$/.test(i.hora || '') ? i.hora : '12:00',
      precisaRT: !!i.precisaRT,
    };
  }

  // Grava o rascunho; se passar na conferência, já pede aprovação.
  async function salvar(dados, { usuario = SISTEMA_IA, origem = 'agente' } = {}) {
    const id = novoId();
    const motivos = conferir(dados);
    const doc = { ...dados, precisaRT: precisaRT(dados), motivos, status: motivos.length ? 'bloqueado' : 'aguardando', origem, criadoEm: new Date().toISOString(), aprovacaoId: null };
    await store.gravar('socialPosts', id, () => doc, { usuario, acao: 'rascunho do social media' });
    if (!motivos.length) await pedir(id);
    return { id, ...(await store.obter('socialPosts', id)) };
  }

  async function pedir(id) {
    const p = await store.obter('socialPosts', id);
    if (!p) return null;
    const desc = [
      `${p.formato.toUpperCase()} para ${p.dia.split('-').reverse().join('/')} às ${p.hora}.`,
      p.precisaRT ? 'ATENÇÃO: fala de pele ou saúde, precisa da responsável técnica antes de postar.' : '',
      `Gancho: ${p.gancho}`, `Legenda:\n${p.legenda}`,
      p.roteiro?.length ? `Roteiro:\n${p.roteiro.map((x, i) => `${i + 1}. ${x}`).join('\n')}` : '',
      `Arte: ${p.arte}`, 'Veja e edite em Comercial → Instagram.',
    ].filter(Boolean).join('\n\n');
    const ap = await ag().pedirAprovacao({ agente: 'social', tipo: 'social_post', titulo: `Instagram: ${p.titulo}`, descricao: desc, dados: { postId: id } });
    await store.gravar('socialPosts', id, (a) => ({ ...a, status: 'aguardando', aprovacaoId: ap.id, motivos: [] }), { usuario: SISTEMA_IA, semHistorico: true });
    return ap.id;
  }

  // Aprovado: fica pronto para postar (a equipe posta à mão; o sistema não publica).
  ag().aoAprovar('social_post', async (dados, { usuario }) => {
    const id = String(dados.postId || '');
    if (!idValido(id)) throw new Error('rascunho inválido');
    const p = await store.obter('socialPosts', id);
    if (!p) throw new Error('rascunho não encontrado');
    const motivos = conferir(p);
    if (motivos.length) throw new Error(`o texto foi mudado e agora quebra uma regra: ${motivos[0]}`);
    await store.gravar('socialPosts', id, (a) => ({ ...a, status: 'aprovado', aprovadoEm: new Date().toISOString(), aprovadoPor: usuario?.nome || '' }), { usuario, acao: 'aprovou post do Instagram' });
    return { postId: id };
  });

  // Status da aprovação (recusada pela missão) entra no rascunho ao listar.
  async function lista() {
    const aps = new Map((await ag().listarAprovacoes()).filter((a) => a.tipo === 'social_post').map((a) => [a.id, a]));
    return (await listar()).map((p) => {
      const ap = p.aprovacaoId && aps.get(p.aprovacaoId);
      if (p.status === 'aguardando' && ap?.status === 'recusado') return { ...p, status: 'recusado', motivoRecusa: ap.motivo || '', recusadoPor: ap.decididoPorNome || '' };
      return p;
    }).sort((a, b) => String(b.criadoEm).localeCompare(String(a.criadoEm)));
  }

  // ---------- chamada à IA ----------
  async function gerar({ quantidade = 1, tema = '', usuario = null } = {}) {
    const bloqueio = await ag().bloqueio('social');
    if (bloqueio) return { erro: bloqueio };
    const chave = await ag().chave('social');
    if (!chave) return { erro: 'sem_chave' };
    const config = { ...store.config(), _siteUrl: cfg.publicUrl || '' };
    const modelo = ag().conf().por.social.modelo;
    const hoje = agoraLocal().data;
    const todos = await lista();
    const recentes = todos.slice(0, 15).map((p) => `${p.dia} ${p.formato}: ${p.titulo}`);
    const recusas = todos.filter((p) => p.status === 'recusado' && p.motivoRecusa).slice(0, 8).map((p) => `${p.titulo}: ${p.motivoRecusa}`);
    const precos = tabelaPrecos(ctx.site?.catalogo?.() || {}, (id) => ctx.site?.area?.(id));
    const sistema = montarSistemaSocial(config, { precos, recentes, recusas, hoje });
    const n = Math.min(3, Math.max(1, Math.round(+quantidade || 1)));
    const pedido = `Escreva ${n} rascunho${n > 1 ? 's' : ''} para os próximos dias${tema ? `. Tema pedido pela clínica: ${limpa(tema, 300)}` : ''}.`;
    const client = new Anthropic({ apiKey: chave, fetch: (...a) => globalThis.fetch(...a), maxRetries: 2, timeout: 120000, baseURL: cfg.anthropicBase || undefined });
    let resp;
    try {
      resp = await client.messages.create({
        model: modelo, max_tokens: 6000,
        system: [{ type: 'text', text: sistema, cache_control: { type: 'ephemeral' } }],
        tools: [FERRAMENTA], tool_choice: { type: 'tool', name: 'salvar_rascunho', disable_parallel_tool_use: false },
        messages: [{ role: 'user', content: pedido }],
      });
    } catch (e) {
      await ag().registrar('social', { funcao: 'erro:ia', quem: usuario?.nome || 'rodada diária', erro: true, detalhe: String(e?.message || e).slice(0, 200) });
      return { erro: 'ia' };
    }
    const usd = custoUSD(modelo, resp.usage || {});
    await ag().somarUso('social', usd);
    const criados = [];
    for (const b of (resp.content || []).filter((x) => x.type === 'tool_use' && x.name === 'salvar_rascunho').slice(0, n)) {
      criados.push(await salvar(normalizar(b.input || {}, hoje), { usuario: usuario || SISTEMA_IA }));
    }
    await ag().registrar('social', { funcao: 'rascunhos', quem: usuario?.nome || 'rodada diária', usd, detalhe: `${criados.length} rascunho(s)${tema ? `: ${limpa(tema, 80)}` : ''}` });
    return { criados, usd };
  }

  // Edição pela equipe: volta para a conferência e, se passar, para a aprovação (o pedido antigo é recusado).
  async function editar(id, campos, usuario) {
    if (!idValido(id)) return { erro: 'Identificador inválido.', code: 400 };
    const p = await store.obter('socialPosts', id);
    if (!p) return { erro: 'Rascunho não encontrado.', code: 404 };
    if (['publicado', 'arquivado'].includes(p.status)) return { erro: 'Este rascunho já foi encerrado.', code: 409 };
    const hoje = agoraLocal().data;
    const novo = normalizar({ ...p, ...campos, hashtags: campos.hashtags ?? p.hashtags.map((h) => h.slice(1)) }, hoje);
    if (p.aprovacaoId) {
      const ap = await store.obter('iaAprovacoes', p.aprovacaoId);
      if (ap?.status === 'pendente') await ag().decidir(p.aprovacaoId, { aprovar: false, usuario, motivo: 'Rascunho editado; nova versão enviada para aprovação.' });
    }
    const motivos = conferir(novo);
    await store.gravar('socialPosts', id, (a) => ({ ...a, ...novo, precisaRT: precisaRT(novo), motivos, status: motivos.length ? 'bloqueado' : 'aguardando', aprovacaoId: null, editadoPor: usuario?.nome || '', editadoEm: new Date().toISOString() }), { usuario, acao: 'editou rascunho do Instagram' });
    if (!motivos.length) await pedir(id);
    return { ok: true, post: { id, ...(await store.obter('socialPosts', id)) } };
  }

  async function mudarStatus(id, status, usuario) {
    if (!idValido(id)) return { erro: 'Identificador inválido.', code: 400 };
    const p = (await lista()).find((x) => x.id === id);
    if (!p) return { erro: 'Rascunho não encontrado.', code: 404 };
    if (status === 'publicado' && p.status !== 'aprovado') return { erro: 'Só dá para marcar como postado depois da aprovação.', code: 409 };
    if (status === 'arquivado' && p.aprovacaoId && p.status === 'aguardando') await ag().decidir(p.aprovacaoId, { aprovar: false, usuario, motivo: 'Arquivado pela equipe.' });
    await store.gravar('socialPosts', id, (a) => ({ ...a, status, [`${status}Em`]: new Date().toISOString(), [`${status}Por`]: usuario?.nome || '' }), { usuario, acao: status === 'publicado' ? 'marcou post como postado' : 'arquivou rascunho do Instagram' });
    return { ok: true };
  }

  // Rodada diária: nos dias marcados, a partir do horário, uma vez por dia, só com o agente ligado.
  async function rodadaDiaria() {
    if (!ag().ativo('social')) return null;
    const a = agoraLocal();
    const c = confSocial(store.config());
    if (!c.dias.includes(diaSemana(a.data))) return null;
    const [h, m] = c.hora.split(':').map(Number);
    if (a.min < h * 60 + m) return null;
    let ja = false;
    await store.gravar('iaUso', `social_rodada_${a.data}`, (o) => { if (o) { ja = true; return o; } return { em: new Date().toISOString() }; }, { usuario: SISTEMA_IA, semHistorico: true });
    if (ja) return null;
    return gerar({ quantidade: c.porDia });
  }

  return { gerar, lista, editar, mudarStatus, pedir, rodadaDiaria, salvar };
}
