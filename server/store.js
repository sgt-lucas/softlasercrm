// Guarda os documentos (clientes, agendamentos, vendas…) e avisa as telas abertas a cada mudança.
import { mascarar, podeLer, papelDoUsuario } from './permissions.js';

const ID_OK = /^[A-Za-z0-9_-]{1,80}$/;
export const idValido = (id) => ID_OK.test(String(id || ''));

// Remove imagens grandes (fotos, assinaturas) do histórico para ele não crescer demais.
function enxugar(v) {
  if (typeof v === 'string') return v.startsWith('data:') && v.length > 200 ? '[imagem]' : v;
  if (Array.isArray(v)) return v.map(enxugar);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enxugar(x)]));
  return v;
}

// Aplica uma atualização parcial; chaves com ponto ("contrato.status") alteram campos internos.
export function mesclar(base, parcial) {
  const out = structuredClone(base || {});
  for (const [k, v] of Object.entries(parcial)) {
    if (!k.includes('.')) { out[k] = v; continue; }
    const partes = k.split('.');
    let o = out;
    for (let i = 0; i < partes.length - 1; i++) {
      if (!o[partes[i]] || typeof o[partes[i]] !== 'object') o[partes[i]] = {};
      o = o[partes[i]];
    }
    o[partes[partes.length - 1]] = v;
  }
  return out;
}

export function criarStore(db) {
  let config = null;
  const assinantes = new Set();

  async function carregarConfig() {
    const { rows } = await db.query("select data from docs where col = 'config' and id = 'clinica'");
    config = rows[0]?.data || {};
    return config;
  }

  async function registrar(q, { usuario, acao, col, id, antes, depois, ip }) {
    await q.query(
      'insert into historico (usuario_id, usuario_nome, acao, col, doc_id, antes, depois, ip) values ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8)',
      [usuario?.id || null, usuario?.nome || null, acao, col || null, id || null,
        antes == null ? null : JSON.stringify(enxugar(antes)), depois == null ? null : JSON.stringify(enxugar(depois)), ip || null],
    );
  }

  function publicar(col, id, data) {
    for (const a of assinantes) {
      try {
        const papel = papelDoUsuario(a.usuario, config);
        if (!podeLer(col, papel, config)) continue;
        const d = data == null ? null : mascarar(col, data, papel, config);
        a.enviar('doc', { col, id, data: d });
      } catch { /* conexão fechada */ }
    }
  }

  return {
    config: () => config || {},
    carregarConfig,
    registrar: (dados) => registrar(db, dados),
    assinantes,
    publicar,
    avisarTodos(evento, dados) {
      for (const a of assinantes) try { a.enviar(evento, dados); } catch { /* ignore */ }
    },

    async listar(col) {
      const { rows } = await db.query('select id, data from docs where col = $1', [col]);
      return rows;
    },

    async obter(col, id) {
      const { rows } = await db.query('select data from docs where col = $1 and id = $2', [col, id]);
      return rows[0]?.data ?? null;
    },

    // Grava (substitui ou mescla) um documento. `transformar(antigo)` devolve o novo conteúdo
    // ou lança erro. Tudo numa transação, com registro no histórico.
    async gravar(col, id, transformar, { usuario, ip, acao } = {}) {
      const r = await db.tx(async (q) => {
        const { rows } = await q.query('select data from docs where col = $1 and id = $2 for update', [col, id]);
        const antigo = rows[0]?.data ?? null;
        const novo = await transformar(antigo);
        await q.query(
          `insert into docs (col, id, data, atualizado_por) values ($1,$2,$3::jsonb,$4)
           on conflict (col, id) do update set data = excluded.data, atualizado_em = now(), atualizado_por = excluded.atualizado_por`,
          [col, id, JSON.stringify(novo), usuario?.id || null],
        );
        await registrar(q, { usuario, acao: acao || (antigo ? 'alterou' : 'criou'), col, id, antes: antigo, depois: novo, ip });
        return novo;
      });
      if (col === 'config') config = r;
      publicar(col, id, r);
      if (col === 'config') this.avisarTodos('recarregar', {});
      return r;
    },

    async apagar(col, id, { usuario, ip } = {}) {
      const antigo = await db.tx(async (q) => {
        const { rows } = await q.query('delete from docs where col = $1 and id = $2 returning data', [col, id]);
        if (!rows[0]) return null;
        await registrar(q, { usuario, acao: 'apagou', col, id, antes: rows[0].data, ip });
        return rows[0].data;
      });
      if (antigo) publicar(col, id, null);
      return antigo;
    },
  };
}
