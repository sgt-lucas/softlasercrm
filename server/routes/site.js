// Site da clínica (área pública, sem login): vitrine de áreas e pacotes e compra com pagamento online.
// O agendamento é feito pelo WhatsApp da clínica. O agendamento online (horário na compra e
// "já sou cliente") continua aqui, mas só funciona se for ligado em Configurações > Site.
//
// Como funciona uma compra:
//  1. A cliente monta o carrinho e preenche os dados (e escolhe o horário, se o agendamento online estiver ligado).
//  2. O servidor confere os preços na tabela do CRM (o navegador não manda preço), cadastra ou
//     encontra a cliente, segura o horário na agenda e cria o pedido em "pedidosSite".
//  3. A cliente paga no Mercado Pago. Quando o pagamento é aprovado (aviso automático ou conferência),
//     o pedido vira venda + pacotes + conta recebida no CRM e a reserva vira sessão confirmada.
//  4. Sem pagamento dentro do prazo, a reserva é liberada e o pedido vira lead para a equipe ligar.
import { criarMP, pagador, urlAviso, ErroMP } from '../mercadopago.js';
import { token, novoId } from '../seguranca.js';
import { idValido } from '../store.js';
import { podeEscrever, papelDoUsuario } from '../permissions.js';
import { urlBase } from './integracoes.js';
import { livresNoDia, agoraLocal, somarDias, horariosClinica, ABERTO, OCUPA } from '../agenda.js';
import { montarMissao } from './missoes.js';
import { criarTrava, ERRO_GENERICO } from '../cupons.js';
import { situacao as situacaoInad } from '../inadimplencia.js';
import { valorValido, mostrarCodigo } from '../vales.js';
import { trocasPrecoUnico, promocaoMaior, ehPromocional, vendasPorModelo, ordenarPacotes, ordenarAreas, criarVendidos, MINIMO_SELO } from '../vitrine.js';
import { ROOT } from '../config.js';
import fs from 'node:fs';
import path from 'node:path';

export const SITE_PADRAO = {
  ativo: true,
  frase: 'Depilação a laser em Sobradinho, com hora marcada e acompanhamento profissional em cada sessão.',
  sobre: '',
  whatsapp: '', telefone: '', email: '', instagram: '', endereco: '', mapa: '',
  razaoSocial: '', cnpj: '',
  areasOcultas: [], pacotesOcultos: [],
  umPrecoPorPacote: false, // o mesmo pacote com preço comum e de promoção: ligado, o site mostra e cobra só o da promoção
  antecedenciaHoras: 12, diasAgenda: 30, reservaMinutos: 30, intervaloMinDias: 25, passoMinutos: 30,
  agendamentoOnline: false, // desligado: a cliente agenda pelo WhatsApp
  vlibras: true, // tradutor de Libras (VLibras, Governo Federal) no painel de acessibilidade; só carrega se a visitante pedir
  avulsaAPartirDe: 39.9, // "Sessão avulsa a partir de R$ 39,90" no site (pedido da gerência, 07/12/2026); 0 = menor preço das áreas
  // Dados legais (rodapé, termos e política de privacidade). Só o Lucas tem: ficam editáveis em Configurações > Site.
  responsavelTecnico: '', // ex.: "Dra. Fulana de Tal, Biomédica, CRBM-DF 0000"
  encarregadoNome: '', encarregadoEmail: '', // encarregado de dados (LGPD, art. 41)
  creditoImagens: '', // origem/licença das fotos do site
  aparelho: '', // nome do aparelho de laser (em branco = não aparece)
  textoDor: '', // resposta de "Dói?" na página inicial, só com o texto aprovado pela responsável técnica (em branco = não aparece)
  // Cancelamento e reembolso (página /cancelamento e termos).
  remarcarHoras: 24, faltaContaSessao: true, validadeMeses: 24,
  multaCancelamentoPct: 0, // multa sobre o valor das sessões não feitas, ao cancelar depois dos 7 dias (0 = sem multa)
  descontoSessoesFeitas: 'proporcional', // proporcional ao preço pago no pacote | avulso (preço da sessão avulsa)
  prazoReembolsoDias: 10,
  // Medição (só carregam depois que a visitante aceita no aviso de cookies).
  metaPixelId: '', googleAnalyticsId: '', gtmId: 'GTM-K7GV6JCH', // gtmId: Google Tag Manager (contêiner da clínica)
  // Google e buscas (SEO). Bairro em branco: o site tira do endereço (ex.: "Sobradinho").
  bairro: '', cep: '', areasAtendidas: '',
  perfilGoogle: '', // link do Perfil da Empresa no Google (Maps)
  notaGoogle: 0, avaliacoesGoogle: 0, // nota e número de avaliações do Perfil no Google (a equipe atualiza; 0 = não mostra)
  notaGoogleEm: '', // dia em que a equipe conferiu a nota; passados NOTA_GOOGLE_DIAS, o site deixa de mostrar o número
  googleVerificacao: '', bingVerificacao: '', // código da meta tag de verificação (Search Console / Bing)
  tituloGoogle: '', descricaoGoogle: '', // em branco = texto padrão com o bairro
};

// Nota do Google conferida há mais tempo que isso não aparece mais (fica só o link para as avaliações),
// para o site nunca anunciar um número velho.
export const NOTA_GOOGLE_DIAS = 90;
export function notaGoogleValida(s, hoje) {
  const nota = +s.notaGoogle; const n = Math.floor(+s.avaliacoesGoogle || 0);
  if (!(nota > 0 && nota <= 5) || !(n > 0) || !DATA_OK.test(s.notaGoogleEm || '')) return null;
  if (somarDias(s.notaGoogleEm, NOTA_GOOGLE_DIAS) < hoje) return null;
  return { nota: Math.round(nota * 10) / 10, avaliacoes: n };
}

