// Nota fiscal de serviço (NFS-e Padrão Nacional) emitida direto na API do governo.
import {
  AMBIENTES, ErroNfse, lerCertificado, montarDps, montarCancelamento, assinar, criarClienteNfse,
} from '../nfse.js';
import { podeEscrever, podeLer, papelDoUsuario } from '../permissions.js';
import { idValido } from '../store.js';
import { htmlDanfse } from '../danfse.js';

const soDig = (s) => String(s || '').replace(/\D/g, '');
const hoje = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });

// Padrões para a clínica (Brasília, Simples Nacional, depilação: LC 116 item 06.02).
export const NFSE_PADRAO = {
  ambiente: 'homologacao', municipio: '5300108', opSimpNac: '3', regApTribSN: '1', pTotTribSN: 6,
  cTribNac: '060201', cNBS: '', serie: '900', descricao: 'Serviço de depilação a laser', cnpj: '', im: '',
};

export default async function rotasNotas(app, { db, cfg, store, segredos }) {
  const papel = (req) => papelDoUsuario(req.usuario, store.config());
  const soAdmin = async (req, reply) => {
    if (papel(req) !== 'admin') return reply.code(403).send({ erro: 'Somente a administração pode fazer isso.', codigo: 'permissao' });
  };
  const conf = () => ({ ...NFSE_PADRAO, ...(store.config().nfse || {}) });
  const falha = (reply, e) => {
    if (e instanceof ErroNfse) return reply.code(e.status === 404 ? 404 : 422).send({ erro: e.message });
    throw e;
  };
  async function certificado() {
    const pfx = await segredos.ler('nfse_pfx');
    if (!pfx) throw new ErroNfse('O certificado digital ainda não foi enviado. A administração envia em Configurações > Integrações > Nota fiscal.');
    return lerCertificado(pfx, await segredos.ler('nfse_senha'));
  }
  async function proximoNumero(chave) {
    return db.tx(async (q) => {
      await q.query('insert into contadores (nome, valor) values ($1, 0) on conflict (nome) do nothing', [chave]);
      const { rows } = await q.query('update contadores set valor = valor + 1 where nome = $1 returning valor', [chave]);
      return Number(rows[0].valor);
    });
  }

  // ---------- Configuração (administração) ----------
  app.get('/api/admin/nfse', { preHandler: soAdmin }, async () => {
    const c = conf();
    let cert = null;
    const pfx = await segredos.ler('nfse_pfx');
    if (pfx) {
      try { const x = lerCertificado(pfx, await segredos.ler('nfse_senha')); cert = { titular: x.titular, cnpj: x.cnpj, validoAte: x.validoAte, ok: true }; } catch (e) { cert = { ok: false, erro: e.message }; }
    }
    const { rows } = await db.query("select nome, valor from contadores where nome like 'dps_%'");
    return { config: c, certificado: cert, ambientes: Object.fromEntries(Object.entries(AMBIENTES).map(([k, v]) => [k, v.nome])), contadores: Object.fromEntries(rows.map((r) => [r.nome, Number(r.valor)])) };
  });

  app.put('/api/admin/nfse', { preHandler: soAdmin }, async (req, reply) => {
    const b = req.body || {};
    const c = { ...conf() };
    if (b.ambiente !== undefined) { if (!AMBIENTES[b.ambiente]) return reply.code(400).send({ erro: 'Ambiente inválido.' }); c.ambiente = b.ambiente; }
    if (b.cnpj !== undefined) { const v = soDig(b.cnpj); if (v && v.length !== 14) return reply.code(400).send({ erro: 'CNPJ precisa ter 14 números.' }); c.cnpj = v; }
    if (b.im !== undefined) c.im = soDig(b.im).slice(0, 15);
    if (b.municipio !== undefined) { const v = soDig(b.municipio); if (v.length !== 7) return reply.code(400).send({ erro: 'Código IBGE do município tem 7 números (Brasília: 5300108).' }); c.municipio = v; }
    if (b.opSimpNac !== undefined) { if (!['1', '2', '3'].includes(String(b.opSimpNac))) return reply.code(400).send({ erro: 'Regime inválido.' }); c.opSimpNac = String(b.opSimpNac); }
    if (b.regApTribSN !== undefined) c.regApTribSN = ['1', '2', '3'].includes(String(b.regApTribSN)) ? String(b.regApTribSN) : '1';
    if (b.pTotTribSN !== undefined) { const v = Number(String(b.pTotTribSN).replace(',', '.')); if (!(v >= 0 && v <= 40)) return reply.code(400).send({ erro: 'Alíquota do Simples entre 0 e 40%.' }); c.pTotTribSN = v; }
    if (b.cTribNac !== undefined) { const v = soDig(b.cTribNac); if (v.length !== 6) return reply.code(400).send({ erro: 'Código de tributação nacional tem 6 números (depilação: 060201).' }); c.cTribNac = v; }
    if (b.cNBS !== undefined) c.cNBS = soDig(b.cNBS).slice(0, 9);
    if (b.serie !== undefined) { const v = soDig(b.serie); if (!v || v.length > 5) return reply.code(400).send({ erro: 'Série com até 5 números.' }); c.serie = String(Number(v)); }
    if (b.descricao !== undefined) c.descricao = String(b.descricao || '').trim().slice(0, 500) || NFSE_PADRAO.descricao;
    await store.gravar('config', 'clinica', (a) => ({ ...(a || {}), nfse: c }), { usuario: req.usuario, ip: req.ip, acao: 'alterou a configuração da nota fiscal' });
    return { ok: true, config: c };
  });

  app.post('/api/admin/nfse/certificado', { preHandler: soAdmin, bodyLimit: 200 * 1024, config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req, reply) => {
    const { pfx, senha } = req.body || {};
    const b64 = String(pfx || '').replace(/^data:[^,]*,/, '');
    if (!b64 || b64.length > 150000) return reply.code(400).send({ erro: 'Envie o arquivo .pfx do certificado A1.' });
    let x;
    try { x = lerCertificado(b64, senha); } catch (e) { return falha(reply, e); }
    if (new Date(x.validoAte) < new Date()) return reply.code(400).send({ erro: `Este certificado venceu em ${new Date(x.validoAte).toLocaleDateString('pt-BR')}.` });
    const c = conf();
    if (c.cnpj && x.cnpj && c.cnpj !== x.cnpj) return reply.code(400).send({ erro: `O certificado é do CNPJ ${x.cnpj}, diferente do CNPJ configurado (${c.cnpj}).` });
    await segredos.gravar('nfse_pfx', b64, req.usuario);
    await segredos.gravar('nfse_senha', String(senha || ''), req.usuario);
    await store.gravar('config', 'clinica', (a) => ({ ...(a || {}), nfse: { ...c, cnpj: c.cnpj || x.cnpj } }), { usuario: req.usuario, ip: req.ip, acao: 'enviou o certificado digital da nota fiscal' });
    return { ok: true, titular: x.titular, cnpj: x.cnpj, validoAte: x.validoAte };
  });

  app.delete('/api/admin/nfse/certificado', { preHandler: soAdmin }, async (req) => {
    await segredos.gravar('nfse_pfx', '', req.usuario);
    await segredos.gravar('nfse_senha', '', req.usuario);
    await store.registrar({ usuario: req.usuario, acao: 'removeu o certificado digital da nota fiscal', ip: req.ip });
    return { ok: true };
  });

  // ---------- Emitir, baixar PDF e cancelar ----------
  const podeEmitir = (req) => podeEscrever('pagamentos', papel(req), store.config()) || podeEscrever('financeiro', papel(req), store.config());
  // Notas de teste ficam em "nfTeste" para não se misturarem com as notas de verdade.
  const campo = (amb) => (amb === 'producao' ? 'nf' : 'nfTeste');

  app.post('/api/pagamentos/:id/nfse', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (req, reply) => {
    if (!podeEmitir(req)) return reply.code(403).send({ erro: 'Seu perfil não pode emitir notas.', codigo: 'permissao' });
    const id = req.params.id;
    if (!idValido(id)) return reply.code(400).send({ erro: 'Recebimento inválido.' });
    const p = await store.obter('pagamentos', id);
    if (!p) return reply.code(404).send({ erro: 'Recebimento não encontrado.' });
    if (p.status === 'cancelado') return reply.code(409).send({ erro: 'Este recebimento está cancelado.' });
    const c = conf();
    const f = campo(c.ambiente);
    if (p[f]?.chave && p[f]?.status !== 'cancelada') return reply.code(409).send({ erro: `Já existe nota nº ${p[f].numero || ''} para este recebimento.` });
    if (!c.cnpj) return reply.code(409).send({ erro: 'Falta o CNPJ da clínica na configuração da nota fiscal.' });
    const cliente = (p.clienteId && await store.obter('clientes', p.clienteId)) || {};
    const resp = cliente.resp?.cpf && cliente.resp?.nome ? cliente.resp : null;
    const tomador = { nome: resp?.nome || cliente.nome, cpf: resp?.cpf || cliente.cpf, email: cliente.email };
    if (soDig(tomador.cpf).length !== 11) return reply.code(400).send({ erro: 'A cliente (ou responsável, se menor) precisa ter CPF no cadastro para a nota.' });
    const valor = Math.round(Number(req.body?.valor ?? p.valorRecebidoGateway ?? p.valor) * 100) / 100;
    if (!(valor > 0)) return reply.code(400).send({ erro: 'Valor inválido.' });
    const descricao = String(req.body?.descricao || `${c.descricao}${p.descricao ? ` - ${p.descricao}` : ''}${p.parcela ? ` (parcela ${p.parcela})` : ''}`).slice(0, 1000);

    let cert;
    try { cert = await certificado(); } catch (e) { return falha(reply, e); }
    if (c.cnpj && cert.cnpj && c.cnpj !== cert.cnpj) return reply.code(409).send({ erro: 'O certificado enviado é de outro CNPJ.' });
    const sefin = criarClienteNfse({ ambiente: c.ambiente, cert, base: cfg.nfseBase });

    // Envio anterior interrompido (queda de internet): pergunta à Receita se a DPS já virou nota.
    if (p[f]?.status === 'enviando' && p[f].idDps) {
      try {
        const achou = await sefin.consultarPorDps(p[f].idDps);
        if (achou?.chave) {
          const nf = { ...p[f], status: 'emitida', chave: achou.chave, numero: p[f].numero || achou.chave.slice(-13).replace(/^0+/, ''), data: hoje() };
          await store.gravar('pagamentos', id, (a) => ({ ...a, [f]: nf }), { usuario: req.usuario, ip: req.ip, acao: 'recuperou nota fiscal já emitida' });
          return { ok: true, nf, recuperada: true };
        }
      } catch { /* segue e emite com novo número */ }
    }

    const numero = await proximoNumero(`dps_${c.ambiente}_${c.serie}`);
    const { id: idDps, xml } = montarDps(c, { numero, valor, descricao, tomador });
    const assinado = assinar(xml, cert, idDps);
    await store.gravar('pagamentos', id, (a) => ({ ...a, [f]: { status: 'enviando', automatica: true, idDps, numeroDps: numero, ambiente: c.ambiente, valor, em: new Date().toISOString() } }),
      { usuario: req.usuario, ip: req.ip, acao: 'enviou nota fiscal à Receita' });
    try {
      const r = await sefin.emitir(assinado);
      const nf = { status: 'emitida', numero: String(r.numero || ''), chave: r.chave, data: hoje(), idDps, numeroDps: numero, ambiente: c.ambiente, valor, emitidaPor: req.usuario.nome, automatica: true };
      await store.gravar('pagamentos', id, (a) => ({ ...a, [f]: nf }), { usuario: req.usuario, ip: req.ip, acao: `emitiu a nota fiscal ${nf.numero}${c.ambiente === 'producao' ? '' : ' (teste)'}` });
      if (r.xml) await db.query('insert into historico (usuario_id, usuario_nome, acao, col, doc_id, depois) values ($1,$2,$3,$4,$5,$6::jsonb)', [req.usuario.id, req.usuario.nome, 'xml da nota fiscal', 'pagamentos', id, JSON.stringify({ chave: r.chave, xml: r.xml })]);
      return { ok: true, nf };
    } catch (e) {
      const recusada = e instanceof ErroNfse && e.status && e.status < 500;
      await store.gravar('pagamentos', id, (a) => ({ ...a, [f]: recusada ? { status: 'erro', automatica: true, erro: e.message, idDps, numeroDps: numero, ambiente: c.ambiente, em: new Date().toISOString() } : a[f] }),
        { usuario: req.usuario, ip: req.ip, acao: recusada ? 'nota fiscal recusada' : 'falha ao enviar nota fiscal' });
      return falha(reply, e instanceof ErroNfse ? e : new ErroNfse(e.message));
    }
  });

  app.get('/api/pagamentos/:id/nfse/pdf', async (req, reply) => {
    if (!podeLer('pagamentos', papel(req), store.config()) && !podeLer('financeiro', papel(req), store.config())) return reply.code(403).send({ erro: 'Sem permissão.' });
    if (!idValido(req.params.id)) return reply.code(400).send({ erro: 'Inválido.' });
    const p = await store.obter('pagamentos', req.params.id);
    const nf = p?.[req.query?.teste ? 'nfTeste' : 'nf'];
    if (!nf?.chave) return reply.code(404).send({ erro: 'Nota não encontrada.' });
    // A Receita não gera mais o PDF (NT 008/2026): o sistema monta o DANFSe a partir do XML autorizado.
    let xml = nf.xml || null;
    if (!xml) {
      const { rows } = await db.query("select depois from historico where acao = 'xml da nota fiscal' and doc_id = $1 order by id desc", [req.params.id]);
      xml = rows.map((r) => r.depois).find((d) => d?.chave === nf.chave)?.xml || null;
    }
    if (!xml) {
      try {
        xml = await criarClienteNfse({ ambiente: nf.ambiente, cert: await certificado(), base: cfg.nfseBase }).buscarXml(nf.chave);
        await db.query('insert into historico (usuario_id, usuario_nome, acao, col, doc_id, depois) values ($1,$2,$3,$4,$5,$6::jsonb)', [req.usuario.id, req.usuario.nome, 'xml da nota fiscal', 'pagamentos', req.params.id, JSON.stringify({ chave: nf.chave, xml })]);
      } catch (e) { return falha(reply, e); }
    }
    reply.header('Content-Type', 'text/html; charset=utf-8');
    return reply.send(await htmlDanfse(xml, { cancelada: nf.status === 'cancelada' }));
  });

  app.post('/api/pagamentos/:id/nfse/cancelar', async (req, reply) => {
    if (!podeEmitir(req)) return reply.code(403).send({ erro: 'Seu perfil não pode cancelar notas.', codigo: 'permissao' });
    if (!idValido(req.params.id)) return reply.code(400).send({ erro: 'Inválido.' });
    const f = req.body?.teste ? 'nfTeste' : 'nf';
    const p = await store.obter('pagamentos', req.params.id);
    const nf = p?.[f];
    if (!nf?.chave || nf.status !== 'emitida') return reply.code(404).send({ erro: 'Não há nota emitida para cancelar.' });
    const motivo = String(req.body?.motivo || '').trim();
    if (motivo.length < 15) return reply.code(400).send({ erro: 'Explique o motivo do cancelamento (mínimo 15 letras).' });
    const codigo = [1, 2, 4].includes(Number(req.body?.codigo)) ? Number(req.body.codigo) : 1;
    try {
      const cert = await certificado();
      const c = conf();
      const ev = montarCancelamento({ ambiente: nf.ambiente, chave: nf.chave, cnpj: c.cnpj, codigo, motivo });
      await criarClienteNfse({ ambiente: nf.ambiente, cert, base: cfg.nfseBase }).cancelar(assinar(ev.xml, cert, ev.id), nf.chave);
      await store.gravar('pagamentos', req.params.id, (a) => ({ ...a, [f]: { ...a[f], status: 'cancelada', canceladaEm: new Date().toISOString(), motivoCancel: motivo } }),
        { usuario: req.usuario, ip: req.ip, acao: `cancelou a nota fiscal ${nf.numero}` });
      return { ok: true };
    } catch (e) { return falha(reply, e); }
  });
}
