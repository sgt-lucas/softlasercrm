// Inadimplência no cartão recorrente (cláusulas 11.1 a 11.9 do contrato).
// O sistema MARCA e SUSPENDE sozinho a venda com N ou mais parcelas recorrentes vencidas;
// a NOTIFICAÇÃO e a RESCISÃO são sempre ações da equipe (a rescisão só depois do prazo da notificação).
// As contas aqui são puras (sem banco) para poderem ser testadas e repetidas na tela.

export const PADRAO = { parcelas: 4, prazoDias: 15, multaPct: 10 };
const MULTA_MORA = 0.02; // CDC art. 52, §1º: no máximo 2%
const JUROS_MES = 0.01;

const num = (v, def, min, max) => { const n = Number(v); return Number.isFinite(n) && n >= min && n <= max ? n : def; };
export function regras(config = {}) {
  return {
    parcelas: Math.round(num(config.inadParcelas, PADRAO.parcelas, 1, 24)),
    prazoDias: Math.round(num(config.inadPrazoDias, PADRAO.prazoDias, 1, 90)),
    multaPct: num(config.inadMultaPct, PADRAO.multaPct, 0, 50),
  };
}

const arred = (n) => Math.round(Number(n || 0) * 100) / 100;
export const ehRecorrente = (p) => (p?.formaPrevista || p?.forma) === 'recorrente';
export const recebido = (p) => p?.status === 'pago' || p?.status === 'validado';
const diasEntre = (a, b) => Math.max(0, Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 864e5));
export const somarDias = (ymd, n) => { const d = new Date(`${ymd}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

// Valor de uma parcela vencida com multa de 2% e juros de 1% ao mês por dia de atraso (cláusula 11.2).
export function atualizado(valor, vencimento, hoje) {
  const v = Number(valor) || 0;
  const dias = diasEntre(vencimento, hoje);
  if (!dias) return arred(v);
  return arred(v * (1 + MULTA_MORA) + v * JUROS_MES * (dias / 30));
}

// A cláusula não é retroativa: só vale para a venda cujo contrato ASSINADO traz o texto da rescisão
// por inadimplemento (cláusulas 11.4 e 11.5). Contratos assinados antes, migrados ou ainda sem assinatura ficam de fora.
export const CLAUSULA_RE = /RESCIS[ÃA]O POR INADIMPLEMENTO/i;
export const temClausula = (venda) => venda?.contrato?.status === 'assinado' && CLAUSULA_RE.test(String(venda.contrato.texto || ''));

// Situação de uma venda: parcelas recorrentes vencidas, se está suspensa, última notificação e se já pode rescindir.
export function situacao(venda, pagamentos, hoje, config = {}) {
  const r = regras(config);
  const vencidas = (pagamentos || [])
    .filter((p) => p.vendaId === venda?.id && p.status === 'pendente' && p.vencimento && p.vencimento < hoje && ehRecorrente(p))
    .sort((a, b) => a.vencimento.localeCompare(b.vencimento));
  const valor = arred(vencidas.reduce((s, p) => s + (Number(p.valor) || 0), 0));
  const valorAtualizado = arred(vencidas.reduce((s, p) => s + atualizado(p.valor, p.vencimento, hoje), 0));
  const clausula = temClausula(venda);
  const ativa = !!venda && venda.status !== 'cancelada' && clausula;
  const suspensa = ativa && vencidas.length >= r.parcelas;
  const notifs = venda?.inadimplencia?.notificacoes || [];
  const ultima = notifs[notifs.length - 1] || null;
  // A notificação só vale se foi feita durante esta inadimplência (depois do vencimento da parcela mais antiga em aberto).
  const valida = ultima && vencidas.length && String(ultima.em).slice(0, 10) >= vencidas[0].vencimento ? ultima : null;
  const prazoVencido = !!valida && hoje > valida.prazoAte;
  return {
    regras: r, clausula, vencidas, qtd: vencidas.length, valor, valorAtualizado, suspensa,
    notificacao: valida, prazoVencido, podeRescindir: suspensa && prazoVencido,
  };
}

// Sessões feitas de um pacote (agenda + as que vieram do sistema antigo).
export function sessoesFeitas(pacote, agendamentos) {
  return (agendamentos || []).filter((a) => a.pacoteId === pacote.id && a.status === 'realizado').length
    + (Number(pacote.jaRealizadas) || 0)
    + Object.values(pacote.jaRealizadasArea || {}).reduce((t, n) => t + (Number(n) || 0), 0);
}

// Acerto de contas da cláusula 11.6: sessões feitas pelo valor proporcional do pacote,
// multa compensatória sobre o que não foi feito; saldo positivo = devolver, negativo = cliente deve.
export function acerto({ venda, pacotes, agendamentos, pagamentos, config = {} }) {
  const r = regras(config);
  const pacs = (pacotes || []).filter((p) => p.vendaId === venda.id);
  const pago = arred((pagamentos || []).filter((p) => p.vendaId === venda.id && recebido(p)).reduce((s, p) => s + (Number(p.valor) || 0), 0));
  const total = Number(venda.total) || 0;
  if (pacs.some((p) => p.vitalicio) || !pacs.length) {
    return { manual: true, motivo: pacs.length ? 'Venda com pacote vitalício: o acerto precisa ser calculado à mão.' : 'Venda sem pacotes: calcule o acerto à mão.', total, pago };
  }
  const somaPacotes = pacs.reduce((s, p) => s + (Number(p.valor) || 0), 0);
  const itens = pacs.map((p) => {
    const contratadas = Math.max(1, Number(p.sessoes) || 1);
    const feitas = Math.min(contratadas, sessoesFeitas(p, agendamentos));
    // Valor do pacote dentro do total da venda (o desconto da venda é repartido na proporção dos pacotes).
    const valor = somaPacotes > 0 ? total * (Number(p.valor) || 0) / somaPacotes : total / pacs.length;
    const porSessao = valor / contratadas;
    return { pacoteId: p.id, nome: p.nome || '', contratadas, feitas, valor: arred(valor), porSessao: arred(porSessao), usado: arred(porSessao * feitas), naoFeito: arred(porSessao * (contratadas - feitas)) };
  });
  const usado = arred(itens.reduce((s, i) => s + i.usado, 0));
  const naoFeito = arred(itens.reduce((s, i) => s + i.naoFeito, 0));
  const multa = arred(naoFeito * r.multaPct / 100);
  const saldo = arred(pago - usado - multa);
  return { manual: false, total, pago, usado, naoFeito, multaPct: r.multaPct, multa, saldo, devolver: saldo > 0 ? saldo : 0, cobrar: saldo < 0 ? -saldo : 0, itens };
}

const brl = (n) => Number(n || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const dataBR = (ymd) => String(ymd || '').slice(0, 10).split('-').reverse().join('/');

// Texto da notificação (cláusula 11.4). Mesmo texto no e-mail e no WhatsApp.
export function textoNotificacao({ cliente, venda, sit, prazoAte, clinica, numero }) {
  const nome = String(cliente?.nome || '').trim();
  const linhas = sit.vencidas.map((p) => `• ${p.parcela ? `Parcela ${p.parcela}` : 'Parcela'} — venceu em ${dataBR(p.vencimento)} — ${brl(p.valor)}`);
  return [
    `Olá, ${nome.split(' ')[0] || 'cliente'}.`,
    '',
    `Esta é uma notificação da ${clinica} sobre o contrato nº ${numero || venda.id}, pago por cobrança recorrente no cartão.`,
    `Constam ${sit.qtd} parcelas em aberto:`,
    ...linhas,
    '',
    `Valor original: ${brl(sit.valor)}. Valor atualizado hoje, com multa de 2% e juros de 1% ao mês (cláusula 11.2): ${brl(sit.valorAtualizado)}.`,
    `Enquanto houver parcelas em aberto, o agendamento de novas sessões fica suspenso (cláusula 11.3).`,
    `Pedimos que você quite ou renegocie o débito até ${dataBR(prazoAte)}. Sem a regularização até essa data, o contrato poderá ser rescindido, com o acerto de contas previsto na cláusula 11.6 (cláusulas 11.4 a 11.6).`,
    '',
    'Para pagar ou combinar uma renegociação, responda esta mensagem ou fale com a clínica. Se você já pagou, por favor desconsidere e nos envie o comprovante.',
    '',
    clinica,
  ].join('\n');
}