// Perfil do Instagram no site (rodapé, contato e dados para o Google). Aceita "@perfil", "perfil" ou o link
// do perfil colado em Configurações > Site. Em branco ou inválido, usa o perfil oficial da clínica, para o
// rodapé nunca ficar sem o link.
export const INSTAGRAM_PADRAO = 'softlaserclinic_';
export function instagramDoSite(s) {
  let t = String(s?.instagram || '').trim();
  const m = t.match(/instagram\.com\/([^/?#\s]+)/i); if (m) t = m[1];
  t = t.replace(/^@+/, '');
  return /^[A-Za-z0-9._]{1,30}$/.test(t) ? t : INSTAGRAM_PADRAO;
}

// Bairro/cidade da clínica para os textos do Google: o campo próprio ou o trecho do endereço antes de "- Brasília".
export function bairroDoSite(s) {
  if (String(s.bairro || '').trim()) return String(s.bairro).trim();
  const m = String(s.endereco || '').match(/,\s*([^,]+?)\s*-\s*Bras[ií]lia/i);
  return m ? m[1].trim() : '';
}
// Aceita o código puro ou a meta tag inteira colada do Search Console / Bing.
export function codigoVerificacao(v) {
  const t = String(v || '').trim(); const m = t.match(/content=["']([^"']+)["']/i);
  return (m ? m[1] : t).replace(/[^A-Za-z0-9_\-]/g, '').slice(0, 100);
}
// Versão das políticas do site (termos, privacidade, cancelamento, cookies). Mude ao alterar os textos:
// cada compra e cada consentimento guardam a versão que a cliente aceitou.
export const VERSAO_POLITICAS = '2026-12-23';
export const IDADE_MINIMA = 18;
// Lead de quem começou a compra no site e não pagou (desistiu nos dados, na revisão ou no pagamento).
export const ORIGEM_ABANDONO = 'Site - carrinho abandonado';
// Lead de quem se cadastrou no site para ganhar o cupom individual.
export const ORIGEM_CADASTRO = 'Cadastro do site';
// Leads que nasceram no site: uma pessoa = um lead aberto; compra paga converte; sem cadastro, são apagados no prazo.
const ORIGENS_SITE = [ORIGEM_CADASTRO, ORIGEM_ABANDONO];
// Texto da caixinha de aceite (o mesmo que aparece no site): fica guardado no lead como prova do consentimento.
export const ACEITE_WHATSAPP = 'Aceito receber mensagens da Soft Laser pelo WhatsApp, com ofertas e novidades. Posso cancelar quando quiser.';
const CADASTROS_POR_DIA_IP = 20; // folga para redes de celular, onde várias pessoas dividem o mesmo IP
const CARRINHO_DIAS = 30; // carrinhos guardados (sem CPF, sem IP) são apagados depois disso
const LEAD_ABANDONO_DIAS = 180; // lead de compra não concluída, sem cadastro e sem conversão, é apagado depois disso
export const TIPOS_PEDIDO_DIREITO = {
  arrependimento: 'Desistir da compra (até 7 dias)',
  cancelamento: 'Cancelar pacote ou pedir reembolso',
  acesso: 'Saber quais dados a clínica tem sobre mim (LGPD)',
  correcao: 'Corrigir meus dados (LGPD)',
  exclusao: 'Apagar meus dados (LGPD)',
  revogar: 'Não quero mais receber mensagens/promoções',
  outro: 'Outro pedido sobre meus dados',
};

const soDig = (s) => String(s || '').replace(/\D/g, '');
const escH = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const arred = (n) => Math.round(Number(n || 0) * 100) / 100;
const DATA_OK = /^\d{4}-\d{2}-\d{2}$/;
const HORA_OK = /^([01]\d|2[0-3]):[0-5]\d$/;
const texto = (v, max = 120) => String(v ?? '').replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, max);
const FORMA_MP = { pix: 'pix', bank_transfer: 'pix', ticket: 'boleto', credit_card: 'credito', debit_card: 'debito', account_money: 'pix' };

// Idade completa em anos na data `hoje` (YYYY-MM-DD).
export function idade(nasc, hoje) {
  if (!DATA_OK.test(nasc || '') || !DATA_OK.test(hoje || '')) return 0;
  const [a, m, d] = nasc.split('-').map(Number); const [ha, hm, hd] = hoje.split('-').map(Number);
  return ha - a - (hm < m || (hm === m && hd < d) ? 1 : 0);
}

export function cpfValido(c) {
  const d = soDig(c);
  if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false;
  for (const n of [9, 10]) {
    let s = 0;
    for (let i = 0; i < n; i++) s += Number(d[i]) * (n + 1 - i);
    if (((s * 10) % 11) % 10 !== Number(d[n])) return false;
  }
  return true;
}

export default async function rotasSite(app, ctx) {
  const { db, cfg, store, segredos } = ctx;
  const limite = (max) => ({ config: { rateLimit: { max, timeWindow: '1 minute' } } });
  const conf = () => {
    const c = store.config();
    const s = { ...SITE_PADRAO, ...(c.site || {}) };
    if (!s.cnpj && c.nfse?.cnpj) s.cnpj = c.nfse.cnpj;
    return s;
  };
  const areasVisiveis = () => (store.config().areas || []).filter((a) => !conf().areasOcultas.includes(a.id) && +a.preco > 0);
  const pacotesVisiveis = () => {
    const ids = new Set((store.config().areas || []).map((a) => a.id));
    return (store.config().pacotesModelo || []).filter((m) => !m.vitalicio && !conf().pacotesOcultos.includes(m.id) && +m.precoVista > 0 && (m.areas || []).length && m.areas.every((a) => ids.has(a)));
  };
  const area = (id) => (store.config().areas || []).find((a) => a.id === id);
  // "Um preço só por pacote" (desligado = cada pacote com o preço da tabela, como sempre foi).
  const trocasDePreco = () => (conf().umPrecoPorPacote === true ? trocasPrecoUnico(pacotesVisiveis()) : new Map());
  const vendidos = criarVendidos(db);
  // Foto da sala ou da equipe: aparece no site quando o arquivo existir (só com termo de imagem assinado).
  const FOTO_CLINICA = '/marca/clinica.webp';
  const fotoClinica = fs.existsSync(path.join(ROOT, 'public', FOTO_CLINICA)) ? FOTO_CLINICA : '';
  const listar = async (col) => (await store.listar(col)).map((r) => ({ id: r.id, ...r.data }));
  // Só os documentos com campo = valor (a agenda tem centenas de milhares de sessões: nunca ler tudo).
  const listarPor = async (col, campo, valor) => (await store.listarPor(col, campo, valor)).map((r) => ({ id: r.id, ...r.data }));
  const SISTEMA = { id: null, nome: 'Site' };

  // Uma operação de reserva por vez: evita duas clientes pegarem o mesmo horário ao mesmo tempo.
  let fila = Promise.resolve();
  const umPorVez = (fn) => { const r = fila.then(fn, fn); fila = r.catch(() => {}); return r; };

  // ---------- Mercado Pago ----------
  const mp = async () => {
    const t = await segredos.ler('mp_token');
    if (!t) throw new ErroMP('Pagamento online indisponível no momento.');
    return criarMP({ token: t, base: cfg.mpBase });
  };
  const testeCache = new Map();
  async function contaTeste(api) {
    const t = await segredos.ler('mp_token');
    if (!testeCache.has(t)) {
      try { const u = await api.eu(); testeCache.set(t, /^TEST/i.test(u.nickname || '') || (u.tags || []).includes('test_user')); } catch { return false; }
    }
    return testeCache.get(t);
  }

  // ---------- Horários ----------
  async function horariosDoDia(data, dur) {
    const s = conf();
    const agora = agoraLocal();
    const limiteMin = agora.min + Math.max(0, +s.antecedenciaHoras || 0) * 60;
    const diasAFrente = Math.floor(limiteMin / 1440);
    const primeiroDia = somarDias(agora.data, diasAFrente);
    if (data < primeiroDia || data > somarDias(agora.data, Math.max(1, +s.diasAgenda || 30))) return [];
    const [agendamentos, bloqueios] = await Promise.all([listarPor('agendamentos', 'data', data), listar('bloqueios')]);
    return livresNoDia({
      config: store.config(), agendamentos, bloqueios, data, dur,
      passo: Math.max(10, +s.passoMinutos || 30),
      minimo: data === primeiroDia ? limiteMin % 1440 : null,
    });
  }
  const duracaoDe = (areaIds) => Math.max(15, areaIds.reduce((t, id) => t + (+area(id)?.duracao || 15), 0));

  // Monta o carrinho com os preços do CRM.
  // Pacotes promocionais (combos) viram um item por pacote da tabela, com o preço do combo repartido
  // (cada pacote vira um pacote da cliente no CRM). Depois entra o desconto progressivo.
  async function montarCarrinho(itens, forma) {
    if (!Array.isArray(itens) || !itens.length || itens.length > 20) return { erro: 'Escolha pelo menos uma área ou pacote.' };
    const out = []; const areasSessao = new Set(); let maxParcelas = 1; const trocas = trocasDePreco();
    const combos = itens.some((x) => x?.tipo === 'combo') ? await ctx.promocoes.combosVigentes() : [];
    for (const it of itens) {
      const id = String(it?.id || '');
      if (it?.tipo === 'combo') {
        const cb = combos.find((x) => x.id === id);
        const partes = (cb?.itens || []).map((mid) => pacotesVisiveis().find((m) => m.id === mid));
        if (!cb || !partes.length || partes.some((m) => !m)) return { erro: 'Um dos pacotes promocionais não está mais à venda. Atualize a página.' };
        const preco = forma === 'parcelado' ? cb.precoPrazo : cb.precoVista;
        const tab = partes.map((m) => +(forma === 'parcelado' ? (+m.precoPrazo || +m.precoVista) : +m.precoVista) || 0);
        const soma = tab.reduce((a, b) => a + b, 0) || partes.length;
        let resta = Math.round(preco * 100);
        partes.forEach((m, i) => {
          const v = i === partes.length - 1 ? resta : Math.floor(Math.round(preco * 100) * ((tab[i] || 1) / soma));
          resta -= v;
          out.push({ tipo: 'pacote', modeloId: m.id, nome: m.nome, areas: [...m.areas], sessoes: +m.sessoes || 1, valor: v / 100, valorTabela: arred(tab[i]), comboId: cb.id, comboNome: cb.nome });
          m.areas.forEach((a) => areasSessao.add(a));
        });
        maxParcelas = Math.max(maxParcelas, Math.min(24, +cb.maxParcelas || 1));
      } else if (it?.tipo === 'pacote') {
        const m = trocas.get(id) || pacotesVisiveis().find((x) => x.id === id);
        if (!m) return { erro: 'Um dos pacotes não está mais à venda. Atualize a página.' };
        const vista = +m.precoVista; const prazo = +m.precoPrazo || vista;
        out.push({ tipo: 'pacote', modeloId: m.id, nome: m.nome, areas: [...m.areas], sessoes: +m.sessoes || 1, valor: arred(forma === 'parcelado' ? prazo : vista), valorVista: vista, valorPrazo: prazo });
        m.areas.forEach((a) => areasSessao.add(a));
        maxParcelas = Math.max(maxParcelas, Math.min(24, +m.maxParcelas || 1));
      } else {
        const a = areasVisiveis().find((x) => x.id === id);
        if (!a) return { erro: 'Uma das áreas não está mais à venda. Atualize a página.' };
        out.push({ tipo: 'area', areaId: a.id, nome: `${a.nome} · sessão avulsa`, areas: [a.id], sessoes: 1, valor: arred(a.preco) });
        areasSessao.add(a.id);
      }
    }
    const areasIds = [...areasSessao];
    const prog = ctx.promocoes.aplicarProgressivo(await ctx.promocoes.progressivo(), out.map((x) => (x.comboId ? { ...x, tipo: 'combo' } : x)))
      .itens.map((x) => (x.comboId ? { ...x, tipo: 'pacote' } : x));
    return { itens: prog, total: arred(prog.reduce((s, x) => s + x.valor, 0)), subtotal: arred(prog.reduce((s, x) => s + (x.valorTabela ?? x.valor), 0)), areas: areasIds, duracao: duracaoDe(areasIds), maxParcelas: forma === 'parcelado' ? maxParcelas : 1 };
  }

  async function acharCliente({ cpf, tel }) {
    const todas = await listar('clientes');
    const c = soDig(cpf); const t = soDig(tel).slice(-11);
    return (c && todas.find((x) => soDig(x.cpf) === c)) || (t.length >= 10 && todas.find((x) => soDig(x.tel).slice(-11) === t && (!soDig(x.cpf) || soDig(x.cpf) === c))) || null;
  }

  // ---------- Catálogo ----------
  app.get('/api/publico/site', limite(120), async () => dadosPublicos());
  // Também usado pelas páginas do site (dados já embutidos no HTML: abre mais rápido e o Google lê sem esperar).
  ctx.site.dadosPublicos = () => dadosPublicos();
  async function dadosPublicos() {
    const c = store.config(); const s = conf();
    const H = horariosClinica(c);
    // Vitrine: mais vendidos primeiro (o site recebe a ordem, não os números).
    const trocas = trocasDePreco(); const visiveis = pacotesVisiveis(); const v = await vendidos();
    const vendas = vendasPorModelo(visiveis, v.pacotes); const vendasArea = new Map(v.areas.map((x) => [x.area, +x.q]));
    for (const [id, p] of trocas) vendas.set(p.id, (vendas.get(p.id) || 0) + (vendas.get(id) || 0));
    const comuns = new Set([...trocas.values()].map((p) => p.id));
    const unico = s.umPrecoPorPacote === true;
    const nota = notaGoogleValida(s, agoraLocal().data);
    return {
      ativo: s.ativo !== false,
      clinica: c.nome || 'Soft Laser',
      frase: s.frase, sobre: s.sobre,
      contato: { whatsapp: s.whatsapp, telefone: s.telefone, email: s.email, instagram: `@${instagramDoSite(s)}`, endereco: s.endereco, mapa: s.mapa, razaoSocial: s.razaoSocial, cnpj: s.cnpj },
      legal: {
        responsavelTecnico: s.responsavelTecnico, encarregadoNome: s.encarregadoNome, encarregadoEmail: s.encarregadoEmail, creditoImagens: s.creditoImagens,
        remarcarHoras: Math.max(0, +s.remarcarHoras || 0), faltaContaSessao: s.faltaContaSessao !== false, validadeMeses: Math.max(0, +s.validadeMeses || 0),
        multaCancelamentoPct: Math.min(100, Math.max(0, +s.multaCancelamentoPct || 0)), descontoSessoesFeitas: s.descontoSessoesFeitas === 'avulso' ? 'avulso' : 'proporcional',
        prazoReembolsoDias: Math.max(1, +s.prazoReembolsoDias || 10), versao: VERSAO_POLITICAS, idadeMinima: IDADE_MINIMA,
        tiposPedido: TIPOS_PEDIDO_DIREITO, emailAutomatico: !!store.config().email?.remetente,
      },
      medicao: { metaPixelId: /^\d{5,20}$/.test(String(s.metaPixelId || '').trim()) ? String(s.metaPixelId).trim() : '', googleAnalyticsId: /^G-[A-Z0-9]{4,15}$/i.test(String(s.googleAnalyticsId || '').trim()) ? String(s.googleAnalyticsId).trim().toUpperCase() : '', gtmId: /^GTM-[A-Z0-9]{4,12}$/i.test(String(s.gtmId || '').trim()) ? String(s.gtmId).trim().toUpperCase() : '' },
      horarios: [1, 2, 3, 4, 5, 6, 0].map((i) => ({ dia: i, aberto: !!H[i].aberto, ini: H[i].ini, fim: H[i].fim })),
      areas: ordenarAreas(areasVisiveis(), vendasArea).map((a) => ({ id: a.id, nome: a.nome, preco: +a.preco, duracao: +a.duracao || 15 })),
      // vendido = já dá para dizer "mais escolhido"; tambemComum = a promoção aparece também na lista de pacotes;
      // maior = promoção pelo mesmo preço com mais áreas.
      pacotes: ordenarPacotes(visiveis.filter((m) => !trocas.has(m.id)), vendas).map((m) => {
        const avulso = m.areas.reduce((t, id) => t + (+area(id)?.preco || 0), 0) * (+m.sessoes || 1);
        return { id: m.id, nome: m.nome, areas: m.areas, sessoes: +m.sessoes || 1, precoVista: +m.precoVista, precoPrazo: +m.precoPrazo || +m.precoVista, maxParcelas: +m.maxParcelas || 1, promocional: ehPromocional(m), maisEscolhido: !!m.maisEscolhido, economia: avulso > +m.precoVista ? arred(avulso - m.precoVista) : 0,
          ...((vendas.get(m.id) || 0) >= MINIMO_SELO ? { vendido: true } : {}), ...(comuns.has(m.id) ? { tambemComum: true } : {}), ...(unico && promocaoMaior(m, visiveis) ? { maior: promocaoMaior(m, visiveis) } : {}) };
      }),
      // Carrinho salvo com o pacote que saiu da lista passa para o da promoção.
      trocas: Object.fromEntries([...trocas].map(([id, p]) => [id, p.id])),
      // Pacotes promocionais (combos) em vigor, com os pacotes da tabela que estão à venda.
      combos: (await ctx.promocoes.combosVigentes()).filter((cb) => cb.itens.length && cb.itens.every((id) => pacotesVisiveis().some((m) => m.id === id))).map((cb) => {
        const partes = cb.itens.map((id) => pacotesVisiveis().find((m) => m.id === id));
        const separado = arred(partes.reduce((t, m) => t + (+m.precoVista || 0), 0));
        return { id: cb.id, nome: cb.nome, descricao: cb.descricao, selo: cb.selo, fim: cb.fim, pacotes: partes.map((m) => ({ id: m.id, nome: m.nome, sessoes: +m.sessoes || 1 })), precoVista: cb.precoVista, precoPrazo: cb.precoPrazo || cb.precoVista, maxParcelas: cb.maxParcelas || 1, economia: separado > cb.precoVista ? arred(separado - cb.precoVista) : 0 };
      }),
      progressivo: await (async () => { const p = await ctx.promocoes.progressivo(); return p.ativo && p.pct > 0 ? { pct: p.pct, minPacotes: p.minPacotes, minSessoes: p.minSessoes } : null; })(),
      // "Cadastre-se e ganhe": só com a venda online ligada (o cupom é usado no carrinho).
      cadastro: await (async () => { const p = await ctx.promocoes.cadastro(); return p.ativo && s.ativo !== false && (await segredos.ler('mp_token')) ? { pct: p.pct, minimo: p.minimo, dias: p.dias, aceite: ACEITE_WHATSAPP } : null; })(),
      // "Sessão avulsa a partir de": valor fixo de Configurações > Site (vazio = menor preço das áreas).
      avulsaAPartirDe: +s.avulsaAPartirDe > 0 ? +s.avulsaAPartirDe : (areasVisiveis().length ? Math.min(...areasVisiveis().map((a) => +a.preco)) : 0),
      pagamentoOnline: !!(await segredos.ler('mp_token')),
      // Vale-presente à venda no site (Configurações do vale em Vendas > Vales-presente).
      vale: await (async () => { const v = ctx.vales?.conf(); if (!v?.site || s.ativo === false || !(await segredos.ler('mp_token')) || (!v.valores.length && !v.livre)) return null; return { valores: v.valores, livre: v.livre, minimo: v.minimo, maximo: v.maximo, validadeMeses: v.validadeMeses, titulo: v.titulo, texto: v.texto }; })(),
      agendamentoOnline: s.agendamentoOnline === true,
      vlibras: s.vlibras !== false,
      cupons: s.ativo !== false && !!(await ctx.cupons?.temAtivo()),
      // Cupom que a equipe marcou "Mostrar no site": vira a faixa do topo e a dica do carrinho.
      cupomSite: s.ativo !== false ? (await ctx.cupons?.divulgado?.()) || null : null,
      diasAgenda: +s.diasAgenda || 30,
      reservaMinutos: +s.reservaMinutos || 30,
      intervaloMin: +s.intervaloMinDias || 0,
      // Quem cuida de você: só o que a clínica preencher aparece.
      clinicaReal: { foto: fotoClinica, aparelho: texto(s.aparelho, 80), textoDor: String(s.textoDor || '').trim().slice(0, 800) },
      google: { nota: nota?.nota || 0, avaliacoes: nota?.avaliacoes || 0, bairro: bairroDoSite(s), perfil: /^https:\/\//.test(s.perfilGoogle || '') ? s.perfilGoogle : '', avaliar: /^https:\/\//.test(c.google?.link || '') ? c.google.link : '' },
    };
  }

  // Dias com horário livre (para o calendário) e horários de um dia.
  const semAgenda = (reply) => reply.code(403).send({ erro: 'O agendamento é feito pelo WhatsApp da clínica.' });
  app.get('/api/publico/site/dias', limite(60), async (req, reply) => {
    if (conf().agendamentoOnline !== true) return semAgenda(reply);
    const dur = Math.min(240, Math.max(15, +req.query.dur || 30));
    const s = conf(); const hoje = agoraLocal().data; const out = [];
    for (let i = 0; i <= (+s.diasAgenda || 30); i++) {
      const d = somarDias(hoje, i);
      if ((await horariosDoDia(d, dur)).length) out.push(d);
    }
    return { dias: out };
  });

  app.get('/api/publico/site/horarios', limite(120), async (req, reply) => {
    if (conf().agendamentoOnline !== true) return semAgenda(reply);
    const data = String(req.query.data || '');
    if (!DATA_OK.test(data)) return reply.code(400).send({ erro: 'Data inválida.' });
    const dur = Math.min(240, Math.max(15, +req.query.dur || 30));
    return { horarios: (await horariosDoDia(data, dur)).map((h) => h.hora) };
  });

  // ---------- Canal da cliente: desistência, cancelamento e pedidos da LGPD ----------
  // Decreto 7.962/2013 (art. 5º): meio fácil para desistir da compra online, com confirmação imediata.
  // LGPD (art. 18 e 19): canal para a titular pedir acesso, correção, exclusão e revogar o consentimento.
  // Cada pedido vira um protocolo em "pedidosDireitos" (aba Configurações > Site > Pedidos das clientes),
  // uma missão para a administração e um aviso no celular.
  app.post('/api/publico/site/solicitacao', limite(5), async (req, reply) => {
    const b = req.body || {};
    if (b.empresa) return { ok: true, protocolo: 'SL' + Date.now().toString(36).toUpperCase() }; // robô (campo escondido preenchido)
    const tipo = String(b.tipo || '');
    if (!TIPOS_PEDIDO_DIREITO[tipo]) return reply.code(400).send({ erro: 'Escolha o tipo do pedido.' });
    const nome = texto(b.nome, 100); const email = texto(b.email, 120).toLowerCase(); const tel = soDig(b.tel).slice(0, 13); const cpf = soDig(b.cpf);
    if (nome.split(/\s+/).length < 2) return reply.code(400).send({ erro: 'Informe o nome completo.' });
    if (email && !/^\S+@\S+\.\S+$/.test(email)) return reply.code(400).send({ erro: 'Confira o e-mail.' });
    if (!email && tel.length < 10) return reply.code(400).send({ erro: 'Informe um e-mail ou um WhatsApp com DDD para a resposta.' });
    if (cpf && !cpfValido(cpf)) return reply.code(400).send({ erro: 'Confira o CPF (ou deixe em branco).' });
    const hoje = agoraLocal().data;
    const lgpd = !['arrependimento', 'cancelamento'].includes(tipo);
    const prazo = somarDias(hoje, lgpd ? 15 : 5);
    const protocolo = `SL${hoje.slice(2).replace(/-/g, '')}${token(6).replace(/[^A-Za-z0-9]/g, '').slice(0, 4).toUpperCase().padEnd(4, 'X')}`;
    const cli = cpf || tel ? await acharCliente({ cpf, tel }) : null;
    const id = novoId();
    const doc = {
      protocolo, tipo, tipoNome: TIPOS_PEDIDO_DIREITO[tipo], nome, email, tel, cpf: cpf ? texto(b.cpf, 14) : '',
      pedido: texto(b.pedido, 60), mensagem: String(b.mensagem ?? '').replace(/[\u0000-\u0008\u000b-\u001f]/g, ' ').trim().slice(0, 2000),
      clienteId: cli?.id || '', status: 'novo', criadoEm: new Date().toISOString(), prazo, ip: req.ip, versaoPoliticas: VERSAO_POLITICAS,
    };
    await store.gravar('pedidosDireitos', id, () => doc, { usuario: SISTEMA, ip: req.ip, acao: 'pedido da cliente pelo site' });
    // Promoções: o "não quero mais" vale na hora, sem esperar a equipe.
    if (tipo === 'revogar' && cli) {
      await store.gravar('clientes', cli.id, (a) => ({ ...a, tags: { ...(a.tags && typeof a.tags === 'object' ? a.tags : {}), semPromo: true }, consentimentos: { ...(a.consentimentos || {}), marketing: { aceito: false, em: doc.criadoEm, versao: VERSAO_POLITICAS, origem: 'site (revogação)' } } }), { usuario: SISTEMA, ip: req.ip, acao: 'revogou promoções pelo site' });
    }
    if (tipo === 'revogar' && tel.length >= 10) {
      for (const l of (await listar('leads')).filter((x) => x.consentimentos?.marketing?.aceito && soDig(x.tel).slice(-11) === tel.slice(-11))) {
        await store.gravar('leads', l.id, (a) => ({ ...a, consentimentos: { ...a.consentimentos, marketing: { ...a.consentimentos.marketing, aceito: false, revogadoEm: doc.criadoEm } }, historico: [...(a.historico || []), { em: doc.criadoEm, texto: 'Pediu pelo site para não receber mais mensagens.' }] }), { usuario: SISTEMA, ip: req.ip, acao: 'lead: revogou mensagens pelo site' });
      }
    }
    const titulo = `${lgpd ? 'LGPD' : 'Cancelamento'}: ${doc.tipoNome} · ${nome} (${protocolo})`;
    const desc = [
      `Pedido feito pelo site em ${hoje.split('-').reverse().join('/')}. Prazo para responder: ${prazo.split('-').reverse().join('/')}${lgpd ? ' (LGPD: até 15 dias)' : ''}.`,
      `Contato: ${[email, tel].filter(Boolean).join(' · ')}${doc.cpf ? ` · CPF ${doc.cpf}` : ''}${doc.pedido ? ` · Pedido/compra: ${doc.pedido}` : ''}`,
      doc.mensagem ? `Mensagem: ${doc.mensagem}` : '',
      tipo === 'arrependimento' ? 'Direito de arrependimento (CDC art. 49): até 7 dias da compra, devolução integral. Estorne no Mercado Pago (ou Pix) e responda à cliente.' : '',
      tipo === 'exclusao' ? 'Use Clientes > ficha > LGPD > Anonimizar. Dados que a lei manda guardar (prontuário, fiscais) ficam, e a cliente deve ser avisada disso.' : '',
      tipo === 'acesso' ? 'Use Clientes > ficha > LGPD > Exportar dados e envie o arquivo à cliente por um canal seguro.' : '',
      tipo === 'revogar' ? (cli ? 'Já foi marcado na ficha que ela não quer mais receber promoções.' : 'Cliente não encontrada pelo CPF/telefone: procure a ficha e desmarque as promoções.') : '',
      'Depois de responder, marque como respondido em Configurações > Site > Pedidos das clientes.',
    ].filter(Boolean).join('\n\n');
    try {
      const config = store.config();
      const membros = (config.profissionais || []).filter((x) => x.ativo !== false);
      const alvo = membros.filter((x) => x.funcao === 'admin');
      for (const m of (alvo.length ? alvo : membros.filter((x) => x.funcao === 'gerente')).slice(0, 5)) {
        await ctx.criarMissao?.(`d_${id}_${m.id}`.slice(0, 80), montarMissao({ titulo, desc, prazo, prioridade: tipo === 'arrependimento' ? 'urgente' : 'normal', vinculo: cli ? { tipo: 'cliente', id: cli.id, nome: cli.nome } : null, auto: { regra: 'pedidoDireito' } }, m, { id: 'sistema', nome: 'Site' }), { id: null, nome: 'Site' });
      }
      await ctx.avisos?.notificar({ papeis: ['admin'] }, { titulo: 'Pedido de cliente pelo site', corpo: titulo, url: '/sistema#config', tag: 'pedido-direito', item: { tipo: 'pedido', id } });
    } catch (e) { console.error('pedido da cliente', e?.message || e); }
    // Confirmação imediata por e-mail (se o e-mail automático estiver configurado).
    let emailEnviado = false;
    if (email && ctx.email) {
      try {
        const c = store.config();
        await ctx.email.enviar({
          para: email, nomePara: nome, assunto: `Recebemos seu pedido · protocolo ${protocolo}`,
          html: ctx.email.moldura(c, 'Recebemos seu pedido', `<p>Olá, ${escH(nome.split(' ')[0])}.</p><p>Recebemos o seu pedido <b>${escH(doc.tipoNome)}</b> em ${hoje.split('-').reverse().join('/')}.</p><p>Protocolo: <b>${protocolo}</b></p><p>Vamos responder até <b>${prazo.split('-').reverse().join('/')}</b>. Guarde este e-mail: ele comprova a data do seu pedido.</p>`),
        });
        emailEnviado = true;
      } catch { /* e-mail não configurado: o protocolo aparece na tela */ }
    }
    return { ok: true, protocolo, prazo, emailEnviado };
  });

  // ---------- Cupom de desconto ----------
  // Só confere e devolve o desconto; o preço vale de verdade quando o pedido é criado (conferido de novo lá).
  const trava = criarTrava();
  app.post('/api/publico/site/cupom', limite(15), async (req, reply) => {
    if (trava.bloqueado(req.ip)) return reply.code(429).send({ erro: 'Muitas tentativas de cupom. Espere 15 minutos.' });
    const b = req.body || {};
    const forma = b.forma === 'parcelado' ? 'parcelado' : 'vista';
    const car = await montarCarrinho(b.itens, forma);
    if (car.erro) return reply.code(400).send({ erro: car.erro });
    const achado = await ctx.cupons.buscar(b.codigo);
    if (!achado) { trava.falhou(req.ip); return reply.code(400).send({ erro: ERRO_GENERICO }); }
    const r = ctx.cupons.aplicar(achado.cupom, car, forma, { ocupados: achado.ocupados });
    if (r.erro) { if (r.erro === ERRO_GENERICO) trava.falhou(req.ip); return reply.code(400).send({ erro: r.erro }); }
    trava.acertou(req.ip);
    return { ok: true, codigo: achado.cupom.codigo, desconto: r.desconto, subtotal: r.subtotal, total: r.total };
  });

  // ---------- Cadastro com cupom ("cadastre-se e ganhe") ----------
  // Nome, WhatsApp e aceite viram um lead "Cadastro do site" com um cupom individual, de uso único e com prazo.
  // O mesmo WhatsApp recebe sempre o mesmo cupom enquanto ele valer; depois de usado ou vencido, não sai outro.
  const cadastrosDoIp = new Map();
  function passouDoLimite(ip) {
    const dia = agoraLocal().data;
    if (cadastrosDoIp.size > 5000) for (const [k, v] of cadastrosDoIp) if (v.dia !== dia) cadastrosDoIp.delete(k);
    const v = cadastrosDoIp.get(ip);
    return v?.dia === dia && v.n >= CADASTROS_POR_DIA_IP;
  }
  function contarCadastro(ip) { const dia = agoraLocal().data; const v = cadastrosDoIp.get(ip); cadastrosDoIp.set(ip, { dia, n: v?.dia === dia ? v.n + 1 : 1 }); }
  app.post('/api/publico/site/cadastro', { ...limite(5), bodyLimit: 4096 }, async (req, reply) => {
    const oferta = (await dadosPublicos()).cadastro;
    if (!oferta) return reply.code(403).send({ erro: 'Esta oferta não está disponível no momento.' });
    const b = req.body || {};
    if (b.empresa) return reply.code(400).send({ erro: 'Não foi possível concluir o cadastro.' }); // robô (campo escondido preenchido)
    const nome = texto(b.nome, 100).replace(/\s+/g, ' ');
    let tel = soDig(b.tel); if (tel.length === 13 && tel.startsWith('55')) tel = tel.slice(2);
    if ((nome.match(/\p{L}/gu) || []).length < 2) return reply.code(400).send({ erro: 'Informe o seu nome.' });
    if (!/^[1-9][1-9]9\d{8}$/.test(tel) || /^(\d)\1+$/.test(tel.slice(2))) return reply.code(400).send({ erro: 'Confira o WhatsApp: DDD e celular com 9 dígitos.' });
    if (b.aceite !== true) return reply.code(400).send({ erro: 'Marque a caixinha de aceite para receber o cupom.' });
    if (passouDoLimite(req.ip)) return reply.code(429).send({ erro: 'Muitos cadastros feitos desta rede hoje. Fale com a gente pelo WhatsApp.' });
    const utm = Object.fromEntries(['source', 'medium', 'campaign'].map((k) => [k, texto(b.utm?.[k], 80)]).filter(([, v]) => v));
    const campanha = utm.campaign || (utm.source ? [utm.source, utm.medium].filter(Boolean).join(' / ') : '');
    const hoje = agoraLocal().data;
    const publico = (c) => ({ ok: true, codigo: c.codigo, pct: c.valor, minimo: c.minimo, fim: c.fim });
    const r = await umPorVez(async () => {
      const daPessoa = (await listar('leads')).filter((l) => soDig(l.tel).slice(-11) === tel);
      const com = daPessoa.find((l) => l.cupomSite?.id);
      if (com) {
        const c = await store.obter('cupons', com.cupomSite.id);
        if (c && c.ativo !== false && !(c.usos || []).length && c.fim >= hoje) return publico(c);
        return { erro: 'Este WhatsApp já recebeu o cupom de cadastro. Fale com a gente pelo WhatsApp para ver as ofertas de hoje.' };
      }
      const em = new Date().toISOString();
      const abertos = daPessoa.filter((l) => !['convertido', 'descartado'].includes(l.etapa));
      const doSite = abertos.find((l) => ORIGENS_SITE.includes(l.origem));
      const leadId = doSite?.id || novoId();
      const cp = await ctx.cupons.criarDoCadastro({ leadId, pct: oferta.pct, minimo: oferta.minimo, dias: oferta.dias });
      const cli = await acharCliente({ tel });
      const novos = {
        origem: ORIGEM_CADASTRO, cadastroSiteEm: em, proximoContato: hoje, cupomSite: cp,
        consentimentos: { marketing: { aceito: true, em, versao: VERSAO_POLITICAS, origem: 'cadastro do site', texto: ACEITE_WHATSAPP, ip: req.ip, ua: texto(req.headers['user-agent'], 200) } },
      };
      // Sem nota no histórico: ele registra os contatos da equipe.
      await store.gravar('leads', leadId, (a) => (a ? { ...a, ...novos, ...(a.campanha || !campanha ? {} : { campanha }) } : {
        nome, tel, email: '', etapa: 'novo', temperatura: 'quente', clienteId: cli?.id || '', interesse: [], criadoEm: hoje, cadastradoPor: 'Site', obs: '', historico: [], ...(campanha ? { campanha } : {}), ...novos,
      }), { usuario: SISTEMA, acao: 'lead: cadastro do site com cupom' });
      for (const o of abertos.filter((l) => l.id !== leadId)) {
        await store.gravar('leads', o.id, (a) => ({ ...a, historico: [...(a.historico || []), { em, texto: `Cadastrou-se no site e ganhou um cupom. Veja o lead "${ORIGEM_CADASTRO}" desta pessoa.` }] }), { usuario: SISTEMA, acao: 'lead: aviso de cadastro no site' });
      }
      contarCadastro(req.ip);
      return { ...publico(cp), novo: true, leadId };
    });
    if (r.erro) return reply.code(409).send({ erro: r.erro });
    const { novo, leadId, ...resposta } = r;
    if (novo) ctx.avisos?.notificar({ papeis: ['admin', 'gerente', 'vendas'] }, { titulo: 'Novo cadastro no site', corpo: `${nome} ganhou o cupom de ${String(oferta.pct).replace('.', ',')}%. Chame no WhatsApp em até 24h.`, url: '/sistema#comercial', tag: 'lead', item: { tipo: 'lead', id: leadId } })?.catch?.(() => {});
    return resposta;
  });

  // ---------- Carrinho com contato (compra começada) ----------
  // Quando a cliente preenche os dados e clica em Continuar, o site avisa aqui. Guarda só nome, WhatsApp,
  // e-mail e o carrinho (sem CPF, nascimento ou IP). Se ela não chegar ao pagamento, a rodada passa o contato
  // para a equipe como lead (LGPD, art. 7º, V: procedimento preliminar a contrato, a pedido da titular).
  const SID_OK = /^[A-Za-z0-9_-]{16,40}$/;
  app.post('/api/publico/site/carrinho', { ...limite(20), bodyLimit: 8192 }, async (req, reply) => {
    if (conf().ativo === false) return reply.code(204).send();
    const b = req.body || {};
    const sid = String(b.sid || '');
    const nome = texto(b.nome, 100); const tel = soDig(b.tel).slice(0, 13); const email = texto(b.email, 120).toLowerCase();
    if (!SID_OK.test(sid)) return reply.code(400).send({ erro: 'Sessão inválida.' });
    if (nome.split(/\s+/).length < 2 || tel.length < 10) return reply.code(400).send({ erro: 'Informe nome completo e WhatsApp.' });
    const forma = b.forma === 'parcelado' ? 'parcelado' : 'vista';
    const car = await montarCarrinho(b.itens, forma);
    if (car.erro) return reply.code(400).send({ erro: car.erro });
    // Valor parcelado do mesmo carrinho, para a mensagem da equipe mostrar a parcela (gancho de venda) mesmo se escolheu à vista.
    const prazo = forma === 'vista' ? await montarCarrinho(b.itens, 'parcelado') : null;
    const utm = Object.fromEntries(['source', 'medium', 'campaign'].map((k) => [k, texto(b.utm?.[k], 80)]).filter(([, v]) => v));
    const campanha = utm.campaign || (utm.source ? [utm.source, utm.medium].filter(Boolean).join(' / ') : '');
    await umPorVez(async () => {
      const { rows } = await db.query("select id, data from docs where col = 'carrinhosSite' and data->>'sid' = $1 limit 1", [sid]);
      if (rows[0]?.data.status === 'pedido') return; // já foi para o pagamento: o pedido cuida do resto
      const cli = await acharCliente({ tel });
      const agora = new Date().toISOString();
      await store.gravar('carrinhosSite', rows[0]?.id || novoId(), (a) => ({
        sid, criadoEm: a?.criadoEm || agora, atualizadoEm: agora, status: 'aberto',
        nome, tel, ...(/^\S+@\S+\.\S+$/.test(email) ? { email } : {}), clienteId: cli?.id || '',
        itens: car.itens.map((x) => ({ nome: x.nome, valor: x.valor })), areas: car.areas, total: car.total, forma, maxParcelas: car.maxParcelas,
        cupom: b.cupom ? texto(b.cupom, 40) : '', ...(campanha ? { campanha } : {}),
        ...(prazo && !prazo.erro && prazo.maxParcelas > 1 ? { parcelado: { total: prazo.total, maxParcelas: prazo.maxParcelas } } : {}),
      }), { usuario: SISTEMA, acao: 'carrinho com contato no site' });
    });
    return reply.code(204).send();
  });

  // Cria ou atualiza o lead de compra não concluída. Uma pessoa = um lead aberto de compra no site (procura pelo WhatsApp ou pela ficha).
  // Lead aberto de outra mídia (ex.: importado do sistema antigo, Instagram) não é reaproveitado: ficava com a mídia e a data
  // antigas e sumia da lista. Nesse caso nasce um lead novo "Site - carrinho abandonado" e o antigo ganha um aviso no histórico.
  async function leadDeAbandono({ nome, tel, email, clienteId, campanha, areas, itens, total, forma, maxParcelas, parcelado, etapaCompra }) {
    const t = soDig(tel).slice(-11);
    const daPessoa = (l) => (t.length >= 10 && soDig(l.tel).slice(-11) === t) || (clienteId && l.clienteId === clienteId);
    const abertos = (await listar('leads')).filter((l) => !['convertido', 'descartado'].includes(l.etapa) && daPessoa(l));
    const existente = abertos.find((l) => ORIGENS_SITE.includes(l.origem));
    const outros = abertos.filter((l) => !ORIGENS_SITE.includes(l.origem));
    const lista = itens.map((x) => x.nome).join(' + ');
    const valor = `R$ ${Number(total).toFixed(2).replace('.', ',')}`;
    const carrinho = { itens: itens.map((x) => ({ nome: x.nome, valor: x.valor })), total, forma, maxParcelas: maxParcelas || 1, ...(parcelado ? { parcelado } : {}), em: new Date().toISOString(), etapa: etapaCompra };
    const nota = { em: new Date().toISOString(), texto: `Site: começou uma compra e não pagou (${etapaCompra}): ${lista} (${valor}).` };
    const hoje = agoraLocal().data;
    if (existente) {
      await store.gravar('leads', existente.id, (a) => ({
        ...a, temperatura: 'quente', carrinho, proximoContato: hoje, ...(a.email || !email ? {} : { email }), ...(a.clienteId || !clienteId ? {} : { clienteId }),
        interesse: [...new Set([...(a.interesse || []), ...(areas || [])])], historico: [...(a.historico || []), nota],
      }), { usuario: SISTEMA, acao: 'lead: nova compra não concluída no site' });
      return existente.id;
    }
    const leadId = novoId();
    await store.gravar('leads', leadId, () => ({
      nome, tel, email: email || '', origem: ORIGEM_ABANDONO, etapa: 'novo', temperatura: 'quente', clienteId: clienteId || '', ...(campanha ? { campanha } : {}),
      interesse: areas || [], criadoEm: hoje, proximoContato: hoje, cadastradoPor: 'Site', carrinho,
      obs: `Começou uma compra no site e não concluiu o pagamento: ${lista} (${valor}). Use o botão "Retomar compra" para chamar no WhatsApp com a mensagem pronta.`,
      historico: [nota],
    }), { usuario: SISTEMA, acao: 'lead de compra não concluída no site' });
    for (const o of outros) {
      await store.gravar('leads', o.id, (a) => ({ ...a, historico: [...(a.historico || []), { ...nota, texto: `${nota.texto} Veja o lead "${ORIGEM_ABANDONO}" desta pessoa.` }] }), { usuario: SISTEMA, acao: 'lead: aviso de compra não concluída no site' });
    }
    return leadId;
  }

  // ---------- Pedido (compra) ----------
  app.post('/api/publico/site/pedido', limite(10), async (req, reply) => {
    const s = conf();
    if (s.ativo === false) return reply.code(403).send({ erro: 'As vendas pelo site estão pausadas. Fale com a clínica pelo WhatsApp.' });
    const b = req.body || {};
    // Campanha de onde a cliente veio (links com utm_ do Instagram, Google…), para os relatórios de mídia.
    const utm = Object.fromEntries(['source', 'medium', 'campaign', 'content'].map((k) => [k, texto(b.utm?.[k], 80)]).filter(([, v]) => v));
    const campanha = utm.campaign || (utm.source ? [utm.source, utm.medium].filter(Boolean).join(' / ') : '');
    const nome = texto(b.nome, 100); const tel = soDig(b.tel).slice(0, 13); const email = texto(b.email, 120).toLowerCase(); const cpf = soDig(b.cpf); const nasc = String(b.nasc || '');
    if (nome.split(/\s+/).length < 2) return reply.code(400).send({ erro: 'Informe o nome completo.' });
    if (tel.length < 10) return reply.code(400).send({ erro: 'Informe um WhatsApp com DDD.' });
    if (!/^\S+@\S+\.\S+$/.test(email)) return reply.code(400).send({ erro: 'Informe um e-mail válido.' });
    if (!cpfValido(cpf)) return reply.code(400).send({ erro: 'CPF inválido.' });
    if (!DATA_OK.test(nasc) || nasc > agoraLocal().data || nasc < '1900-01-01') return reply.code(400).send({ erro: 'Informe a data de nascimento.' });
    if (idade(nasc, agoraLocal().data) < IDADE_MINIMA) return reply.code(400).send({ erro: `A compra pelo site é só para maiores de ${IDADE_MINIMA} anos. Para menores, fale com a clínica pelo WhatsApp: é preciso a presença e a autorização da mãe, do pai ou responsável.` });
    if (b.aceite !== true) return reply.code(400).send({ erro: 'É preciso aceitar os termos para continuar.' });
    // Registro do aceite (prova de que a cliente leu e aceitou a versão dos termos) e do consentimento opcional de promoções.
    const aceite = { em: new Date().toISOString(), versao: VERSAO_POLITICAS, ip: req.ip, ua: texto(req.headers['user-agent'], 200) };
    const marketing = b.marketing === true;
    const forma = b.forma === 'parcelado' ? 'parcelado' : 'vista';
    let car = await montarCarrinho(b.itens, forma);
    if (car.erro) return reply.code(400).send({ erro: car.erro });
    const codigoCupom = b.cupom ? String(b.cupom).slice(0, 40) : '';
    if (codigoCupom && trava.bloqueado(req.ip)) return reply.code(429).send({ erro: 'Muitas tentativas de cupom. Espere 15 minutos.' });
    if (car.total < 1) return reply.code(400).send({ erro: 'Valor do pedido inválido.' });
    const h = s.agendamentoOnline === true && b.horario && DATA_OK.test(b.horario.data) && HORA_OK.test(b.horario.hora) ? { data: b.horario.data, hora: b.horario.hora } : null;

    let api;
    try { api = await mp(); } catch (e) { return reply.code(409).send({ erro: e.message }); }

    const pedidoId = novoId(); const tk = token(18);
    const expira = new Date(Date.now() + Math.max(10, +s.reservaMinutos || 30) * 60e3);

    // Cadastra/encontra a cliente e segura o horário (um pedido por vez).
    const r = await umPorVez(async () => {
      let cli = await acharCliente({ cpf, tel });
      let clienteId = cli?.id;
      if (!cli) {
        clienteId = novoId();
        await store.gravar('clientes', clienteId, () => ({
          nome, tel: b.tel ? texto(b.tel, 20) : tel, email, cpf: texto(b.cpf, 14), nasc, origem: 'Site', criadoEm: agoraLocal().data, prospect: true,
          obs: 'Cadastro feito pela própria cliente no site.',
          consentimentos: { termos: aceite, marketing: { aceito: marketing, em: aceite.em, versao: VERSAO_POLITICAS, origem: 'site' } },
        }), { usuario: SISTEMA, ip: req.ip, acao: 'cadastro pelo site' });
      } else {
        // Completa só o que estiver vazio na ficha (não sobrescreve o que a clínica já tem).
        const faltando = {};
        if (!cli.email) faltando.email = email;
        if (!soDig(cli.cpf)) faltando.cpf = texto(b.cpf, 14);
        if (!cli.nasc) faltando.nasc = nasc;
        // Consentimento: o aceite dos termos é sempre registrado; promoções só mudam quando a cliente marca a opção
        // (desmarcar na compra não apaga um "sim" dado antes; para revogar há o canal da página de privacidade).
        const cons = { ...(cli.consentimentos || {}), termos: aceite, ...(marketing ? { marketing: { aceito: true, em: aceite.em, versao: VERSAO_POLITICAS, origem: 'site' } } : {}) };
        await store.gravar('clientes', clienteId, (a) => ({ ...a, ...faltando, consentimentos: cons }), { usuario: SISTEMA, ip: req.ip, acao: Object.keys(faltando).length ? 'completou dados pelo site' : 'aceite dos termos no site' });
      }
      // Cupom: conferido aqui dentro da fila, com o CPF já identificado, para o limite valer mesmo com compras simultâneas.
      let cupom = null;
      if (codigoCupom) {
        const achado = await ctx.cupons.buscar(codigoCupom, clienteId);
        const ap = achado ? ctx.cupons.aplicar(achado.cupom, car, forma, { ocupados: achado.ocupados, doCliente: achado.doCliente }) : { erro: ERRO_GENERICO };
        if (ap.erro) { if (ap.erro === ERRO_GENERICO) trava.falhou(req.ip); return { erro: ap.erro, cupom: true }; }
        cupom = { id: achado.cupom.id, codigo: achado.cupom.codigo, ...ap };
      }
      let reserva = null;
      if (h) {
        const livre = (await horariosDoDia(h.data, car.duracao)).find((x) => x.hora === h.hora);
        if (!livre) return { erro: 'Esse horário acabou de ser ocupado. Escolha outro.' };
        const agId = novoId();
        await store.gravar('agendamentos', agId, () => ({
          tipo: 'sessao', clienteId, pacoteId: '', data: h.data, hora: h.hora, duracao: car.duracao, status: 'agendado',
          profissionalId: livre.profissionalId, salaId: livre.salaId, areas: car.areas, valor: null,
          obs: 'Reservado pelo site: aguardando pagamento.', origem: 'site', pedidoSiteId: pedidoId, criadoEm: new Date().toISOString(),
        }), { usuario: SISTEMA, ip: req.ip, acao: 'reserva pelo site' });
        reserva = { agendamentoId: agId, ...h, profissionalId: livre.profissionalId };
      }
      return { clienteId, reserva, cupom };
    });
    if (r.erro) return reply.code(r.cupom ? 400 : 409).send({ erro: r.erro });
    if (r.cupom) car = { ...car, itens: r.cupom.itens, total: r.cupom.total };

    const pedido = {
      token: tk, status: 'aguardando', criadoEm: new Date().toISOString(), expiraEm: expira.toISOString(),
      clienteId: r.clienteId, nome, tel, email, forma, itens: car.itens, total: car.total, areas: car.areas, duracao: car.duracao,
      maxParcelas: car.maxParcelas, reserva: r.reserva, ip: req.ip, aceite, marketing, ...(campanha ? { campanha, utm } : {}),
      ...(r.cupom ? { cupom: { id: r.cupom.id, codigo: r.cupom.codigo }, descontoCupom: r.cupom.desconto } : {}),
      ...(car.subtotal - car.total > 0.004 ? { subtotal: car.subtotal, desconto: arred(car.subtotal - car.total) } : {}),
    };
    await store.gravar('pedidosSite', pedidoId, () => pedido, { usuario: SISTEMA, ip: req.ip, acao: 'novo pedido no site' });
    // O carrinho desta visita virou pedido: daqui em diante quem gera o lead (se não pagar) é o pedido.
    if (SID_OK.test(String(b.sid || ''))) {
      const { rows: cs } = await db.query("select id from docs where col = 'carrinhosSite' and data->>'sid' = $1 limit 1", [String(b.sid)]);
      if (cs[0]) await store.gravar('carrinhosSite', cs[0].id, (a) => ({ ...a, status: 'pedido', pedidoId, atualizadoEm: new Date().toISOString() }), { usuario: SISTEMA, acao: 'carrinho virou pedido' });
    }

    // Preferência do Mercado Pago (Checkout Pro).
    const base = urlBase(req, cfg); const https = base.startsWith('https://');
    const clinica = store.config().nome || 'Soft Laser';
    try {
      const teste = await contaTeste(api);
      const pg = pagador({ nome, cpf, email });
      const volta = `${base}/pedido/${tk}`;
      const pref = await api.criarPreferencia({
        items: car.itens.map((x, i) => ({ id: x.modeloId || x.areaId || String(i), title: `${clinica} - ${x.nome}`.slice(0, 120), quantity: 1, unit_price: x.valor, currency_id: 'BRL', category_id: 'services' })),
        external_reference: `site:${pedidoId}`,
        ...(teste ? {} : { payer: { name: pg.first_name, surname: pg.last_name, email, identification: pg.identification } }),
        payment_methods: forma === 'parcelado'
          ? { excluded_payment_types: [{ id: 'ticket' }, { id: 'bank_transfer' }, { id: 'atm' }], installments: car.maxParcelas, default_installments: car.maxParcelas }
          : { excluded_payment_types: [{ id: 'ticket' }, { id: 'atm' }], installments: 1 },
        back_urls: { success: volta, pending: volta, failure: volta },
        ...(https ? { auto_return: 'approved', notification_url: urlAviso(base) } : {}),
        statement_descriptor: clinica.replace(/[^A-Za-z0-9 ]/g, '').slice(0, 13) || undefined,
        expires: true, expiration_date_to: expira.toISOString().replace('Z', '-00:00'),
        date_of_expiration: expira.toISOString().replace('Z', '-00:00'),
      });
      await store.gravar('pedidosSite', pedidoId, (a) => ({ ...a, preferenciaId: String(pref.id), url: pref.init_point }), { usuario: SISTEMA, acao: 'link de pagamento do site' });
      return { ok: true, url: pref.init_point, token: tk };
    } catch (e) {
      await expirar(pedidoId, 'erro ao gerar o pagamento');
      if (e instanceof ErroMP) return reply.code(502).send({ erro: 'Não foi possível abrir o pagamento agora. Tente de novo em instantes.' });
      throw e;
    }
  });

  // ---------- Vale-presente (compra pelo site) ----------
  // Mesmo caminho do pedido: cadastro de quem compra, pedido em "pedidosSite" (tipo "vale") e Checkout Pro.
  // Quando o pagamento é aprovado, o vale nasce com código aleatório (veja server/vales.js).
  app.post('/api/publico/site/vale', limite(10), async (req, reply) => {
    const s = conf();
    const vc = ctx.vales?.conf();
    if (s.ativo === false || !vc?.site) return reply.code(403).send({ erro: 'O vale-presente não está à venda no site no momento. Fale com a clínica pelo WhatsApp.' });
    const b = req.body || {};
    const valor = valorValido(vc, b.valor);
    if (valor == null) return reply.code(400).send({ erro: vc.livre ? `Escolha um dos valores ou digite um valor inteiro entre ${vc.minimo} e ${vc.maximo} reais.` : 'Escolha um dos valores do vale.' });
    const nome = texto(b.nome, 100); const tel = soDig(b.tel).slice(0, 13); const email = texto(b.email, 120).toLowerCase(); const cpf = soDig(b.cpf); const nasc = String(b.nasc || '');
    const para = texto(b.para, 100); const mensagem = String(b.mensagem ?? '').replace(/[\u0000-\u0008\u000b-\u001f<>]/g, ' ').trim().slice(0, 300);
    if (nome.split(/\s+/).length < 2) return reply.code(400).send({ erro: 'Informe o seu nome completo.' });
    if (tel.length < 10) return reply.code(400).send({ erro: 'Informe um WhatsApp com DDD.' });
    if (!/^\S+@\S+\.\S+$/.test(email)) return reply.code(400).send({ erro: 'Informe um e-mail válido: o vale é enviado para ele.' });
    if (!cpfValido(cpf)) return reply.code(400).send({ erro: 'CPF inválido.' });
    if (!DATA_OK.test(nasc) || nasc > agoraLocal().data || nasc < '1900-01-01') return reply.code(400).send({ erro: 'Informe a data de nascimento.' });
    if (idade(nasc, agoraLocal().data) < IDADE_MINIMA) return reply.code(400).send({ erro: `A compra pelo site é só para maiores de ${IDADE_MINIMA} anos.` });
    if (!para) return reply.code(400).send({ erro: 'Informe o nome de quem vai ganhar o vale.' });
    if (b.aceite !== true) return reply.code(400).send({ erro: 'É preciso aceitar os termos para continuar.' });
    const aceite = { em: new Date().toISOString(), versao: VERSAO_POLITICAS, ip: req.ip, ua: texto(req.headers['user-agent'], 200) };
    const marketing = b.marketing === true;
    const utm = Object.fromEntries(['source', 'medium', 'campaign', 'content'].map((k) => [k, texto(b.utm?.[k], 80)]).filter(([, v]) => v));
    const campanha = utm.campaign || (utm.source ? [utm.source, utm.medium].filter(Boolean).join(' / ') : '');
    let api;
    try { api = await mp(); } catch (e) { return reply.code(409).send({ erro: e.message }); }
    const pedidoId = novoId(); const tk = token(18);
    const expira = new Date(Date.now() + Math.max(10, +s.reservaMinutos || 30) * 60e3);
    const clienteId = await umPorVez(async () => {
      const cli = await acharCliente({ cpf, tel });
      if (cli) {
        const faltando = {};
        if (!cli.email) faltando.email = email;
        if (!soDig(cli.cpf)) faltando.cpf = texto(b.cpf, 14);
        if (!cli.nasc) faltando.nasc = nasc;
        const cons = { ...(cli.consentimentos || {}), termos: aceite, ...(marketing ? { marketing: { aceito: true, em: aceite.em, versao: VERSAO_POLITICAS, origem: 'site' } } : {}) };
        await store.gravar('clientes', cli.id, (a) => ({ ...a, ...faltando, consentimentos: cons }), { usuario: SISTEMA, ip: req.ip, acao: 'compra de vale-presente no site' });
        return cli.id;
      }
      const id = novoId();
      await store.gravar('clientes', id, () => ({
        nome, tel: b.tel ? texto(b.tel, 20) : tel, email, cpf: texto(b.cpf, 14), nasc, origem: 'Site', criadoEm: agoraLocal().data, prospect: true,
        obs: 'Cadastro feito pela própria cliente no site (comprou um vale-presente).',
        consentimentos: { termos: aceite, marketing: { aceito: marketing, em: aceite.em, versao: VERSAO_POLITICAS, origem: 'site' } },
      }), { usuario: SISTEMA, ip: req.ip, acao: 'cadastro pelo site (vale-presente)' });
      return id;
    });
    const item = { tipo: 'vale', nome: `Vale-presente ${valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} para ${para}`, areas: [], sessoes: 0, valor };
    await store.gravar('pedidosSite', pedidoId, () => ({
      tipo: 'vale', token: tk, status: 'aguardando', criadoEm: new Date().toISOString(), expiraEm: expira.toISOString(),
      clienteId, nome, tel, email, forma: 'vista', itens: [item], total: valor, areas: [], duracao: 0, maxParcelas: 1, reserva: null,
      vale: { para, mensagem }, ip: req.ip, aceite, marketing, ...(campanha ? { campanha, utm } : {}),
    }), { usuario: SISTEMA, ip: req.ip, acao: 'pedido de vale-presente no site' });
    const base = urlBase(req, cfg); const https = base.startsWith('https://');
    const clinica = store.config().nome || 'Soft Laser';
    try {
      const teste = await contaTeste(api);
      const pg = pagador({ nome, cpf, email });
      const volta = `${base}/pedido/${tk}`;
      const pref = await api.criarPreferencia({
        items: [{ id: 'vale-presente', title: `${clinica} - Vale-presente`.slice(0, 120), quantity: 1, unit_price: valor, currency_id: 'BRL', category_id: 'services' }],
        external_reference: `site:${pedidoId}`,
        ...(teste ? {} : { payer: { name: pg.first_name, surname: pg.last_name, email, identification: pg.identification } }),
        payment_methods: { excluded_payment_types: [{ id: 'ticket' }, { id: 'atm' }], installments: 1 },
        back_urls: { success: volta, pending: volta, failure: volta },
        ...(https ? { auto_return: 'approved', notification_url: urlAviso(base) } : {}),
        statement_descriptor: clinica.replace(/[^A-Za-z0-9 ]/g, '').slice(0, 13) || undefined,
        expires: true, expiration_date_to: expira.toISOString().replace('Z', '-00:00'),
        date_of_expiration: expira.toISOString().replace('Z', '-00:00'),
      });
      await store.gravar('pedidosSite', pedidoId, (a) => ({ ...a, preferenciaId: String(pref.id), url: pref.init_point }), { usuario: SISTEMA, acao: 'link de pagamento do vale-presente' });
      return { ok: true, url: pref.init_point, token: tk };
    } catch (e) {
      await expirar(pedidoId, 'erro ao gerar o pagamento');
      if (e instanceof ErroMP) return reply.code(502).send({ erro: 'Não foi possível abrir o pagamento agora. Tente de novo em instantes.' });
      throw e;
    }
  });

  async function pedidoPorToken(tk) {
    if (!/^[A-Za-z0-9_-]{16,40}$/.test(tk)) return null;
    const { rows } = await db.query("select id, data from docs where col = 'pedidosSite' and data->>'token' = $1 limit 1", [tk]);
    return rows[0] ? { id: rows[0].id, ...rows[0].data } : null;
  }

  // Situação do pedido (página de retorno do pagamento). Confere no Mercado Pago se ainda está aguardando.
  app.get('/api/publico/site/pedido/:token', limite(30), async (req, reply) => {
    let p = await pedidoPorToken(req.params.token);
    if (!p) return reply.code(404).send({ erro: 'Pedido não encontrado.' });
    if (p.status === 'aguardando' || p.status === 'expirado') {
      try { await conferirPedido(p.id); } catch { /* tenta de novo depois */ }
      p = await pedidoPorToken(req.params.token);
    }
    const prof = (store.config().profissionais || []).find((x) => x.id === p.reserva?.profissionalId);
    return {
      status: p.status, nome: p.nome.split(' ')[0], itens: p.itens.map((x) => ({ nome: x.nome, valor: x.valorTabela ?? x.valor })), total: p.total,
      ...(p.cupom ? { cupom: p.cupom.codigo, desconto: p.desconto } : {}),
      horario: p.reserva ? { data: p.reserva.data, hora: p.reserva.hora, profissional: prof?.nome || '' } : null,
      semHorario: !!p.semHorario, expiraEm: p.expiraEm, url: p.status === 'aguardando' ? p.url : undefined,
      ...(p.tipo === 'vale' ? { tipo: 'vale', vale: await (async () => { const v = p.status === 'pago' && p.valeId ? await store.obter('valesPresente', p.valeId) : null; return { para: p.vale?.para || '', ...(v ? { codigo: mostrarCodigo(v.codigo), link: `/vale/${v.token}`, validade: v.validade } : {}) }; })() } : {}),
    };
  });

  // ---------- Pagamento aprovado: vira venda no CRM ----------
  async function confirmar(pedidoId, pay, origem) {
    if (!idValido(pedidoId)) return { resultado: 'pedido inválido' };
    return umPorVez(async () => {
      const p = await store.obter('pedidosSite', pedidoId);
      if (!p) return { resultado: `pedido do site ${pedidoId} não encontrado` };
      if (p.status === 'pago') return { resultado: `pedido do site ${pedidoId} já estava pago` };
      // O valor pago precisa cobrir o pedido (proteção contra pagamento parcial ou forjado com a mesma referência).
      if ((pay.currency_id && pay.currency_id !== 'BRL') || arred(pay.transaction_amount) + 0.01 < arred(p.total)) {
        if (p.divergencia?.pagamentoMP !== String(pay.id)) await store.gravar('pedidosSite', pedidoId, (a) => ({ ...a, divergencia: { pagamentoMP: String(pay.id), valor: arred(pay.transaction_amount), moeda: pay.currency_id || '', em: new Date().toISOString() } }),
          { usuario: { id: null, nome: 'Site (Mercado Pago)' }, acao: 'pagamento do site com valor menor que o pedido' });
        return { resultado: `pedido do site ${pedidoId}: valor pago (${pay.transaction_amount}) menor que o total (${p.total}); não confirmado` };
      }
      const hoje = agoraLocal().data;
      const formaPaga = FORMA_MP[pay.payment_type_id] || (p.forma === 'parcelado' ? 'credito' : 'pix');
      const recebido = arred(pay.transaction_amount || p.total);
      const liquido = pay.transaction_details?.net_received_amount;
      const parcelas = +pay.installments || 1;
      const quem = { id: null, nome: 'Site (Mercado Pago)' };

      // Vale-presente: não vira venda (é adiantamento). Nasce o vale com código e a entrada no caixa.
      if (p.tipo === 'vale') {
        const v = await ctx.vales.ativarPedido(pedidoId, p, { formaPaga, recebido, liquido, quem });
        const cli = await store.obter('clientes', p.clienteId);
        if (cli?.prospect) await store.gravar('clientes', p.clienteId, (a) => ({ ...a, prospect: false }), { usuario: quem, acao: 'comprou vale-presente pelo site' });
        await store.gravar('pedidosSite', pedidoId, (a) => ({ ...a, status: 'pago', pagoEm: new Date().toISOString(), valeId: v.id, pagamentoMP: String(pay.id), formaPaga, parcelas }), { usuario: quem, acao: 'vale-presente do site pago' });
        return { resultado: `pedido do site ${pedidoId} pago: vale-presente ${v.id}`, valeId: v.id };
      }

      const vendaId = novoId();
      const resumo = [];
      for (const it of p.itens) {
        const pacoteId = novoId();
        await store.gravar('pacotes', pacoteId, () => ({
          clienteId: p.clienteId, vendaId, areas: it.areas, sessoes: it.sessoes, valor: it.valor, valorTabela: it.valorTabela ?? it.valor, vendedorId: '',
          validade: '', nome: it.nome, criadoEm: hoje, status: 'ativo', origem: 'site', ...(it.modeloId ? { modeloId: it.modeloId } : { avulso: true }), ...(it.comboId ? { comboId: it.comboId, comboNome: it.comboNome } : {}),
        }), { usuario: quem, acao: 'pacote vendido pelo site' });
        resumo.push({ pacoteId, nome: it.nome, valor: it.valor, valorTabela: it.valorTabela ?? it.valor, vendedorId: '', sessoes: it.sessoes });
      }
      const contas = store.config().contas || [];
      const contaId = (contas.find((c) => c.tipo === 'gateway') || contas.find((c) => c.tipo === 'banco') || contas[0])?.id || '';
      await store.gravar('vendas', vendaId, () => ({
        clienteId: p.clienteId, tipoVenda: 'nova', data: hoje, subtotal: p.subtotal ?? p.total, desconto: p.desconto || 0, total: p.total, ...(p.cupom ? { cupom: p.cupom.codigo } : {}), forma: formaPaga, canal: 'mercadopago',
        parcelas: 1, primeiroVenc: hoje, validade: '', obs: `Compra pelo site${parcelas > 1 ? ` (cartão em ${parcelas}x no Mercado Pago)` : ''}.${[...new Set(p.itens.map((i) => i.comboNome).filter(Boolean))].map((n) => ` Pacote promocional: ${n}.`).join('')}${p.itens.some((i) => +i.descontoProgressivo > 0) ? ' Com desconto progressivo (mais de um pacote).' : ''}`,
        status: 'ativa', contrato: { status: 'pendente' }, criadoEm: hoje, criadoPor: 'Site', origem: 'site', pedidoSiteId: pedidoId, itens: resumo, ...(p.campanha ? { campanha: p.campanha } : {}),
      }), { usuario: quem, acao: 'venda pelo site' });
      const pagId = novoId();
      await store.gravar('pagamentos', pagId, () => ({
        clienteId: p.clienteId, vendaId, pacoteId: '', agendamentoId: '', descricao: `Venda pelo site: ${resumo.map((x) => x.nome).join(' + ')}`, parcela: '',
        valor: p.total, vencimento: hoje, forma: formaPaga, formaPrevista: formaPaga, canal: 'mercadopago', status: 'validado', pagoEm: hoje, validadoEm: hoje, validadoPor: 'Mercado Pago (automático)', criadoEm: hoje, contaId,
        ...(Math.abs(recebido - p.total) > 0.01 ? { valorRecebidoGateway: recebido } : {}),
        ...(liquido != null ? { valorLiquido: arred(liquido), taxaGateway: arred(recebido - liquido) } : {}),
        baixaAutomatica: { provedor: 'mercadopago', em: new Date().toISOString(), cobrancaId: String(pay.id), origem },
      }), { usuario: quem, acao: 'pagamento pelo site' });

      // A reserva vira sessão confirmada do primeiro pacote. Se o prazo tinha vencido e o horário
      // foi liberado, tenta segurar de novo; se não der, a equipe combina outro horário.
      let semHorario = false; let reserva = p.reserva;
      if (reserva) {
        let ag = await store.obter('agendamentos', reserva.agendamentoId);
        if (!ag || ag.status === 'cancelado') {
          const livre = (await horariosDoDia(reserva.data, p.duracao)).find((x) => x.hora === reserva.hora);
          if (livre) {
            ag = { tipo: 'sessao', clienteId: p.clienteId, data: reserva.data, hora: reserva.hora, duracao: p.duracao, profissionalId: livre.profissionalId, salaId: livre.salaId, areas: p.areas, valor: null, origem: 'site', pedidoSiteId: pedidoId, criadoEm: new Date().toISOString() };
            reserva = { ...reserva, profissionalId: livre.profissionalId };
          } else { ag = null; semHorario = true; }
        }
        if (ag) {
          await store.gravar('agendamentos', reserva.agendamentoId, (a) => ({
            ...(a || ag), status: 'confirmado', pacoteId: resumo[0]?.pacoteId || '', obs: 'Agendado e pago pelo site.',
          }), { usuario: quem, acao: 'reserva do site paga' });
        }
      }
      if (p.cupom) await ctx.cupons.registrarUso(pedidoId, p, quem);
      // Lead do site da mesma pessoa (cadastro com cupom ou compra não concluída): fica como convertido.
      const t = soDig(p.tel).slice(-11);
      for (const l of (await listar('leads')).filter((x) => ORIGENS_SITE.includes(x.origem) && !['convertido', 'descartado'].includes(x.etapa) && (x.id === p.leadId || (t.length >= 10 && soDig(x.tel).slice(-11) === t)))) {
        await store.gravar('leads', l.id, (a) => ({ ...a, etapa: 'convertido', convertidoEm: hoje, clienteId: a.clienteId || p.clienteId, historico: [...(a.historico || []), { em: new Date().toISOString(), texto: 'Comprou pelo site (pagamento aprovado).' }] }), { usuario: quem, acao: 'lead convertido: comprou pelo site' });
      }
      const cli = await store.obter('clientes', p.clienteId);
      if (cli?.prospect) await store.gravar('clientes', p.clienteId, (a) => ({ ...a, prospect: false }), { usuario: quem, acao: 'comprou pelo site' });
      await store.gravar('pedidosSite', pedidoId, (a) => ({
        ...a, status: 'pago', pagoEm: new Date().toISOString(), vendaId, pagamentoMP: String(pay.id), formaPaga, parcelas, semHorario, reserva: semHorario ? null : reserva,
        ...(semHorario ? { horarioPerdido: p.reserva } : {}),
      }), { usuario: quem, acao: 'pedido do site pago' });
      return { resultado: `pedido do site ${pedidoId} pago: venda ${vendaId}`, vendaId };
    });
  }
  ctx.site.confirmar = confirmar;

  async function conferirPedido(pedidoId) {
    const p = await store.obter('pedidosSite', pedidoId);
    if (!p || p.status === 'pago' || p.status === 'cancelado') return;
    const api = await mp();
    const r = await api.buscarPorReferencia(`site:${pedidoId}`);
    const ok = (r.results || []).find((x) => x.status === 'approved');
    if (ok) await confirmar(pedidoId, ok, 'conferência');
    // Venceu sem conferência e agora o Mercado Pago respondeu que não houve pagamento: sai do Painel.
    else if (p.semConferencia) await store.gravar('pedidosSite', pedidoId, ({ semConferencia, ...a }) => a, { usuario: SISTEMA, acao: 'pedido do site conferido: sem pagamento' });
  }

  // Botão "Conferir" do Painel, para o pedido que venceu enquanto a conferência falhava (com login).
  app.post('/api/pedidos-site/:id/conferir', async (req, reply) => {
    if (!podeEscrever('pagamentos', papelDoUsuario(req.usuario, store.config()), store.config())) return reply.code(403).send({ erro: 'Seu perfil não pode conferir pagamentos.', codigo: 'permissao' });
    const { id } = req.params;
    if (!idValido(id) || !(await store.obter('pedidosSite', id))) return reply.code(404).send({ erro: 'Pedido não encontrado.' });
    try { await conferirPedido(id); } catch (e) {
      if (e instanceof ErroMP) return reply.code(502).send({ erro: e.message });
      throw e;
    }
    const p = await store.obter('pedidosSite', id);
    return { status: p.status, valorMenor: p.status !== 'pago' && !!p.divergencia };
  });

  // Prazo vencido sem pagamento: libera o horário e passa o contato para a equipe como lead.
  async function expirar(pedidoId, motivo = 'não pagou no prazo', semConferencia = false) {
    await umPorVez(async () => {
      const p = await store.obter('pedidosSite', pedidoId);
      if (!p || p.status !== 'aguardando') return;
      if (p.reserva?.agendamentoId) {
        const ag = await store.obter('agendamentos', p.reserva.agendamentoId);
        if (ag && ag.pedidoSiteId === pedidoId && ag.status === 'agendado') await store.apagar('agendamentos', p.reserva.agendamentoId, { usuario: SISTEMA });
      }
      // Também quando o pagamento deu erro ao abrir: é justamente quem teve problema e precisa de ajuda.
      const leadId = await leadDeAbandono({ ...p, etapaCompra: motivo === 'erro ao gerar o pagamento' ? 'deu erro ao abrir o pagamento' : `foi para o pagamento e ${motivo}` });
      await store.gravar('pedidosSite', pedidoId, (a) => ({ ...a, status: 'expirado', expiradoEm: new Date().toISOString(), motivo, leadId, ...(semConferencia ? { semConferencia } : {}) }), { usuario: SISTEMA, acao: 'pedido do site expirou' });
    });
  }

  async function rodadaPedidos() {
    const { rows } = await db.query("select id, data from docs where col = 'pedidosSite' and data->>'status' = 'aguardando' limit 200");
    const falhas = new Map();
    for (const r of rows) {
      try {
        // Se o Mercado Pago não responder, o prazo continua valendo (antes o erro pulava o pedido e ele nunca virava lead).
        // O pedido que vence assim fica marcado (semConferencia) para a equipe conferir se foi pago.
        try { if (await segredos.ler('mp_token')) await conferirPedido(r.id); } catch (e) { falhas.set(r.id, e); }
        const p = await store.obter('pedidosSite', r.id);
        // 10 minutos de folga depois do prazo (Pix pode demorar um pouco para confirmar).
        if (p?.status === 'aguardando' && new Date(p.expiraEm).getTime() + 10 * 60e3 < Date.now()) await expirar(r.id, undefined, falhas.has(r.id));
      } catch (e) { console.error('pedido do site', r.id, e?.message || e); }
    }
    await ctx.vigiaMP.fimDaRodada('site', falhas);
    try { await rodadaCarrinhos(); } catch { /* próxima rodada */ }
  }

  // Carrinho com contato que não virou pedido no prazo da reserva (+10 min) vira lead.
  async function rodadaCarrinhos() {
    const prazo = (Math.max(10, +conf().reservaMinutos || 30) + 10) * 60e3;
    const { rows } = await db.query("select id, data from docs where col = 'carrinhosSite' limit 2000");
    let pedidos = null;
    for (const { id, data: c } of rows) {
      const idade = Date.now() - new Date(c.atualizadoEm || c.criadoEm).getTime();
      if (idade > CARRINHO_DIAS * 864e5) { await store.apagar('carrinhosSite', id, { usuario: SISTEMA }); continue; }
      if (c.status !== 'aberto' || idade < prazo) continue;
      // Comprou em outra visita (mesmo WhatsApp) depois de montar este carrinho: não é abandono.
      pedidos ||= await listar('pedidosSite');
      const t = soDig(c.tel).slice(-11);
      const comprou = pedidos.some((p) => soDig(p.tel).slice(-11) === t && p.criadoEm >= c.criadoEm && p.status !== 'expirado');
      await umPorVez(async () => {
        const leadId = comprou ? null : await leadDeAbandono({ ...c, etapaCompra: 'parou antes de ir para o pagamento' });
        await store.gravar('carrinhosSite', id, (a) => ({ ...a, status: comprou ? 'comprou' : 'lead', ...(leadId ? { leadId } : {}) }), { usuario: SISTEMA, acao: comprou ? 'carrinho: comprou em outra visita' : 'carrinho virou lead' });
      });
    }
    // Lead do site (cadastro com cupom ou compra não concluída) sem ficha e sem conversão: apagado depois do prazo (política de privacidade).
    const limite = somarDias(agoraLocal().data, -LEAD_ABANDONO_DIAS);
    for (const l of await listar('leads')) {
      const desde = l.cadastroSiteEm && l.cadastroSiteEm.slice(0, 10) > (l.criadoEm || '') ? l.cadastroSiteEm.slice(0, 10) : l.criadoEm;
      if (!ORIGENS_SITE.includes(l.origem) || l.clienteId || l.etapa === 'convertido' || !desde || desde >= limite) continue;
      const cp = l.cupomSite?.id && await store.obter('cupons', l.cupomSite.id);
      if (cp && !(cp.usos || []).length) await store.apagar('cupons', l.cupomSite.id, { usuario: SISTEMA });
      await store.apagar('leads', l.id, { usuario: SISTEMA });
    }
  }
  ctx.site.rodada = rodadaPedidos;
  // Usados pelo robô do WhatsApp (mesmas regras do site).
  Object.assign(ctx.site, {
    horariosDoDia, duracaoDe, umPorVez, area, conf,
    catalogo: () => ({ areas: areasVisiveis(), pacotes: pacotesVisiveis() }),
  });
  if (cfg.dataDir !== 'memory://') {
    const t = setInterval(() => rodadaPedidos().catch((e) => console.error('pedidos do site', e?.message || e)), 3 * 60e3);
    t.unref?.();
    app.addHook('onClose', async () => clearInterval(t));
  }

  // ---------- Já sou cliente: marcar a próxima sessão do pacote ----------
  const sessoes = new Map(); // token -> { clienteId, expira }
  const falhasCpf = new Map(); // cpf -> { n, ate }
  const sessao = (tk) => {
    const x = sessoes.get(String(tk || ''));
    if (!x || x.expira < Date.now()) { sessoes.delete(String(tk || '')); return null; }
    return x;
  };

  async function resumoCliente(clienteId) {
    const [pacs, ags] = await Promise.all([listarPor('pacotes', 'clienteId', clienteId), listarPor('agendamentos', 'clienteId', clienteId)]);
    const meus = ags.filter((a) => a.clienteId === clienteId);
    const hoje = agoraLocal().data;
    const pacotes = pacs.filter((p) => p.clienteId === clienteId && p.status !== 'cancelado').map((p) => {
      const feitas = meus.filter((a) => a.pacoteId === p.id && a.status === 'realizado').length + (+p.jaRealizadas || 0) + Object.values(p.jaRealizadasArea || {}).reduce((t, n) => t + (+n || 0), 0);
      const marcadas = meus.filter((a) => a.pacoteId === p.id && ABERTO(a.status)).length;
      // Vitalício: sessões ilimitadas e sem validade (uma sessão marcada por vez).
      const total = p.vitalicio ? feitas + marcadas + 1 : (+p.sessoes || 0) + (+p.extras || 0);
      return { id: p.id, nome: p.nome, areas: (p.areas || []).map((id) => area(id)?.nome).filter(Boolean), feitas, total, vitalicio: !!p.vitalicio, disponiveis: p.vitalicio ? (marcadas ? 0 : 1) : Math.max(0, total - feitas - marcadas), duracao: duracaoDe(p.areas || []), vencido: !p.vitalicio && !!(p.validade && p.validade < hoje) };
    }).filter((p) => p.vitalicio || p.total - p.feitas > 0);
    const prof = (id) => (store.config().profissionais || []).find((x) => x.id === id)?.nome || '';
    const proximas = meus.filter((a) => a.data >= hoje && ABERTO(a.status)).sort((a, b) => (a.data + a.hora).localeCompare(b.data + b.hora))
      .map((a) => ({ data: a.data, hora: a.hora, areas: (a.areas || []).map((id) => area(id)?.nome).filter(Boolean).join(', '), profissional: prof(a.profissionalId), status: a.status }));
    return { pacotes, proximas };
  }
  ctx.site.resumoCliente = resumoCliente;
  ctx.site.agendarPacote = (o) => agendarPacote(o);

  app.post('/api/publico/site/cliente/entrar', limite(8), async (req, reply) => {
    if (conf().agendamentoOnline !== true) return semAgenda(reply);
    const cpf = soDig(req.body?.cpf); const nasc = String(req.body?.nasc || '');
    if (!cpfValido(cpf) || !DATA_OK.test(nasc)) return reply.code(400).send({ erro: 'Confira o CPF e a data de nascimento.' });
    // Trava por CPF (além do limite por IP): 5 datas erradas seguram aquele CPF por 15 minutos.
    const f = falhasCpf.get(cpf);
    if (f && f.ate > Date.now()) return reply.code(429).send({ erro: 'Muitas tentativas. Espere 15 minutos ou fale com a clínica pelo WhatsApp.' });
    const todas = await listar('clientes');
    const c = todas.find((x) => soDig(x.cpf) === cpf && x.nasc === nasc) || todas.find((x) => soDig(x.resp?.cpf) === cpf && x.nasc === nasc);
    if (!c) {
      const n = (f && f.ate === 0 ? f.n : 0) + 1;
      falhasCpf.set(cpf, n >= 5 ? { n: 0, ate: Date.now() + 15 * 60e3 } : { n, ate: 0 });
      if (falhasCpf.size > 20000) falhasCpf.clear();
      return reply.code(404).send({ erro: 'Não encontramos seu cadastro com esses dados. Fale com a clínica pelo WhatsApp.' });
    }
    falhasCpf.delete(cpf);
    const tk = token(24);
    sessoes.set(tk, { clienteId: c.id, expira: Date.now() + 30 * 60e3 });
    if (sessoes.size > 5000) for (const [k, v] of sessoes) if (v.expira < Date.now()) sessoes.delete(k);
    return { token: tk, nome: String(c.nome || '').split(' ')[0], ...(await resumoCliente(c.id)) };
  });

  // Marca uma sessão do pacote da cliente (site e robô do WhatsApp): confere dono, saldo, validade,
  // intervalo mínimo e se o horário está livre. Uma reserva por vez.
  async function agendarPacote({ clienteId, pacoteId, data, hora, obs = 'Agendado pela própria cliente no site.', origem = 'site', usuario = SISTEMA, ip = null, acao = 'agendamento pelo site' }) {
    if (!idValido(pacoteId) || !DATA_OK.test(data) || !HORA_OK.test(hora)) return { erro: 'Escolha o pacote, o dia e o horário.', codigo: 400 };
    return umPorVez(async () => {
      const p = await store.obter('pacotes', pacoteId);
      if (!p || p.clienteId !== clienteId || p.status === 'cancelado') return { erro: 'Pacote não encontrado.', codigo: 404 };
      // Contrato suspenso por inadimplência no cartão recorrente (cláusula 11.3): só a clínica agenda.
      if (p.vendaId) {
        const v = await store.obter('vendas', p.vendaId);
        if (v && situacaoInad({ id: p.vendaId, ...v }, await listarPor('pagamentos', 'vendaId', p.vendaId), agoraLocal().data, store.config()).suspensa) {
          return { erro: 'Para marcar esta sessão, fale com a clínica pelo WhatsApp.', codigo: 409 };
        }
      }
      const { pacotes } = await resumoCliente(clienteId);
      const info = pacotes.find((x) => x.id === pacoteId);
      if (!info || info.disponiveis <= 0) return { erro: 'Todas as sessões deste pacote já estão marcadas ou feitas.', codigo: 409 };
      if (info.vencido) return { erro: 'A validade deste pacote terminou. Fale com a clínica pelo WhatsApp.', codigo: 409 };
      // Intervalo mínimo entre sessões da mesma área (o laser precisa do intervalo para funcionar).
      const ags = (await listarPor('agendamentos', 'pacoteId', pacoteId)).filter((a) => a.pacoteId === pacoteId && OCUPA(a.status) && a.status !== 'cancelado');
      const minDias = Math.max(0, +conf().intervaloMinDias || 0);
      const perto = ags.find((a) => Math.abs((new Date(`${a.data}T12:00:00Z`) - new Date(`${data}T12:00:00Z`)) / 864e5) < minDias);
      if (perto) return { erro: `Entre uma sessão e outra do mesmo pacote é preciso esperar pelo menos ${minDias} dias. Você já tem sessão em ${perto.data.split('-').reverse().join('/')}.`, codigo: 409 };
      const livre = (await horariosDoDia(data, info.duracao)).find((x) => x.hora === hora);
      if (!livre) return { erro: 'Esse horário acabou de ser ocupado. Escolha outro.', codigo: 409 };
      const agId = novoId();
      await store.gravar('agendamentos', agId, () => ({
        tipo: 'sessao', clienteId, pacoteId, data, hora, duracao: info.duracao, status: 'agendado',
        profissionalId: livre.profissionalId, salaId: livre.salaId, areas: p.areas || [], valor: null,
        obs, origem, criadoEm: new Date().toISOString(),
      }), { usuario, ip, acao });
      return { ok: true, agendamentoId: agId, profissionalId: livre.profissionalId };
    });
  }

  app.post('/api/publico/site/cliente/agendar', limite(10), async (req, reply) => {
    if (conf().agendamentoOnline !== true) return semAgenda(reply);
    const ss = sessao(req.body?.token);
    if (!ss) return reply.code(401).send({ erro: 'Sua sessão terminou. Entre de novo com CPF e data de nascimento.' });
    const { pacoteId, data, hora } = req.body || {};
    const r = await agendarPacote({ clienteId: ss.clienteId, pacoteId, data, hora, ip: req.ip });
    if (r.erro) return reply.code(r.codigo || 400).send({ erro: r.erro });
    return { ok: true, ...(await resumoCliente(ss.clienteId)) };
  });

}
