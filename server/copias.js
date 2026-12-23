// Cópias de segurança: automáticas todo dia, manuais, restauração e envio opcional para fora (S3/R2/B2).
import zlib from 'node:zlib';
import { promisify } from 'node:util';
import https from 'node:https';
import aws4 from 'aws4';
import { colecaoValida } from './permissions.js';
import { idValido } from './store.js';

const gzip = promisify(zlib.gzip);
const gunzip = promisify(zlib.gunzip);
export const FUSO = 'America/Sao_Paulo';

// Data e hora de Brasília, independentemente do fuso do servidor.
export function agoraLocal(d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
  }).formatToParts(d).map((x) => [x.type, x.value]));
  return { dia: `${p.year}-${p.month}-${p.day}`, hora: Number(p.hour) };
}

// Acervo do sistema antigo (PDFs de contratos e termos assinados no SPA Solutions, ~2 GB): fica no banco,
// mas FORA das cópias diárias. Com ele, cada cópia teria ~2 GB, montada inteira na memória, e as 50 cópias
// guardadas encheriam o disco da VPS. Os PDFs não mudam depois de importados; a cópia deles fica no
// computador da clínica (os arquivos baixados do SPA). Restaurar uma cópia não apaga o acervo.
export const FORA_DAS_COPIAS = ['contratosArquivos'];

// Lê todos os documentos em lotes, do banco direto para o texto da cópia, sem montar tudo na memória
// (com centenas de milhares de registros, montar de uma vez derrubava o servidor).
async function* lotesDocs(db, lote = 3000) {
  let ultimo = ['', ''];
  for (;;) {
    const { rows } = await db.query('select col, id, data::text as data from docs where (col, id) > ($1, $2) and col <> all($4::text[]) order by col, id limit $3', [ultimo[0], ultimo[1], lote, FORA_DAS_COPIAS]);
    if (!rows.length) return;
    yield rows;
    const u = rows[rows.length - 1]; ultimo = [u.col, u.id];
    if (rows.length < lote) return;
  }
}

// Texto JSON da cópia, aos pedaços. Mesmo formato de antes: { sistema, versao, geradoEm, colecoes, registros }.
export async function* textoCopia(db, contagem = {}) {
  yield `{"sistema":"softlasercrm","versao":1,"geradoEm":${JSON.stringify(new Date().toISOString())},"colecoes":{`;
  let atual = null; let n = 0;
  for await (const rows of lotesDocs(db)) {
    let parte = '';
    for (const r of rows) {
      if (r.col !== atual) { parte += `${atual === null ? '' : '],'}${JSON.stringify(r.col)}:[`; atual = r.col; } else parte += ',';
      const resto = r.data.trim().slice(1); // tira o "{" inicial para pôr o id na frente
      parte += `{"id":${JSON.stringify(r.id)}${resto.trim() === '}' ? '' : ','}${resto}`;
      n++;
    }
    yield parte;
  }
  contagem.registros = n;
  yield `${atual === null ? '' : ']'}},"registros":${n}}`;
}

export async function montarCopia(db) {
  let txt = '';
  for await (const p of textoCopia(db)) txt += p;
  return JSON.parse(txt);
}

// Cópia já compactada (gzip), gerada aos pedaços.
async function copiaCompactada(db) {
  const contagem = {};
  const gz = zlib.createGzip();
  const partes = [];
  gz.on('data', (c) => partes.push(c));
  const fim = new Promise((ok, falha) => { gz.on('end', ok); gz.on('error', falha); });
  for await (const t of textoCopia(db, contagem)) {
    if (!gz.write(t)) await new Promise((ok) => gz.once('drain', ok));
  }
  gz.end();
  await fim;
  return { corpo: Buffer.concat(partes), registros: contagem.registros };
}

export function s3Ligado(cfg) {
  const s = cfg.s3 || {};
  return !!(s.endpoint && s.bucket && s.chave && s.segredo);
}

// Envia o arquivo para o armazenamento externo (API compatível com S3).
export function enviarS3(cfg, nome, corpo) {
  const s = cfg.s3;
  const base = new URL(s.endpoint.includes('://') ? s.endpoint : `https://${s.endpoint}`);
  const caminho = `/${encodeURIComponent(s.bucket)}/${nome.split('/').map(encodeURIComponent).join('/')}`;
  const opts = aws4.sign({
    host: base.host, path: caminho, method: 'PUT', service: 's3', region: s.regiao || 'auto', body: corpo,
    headers: { 'Content-Type': 'application/gzip', 'Content-Length': corpo.length },
  }, { accessKeyId: s.chave, secretAccessKey: s.segredo });
  return new Promise((ok, falha) => {
    const r = https.request({ ...opts, protocol: 'https:', timeout: 60e3 }, (res) => {
      let txt = '';
      res.on('data', (c) => { txt += c; });
      res.on('end', () => (res.statusCode < 300 ? ok(nome) : falha(new Error(`armazenamento externo respondeu ${res.statusCode}: ${txt.slice(0, 200)}`))));
    });
    r.on('timeout', () => r.destroy(new Error('tempo esgotado')));
    r.on('error', falha);
    r.end(corpo);
  });
}

// Cria uma cópia e guarda no banco; se houver armazenamento externo, envia também.
// A cópia vai para o banco em pedaços de 1 MB: um campo único de ~16 MB (que o Postgres recebe como texto
// de ~32 MB) estourava a memória do banco pequeno e derrubava o sistema.
const PEDACO = 1024 * 1024;

