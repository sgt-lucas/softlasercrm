// Quem pode ver e alterar o quê. As regras valem no servidor: esconder uma tela não basta.
// Perfis: admin (Administração), gerente, vendas, aplicadora. O perfil de cada login vem da
// função da pessoa em Configurações > Equipe e acesso; o dono (primeiro login) é sempre admin.

export const PAPEIS = ['admin', 'gerente', 'vendas', 'aplicadora'];

// Mesmo padrão do protótipo; a administração ajusta em Configurações > Equipe e acesso.
export const PERM_PADRAO = {
  gerente: { comercial: true, agenda: true, clientes: true, anamnese: true, pacotes: true, pagamentos: true, relacionamento: true, estoque: true, financeiro: true, relatorios: true, missoes: true, rh: true, config: false },
  vendas: { comercial: true, agenda: true, clientes: true, anamnese: false, pacotes: true, pagamentos: true, relacionamento: true, estoque: false, financeiro: false, relatorios: false, missoes: false, rh: false, config: false },
  aplicadora: { comercial: false, agenda: true, clientes: true, anamnese: true, pacotes: false, pagamentos: false, relacionamento: false, estoque: true, financeiro: false, relatorios: false, missoes: false, rh: false, config: false },
};

const TODOS = '*';
const SO_ADMIN = [];

