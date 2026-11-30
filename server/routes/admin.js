import { Readable } from 'node:stream';
// Área da administração: logins da equipe, histórico, cópia de segurança e integrações.
import { gerarHash, senhaTemporaria, novoId } from '../seguranca.js';
import { papelDoUsuario, COLECOES, colecaoValida } from '../permissions.js';
import { idValido } from '../store.js';
import { normalizarLogin } from './auth.js';
import {
  textoCopia, gerarCopia, lerCopia, listarCopias, restaurar, s3Ligado,
} from '../copias.js';
import { exportarCliente, anonimizarCliente } from '../lgpd.js';

const LOGIN_OK = /^[a-z0-9._-]{3,40}$/;

export default async function rotasAdmin(app, { db, store, cfg }) {
  // Tudo aqui exige perfil de administração.
  app.addHook('preHandler', async (req, reply) => {
    if (papelDoUsuario(req.usuario, store.config()) !== 'admin') {
      return reply.code(403).send({ erro: 'Somente a administração pode fazer isso.', codigo: 'permissao' });
    }
  });

  const semHash = (u) => ({
    id: u.id, login: u.login, nome: u.nome, isOwner: u.is_owner, membroId: u.membro_id, ativo: u.ativo,
    trocarSenha: u.trocar_senha, ultimoLogin: u.ultimo_login, criadoEm: u.criado_em,
    bloqueado: !!(u.bloqueado_ate && new Date(u.bloqueado_ate) > new Date()),
  });

  app.get('/api/admin/usuarios', async () => {
    const { rows } = await db.query('select * from usuarios order by is_owner desc, nome');
    return rows.map(semHash);
  });

  // Cria o login de uma pessoa da equipe. A senha temporária aparece uma única vez.
  app.post('/api/admin/usuarios', async (req, reply) => {
    const { membroId, login } = req.body || {};
    const membro = (store.config().profissionais || []).find((p) => p.id === membroId);
    if (!membro) return reply.code(400).send({ erro: 'Salve a pessoa na equipe antes de criar o login.' });
    if (['agenda'].includes(membro.funcao)) return reply.code(400).send({ erro: 'Agendas extras (encaixe, avaliação) não têm login.' });
    const l = normalizarLogin(login);
    if (!LOGIN_OK.test(l)) return reply.code(400).send({ erro: 'Usuário: use de 3 a 40 letras minúsculas, números, ponto ou traço (sem espaço e sem acento).' });
    const { rows: ja } = await db.query('select id, login, membro_id from usuarios where login = $1 or membro_id = $2', [l, membroId]);
    if (ja.some((u) => u.login === l)) return reply.code(409).send({ erro: 'Já existe alguém com esse usuário.' });
    if (ja.some((u) => u.membro_id === membroId)) return reply.code(409).send({ erro: 'Essa pessoa já tem login.' });
    const senha = senhaTemporaria();
    const id = novoId();
    await db.query(
      'insert into usuarios (id, login, nome, senha_hash, membro_id, trocar_senha) values ($1,$2,$3,$4,$5,true)',
      [id, l, membro.nome || l, await gerarHash(senha), membroId],
    );
    await store.registrar({ usuario: req.usuario, acao: `criou o login "${l}" para ${membro.nome || ''}`, ip: req.ip });
    return { ok: true, id, login: l, senhaTemporaria: senha };
  });

  app.post('/api/admin/usuarios/:id/redefinir', async (req, reply) => {
    const { rows } = await db.query('select * from usuarios where id = $1', [req.params.id]);
    const u = rows[0];
    if (!u) return reply.code(404).send({ erro: 'Login não encontrado.' });
    const senha = senhaTemporaria();
    await db.query('update usuarios set senha_hash = $1, trocar_senha = true, falhas = 0, bloqueado_ate = null where id = $2', [await gerarHash(senha), u.id]);
    await db.query('delete from sessoes where usuario_id = $1', [u.id]);
    await store.registrar({ usuario: req.usuario, acao: `redefiniu a senha de "${u.login}"`, ip: req.ip });
    return { ok: true, login: u.login, senhaTemporaria: senha };
  });

  app.patch('/api/admin/usuarios/:id', async (req, reply) => {
    const { rows } = await db.query('select * from usuarios where id = $1', [req.params.id]);
    const u = rows[0];
    if (!u) return reply.code(404).send({ erro: 'Login não encontrado.' });
    const ativo = req.body?.ativo;
    if (typeof ativo !== 'boolean') return reply.code(400).send({ erro: 'Informe se o login fica ativo.' });
    if (u.is_owner && !ativo) return reply.code(400).send({ erro: 'O login principal da administração não pode ser desativado.' });
    await db.query('update usuarios set ativo = $1 where id = $2', [ativo, u.id]);
    if (!ativo) await db.query('delete from sessoes where usuario_id = $1', [u.id]);
    await store.registrar({ usuario: req.usuario, acao: `${ativo ? 'reativou' : 'desativou'} o login "${u.login}"`, ip: req.ip });
    return { ok: true };
  });

  app.delete('/api/admin/usuarios/:id', async (req, reply) => {
    const { rows } = await db.query('select * from usuarios where id = $1', [req.params.id]);
    const u = rows[0];
    if (!u) return reply.code(404).send({ erro: 'Login não encontrado.' });
    if (u.is_owner) return reply.code(400).send({ erro: 'O login principal da administração não pode ser apagado.' });
    await db.query('delete from usuarios where id = $1', [u.id]);
    await store.registrar({ usuario: req.usuario, acao: `apagou o login "${u.login}"`, ip: req.ip });
    return { ok: true };
  });

  // Histórico de alterações (quem fez o quê e quando).
  app.get('/api/admin/historico', async (req) => {
    const limite = Math.min(500, Math.max(10, Number(req.query?.limite) || 200));
    const { rows } = await db.query(
      `select id, em, usuario_nome, acao, col, doc_id, ip,
              (select array_agg(k) from (
                 select key as k from jsonb_each(coalesce(depois, '{}'::jsonb))
                 where coalesce(antes, '{}'::jsonb) -> key is distinct from value
                 union select key from jsonb_each(coalesce(antes, '{}'::jsonb)) where depois is not null and not (depois ? key)
               ) x) as campos
       from historico order by id desc limit $1`,
      [limite],
    );
    return rows;
  });

  // Cópia de segurança completa (exceto senhas), baixada na hora.
  app.get('/api/admin/backup', async (req, reply) => {
    await store.registrar({ usuario: req.usuario, acao: 'baixou a cópia de segurança', ip: req.ip });
    const nome = `softlaser-backup-${new Date().toISOString().slice(0, 10)}.json`;
    reply.header('Content-Disposition', `attachment; filename="${nome}"`).type('application/json; charset=utf-8');
    return reply.send(Readable.from(textoCopia(db)));
  });

  // Cópias guardadas no servidor (automáticas de todo dia e manuais).
  app.get('/api/admin/copias', async () => ({
    copias: await listarCopias(db),
    automatica: cfg.copiaAutomatica,
    hora: cfg.copiaHora,
    manter: cfg.copiaManter,
    externa: s3Ligado(cfg),
  }));

  app.post('/api/admin/copias', { config: { rateLimit: { max: 5, timeWindow: '1 minute' } } }, async (req) => {
    const c = await gerarCopia(db, cfg, { motivo: 'manual', usuario: req.usuario, log: req.log });
    await store.registrar({ usuario: req.usuario, acao: `fez a cópia de segurança nº ${c.id}`, ip: req.ip });
    return c;
  });

  app.get('/api/admin/copias/:id', async (req, reply) => {
    const dados = await lerCopia(db, Number(req.params.id) || 0);
    if (!dados) return reply.code(404).send({ erro: 'Cópia não encontrada.' });
    await store.registrar({ usuario: req.usuario, acao: `baixou a cópia de segurança nº ${req.params.id}`, ip: req.ip });
    reply.header('Content-Disposition', `attachment; filename="softlaser-copia-${Number(req.params.id)}-${String(dados.geradoEm).slice(0, 10)}.json"`);
    return dados;
  });

  // Restaurar: troca todos os dados pelos da cópia (do servidor ou de um arquivo enviado).
  async function aplicarRestauracao(req, colecoes, origem) {
    const r = await restaurar(db, cfg, colecoes, { usuario: req.usuario });
    await store.carregarConfig();
    await store.registrar({ usuario: req.usuario, acao: `restaurou ${origem} (${r.registros} registros; estado anterior guardado na cópia nº ${r.copiaAnterior})`, ip: req.ip });
    store.avisarTodos('recarregar', {});
    return { ok: true, ...r };
  }

  app.post('/api/admin/copias/:id/restaurar', async (req, reply) => {
    if (req.body?.confirmar !== 'RESTAURAR') return reply.code(400).send({ erro: 'Digite RESTAURAR para confirmar.' });
    const dados = await lerCopia(db, Number(req.params.id) || 0);
    if (!dados) return reply.code(404).send({ erro: 'Cópia não encontrada.' });
    return aplicarRestauracao(req, dados.colecoes, `a cópia nº ${Number(req.params.id)}`);
  });

  app.post('/api/admin/restaurar-arquivo', { bodyLimit: 60 * 1024 * 1024 }, async (req, reply) => {
    if (req.body?.confirmar !== 'RESTAURAR') return reply.code(400).send({ erro: 'Digite RESTAURAR para confirmar.' });
    return aplicarRestauracao(req, req.body?.colecoes, 'um arquivo de cópia');
  });

  // Situação do sistema para a administração (e para conferir se as cópias estão em dia).
  app.get('/api/admin/status', async (req) => {
    const { rows } = await db.query('select em, motivo, externa from copias order by id desc limit 1');
    const { rows: usu } = await db.query('select count(*)::int as n from usuarios where ativo');
    const { rows: reg } = await db.query('select count(*)::int as n from docs');
    return {
      versao: cfg.versao,
      banco: db.tipo,
      endereco: cfg.publicUrl || `${req.protocol}://${req.headers.host}`,
      https: (cfg.publicUrl || '').startsWith('https://') || req.protocol === 'https',
      producao: cfg.producao,
      ultimaCopia: rows[0] || null,
      copiaExterna: s3Ligado(cfg),
      loginsAtivos: usu[0].n,
      registros: reg[0].n,
    };
  });

  // LGPD: dados de uma cliente (pedido de acesso/portabilidade) e anonimização (pedido de eliminação).
  app.get('/api/admin/lgpd/clientes/:id', async (req, reply) => {
    if (!idValido(req.params.id)) return reply.code(400).send({ erro: 'Cliente inválida.' });
    const dados = await exportarCliente(db, req.params.id);
    if (!dados) return reply.code(404).send({ erro: 'Cliente não encontrada.' });
    await store.registrar({ usuario: req.usuario, acao: 'exportou os dados da cliente (LGPD)', col: 'clientes', id: req.params.id, ip: req.ip });
    reply.header('Content-Disposition', `attachment; filename="dados-cliente-${req.params.id}.json"`);
    return dados;
  });

  app.post('/api/admin/lgpd/clientes/:id/anonimizar', async (req, reply) => {
    if (!idValido(req.params.id)) return reply.code(400).send({ erro: 'Cliente inválida.' });
    if (req.body?.confirmar !== 'ANONIMIZAR') return reply.code(400).send({ erro: 'Digite ANONIMIZAR para confirmar.' });
    const r = await anonimizarCliente(db, store, req.params.id, { usuario: req.usuario, ip: req.ip, forcar: req.body?.forcar === true });
    if (r.erro) return reply.code(r.code || 400).send({ erro: r.erro, pendentes: r.pendentes });
    return { ok: true, ...r };
  });

  // Importa uma cópia de segurança ou os dados exportados do protótipo. Mescla: registros com o
  // mesmo identificador são substituídos, os demais ficam como estão.
  app.post('/api/admin/importar', { bodyLimit: 60 * 1024 * 1024 }, async (req, reply) => {
    const colecoes = req.body?.colecoes;
    if (!colecoes || typeof colecoes !== 'object') return reply.code(400).send({ erro: 'Arquivo inválido: falta "colecoes".' });
    const resumo = {};
    for (const [col, docs] of Object.entries(colecoes)) {
      if (!colecaoValida(col) || !Array.isArray(docs)) continue;
      let n = 0;
      for (const d of docs) {
        if (!d || typeof d !== 'object' || !idValido(d.id)) continue;
        const { id, ...data } = d;
        if (col === 'config' && id !== 'clinica') continue;
        await db.query(
          `insert into docs (col, id, data, atualizado_por) values ($1,$2,$3::jsonb,$4)
           on conflict (col, id) do update set data = excluded.data, atualizado_em = now(), atualizado_por = excluded.atualizado_por`,
          [col, id, JSON.stringify(data), req.usuario.id],
        );
        n++;
      }
      resumo[col] = n;
    }
    await store.carregarConfig();
    await store.registrar({ usuario: req.usuario, acao: `importou dados (${Object.entries(resumo).map(([c, n]) => `${c}: ${n}`).join(', ')})`, ip: req.ip });
    store.avisarTodos('recarregar', {});
    return { ok: true, resumo };
  });

  app.get('/api/admin/integracoes', async (req) => {
    const base = cfg.publicUrl || `${req.protocol}://${req.headers.host}`;
    const { rows } = await db.query('select id, provedor, recebido_em, valido, resultado from webhook_eventos order by id desc limit 30');
    return {
      pagolivre: { configurado: !!cfg.webhookSecrets.pagolivre, url: `${base}/api/webhooks/pagolivre` },
      afinz: { configurado: !!cfg.webhookSecrets.afinz, url: `${base}/api/webhooks/afinz` },
      nfse: { configurado: false },
      eventos: rows,
      colecoes: Object.keys(COLECOES).length,
    };
  });
}
