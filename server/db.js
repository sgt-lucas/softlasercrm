// Acesso ao banco. Duas opções com o mesmo SQL:
//  - PostgreSQL (quando DATABASE_URL está definida), para Docker e servidor;
//  - PGlite (PostgreSQL embutido, salvo na pasta ./dados), para testar no PC sem instalar banco.
import fs from 'node:fs';
import pg from 'pg';

const MIGRACOES = [
  `create table if not exists docs (
     col text not null,
     id text not null,
     data jsonb not null,
     criado_em timestamptz not null default now(),
     atualizado_em timestamptz not null default now(),
     atualizado_por text,
     primary key (col, id)
   );
   create table if not exists usuarios (
     id text primary key,
     login text not null unique,
     nome text not null,
     senha_hash text not null,
     is_owner boolean not null default false,
     membro_id text,
     ativo boolean not null default true,
     trocar_senha boolean not null default false,
     falhas int not null default 0,
     bloqueado_ate timestamptz,
     ultimo_login timestamptz,
     criado_em timestamptz not null default now()
   );
   create table if not exists sessoes (
     token_hash text primary key,
     usuario_id text not null references usuarios(id) on delete cascade,
     criado_em timestamptz not null default now(),
     expira_em timestamptz not null,
     ip text,
     user_agent text
   );
   create table if not exists historico (
     id bigserial primary key,
     em timestamptz not null default now(),
     usuario_id text,
     usuario_nome text,
     acao text not null,
     col text,
     doc_id text,
     antes jsonb,
     depois jsonb,
     ip text
   );
   create index if not exists historico_em on historico (em desc);
   create table if not exists links_assinatura (
     token_hash text primary key,
     col text not null,
     doc_id text not null,
     texto text not null,
     texto_hash text not null,
     criado_por text,
     criado_em timestamptz not null default now(),
     expira_em timestamptz not null,
     usado_em timestamptz
   );
   create table if not exists webhook_eventos (
     id bigserial primary key,
     provedor text not null,
     recebido_em timestamptz not null default now(),
     valido boolean not null,
     resultado text,
     payload jsonb,
     headers jsonb
   );`,
  // Cópias de segurança guardadas no próprio banco (comprimidas). "externa" = também enviada para fora.
  `create table if not exists copias (
     id bigserial primary key,
     em timestamptz not null default now(),
     motivo text not null,
     registros int not null,
     tamanho int not null,
     conteudo bytea not null,
     criado_por text,
     externa text
   );
   create index if not exists copias_em on copias (em desc);`,
  // Credenciais das integrações (Mercado Pago, emissor de nota), cifradas e nunca enviadas às telas.
  `create table if not exists segredos (
     chave text primary key,
     valor text not null,
     atualizado_em timestamptz not null default now(),
     atualizado_por text
   );`,
  // Numeração sequencial (ex.: número da DPS da nota fiscal), sem repetir nem com dois cliques ao mesmo tempo.
  `create table if not exists contadores (
     nome text primary key,
     valor bigint not null
     );`,
  // Importações do sistema antigo: guarda o que cada lote criou ou alterou, para poder desfazer.
  `create table if not exists importacoes (
     id text primary key,
     em timestamptz not null default now(),
     usuario_id text,
     usuario_nome text,
     tipo text not null,
     arquivo text,
     resumo jsonb,
     itens jsonb not null,
     desfeito_em timestamptz
   );`,
  // Parcelas pagas importadas do sistema antigo já foram confirmadas lá: passam a "conferidas" (validado).
  `update docs set data = data || jsonb_build_object('status', 'validado', 'validadoEm', coalesce(nullif(data->>'pagoEm', ''), data->>'vencimento', ''))
     where col = 'pagamentos' and data->>'importado' = 'true' and data->>'status' = 'pago';`,
  // Verificação em 2 etapas (código do aplicativo no celular). Segredos guardados cifrados.
  `alter table usuarios add column if not exists totp_segredo text;
   alter table usuarios add column if not exists totp_pendente text;
   alter table usuarios add column if not exists totp_ultimo bigint not null default -1;`,
  // Baixas automáticas do Mercado Pago (conferidas na API dele) já valem como conferidas: saem de "A validar".
  `update docs set data = data || jsonb_build_object('status', 'validado', 'validadoEm', coalesce(nullif(data->>'pagoEm', ''), ''), 'validadoPor', 'Mercado Pago (automático)')
     where col = 'pagamentos' and data->>'status' = 'pago' and data->'baixaAutomatica'->>'provedor' in ('mercadopago', 'mercadopago-point');`,
  // Número da venda (vai no contrato, no termo e no resumo, como o "código da venda" do sistema antigo).
  // Começa em 20001 para não confundir com os códigos do sistema antigo; as vendas já lançadas aqui ganham número
  // pela ordem em que foram criadas. Vendas importadas continuam com o código antigo.
  `insert into contadores (nome, valor) values ('venda_numero', 20000) on conflict (nome) do nothing;
   with semnum as (
     select id, row_number() over (order by coalesce(data->>'criadoTs', data->>'criadoEm', ''), id) as n from docs
      where col = 'vendas' and coalesce(data->>'numero', '') = '' and coalesce(data->>'codigoAntigo', '') = '' and coalesce(data->>'importado', '') <> 'true'
   ), base as (select valor from contadores where nome = 'venda_numero'),
   upd as (
     update docs d set data = d.data || jsonb_build_object('numero', ((select valor from base) + s.n)::text)
       from semnum s where d.col = 'vendas' and d.id = s.id returning 1
   )
   update contadores set valor = valor + (select count(*) from upd) where nome = 'venda_numero';`,
  // Cópias de segurança em pedaços de 1 MB (um campo único grande derrubava o banco pequeno).
  `create table if not exists copias_partes (
     copia_id bigint not null references copias(id) on delete cascade,
     n int not null,
     parte bytea not null,
     primary key (copia_id, n)
   );`,
  // Entrar com Face ID ou digital (chave de acesso): só a chave pública do aparelho fica aqui; a privada nunca sai dele.
  // desafios_chave guarda por 5 minutos o que o aparelho precisa assinar (cada um vale uma vez só).
  `create table if not exists chaves_acesso (
     id text primary key,
     usuario_id text not null references usuarios(id) on delete cascade,
     credencial text not null unique,
     chave_publica text not null,
     contador bigint not null default 0,
     nome text not null,
     criado_em timestamptz not null default now(),
     usado_em timestamptz
   );
   create table if not exists desafios_chave (
     desafio text primary key,
     usuario_id text references usuarios(id) on delete cascade,
     expira_em timestamptz not null
   );`,
  // Central de avisos: um aviso por pessoa, guardado 90 dias. item_* diz o que o toque abre.
  `create table if not exists avisos (
     id bigserial primary key,
     usuario_id text not null references usuarios(id) on delete cascade,
     em timestamptz not null default now(),
     titulo text not null,
     corpo text not null default '',
     url text not null default '/sistema',
     item_tipo text,
     item_id text,
     lido_em timestamptz,
     resolvido_em timestamptz
   );
   create index if not exists avisos_usuario on avisos (usuario_id, em desc);`,
];