// Para cada coleção: módulos que liberam leitura e escrita (basta ter um deles).
// Algumas coleções são lidas por todos porque a agenda e o painel dependem delas
// (ex.: a aplicadora precisa do saldo de sessões do pacote).
export const COLECOES = {
  config:        { ler: TODOS, escrever: ['config'] },
  clientes:      { ler: TODOS, escrever: ['clientes', 'agenda', 'comercial', 'pacotes'] },
  agendamentos:  { ler: TODOS, escrever: ['agenda', 'comercial'] },
  bloqueios:     { ler: TODOS, escrever: ['agenda'] },
  pacotes:       { ler: TODOS, escrever: ['pacotes', 'agenda'] },
  vendas:        { ler: TODOS, escrever: ['pacotes'] },
  produtos:      { ler: TODOS, escrever: ['estoque'] },
  movEstoque:    { ler: ['estoque', 'agenda'], escrever: ['estoque', 'agenda'] },
  pagamentos:    { ler: ['pagamentos', 'financeiro', 'pacotes'], escrever: ['pagamentos', 'financeiro', 'pacotes'] },
  leads:         { ler: ['comercial', 'pacotes', 'agenda'], escrever: ['comercial', 'pacotes', 'agenda'] },
  orcamentos:    { ler: ['comercial', 'pacotes'], escrever: ['comercial', 'pacotes'] },
  despesas:      { ler: ['financeiro'], escrever: ['financeiro'] },
  fechamentos:   { ler: ['financeiro', 'pagamentos'], escrever: ['financeiro', 'pagamentos'] },
  comissoes:     { ler: ['financeiro'], escrever: ['financeiro'] },
  fornecedores:  { ler: ['financeiro', 'estoque'], escrever: ['financeiro', 'estoque'] },
  exclusoes:     { ler: ['financeiro', 'config'], escrever: TODOS, soCriar: true },
  nps:           { ler: ['relacionamento', 'clientes'], escrever: ['relacionamento', 'clientes'] },
  campanhas:     { ler: ['relacionamento'], escrever: ['relacionamento'] },
  solicitacoes:  { ler: SO_ADMIN, escrever: SO_ADMIN },
  // Cupons do site: o comercial e os relatórios consultam; criar e alterar só pelas rotas de /api/cupons (administração e financeiro).
  cupons:        { ler: ['comercial', 'financeiro', 'relatorios'], escrever: SO_ADMIN, soServidor: true },
  // Promoções do site (desconto progressivo e pacotes promocionais): mesmas regras dos cupons, rotas de /api/promocoes.
  promocoes:     { ler: ['comercial', 'financeiro', 'relatorios'], escrever: SO_ADMIN, soServidor: true },
  // Vales-presente: quem vende e o financeiro consultam; criar, usar e cancelar só pelas rotas de /api/vales.
  valesPresente: { ler: ['pacotes', 'pagamentos', 'financeiro'], escrever: SO_ADMIN, soServidor: true },
  // Investimento em anúncios por mídia e mês (tela Anúncios x vendas): quem cuida do dinheiro.
  investimentosMidia: { ler: ['financeiro'], escrever: ['financeiro'] },
  pedidosSite:   { ler: ['comercial', 'pacotes', 'pagamentos'], escrever: ['pacotes'] },
  // Situação da conferência automática do Mercado Pago (server/vigiaMP.js): o Painel mostra quando está falhando.
  monitor:       { ler: ['pagamentos'], escrever: SO_ADMIN, soServidor: true },
  // Carrinhos com contato (compra começada no site): só o servidor usa; a equipe vê o lead que nasce deles.
  carrinhosSite: { ler: SO_ADMIN, escrever: SO_ADMIN, soServidor: true },
  // Pedidos das clientes pelo site (desistência, cancelamento, LGPD): só a administração (e quem tem Configurações).
  pedidosDireitos: { ler: ['config'], escrever: ['config'] },
  espera:        { ler: ['agenda', 'comercial'], escrever: ['agenda', 'comercial'] },
  // Fotos de antes e depois: dados sensíveis. As imagens só passam pelas rotas de /api/fotos.
  fotos:         { ler: ['anamnese'], escrever: [] },
  fotosArquivos: { ler: SO_ADMIN, escrever: SO_ADMIN },
  creditos:      { ler: ['pacotes', 'clientes', 'relacionamento'], escrever: ['pacotes', 'relacionamento'] },
  // Missões: cada pessoa vê só as dela (linha: true); quem tem o módulo "missoes" vê todas.
  // Toda gravação passa pelas rotas de /api/missoes, que conferem quem pode criar, despachar e conferir.
  missoes:       { ler: TODOS, escrever: SO_ADMIN, linha: true },
  rotinas:       { ler: ['missoes'], escrever: ['missoes'] },
  procedimentos: { ler: TODOS, escrever: ['missoes'] },
  conciliacao:   { ler: ['financeiro'], escrever: ['financeiro'] },
  // Arquivos da cliente: o conteúdo só passa pelas rotas de /api/arquivos; aqui ficam os dados (nome, pasta).
  arquivos:      { ler: ['clientes'], escrever: [] },
  arquivosDados: { ler: SO_ADMIN, escrever: SO_ADMIN },
  assinaturasSessao: { ler: SO_ADMIN, escrever: SO_ADMIN },
  // Receituário e declaração de comparecimento: prontuário (dados de saúde), só quem tem o módulo anamnese.
  prontuario:    { ler: ['anamnese'], escrever: ['anamnese'] },
  // Entradas que não são venda (aporte de sócio, empréstimo, rendimento).
  receitas:      { ler: ['financeiro'], escrever: ['financeiro'] },
  // Comunicados para a equipe: todos leem; quem cuida da gestão escreve. A leitura de cada pessoa fica à parte.
  comunicados:   { ler: TODOS, escrever: ['financeiro', 'config'] },
  comunicadosLidos: { ler: TODOS, escrever: TODOS, soCriar: true },
  // Conversas do WhatsApp: quem atende o comercial vê; toda gravação passa pelas rotas de /api/conversas.
  conversas:     { ler: ['comercial'], escrever: SO_ADMIN, soServidor: true },
  conversasArquivo: { ler: SO_ADMIN, escrever: SO_ADMIN, soServidor: true },
  roboUso:       { ler: SO_ADMIN, escrever: SO_ADMIN, soServidor: true },
  // Agentes de IA: gasto por agente, registro das chamadas e pedidos de aprovação. Só pelas rotas de /api/admin/agentes.
  iaUso:         { ler: SO_ADMIN, escrever: SO_ADMIN, soServidor: true },
  iaRegistro:    { ler: SO_ADMIN, escrever: SO_ADMIN, soServidor: true },
  iaAprovacoes:  { ler: SO_ADMIN, escrever: SO_ADMIN, soServidor: true },

  // ---------- Equipe (RH) ----------
  // Dados pessoais e de contrato de cada pessoa (CPF, endereço, salário): só quem tem o módulo "rh"
  // (administração e gerência). Antes ficavam nas configurações, que toda a equipe lê.
  rhFichas:      { ler: ['rh'], escrever: ['rh'] },
  rhConfig:      { ler: ['rh'], escrever: ['rh'] },
  // Férias, folgas, atestados e faltas: cada pessoa vê as suas; o RH vê todas. Gravação só pela rota
  // /api/rh/ausencias, que também bloqueia a agenda sem expor o motivo (atestado é dado de saúde).
  rhAusencias:   { ler: TODOS, escrever: SO_ADMIN, soServidor: true, linha: true, linhaTodos: 'rh' },
  rhCertificados: { ler: TODOS, escrever: ['rh'], linha: true, linhaTodos: 'rh' },
  // Exames ocupacionais (ASO): dado de saúde. Só a data, o tipo e "apto"; nada de diagnóstico.
  rhExames:      { ler: TODOS, escrever: ['rh'], linha: true, linhaTodos: 'rh' },
  // Avaliações e feedbacks: a pessoa vê os dela e dá ciência pela rota /api/rh/ciente.
  rhAvaliacoes:  { ler: TODOS, escrever: ['rh'], linha: true, linhaTodos: 'rh' },
  // Registro de jornada (controle interno, não é ponto eletrônico oficial): hora marcada pelo servidor.
  rhJornada:     { ler: TODOS, escrever: SO_ADMIN, soServidor: true, linha: true, linhaTodos: 'rh' },
  // Documentos da equipe e dos candidatos: dados aqui, conteúdo só pelas rotas de /api/rh/arquivos.
  rhDocs:        { ler: ['rh'], escrever: SO_ADMIN, soServidor: true },
  rhArquivosDados: { ler: SO_ADMIN, escrever: SO_ADMIN, soServidor: true },
  // Pesquisa de clima: todos veem as pesquisas; as respostas são anônimas e só saem somadas.
  rhClima:       { ler: TODOS, escrever: ['rh'] },
  rhClimaRespostas: { ler: SO_ADMIN, escrever: SO_ADMIN, soServidor: true },
  rhClimaQuem:   { ler: SO_ADMIN, escrever: SO_ADMIN, soServidor: true },
  rhVagas:       { ler: ['rh'], escrever: ['rh'] },
  rhCandidatos:  { ler: ['rh'], escrever: ['rh'] },

  // ---------- Contabilidade ----------
  // Alíquota, taxas, insumos, orçamento e e-mail do contador.
  contabConfig:  { ler: ['financeiro'], escrever: ['financeiro'] },
  // Meses fechados: só pelas rotas de /api/contab (fechar exige o financeiro; reabrir, a administração).
  contabMeses:   { ler: ['financeiro'], escrever: SO_ADMIN, soServidor: true },
  comprovantesDados: { ler: SO_ADMIN, escrever: SO_ADMIN, soServidor: true },
  // Relatórios dos agentes, perguntas que a base não respondeu, pautas do Instagram aprovadas e marcas das rotinas.
  iaRelatorios:  { ler: SO_ADMIN, escrever: SO_ADMIN, soServidor: true },
  iaPerguntas:   { ler: SO_ADMIN, escrever: SO_ADMIN, soServidor: true },
  iaConteudo:    { ler: SO_ADMIN, escrever: SO_ADMIN, soServidor: true },
  iaRotinas:     { ler: SO_ADMIN, escrever: SO_ADMIN, soServidor: true },
  // Rascunhos do agente de social media: só pelas rotas de /api/social (administração e gerência).
  socialPosts:   { ler: SO_ADMIN, escrever: SO_ADMIN, soServidor: true },
};

