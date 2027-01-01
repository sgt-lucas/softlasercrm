// LGPD: atender pedidos da titular (cliente) — acesso aos dados e eliminação por anonimização.
// A anonimização mantém valores, datas e sessões (necessários para a contabilidade e para os
// relatórios), mas remove tudo o que identifica a pessoa.

import { chaveTel } from './whatsapp.js';

// Campos que podem ficar na ficha anonimizada (não identificam ninguém).
const FICHA_MANTER = ['criadoEm', 'origem', 'campanha', 'genero', 'fototipo'];
// Campos removidos dos registros ligados à cliente, por coleção.
const REMOVER = {
  leads: ['nome', 'tel', 'whatsapp', 'email', 'instagram', 'obs', 'historico', 'consentimentos'],
  orcamentos: ['nome', 'tel', 'whatsapp', 'email', 'obs'],
  agendamentos: ['obs', 'registro', 'observacoes'],
  nps: ['comentario', 'obs'],
  vendas: ['obs'],
  pacotes: ['obs'],
  pagamentos: ['obs', 'pagador'],
  // Pedidos do site: o valor e a data ficam (contabilidade); nome, contato e endereço IP saem.
  pedidosSite: ['nome', 'tel', 'email', 'ip'],
  carrinhosSite: ['nome', 'tel', 'email'],
  // E-mails automáticos (régua): fica só o tipo e a data.
  reguaEnvios: ['nome', 'para'],
  // Vale-presente comprado pela cliente: valor e código ficam; os dados de quem comprou saem.
  valesPresente: ['comprador'],
};
const CONTRATO_MANTER = ['status', 'assinadoEm', 'linkEnviadoEm'];

async function relacionados(db, clienteId) {
  const { rows } = await db.query(
    "select col, id, data from docs where col <> 'clientes' and data->>'clienteId' = $1 order by col, id",
    [clienteId],
  );
  return rows;
}

export async function exportarCliente(db, id) {
  const { rows } = await db.query("select data from docs where col = 'clientes' and id = $1", [id]);
  if (!rows[0]) return null;
  const outros = {};
  for (const r of await relacionados(db, id)) (outros[r.col] ||= []).push({ id: r.id, ...r.data });
  return {
    aviso: 'Dados pessoais mantidos pela clínica sobre a titular (LGPD, art. 18).',
    geradoEm: new Date().toISOString(),
    cliente: { id, ...rows[0].data },
    registros: outros,
  };
}

export async function anonimizarCliente(db, store, id, { usuario, ip, forcar = false }) {
  const ficha = await store.obter('clientes', id);
  if (!ficha) return { erro: 'Cliente não encontrada.', code: 404 };
  if (ficha.anonimizadaEm) return { erro: 'Esta cliente já foi anonimizada.', code: 409 };
  const rel = await relacionados(db, id);
  const pendentes = rel.filter((r) => r.col === 'pagamentos' && r.data.status === 'pendente').length;
  // Com parcelas em aberto, a clínica pode manter os dados para cobrar (LGPD, art. 16 e 7º, VI).
  if (pendentes && !forcar) {
    return { erro: `Há ${pendentes} parcela(s) em aberto. A clínica pode manter os dados enquanto houver cobrança. Para anonimizar mesmo assim, marque a opção de confirmar.`, code: 409, pendentes };
  }
  const nova = { nome: 'Cliente anonimizada', anonimizadaEm: new Date().toISOString() };
  for (const k of FICHA_MANTER) if (ficha[k] != null) nova[k] = ficha[k];
  await store.gravar('clientes', id, () => nova, { usuario, ip, acao: 'anonimizou a cliente (LGPD)' });

  let alterados = 0;
  for (const r of rel) {
    const tirar = REMOVER[r.col] || [];
    const temContrato = r.data.contrato && typeof r.data.contrato === 'object';
    if (!tirar.some((k) => k in r.data) && !temContrato) continue;
    await store.gravar(r.col, r.id, (antigo) => {
      const d = { ...antigo };
      for (const k of tirar) delete d[k];
      if (temContrato) {
        const c = {};
        for (const k of CONTRATO_MANTER) if (antigo.contrato[k] != null) c[k] = antigo.contrato[k];
        d.contrato = { ...c, anonimizado: true };
      }
      return d;
    }, { usuario, ip, acao: 'anonimizou dados ligados à cliente (LGPD)' });
    alterados++;
  }
  // Fotos identificam a pessoa: são apagadas (imagem e dados da foto).
  for (const r of rel.filter((x) => x.col === 'fotos')) await store.apagar('fotos', r.id, { usuario, ip });
  await db.query("delete from docs where col = 'fotosArquivos' and data->>'clienteId' = $1", [id]);
  // Arquivos anexados, assinaturas das sessões e prontuário (receitas, declarações) também identificam a pessoa.
  for (const r of rel.filter((x) => x.col === 'arquivos' || x.col === 'prontuario')) await store.apagar(r.col, r.id, { usuario, ip });
  await db.query("delete from docs where col in ('arquivosDados', 'assinaturasSessao', 'selfiesContrato') and data->>'clienteId' = $1", [id]);
  // Conversas do WhatsApp do telefone da cliente (e as mensagens antigas guardadas no arquivo).
  const k = chaveTel(ficha.tel);
  if (k) {
    const { rows } = await db.query("select id, data->>'tel' as tel from docs where col = 'conversas' and right(coalesce(data->>'tel', ''), 8) = $1", [k.slice(-8)]);
    for (const c of rows.filter((x) => chaveTel(x.tel) === k)) {
      // Apaga direto (sem guardar a conversa no histórico de alterações).
      await db.query("delete from docs where (col = 'conversas' and id = $1) or (col = 'conversasArquivo' and data->>'conversaId' = $1)", [c.id]);
      store.publicar('conversas', c.id, null);
    }
  }
  // Tira os dados pessoais também do histórico de alterações e dos links de assinatura.
  const ids = [id, ...rel.map((r) => r.id)];
  await db.query(
    "update historico set antes = null, depois = null where (col = 'clientes' and doc_id = $1) or (col <> 'clientes' and doc_id = any($2::text[]))",
    [id, ids],
  );
  await db.query('delete from links_assinatura where doc_id = any($1::text[])', [ids]);
  // Os avisos guardados levam o nome no texto: somem os ligados à ficha e os que citam o nome completo.
  await db.query(
    "delete from avisos where item_id = any($1::text[]) or (position(' ' in $2) > 0 and position(lower($2) in lower(titulo || ' ' || corpo)) > 0)",
    [ids, String(ficha.nome || '').trim()],
  );
  return { registrosAlterados: alterados };
}
