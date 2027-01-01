// Trabalho dos agentes de IA além do WhatsApp (dezembro/2026, etapas 3 a 5 do plano):
//
// - Financeiro: só leitura. Missão diária com os pagamentos de balcão sem baixa (sem IA), resumo
//   semanal toda segunda e respostas à administração. Pede aprovação para criar missão de cobrança.
// - Cérebro: responde a equipe só com a Base da clínica. Guarda as perguntas que a base não responde
//   (da equipe e do WhatsApp) e, toda terça, agrupa essas perguntas numa missão para completar a base.
//   Propõe texto novo para a base só com o que a própria equipe escreveu, e a administração aprova.
// - Estratégia: relatório mensal (a partir do dia 2) com números agregados do mês contra o anterior,
//   explica quedas e altas e propõe de 3 a 5 ações; no mês seguinte confere se as ações deram certo.
// - Social media: toda quinta propõe a pauta da semana seguinte (legendas e ideias de arte). Vira um
//   pedido de aprovação; aprovado, fica pronto para a equipe publicar à mão.
//
// Travas: cada agente só usa as ferramentas daqui (nenhuma grava valores, fala com cliente ou publica),
// respeita o interruptor geral, o teto do mês e o "ligado" de cada um, e cada chamada entra no registro.
import Anthropic from '@anthropic-ai/sdk';
import { AGENTES, SISTEMA_IA, textoDaBase, MAX_TEXTO_SECAO } from './agentes.js';
import { custoUSD } from './robo.js';
import { agoraLocal, somarDias, diaSemana } from './agenda.js';
import { montarMissao } from './routes/missoes.js';
import { novoId } from './seguranca.js';

const YMD = /^\d{4}-\d{2}-\d{2}$/;
const YM = /^\d{4}-\d{2}$/;
const arred = (n) => Math.round(Number(n || 0) * 100) / 100;
const limpa = (v, max) => String(v ?? '').replace(/[\u0000-\u0008\u000b-\u001f]/g, ' ').trim().slice(0, max);
const primeiro = (n) => String(n || '').trim().split(/\s+/)[0] || '';
const dia = (v) => String(v || '').slice(0, 10);
const brl = (n) => `R$ ${arred(n).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
// Tira números longos (telefone, CPF, cartão) e e-mails de textos que vão para a IA ou para o registro.
export const semDadosPessoais = (t, max = 160) => limpa(String(t || '').replace(/\S+@\S+/g, '[e-mail]').replace(/\d[\d\s.()/-]{6,}\d/g, '[número]'), max);
// Promessas que a clínica não faz (Base: "Nunca prometer resultado garantido nem usar 100%").
export const PROIBIDO_SOCIAL = /100\s*%|garantid|antes e depois|depoimento|sem dor nenhuma|definitiv/i;

const PAGO_NO_BALCAO = (p) => ['credito', 'debito', 'dinheiro'].includes(p.formaPrevista || p.forma);
const NOME_FORMA = { pix: 'Pix', credito: 'cartão de crédito', debito: 'cartão de débito', dinheiro: 'dinheiro', boleto: 'boleto', recorrente: 'recorrente', link: 'link de pagamento' };
const mesAnterior = (ym) => { const [a, m] = ym.split('-').map(Number); return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, '0')}`; };
const fimDoMes = (ym) => { const [a, m] = ym.split('-').map(Number); return new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10); };
const dentro = (d, de, ate) => !!d && d >= de && d <= ate;