// Coleções com data de movimento: depois que o mês é fechado, nada com data dentro dele muda.
// (campo da data; comissões usam o mês do identificador "AAAA-MM_pessoa")
export const COLECOES_DO_MES = { pagamentos: 'pagoEm', despesas: 'pagoEm', receitas: 'data', comissoes: null };
export function mesesDoDoc(col, id, doc) {
  if (!(col in COLECOES_DO_MES) || !doc) return [];
  if (col === 'comissoes') return /^\d{4}-\d{2}_/.test(String(id)) ? [String(id).slice(0, 7)] : [];
  const v = doc[COLECOES_DO_MES[col]];
  return typeof v === 'string' && /^\d{4}-\d{2}/.test(v) ? [v.slice(0, 7)] : [];
}

// Documento visível para esta pessoa (coleções com linha: true).
export function veDoc(col, doc, usuario, papel, config) {
  if (!COLECOES[col]?.linha || !doc) return true;
  if (col === 'missoes' && doc.apagada) return false; // marca de missão automática apagada: ninguém vê
  if (papel === 'admin' || pode(papel, COLECOES[col].linhaTodos || 'missoes', config)) return true;
  return !!usuario && ((!!usuario.membro_id && doc.resp === usuario.membro_id) || doc.criadoPor === usuario.id);
}

