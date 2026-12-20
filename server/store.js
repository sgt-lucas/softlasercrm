// Guarda os documentos (clientes, agendamentos, vendas…) e avisa as telas abertas a cada mudança.
import { mascarar, podeLer, papelDoUsuario, veDoc } from './permissions.js';

const ID_OK = /^[A-Za-z0-9_-]{1,80}$/;
// Toda venda nova ganha um número sequencial (contrato nº / código da venda), sem repetir nem com dois
// cliques ao mesmo tempo. O número nunca muda nem some, mesmo que a tela mande o documento sem ele.
async function numerarVenda(q, antigo, novo) {
  if (antigo?.numero) return novo.numero === antigo.numero ? novo : { ...novo, numero: antigo.numero };
  if (antigo || novo.codigoAntigo || novo.importado) return novo;
  await q.query("insert into contadores (nome, valor) values ('venda_numero', 20000) on conflict (nome) do nothing");
  const { rows } = await q.query("update contadores set valor = valor + 1 where nome = 'venda_numero' returning valor");
  return { ...novo, numero: String(rows[0].valor) };
}

export const idValido = (id) => ID_OK.test(String(id || ''));

// Remove imagens grandes (fotos, assinaturas) do histórico para ele não crescer demais.
function enxugar(v) {
  if (typeof v === 'string') return v.startsWith('data:') && v.length > 200 ? '[imagem]' : v;
  if (Array.isArray(v)) return v.map(enxugar);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enxugar(x)]));
  return v;
}

// Aplica uma atualização parcial; chaves com ponto ("contrato.status") alteram campos internos.
// Nomes que mexem no "molde" de todos os objetos do JavaScript. Uma chave como "__proto__.x" enviada
// por qualquer login mudava o servidor inteiro até reiniciar (teste de intrusão de 20/12/2026).
const CHAVES_PROIBIDAS = new Set(['__proto__', 'constructor', 'prototype']);
export const chaveSegura = (k) => !String(k).split('.').some((p) => CHAVES_PROIBIDAS.has(p));

export function mesclar(base, parcial) {
  const out = structuredClone(base || {});
  for (const [k, v] of Object.entries(parcial)) {
    if (!chaveSegura(k)) continue;
    if (!k.includes('.')) { out[k] = v; continue; }
    const partes = k.split('.');
    let o = out;
    for (let i = 0; i < partes.length - 1; i++) {
      const p = partes[i];
      if (!Object.prototype.hasOwnProperty.call(o, p) || !o[p] || typeof o[p] !== 'object') o[p] = {};
      o = o[p];
    }
    o[partes[partes.length - 1]] = v;
  }
  return out;
}

export function criarStore(db) {
  let config = null;
  const assinantes = new Set();
  // Funções chamadas depois de cada gravação (avisos no celular, e-mails, integrações).
  // Rodam fora da transação e nunca derrubam a gravação.
  const observadores = [];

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
        // Documento que a pessoa não pode ver (ex.: missão de outra) chega como "apagado" para ela.
        const d = data == null || !veDoc(col, data, a.usuario, papel, config) ? null : mascarar(col, data, papel, config);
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
    aoGravar(fn) { observadores.push(fn); },
    avisarTodos(evento, dados) {
      for (const a of assinantes) try { a.enviar(evento, dados); } catch { /* ignore */ }
    },

    async listar(col) {
      const { rows } = await db.query('select id, data from docs where col = $1', [col]);
      return rows;
    },

    // Lê uma coleção (ou todas, com col = null) em lotes, para não carregar centenas de milhares de
    // documentos na memória de uma vez. texto = true devolve o JSON cru (sem montar objetos).
    async *paginar(col, { lote = 2000, texto = false } = {}) {
      let ultimo = ['', ''];
      const campo = texto ? 'data::text as data' : 'data';
      for (;;) {
        const { rows } = col
          ? await db.query(`select col, id, ${campo} from docs where col = $1 and id > $2 order by id limit $3`, [col, ultimo[1], lote])
          : await db.query(`select col, id, ${campo} from docs where (col, id) > ($1, $2) order by col, id limit $3`, [ultimo[0], ultimo[1], lote]);
        if (!rows.length) return;
        yield rows;
        const u = rows[rows.length - 1]; ultimo = [u.col, u.id];
        if (rows.length < lote) return;
      }
    },

    // Documentos de uma coleção com um campo igual a um valor (ex.: agendamentos de um dia).
    async listarPor(col, campo, valor) {
      if (!/^[A-Za-z]+$/.test(campo)) throw new Error('campo inválido');
      const { rows } = await db.query(`select id, data from docs where col = $1 and data->>'${campo}' = $2`, [col, String(valor)]);
      return rows;
    },

    async obter(col, id) {
      const { rows } = await db.query('select data from docs where col = $1 and id = $2', [col, id]);
      return rows[0]?.data ?? null;
    },

    // Grava (substitui ou mescla) um documento. `transformar(antigo)` devolve o novo conteúdo
    // ou lança erro. Tudo numa transação, com registro no histórico.
    // semHistorico: para documentos que mudam a toda hora e não precisam de histórico (conversas do WhatsApp, uso do robô).
    async gravar(col, id, transformar, { usuario, ip, acao, semHistorico } = {}) {
      let antigoGravado = null;
      const r = await db.tx(async (q) => {
        const { rows } = await q.query('select data from docs where col = $1 and id = $2 for update', [col, id]);
        const antigo = rows[0]?.data ?? null;
        let novo = await transformar(antigo);
        if (col === 'vendas' && novo) novo = await numerarVenda(q, antigo, novo);
        await q.query(
          `insert into docs (col, id, data, atualizado_por) values ($1,$2,$3::jsonb,$4)
           on conflict (col, id) do update set data = excluded.data, atualizado_em = now(), atualizado_por = excluded.atualizado_por`,
          [col, id, JSON.stringify(novo), usuario?.id || null],
        );
        if (!semHistorico) await registrar(q, { usuario, acao: acao || (antigo ? 'alterou' : 'criou'), col, id, antes: antigo, depois: novo, ip });
        antigoGravado = antigo;
        return novo;
      });
      if (col === 'config') config = r;
      publicar(col, id, r);
      for (const fn of observadores) Promise.resolve().then(() => fn({ col, id, antigo: antigoGravado, novo: r, usuario })).catch((e) => console.error('observador', col, e?.message || e));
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
