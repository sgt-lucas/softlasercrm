// Arquivos da cliente (exames, laudos, termos em papel escaneados) e assinaturas da cliente nas sessões.
// Os arquivos ficam guardados à parte ("arquivosDados", "assinaturasSessao") para não pesar no carregamento
// do sistema; a coleção "arquivos" guarda só os dados (nome, pasta, tamanho). Tudo entra nas cópias de segurança
// e é apagado na anonimização (LGPD).
import { papelDoUsuario, pode } from '../permissions.js';
import { idValido } from '../store.js';
import { novoId } from '../seguranca.js';

const TIPOS = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const MAX_BYTES = 5 * 1024 * 1024;
const MAX_ASSINATURA = 300 * 1024;
const texto = (v, max) => String(v ?? '').replace(/[\u0000-\u001f<>"\\/]/g, ' ').trim().slice(0, max);

// Confere a assinatura do arquivo: o tipo declarado precisa bater com o conteúdo.
export function conteudoConfere(tipo, b) {
  if (tipo === 'application/pdf') return b.subarray(0, 4).toString() === '%PDF';
  if (tipo === 'image/jpeg') return b[0] === 0xff && b[1] === 0xd8;
  if (tipo === 'image/png') return b.subarray(1, 4).toString() === 'PNG';
  if (tipo === 'image/webp') return b.subarray(8, 12).toString() === 'WEBP';
  return false;
}

export default async function rotasArquivos(app, { db, store }) {
  const permite = (req, reply, modulos, msg) => {
    const papel = papelDoUsuario(req.usuario, store.config());
    if (!modulos.some((m) => pode(papel, m, store.config()))) { reply.code(403).send({ erro: msg, codigo: 'permissao' }); return false; }
    return true;
  };
  const nosArquivos = (req, reply) => permite(req, reply, ['clientes'], 'Seu perfil não tem acesso aos arquivos das clientes.');

  app.post('/api/arquivos', { bodyLimit: 8 * 1024 * 1024, config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (req, reply) => {
    if (!nosArquivos(req, reply)) return;
    const b = req.body || {};
    if (!idValido(b.clienteId) || !(await store.obter('clientes', b.clienteId))) return reply.code(400).send({ erro: 'Cliente não encontrada.' });
    const m = /^data:(application\/pdf|image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(b.arquivo || ''));
    if (!m) return reply.code(400).send({ erro: 'Envie um PDF ou uma imagem (JPG, PNG ou WEBP).' });
    const bytes = Buffer.from(m[2], 'base64');
    if (!bytes.length || bytes.length > MAX_BYTES) return reply.code(413).send({ erro: 'O arquivo é grande demais (máximo de 5 MB).' });
    if (!conteudoConfere(m[1], bytes)) return reply.code(400).send({ erro: 'O conteúdo do arquivo não confere com o tipo.' });
    const id = novoId();
    const meta = {
      clienteId: b.clienteId,
      nome: texto(b.nome, 120) || `arquivo.${TIPOS[m[1]]}`,
      pasta: texto(b.pasta, 60),
      descricao: texto(b.descricao, 200),
      tipo: m[1], bytes: bytes.length,
      criadoEm: new Date().toISOString(), criadoPor: req.usuario.nome,
    };
    await db.query('insert into docs (col, id, data, atualizado_por) values ($1, $2, $3::jsonb, $4)',
      ['arquivosDados', id, JSON.stringify({ clienteId: b.clienteId, tipo: m[1], dados: m[2] }), req.usuario.id]);
    await store.gravar('arquivos', id, () => meta, { usuario: req.usuario, ip: req.ip, acao: 'anexou arquivo da cliente' });
    return { ok: true, id };
  });

  app.get('/api/arquivos/:id', async (req, reply) => {
    if (!nosArquivos(req, reply)) return;
    if (!idValido(req.params.id)) return reply.code(400).send({ erro: 'Identificador inválido.' });
    const meta = await store.obter('arquivos', req.params.id);
    const { rows } = await db.query("select data from docs where col = 'arquivosDados' and id = $1", [req.params.id]);
    if (!rows[0] || !meta || !TIPOS[rows[0].data.tipo]) return reply.code(404).send({ erro: 'Arquivo não encontrado.' });
    const { tipo, dados } = rows[0].data;
    const nome = String(meta.nome || 'arquivo').replace(/[^\w.\- ]/g, '_');
    return reply.header('Cache-Control', 'private, max-age=3600').header('X-Content-Type-Options', 'nosniff')
      .header('Content-Disposition', `${req.query?.baixar ? 'attachment' : 'inline'}; filename="${nome}"`).type(tipo).send(Buffer.from(dados, 'base64'));
  });

  app.patch('/api/arquivos/:id', async (req, reply) => {
    if (!nosArquivos(req, reply)) return;
    if (!idValido(req.params.id) || !(await store.obter('arquivos', req.params.id))) return reply.code(404).send({ erro: 'Arquivo não encontrado.' });
    const b = req.body || {};
    const mud = {};
    if ('nome' in b && texto(b.nome, 120)) mud.nome = texto(b.nome, 120);
    if ('pasta' in b) mud.pasta = texto(b.pasta, 60);
    if ('descricao' in b) mud.descricao = texto(b.descricao, 200);
    await store.gravar('arquivos', req.params.id, (a) => ({ ...a, ...mud }), { usuario: req.usuario, ip: req.ip, acao: 'editou dados do arquivo' });
    return { ok: true };
  });

  app.delete('/api/arquivos/:id', async (req, reply) => {
    if (!nosArquivos(req, reply)) return;
    if (!idValido(req.params.id)) return reply.code(400).send({ erro: 'Identificador inválido.' });
    await db.query("delete from docs where col = 'arquivosDados' and id = $1", [req.params.id]);
    if (await store.obter('arquivos', req.params.id)) await store.apagar('arquivos', req.params.id, { usuario: req.usuario, ip: req.ip });
    return { ok: true };
  });

  // Assinatura da cliente na sessão (evolução). Uma por agendamento; assinar de novo substitui.
  app.post('/api/assinaturas', { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (req, reply) => {
    if (!permite(req, reply, ['agenda'], 'Seu perfil não registra sessões.')) return;
    const b = req.body || {};
    const ag = idValido(b.agendamentoId) ? await store.obter('agendamentos', b.agendamentoId) : null;
    if (!ag) return reply.code(400).send({ erro: 'Agendamento não encontrado.' });
    const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(String(b.imagem || ''));
    const bytes = m ? Buffer.from(m[1], 'base64') : null;
    if (!bytes || !bytes.length || !conteudoConfere('image/png', bytes)) return reply.code(400).send({ erro: 'Assinatura inválida.' });
    if (bytes.length > MAX_ASSINATURA) return reply.code(413).send({ erro: 'Assinatura grande demais.' });
    await db.query(
      `insert into docs (col, id, data, atualizado_por) values ('assinaturasSessao', $1, $2::jsonb, $3)
       on conflict (col, id) do update set data = excluded.data, atualizado_por = excluded.atualizado_por`,
      [b.agendamentoId, JSON.stringify({ clienteId: ag.clienteId, dados: m[1], em: new Date().toISOString(), por: req.usuario.nome }), req.usuario.id],
    );
    return { ok: true };
  });

  app.get('/api/assinaturas/:id', async (req, reply) => {
    if (!permite(req, reply, ['agenda', 'anamnese', 'clientes'], 'Seu perfil não vê as sessões.')) return;
    if (!idValido(req.params.id)) return reply.code(400).send({ erro: 'Identificador inválido.' });
    const { rows } = await db.query("select data from docs where col = 'assinaturasSessao' and id = $1", [req.params.id]);
    if (!rows[0]) return reply.code(404).send({ erro: 'Assinatura não encontrada.' });
    return reply.header('Cache-Control', 'private, max-age=3600').type('image/png').send(Buffer.from(rows[0].data.dados, 'base64'));
  });
}