// Dados de saúde (LGPD, art. 11): só quem tem o módulo "anamnese".
const CAMPOS_SAUDE = ['anamnese', 'medicamentos', 'obsAnamnese'];
const CONTRA = ['gestante', 'isotretinoina', 'cancer', 'epilepsia'];

export function permissoesEfetivas(config) {
  const p = (config && config.permissoes) || {};
  const out = {};
  for (const r of ['gerente', 'vendas', 'aplicadora']) out[r] = { ...PERM_PADRAO[r], ...(p[r] || {}) };
  return out;
}

export function membroDoUsuario(usuario, config) {
  if (!usuario || !usuario.membro_id) return null;
  return ((config && config.profissionais) || []).find((p) => p.id === usuario.membro_id) || null;
}

// Retorna o perfil efetivo ou null (sem acesso).
export function papelDoUsuario(usuario, config) {
  if (!usuario || usuario.ativo === false) return null;
  if (usuario.is_owner) return 'admin';
  const m = membroDoUsuario(usuario, config);
  if (!m || m.ativo === false) return null;
  const f = m.funcao || 'aplicadora';
  return PAPEIS.includes(f) ? f : null;
}

export function pode(papel, modulo, config) {
  if (papel === 'admin') return true;
  if (!papel) return false;
  return !!permissoesEfetivas(config)[papel]?.[modulo];
}

function confere(regra, papel, config) {
  if (papel === 'admin') return true;
  if (!papel) return false;
  if (regra === TODOS) return true;
  return regra.some((m) => pode(papel, m, config));
}

export const colecaoValida = (col) => Object.prototype.hasOwnProperty.call(COLECOES, col);
export const podeLer = (col, papel, config) => colecaoValida(col) && confere(COLECOES[col].ler, papel, config);
// soServidor: nem a administração grava pela API de dados (só as rotas próprias do servidor).
export const podeEscrever = (col, papel, config) => colecaoValida(col) && !COLECOES[col].soServidor && confere(COLECOES[col].escrever, papel, config);
export const soCriar = (col, papel) => papel !== 'admin' && !!COLECOES[col]?.soCriar;