export function criarTrabalhoAgentes(ctx) {
  const { store, cfg } = ctx;
  const ag = ctx.agentes;
  const todos = async (col) => (await store.listar(col)).map((r) => ({ id: r.id, ...r.data }));

  // ---------- uma conversa com a IA, com as travas comuns ----------
  // Devolve { texto, usd, usadas } ou { erro }.
  async function conversarIA(agente, { sistema, mensagens, ferramentas = [], executar = null, quem = '', funcao = 'resposta', maxVoltas = 6, effort = 'low', maxTokens = 4000 }) {
    if (!AGENTES[agente]) return { erro: 'desconhecido' };
    if (!ag.ativo(agente)) return { erro: 'desligado' };
    const b = await ag.bloqueio(agente);
    if (b) return { erro: b };
    const chave = await ag.chave(agente);
    if (!chave) return { erro: 'sem_chave' };
    const modelo = ag.conf().por[agente]?.modelo || AGENTES[agente].modelo;
    const client = new Anthropic({ apiKey: chave, fetch: (...a) => globalThis.fetch(...a), maxRetries: 2, timeout: 120000, baseURL: cfg.anthropicBase || undefined });
    const msgs = mensagens.map((m) => ({ ...m }));
    const usadas = [];
    let usd = 0;
    const fim = async (res) => {
      await ag.registrar(agente, { funcao: res.erro ? `erro:${res.erro}` : usadas.length ? `${funcao} (${[...new Set(usadas)].join(', ')})` : funcao, quem, usd, erro: !!res.erro, detalhe: res.detalhe || '' });
      return { ...res, usd, usadas };
    };
    for (let i = 0; i < maxVoltas; i++) {
      if (i > 0) { const b2 = await ag.bloqueio(agente); if (b2) return fim({ erro: b2 }); }
      let resp;
      try {
        resp = await client.messages.create({
          model: modelo,
          max_tokens: maxTokens,
          system: [{ type: 'text', text: sistema, cache_control: { type: 'ephemeral' } }],
          ...(ferramentas.length ? { tools: ferramentas } : {}),
          messages: msgs,
          output_config: { effort },
        });
      } catch (e) {
        console.error(`agente ${agente}`, e?.status || '', e?.message || e);
        return fim({ erro: 'ia', detalhe: limpa(e?.message || e, 200) });
      }
      const custo = custoUSD(modelo, resp.usage || {});
      usd += custo;
      await ag.somarUso(agente, custo);
      if (resp.stop_reason === 'refusal') return fim({ erro: 'recusa' });
      const usos = (resp.content || []).filter((x) => x.type === 'tool_use');
      if (resp.stop_reason !== 'tool_use' || !usos.length || !executar) {
        const texto = (resp.content || []).filter((x) => x.type === 'text').map((x) => x.text).join('\n').trim();
        return fim({ texto: texto || (resp.stop_reason === 'max_tokens' ? '(A resposta ficou longa demais e foi cortada.)' : ''), cortado: resp.stop_reason === 'max_tokens' });
      }
      msgs.push({ role: 'assistant', content: resp.content });
      const resultados = [];
      for (const u of usos) {
        usadas.push(u.name);
        let res;
        try { res = await executar(u.name, u.input && typeof u.input === 'object' ? u.input : {}); } catch (e) { console.error(`agente ${agente} ferramenta`, u.name, e?.message || e); res = { erro: 'Falha interna nesta ação.' }; }
        resultados.push({ type: 'tool_result', tool_use_id: u.id, content: JSON.stringify(res ?? {}), ...(res?.erro ? { is_error: true } : {}) });
      }
      msgs.push({ role: 'user', content: resultados });
    }
    return fim({ erro: 'voltas', detalhe: 'não concluiu dentro do limite de passos' });
  }

  // ---------- marcadores das rotinas (uma vez por dia, semana ou mês) ----------
  async function marcar(id) {
    let novo = false;
    await store.gravar('iaRotinas', id, (a) => { if (a) return a; novo = true; return { em: new Date().toISOString() }; }, { usuario: SISTEMA_IA, semHistorico: true });
    return novo;
  }
  async function desmarcar(id) { await store.apagar('iaRotinas', id, { usuario: SISTEMA_IA }).catch(() => {}); }

  async function salvarRelatorio(agente, { tipo, titulo, texto, periodo = '', extra = {} }) {
    const id = `${agente}_${tipo}_${periodo || agoraLocal().data}`.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 80);
    const doc = { agente, tipo, titulo: limpa(titulo, 200), texto: limpa(texto, 20000), periodo, criadoEm: new Date().toISOString(), ...extra };
    await store.gravar('iaRelatorios', id, () => doc, { usuario: SISTEMA_IA, semHistorico: true });
    await ctx.avisos?.notificar({ papeis: ['admin'] }, { titulo: `${AGENTES[agente].nome}: ${doc.titulo}`, corpo: 'O relatório está em Configurações → Agentes de IA → Relatórios.', url: '/sistema#config', tag: `ia_rel_${agente}`, item: { tipo: 'tela', id: 'agentes' } }).catch(() => {});
    return { id, ...doc };
  }

  async function missaoParaAdmin(id, base) {
    const resp = ag.aprovadores()[0];
    if (!resp) return null;
    const m = montarMissao(base, resp, { id: 'sistema', nome: base.criador || 'Agentes de IA' });
    return (await ctx.criarMissao?.(id, m, SISTEMA_IA)) ? id : null;
  }

  // =====================================================================
  // Financeiro
  // =====================================================================
  async function numerosFinanceiros(de, ate) {
    const hoje = agoraLocal().data;
    const [pags, desps] = await Promise.all([todos('pagamentos'), todos('despesas')]);
    const pagos = pags.filter((p) => ['pago', 'validado'].includes(p.status) && dentro(dia(p.pagoEm || p.vencimento), de, ate));
    const porForma = {};
    for (const p of pagos) { const f = NOME_FORMA[p.forma] || p.forma || 'sem forma'; porForma[f] = arred((porForma[f] || 0) + (+p.valor || 0)); }
    const despPagas = desps.filter((d) => d.status === 'pago' && dentro(dia(d.pagoEm || d.vencimento), de, ate));
    const porCategoria = {};
    for (const d of despPagas) { const c = d.categoria || 'sem categoria'; porCategoria[c] = arred((porCategoria[c] || 0) + (+d.valor || 0)); }
    const pend = pags.filter((p) => p.status === 'pendente' && p.vencimento);
    const aReceber30 = pend.filter((p) => p.vencimento >= hoje && p.vencimento <= somarDias(hoje, 30));
    const vencidas = pend.filter((p) => p.vencimento < hoje && !PAGO_NO_BALCAO(p));
    const faixas = { 'até 30 dias': 0, '31 a 60 dias': 0, '61 a 90 dias': 0, 'mais de 90 dias': 0 };
    for (const p of vencidas) {
      const d = Math.round((Date.parse(`${hoje}T12:00:00Z`) - Date.parse(`${p.vencimento}T12:00:00Z`)) / 864e5);
      const k = d <= 30 ? 'até 30 dias' : d <= 60 ? '31 a 60 dias' : d <= 90 ? '61 a 90 dias' : 'mais de 90 dias';
      faixas[k] = arred(faixas[k] + (+p.valor || 0));
    }
    const balcao = pend.filter((p) => p.vencimento < hoje && PAGO_NO_BALCAO(p));
    const despesasProx7 = desps.filter((d) => d.status !== 'pago' && d.vencimento && d.vencimento >= hoje && d.vencimento <= somarDias(hoje, 7));
    const soma = (l) => arred(l.reduce((s, x) => s + (+x.valor || 0), 0));
    return {
      periodo: { de, ate },
      recebido: { total: soma(pagos), quantidade: pagos.length, por_forma: porForma },
      despesas_pagas: { total: soma(despPagas), por_categoria: porCategoria },
      resultado_do_periodo: arred(soma(pagos) - soma(despPagas)),
      a_receber_proximos_30_dias: { total: soma(aReceber30), parcelas: aReceber30.length },
      vencidas: { total: soma(vencidas), parcelas: vencidas.length, clientes: new Set(vencidas.map((p) => p.clienteId)).size, por_atraso: faixas },
      balcao_sem_baixa: { total: soma(balcao), quantidade: balcao.length, observacao: 'Cartão e dinheiro são pagos na hora: "pendente" aqui quase sempre é baixa esquecida, não dívida.' },
      despesas_a_vencer_7_dias: { total: soma(despesasProx7), quantidade: despesasProx7.length },
    };
  }

  async function vencidasPorCliente() {
    const hoje = agoraLocal().data;
    const pend = (await store.listarPor('pagamentos', 'status', 'pendente')).map((x) => ({ id: x.id, ...x.data }))
      .filter((p) => p.clienteId && p.vencimento && p.vencimento < hoje && !PAGO_NO_BALCAO(p));
    const por = new Map();
    for (const p of pend) {
      const o = por.get(p.clienteId) || { cliente_id: p.clienteId, total: 0, parcelas: 0, mais_antiga: p.vencimento };
      o.total = arred(o.total + (+p.valor || 0)); o.parcelas++; if (p.vencimento < o.mais_antiga) o.mais_antiga = p.vencimento;
      por.set(p.clienteId, o);
    }
    const lista = [...por.values()].sort((a, b) => b.total - a.total).slice(0, 40);
    for (const o of lista) {
      const c = await store.obter('clientes', o.cliente_id);
      o.nome = c?.nome ? `${primeiro(c.nome)} ${String(c.nome).trim().split(/\s+/).slice(1).map((x) => x[0] ? `${x[0]}.` : '').join(' ')}`.trim() : 'sem ficha';
      o.dias_de_atraso = Math.round((Date.parse(`${hoje}T12:00:00Z`) - Date.parse(`${o.mais_antiga}T12:00:00Z`)) / 864e5);
      o.aviso_formal = o.parcelas >= 4 ? 'tem 4 ou mais vencidas: vale a cláusula 11.4 (aviso formal pela equipe)' : '';
    }
    return lista;
  }

  const FER_FINANCEIRO = [
    { name: 'numeros_do_periodo', description: 'Números do caixa entre duas datas (AAAA-MM-DD, até 400 dias): recebido por forma, despesas pagas por categoria, a receber, vencidas por faixa de atraso e balcão sem baixa.', input_schema: { type: 'object', properties: { de: { type: 'string' }, ate: { type: 'string' } }, required: ['de', 'ate'], additionalProperties: false } },
    { name: 'vencidas_por_cliente', description: 'Clientes com parcelas vencidas (sem contar cartão e dinheiro do balcão), da maior dívida para a menor, com o nome abreviado.', input_schema: { type: 'object', properties: {}, additionalProperties: false } },
    { name: 'pedir_missao_cobranca', description: 'Pede à administração aprovação para criar uma missão de cobrança com estas clientes (cliente_id de vencidas_por_cliente). Não cobra ninguém: só cria a tarefa para a equipe depois do sim.', input_schema: { type: 'object', properties: { clientes: { type: 'array', items: { type: 'string' }, maxItems: 20 }, observacao: { type: 'string' } }, required: ['clientes'], additionalProperties: false } },
  ];
  function executarFinanceiro(quem) {
    return async (nome, e) => {
      if (nome === 'numeros_do_periodo') {
        if (!YMD.test(e.de || '') || !YMD.test(e.ate || '') || e.de > e.ate) return { erro: 'Datas inválidas. Use AAAA-MM-DD, com de antes de ate.' };
        if ((Date.parse(e.ate) - Date.parse(e.de)) / 864e5 > 400) return { erro: 'Período longo demais: até 400 dias.' };
        return numerosFinanceiros(e.de, e.ate);
      }
      if (nome === 'vencidas_por_cliente') return { clientes: await vencidasPorCliente() };
      if (nome === 'pedir_missao_cobranca') {
        const lista = await vencidasPorCliente();
        const ids = [...new Set((Array.isArray(e.clientes) ? e.clientes : []).map(String))].slice(0, 20);
        const escolhidas = lista.filter((c) => ids.includes(c.cliente_id));
        if (!escolhidas.length) return { erro: 'Nenhuma dessas clientes tem parcela vencida agora.' };
        const ap = await ag.pedirAprovacao({
          agente: 'financeiro', tipo: 'missao_cobranca',
          titulo: `Missão de cobrança: ${escolhidas.length} cliente(s), ${brl(escolhidas.reduce((s, c) => s + c.total, 0))}`,
          descricao: `${escolhidas.map((c) => `${c.nome}: ${brl(c.total)} em ${c.parcelas} parcela(s), a mais antiga há ${c.dias_de_atraso} dias${c.aviso_formal ? ` (${c.aviso_formal})` : ''}`).join('\n')}${e.observacao ? `\n\nObservação do agente: ${semDadosPessoais(e.observacao, 500)}` : ''}${quem ? `\n\nPedido feito a partir de: ${quem}` : ''}`,
          dados: { clientes: escolhidas.map((c) => ({ id: c.cliente_id, nome: c.nome, total: c.total, parcelas: c.parcelas, dias: c.dias_de_atraso })) },
        });
        return { ok: true, aprovacao_id: ap.id, observacao: 'Pedido enviado à administração. Nada foi cobrado.' };
      }
      return { erro: 'Ferramenta desconhecida.' };
    };
  }
  const SISTEMA_FINANCEIRO = () => `Você é o agente de análise financeira da clínica de depilação a laser Soft Laser (Brasília). Fala com a administração, em português do Brasil, de forma direta e curta.
Regras:
1. Você só lê números. Não lança, não edita, não dá baixa, não emite nota e não cobra ninguém. Se pedirem, diga que isso é com a equipe no sistema.
2. Use só os números das ferramentas. Não invente valor, não arredonde para mais e diga quando um número não está disponível.
3. Cartão e dinheiro são pagos na hora, no balcão: "pendente" nessas formas é baixa esquecida, não inadimplência. Nunca some isso às vencidas.
4. Quem tem 4 ou mais parcelas vencidas recebe o aviso formal da cláusula 11.4 pela equipe: não sugira mensagem automática para essas pessoas.
5. Para cobrança, você pode pedir aprovação de uma missão para a equipe (pedir_missao_cobranca). Nunca prometa desconto nem negocie.
6. Escreva valores como R$ 1.234,56 e datas como 11/12/2026. Hoje é ${agoraLocal().data}.`;

  aoAprovarCobranca();
  function aoAprovarCobranca() {
    ag.aoAprovar('missao_cobranca', async (dados, { usuario }) => {
      const cl = (Array.isArray(dados.clientes) ? dados.clientes : []).slice(0, 20);
      if (!cl.length) throw new Error('sem clientes');
      const membro = (store.config().profissionais || []).find((p) => p.id === usuario?.membroId && p.ativo !== false) || ag.aprovadores()[0];
      if (!membro) throw new Error('ninguém na equipe para receber a missão');
      const id = `ia_cobr_${novoId().slice(0, 10)}`;
      const m = montarMissao({
        titulo: `Cobrança: ${cl.length} cliente(s) com parcelas vencidas`,
        desc: 'Missão aprovada a partir do agente financeiro. Confira no sistema antes de falar com a cliente: pode ser baixa esquecida. Quem tem 4 ou mais vencidas recebe o aviso formal da cláusula 11.4.',
        passos: cl.map((c) => `${limpa(c.nome, 60)}: ${brl(c.total)} em ${+c.parcelas || 0} parcela(s), há ${+c.dias || 0} dias`),
        prioridade: 'normal',
        ...(cl.length === 1 ? { vinculo: { tipo: 'cliente', id: cl[0].id, nome: cl[0].nome } } : {}),
      }, membro, { id: 'sistema', nome: AGENTES.financeiro.nome });
      await ctx.criarMissao?.(id, m, usuario);
      return { missaoId: id };
    });
  }

  // Missão do dia com os pagamentos de balcão sem baixa (sem IA: é conta, não análise).
  async function missaoBalcao({ forcar = false } = {}) {
    if (!ag.ativo('financeiro') || ag.conf().pausaGeral) return { pulou: 'desligado' };
    const hoje = agoraLocal().data;
    const marca = `fin_balcao_${hoje}`;
    if (!forcar && !(await marcar(marca))) return { pulou: 'já feito hoje' };
    const pend = (await store.listarPor('pagamentos', 'status', 'pendente')).map((x) => ({ id: x.id, ...x.data }))
      .filter((p) => p.vencimento && p.vencimento < hoje && PAGO_NO_BALCAO(p))
      .sort((a, b) => String(a.vencimento).localeCompare(String(b.vencimento)));
    if (!pend.length) return { ok: true, itens: 0 };
    const passos = [];
    for (const p of pend.slice(0, 30)) {
      const c = p.clienteId ? await store.obter('clientes', p.clienteId) : null;
      passos.push(`${primeiro(c?.nome) || 'Sem cliente'}: ${brl(p.valor)} (${NOME_FORMA[p.formaPrevista || p.forma] || 'balcão'}), de ${p.vencimento.split('-').reverse().join('/')}`);
    }
    const id = await missaoParaAdmin(`ia_balcao_${hoje}${forcar ? `_${novoId().slice(0, 4)}` : ''}`, {
      titulo: `Dar baixa: ${pend.length} pagamento(s) de balcão ainda pendente(s)`,
      desc: `Cartão e dinheiro são pagos na hora. Se continuam pendentes, falta a baixa no sistema (ou o pagamento não aconteceu). Total: ${brl(pend.reduce((s, p) => s + (+p.valor || 0), 0))}.${pend.length > 30 ? ` Mostrando os 30 mais antigos de ${pend.length}.` : ''}`,
      passos, criador: AGENTES.financeiro.nome,
    });
    await ag.registrar('financeiro', { funcao: 'missao_balcao', detalhe: `${pend.length} pagamento(s)` });
    return { ok: true, itens: pend.length, missaoId: id };
  }

  async function resumoSemanal({ forcar = false } = {}) {
    const hoje = agoraLocal().data;
    const ate = somarDias(hoje, -1); const de = somarDias(hoje, -7);
    const marca = `fin_semana_${hoje}`;
    if (!forcar && !(await marcar(marca))) return { pulou: 'já feito' };
    const [atual, anterior] = await Promise.all([numerosFinanceiros(de, ate), numerosFinanceiros(somarDias(de, -7), somarDias(de, -1))]);
    const r = await conversarIA('financeiro', {
      sistema: SISTEMA_FINANCEIRO(), funcao: 'resumo_semanal', quem: 'rotina de segunda', ferramentas: FER_FINANCEIRO, executar: executarFinanceiro('resumo semanal'),
      mensagens: [{ role: 'user', content: `Escreva o resumo financeiro da semana (${de} a ${ate}) para a administração, em até 12 linhas: o que entrou, o que saiu, o que vence, as vencidas e o balcão sem baixa, com a comparação com a semana anterior. Termine com no máximo 3 pontos de atenção. Se valer a pena, peça a missão de cobrança das maiores vencidas.\n\nSemana: ${JSON.stringify(atual)}\n\nSemana anterior: ${JSON.stringify(anterior)}` }],
    });
    if (r.erro) { if (!forcar) await desmarcar(marca); return r; }
    return salvarRelatorio('financeiro', { tipo: 'semanal', titulo: `Resumo da semana ${de.split('-').reverse().join('/')} a ${ate.split('-').reverse().join('/')}`, texto: r.texto, periodo: hoje });
  }

  // =====================================================================
  // Cérebro
  // =====================================================================
  async function guardarPergunta(origem, pergunta, quem = '') {
    const p = semDadosPessoais(pergunta, 300);
    if (p.length < 4) return null;
    const em = new Date().toISOString();
    const id = `${em.slice(0, 10).replace(/-/g, '')}_${novoId()}`;
    await store.gravar('iaPerguntas', id, () => ({ origem, pergunta: p, quem: limpa(quem, 80), em }), { usuario: SISTEMA_IA, semHistorico: true });
    return id;
  }
  ctx.guardarPerguntaSemResposta = guardarPergunta;

  const FER_CEREBRO = [
    { name: 'sem_resposta', description: 'Anota uma pergunta que a Base da clínica não responde, para a administração completar a base depois. Use sempre que não encontrar a resposta na base.', input_schema: { type: 'object', properties: { pergunta: { type: 'string' } }, required: ['pergunta'], additionalProperties: false } },
    { name: 'propor_texto_base', description: 'Propõe um texto novo para a Base da clínica, só com o que a pessoa da equipe escreveu nesta conversa (nunca com conhecimento seu). Vai para aprovação da administração antes de valer.', input_schema: { type: 'object', properties: { secao_id: { type: 'string', description: 'Seção existente (ex.: duvidas, protocolos, politicas) ou vazio para seção nova' }, titulo: { type: 'string' }, texto: { type: 'string' }, motivo: { type: 'string' } }, required: ['texto', 'motivo'], additionalProperties: false } },
  ];
  function executarCerebro(usuario) {
    return async (nome, e) => {
      if (nome === 'sem_resposta') { await guardarPergunta('equipe', e.pergunta, usuario?.nome); return { ok: true }; }
      if (nome === 'propor_texto_base') {
        const texto = limpa(e.texto, MAX_TEXTO_SECAO);
        if (texto.length < 10) return { erro: 'Texto curto demais.' };
        if (PROIBIDO_SOCIAL.test(texto)) return { erro: 'O texto promete resultado (100%, garantido, definitivo): reescreva sem promessa.' };
        const hoje = agoraLocal().data;
        const doDia = (await ag.listarAprovacoes({ status: 'pendente' })).filter((a) => a.agente === 'cerebro' && dia(a.criadoEm) === new Date().toISOString().slice(0, 10)).length;
        if (doDia >= 5) return { erro: 'Já há 5 propostas da base esperando aprovação hoje. Peça para a administração revisar antes.' };
        const secoes = (store.config().baseClinica?.secoes || []).map((s) => s.id);
        const secaoId = secoes.includes(String(e.secao_id || '')) ? e.secao_id : '';
        const ap = await ag.pedirAprovacao({
          agente: 'cerebro', tipo: 'base_secao',
          titulo: `Base da clínica: ${secaoId ? `acrescentar em "${secaoId}"` : `seção nova "${limpa(e.titulo, 80) || 'sem título'}"`}`,
          descricao: `Proposto por ${usuario?.nome || 'equipe'} em ${hoje.split('-').reverse().join('/')}.\nMotivo: ${limpa(e.motivo, 300)}\n\nTexto:\n${texto}`,
          dados: { secaoId, modo: 'acrescentar', titulo: limpa(e.titulo, 120), texto, usaEm: ['cerebro', 'whatsapp'] },
        });
        return { ok: true, aprovacao_id: ap.id, observacao: 'Enviado para aprovação. Só vale depois do sim da administração.' };
      }
      return { erro: 'Ferramenta desconhecida.' };
    };
  }
  // Procedimentos (Missões → Procedimentos) também valem como base do cérebro: a gerência mantém.
  async function textoProcedimentos() {
    const ps = (await todos('procedimentos')).sort((a, b) => String(a.categoria || '').localeCompare(String(b.categoria || '')) || String(a.titulo || '').localeCompare(String(b.titulo || '')));
    let out = '';
    for (const p of ps) { const t = `## ${limpa(p.titulo, 150)}${p.categoria ? ` (${limpa(p.categoria, 60)})` : ''}\n${limpa(p.texto, 4000)}\n\n`; if (out.length + t.length > 40000) break; out += t; }
    return out.trim();
  }
  const SISTEMA_CEREBRO = (procs = '') => `Você é o "cérebro" da clínica Soft Laser (depilação a laser, Brasília). Responde perguntas da equipe, em português do Brasil, de forma curta e prática.
Regras:
1. Responda só com o que está na Base da clínica e nos Procedimentos da equipe abaixo. Se a resposta não estiver lá, diga que a base ainda não tem essa resposta, anote com sem_resposta e sugira perguntar à administração. Nunca complete com conhecimento seu, principalmente sobre saúde, preço ou política.
2. Você não vê dados de clientes, agenda nem financeiro. Se pedirem, diga onde fica no sistema.
3. Se a pessoa da equipe escrever um procedimento ou resposta e pedir para guardar, use propor_texto_base com as palavras dela; vale só depois da aprovação.
4. Não mude preço, pacote nem política: isso é decisão da administração.

# Base da clínica
${textoDaBase(store.config(), 'cerebro', ctx.basePadraoRobo || '') || '(A base ainda está vazia.)'}${procs ? `\n\n# Procedimentos da equipe\n${procs}` : ''}`;

  // Toda terça: agrupa as perguntas sem resposta da semana numa missão para a administração.
  async function perguntasDaSemana({ forcar = false } = {}) {
    const hoje = agoraLocal().data;
    const marca = `cer_semana_${hoje}`;
    if (!forcar && !(await marcar(marca))) return { pulou: 'já feito' };
    const corte = somarDias(hoje, -7).replace(/-/g, '');
    const lista = (await todos('iaPerguntas')).filter((p) => p.id.slice(0, 8) >= corte && !p.tratada);
    if (!lista.length) return { ok: true, perguntas: 0 };
    const r = await conversarIA('cerebro', {
      sistema: SISTEMA_CEREBRO(await textoProcedimentos()), funcao: 'perguntas_da_semana', quem: 'rotina de terça',
      mensagens: [{ role: 'user', content: `Estas perguntas chegaram na última semana e a Base da clínica não respondeu (origem: whatsapp = clientes; equipe = equipe interna). Agrupe as parecidas e devolva só uma lista, da mais frequente para a menos, no formato "- (N vezes) pergunta resumida → seção da base onde a resposta deveria ficar". No máximo 10 linhas. Não escreva as respostas.\n\n${lista.slice(0, 200).map((p) => `[${p.origem}] ${p.pergunta}`).join('\n')}` }],
    });
    if (r.erro) { if (!forcar) await desmarcar(marca); return r; }
    const rel = await salvarRelatorio('cerebro', { tipo: 'perguntas', titulo: `${lista.length} pergunta(s) que a base não respondeu`, texto: r.texto, periodo: hoje });
    await missaoParaAdmin(`ia_base_${hoje}`, { titulo: `Completar a Base da clínica: ${lista.length} pergunta(s) sem resposta`, desc: `${r.texto}\n\nEscreva as respostas em Configurações → Agentes de IA → Base da clínica.`.slice(0, 4000), criador: AGENTES.cerebro.nome });
    for (const p of lista) await store.gravar('iaPerguntas', p.id, (a) => (a ? { ...a, tratada: hoje } : a), { usuario: SISTEMA_IA, semHistorico: true }).catch(() => {});
    return rel;
  }

  // =====================================================================
  // Estratégia (só números agregados: nada de nome, telefone ou texto de cliente)
  // =====================================================================
  async function numerosDoMes(ym) {
    const de = `${ym}-01`; const ate = fimDoMes(ym);
    const [vendas, pags, leads, ags, convs] = await Promise.all([todos('vendas'), todos('pagamentos'), todos('leads'), todos('agendamentos'), todos('conversas')]);
    const vm = vendas.filter((v) => v.status !== 'cancelada' && dentro(dia(v.data), de, ate));
    const conta = (l, f) => { const o = {}; for (const x of l) { const k = f(x) || 'não informado'; o[k] = (o[k] || 0) + 1; } return o; };
    const somaPor = (l, f) => { const o = {}; for (const x of l) { const k = f(x) || 'não informado'; o[k] = arred((o[k] || 0) + (+x.total || 0)); } return o; };
    const lm = leads.filter((l) => dentro(dia(l.criadoEm), de, ate));
    const am = ags.filter((a) => dentro(a.data, de, ate));
    const aval = am.filter((a) => a.tipo === 'avaliacao'); const sess = am.filter((a) => a.tipo !== 'avaliacao');
    const cm = convs.filter((c) => c.canal !== 'teste' && dentro(dia(c.criadoEm), de, ate));
    const roboAgendou = (c) => (c.mensagens || []).some((m) => m.de === 'sistema' && /Robô: Agendou/i.test(m.texto || ''));
    const passou = cm.filter((c) => c.passadaEm || (c.mensagens || []).some((m) => m.de === 'sistema' && /^Passada para a equipe/i.test(m.texto || '')));
    const motivos = conta(passou.filter((c) => c.motivo), (c) => semDadosPessoais(c.motivo, 80));
    return {
      mes: ym,
      vendas: { quantidade: vm.length, total: arred(vm.reduce((s, v) => s + (+v.total || 0), 0)), por_origem: somaPor(vm, (v) => v.origem), por_campanha: somaPor(vm.filter((v) => v.campanha), (v) => limpa(v.campanha, 60)) },
      recebido: arred(pags.filter((p) => ['pago', 'validado'].includes(p.status) && dentro(dia(p.pagoEm || p.vencimento), de, ate)).reduce((s, p) => s + (+p.valor || 0), 0)),
      leads: { novos: lm.length, por_origem: conta(lm, (l) => l.origem), convertidos: lm.filter((l) => l.etapa === 'convertido').length, descartados: lm.filter((l) => l.etapa === 'descartado').length },
      avaliacoes: { marcadas: aval.length, compareceram: aval.filter((a) => ['compareceu', 'realizado'].includes(a.status)).length, faltaram: aval.filter((a) => a.status === 'faltou').length, canceladas: aval.filter((a) => a.status === 'cancelado').length },
      sessoes: { marcadas: sess.length, realizadas: sess.filter((a) => ['compareceu', 'realizado'].includes(a.status)).length, faltaram: sess.filter((a) => a.status === 'faltou').length, canceladas: sess.filter((a) => a.status === 'cancelado').length },
      whatsapp: { conversas_novas: cm.length, robo_agendou: cm.filter(roboAgendou).length, passadas_para_a_equipe: passou.length, motivos_das_passagens: Object.fromEntries(Object.entries(motivos).sort((a, b) => b[1] - a[1]).slice(0, 15)) },
    };
  }
  const FER_ESTRATEGIA = [
    { name: 'numeros_do_mes', description: 'Números agregados de um mês (AAAA-MM): vendas, recebido, leads por origem, avaliações, sessões e WhatsApp. Sem dados pessoais.', input_schema: { type: 'object', properties: { mes: { type: 'string' } }, required: ['mes'], additionalProperties: false } },
    { name: 'registrar_acoes', description: 'Registra as ações propostas no relatório (de 3 a 5). A administração escolhe quais viram missão.', input_schema: { type: 'object', properties: { acoes: { type: 'array', minItems: 1, maxItems: 5, items: { type: 'object', properties: { titulo: { type: 'string' }, porque: { type: 'string' }, como_medir: { type: 'string' } }, required: ['titulo', 'porque', 'como_medir'], additionalProperties: false } } }, required: ['acoes'], additionalProperties: false } },
  ];
  function executarEstrategia(guardar) {
    return async (nome, e) => {
      if (nome === 'numeros_do_mes') {
        if (!YM.test(e.mes || '') || e.mes > agoraLocal().data.slice(0, 7)) return { erro: 'Mês inválido. Use AAAA-MM, até o mês atual.' };
        return numerosDoMes(e.mes);
      }
      if (nome === 'registrar_acoes') {
        if (!guardar) return { erro: 'Ações só são registradas no relatório do mês.' };
        const acoes = (Array.isArray(e.acoes) ? e.acoes : []).slice(0, 5).map((a) => ({ titulo: limpa(a.titulo, 150), porque: limpa(a.porque, 500), como_medir: limpa(a.como_medir, 300) })).filter((a) => a.titulo);
        if (PROIBIDO_SOCIAL.test(JSON.stringify(acoes))) return { erro: 'Uma ação promete resultado (100%, garantido, definitivo). Reescreva sem promessa.' };
        guardar.push(...acoes.slice(0, 5 - guardar.length));
        return { ok: true, registradas: guardar.length };
      }
      return { erro: 'Ferramenta desconhecida.' };
    };
  }
  const SISTEMA_ESTRATEGIA = () => `Você é o agente de estratégia da clínica de depilação a laser Soft Laser (Brasília). Escreve para a administração, em português do Brasil, de forma clara e sem jargão.
Regras:
1. Use só os números das ferramentas e da mensagem. Não invente dado, pesquisa de mercado ou concorrente. Quando um número não explicar uma queda, diga que não dá para saber pelos dados.
2. Você não muda preço, não cria promoção, não mexe na agenda e não fala com clientes: só propõe. Ações propostas precisam ser concretas e possíveis para uma clínica pequena (ex.: ligar para quem faltou na avaliação, pauta do Instagram, ajuste no horário de atendimento).
3. Nunca proponha prometer resultado garantido, "100%" ou "definitivo".
4. Valores como R$ 1.234,56. Hoje é ${agoraLocal().data}.

# Sobre a clínica
${textoDaBase(store.config(), 'estrategia', ctx.basePadraoRobo || '') || '(sem texto)'}`;

  async function relatorioMensal({ forcar = false } = {}) {
    const ym = mesAnterior(agoraLocal().data.slice(0, 7));
    const marca = `est_mes_${ym}`;
    if (!forcar && !(await marcar(marca))) return { pulou: 'já feito' };
    const [atual, anterior] = await Promise.all([numerosDoMes(ym), numerosDoMes(mesAnterior(ym))]);
    const ultimo = (await todos('iaRelatorios')).filter((r) => r.agente === 'estrategia' && r.tipo === 'mensal' && r.periodo < ym).sort((a, b) => String(b.periodo).localeCompare(String(a.periodo)))[0];
    const acoes = [];
    const r = await conversarIA('estrategia', {
      sistema: SISTEMA_ESTRATEGIA(), funcao: 'relatorio_mensal', quem: 'rotina mensal', effort: 'medium', maxTokens: 8000, maxVoltas: 5,
      ferramentas: FER_ESTRATEGIA, executar: executarEstrategia(acoes),
      mensagens: [{ role: 'user', content: `Escreva o relatório do mês ${ym} para a administração: 1) resumo em 3 linhas; 2) o que subiu e o que caiu contra ${mesAnterior(ym)}, com a explicação que os números permitem; 3) onde o funil perde gente (lead → avaliação → venda; WhatsApp → agendamento).${ultimo?.acoes?.length ? ' 4) Se as ações do mês passado parecem ter funcionado pelos números.' : ''} Depois registre de 3 a 5 ações com registrar_acoes. Use no máximo 40 linhas.\n\nMês ${ym}: ${JSON.stringify(atual)}\n\nMês ${mesAnterior(ym)}: ${JSON.stringify(anterior)}${ultimo?.acoes?.length ? `\n\nAções propostas no mês passado: ${JSON.stringify(ultimo.acoes.map((a) => ({ titulo: a.titulo, como_medir: a.como_medir, virou_missao: !!a.missaoId })))}` : ''}` }],
    });
    if (r.erro) { if (!forcar) await desmarcar(marca); return r; }
    return salvarRelatorio('estrategia', { tipo: 'mensal', titulo: `Relatório de ${ym.split('-').reverse().join('/')}`, texto: r.texto, periodo: ym, extra: { acoes } });
  }

  // A administração escolhe uma ação do relatório e ela vira missão (quem clica é quem decide).
  async function acaoParaMissao(relId, n, usuario) {
    const rel = await store.obter('iaRelatorios', relId);
    const a = rel?.acoes?.[n];
    if (!rel || rel.agente !== 'estrategia' || !a) return { erro: 'Ação não encontrada.', code: 404 };
    if (a.missaoId) return { erro: 'Esta ação já virou missão.', code: 409 };
    const membro = (store.config().profissionais || []).find((p) => p.id === usuario?.membroId && p.ativo !== false) || ag.aprovadores()[0];
    if (!membro) return { erro: 'Ninguém na equipe para receber a missão.', code: 400 };
    const id = `ia_acao_${novoId().slice(0, 10)}`;
    const m = montarMissao({ titulo: a.titulo, desc: `Ação proposta no ${rel.titulo} (agente de estratégia).\n\nPor quê: ${a.porque}\nComo medir: ${a.como_medir}`, prazo: somarDias(agoraLocal().data, 7) }, membro, { id: usuario?.id || 'sistema', nome: usuario?.nome || 'Administração' });
    await ctx.criarMissao?.(id, m, usuario);
    await store.gravar('iaRelatorios', relId, (x) => ({ ...x, acoes: x.acoes.map((y, i) => (i === n ? { ...y, missaoId: id } : y)) }), { usuario, acao: 'transformou ação do relatório em missão' });
    await ag.registrar('estrategia', { funcao: 'acao_virou_missao', quem: usuario?.nome || '', detalhe: a.titulo });
    return { ok: true, missaoId: id };
  }

  // =====================================================================
  // Social media
  // =====================================================================
  const FORMATOS = ['post', 'carrossel', 'story', 'reels'];
  const FER_SOCIAL = [
    { name: 'propor_lote', description: 'Propõe a pauta da semana (de 3 a 7 publicações) para aprovação da administração. Nada é publicado: depois do sim, a equipe publica à mão.', input_schema: { type: 'object', properties: { posts: { type: 'array', minItems: 3, maxItems: 7, items: { type: 'object', properties: { dia: { type: 'string', description: 'AAAA-MM-DD, dentro da semana pedida' }, formato: { type: 'string', enum: FORMATOS }, tema: { type: 'string' }, legenda: { type: 'string' }, hashtags: { type: 'array', items: { type: 'string' }, maxItems: 12 }, ideia_arte: { type: 'string', description: 'Como montar a arte ou o vídeo com fotos da clínica, nas cores da marca' } }, required: ['dia', 'formato', 'tema', 'legenda', 'ideia_arte'], additionalProperties: false } } }, required: ['posts'], additionalProperties: false } },
  ];
  function executarSocial(semana, resultado) {
    return async (nome, e) => {
      if (nome !== 'propor_lote') return { erro: 'Ferramenta desconhecida.' };
      if (!semana) return { erro: 'A pauta só é proposta na rotina semanal.' };
      if (resultado.aprovacaoId) return { erro: 'A pauta desta semana já foi proposta.' };
      const posts = (Array.isArray(e.posts) ? e.posts : []).slice(0, 7).map((p) => ({
        dia: String(p.dia || ''), formato: FORMATOS.includes(p.formato) ? p.formato : 'post', tema: limpa(p.tema, 120), legenda: limpa(p.legenda, 2200),
        hashtags: (Array.isArray(p.hashtags) ? p.hashtags : []).map((h) => `#${String(h).replace(/[^\p{L}\p{N}_]/gu, '')}`).filter((h) => h.length > 1).slice(0, 12), ideia_arte: limpa(p.ideia_arte, 600),
      }));
      if (posts.length < 3) return { erro: 'Mande de 3 a 7 publicações.' };
      const fora = posts.filter((p) => !YMD.test(p.dia) || p.dia < semana.de || p.dia > semana.ate);
      if (fora.length) return { erro: `Os dias precisam estar entre ${semana.de} e ${semana.ate}.` };
      const ruins = posts.filter((p) => PROIBIDO_SOCIAL.test(`${p.tema} ${p.legenda} ${p.ideia_arte}`));
      if (ruins.length) return { erro: `Reescreva sem promessa de resultado, "100%", "garantido", "definitivo", antes e depois ou depoimento: ${ruins.map((p) => p.dia).join(', ')}.` };
      const ap = await ag.pedirAprovacao({
        agente: 'social', tipo: 'social_lote',
        titulo: `Pauta do Instagram: semana de ${semana.de.split('-').reverse().join('/')} (${posts.length} publicações)`,
        descricao: posts.map((p) => `${p.dia.split('-').reverse().join('/')} · ${p.formato} · ${p.tema}\n${p.legenda}\n${p.hashtags.join(' ')}\nArte: ${p.ideia_arte}`).join('\n\n').slice(0, 4000),
        dados: { semana, posts },
      });
      resultado.aprovacaoId = ap.id;
      return { ok: true, aprovacao_id: ap.id, observacao: 'Pauta enviada para aprovação. Nada foi publicado.' };
    };
  }
  ag.aoAprovar('social_lote', async (dados, { usuario, aprovacao }) => {
    const semana = dados.semana || {};
    if (!YMD.test(semana.de || '')) throw new Error('semana inválida');
    const id = `lote_${semana.de}_${aprovacao.id}`.slice(0, 80);
    await store.gravar('iaConteudo', id, () => ({ semana, posts: (dados.posts || []).slice(0, 7), status: 'aprovado', aprovadoEm: new Date().toISOString(), aprovadoPor: usuario?.nome || '', publicados: [] }), { usuario, acao: 'aprovou pauta do Instagram' });
    return { conteudoId: id };
  });
  const SISTEMA_SOCIAL = () => `Você é o social media da clínica de depilação a laser Soft Laser (Brasília). Escreve legendas e pautas para o Instagram, em português do Brasil.
Regras:
1. Nunca prometa resultado garantido, "100%", "definitivo" ou "sem dor nenhuma". Nunca invente antes e depois, depoimento ou número de clientes.
2. Use só o que está na base abaixo (campanhas aprovadas, tom de voz, dúvidas frequentes). Não crie promoção, desconto nem preço que não esteja lá.
3. Não use foto de cliente: as artes usam fotos da clínica, da equipe ou ilustrações, nas cores da marca.
4. Legendas curtas, acolhedoras, com uma chamada para agendar a avaliação gratuita pelo WhatsApp.

# Base
${textoDaBase(store.config(), 'social', ctx.basePadraoRobo || '') || '(sem texto)'}`;

  async function pautaDaSemana({ forcar = false } = {}) {
    const hoje = agoraLocal().data;
    // Semana seguinte: de segunda a domingo.
    let seg = somarDias(hoje, 1); while (diaSemana(seg) !== 1) seg = somarDias(seg, 1);
    const semana = { de: seg, ate: somarDias(seg, 6) };
    const marca = `soc_semana_${seg}`;
    if (!forcar && !(await marcar(marca))) return { pulou: 'já feito' };
    const anteriores = (await todos('iaConteudo')).sort((a, b) => String(b.semana?.de).localeCompare(String(a.semana?.de))).slice(0, 4)
      .flatMap((l) => (l.posts || []).map((p) => `${p.formato}: ${p.tema}`));
    const resultado = {};
    const r = await conversarIA('social', {
      sistema: SISTEMA_SOCIAL(), funcao: 'pauta_semanal', quem: 'rotina de quinta', effort: 'medium', maxTokens: 8000, maxVoltas: 4,
      ferramentas: FER_SOCIAL, executar: executarSocial(semana, resultado),
      mensagens: [{ role: 'user', content: `Monte a pauta do Instagram para a semana de ${semana.de} (segunda) a ${semana.ate} (domingo): de 3 a 5 publicações, variando os formatos, e envie com propor_lote. Considere a época do ano (${hoje}).${anteriores.length ? ` Evite repetir os temas das últimas semanas: ${anteriores.join('; ')}.` : ''} Depois responda com uma linha dizendo o que mandou.` }],
    });
    if (r.erro || !resultado.aprovacaoId) { if (!forcar) await desmarcar(marca); return r.erro ? r : { erro: 'sem_pauta' }; }
    return { ok: true, aprovacaoId: resultado.aprovacaoId, semana };
  }

  // =====================================================================
  // Perguntas da tela "Perguntar" e rodada das rotinas
  // =====================================================================
  async function perguntar(agente, { pergunta, historico = [], usuario }) {
    const p = limpa(pergunta, 2000);
    if (p.length < 2) return { erro: 'Escreva a pergunta.', code: 400 };
    const hist = (Array.isArray(historico) ? historico : []).slice(-10)
      .map((m) => ({ role: m?.de === 'ia' ? 'assistant' : 'user', content: limpa(m?.texto, 4000) })).filter((m) => m.content);
    while (hist.length && hist[0].role !== 'user') hist.shift();
    // Mensagens alternadas: junta seguidas do mesmo lado.
    const msgs = [];
    for (const m of [...hist, { role: 'user', content: p }]) {
      if (msgs.length && msgs.at(-1).role === m.role) msgs.at(-1).content += `\n\n${m.content}`; else msgs.push({ ...m });
    }
    const quem = usuario?.nome || '';
    const op = agente === 'cerebro' ? { sistema: SISTEMA_CEREBRO(await textoProcedimentos()), ferramentas: FER_CEREBRO, executar: executarCerebro(usuario) }
      : agente === 'financeiro' ? { sistema: SISTEMA_FINANCEIRO(), ferramentas: FER_FINANCEIRO, executar: executarFinanceiro(`pergunta de ${quem}`) }
      : agente === 'estrategia' ? { sistema: SISTEMA_ESTRATEGIA(), ferramentas: FER_ESTRATEGIA.filter((f) => f.name === 'numeros_do_mes'), executar: executarEstrategia(null), effort: 'medium' }
      : agente === 'social' ? { sistema: SISTEMA_SOCIAL() }
      : null;
    if (!op) return { erro: 'Agente sem perguntas.', code: 400 };
    const r = await conversarIA(agente, { ...op, mensagens: msgs, funcao: 'pergunta', quem });
    if (r.erro) {
      const msg = { desligado: 'Este agente está desligado. A administração liga em Configurações → Agentes de IA.', pausa: 'Os agentes estão pausados agora.', teto: 'O agente chegou no teto de gasto do mês.', sem_chave: 'Falta a chave da Anthropic deste agente.', recusa: 'A IA não respondeu a esta pergunta.' }[r.erro] || 'Não foi possível responder agora. Tente de novo em instantes.';
      return { erro: msg, code: ['desligado', 'pausa', 'teto', 'sem_chave'].includes(r.erro) ? 409 : 502 };
    }
    return { texto: r.texto, usd: r.usd };
  }

  const TAREFAS = {
    financeiro_balcao: { agente: 'financeiro', fn: missaoBalcao },
    financeiro_semana: { agente: 'financeiro', fn: resumoSemanal },
    cerebro_semana: { agente: 'cerebro', fn: perguntasDaSemana },
    estrategia_mes: { agente: 'estrategia', fn: relatorioMensal },
    social_semana: { agente: 'social', fn: pautaDaSemana },
  };

  // Chamada a cada 15 minutos: cada rotina roda uma vez no seu dia, a partir das 8h.
  async function rodada() {
    const conf = ag.conf();
    if (conf.pausaGeral) return [];
    const agora = agoraLocal();
    if (agora.min < 8 * 60) return [];
    const ds = diaSemana(agora.data);
    const feitos = [];
    const rodar = async (t) => { if (!ag.ativo(TAREFAS[t].agente)) return; try { feitos.push([t, await TAREFAS[t].fn()]); } catch (e) { console.error(`rotina ${t}`, e?.message || e); } };
    await rodar('financeiro_balcao');
    if (ds === 1) await rodar('financeiro_semana');
    if (ds === 2) await rodar('cerebro_semana');
    if (ds === 4) await rodar('social_semana');
    if (+agora.data.slice(8, 10) >= 2) await rodar('estrategia_mes');
    return feitos;
  }
  async function rodarAgora(tarefa) {
    const t = TAREFAS[tarefa];
    if (!t) return { erro: 'Rotina desconhecida.', code: 400 };
    if (!ag.ativo(t.agente)) return { erro: 'Ligue o agente antes.', code: 409 };
    return t.fn({ forcar: true });
  }

  async function relatorios({ agente = '' } = {}) {
    const rels = (await todos('iaRelatorios')).filter((r) => !agente || r.agente === agente).sort((a, b) => String(b.criadoEm).localeCompare(String(a.criadoEm))).slice(0, 60);
    const conteudo = (await todos('iaConteudo')).sort((a, b) => String(b.semana?.de).localeCompare(String(a.semana?.de))).slice(0, 12);
    return { relatorios: rels, conteudo };
  }

  return { conversarIA, numerosFinanceiros, vencidasPorCliente, numerosDoMes, missaoBalcao, resumoSemanal, perguntasDaSemana, relatorioMensal, pautaDaSemana, acaoParaMissao, perguntar, rodada, rodarAgora, relatorios, guardarPergunta, TAREFAS };
}
