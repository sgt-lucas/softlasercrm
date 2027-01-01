// Agentes de IA da clínica: o que é comum a todos (dezembro/2026, etapa 1 do plano).
//
// - Catálogo dos agentes (WhatsApp, cérebro, social media, financeiro, estratégia), com o que cada um
//   faz sozinho, com aprovação e nunca. A lista é só para a tela: as travas de verdade são as funções
//   que o servidor oferece a cada agente (um agente não tem como chamar a função de outro).
// - Teto de gasto por agente e por mês, contado pelo uso que a Anthropic devolve em cada resposta.
//   Aviso no celular da administração ao chegar em 80% e ao bater o teto.
// - Interruptor geral: pausa todos os agentes de uma vez.
// - Chave da Anthropic por agente (cada uma num espaço de trabalho com limite próprio no console da
//   Anthropic), com a chave geral como reserva.
// - Registro de cada chamada (agente, função, quem pediu, custo), guardado por 90 dias.
// - Aprovações: o agente pede, a administração aprova ou recusa por uma missão; só então o servidor
//   executa a ação aprovada.
// - Base da clínica (o "cérebro"): textos aprovados que os agentes consultam.
import { novoId } from './seguranca.js';
import { idValido } from './store.js';
import { agoraLocal } from './agenda.js';
import { montarMissao } from './routes/missoes.js';

export const SISTEMA_IA = { id: null, nome: 'Agentes de IA' };
export const DIAS_REGISTRO = 90;

// Etapa do plano em que cada agente começa a funcionar. Antes disso a tela mostra "chega na etapa N".
export const AGENTES = {
  whatsapp: {
    nome: 'Atendimento no WhatsApp', etapa: 2, teto: 50, modelo: 'claude-haiku-5-5',
    resumo: 'Atende clientes e interessadas no WhatsApp oficial: dúvidas, preços da tabela, agenda e segunda via.',
    sozinho: ['Tirar dúvidas pela Base da clínica', 'Passar preços da tabela', 'Mostrar horários livres', 'Agendar avaliação e sessão de pacote', 'Remarcar com a antecedência mínima', 'Reenviar link de pagamento', 'Lembrete da véspera', 'Chamar a equipe'],
    aprovacao: ['Cancelar sessão (vem desligado)'],
    nunca: ['Dar desconto ou negociar', 'Responder saúde, reclamação ou reembolso (vai para a equipe)', 'Ver dados de outra cliente', 'Pedir cartão ou senha'],
  },
  cerebro: {
    nome: 'Cérebro (Perguntar)', etapa: 3, teto: 10, modelo: 'claude-haiku-5-5',
    resumo: 'Responde perguntas da equipe com a Base da clínica e os dados que o perfil de cada pessoa pode ver.',
    sozinho: ['Responder perguntas da equipe com os textos aprovados', 'Respeitar o perfil de quem pergunta (aplicadora não vê financeiro)'],
    aprovacao: ['Propor texto novo ou correção para a Base da clínica'],
    nunca: ['Mudar preço, pacote ou política', 'Mostrar dado que o perfil da pessoa não vê', 'Responder com o que não está na base'],
  },
  social: {
    nome: 'Social media (Instagram)', etapa: 1, teto: 40, tetoFotos: 25, modelo: 'claude-sonnet-5-5',
    resumo: 'Escreve rascunhos de posts, carrosséis, reels e stories (gancho, legenda, roteiro, arte e hashtags) em Comercial → Instagram. Nada é publicado: a administração aprova e a equipe posta.',
    sozinho: ['Rascunhos nos dias e horário marcados (padrão: segunda, quarta e sexta, 7h)', 'Escrever legendas, roteiros e hashtags com os preços do site', 'Descrever a arte na marca (azul-marinho e dourado)', 'Marcar o que precisa da responsável técnica'],
    aprovacao: ['Publicar qualquer post, carrossel ou story', 'Usar foto real de cliente (só com termo de imagem)'],
    nunca: ['Publicar sem aprovação', 'Inventar resultado, antes e depois ou depoimento', 'Prometer resultado garantido', 'Responder comentários ou direct'],
  },
  financeiro: {
    nome: 'Análise financeira', etapa: 4, teto: 10, modelo: 'claude-haiku-5-5',
    resumo: 'Lê caixa, contas a receber, inadimplência, custos e comissões (só leitura) e faz o resumo semanal.',
    sozinho: ['Ler os números (somente leitura)', 'Resumo semanal toda segunda', 'Responder perguntas da administração'],
    aprovacao: ['Criar missão de cobrança a partir das atrasadas'],
    nunca: ['Lançar, editar ou apagar valores', 'Dar baixa, emitir nota ou cobrar cliente', 'Enviar dado financeiro para fora do sistema'],
  },
  estrategia: {
    nome: 'Estratégia', etapa: 4, teto: 30, modelo: 'claude-sonnet-5-5',
    resumo: 'Relatório mensal com vendas, agenda, leads, sazonalidade e marketing; explica quedas e propõe ações.',
    sozinho: ['Relatório mensal (dia 2)', 'Explicar quedas e altas', 'Propor 3 a 5 ações', 'Responder perguntas'],
    aprovacao: ['Transformar uma ação proposta em missão, pauta do Instagram ou sugestão de promoção'],
    nunca: ['Mudar preço, criar promoção ou mexer na agenda', 'Falar com cliente', 'Ver dados pessoais de clientes (só números agregados)'],
  },
};
export const IDS_AGENTES = Object.keys(AGENTES);
// 16/12/2026: só o robô do WhatsApp roda dentro do sistema. Cérebro, financeiro, estratégia e social media
// passaram a ser feitos no Claude (plano do Lucas), sem custo de API. O código fica, mas eles nunca ligam.
export const AGENTES_APOSENTADOS = ['cerebro', 'financeiro', 'estrategia', 'social'];
export const AGENTES_NO_SISTEMA = IDS_AGENTES.filter((id) => !AGENTES_APOSENTADOS.includes(id));
export const segredoDe = (agente) => `ANTHROPIC_API_KEY_${agente.toUpperCase()}`;

