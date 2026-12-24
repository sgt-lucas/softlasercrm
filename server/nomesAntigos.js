// Quem atendeu e quem vendeu no sistema antigo.
// A importação da agenda dava preferência ao nome da coluna da agenda (que muda de dona com o tempo) e aceitava
// alguém da equipe só com o primeiro nome igual. Resultado: sessões antigas apareciam com aplicadoras de hoje.
// Regra nova: vale quem realizou, com o nome completo igual (ou um nome antigo que a administração já ligou à pessoa).
// O que não bate vai para uma lista em Configurações > Migração, e a administração decide uma vez por nome.

export const MARCA_APLICADORAS = 'aplicadoras-2026-12-24';
const OBS_ANTIGA = 'Sessão do sistema antigo';

const norm = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const partes = (t) => String(t ?? '').trim().split(/\s+/).map(norm).filter(Boolean);

export function acharPessoa(profissionais, nome) {
  const n = norm(nome);
  if (!n) return '';
  const l = (profissionais || []).filter((p) => norm(p.nome) === n || (p.nomesAntigos || []).some((x) => norm(x) === n));
  return l.length === 1 ? l[0].id : '';
}

// Vendas: a planilha às vezes traz só o primeiro nome. Aí vale quando uma pessoa só da equipe tem esse nome.
// Nome e sobrenome diferentes ("Ana Souza" para "Ana Lima") nunca valem.
export function acharVendedora(profissionais, nome) {
  const id = acharPessoa(profissionais, nome);
  const alvo = partes(nome);
  if (id || alvo.length !== 1) return id;
  const l = (profissionais || []).filter((p) => partes(p.nome)[0] === alvo[0]);
  return l.length === 1 ? l[0].id : '';
}

// Candidata para a administração confirmar: um nome contém o outro ("Ana Lima" e "Ana Paula Lima") ou só o primeiro nome bate.
export function sugerirPessoa(profissionais, nome) {
  const alvo = partes(nome);
  if (!alvo.length) return '';
  const mesmo1 = (profissionais || []).filter((p) => partes(p.nome)[0] === alvo[0]);
  const contem = mesmo1.filter((p) => { const x = partes(p.nome); return x.every((k) => alvo.includes(k)) || alvo.every((k) => x.includes(k)); });
  if (contem.length === 1) return contem[0].id;
  return mesmo1.length === 1 ? mesmo1[0].id : '';
}

// Sessões feitas que vieram do sistema antigo e ninguém registrou de novo aqui, com o nome de quem realizou.
const NOME_SESSAO = "substring(data->>'obs' from 'Realizado por: ([^\\n]+)')";
const SESSOES = `col = 'agendamentos' and data->>'importado' = 'true' and data->>'status' = 'realizado' and data->'registro'->>'obs' = '${OBS_ANTIGA}' and data->>'obs' like '%Realizado por: %'`;
const VENDAS = "col = 'pacotes' and data->>'importado' = 'true' and coalesce(data->>'vendedorAntigo', '') <> ''";

async function nomes(db) {
  const s = (await db.query(`select ${NOME_SESSAO} as nome, coalesce(data->>'profissionalId', '') as pessoa, count(*)::int as n from docs where ${SESSOES} group by 1, 2`)).rows;
  const v = (await db.query(`select data->>'vendedorAntigo' as nome, coalesce(data->>'vendedorId', '') as pessoa, count(*)::int as n from docs where ${VENDAS} group by 1, 2`)).rows;
  return [...s.map((x) => ({ ...x, tipo: 'sessoes' })), ...v.map((x) => ({ ...x, tipo: 'vendas' }))].filter((x) => x.nome);
}

// Troca a pessoa de todas as sessões (ou vendas) com aquele nome e guarda quem estava antes, para poder desfazer.
async function trocar(db, tipo, nome, pessoa) {
  const [campo, antes, onde, achar] = tipo === 'sessoes' ? ['profissionalId', 'profissionalAntes', SESSOES, NOME_SESSAO] : ['vendedorId', 'vendedorAntes', VENDAS, "data->>'vendedorAntigo'"];
  const { rows } = await db.query(
    `with t as (update docs set data = data || jsonb_build_object('${antes}', coalesce(data->'${antes}', data->'${campo}', '""'::jsonb), '${campo}', $2::text), atualizado_em = now()
      where ${onde} and ${achar} = $1 and coalesce(data->>'${campo}', '') <> $2 returning 1) select count(*)::int as n from t`, [nome, pessoa]);
  return rows[0].n;
}

const SISTEMA = { id: null, nome: 'Sistema (nomes do sistema antigo)' };