export async function gerarCopia(db, cfg, { motivo = 'manual', usuario = null, log = console } = {}) {
  const dados = await copiaCompactada(db);
  const corpo = dados.corpo;
  const rows = await db.tx(async (q) => {
    const r = await q.query(
      "insert into copias (motivo, registros, tamanho, conteudo, criado_por) values ($1,$2,$3,'\\x'::bytea,$4) returning id, em",
      [motivo, dados.registros, corpo.length, usuario?.nome || null],
    );
    for (let i = 0, n = 0; i < corpo.length; i += PEDACO, n++) {
      await q.query('insert into copias_partes (copia_id, n, parte) values ($1,$2,$3)', [r.rows[0].id, n, corpo.subarray(i, i + PEDACO)]);
    }
    return r.rows;
  });
  const copia = { id: Number(rows[0].id), em: rows[0].em, motivo, registros: dados.registros, tamanho: corpo.length, externa: null };
  if (s3Ligado(cfg)) {
    const nome = `softlaser/${agoraLocal().dia}-${motivo}-${copia.id}.json.gz`;
    try {
      await enviarS3(cfg, nome, corpo);
      copia.externa = nome;
    } catch (e) {
      copia.externa = `ERRO: ${e.message}`.slice(0, 300);
      log.error?.(`Cópia externa falhou: ${e.message}`);
    }
    await db.query('update copias set externa = $1 where id = $2', [copia.externa, copia.id]);
  }
  // Mantém as N automáticas mais recentes e as 20 manuais/de restauração mais recentes.
  await db.query(
    `delete from copias where motivo = 'automática' and id not in (select id from copias where motivo = 'automática' order by id desc limit $1)`,
    [Math.max(3, cfg.copiaManter || 30)],
  );
  await db.query(`delete from copias where motivo <> 'automática' and id not in (select id from copias where motivo <> 'automática' order by id desc limit 20)`);
  return copia;
}

// Arquivo .json.gz da cópia (pedaços novos ou o campo único das cópias antigas).
export async function corpoCopia(db, id) {
  const { rows } = await db.query('select conteudo from copias where id = $1', [id]);
  if (!rows[0]) return null;
  const { rows: partes } = await db.query('select parte from copias_partes where copia_id = $1 order by n', [id]);
  return partes.length ? Buffer.concat(partes.map((p) => Buffer.from(p.parte))) : Buffer.from(rows[0].conteudo);
}

export async function lerCopia(db, id) {
  const corpo = await corpoCopia(db, id);
  if (!corpo) return null;
  return JSON.parse((await gunzip(corpo)).toString('utf8'));
}

export async function listarCopias(db) {
  const { rows } = await db.query('select id, em, motivo, registros, tamanho, criado_por, externa from copias order by id desc limit 100');
  return rows.map((r) => ({ ...r, id: Number(r.id) }));
}

// Substitui TODOS os dados pelos da cópia (logins e senhas não mudam). Antes, guarda uma cópia do estado atual.
export async function restaurar(db, cfg, colecoes, { usuario } = {}) {
  if (!colecoes || typeof colecoes !== 'object') throw Object.assign(new Error('Arquivo inválido: falta "colecoes".'), { statusCode: 400 });
  const linhas = [];
  for (const [col, docs] of Object.entries(colecoes)) {
    if (!colecaoValida(col) || FORA_DAS_COPIAS.includes(col) || !Array.isArray(docs)) continue;
    for (const d of docs) {
      if (!d || typeof d !== 'object' || !idValido(d.id)) continue;
      const { id, ...data } = d;
      if (col === 'config' && id !== 'clinica') continue;
      linhas.push([col, id, JSON.stringify(data)]);
    }
  }
  if (!linhas.length) throw Object.assign(new Error('A cópia não tem nenhum registro.'), { statusCode: 400 });
  const antes = await gerarCopia(db, cfg, { motivo: 'antes de restaurar', usuario });
  await db.tx(async (q) => {
    await q.query('delete from docs where col <> all($1::text[])', [FORA_DAS_COPIAS]);
    for (const [col, id, data] of linhas) {
      await q.query('insert into docs (col, id, data, atualizado_por) values ($1,$2,$3::jsonb,$4)', [col, id, data, usuario?.id || null]);
    }
  });
  return { registros: linhas.length, copiaAnterior: antes.id };
}

// Confere a cada 15 minutos; depois da hora marcada, faz a cópia do dia se ainda não existir.
export function iniciarAgendador(db, cfg, log) {
  if (!cfg.copiaAutomatica) return () => {};
  let rodando = false;
  const verificar = async () => {
    if (rodando) return;
    rodando = true;
    try {
      const { dia, hora } = agoraLocal();
      if (hora < cfg.copiaHora) return;
      const { rows } = await db.query("select em from copias where motivo = 'automática' order by id desc limit 1");
      if (rows[0] && agoraLocal(new Date(rows[0].em)).dia === dia) return;
      const c = await gerarCopia(db, cfg, { motivo: 'automática', log });
      log.info?.(`Cópia automática ${c.id} feita (${c.registros} registros).`);
    } catch (e) {
      log.error?.(`Cópia automática falhou: ${e.message}`);
    } finally {
      rodando = false;
    }
  };
  const t = setInterval(verificar, 15 * 60e3);
  t.unref?.();
  setTimeout(verificar, 30e3).unref?.();
  return () => clearInterval(t);
}