function envolver(exec, query, tx, close, tipo) {
  return {
    tipo,
    query: (sql, params) => query(sql, params),
    exec,
    tx,
    close,
  };
}

export async function abrirBanco(cfg) {
  let db;
  if (cfg.databaseUrl) {
    const pool = new pg.Pool({ connectionString: cfg.databaseUrl, max: 10, ...(cfg.databaseSsl ? { ssl: { rejectUnauthorized: false } } : {}) });
    // Sem isto, uma conexão parada que o banco derruba (reinício, manutenção) encerrava o sistema inteiro.
    pool.on('error', (e) => console.error(`Conexão com o banco caiu: ${e.message}`));
    db = envolver(
      (sql) => pool.query(sql),
      (sql, p) => pool.query(sql, p),
      async (fn) => {
        const c = await pool.connect();
        try {
          await c.query('begin');
          const r = await fn({ query: (s, p) => c.query(s, p), exec: (s) => c.query(s) });
          await c.query('commit');
          return r;
        } catch (e) {
          await c.query('rollback').catch(() => {});
          throw e;
        } finally {
          c.release();
        }
      },
      () => pool.end(),
      'postgres',
    );
  } else {
    const { PGlite } = await import('@electric-sql/pglite');
    let alvo = cfg.dataDir;
    if (alvo !== 'memory://') fs.mkdirSync(alvo, { recursive: true });
    const lite = alvo === 'memory://' ? new PGlite() : new PGlite(alvo);
    await lite.waitReady;
    db = envolver(
      (sql) => lite.exec(sql),
      (sql, p) => lite.query(sql, p),
      (fn) => lite.transaction((t) => fn({ query: (s, p) => t.query(s, p), exec: (s) => t.exec(s) })),
      () => lite.close(),
      'pglite',
    );
  }
  await db.exec('create table if not exists migracoes (n int primary key, em timestamptz not null default now())');
  const feitas = new Set((await db.query('select n from migracoes')).rows.map((r) => r.n));
  for (let i = 0; i < MIGRACOES.length; i++) {
    if (feitas.has(i + 1)) continue;
    // Cada migração roda numa transação: se falhar no meio, nada fica pela metade (o banco volta como estava).
    // Trava do banco: se duas cópias do sistema ligarem juntas (atualização sem parada), só uma
    // aplica a migração; a outra espera e, ao ver que já foi feita, pula.
    await db.tx(async (q) => {
      await q.query('select pg_advisory_xact_lock(7271501)');
      if ((await q.query('select 1 from migracoes where n = $1', [i + 1])).rows.length) return;
      await q.exec(MIGRACOES[i]);
      await q.query('insert into migracoes (n) values ($1)', [i + 1]);
    });
  }
  return db;
}