// Mensagens da Meta pagas pela clínica (lembrete da véspera): teto à parte, em reais.
export const META_PADRAO = { teto: 40, custoLembreteUSD: 0.008 };

export const AGENTES_PADRAO = {
  pausaGeral: false,
  cotacaoDolar: 5.5,
  meta: { ...META_PADRAO },
  por: Object.fromEntries(IDS_AGENTES.filter((id) => id !== 'whatsapp').map((id) => [id, {
    ativo: false, teto: AGENTES[id].teto, modelo: AGENTES[id].modelo, ...(AGENTES[id].tetoFotos ? { tetoFotos: AGENTES[id].tetoFotos } : {}),
  }])),
};

// ---------- Base da clínica (o "cérebro") ----------
// Cada seção diz quais agentes a usam. A base de dúvidas do robô vira a seção "Dúvidas frequentes".
export const SECOES_PADRAO = [
  { id: 'sobre', titulo: 'Sobre a clínica', usaEm: ['whatsapp', 'cerebro', 'social', 'estrategia'], texto: 'Soft Laser Clinic: depilação a laser em Brasília (Sobradinho). Avaliação gratuita para conhecer a clínica, tirar dúvidas e montar o plano de sessões.' },
  { id: 'duvidas', titulo: 'Dúvidas frequentes', usaEm: ['whatsapp', 'cerebro', 'social'], texto: '' },
  { id: 'protocolos', titulo: 'Protocolos e procedimentos da equipe', usaEm: ['cerebro'], texto: '' },
  { id: 'politicas', titulo: 'Políticas (remarcação, cancelamento, reembolso)', usaEm: ['whatsapp', 'cerebro'], texto: '' },
  { id: 'marca', titulo: 'Marca e tom de voz', usaEm: ['social', 'cerebro'], texto: 'Cores: azul-marinho #101B39 e dourado #AF9767 / #E7D3A0. Tom acolhedor, profissional e direto. Nunca prometer resultado garantido nem usar "100%".' },
  { id: 'campanhas', titulo: 'Campanhas e promoções aprovadas', usaEm: ['whatsapp', 'cerebro', 'social', 'estrategia'], texto: '' },
];
export const MAX_SECOES = 30;
export const MAX_TEXTO_SECAO = 20000;
const limpa = (v, max) => String(v ?? '').replace(/[\u0000-\u0008\u000b-\u001f]/g, ' ').trim().slice(0, max);