// Ajusta o documento antes de enviar para quem está vendo.
export function mascarar(col, doc, papel, config) {
  if (col === 'config') return mascararConfig(doc, papel, config);
  if (col !== 'clientes' || !doc || pode(papel, 'anamnese', config)) return doc;
  const out = { ...doc };
  const a = doc.anamnese || {};
  for (const k of CAMPOS_SAUDE) delete out[k];
  // Sem mostrar o detalhe, avisa que existe contraindicação (a agenda e a venda alertam).
  if (CONTRA.some((k) => a[k])) out._contra = true;
  return out;
}

// Configurações: toda a equipe lê (agenda, catálogo, horários). Dados pessoais da equipe que ainda estejam
// nelas (antes da mudança para rhFichas) só vão para quem tem o módulo "rh".
export function mascararConfig(doc, papel, config) {
  if (!doc || !Array.isArray(doc.profissionais) || pode(papel, 'rh', config || doc)) return doc;
  if (!doc.profissionais.some((p) => p && p.dados)) return doc;
  return { ...doc, profissionais: doc.profissionais.map((p) => { if (!p || !p.dados) return p; const { dados, ...resto } = p; return resto; }) };
}

// Impede que quem não vê os dados de saúde os apague ou altere ao salvar o cadastro.
export function protegerEscrita(col, novo, antigo, papel, config, parcial) {
  const out = { ...novo };
  delete out._contra;
  if (col === 'clientes' && !pode(papel, 'anamnese', config)) {
    for (const k of Object.keys(out)) {
      const raiz = k.split('.')[0];
      if (CAMPOS_SAUDE.includes(raiz)) delete out[k];
    }
    if (!parcial && antigo) for (const k of CAMPOS_SAUDE) if (k in antigo) out[k] = antigo[k];
  }
  // Notificações e rescisão por inadimplência são prova: só as rotas de /api/vendas/:id/inadimplencia gravam
  // (a administração pode corrigir). Sem isso, alguém da equipe poderia inventar uma notificação com prazo vencido.
  if (col === 'vendas' && papel !== 'admin') {
    for (const k of Object.keys(out)) if (k.split('.')[0] === 'inadimplencia') delete out[k];
    if (!parcial && antigo && 'inadimplencia' in antigo) out.inadimplencia = antigo.inadimplencia;
  }
  return out;
}

// Quem não é administração pode editar as configurações (se tiver o módulo), mas não muda
// permissões nem a função/ativação das pessoas da equipe, para não aumentar o próprio acesso.
// Campos de config cuidados só por rotas próprias do servidor (ex.: nota fiscal): a tela de
// Configurações nunca os apaga nem altera ao salvar.
const CONFIG_DO_SERVIDOR = ['nfse', 'email', 'missoes', 'meta', 'mpPoint', 'robo', 'valePresente', 'regua', 'anuncios'];

export function protegerConfig(novo, antigo, papel) {
  const velho = antigo || {};
  const out = { ...novo };
  for (const k of CONFIG_DO_SERVIDOR) {
    if (velho[k] !== undefined) out[k] = velho[k]; else delete out[k];
  }
  // Dados pessoais da equipe moram em rhFichas (só RH lê); a tela de Configurações não grava mais aqui.
  if (Array.isArray(out.profissionais)) out.profissionais = out.profissionais.map((p) => { if (!p || typeof p !== 'object' || !('dados' in p)) return p; const { dados, ...resto } = p; return resto; });
  if (papel === 'admin') return out;
  out.permissoes = velho.permissoes;
  const antes = new Map((velho.profissionais || []).map((p) => [p.id, p]));
  out.profissionais = (novo.profissionais || []).map((p) => {
    const a = antes.get(p.id);
    if (a) return { ...p, funcao: a.funcao, ativo: a.ativo };
    return { ...p, funcao: p.funcao === 'admin' ? 'aplicadora' : p.funcao };
  });
  for (const a of velho.profissionais || []) if (!out.profissionais.some((p) => p.id === a.id)) out.profissionais.push(a);
  return out;
}
