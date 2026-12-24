// Migração dos dados do sistema antigo (planilhas Excel ou CSV exportadas de lá).
// Fluxo: ler o arquivo -> sugerir de qual coluna vem cada campo -> simular (nada é gravado) ->
// importar de verdade. Cada importação vira um "lote" que pode ser desfeito.
// O arquivo em si nunca é guardado: só os registros que entram no banco.
import crypto from 'node:crypto';
import * as XLSX from 'xlsx';
import { acharPessoa, acharVendedora, sugerirPessoa } from './nomesAntigos.js';

// ---------- normalização ----------
export const semAcento = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '');
export const norm = (t) => semAcento(t).toLowerCase().replace(/[^a-z0-9]/g, '');
export const digitos = (t) => String(t ?? '').replace(/\D/g, '');
const texto = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
const hash = (...p) => crypto.createHash('sha1').update(p.map((x) => String(x ?? '')).join('|')).digest('hex').slice(0, 16);

export function cpfValido(v) {
  const d = digitos(v);
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  for (const n of [9, 10]) {
    let s = 0;
    for (let i = 0; i < n; i++) s += +d[i] * (n + 1 - i);
    if (((s * 10) % 11) % 10 !== +d[n]) return false;
  }
  return true;
}
// CPF salvo como número no Excel perde os zeros da frente.
export function cpfLimpo(v) {
  let d = digitos(v);
  if (d.length >= 8 && d.length < 11) d = d.padStart(11, '0');
  return d;
}
const cpfFormatado = (d) => (d.length === 11 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}` : d);

// Telefone: tira 55 e zero da frente. Chave = DDD + 8 últimos dígitos (assim "9" a mais ou a menos não importa).
export function telLimpo(v) {
  let d = digitos(v);
  if ((d.length === 12 || d.length === 13) && d.startsWith('55')) d = d.slice(2);
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  if (d.length === 12 && d.startsWith('0')) d = d.slice(1);
  return d;
}
export const telChave = (v) => { const d = telLimpo(v); return d.length >= 10 ? d.slice(0, 2) + d.slice(-8) : ''; };
const telFormatado = (d) => (d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : d.length === 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : d);

const pad = (n) => String(n).padStart(2, '0');
export function dataISO(v) {
  if (v == null || v === '') return '';
  if (v instanceof Date && !isNaN(v)) return `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}`;
  if (typeof v === 'number' && v > 59 && v < 80000) return dataISO(new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 864e5));
  const s = texto(v);
  let m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/);
  if (m) {
    let a = +m[3];
    if (a < 100) a += a > 40 ? 1900 : 2000;
    const d = +m[1], me = +m[2];
    if (me < 1 || me > 12 || d < 1 || d > 31) return '';
    return `${a}-${pad(me)}-${pad(d)}`;
  }
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? m[0] : '';
}

export function dinheiro(v) {
  if (typeof v === 'number') return Math.round(v * 100) / 100;
  let s = texto(v).replace(/R\$|\s/gi, '');
  if (!s) return null;
  const neg = /^-|\(.*\)$/.test(s);
  s = s.replace(/[()-]/g, '');
  if (s.includes(',') && s.includes('.')) s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  const n = Number(s);
  if (!isFinite(n)) return null;
  return Math.round((neg ? -n : n) * 100) / 100;
}
const inteiro = (v) => { const n = parseInt(digitos(String(v ?? '').split(/[,.]/)[0]), 10); return isFinite(n) ? n : null; };
const emailOk = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);

const FORMAS = [
  ['recorrente', ['recorrente', 'assinatura', 'recorrencia']],
  ['pix', ['pix']],
  ['boleto', ['boleto', 'carne']],
  ['debito', ['debito']],
  ['credito', ['credito', 'cartao', 'visa', 'master', 'elo', 'amex', 'hiper']],
  ['dinheiro', ['dinheiro', 'especie']],
  ['pix', ['transferencia', 'ted', 'doc']],
];
export function formaPagamento(v) {
  const n = norm(v);
  if (!n) return '';
  for (const [k, al] of FORMAS) if (al.some((a) => n.includes(a))) return k;
  return '';
}
function statusParcela(v, pagoEm) {
  const n = norm(v);
  if (/cancel|estorn|excluid/.test(n)) return 'cancelado';
  if (/^(pago|paga|quitad|recebid|liquidad|baixad|confirmad|faturad)/.test(n) || n === 'sim') return 'pago';
  if (/abert|pendente|vencid|atras|aguard|avencer|inadimpl|naopag|agendad/.test(n)) return 'pendente';
  return pagoEm ? 'pago' : 'pendente';
}
const ETAPAS = [
  ['descartado', ['descart', 'perdid', 'semintere', 'desist', 'naoconvert']],
  ['convertido', ['convert', 'ganho', 'fechad', 'vendid', 'cliente']],
  ['andamento', ['ligar', 'naoatendeu', 'excluid', 'falta']],
  ['compareceu', ['compareceu', 'avaliacaorealizada']],
  ['confirmado', ['confirmad']],
  ['agendado', ['agendad', 'avaliacao']],
  ['andamento', ['atendimento', 'andamento', 'contato', 'negocia', 'retorno']],
  ['novo', ['novo', 'nova', 'aberto']],
];
const etapaLead = (v) => { const n = norm(v); if (!n) return 'novo'; for (const [k, al] of ETAPAS) if (al.some((a) => n.includes(a))) return k; return 'novo'; };
const genero = (v) => { const n = norm(v); if (!n) return ''; if (n.startsWith('f')) return 'Feminino'; if (n.startsWith('m')) return 'Masculino'; return texto(v); };

// Tags do cadastro escritas por extenso na planilha ("intercorrência, bloqueada").
const TAGS = [['intercorrencia', 'intercorr'], ['faltaResultado', 'faltaderesultado|faltaresultado|semresultado'], ['retida', 'retid'], ['transferencia', 'transfer'], ['bloqueada', 'bloque'], ['migradaRecorrente', 'migradarecorr|migradorecorr|recorrente']];
function tagsCliente(v) {
  const partes = String(v ?? '').split(/[,;|/]/).map(norm).filter(Boolean);
  const out = {};
  for (const [k, re] of TAGS) if (partes.some((p) => new RegExp(re).test(p))) out[k] = true;
  return out;
}

// ---------- campos de cada tipo de planilha ----------
// [chave, rótulo, apelidos de cabeçalho, obrigatório]
const C = (k, rotulo, apelidos, obrig = false) => ({ k, rotulo, apelidos: apelidos.map(norm), obrig });
const CLIENTE_REF = [
  C('clienteCodigo', 'Código da cliente', ['codigocliente', 'codigodacliente', 'codigodocliente', 'codcliente', 'idcliente', 'clientecodigo']),
  C('clienteNome', 'Nome da cliente', ['cliente', 'nomecliente', 'nomedocliente', 'nomedacliente', 'paciente', 'nome']),
  C('clienteCpf', 'CPF da cliente', ['cpf', 'cpfcliente', 'cpfdocliente', 'documento']),
  C('clienteTel', 'Celular da cliente', ['celular', 'telefone', 'whatsapp', 'fone', 'telefonecliente']),
];
export const TIPOS = {
  clientes: {
    nome: 'Clientes',
    campos: [
      C('codigo', 'Código no sistema antigo', ['codigo', 'cod', 'id', 'codigocliente', 'idcliente', 'matricula']),
      C('nome', 'Nome', ['nome', 'nomecompleto', 'cliente', 'nomecliente', 'paciente', 'nomeregistro'], true),
      C('nomeSocial', 'Nome social', ['nomesocial', 'apelido']),
      C('cpf', 'CPF', ['cpf', 'documento', 'cpfrne', 'cpfcnpj']),
      C('rg', 'RG', ['rg', 'identidade']),
      C('nasc', 'Nascimento', ['nascimento', 'datanascimento', 'datadenascimento', 'dtnascimento', 'aniversario', 'dtnasc']),
      C('genero', 'Gênero', ['genero', 'sexo']),
      C('tel', 'Celular / WhatsApp', ['celular', 'whatsapp', 'telefonecelular', 'cel', 'telefone', 'fone', 'telefone1']),
      C('telFixo', 'Telefone fixo', ['telefonefixo', 'fixo', 'telefoneresidencial', 'telefone2', 'telcomercial']),
      C('email', 'E-mail', ['email', 'emailpessoal']),
      C('instagram', 'Instagram', ['instagram', 'insta']),
      C('origem', 'Mídia (como conheceu)', ['midia', 'origem', 'comoconheceu', 'canal', 'fonte']),
      C('campanha', 'Campanha', ['campanha']),
      C('cep', 'CEP', ['cep']),
      C('logradouro', 'Endereço (rua)', ['logradouro', 'endereco', 'rua']),
      C('numero', 'Número', ['numero', 'num', 'nro']),
      C('complemento', 'Complemento', ['complemento']),
      C('bairro', 'Bairro', ['bairro']),
      C('cidade', 'Cidade', ['cidade', 'municipio']),
      C('uf', 'UF', ['uf', 'estado']),
      C('obs', 'Observações', ['observacao', 'observacoes', 'obs']),
      C('tags', 'Tags (intercorrência, bloqueada...)', ['tags', 'etiquetas', 'marcadores']),
      C('criadoEm', 'Cliente desde', ['datacadastro', 'cadastro', 'clientedesde', 'dtcadastro', 'criadoem', 'datadecadastro']),
    ],
  },
  equipe: {
    nome: 'Equipe (colaboradores)',
    campos: [
      C('nome', 'Nome', ['nome', 'colaborador', 'nomecolaborador', 'funcionario'], true),
      C('codigo', 'Código no sistema antigo', ['codigo', 'id', 'cod']),
      C('funcao', 'Função / cargo', ['funcao', 'cargo', 'perfil', 'tipo', 'tipocolaborador']),
      C('ativo', 'Ativo', ['ativo', 'situacao', 'status']),
      C('cpf', 'CPF', ['cpf']),
      C('tel', 'Celular', ['celular', 'telefone', 'whatsapp', 'fone']),
      C('email', 'E-mail', ['email', 'e-mail']),
      C('nasc', 'Data de nascimento', ['datanascimento', 'nascimento', 'datadenascimento']),
      C('admissao', 'Data de admissão', ['dataadmissao', 'admissao', 'datadeadmissao']),
      C('comissao', 'Comissão (%)', ['comissao', 'percentualcomissao', 'comissaopercentual']),
    ],
  },
  catalogo: {
    nome: 'Catálogo de áreas e pacotes',
    campos: [
      C('tipo', 'Tipo (Área ou Pacote)', ['tipo'], true),
      C('nome', 'Nome', ['nome', 'servico', 'pacote', 'pacoteservico', 'descricao'], true),
      C('codigo', 'Código no sistema antigo', ['codigo', 'id', 'cod']),
      C('areas', 'Áreas do pacote', ['areas', 'itens', 'servicos']),
      C('sessoes', 'Sessões', ['sessoes', 'quantidade', 'qtd']),
      C('preco', 'Preço (à vista)', ['preco', 'valor', 'precoavista', 'tabela1']),
      C('precoPrazo', 'Preço parcelado', ['precoparcelado', 'precoprazo', 'aprazo', 'tabela2']),
      C('duracao', 'Duração (min)', ['duracaomin', 'duracao', 'tempo', 'minutos']),
      C('ativo', 'Ativo', ['ativo', 'situacao', 'status']),
      C('categoria', 'Categoria', ['categoria']),
    ],
  },
  agenda: {
    nome: 'Agenda',
    campos: [
      C('inicio', 'Data e hora', ['datahorainicio', 'inicio', 'datahora', 'data', 'dataagendamento'], true),
      C('fim', 'Hora do fim', ['datahorafim', 'fim', 'termino']),
      ...CLIENTE_REF,
      C('servico', 'Área / serviço', ['servico', 'area', 'areas', 'procedimento', 'pacote']),
      C('status', 'Situação', ['status', 'situacao']),
      C('profissional', 'Aplicadora / agenda', ['agenda', 'agendanome', 'profissional', 'aplicadora', 'colaborador']),
      C('realizadoPor', 'Realizado por', ['realizadopor', 'colaboradorrealizado']),
      C('tipo', 'Tipo (sessão ou avaliação)', ['tipo', 'tipoagendamento']),
      C('codigoVenda', 'Código da venda', ['codigovenda', 'codvenda', 'idvenda', 'venda']),
      C('obs', 'Observações', ['observacao', 'observacoes', 'obs']),
    ],
  },
  leads: {
    nome: 'Leads',
    campos: [
      C('nome', 'Nome', ['nome', 'lead', 'nomelead', 'cliente', 'contato'], true),
      C('tel', 'Celular / WhatsApp', ['celular', 'whatsapp', 'telefone', 'fone']),
      C('email', 'E-mail', ['email']),
      C('origem', 'Mídia (origem)', ['midia', 'origem', 'canal', 'fonte', 'comoconheceu']),
      C('campanha', 'Campanha', ['campanha']),
      C('etapa', 'Situação / etapa', ['status', 'situacao', 'etapa', 'fase']),
      C('responsavel', 'Responsável', ['responsavel', 'consultor', 'consultora', 'vendedor', 'vendedora', 'atendente', 'cadastradopor']),
      C('interesse', 'Interesse', ['interesse', 'area', 'areas', 'servico']),
      C('criadoEm', 'Data do cadastro', ['data', 'datacadastro', 'cadastro', 'criadoem', 'dtcadastro']),
      C('proximoContato', 'Próximo contato', ['proximocontato', 'retorno', 'dataretorno']),
      C('obs', 'Observações', ['observacao', 'observacoes', 'obs']),
    ],
  },
  vendas: {
    nome: 'Vendas e pacotes',
    campos: [
      C('codigoVenda', 'Código da venda', ['codigovenda', 'codvenda', 'idvenda', 'venda', 'numerovenda', 'pedido', 'codigo', 'cod']),
      C('data', 'Data da venda', ['data', 'datavenda', 'datadavenda', 'dtvenda', 'emissao']),
      ...CLIENTE_REF,
      C('item', 'Pacote / serviço', ['item', 'pacote', 'servico', 'produto', 'descricao', 'procedimento', 'nomepacote'], true),
      C('areas', 'Áreas', ['areas', 'area', 'regiao', 'regioes']),
      C('sessoes', 'Sessões contratadas', ['sessoes', 'qtdsessoes', 'quantidade', 'qtd', 'totalsessoes', 'sessoescontratadas']),
      C('realizadas', 'Sessões já feitas', ['realizadas', 'sessoesrealizadas', 'feitas', 'utilizadas', 'consumidas', 'usadas']),
      C('valor', 'Valor do item', ['valoritem', 'valor', 'valortotal', 'preco', 'total', 'valorliquido']),
      C('desconto', 'Desconto', ['desconto']),
      C('forma', 'Forma de pagamento', ['formapagamento', 'forma', 'pagamento', 'meiopagamento', 'formadepagamento']),
      C('parcelas', 'Parcelas', ['parcelas', 'qtdparcelas', 'numparcelas']),
      C('vendedor', 'Vendedora', ['vendedor', 'vendedora', 'consultor', 'consultora', 'responsavel']),
      C('status', 'Situação da venda', ['status', 'situacao']),
      C('validade', 'Validade do pacote', ['validade', 'vencimentopacote', 'expiracao']),
      C('contratoAssinado', 'Contrato assinado?', ['contratoassinado', 'contrato', 'assinaturacontrato']),
      C('termoAssinado', 'Termo de ciência assinado?', ['termoassinado', 'termodeciencia', 'termociencia', 'termodecienciaassinado']),
      C('vitalicio', 'Pacote vitalício?', ['vitalicio', 'pacotevitalicio', 'vitalicia', 'ilimitado']),
    ],
  },
  receber: {
    nome: 'Contas a receber',
    campos: [
      C('codigo', 'Código da parcela', ['codigodaparcela', 'codigoparcela', 'idparcela', 'idtitulo', 'codigotitulo']),
      C('codigoVenda', 'Código da venda', ['codigovenda', 'codvenda', 'idvenda', 'venda', 'numerovenda', 'pedido']),
      ...CLIENTE_REF,
      C('descricao', 'Descrição', ['descricao', 'historico', 'referente', 'item', 'servico']),
      C('parcela', 'Parcela', ['parcela', 'nparcela', 'numparcela']),
      C('valor', 'Valor', ['valor', 'valorparcela', 'valororiginal', 'valorareceber', 'valortotal'], true),
      C('vencimento', 'Vencimento', ['vencimento', 'datavencimento', 'dtvencimento', 'datadevencimento']),
      C('pagoEm', 'Data do pagamento', ['pagamento', 'datapagamento', 'pagoem', 'dtpagamento', 'datarecebimento', 'recebidoem', 'databaixa', 'datadepagamento']),
      C('status', 'Situação', ['status', 'situacao']),
      C('forma', 'Forma de pagamento', ['formapagamento', 'forma', 'meiopagamento', 'formadepagamento', 'formarealizada', 'tipo']),
      C('formaPrevista', 'Forma prevista', ['formaprevista', 'formapagamentoprevista']),
      C('obs', 'Observações', ['observacao', 'observacoes', 'obs']),
    ],
  },
};

// ---------- leitura do arquivo ----------
function decodificarTexto(buf) {
  const utf8 = buf.toString('utf8');
  // Arquivos do Excel "CSV" brasileiro costumam vir em Latin-1: se o UTF-8 tem caracteres inválidos, usa Latin-1.
  return utf8.includes('�') ? buf.toString('latin1') : utf8;
}
export function lerCSV(txt) {
  txt = txt.replace(/^﻿/, '');
  const primeira = txt.split(/\r?\n/).find((l) => l.trim()) || '';
  const cont = (c) => primeira.split(c).length - 1;
  const sep = [';', '\t', ','].sort((a, b) => cont(b) - cont(a))[0];
  const linhas = [];
  let linha = [], cel = '', aspas = false;
  for (let i = 0; i < txt.length; i++) {
    const ch = txt[i];
    if (aspas) {
      if (ch === '"') { if (txt[i + 1] === '"') { cel += '"'; i++; } else aspas = false; } else cel += ch;
    } else if (ch === '"') aspas = true;
    else if (ch === sep) { linha.push(cel); cel = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && txt[i + 1] === '\n') i++;
      linha.push(cel); linhas.push(linha); linha = []; cel = '';
    } else cel += ch;
  }
  if (cel || linha.length) { linha.push(cel); linhas.push(linha); }
  return linhas;
}

// Devolve { planilhas: [nomes], linhas: [[...]] } da planilha escolhida (ou da primeira com dados).
export function lerArquivo(buf, nomeArquivo = '', planilha = '') {
  const ext = String(nomeArquivo).toLowerCase().split('.').pop();
  if (ext === 'csv' || ext === 'txt') return { planilhas: [], planilha: '', linhas: lerCSV(decodificarTexto(buf)) };
  let wb;
  try {
    wb = XLSX.read(buf, { type: 'buffer', cellDates: false, cellNF: true, cellText: false, dense: false });
  } catch {
    throw new Error('Não consegui abrir o arquivo. Salve como Excel (.xlsx) ou CSV e tente de novo.');
  }
  const nomes = wb.SheetNames || [];
  const usar = nomes.includes(planilha) ? planilha
    : nomes.find((n) => { const ws = wb.Sheets[n]; return ws && ws['!ref'] && XLSX.utils.decode_range(ws['!ref']).e.r > 0; }) || nomes[0];
  const ws = wb.Sheets[usar];
  if (!ws) return { planilhas: nomes, planilha: usar || '', linhas: [] };
  // Datas do Excel são números com formato de data: converte aqui para AAAA-MM-DD, sem fuso horário.
  for (const [ref, cel] of Object.entries(ws)) {
    if (ref[0] === '!' || !cel || cel.t !== 'n') continue;
    if (cel.z && XLSX.SSF.is_date(cel.z)) { cel.t = 's'; cel.v = dataISO(cel.v); delete cel.w; delete cel.z; }
  }
  const linhas = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '', blankrows: true });
  return { planilhas: nomes, planilha: usar, linhas };
}

// ---------- cabeçalho e mapeamento ----------
function pontuar(cabecalho, campo) {
  const h = norm(cabecalho);
  if (!h) return 0;
  if (campo.apelidos.includes(h)) return 10;
  let melhor = 0;
  for (const a of campo.apelidos) if (a.length >= 4 && (h.startsWith(a) || h.endsWith(a))) melhor = Math.max(melhor, 5);
  for (const a of campo.apelidos) if (a.length >= 5 && h.includes(a)) melhor = Math.max(melhor, 3);
  return melhor;
}
// O sistema antigo pode pôr título e filtros antes do cabeçalho: procura nas 20 primeiras linhas.
export function acharCabecalho(linhas, tipo) {
  const todos = tipo ? TIPOS[tipo].campos : Object.values(TIPOS).flatMap((t) => t.campos);
  let melhor = { i: 0, pts: -1 };
  for (let i = 0; i < Math.min(20, linhas.length); i++) {
    const cels = linhas[i].map(texto).filter(Boolean);
    if (cels.length < 2) continue;
    const pts = cels.reduce((s, c) => s + (todos.some((f) => pontuar(c, f) >= 5) ? 1 : 0), 0) + cels.length * 0.01;
    if (pts > melhor.pts) melhor = { i, pts };
  }
  return melhor.i;
}
export function sugerirMapa(cabecalhos, tipo) {
  const campos = TIPOS[tipo].campos;
  const mapa = {};
  const usadas = new Set();
  // Os pares com maior pontuação escolhem primeiro (ex.: "Código da venda" ganha de "Código").
  const pares = [];
  campos.forEach((f, fi) => cabecalhos.forEach((h, ci) => { const p = pontuar(h, f); if (p) pares.push({ p, fi, ci, k: f.k }); }));
  pares.sort((a, b) => b.p - a.p || a.fi - b.fi || a.ci - b.ci);
  for (const { k, ci } of pares) {
    if (mapa[k] != null || usadas.has(ci)) continue;
    mapa[k] = ci; usadas.add(ci);
  }
  return mapa;
}
export function sugerirTipo(cabecalhos) {
  const h = cabecalhos.map(norm).join(' ');
  if (/vencimento|parcela/.test(h) && /valor/.test(h)) return 'receber';
  if (/datahorainicio|agenda|horario/.test(h)) return 'agenda';
  if (/^tipo /.test(h) && /preco|valor/.test(h) && /sessoes|duracao/.test(h)) return 'catalogo';
  if (/admissao|cargo|colaborador/.test(h) && !/vencimento|pacote/.test(h)) return 'equipe';
  if (/pacote|sessoes|servico|item|vendedor/.test(h) && /valor|data/.test(h)) return 'vendas';
  if (/lead|etapa|funil|temperatura/.test(h)) return 'leads';
  return 'clientes';
}

// ---------- índices do que já existe no banco ----------
function indice() { return new Map(); }
function adicionar(m, k, v) { if (!k) return; if (!m.has(k)) m.set(k, v); }

// Cada tipo carrega só as coleções de que precisa (a agenda e as parcelas são enormes).
const BASE_DO_TIPO = {
  clientes: ['clientes', 'leads'], leads: ['clientes', 'leads'], catalogo: [], equipe: [],
  vendas: ['clientes', 'vendas', 'pacotes'], agenda: ['clientes', 'pacotes'], receber: ['clientes', 'vendas'],
};
// Coleções enormes (agenda, parcelas) não são carregadas inteiras: depois de uma primeira passada,
// busca no banco só os registros que esta planilha vai tocar.
const SOB_DEMANDA = { agenda: 'agendamentos', receber: 'pagamentos' };
const ABERTO_AG = ['agendado', 'confirmado', 'compareceu', 'andamento'];
async function completarBase(db, base, col, ids) {
  for (let i = 0; i < ids.length; i += 5000) {
    const { rows } = await db.query('select id, data from docs where col = $1 and id = any($2::text[])', [col, ids.slice(i, i + 5000)]);
    for (const r of rows) base[col].set(r.id, r.data);
  }
}
async function carregarBase(db, tipo) {
  const cols = ['config', ...(BASE_DO_TIPO[tipo] || ['clientes', 'leads', 'vendas', 'pacotes', 'pagamentos', 'agendamentos'])];
  const { rows } = await db.query('select col, id, data from docs where col = any($1::text[])', [cols]);
  const base = { clientes: new Map(), leads: new Map(), vendas: new Map(), pacotes: new Map(), pagamentos: new Map(), agendamentos: new Map(), config: {} };
  for (const r of rows) {
    if (r.col === 'config') { if (r.id === 'clinica') base.config = r.data || {}; continue; }
    base[r.col].set(r.id, r.data);
  }
  const ic = { cod: indice(), cpf: indice(), tel: indice(), nome: new Map() };
  for (const [id, c] of base.clientes) {
    adicionar(ic.cod, norm(c.codigoAntigo), id);
    adicionar(ic.cpf, cpfValido(c.cpf) ? cpfLimpo(c.cpf) : '', id);
    adicionar(ic.tel, telChave(c.tel), id);
    const n = norm(c.nome);
    if (n) ic.nome.set(n, ic.nome.has(n) ? null : id); // null = nome repetido, não dá para usar
  }
  base.ic = ic;
  const il = { tel: indice(), email: indice() };
  for (const [id, l] of base.leads) { adicionar(il.tel, telChave(l.tel), id); adicionar(il.email, String(l.email || '').toLowerCase(), id); }
  base.il = il;
  return base;
}

function acharCliente(base, r) {
  const ic = base.ic;
  const cod = norm(r.clienteCodigo), cpf = cpfLimpo(r.clienteCpf), tel = telChave(r.clienteTel), nome = norm(r.clienteNome);
  if (cod && ic.cod.get(cod)) return { id: ic.cod.get(cod), por: 'código' };
  if (cpfValido(cpf) && ic.cpf.get(cpf)) return { id: ic.cpf.get(cpf), por: 'CPF' };
  if (tel && ic.tel.get(tel)) return { id: ic.tel.get(tel), por: 'celular' };
  if (nome && ic.nome.get(nome)) return { id: ic.nome.get(nome), por: 'nome' };
  if (nome && ic.nome.has(nome)) return { ambiguo: true };
  return null;
}
function registrarClienteNoIndice(base, id, c) {
  base.clientes.set(id, c);
  adicionar(base.ic.cod, norm(c.codigoAntigo), id);
  adicionar(base.ic.cpf, cpfValido(c.cpf) ? cpfLimpo(c.cpf) : '', id);
  adicionar(base.ic.tel, telChave(c.tel), id);
  const n = norm(c.nome);
  if (n && !base.ic.nome.has(n)) base.ic.nome.set(n, id);
}

function acharAreas(cfg, ...textos) {
  // Cada nome antigo da área conta como mais um nome dela (catálogo padronizado em 09/12/2026).
  const areas = (cfg.areas || []).flatMap((a) => [a, ...(a.nomesAntigos || []).map((nome) => ({ ...a, nome }))]);
  const t = norm(textos.join(' '));
  if (!t) return [];
  // Áreas com nome maior primeiro: "Meia perna" antes de "Perna".
  const ord = [...areas].filter((a) => norm(a.nome)).sort((a, b) => norm(b.nome).length - norm(a.nome).length);
  const achadas = [];
  let resto = t;
  for (const a of ord) {
    const n = norm(a.nome);
    if (resto.includes(n)) { achadas.push(a.id); resto = resto.split(n).join('#'); }
  }
  // "Braços Inteiros - Feminino" no catálogo, mas "braços inteiros" na venda: tenta sem o gênero.
  if (!achadas.length) {
    const semGen = (x) => norm(String(x).replace(/\s*-\s*(feminino|masculino)\s*$/i, ''));
    for (const a of [...areas].filter((x) => semGen(x.nome)).sort((x, y) => semGen(y.nome).length - semGen(x.nome).length)) {
      const n = semGen(a.nome);
      if (n.length >= 4 && resto.includes(n)) { achadas.push(a.id); resto = resto.split(n).join('#'); }
    }
  }
  return [...new Set(achadas)];
}
// Modelo de pacote do catálogo com o mesmo nome do item vendido.
function acharModelo(cfg, nome) {
  const n = norm(nome);
  // Também pelo nome antigo (os nomes do catálogo foram padronizados em 09/12/2026).
  return n ? (cfg.pacotesModelo || []).find((m) => norm(m.nome) === n || (m.nomesAntigos || []).some((x) => norm(x) === n)) : null;
}
// Pessoa da equipe pelo nome completo (ou por um nome antigo já ligado a ela). Primeiro nome igual não basta:
// era assim que sessões e vendas antigas iam para quem trabalha hoje. O que não bate fica para a administração decidir.
const acharMembro = (cfg, nome) => acharPessoa(cfg.profissionais, nome);

// ---------- processamento ----------
// Monta os documentos a gravar. Nada é escrito aqui.
export function processar({ tipo, linhas, cab, mapa, opcoes = {}, base, lote, rotulos = null }) {
  const campos = TIPOS[tipo].campos;
  const pegar = (linha) => {
    const o = {};
    for (const f of campos) { const ci = mapa[f.k]; o[f.k] = ci == null || ci === '' ? '' : linha[ci] ?? ''; }
    return o;
  };
  const rel = { tipo, total: 0, novos: 0, juntados: 0, atualizados: 0, ignorados: 0, erros: [], avisos: [], amostra: [] };
  const escritas = []; // { col, id, data, antes }
  const porId = new Map();
  const escrever = (col, id, data, antes) => {
    const k = `${col}/${id}`;
    if (porId.has(k)) { porId.get(k).data = data; return; }
    const e = { col, id, data, antes: antes ?? null };
    porId.set(k, e); escritas.push(e);
  };
  const erro = (n, motivo, nome) => rel.erros.push({ linha: n, motivo, nome: nome || '' });
  const aviso = (n, motivo, nome) => rel.avisos.push({ linha: n, motivo, nome: nome || '' });
  const amostra = (n, acao, resumo) => { if (rel.amostra.length < 200) rel.amostra.push({ linha: n, acao, resumo }); };
  const hoje = new Date().toISOString().slice(0, 10);
  const marca = { lote, origem: 'sistema antigo' };
  const cfg = base.config;

  const dados = [];
  for (let i = cab + 1; i < linhas.length; i++) {
    const linha = linhas[i];
    if (!linha || !linha.some((x) => texto(x))) continue;
    const r = pegar(linha);
    // Linhas de total/rodapé do relatório.
    const primeira = texto(linha.find((x) => texto(x)));
    if (/^(total|totais|soma|subtotal)\b/i.test(semAcento(primeira)) && !texto(r.nome || r.clienteNome)) continue;
    dados.push({ n: rotulos ? rotulos[i] : i + 1, r });
  }
  rel.total = dados.length;

  if (tipo === 'clientes') {
    const vistos = new Map(); // chave -> id já processado neste arquivo
    for (const { n, r } of dados) {
      const nome = texto(r.nome);
      if (!nome) { erro(n, 'Sem nome'); continue; }
      const cpfD = cpfLimpo(r.cpf);
      const cpfOk = cpfValido(cpfD);
      if (cpfD && !cpfOk) aviso(n, `CPF inválido (${texto(r.cpf)}): a cliente entra sem CPF`, nome);
      const telD = telLimpo(r.tel);
      if (texto(r.tel) && telD.length < 10) aviso(n, `Celular incompleto (${texto(r.tel)}), sem DDD?`, nome);
      const email = texto(r.email).toLowerCase();
      if (email && !emailOk(email)) aviso(n, `E-mail inválido (${email})`, nome);
      const nasc = dataISO(r.nasc);
      if (texto(r.nasc) && !nasc) aviso(n, `Data de nascimento não reconhecida (${texto(r.nasc)})`, nome);
      const novo = {
        nome, nomeSocial: texto(r.nomeSocial), cpf: cpfOk ? cpfFormatado(cpfD) : '', rg: texto(r.rg), nasc,
        genero: genero(r.genero), tel: telD.length >= 10 ? telFormatado(telD) : texto(r.tel), telFixo: texto(r.telFixo),
        email: email && emailOk(email) ? email : '', instagram: texto(r.instagram).replace(/^@?/, r.instagram ? '@' : ''),
        origem: texto(r.origem), campanha: texto(r.campanha),
        end: { cep: digitos(r.cep).replace(/^(\d{5})(\d{3})$/, '$1-$2'), logradouro: texto(r.logradouro), numero: texto(r.numero), complemento: texto(r.complemento), bairro: texto(r.bairro), cidade: texto(r.cidade), uf: texto(r.uf).toUpperCase().slice(0, 2) },
        obs: texto(r.obs), codigoAntigo: texto(r.codigo), criadoEm: dataISO(r.criadoEm) || hoje, tags: tagsCliente(r.tags),
      };
      if (!Object.keys(novo.tags).length) delete novo.tags;
      if (!novo.instagram || novo.instagram === '@') novo.instagram = '';
      const chaves = [novo.codigoAntigo && 'c:' + norm(novo.codigoAntigo), cpfOk && 'p:' + cpfD, telChave(novo.tel) && 't:' + telChave(novo.tel)].filter(Boolean);
      const repetida = chaves.map((k) => vistos.get(k)).find(Boolean);
      const existente = repetida ? { id: repetida, por: 'linha anterior da planilha' } : acharCliente(base, { clienteCodigo: novo.codigoAntigo, clienteCpf: cpfOk ? cpfD : '', clienteTel: novo.tel });
      if (existente?.id) {
        // Já existe: só preenche o que está vazio, nunca apaga nem troca o que já tem.
        const atual = porId.get(`clientes/${existente.id}`)?.data || base.clientes.get(existente.id) || {};
        const junto = structuredClone(atual);
        const preenchidos = [];
        for (const [k, v] of Object.entries(novo)) {
          if (k === 'end') {
            junto.end = junto.end || {};
            for (const [ek, ev] of Object.entries(v)) if (ev && !junto.end[ek]) { junto.end[ek] = ev; preenchidos.push(ek); }
          } else if (k === 'tags') {
            junto.tags = junto.tags || {};
            for (const [tk, tv] of Object.entries(v)) if (tv && !junto.tags[tk]) { junto.tags[tk] = true; preenchidos.push('tag ' + tk); }
          } else if (k === 'criadoEm') {
            if (v && (!junto.criadoEm || v < junto.criadoEm)) junto.criadoEm = v;
          } else if (v && !junto[k]) { junto[k] = v; preenchidos.push(k); }
        }
        if (!junto.migracao) junto.migracao = marca;
        if (repetida) { rel.ignorados++; aviso(n, 'Repetida na planilha (mesmo código, CPF ou celular): juntada à linha anterior', nome); }
        else if (preenchidos.length) { rel.juntados++; amostra(n, 'juntar', `${nome}: já cadastrada (achada pelo ${existente.por}); completa ${preenchidos.join(', ')}`); }
        else { rel.ignorados++; amostra(n, 'igual', `${nome}: já cadastrada (achada pelo ${existente.por}), nada novo`); }
        if (preenchidos.length || repetida) escrever('clientes', existente.id, junto, base.clientes.get(existente.id) || null);
        for (const k of chaves) vistos.set(k, existente.id);
        continue;
      }
      const id = 'mig-c-' + hash(novo.codigoAntigo ? 'c' + norm(novo.codigoAntigo) : cpfOk ? 'p' + cpfD : telChave(novo.tel) ? 't' + telChave(novo.tel) : 'n' + norm(nome) + nasc + n);
      const doc = { ...novo, importado: true, migracao: marca };
      for (const k of Object.keys(doc)) if (doc[k] === '') delete doc[k];
      escrever('clientes', id, doc, base.clientes.get(id) || null);
      registrarClienteNoIndice(base, id, doc);
      for (const k of chaves) vistos.set(k, id);
      rel.novos++;
      amostra(n, 'novo', `${nome}${novo.tel ? ' · ' + novo.tel : ''}${novo.cpf ? ' · CPF ' + novo.cpf : ''}`);
      if (!novo.tel && !novo.cpf) aviso(n, 'Sem CPF e sem celular: não dá para conferir se é repetida', nome);
    }
  }

  if (tipo === 'leads') {
    for (const { n, r } of dados) {
      const nome = texto(r.nome);
      if (!nome) { erro(n, 'Sem nome'); continue; }
      const telD = telLimpo(r.tel);
      const email = texto(r.email).toLowerCase();
      const existe = (telChave(telD) && base.il.tel.get(telChave(telD))) || (email && base.il.email.get(email));
      if (existe && !String(existe).startsWith('mig-l-')) { rel.ignorados++; amostra(n, 'igual', `${nome}: lead já cadastrado`); continue; }
      const etapa = etapaLead(r.etapa);
      const responsavelId = acharMembro(cfg, r.responsavel) || sugerirPessoa(cfg.profissionais, r.responsavel);
      if (texto(r.responsavel) && !responsavelId) aviso(n, `Responsável "${texto(r.responsavel)}" não está na equipe: lead fica sem responsável`, nome);
      const doc = {
        nome, tel: telD.length >= 10 ? telFormatado(telD) : texto(r.tel), email: emailOk(email) ? email : '', origem: texto(r.origem), campanha: texto(r.campanha),
        etapa, responsavelId, interesse: [], obs: [texto(r.interesse) && `Interesse: ${texto(r.interesse)}`, texto(r.obs), texto(r.etapa) && `Situação no sistema antigo: ${texto(r.etapa)}`].filter(Boolean).join('\n'),
        criadoEm: dataISO(r.criadoEm) || hoje, proximoContato: dataISO(r.proximoContato) || '', historico: [{ em: new Date().toISOString(), texto: 'Importado do sistema antigo' }],
        importado: true, migracao: marca,
      };
      const c = acharCliente(base, { clienteTel: doc.tel, clienteNome: '' });
      if (c?.id) { doc.clienteId = c.id; if (etapa !== 'descartado') doc.etapa = 'convertido'; }
      const id = 'mig-l-' + hash(telChave(telD) || email || norm(nome) + doc.criadoEm);
      if (base.leads.has(id)) rel.atualizados++; else rel.novos++;
      escrever('leads', id, doc, base.leads.get(id) || null);
      adicionar(base.il.tel, telChave(telD), id); adicionar(base.il.email, email, id);
      amostra(n, base.leads.has(id) ? 'atualizar' : 'novo', `${nome}${doc.tel ? ' · ' + doc.tel : ''} · ${etapa}`);
    }
  }

  if (tipo === 'equipe') {
    // Grava na equipe das configurações. Quem já existe (mesmo nome) só ganha os dados que faltam.
    const nova = structuredClone(cfg);
    nova.profissionais = Array.isArray(nova.profissionais) ? nova.profissionais : [];
    const inativo = (v) => /^(nao|n|inativ|false|0|deslig|demit|bloq)/.test(norm(v));
    const funcaoDe = (v) => {
      const t = norm(v);
      if (/agenda|encaixe|sala|equipament|aparelho/.test(t)) return 'agenda';
      if (/aplic|estetic|biomed|enferm|tecnic|terapeut|laser|fisio|depil|profission|injet/.test(t)) return 'aplicadora';
      if (/gerent|gestor|coorden|supervis|franquead|socio|dono|diretor/.test(t)) return 'gerente';
      if (/admin|financ|recep|secret|atend|backoffice|rh/.test(t)) return 'admin';
      return 'vendas';
    };
    const cores = ['#0D7A72', '#C23E69', '#2A64A8', '#A86B12', '#6B4FB8'];
    const vistos = new Set();
    for (const { n, r } of dados) {
      const nome = texto(r.nome).replace(/\s+/g, ' ');
      if (!nome) { erro(n, 'Sem nome'); continue; }
      if (vistos.has(norm(nome))) { rel.ignorados++; aviso(n, 'Repetida na planilha', nome); continue; }
      vistos.add(norm(nome));
      const dados0 = { cpf: cpfValido(cpfLimpo(r.cpf)) ? cpfFormatado(cpfLimpo(r.cpf)) : '', tel: telLimpo(r.tel).length >= 10 ? telFormatado(telLimpo(r.tel)) : '', email: texto(r.email), nasc: dataISO(r.nasc) || '', admissao: dataISO(r.admissao) || '' };
      const atual = nova.profissionais.find((p) => norm(p.nome) === norm(nome));
      if (atual) {
        const muda = [];
        atual.dados = atual.dados || {};
        for (const [k, v] of Object.entries(dados0)) if (v && !atual.dados[k]) { atual.dados[k] = v; muda.push(k); }
        if (texto(r.codigo) && !atual.codigoAntigo) { atual.codigoAntigo = texto(r.codigo); muda.push('código'); }
        if (muda.length) { rel.atualizados++; amostra(n, 'atualizar', `${nome}: completa ${muda.join(', ')}`); } else { rel.ignorados++; amostra(n, 'igual', `${nome}: já está na equipe`); }
        continue;
      }
      const ativo = texto(r.ativo) ? !inativo(r.ativo) : true;
      const funcao = funcaoDe(r.funcao);
      const com = dinheiro(r.comissao);
      const membro = { id: 'mig-m-' + hash(norm(nome)), nome, funcao, ativo, cor: cores[nova.profissionais.length % cores.length], comissao: com != null && com > 0 && com <= 100 ? com : null, codigoAntigo: texto(r.codigo), cargoAntigo: texto(r.funcao), userId: '' };
      const dd = Object.fromEntries(Object.entries(dados0).filter(([, v]) => v));
      if (Object.keys(dd).length) membro.dados = dd;
      nova.profissionais.push(membro);
      rel.novos++; amostra(n, 'novo', `${nome} · ${funcao}${texto(r.funcao) ? ' (' + texto(r.funcao) + ')' : ''}${ativo ? '' : ' · inativa'}`);
    }
    if (rel.novos || rel.atualizados) escrever('config', 'clinica', nova, cfg && Object.keys(cfg).length ? cfg : null);
  }

  if (tipo === 'catalogo') {
    // Grava no catálogo das configurações: áreas primeiro (os pacotes apontam para elas).
    const nova = structuredClone(cfg);
    nova.areas = Array.isArray(nova.areas) ? nova.areas : [];
    nova.pacotesModelo = Array.isArray(nova.pacotesModelo) ? nova.pacotesModelo : [];
    const inativo = (v) => /^(nao|n|inativ|false|0)/.test(norm(v));
    const duracaoMin = (v) => { const t = texto(v); const m = t.match(/^(\d{1,2}):(\d{2})/); if (m) return +m[1] * 60 + +m[2]; const n = inteiro(t); return n || null; };
    const linhasA = dados.filter((d) => /^area|^servic/.test(norm(d.r.tipo)));
    const linhasP = dados.filter((d) => /^pacot/.test(norm(d.r.tipo)));
    for (const d of dados) if (!linhasA.includes(d) && !linhasP.includes(d)) erro(d.n, `Tipo "${texto(d.r.tipo)}" não reconhecido: use Área ou Pacote`, texto(d.r.nome));
    const vistasA = new Set();
    // Ativas e com preço primeiro: entre nomes repetidos, fica a versão em uso.
    linhasA.sort((x, y) => (inativo(x.r.ativo) - inativo(y.r.ativo)) || ((dinheiro(y.r.preco) || 0) - (dinheiro(x.r.preco) || 0)));
    for (const { n, r } of linhasA) {
      const nome = texto(r.nome);
      if (!nome) { erro(n, 'Sem nome'); continue; }
      if (inativo(r.ativo)) { rel.ignorados++; amostra(n, 'igual', `${nome}: inativa no sistema antigo, não entra`); continue; }
      if (/^avaliac/.test(norm(nome))) { rel.ignorados++; amostra(n, 'igual', `${nome}: avaliação não é área do catálogo`); continue; }
      if (vistasA.has(norm(nome))) { rel.ignorados++; aviso(n, 'Área repetida na planilha: ficou a primeira ativa com preço', nome); continue; }
      vistasA.add(norm(nome));
      const preco = dinheiro(r.preco); const dur = duracaoMin(r.duracao);
      const atual = nova.areas.find((a) => norm(a.nome) === norm(nome) || (a.nomesAntigos || []).some((x) => norm(x) === norm(nome)));
      if (atual) {
        const muda = [];
        if (preco != null && preco !== +atual.preco) { atual.preco = preco; muda.push('preço'); }
        if (dur && dur !== +atual.duracao) { atual.duracao = dur; muda.push('duração'); }
        if (texto(r.codigo) && !atual.codigoAntigo) atual.codigoAntigo = texto(r.codigo);
        if (muda.length) { rel.atualizados++; amostra(n, 'atualizar', `Área ${nome}: atualiza ${muda.join(' e ')}`); } else { rel.ignorados++; amostra(n, 'igual', `Área ${nome}: já existe igual`); }
      } else {
        nova.areas.push({ id: 'mig-ar-' + hash(norm(nome)), nome, preco: preco ?? 0, duracao: dur || 15, codigoAntigo: texto(r.codigo), categoria: texto(r.categoria) });
        rel.novos++; amostra(n, 'novo', `Área ${nome} · R$ ${(preco ?? 0).toFixed(2).replace('.', ',')} · ${dur || 15} min`);
      }
    }
    const vistasP = new Set();
    for (const { n, r } of linhasP) {
      const nome = texto(r.nome);
      if (!nome) { erro(n, 'Sem nome'); continue; }
      if (inativo(r.ativo)) { rel.ignorados++; amostra(n, 'igual', `${nome}: inativo no sistema antigo, não entra`); continue; }
      if (vistasP.has(norm(nome))) { rel.ignorados++; aviso(n, 'Pacote repetido na planilha', nome); continue; }
      vistasP.add(norm(nome));
      const nomesAreas = texto(r.areas).split(/\s*\+\s*|\s*,\s*|\s*;\s*/).filter(Boolean);
      const areas = []; const faltam = [];
      for (const na of nomesAreas) { const a = nova.areas.find((x) => norm(x.nome) === norm(na) || (x.nomesAntigos || []).some((y) => norm(y) === norm(na))); if (a) areas.push(a.id); else faltam.push(na); }
      if (!nomesAreas.length) { const ach = acharAreas(nova, nome); areas.push(...ach); }
      if (faltam.length) aviso(n, `Área(s) não encontrada(s) no catálogo: ${faltam.join(', ')}`, nome);
      if (!areas.length) aviso(n, 'Pacote sem área: escolha as áreas dele em Configurações → Catálogo', nome);
      const sessoes = inteiro(r.sessoes) || (semAcento(nome).match(/(\d+)\s*sess/i) ? +semAcento(nome).match(/(\d+)\s*sess/i)[1] : 1);
      const preco = dinheiro(r.preco) ?? 0; const prazo = dinheiro(r.precoPrazo);
      const modelo = { nome, areas: [...new Set(areas)], sessoes, precoVista: preco, precoPrazo: prazo != null && prazo >= preco * 0.5 ? prazo : preco, codigoAntigo: texto(r.codigo) };
      if (prazo != null && prazo < preco * 0.5) aviso(n, `Preço parcelado (${prazo}) muito menor que o à vista (${preco}): usei o à vista para os dois`, nome);
      const atual = nova.pacotesModelo.find((m) => norm(m.nome) === norm(nome) || (m.nomesAntigos || []).some((x) => norm(x) === norm(nome)));
      if (atual) { Object.assign(atual, { ...modelo, nome: atual.nome }); rel.atualizados++; amostra(n, 'atualizar', `Pacote ${nome}: atualizado`); }
      else { nova.pacotesModelo.push({ id: 'mig-pm-' + hash(norm(nome)), ...modelo }); rel.novos++; amostra(n, 'novo', `Pacote ${nome} · ${sessoes} sessões · R$ ${preco.toFixed(2).replace('.', ',')}`); }
    }
    if (rel.novos || rel.atualizados) escrever('config', 'clinica', nova, cfg && Object.keys(cfg).length ? cfg : null);
  }

  if (tipo === 'vendas' || tipo === 'receber' || tipo === 'agenda') {
    const resolverCliente = (n, r) => {
      const ref = { clienteCodigo: texto(r.clienteCodigo), clienteCpf: texto(r.clienteCpf), clienteTel: texto(r.clienteTel), clienteNome: texto(r.clienteNome) };
      const c = acharCliente(base, ref);
      if (c?.id) return c.id;
      const nome = ref.clienteNome || '(sem nome)';
      if (c?.ambiguo) { erro(n, `Há mais de uma cliente com o nome "${nome}" e a linha não tem CPF nem celular`, nome); return null; }
      if (!opcoes.criarClientes) { erro(n, 'Cliente não encontrada. Importe a planilha de clientes antes, ou marque "cadastrar clientes que faltam"', nome); return null; }
      if (!ref.clienteNome) { erro(n, 'Sem nome da cliente', ''); return null; }
      const cpfD = cpfLimpo(ref.clienteCpf); const telD = telLimpo(ref.clienteTel);
      const doc = { nome: ref.clienteNome, cpf: cpfValido(cpfD) ? cpfFormatado(cpfD) : '', tel: telD.length >= 10 ? telFormatado(telD) : '', codigoAntigo: ref.clienteCodigo, criadoEm: hoje, importado: true, migracao: marca };
      for (const k of Object.keys(doc)) if (doc[k] === '') delete doc[k];
      const id = 'mig-c-' + hash(ref.clienteCodigo ? 'c' + norm(ref.clienteCodigo) : cpfValido(cpfD) ? 'p' + cpfD : telChave(telD) ? 't' + telChave(telD) : 'n' + norm(ref.clienteNome));
      escrever('clientes', id, doc, base.clientes.get(id) || null);
      registrarClienteNoIndice(base, id, doc);
      aviso(n, 'Cliente cadastrada só com os dados desta linha (complete depois na ficha)', nome);
      return id;
    };

    if (tipo === 'vendas') {
      // Agrupa as linhas pelo código da venda: uma venda pode ter vários itens.
      const grupos = new Map();
      for (const d of dados) {
        const k = texto(d.r.codigoVenda) ? 'v' + norm(d.r.codigoVenda) : 'l' + d.n + norm(d.r.clienteNome) + texto(d.r.data);
        if (!grupos.has(k)) grupos.set(k, []);
        grupos.get(k).push(d);
      }
      for (const [k, itens] of grupos) {
        const { n, r } = itens[0];
        const nomeCli = texto(r.clienteNome);
        const clienteId = resolverCliente(n, r);
        if (!clienteId) continue;
        const data = dataISO(r.data);
        if (texto(r.data) && !data) aviso(n, `Data da venda não reconhecida (${texto(r.data)})`, nomeCli);
        const cancelada = /cancel|estorn/.test(norm(r.status));
        const vid = 'mig-v-' + hash(k);
        const resumo = [];
        let subtotal = 0;
        // Venda sem pacote (ex.: cancelada antes de ter itens): entra só a venda, com o valor total, para as parcelas se ligarem a ela.
        const comItem = itens.filter(({ r: ri }) => texto(ri.item) || texto(ri.areas) || inteiro(ri.sessoes));
        if (!comItem.length) subtotal = dinheiro(r.valor) ?? 0;
        comItem.forEach(({ n: ni, r: ri }, idx) => {
          const nome = texto(ri.item) || texto(ri.areas) || 'Pacote do sistema antigo';
          const modelo = acharModelo(cfg, ri.item);
          const areas = modelo?.areas?.length ? [...modelo.areas] : acharAreas(cfg, ri.areas, ri.item);
          if (!areas.length) aviso(ni, `Nenhuma área do catálogo reconhecida em "${[texto(ri.item), texto(ri.areas)].filter(Boolean).join(' / ')}": escolha as áreas no pacote antes de agendar`, nomeCli);
          let sessoes = inteiro(ri.sessoes);
          if (!sessoes) { const m = semAcento(nome).match(/(\d+)\s*sess/i); sessoes = m ? +m[1] : 1; }
          let feitas = inteiro(ri.realizadas) || 0;
          if (feitas > sessoes) { aviso(ni, `Sessões feitas (${feitas}) maior que contratadas (${sessoes}): ajustado para ${sessoes}`, nomeCli); feitas = sessoes; }
          const valor = dinheiro(ri.valor) ?? 0;
          if (texto(ri.valor) && dinheiro(ri.valor) == null) aviso(ni, `Valor não reconhecido (${texto(ri.valor)})`, nomeCli);
          subtotal += valor;
          const pid = `mig-p-${hash(k, idx)}`;
          const antes = base.pacotes.get(pid) || null;
          // Vitalício: pelo catálogo, pela coluna "vitalício" ou pelo nome do pacote no sistema antigo.
          const simV = texto(ri.vitalicio) && /^(sim|s|true|1|vitalic)/.test(norm(ri.vitalicio));
          const vitalicio = !!(modelo?.vitalicio || simV || /vitalic/.test(norm(nome)) || antes?.vitalicio);
          const pk = {
            clienteId, vendaId: vid, nome, areas, sessoes, jaRealizadas: feitas, valor, valorTabela: valor, vendedorId: acharVendedora(cfg.profissionais, ri.vendedor),
            validade: vitalicio ? '' : dataISO(ri.validade), criadoEm: data || hoje, status: cancelada ? 'cancelado' : 'ativo', importado: true, migracao: marca,
          };
          if (vitalicio) pk.vitalicio = true;
          // Nome que não bate com ninguém: fica guardado para a administração decidir, e quem já estava não sai.
          if (texto(ri.vendedor)) pk.vendedorAntigo = texto(ri.vendedor);
          if (!pk.vendedorId && antes?.vendedorId) pk.vendedorId = antes.vendedorId;
          // Reimportar não apaga o que a equipe já ajustou à mão no pacote (sessões por área do vitalício).
          if (antes?.jaRealizadasArea) pk.jaRealizadasArea = antes.jaRealizadasArea;
          if (modelo) pk.modeloId = modelo.id;
          if (!areas.length && antes?.areas?.length) pk.areas = antes.areas; // escolhidas à mão no sistema novo
          else if (!areas.length) pk.areasTexto = [texto(ri.item), texto(ri.areas)].filter(Boolean).join(' / ');
          const pfinal = antes ? { ...antes, ...pk } : pk;
          if (pfinal.areas.length) delete pfinal.areasTexto;
          escrever('pacotes', pid, pfinal, antes);
          resumo.push({ pacoteId: pid, nome, valor, valorTabela: valor, vendedorId: pk.vendedorId, sessoes });
        });
        if (texto(r.vendedor) && !acharVendedora(cfg.profissionais, r.vendedor)) aviso(n, `Vendedora "${texto(r.vendedor)}" não está na equipe: diga de quem é o nome em "Nomes do sistema antigo", nesta página`, nomeCli);
        const desconto = Math.max(0, dinheiro(r.desconto) || 0);
        // Contrato: se a planilha diz que falta assinar (contrato ou termo), a venda fica nas pendências.
        const nao = (v) => texto(v) && /^(nao|n|false|0|pendente|sem)/.test(norm(v));
        const faltaContrato = nao(r.contratoAssinado), faltaTermo = nao(r.termoAssinado);
        const contrato = faltaContrato || faltaTermo
          ? { status: 'pendente', migrado: true, obs: 'No sistema antigo faltava assinar: ' + [faltaContrato && 'contrato', faltaTermo && 'termo de ciência'].filter(Boolean).join(' e ') }
          : { status: 'assinado', migrado: true, obs: 'Contrato do sistema antigo' };
        const vdoc = {
          clienteId, tipoVenda: 'migracao', data: data || hoje, subtotal: Math.round(subtotal * 100) / 100, desconto, total: Math.round(Math.max(0, subtotal - desconto) * 100) / 100,
          forma: formaPagamento(r.forma), parcelas: inteiro(r.parcelas) || 1, status: cancelada ? 'cancelada' : 'ativa',
          contrato, itens: resumo,
          codigoAntigo: texto(r.codigoVenda), obs: 'Importada do sistema antigo', criadoEm: data || hoje, importado: true, migracao: marca,
        };
        if (cancelada) vdoc.motivoCancel = texto(r.status);
        const antesV = base.vendas.get(vid) || null;
        const ja = !!antesV;
        let vfinal = vdoc;
        if (antesV) {
          // Reimportar (complemento da virada) não desfaz o que a equipe fez no sistema novo.
          const ac = antesV.contrato || {};
          if (ac.status === 'assinado' && !ac.migrado) vdoc.contrato = ac;
          else if (ac.arquivos?.length) vdoc.contrato = { ...vdoc.contrato, arquivos: ac.arquivos };
          vfinal = { ...antesV, ...vdoc };
          if (!cancelada) delete vfinal.motivoCancel;
        }
        escrever('vendas', vid, vfinal, antesV);
        if (ja) rel.atualizados++; else rel.novos++;
        amostra(n, ja ? 'atualizar' : 'novo', `${base.clientes.get(clienteId)?.nome || nomeCli} · ${resumo.map((x) => x.nome).join(' + ') || 'venda sem pacote'} · R$ ${vdoc.total.toFixed(2).replace('.', ',')}`);
      }
    }

    if (tipo === 'agenda') {
      // Uma linha por área: junta as áreas da mesma cliente, no mesmo horário e na mesma agenda.
      const pacPorVenda = new Map();
      for (const [id, p] of base.pacotes) if (p.vendaId) { if (!pacPorVenda.has(p.vendaId)) pacPorVenda.set(p.vendaId, []); pacPorVenda.get(p.vendaId).push({ id, ...p }); }
      const grupos = new Map();
      for (const d of dados) {
        const ini = texto(d.r.inicio);
        const k = [norm(d.r.clienteCodigo) || cpfLimpo(d.r.clienteCpf) || telChave(d.r.clienteTel) || norm(d.r.clienteNome), ini, norm(d.r.profissional), norm(d.r.tipo)].join('|');
        if (!grupos.has(k)) grupos.set(k, []);
        grupos.get(k).push(d);
      }
      for (const [k, linhasG] of grupos) {
        const { n, r } = linhasG[0];
        const nomeCli = texto(r.clienteNome);
        const m = String(texto(r.inicio)).match(/(\d{1,2}):(\d{2})/);
        const data = dataISO(r.inicio);
        if (!data) { erro(n, `Data não reconhecida (${texto(r.inicio) || 'vazia'})`, nomeCli); continue; }
        const clienteId = resolverCliente(n, r);
        if (!clienteId) continue;
        const hora = m ? `${pad(+m[1])}:${m[2]}` : '';
        if (!hora) aviso(n, 'Sem horário: ficou às 00:00', nomeCli);
        const mf = String(texto(r.fim)).match(/(\d{1,2}):(\d{2})\s*(?::\d{2})?\s*$/) || String(texto(r.fim)).match(/T(\d{2}):(\d{2})/);
        let duracao = 30;
        if (m && mf) { const dmin = (+mf[1] * 60 + +mf[2]) - (+m[1] * 60 + +m[2]); if (dmin > 0 && dmin < 600) duracao = dmin; }
        const st = norm(r.status);
        const status = /cancel|exclu|desmarc|remarc/.test(st) ? 'cancelado' : /falt|naocompar/.test(st) ? 'faltou' : /realiz|conclu|finaliz/.test(st) ? 'realizado'
          : /andamento|atendimento/.test(st) ? 'andamento' : /comparec|chegou/.test(st) ? 'compareceu' : /confirm/.test(st) ? 'confirmado' : 'agendado';
        const tipoAg = /avalia/.test(norm(r.tipo)) || /avalia/.test(norm(linhasG.map((x) => x.r.servico).join(' '))) ? 'avaliacao' : 'sessao';
        const areas = [...new Set(linhasG.flatMap((x) => acharAreas(cfg, x.r.servico)))];
        const servicos = [...new Set(linhasG.map((x) => texto(x.r.servico)).filter(Boolean))];
        if (tipoAg === 'sessao' && !areas.length && servicos.length) aviso(n, `Área "${servicos.join(', ')}" não está no catálogo: o agendamento fica sem área`, nomeCli);
        // Sessão feita: vale quem realizou, e não o nome da agenda (a coluna muda de dona com o tempo).
        const quemFez = status === 'realizado' ? texto(r.realizadoPor) : '';
        const daAgenda = acharMembro(cfg, r.profissional);
        const profissionalId = quemFez ? acharMembro(cfg, quemFez) : daAgenda || acharMembro(cfg, r.realizadoPor);
        const doc = {
          tipo: tipoAg, clienteId, data, hora, duracao, status, profissionalId, salaId: '', areas, valor: 0, pacoteId: '',
          obs: [servicos.length && !areas.length ? `Serviço no sistema antigo: ${servicos.join(', ')}` : '', texto(r.profissional) && (!profissionalId || daAgenda !== profissionalId) ? `Agenda no sistema antigo: ${texto(r.profissional)}` : '', texto(r.realizadoPor) ? `Realizado por: ${texto(r.realizadoPor)}` : '', texto(r.obs)].filter(Boolean).join('\n'),
          criadoEm: new Date().toISOString(), importado: true, migracao: marca,
        };
        // Só agendamentos ainda por fazer ficam ligados ao pacote: as sessões já feitas estão no
        // "já realizadas" do pacote importado e não podem contar duas vezes.
        const cod = texto(r.codigoVenda);
        if (cod) {
          const vid = 'mig-v-' + hash('v' + norm(cod));
          if (['agendado', 'confirmado'].includes(status) && data >= hoje) {
            const ps = (pacPorVenda.get(vid) || []).filter((p) => p.status !== 'cancelado');
            const p = ps.find((x) => (x.areas || []).some((a) => areas.includes(a))) || (ps.length === 1 ? ps[0] : null);
            if (p) doc.pacoteId = p.id;
          }
          doc.vendaAntiga = cod;
        }
        if (status === 'realizado' && data <= hoje) doc.registro = { em: data, obs: 'Sessão do sistema antigo' };
        const id = 'mig-a-' + hash(k);
        const antesA = base.agendamentos?.get(id) || null;
        const ja = !!antesA;
        let afinal = doc;
        if (antesA) {
          // Sessão registrada no sistema novo, ou já encerrada lá enquanto o antigo ainda mostra em aberto: fica a do sistema novo.
          const registradaNoNovo = antesA.registro && antesA.registro.obs !== 'Sessão do sistema antigo';
          const encerradaNoNovo = !ABERTO_AG.includes(antesA.status) && ABERTO_AG.includes(doc.status);
          afinal = registradaNoNovo || encerradaNoNovo ? { ...doc, ...antesA } : { ...antesA, ...doc };
          afinal.criadoEm = antesA.criadoEm || doc.criadoEm;
          // O que a equipe acertou aqui não se perde: o pacote ligado à mão e quem atendeu, quando o nome não bate com ninguém.
          if (!doc.pacoteId && antesA.pacoteId) { afinal.pacoteId = antesA.pacoteId; afinal.valor = antesA.valor ?? null; }
          if (!doc.profissionalId && antesA.profissionalId) afinal.profissionalId = antesA.profissionalId;
        }
        escrever('agendamentos', id, afinal, antesA);
        if (ja) rel.atualizados++; else rel.novos++;
        amostra(n, ja ? 'atualizar' : 'novo', `${base.clientes.get(clienteId)?.nome || nomeCli} · ${data.split('-').reverse().join('/')} ${hora} · ${servicos.join(', ') || tipoAg} · ${status}`);
      }
    }

    if (tipo === 'receber') {
      const vendaPorCodigo = new Map();
      for (const [id, v] of base.vendas) if (v.codigoAntigo) vendaPorCodigo.set(norm(v.codigoAntigo), id);
      const contas = cfg.contas || [];
      for (const { n, r } of dados) {
        const nomeCli = texto(r.clienteNome);
        const valor = dinheiro(r.valor);
        if (valor == null) { erro(n, `Valor não reconhecido (${texto(r.valor) || 'vazio'})`, nomeCli); continue; }
        const clienteId = resolverCliente(n, r);
        if (!clienteId) continue;
        const vendaId = texto(r.codigoVenda) ? vendaPorCodigo.get(norm(r.codigoVenda)) || '' : '';
        if (texto(r.codigoVenda) && !vendaId) aviso(n, `Venda ${texto(r.codigoVenda)} não encontrada: parcela entra solta na ficha da cliente`, nomeCli);
        const vencimento = dataISO(r.vencimento);
        if (!vencimento) aviso(n, `Sem vencimento reconhecido (${texto(r.vencimento) || 'vazio'})`, nomeCli);
        const pagoEm = dataISO(r.pagoEm);
        const status = statusParcela(r.status, pagoEm);
        const forma = formaPagamento(r.forma) || (status === 'pago' ? '' : formaPagamento(r.formaPrevista));
        const formaPrev = formaPagamento(r.formaPrevista) || forma;
        let doc = {
          clienteId, vendaId, pacoteId: '', agendamentoId: '', descricao: texto(r.descricao) || (vendaId ? 'Venda do sistema antigo' : 'Cobrança do sistema antigo'),
          parcela: texto(r.parcela), valor, vencimento, forma, formaPrevista: formaPrev, status, pagoEm: status === 'pago' ? pagoEm || vencimento || hoje : '',
          obs: texto(r.obs), criadoEm: hoje, importado: true, migracao: marca,
        };
        if (status === 'pago') {
          // Pagamento já confirmado no sistema antigo: entra como conferido, sem ir para "Aguardando validação".
          doc.status = 'validado'; doc.validadoEm = doc.pagoEm;
          const conta = contas.find((c) => c.formas?.includes?.(forma)) || contas[0];
          if (conta?.id) doc.contaId = conta.id;
        }
        if (texto(r.codigo)) doc.codigoAntigo = texto(r.codigo);
        let id = texto(r.codigo) ? 'mig-r-' + hash('c', norm(r.codigo)) : 'mig-r-' + hash(texto(r.codigoVenda), doc.parcela, vencimento, valor, clienteId);
        // Duas linhas iguais na mesma planilha são duas cobranças diferentes.
        if (porId.has(`pagamentos/${id}`)) id = 'mig-r-' + hash(texto(r.codigoVenda), doc.parcela, vencimento, valor, clienteId, n);
        const antesP = base.pagamentos.get(id) || null;
        const ja = !!antesP;
        if (antesP) {
          // Parcela recebida, conferida ou cancelada no sistema novo não volta a ficar em aberto.
          const fechada = (s) => ['pago', 'validado', 'cancelado'].includes(s);
          doc = fechada(antesP.status) && !fechada(doc.status) ? { ...doc, ...antesP } : { ...antesP, ...doc, criadoEm: antesP.criadoEm || doc.criadoEm };
        }
        escrever('pagamentos', id, doc, antesP);
        if (ja) rel.atualizados++; else rel.novos++;
        amostra(n, ja ? 'atualizar' : 'novo', `${base.clientes.get(clienteId)?.nome || nomeCli} · ${doc.parcela ? doc.parcela + ' · ' : ''}R$ ${valor.toFixed(2).replace('.', ',')} · venc. ${vencimento || '?'} · ${status}`);
      }
    }
  }
  return { rel, escritas };
}

// ---------- rotas ----------
const MAX_ARQUIVO = 45 * 1024 * 1024;
export default async function rotasMigracao(app, { db, store }) {
  // Recebe o arquivo em base64. Sem "aplicar", só simula.
  app.post('/api/admin/migracao', { bodyLimit: 70 * 1024 * 1024 }, async (req, reply) => {
    const b = req.body || {};
    // Um arquivo (arquivo + nome) ou vários do mesmo tipo (arquivos: [{arquivo, nome}]), ex.: a lista exportada em partes.
    const lista = Array.isArray(b.arquivos) && b.arquivos.length ? b.arquivos : b.arquivo ? [{ arquivo: b.arquivo, nome: b.nome }] : [];
    if (!lista.length || lista.some((a) => !a || typeof a.arquivo !== 'string')) return reply.code(400).send({ erro: 'Escolha o arquivo exportado do sistema antigo.' });
    if (lista.length > 500) return reply.code(400).send({ erro: 'Escolha no máximo 500 arquivos de uma vez.' });
    const bufs = lista.map((a) => Buffer.from(a.arquivo, 'base64'));
    if (bufs.some((x) => !x.length) || bufs.reduce((s, x) => s + x.length, 0) > MAX_ARQUIVO) return reply.code(400).send({ erro: 'Arquivo vazio, ou arquivos somando mais de 45 MB.' });
    let lido;
    try { lido = lerArquivo(bufs[0], lista[0].nome, b.planilha); } catch (e) { return reply.code(400).send({ erro: `${lista[0].nome || 'Arquivo'}: ${e.message}` }); }
    const { linhas } = lido;
    if (!linhas.length) return reply.code(400).send({ erro: 'Não achei linhas nesse arquivo.' });
    const cab0 = acharCabecalho(linhas, TIPOS[b.tipo] ? b.tipo : null);
    const cab = Number.isInteger(b.linhaCabecalho) && b.linhaCabecalho >= 0 && b.linhaCabecalho < linhas.length ? b.linhaCabecalho : cab0;
    const cabecalhos = (linhas[cab] || []).map((h, i) => texto(h) || `Coluna ${i + 1}`);
    const tipo = TIPOS[b.tipo] ? b.tipo : sugerirTipo(cabecalhos);
    const mapa = {};
    const sug = sugerirMapa(cabecalhos, tipo);
    const pedido = b.mapa && typeof b.mapa === 'object' ? b.mapa : null;
    for (const f of TIPOS[tipo].campos) {
      const v = pedido ? pedido[f.k] : sug[f.k];
      if (v !== '' && v != null && Number.isInteger(+v) && +v >= 0 && +v < cabecalhos.length) mapa[f.k] = +v;
    }
    // Junta os demais arquivos: acha o cabeçalho de cada um e põe as colunas na ordem do primeiro.
    const rotulos = lista.length > 1 ? linhas.map((_, i) => `${lista[0].nome || 'arquivo 1'}, linha ${i + 1}`) : null;
    const chaveCab = cabecalhos.map(norm);
    for (let a = 1; a < lista.length; a++) {
      let l2;
      try { l2 = lerArquivo(bufs[a], lista[a].nome, b.planilha).linhas; } catch (e) { return reply.code(400).send({ erro: `${lista[a].nome || 'Arquivo ' + (a + 1)}: ${e.message}` }); }
      if (!l2.length) continue;
      const c2 = acharCabecalho(l2, tipo);
      const ordem = (l2[c2] || []).map((h) => chaveCab.indexOf(norm(h)));
      if (!ordem.some((x) => x >= 0)) return reply.code(400).send({ erro: `${lista[a].nome}: as colunas não batem com as do primeiro arquivo. Use arquivos da mesma lista.` });
      for (let i = c2 + 1; i < l2.length; i++) {
        const nova = new Array(cabecalhos.length).fill('');
        ordem.forEach((dest, src) => { if (dest >= 0) nova[dest] = l2[i][src] ?? ''; });
        linhas.push(nova);
        rotulos.push(`${lista[a].nome || 'arquivo ' + (a + 1)}, linha ${i + 1}`);
      }
    }
    const exemplos = cabecalhos.map((_, ci) => linhas.slice(cab + 1).map((l) => texto(l[ci])).filter(Boolean).slice(0, 3));
    const resposta = {
      arquivo: lista.length > 1 ? `${lista.length} arquivos` : texto(lista[0].nome), arquivos: lista.length, planilhas: lido.planilhas, planilha: lido.planilha, linhaCabecalho: cab, tipo,
      tipos: Object.fromEntries(Object.entries(TIPOS).map(([k, t]) => [k, { nome: t.nome, campos: t.campos.map((f) => ({ k: f.k, rotulo: f.rotulo, obrig: f.obrig })) }])),
      cabecalhos, exemplos, mapa,
    };
    const faltam = TIPOS[tipo].campos.filter((f) => f.obrig && mapa[f.k] == null).map((f) => f.rotulo);
    if (tipo === 'vendas' || tipo === 'receber' || tipo === 'agenda') {
      if (!['clienteCodigo', 'clienteNome', 'clienteCpf', 'clienteTel'].some((k) => mapa[k] != null)) faltam.push('alguma coluna que identifique a cliente (nome, CPF, celular ou código)');
    }
    if (faltam.length) return { ...resposta, faltam };

    const lote = b.aplicar ? 'L' + Date.now().toString(36) + crypto.randomBytes(3).toString('hex') : 'simulacao';
    let base = await carregarBase(db, tipo);
    const args = { tipo, linhas, cab, mapa, opcoes: { criarClientes: !!b.criarClientes }, lote, rotulos };
    let { rel, escritas } = processar({ ...args, base });
    const grande = SOB_DEMANDA[tipo];
    if (grande) {
      const ids = escritas.filter((e) => e.col === grande).map((e) => e.id);
      if (ids.length) {
        base = await carregarBase(db, tipo);
        await completarBase(db, base, grande, ids);
        ({ rel, escritas } = processar({ ...args, base }));
      }
    }
    const resumoCol = {};
    for (const e of escritas) resumoCol[e.col] = (resumoCol[e.col] || 0) + 1;
    if (!b.aplicar) return { ...resposta, relatorio: rel, gravaria: resumoCol };
    if (!escritas.length) return { ...resposta, relatorio: rel, gravou: {}, lote: null };

    await db.tx(async (q) => {
      for (const e of escritas) {
        await q.query(
          `insert into docs (col, id, data, atualizado_por) values ($1,$2,$3::jsonb,$4)
           on conflict (col, id) do update set data = excluded.data, atualizado_em = now(), atualizado_por = excluded.atualizado_por`,
          [e.col, e.id, JSON.stringify(e.data), req.usuario.id],
        );
      }
      await q.query(
        'insert into importacoes (id, usuario_id, usuario_nome, tipo, arquivo, resumo, itens) values ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb)',
        [lote, req.usuario.id, req.usuario.nome, tipo, (lista.length > 1 ? `${lista.length} arquivos (${texto(lista[0].nome)} e outros)` : texto(lista[0].nome)).slice(0, 200),
          JSON.stringify({ ...resumoCol, novos: rel.novos, juntados: rel.juntados, atualizados: rel.atualizados, erros: rel.erros.length, linhas: rel.total }),
          JSON.stringify(escritas.map((e) => ({ col: e.col, id: e.id, antes: e.antes })))],
      );
    });
    await store.registrar({ usuario: req.usuario, acao: `importou ${TIPOS[tipo].nome.toLowerCase()} do sistema antigo (${rel.novos} novos, ${rel.juntados + rel.atualizados} atualizados, ${rel.erros.length} com erro)`, ip: req.ip });
    await store.carregarConfig();
    store.avisarTodos('recarregar', {});
    return { ...resposta, relatorio: rel, gravou: resumoCol, lote };
  });

  app.get('/api/admin/migracao/lotes', async () => {
    const { rows } = await db.query('select id, em, usuario_nome, tipo, arquivo, resumo, desfeito_em from importacoes order by em desc limit 100');
    return rows;
  });

  // Desfaz um lote: apaga o que ele criou e devolve o que ele alterou ao estado anterior.
  app.post('/api/admin/migracao/lotes/:id/desfazer', async (req, reply) => {
    const { rows } = await db.query('select * from importacoes where id = $1', [req.params.id]);
    const l = rows[0];
    if (!l) return reply.code(404).send({ erro: 'Importação não encontrada.' });
    if (l.desfeito_em) return reply.code(409).send({ erro: 'Essa importação já foi desfeita.' });
    const { rows: depois } = await db.query("select id from importacoes where em > $1 and desfeito_em is null and tipo in ('vendas', 'receber', 'agenda')", [l.em]);
    if (l.tipo === 'clientes' && depois.length && !req.body?.mesmoAssim) {
      return reply.code(409).send({ erro: 'Depois desta importação de clientes foram importadas vendas ou contas a receber ligadas a elas. Desfaça essas primeiro.', codigo: 'dependencias' });
    }
    let apagados = 0, restaurados = 0;
    await db.tx(async (q) => {
      for (const it of [...(l.itens || [])].reverse()) {
        if (it.antes) {
          await q.query('update docs set data = $3::jsonb, atualizado_em = now(), atualizado_por = $4 where col = $1 and id = $2', [it.col, it.id, JSON.stringify(it.antes), req.usuario.id]);
          restaurados++;
        } else {
          await q.query('delete from docs where col = $1 and id = $2', [it.col, it.id]);
          apagados++;
        }
      }
      await q.query('update importacoes set desfeito_em = now() where id = $1', [l.id]);
    });
    await store.registrar({ usuario: req.usuario, acao: `desfez a importação de ${TIPOS[l.tipo]?.nome.toLowerCase() || l.tipo} "${l.arquivo}" (${apagados} apagados, ${restaurados} restaurados)`, ip: req.ip });
    await store.carregarConfig();
    store.avisarTodos('recarregar', {});
    return { ok: true, apagados, restaurados };
  });
}