// A base salva, ou a inicial (com a base de dúvidas que o robô já tinha).
export function baseDaClinica(config, basePadraoRobo = '') {
  const b = config.baseClinica;
  if (b && Array.isArray(b.secoes)) return b;
  return {
    versao: 0, atualizadoEm: null, atualizadoPor: '',
    secoes: SECOES_PADRAO.map((s) => (s.id === 'duvidas' ? { ...s, texto: config.robo?.base || basePadraoRobo } : { ...s })),
  };
}
export function limparSecoes(lista) {
  const vistos = new Set();
  return (Array.isArray(lista) ? lista : []).slice(0, MAX_SECOES).map((s, i) => {
    let id = String(s?.id || '').replace(/[^a-z0-9_-]/gi, '').slice(0, 40) || `s${i + 1}`;
    while (vistos.has(id)) id = `${id}_${i}`;
    vistos.add(id);
    return {
      id,
      titulo: limpa(s?.titulo, 120) || `Seção ${i + 1}`,
      texto: limpa(s?.texto, MAX_TEXTO_SECAO),
      usaEm: [...new Set((Array.isArray(s?.usaEm) ? s.usaEm : []).filter((a) => IDS_AGENTES.includes(a)))],
    };
  }).filter((s) => s.titulo || s.texto);
}
// Texto da base para um agente (só as seções marcadas para ele e com conteúdo).
export function textoDaBase(config, agente, basePadraoRobo = '') {
  return baseDaClinica(config, basePadraoRobo).secoes
    .filter((s) => (s.usaEm || []).includes(agente) && s.texto)
    .map((s) => `## ${s.titulo}\n${s.texto}`).join('\n\n');
}

export function confAgentes(config) {
  const a = config.agentes || {};
  const por = {};
  for (const id of IDS_AGENTES) {
    if (id === 'whatsapp') continue;
    por[id] = { ...AGENTES_PADRAO.por[id], ...(a.por?.[id] || {}) };
  }
  return {
    pausaGeral: !!a.pausaGeral,
    cotacaoDolar: +a.cotacaoDolar > 0 ? +a.cotacaoDolar : (+config.robo?.cotacaoDolar || AGENTES_PADRAO.cotacaoDolar),
    meta: { ...META_PADRAO, ...(a.meta || {}) },
    por,
  };
}

const mesAtual = () => agoraLocal().data.slice(0, 7);
const arred = (n) => Math.round(Number(n || 0) * 100) / 100;

