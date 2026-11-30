// Contratos e termos assinados no sistema antigo (PDF). Ficam guardados à parte ("contratosArquivos"),
// para não pesar no carregamento do sistema; a venda guarda só a lista (contrato.arquivos).
// Envio: só a administração, pela tela de migração. Leitura: quem trabalha com vendas.
import crypto from 'node:crypto';
import { papelDoUsuario, pode } from '../permissions.js';
import { idValido } from '../store.js';

const MAX_PDF = 5 * 1024 * 1024;
const hash = (...p) => crypto.createHash('sha1').update(p.map((x) => String(x ?? '')).join('|')).digest('hex').slice(0, 16);
const semAcento = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '');
const norm = (s) => semAcento(s).toLowerCase().replace(/[^a-z0-9]/g, '');

// "venda-16400-contrato.pdf", "16400_termo.pdf", "contrato 16400.pdf" → { codigo: '16400', tipo }
export function lerNomeContrato(nome) {
  const base = String(nome || '').split(/[\\/]/).pop().replace(/\.pdf$/i, '');
  const m = base.match(/(\d{1,9})/);
  if (!m) return null;
  const t = norm(base);
  const tipo = /termo|ciencia/.test(t) ? 'termo' : 'contrato';
  return { codigo: m[1], tipo };
}

export default async function rotasContratosArquivos(app, { db, store }) {
  // Recebe alguns PDFs por vez (a tela manda em lotes). Liga cada um à venda pelo código antigo.
  app.post('/api/admin/migracao/contratos', { bodyLimit: 40 * 1024 * 1024 }, async (req, reply) => {
    if (papelDoUsuario(req.usuario, store.config()) !== 'admin') return reply.code(403).send({ erro: 'Somente a administração pode fazer isso.', codigo: 'permissao' });
    const lista = Array.isArray(req.body?.arquivos) ? req.body.arquivos : [];
    if (!lista.length || lista.length > 200) return reply.code(400).send({ erro: 'Envie de 1 a 200 PDFs por vez.' });
    const aplicar = req.body.aplicar === true;
    const res = { ok: 0, semVenda: [], invalidos: [], repetidos: 0 };
    for (const a of lista) {
      const nome = String(a?.nome || '').slice(0, 200);
      const info = lerNomeContrato(nome);
      if (!info) { res.invalidos.push({ nome, motivo: 'O nome do arquivo não tem o número da venda' }); continue; }
      const bytes = Buffer.from(String(a?.arquivo || ''), 'base64');
      if (!bytes.length || bytes.subarray(0, 4).toString() !== '%PDF') { res.invalidos.push({ nome, motivo: 'Não é um PDF' }); continue; }
      if (bytes.length > MAX_PDF) { res.invalidos.push({ nome, motivo: 'PDF maior que 5 MB' }); continue; }
      const vendaId = 'mig-v-' + hash('v' + norm(info.codigo));
      const venda = await store.obter('vendas', vendaId);
      if (!venda) { res.semVenda.push({ nome, codigo: info.codigo }); continue; }
      const id = 'mig-ct-' + hash(info.codigo, info.tipo);
      const ja = (venda.contrato?.arquivos || []).some((x) => x.id === id);
      if (ja) res.repetidos++;
      res.ok++;
      if (!aplicar) continue;
      await db.query(
        `insert into docs (col, id, data, atualizado_por) values ('contratosArquivos', $1, $2::jsonb, $3)
         on conflict (col, id) do update set data = excluded.data, atualizado_por = excluded.atualizado_por`,
        [id, JSON.stringify({ vendaId, clienteId: venda.clienteId, tipo: info.tipo, nome, bytes: bytes.length, dados: bytes.toString('base64') }), req.usuario.id],
      );
      if (!ja) {
        const rotulo = info.tipo === 'termo' ? 'Termo de ciência (sistema antigo)' : 'Contrato (sistema antigo)';
        await store.gravar('vendas', vendaId, (v) => ({ ...v, contrato: { ...(v.contrato || {}), arquivos: [...(v.contrato?.arquivos || []).filter((x) => x.id !== id), { id, tipo: info.tipo, nome: rotulo }] } }),
          { usuario: req.usuario, ip: req.ip, acao: 'anexou contrato do sistema antigo' });
      }
    }
    return res;
  });

  app.get('/api/contratos-arquivos/:id', async (req, reply) => {
    const papel = papelDoUsuario(req.usuario, store.config());
    if (!pode(papel, 'pacotes', store.config()) && !pode(papel, 'clientes', store.config())) return reply.code(403).send({ erro: 'Seu perfil não tem acesso aos contratos.', codigo: 'permissao' });
    if (!idValido(req.params.id)) return reply.code(400).send({ erro: 'Identificador inválido.' });
    const { rows } = await db.query("select data from docs where col = 'contratosArquivos' and id = $1", [req.params.id]);
    if (!rows[0]) return reply.code(404).send({ erro: 'Contrato não encontrado.' });
    const { dados, tipo } = rows[0].data;
    return reply.header('Cache-Control', 'private, max-age=86400').header('Content-Disposition', `inline; filename="${tipo || 'contrato'}-${req.params.id}.pdf"`).type('application/pdf').send(Buffer.from(dados, 'base64'));
  });
}
