// Missão de cobrança (regra automática "Parcela atrasada"): uma por cliente, com todas as parcelas dela.
// Antes nascia uma por parcela e nenhuma fechava quando a parcela era paga, o que enchia a lista de missões vencidas.
// Aqui só se decide o que fazer; quem grava é server/routes/missoes.js.

const PREFIXO = 'a_atraso_';
const ABERTAS = ['aberta', 'conferir'];
// As missões antigas guardavam a parcela só no identificador.
const cobre = (m) => m.auto?.parcelas || [m.id.slice(PREFIXO.length)];
const iguais = (a, b) => a.length === b.length && a.every((x) => b.includes(x));

// atrasadas: parcelas em aberto e vencidas. nova: já passou do prazo da regra e pode entrar em missão.
// missoes: todas as missões desta regra, em qualquer situação (inclusive as apagadas pela administração).
// maximo: quantas cobranças podem ficar abertas ao mesmo tempo. As próximas, da mais antiga, entram quando alguma fecha.
export function planejarCobrancas({ atrasadas, missoes, maximo = 30 }) {
  const devendo = new Map(atrasadas.map((p) => [p.id, p]));
  const clienteDe = (m) => m.auto?.cliente || m.vinculo?.id || cobre(m).map((i) => devendo.get(i)?.clienteId).find(Boolean) || '';
  const plano = { criar: [], atualizar: [], fechar: [], juntar: [] };

  // 1. Dívida paga (ou renegociada para uma data futura): a missão fecha.
  const abertas = new Map();
  for (const m of missoes.filter((x) => ABERTAS.includes(x.status))) {
    if (!cobre(m).some((i) => devendo.has(i))) { plano.fechar.push(m.id); continue; }
    const chave = clienteDe(m) || m.id;
    abertas.set(chave, [...(abertas.get(chave) || []), m]);
  }

  // 2. Mais de uma aberta da mesma cliente: fica a que alguém já trabalhou, senão a mais antiga. As outras com despacho não somem.
  const principal = new Map();
  for (const [chave, l] of abertas) {
    const [fica, ...resto] = l.sort((a, b) => (b.despachos?.length || 0) - (a.despachos?.length || 0) || String(a.criadoEm).localeCompare(String(b.criadoEm)));
    const saem = resto.filter((m) => !m.despachos?.length);
    plano.juntar.push(...saem.map((m) => ({ id: m.id, na: fica.id })));
    principal.set(chave, { m: fica, parcelas: [...new Set([fica, ...saem].flatMap(cobre))].filter((i) => devendo.has(i)) });
  }

  // 3. Parcelas que nenhuma missão cobriu ainda: entram na missão aberta da cliente ou criam uma.
  const cobertas = new Set(missoes.flatMap(cobre));
  const criar = new Map();
  for (const p of atrasadas) {
    if (!p.nova || cobertas.has(p.id)) continue;
    const aberta = p.clienteId && principal.get(p.clienteId);
    if (aberta) { aberta.parcelas.push(p.id); continue; }
    const chave = p.clienteId || p.id;
    if (!criar.has(chave)) criar.set(chave, { id: PREFIXO + p.id, clienteId: p.clienteId || '', parcelas: [] });
    criar.get(chave).parcelas.push(p.id);
  }
  plano.criar = [...criar.values()].slice(0, Math.max(0, maximo - [...abertas.values()].flat().length + plano.juntar.length));
  for (const [chave, { m, parcelas }] of principal) {
    if (!iguais(parcelas, cobre(m))) plano.atualizar.push({ id: m.id, clienteId: chave === m.id ? '' : chave, parcelas });
  }
  return plano;
}

const reais = (v) => `R$ ${Number(v || 0).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;
const dia = (ymd) => String(ymd || '').split('-').reverse().join('/');
export const TITULO_COBRANCA = /^Cobrar (parcela atrasada|\d+ parcelas atrasadas)/;

export function textoCobranca(parcelas, nome) {
  const l = [...parcelas].sort((a, b) => String(a.vencimento).localeCompare(String(b.vencimento)));
  const linha = (p) => `${p.descricao || 'Parcela'}${p.parcela ? ` (${p.parcela})` : ''} de ${reais(p.valor)}, vencida em ${dia(p.vencimento)}`;
  const quem = nome ? `: ${nome}` : '';
  const fim = 'Ligue ou mande mensagem e registre o retorno.';
  if (l.length === 1) return { titulo: `Cobrar parcela atrasada${quem}`, desc: `${linha(l[0])}. ${fim}` };
  return {
    titulo: `Cobrar ${l.length} parcelas atrasadas${quem}`,
    desc: `Total: ${reais(l.reduce((s, p) => s + (+p.valor || 0), 0))}\n${l.slice(0, 15).map((p) => `• ${linha(p)}`).join('\n')}${l.length > 15 ? `\n• e mais ${l.length - 15}` : ''}\n${fim}`,
  };
}