export function criarAgentes(ctx) {
  const { store, segredos, avisos } = ctx;
  const conf = () => confAgentes(store.config());
  const handlers = new Map(); // tipo de aprovação → função que executa a ação aprovada

  // O uso do robô do WhatsApp continua em roboUso (mês); os demais em iaUso (agente_mês).
  const docUso = (agente, mes) => (agente === 'whatsapp' ? ['roboUso', mes] : ['iaUso', `${agente}_${mes}`]);

  function tetoDe(agente, config = store.config()) {
    if (agente === 'whatsapp') return +(config.robo?.tetoMensal ?? 50) || 0;
    return +confAgentes(config).por[agente]?.teto || 0;
  }
  function ativo(agente, config = store.config()) {
    if (agente === 'whatsapp') return !!config.robo?.ativo;
    if (AGENTES_APOSENTADOS.includes(agente)) return false;
    return !!confAgentes(config).por[agente]?.ativo;
  }

  async function uso(agente, mes = mesAtual()) {
    const [col, id] = docUso(agente, mes);
    const u = (await store.obter(col, id)) || {};
    const usd = +u.usd || 0;
    const fotosUsd = +u.fotosUsd || 0;
    const cot = conf().cotacaoDolar;
    return { agente, mes, usd, reais: arred(usd * cot), fotosReais: arred(fotosUsd * cot), chamadas: u.chamadas || 0, lembretes: u.lembretes || 0, lembretesReais: arred((u.lembretes || 0) * conf().meta.custoLembreteUSD * cot) };
  }

  // Pode chamar a IA agora? Devolve null (pode) ou o motivo.
  async function bloqueio(agente) {
    if (!AGENTES[agente]) return 'desconhecido';
    if (AGENTES_APOSENTADOS.includes(agente)) return 'aposentado';
    if (conf().pausaGeral) return 'pausa';
    const u = await uso(agente);
    if (u.reais >= tetoDe(agente)) return 'teto';
    return null;
  }

  // Avisos de 80% e de teto: uma vez por mês e por agente.
  async function conferirAvisos(agente) {
    const u = await uso(agente);
    const teto = tetoDe(agente);
    if (!teto) return;
    const nivel = u.reais >= teto ? 'teto' : u.reais >= teto * 0.8 ? '80' : null;
    if (!nivel) return;
    if (agente === 'whatsapp' && nivel === 'teto') return; // o robô já avisa e passa as conversas para a equipe
    const [col, id] = docUso(agente, u.mes);
    let avisar = false;
    await store.gravar(col, id, (a) => {
      const o = a || {};
      const ja = o.avisos || {};
      if (ja[nivel]) return o;
      avisar = true;
      return { ...o, avisos: { ...ja, [nivel]: new Date().toISOString() } };
    }, { usuario: SISTEMA_IA, semHistorico: true });
    if (!avisar) return;
    const brl = (n) => `R$ ${n.toFixed(2).replace('.', ',')}`;
    await avisos?.notificar({ papeis: ['admin'] }, nivel === 'teto'
      ? { titulo: `${AGENTES[agente].nome}: teto do mês atingido`, corpo: `Gasto de IA em ${brl(u.reais)} de ${brl(teto)}. O agente para até o mês virar ou o teto subir.`, url: '/sistema#config', tag: `ia_teto_${agente}`, item: { tipo: 'tela', id: 'agentes' } }
      : { titulo: `${AGENTES[agente].nome}: 80% do teto`, corpo: `Gasto de IA em ${brl(u.reais)} de ${brl(teto)} neste mês.`, url: '/sistema#config', tag: `ia_80_${agente}`, item: { tipo: 'tela', id: 'agentes' } }).catch(() => {});
  }

  // Soma o uso de uma chamada (o robô do WhatsApp já soma o dele; os outros chamam esta).
  async function somarUso(agente, usd, extra = {}) {
    const [col, id] = docUso(agente, mesAtual());
    await store.gravar(col, id, (a) => {
      const o = a || {};
      return { ...o, usd: (+o.usd || 0) + (+usd || 0), chamadas: (o.chamadas || 0) + 1, ...(extra.fotosUsd ? { fotosUsd: (+o.fotosUsd || 0) + extra.fotosUsd } : {}) };
    }, { usuario: SISTEMA_IA, semHistorico: true });
    await conferirAvisos(agente).catch(() => {});
  }
  async function somarLembrete() {
    const [col, id] = docUso('whatsapp', mesAtual());
    await store.gravar(col, id, (a) => ({ ...(a || {}), lembretes: ((a || {}).lembretes || 0) + 1 }), { usuario: SISTEMA_IA, semHistorico: true });
  }
  async function podeLembrete() {
    if (conf().pausaGeral) return false;
    const u = await uso('whatsapp');
    return u.lembretesReais < (+conf().meta.teto || 0);
  }

  async function chave(agente) {
    return (await segredos.ler(segredoDe(agente))) || (await segredos.ler('ANTHROPIC_API_KEY'));
  }

  // ---------- registro ----------
  async function registrar(agente, { funcao = 'resposta', quem = '', usd = 0, detalhe = '', erro = false } = {}) {
    const em = new Date().toISOString();
    const id = `${em.slice(0, 10).replace(/-/g, '')}_${novoId()}`;
    await store.gravar('iaRegistro', id, () => ({
      agente, em, funcao: limpa(funcao, 60), quem: limpa(quem, 120), usd: Math.round((+usd || 0) * 1e6) / 1e6, detalhe: limpa(detalhe, 300), ...(erro ? { erro: true } : {}),
    }), { usuario: SISTEMA_IA, semHistorico: true }).catch((e) => console.error('registro IA', e?.message || e));
  }
  async function limparRegistro(dias = DIAS_REGISTRO) {
    const corte = new Date(Date.now() - dias * 864e5).toISOString().slice(0, 10).replace(/-/g, '');
    const antigos = (await store.listar('iaRegistro')).filter((r) => r.id.slice(0, 8) < corte);
    for (const r of antigos) await store.apagar('iaRegistro', r.id, { usuario: SISTEMA_IA }).catch(() => {});
    return antigos.length;
  }
  async function ultimosRegistros({ agente = '', limite = 200 } = {}) {
    return (await store.listar('iaRegistro')).map((r) => ({ id: r.id, ...r.data }))
      .filter((r) => !agente || r.agente === agente)
      .sort((a, b) => String(b.em).localeCompare(String(a.em))).slice(0, limite);
  }

  // ---------- aprovações ----------
  function aoAprovar(tipo, fn) { handlers.set(tipo, fn); }

  // Quem aprova: a administração ativa da equipe (no máximo 5 pessoas).
  function aprovadores(config = store.config()) {
    const membros = (config.profissionais || []).filter((x) => x.ativo !== false);
    const admin = membros.filter((x) => x.funcao === 'admin');
    return (admin.length ? admin : membros.filter((x) => x.funcao === 'gerente')).slice(0, 5);
  }

  async function pedirAprovacao({ agente, tipo, titulo, descricao = '', dados = {} }) {
    if (!AGENTES[agente]) throw new Error('agente desconhecido');
    if (!handlers.has(tipo)) throw new Error(`tipo de aprovação sem ação: ${tipo}`);
    const id = novoId();
    const doc = {
      agente, tipo, titulo: limpa(titulo, 200), descricao: limpa(descricao, 4000), dados,
      status: 'pendente', criadoEm: new Date().toISOString(), missoes: [],
    };
    const ms = [];
    for (const m of aprovadores()) {
      const mid = `ap_${id}_${m.id}`.slice(0, 80);
      const missao = montarMissao({
        titulo: `Aprovar: ${doc.titulo}`,
        desc: `${AGENTES[agente].nome} pede aprovação.\n\n${doc.descricao}`.trim(),
        prioridade: 'normal', auto: { regra: 'aprovacaoIA' }, aprovacao: id,
      }, m, { id: 'sistema', nome: AGENTES[agente].nome });
      if (await ctx.criarMissao?.(mid, missao, SISTEMA_IA)) ms.push(mid);
    }
    doc.missoes = ms;
    await store.gravar('iaAprovacoes', id, () => doc, { usuario: SISTEMA_IA, acao: 'pediu aprovação' });
    await registrar(agente, { funcao: `pediu_aprovacao:${tipo}`, detalhe: doc.titulo });
    return { id, ...doc };
  }

  async function decidir(id, { aprovar, usuario, motivo = '' }) {
    if (!idValido(id)) return { erro: 'Identificador inválido.', code: 400 };
    const ap = await store.obter('iaAprovacoes', id);
    if (!ap) return { erro: 'Pedido não encontrado.', code: 404 };
    if (ap.status !== 'pendente') return { erro: `Este pedido já foi ${ap.status === 'aprovado' ? 'aprovado' : 'recusado'}${ap.decididoPorNome ? ` por ${ap.decididoPorNome}` : ''}.`, code: 409 };
    let resultado = null;
    if (aprovar) {
      const fn = handlers.get(ap.tipo);
      if (!fn) return { erro: 'Esta ação não está disponível nesta versão do sistema.', code: 400 };
      try { resultado = await fn(ap.dados || {}, { usuario, aprovacao: { id, ...ap } }); } catch (e) { return { erro: `A ação aprovada falhou: ${limpa(e?.message || e, 200)}`, code: 400 }; }
    }
    const status = aprovar ? 'aprovado' : 'recusado';
    let ganhou = true;
    await store.gravar('iaAprovacoes', id, (a) => {
      if (a?.status !== 'pendente') { ganhou = false; return a; }
      return { ...a, status, decididoEm: new Date().toISOString(), decididoPor: usuario?.id || null, decididoPorNome: usuario?.nome || '', motivo: limpa(motivo, 500), ...(resultado ? { resultado } : {}) };
    }, { usuario, acao: aprovar ? 'aprovou pedido de agente de IA' : 'recusou pedido de agente de IA' });
    if (!ganhou) return { erro: 'Outra pessoa decidiu este pedido ao mesmo tempo.', code: 409 };
    // Fecha as missões de aprovação de todos os aprovadores.
    for (const mid of ap.missoes || []) {
      await store.gravar('missoes', mid, (m) => {
        if (!m || m.status !== 'aberta') return m;
        const desp = { tipo: 'resolvido', texto: `${aprovar ? 'Aprovado' : 'Recusado'} por ${usuario?.nome || 'administração'}${motivo ? `: ${limpa(motivo, 300)}` : ''}`, em: new Date().toISOString(), por: usuario?.id || null, porNome: usuario?.nome || '' };
        return { ...m, status: 'encerrada', encerradaEm: desp.em, despachos: [...(m.despachos || []), desp] };
      }, { usuario, semHistorico: true }).catch(() => {});
    }
    await registrar(ap.agente, { funcao: `${status}:${ap.tipo}`, quem: usuario?.nome || '', detalhe: ap.titulo });
    return { ok: true, status, resultado };
  }

  async function listarAprovacoes({ status = '' } = {}) {
    return (await store.listar('iaAprovacoes')).map((r) => ({ id: r.id, ...r.data }))
      .filter((a) => !status || a.status === status)
      .sort((a, b) => String(b.criadoEm).localeCompare(String(a.criadoEm))).slice(0, 200);
  }

  // Ação aprovada da etapa 1: texto novo (ou trocado) numa seção da Base da clínica.
  // O cérebro (etapa 3) usa para propor correções; a administração aprova antes de valer.
  aoAprovar('base_secao', async (dados, { usuario }) => {
    const secaoId = String(dados.secaoId || '').replace(/[^a-z0-9_-]/gi, '').slice(0, 40);
    const titulo = limpa(dados.titulo, 120);
    const textoNovo = limpa(dados.texto, MAX_TEXTO_SECAO);
    if (!textoNovo) throw new Error('texto vazio');
    let alvo = '';
    await store.gravar('config', 'clinica', (a) => {
      const c = a || {};
      const base = baseDaClinica(c, ctx.basePadraoRobo || '');
      const secoes = base.secoes.map((s) => ({ ...s }));
      let s = secaoId && secoes.find((x) => x.id === secaoId);
      if (s) { s.texto = dados.modo === 'acrescentar' && s.texto ? `${s.texto}\n${textoNovo}` : textoNovo; alvo = s.id; }
      else {
        if (secoes.length >= MAX_SECOES) throw new Error('a base já tem o máximo de seções');
        const usaEm = Array.isArray(dados.usaEm) ? dados.usaEm.filter((x) => IDS_AGENTES.includes(x)) : ['cerebro'];
        s = { id: `s_${novoId().slice(0, 8)}`, titulo: titulo || 'Nova seção', texto: textoNovo, usaEm };
        secoes.push(s); alvo = s.id;
      }
      return { ...c, baseClinica: { versao: (base.versao || 0) + 1, atualizadoEm: new Date().toISOString(), atualizadoPor: usuario?.nome || '', secoes } };
    }, { usuario, acao: 'aprovou mudança na Base da clínica' });
    return { secaoId: alvo };
  });

  return { conf, uso, bloqueio, somarUso, somarLembrete, podeLembrete, conferirAvisos, chave, tetoDe, ativo, registrar, limparRegistro, ultimosRegistros, aoAprovar, pedirAprovacao, decidir, listarAprovacoes, aprovadores };
}
