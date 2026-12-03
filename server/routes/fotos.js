// Fotos de antes e depois da cliente (prontuário). São dados pessoais sensíveis: só quem tem o módulo
// "anamnese" envia, vê e apaga. A imagem fica guardada à parte ("fotosArquivos") para não pesar no
// carregamento do sistema; a coleção "fotos" guarda só os dados da foto (data, área, momento).
// As duas entram nas cópias de segurança.
import { papelDoUsuario, pode } from '../permissions.js';
import { idValido } from '../store.js';
import { novoId } from '../seguranca.js';

const TIPOS = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const MAX_BYTES = 2 * 1024 * 1024;
const MOMENTOS = ['antes', 'durante', 'depois'];
const DATA_OK = /^\d{4}-\d{2}-\d{2}$/;
const texto = (v, max) => String(v ?? '').replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, max);

export default async function rotasFotos(app, { db, store }) {
  const autorizado = (req, reply) => {
    const papel = papelDoUsuario(req.usuario, store.config());
    if (!pode(papel, 'anamnese', store.config())) { reply.code(403).send({ erro: 'Seu perfil não tem acesso às fotos das clientes.', codigo: 'permissao' }); return false; }
    return true;
  };

  app.post('/api/fotos', { bodyLimit: 4 * 1024 * 1024, config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (req, reply) => {
    if (!autorizado(req, reply)) return;
    const b = req.body || {};
    if (!idValido(b.clienteId) || !(await store.obter('clientes', b.clienteId))) return reply.code(400).send({ erro: 'Cliente não encontrada.' });
    const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(b.imagem || ''));
    if (!m) return reply.code(400).send({ erro: 'Envie uma imagem JPG, PNG ou WEBP.' });
    const bytes = Buffer.from(m[2], 'base64');
    if (!bytes.length || bytes.length > MAX_BYTES) return reply.code(413).send({ erro: 'A imagem é grande demais (máximo de 2 MB).' });
    // Confere a assinatura do arquivo: o tipo declarado precisa bater com o conteúdo.
    const ok = (m[1] === 'image/jpeg' && bytes[0] === 0xff && bytes[1] === 0xd8)
      || (m[1] === 'image/png' && bytes.subarray(1, 4).toString() === 'PNG')
      || (m[1] === 'image/webp' && bytes.subarray(8, 12).toString() === 'WEBP');
    if (!ok) return reply.code(400).send({ erro: 'O arquivo não parece ser uma imagem válida.' });
    const id = novoId();
    const meta = {
      clienteId: b.clienteId,
      data: DATA_OK.test(b.data) ? b.data : new Date().toISOString().slice(0, 10),
      areaId: idValido(b.areaId) ? b.areaId : '',
      momento: MOMENTOS.includes(b.momento) ? b.momento : 'durante',
      sessao: Number.isInteger(+b.sessao) && +b.sessao > 0 && +b.sessao < 100 ? +b.sessao : null,
      legenda: texto(b.legenda, 200),
      pasta: texto(b.pasta, 60),
      tipo: m[1], bytes: bytes.length,
      largura: Math.min(10000, Math.max(0, +b.largura || 0)), altura: Math.min(10000, Math.max(0, +b.altura || 0)),
      criadoEm: new Date().toISOString(), criadoPor: req.usuario.nome,
    };
    await db.query(
      'insert into docs (col, id, data, atualizado_por) values ($1, $2, $3::jsonb, $4)',
      ['fotosArquivos', id, JSON.stringify({ clienteId: b.clienteId, tipo: m[1], dados: m[2] }), req.usuario.id],
    );
    await store.gravar('fotos', id, () => meta, { usuario: req.usuario, ip: req.ip, acao: 'adicionou foto da cliente' });
    return { ok: true, id };
  });

  app.get('/api/fotos/:id', async (req, reply) => {
    if (!autorizado(req, reply)) return;
    if (!idValido(req.params.id)) return reply.code(400).send({ erro: 'Identificador inválido.' });
    const { rows } = await db.query("select data from docs where col = 'fotosArquivos' and id = $1", [req.params.id]);
    if (!rows[0]) return reply.code(404).send({ erro: 'Foto não encontrada.' });
    const { tipo, dados } = rows[0].data;
    if (!TIPOS[tipo]) return reply.code(404).send({ erro: 'Foto não encontrada.' });
    return reply.header('Cache-Control', 'private, max-age=86400').header('Content-Disposition', `inline; filename="foto-${req.params.id}.${TIPOS[tipo]}"`).type(tipo).send(Buffer.from(dados, 'base64'));
  });

  app.patch('/api/fotos/:id', async (req, reply) => {
    if (!autorizado(req, reply)) return;
    if (!idValido(req.params.id) || !(await store.obter('fotos', req.params.id))) return reply.code(404).send({ erro: 'Foto não encontrada.' });
    const b = req.body || {};
    const mud = {};
    if (DATA_OK.test(b.data)) mud.data = b.data;
    if (b.areaId === '' || idValido(b.areaId)) mud.areaId = b.areaId;
    if (MOMENTOS.includes(b.momento)) mud.momento = b.momento;
    if ('sessao' in b) mud.sessao = Number.isInteger(+b.sessao) && +b.sessao > 0 && +b.sessao < 100 ? +b.sessao : null;
    if ('legenda' in b) mud.legenda = texto(b.legenda, 200);
    if ('pasta' in b) mud.pasta = texto(b.pasta, 60);
    await store.gravar('fotos', req.params.id, (a) => ({ ...a, ...mud }), { usuario: req.usuario, ip: req.ip, acao: 'editou dados da foto' });
    return { ok: true };
  });

  app.delete('/api/fotos/:id', async (req, reply) => {
    if (!autorizado(req, reply)) return;
    if (!idValido(req.params.id)) return reply.code(400).send({ erro: 'Identificador inválido.' });
    await db.query("delete from docs where col = 'fotosArquivos' and id = $1", [req.params.id]);
    if (await store.obter('fotos', req.params.id)) await store.apagar('fotos', req.params.id, { usuario: req.usuario, ip: req.ip });
    return { ok: true };
  });
}
