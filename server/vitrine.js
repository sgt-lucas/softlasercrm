// Vitrine do site: a ordem "mais vendidos primeiro" e a regra "um preço só por pacote".
// Aqui só entram nomes e totais do catálogo. Nenhum dado de cliente é lido, e o site recebe a ordem, nunca os números.

const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
export const ehPromocional = (m) => !!m.promocional || /promocional/i.test(String(m.nome || ''));
export const generoPacote = (m) => (/femin/i.test(m.nome) ? 'f' : /mascul/i.test(m.nome) ? 'm' : '');
const chave = (m) => [...(m.areas || [])].sort().join('|');
const sess = (m) => +m.sessoes || 1;
const mesmoTipo = (a, b) => generoPacote(a) === generoPacote(b) && sess(a) === sess(b);
const naoMaisCaro = (promo, m) => +promo.precoVista <= +m.precoVista && (+promo.precoPrazo || +promo.precoVista) <= (+m.precoPrazo || +m.precoVista);
const maisBarato = (l) => l.sort((a, b) => a.precoVista - b.precoVista)[0] || null;

// "Um preço só por pacote" (Configurações > Site). O mesmo pacote (mesmas áreas, gênero e sessões) às vezes está
// no catálogo duas vezes, com o preço comum e com o da promoção. Devolve id do comum -> pacote da promoção.
export function trocasPrecoUnico(modelos) {
  const promos = modelos.filter(ehPromocional); const t = new Map();
  for (const m of modelos) {
    if (ehPromocional(m)) continue;
    const p = maisBarato(promos.filter((x) => chave(x) === chave(m) && mesmoTipo(x, m) && naoMaisCaro(x, m)));
    if (p) t.set(m.id, p);
  }
  return t;
}
// Pacote comum que tem, pelo mesmo preço ou menos, uma promoção com as mesmas áreas e mais alguma.
export function promocaoMaior(m, modelos) {
  if (ehPromocional(m)) return null;
  const tem = new Set(m.areas || []);
  const p = maisBarato(modelos.filter((x) => ehPromocional(x) && mesmoTipo(x, m) && naoMaisCaro(x, m) && (x.areas || []).length > tem.size && [...tem].every((a) => x.areas.includes(a))));
  return p ? { id: p.id, areas: p.areas.filter((a) => !tem.has(a)) } : null;
}

// Vendas mínimas para um pacote poder levar o selo "Mais escolhido": menos que isso ainda não diz nada.
export const MINIMO_SELO = 3;

// Soma as vendas por pacote do catálogo. `linhas` = [{ modelo, nome, q }], já agrupadas pelo banco. Venda sem o
// código do pacote (ou de um código que saiu do catálogo) conta pelo nome, atual ou antigo.
export function vendasPorModelo(modelos, linhas) {
  const ids = new Set(modelos.map((m) => m.id)); const porNome = new Map();
  modelos.forEach((m) => [m.nome, ...(m.nomesAntigos || [])].forEach((n) => { const k = norm(n); if (k && !porNome.has(k)) porNome.set(k, m.id); }));
  const total = new Map();
  for (const l of linhas) {
    const id = ids.has(l.modelo) ? l.modelo : porNome.get(norm(l.nome));
    if (id) total.set(id, (total.get(id) || 0) + (+l.q || 0));
  }
  return total;
}

// Ordem da vitrine: mais vendidos primeiro; no empate, as áreas mais vendidas; depois o selo marcado à mão e a
// ordem do catálogo. Sessão única (manutenção) vai para o fim, porque não é por ela que uma cliente nova começa.
export function ordenarPacotes(modelos, vendas) {
  const porArea = new Map();
  modelos.forEach((m) => porArea.set(chave(m), (porArea.get(chave(m)) || 0) + (vendas.get(m.id) || 0)));
  return modelos.map((m, i) => ({ m, i })).sort((a, b) => (sess(a.m) === 1) - (sess(b.m) === 1)
    || (vendas.get(b.m.id) || 0) - (vendas.get(a.m.id) || 0)
    || (porArea.get(chave(b.m)) || 0) - (porArea.get(chave(a.m)) || 0)
    || !!b.m.maisEscolhido - !!a.m.maisEscolhido || a.i - b.i).map((x) => x.m);
}
// Sessões avulsas: primeiro as áreas do menor preço (é o "a partir de" anunciado), depois as mais vendidas.
export function ordenarAreas(areas, vendas) {
  const menor = Math.min(...areas.map((a) => +a.preco));
  return areas.map((a, i) => ({ a, i })).sort((x, y) => (+y.a.preco === menor) - (+x.a.preco === menor)
    || (vendas.get(y.a.id) || 0) - (vendas.get(x.a.id) || 0) || x.i - y.i).map((x) => x.a);
}

// Lê os totais do banco e guarda por 1 hora. Se a conta falhar ou ainda não tiver vendas, vale a ordem do catálogo.
export function criarVendidos(db, { validade = 3600e3, meses = 12, aviso = console } = {}) {
  let guardado = { em: 0, pacotes: [], areas: [] }; let lendo = null;
  async function ler() {
    const desde = new Date(Date.now() - meses * 30.5 * 864e5).toISOString().slice(0, 10);
    const pac = await db.query(`select coalesce(data->>'modeloId','') as modelo, coalesce(data->>'nome','') as nome, count(*)::int as q from docs
      where col = 'pacotes' and coalesce(data->>'status','') <> 'cancelado' and coalesce(data->>'criadoEm','') >= $1 group by 1, 2`, [desde]);
    // Área contada em qualquer compra (pacote ou avulsa): diz quais áreas a clientela mais procura.
    const ar = await db.query(`select a.id as area, count(*)::int as q from docs d, jsonb_array_elements_text(case when jsonb_typeof(d.data->'areas') = 'array' then d.data->'areas' else '[]'::jsonb end) a(id)
      where d.col = 'pacotes' and coalesce(d.data->>'status','') <> 'cancelado' and coalesce(d.data->>'criadoEm','') >= $1 group by 1`, [desde]);
    guardado = { em: Date.now(), pacotes: pac.rows, areas: ar.rows };
  }
  return async function vendidos() {
    if (Date.now() - guardado.em > validade && !lendo) {
      lendo = ler().catch((e) => { guardado.em = Date.now() - validade + 60e3; aviso.error?.('mais vendidos do site', e?.message || e); }).finally(() => { lendo = null; });
    }
    if (!guardado.em && lendo) await lendo; // só a primeira visita espera a conta; depois ela é refeita por trás
    return guardado;
  };
}