// Uma vez só, ao ligar o servidor: corrige as sessões cujo "Realizado por" bate com o nome completo de alguém da equipe.
export async function corrigirAplicadoras(store, db, log = console) {
  const c = store.config() || {};
  if (c.correcoes?.[MARCA_APLICADORAS] || !(c.profissionais || []).length) return 0;
  let total = 0;
  for (const nome of new Set((await nomes(db)).filter((x) => x.tipo === 'sessoes').map((x) => x.nome))) {
    const id = acharPessoa(c.profissionais, nome);
    if (id) total += await trocar(db, 'sessoes', nome, id);
  }
  await store.gravar('config', 'clinica', (a) => ({ ...a, correcoes: { ...(a?.correcoes || {}), [MARCA_APLICADORAS]: new Date().toISOString() } }),
    { usuario: SISTEMA, acao: `corrigiu quem atendeu em ${total} sessões do sistema antigo` });
  log.log?.(`Correção ${MARCA_APLICADORAS}: ${total} sessões.`);
  return total;
}

export default async function rotasNomesAntigos(app, { db, store }) {
  // O que já foi corrigido e os nomes que a administração precisa decidir.
  app.get('/api/admin/migracao/nomes', async () => {
    const c = store.config();
    const fora = new Set((c.nomesForaEquipe || []).map(norm));
    const g = new Map();
    for (const x of await nomes(db)) {
      if ((x.tipo === 'vendas' ? acharVendedora : acharPessoa)(c.profissionais, x.nome) || fora.has(norm(x.nome))) continue;
      const k = norm(x.nome);
      const r = g.get(k) || { nome: x.nome, sessoes: 0, vendas: 0, hoje: {}, sugestao: sugerirPessoa(c.profissionais, x.nome) };
      r[x.tipo] += x.n; r.hoje[x.pessoa] = (r.hoje[x.pessoa] || 0) + x.n;
      g.set(k, r);
    }
    const { rows } = await db.query("select count(*)::int as n from docs where (col = 'agendamentos' and data ? 'profissionalAntes') or (col = 'pacotes' and data ? 'vendedorAntes')");
    return { corrigidas: rows[0].n, pendentes: [...g.values()].sort((a, b) => b.sessoes + b.vendas - a.sessoes - a.vendas) };
  });

  // A administração diz de quem é o nome (ou que a pessoa não está na equipe). Vale para tudo que já veio e para as próximas importações.
  app.post('/api/admin/migracao/nomes', async (req, reply) => {
    const nome = String(req.body?.nome || '').trim();
    const pessoa = String(req.body?.pessoa || '');
    const c = store.config();
    if (!norm(nome)) return reply.code(400).send({ erro: 'Diga qual é o nome.' });
    if (pessoa !== 'fora' && !(c.profissionais || []).some((p) => p.id === pessoa)) return reply.code(400).send({ erro: 'Escolha a pessoa da equipe.' });
    const iguais = [...new Map((await nomes(db)).filter((x) => norm(x.nome) === norm(nome)).map((x) => [`${x.tipo}|${x.nome}`, x])).values()];
    let n = 0;
    for (const x of iguais) n += await trocar(db, x.tipo, x.nome, pessoa === 'fora' ? '' : pessoa);
    await store.gravar('config', 'clinica', (a) => (pessoa === 'fora'
      ? { ...a, nomesForaEquipe: [...new Set([...(a.nomesForaEquipe || []), nome])] }
      : { ...a, profissionais: a.profissionais.map((p) => (p.id === pessoa ? { ...p, nomesAntigos: [...new Set([...(p.nomesAntigos || []), nome])] } : p)) }),
    { usuario: req.usuario, ip: req.ip, acao: `ligou um nome do sistema antigo a ${n} registros` });
    return { ok: true, alterados: n };
  });

  // Desfaz: cada sessão e venda volta para quem estava antes. A correção automática não roda de novo.
  app.post('/api/admin/migracao/nomes/desfazer', async (req) => {
    let n = 0;
    for (const [col, campo, antes] of [['agendamentos', 'profissionalId', 'profissionalAntes'], ['pacotes', 'vendedorId', 'vendedorAntes']]) {
      const { rows } = await db.query(
        `with t as (update docs set data = (data - '${antes}') || jsonb_build_object('${campo}', data->'${antes}'), atualizado_em = now() where col = $1 and data ? '${antes}' returning 1) select count(*)::int as n from t`, [col]);
      n += rows[0].n;
    }
    await store.registrar({ usuario: req.usuario, ip: req.ip, acao: `desfez a correção de nomes do sistema antigo (${n} registros)` });
    store.avisarTodos('recarregar', {});
    return { ok: true, desfeitos: n };
  });
}
