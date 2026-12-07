// API dos dados da clínica: carregar tudo, acompanhar mudanças ao vivo, gravar e apagar.
import {
  COLECOES, colecaoValida, podeLer, veDoc, podeEscrever, soCriar, mascarar, protegerEscrita, protegerConfig, papelDoUsuario,
} from '../permissions.js';
import { Readable } from 'node:stream';
import { idValido, mesclar } from '../store.js';

// Coleções com o conteúdo de imagens e arquivos: nunca vão no carregamento geral.
const BINARIOS = ['fotosArquivos', 'arquivosDados', 'assinaturasSessao', 'conversasArquivo', 'selfiesContrato'];
const objeto = (v) => v && typeof v === 'object' && !Array.isArray(v);

export default async function rotasDados(app, { store, cfg }) {
  const papelDe = (req) => papelDoUsuario(req.usuario, store.config());

  function checar(req, reply, escrita) {
    const { col, id } = req.params;
    if (!colecaoValida(col)) { reply.code(404).send({ erro: 'Coleção desconhecida.' }); return null; }
    if (id !== undefined && !idValido(id)) { reply.code(400).send({ erro: 'Identificador inválido.' }); return null; }
    const papel = papelDe(req);
    const ok = escrita ? podeEscrever(col, papel, store.config()) : podeLer(col, papel, store.config());
    if (!ok) { reply.code(403).send({ erro: 'Seu perfil não tem permissão para esta ação.', codigo: 'permissao' }); return null; }
    return papel;
  }

  // Tudo o que o perfil pode ver, numa resposta só.
  // A resposta é montada e enviada aos pedaços, lendo o banco em lotes: com o volume real (centenas de
  // milhares de registros) montar tudo de uma vez estourava a memória do servidor.
  app.get('/api/dados', async (req, reply) => {
    const papel = papelDe(req);
    const config = store.config();
    const temConfig = (await store.obter('config', 'clinica')) !== null;
    async function* corpo() {
      yield `{"config":${JSON.stringify(temConfig ? config : null)},"colecoes":{`;
      let primeira = true;
      for (const col of Object.keys(COLECOES)) {
        if (col === 'config' || BINARIOS.includes(col)) continue; // imagens e arquivos vêm um a um pelas rotas próprias
        yield `${primeira ? '' : ','}${JSON.stringify(col)}:[`;
        primeira = false;
        if (podeLer(col, papel, config)) {
          // Só clientes podem ter campos escondidos (saúde); as outras coleções vão como estão no banco, sem remontar.
          const cru = col !== 'clientes' && !COLECOES[col].linha;
          let n = 0;
          for await (const lote of store.paginar(col, { lote: 5000, texto: cru })) {
            const rows = cru ? lote : lote.filter((r) => veDoc(col, r.data, req.usuario, papel, config));
            yield rows.map((r) => {
              const sep = n++ ? ',' : '';
              if (!cru) return sep + JSON.stringify({ id: r.id, ...mascarar(col, r.data, papel, config) });
              const resto = r.data.trim().slice(1);
              return `${sep}{"id":${JSON.stringify(r.id)}${resto.trim() === '}' ? '' : ','}${resto}`;
            }).join('');
          }
        }
        yield ']';
      }
      yield '}}';
    }
    reply.type('application/json; charset=utf-8').header('Cache-Control', 'no-store');
    return reply.send(Readable.from(corpo()));
  });

  // Mudanças ao vivo (Server-Sent Events): outras pessoas veem na hora o que foi salvo.
  // Ao desligar (atualização do sistema), fecha as ligações ao vivo para o servidor não ficar esperando
  // por elas; as telas religam sozinhas no servidor novo.
  app.addHook('preClose', async () => { for (const a of store.assinantes) { try { a.fechar(); } catch { /* segue */ } } });

  app.get('/api/ao-vivo', (req, reply) => {
    reply.hijack();
    const res = reply.raw;
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    const a = {
      usuario: req.usuario,
      enviar: (evento, dados) => res.write(`event: ${evento}\ndata: ${JSON.stringify(dados)}\n\n`),
      fechar: () => res.end(),
    };
    store.assinantes.add(a);
    // "ola" leva a versão do sistema: se mudar numa religação, a tela sabe que há versão nova.
    // "sinal" a cada 25 s mantém a ligação aberta e deixa a tela perceber se ela morreu.
    res.write(`retry: 3000\nevent: ola\ndata: ${JSON.stringify({ versao: cfg.versao })}\n\n`);
    const ping = setInterval(() => res.write('event: sinal\ndata: 1\n\n'), 25000);
    req.raw.on('close', () => { clearInterval(ping); store.assinantes.delete(a); });
  });

  const meta = (req) => ({ usuario: req.usuario, ip: req.ip });

  // Substitui o documento inteiro (cria se não existir).
  app.put('/api/dados/:col/:id', async (req, reply) => {
    const papel = checar(req, reply, true);
    if (!papel) return;
    const { col, id } = req.params;
    if (!objeto(req.body)) return reply.code(400).send({ erro: 'Conteúdo inválido.' });
    if (col === 'config' && id !== 'clinica') return reply.code(400).send({ erro: 'Identificador inválido.' });
    try {
      const data = await store.gravar(col, id, (antigo) => {
        if (antigo && soCriar(col, papel)) throw Object.assign(new Error('soCriar'), { status: 403 });
        const novo = protegerEscrita(col, req.body, antigo, papel, store.config(), false);
        return col === 'config' ? protegerConfig(novo, antigo, papel) : novo;
      }, meta(req));
      return { ok: true, data: mascarar(col, data, papelDe(req), store.config()) };
    } catch (e) {
      if (e.status === 403) return reply.code(403).send({ erro: 'Seu perfil não pode alterar este registro.', codigo: 'permissao' });
      throw e;
    }
  });

  // Altera só alguns campos (o documento precisa existir).
  app.patch('/api/dados/:col/:id', async (req, reply) => {
    const papel = checar(req, reply, true);
    if (!papel) return;
    const { col, id } = req.params;
    if (!objeto(req.body)) return reply.code(400).send({ erro: 'Conteúdo inválido.' });
    try {
      const data = await store.gravar(col, id, (antigo) => {
        if (!antigo) throw Object.assign(new Error('nao existe'), { status: 404 });
        if (soCriar(col, papel)) throw Object.assign(new Error('soCriar'), { status: 403 });
        const novo = mesclar(antigo, protegerEscrita(col, req.body, antigo, papel, store.config(), true));
        return col === 'config' ? protegerConfig(novo, antigo, papel) : novo;
      }, meta(req));
      return { ok: true, data: mascarar(col, data, papelDe(req), store.config()) };
    } catch (e) {
      if (e.status === 404) return reply.code(404).send({ erro: 'Registro não encontrado. Ele pode ter sido apagado por outra pessoa.' });
      if (e.status === 403) return reply.code(403).send({ erro: 'Seu perfil não pode alterar este registro.', codigo: 'permissao' });
      throw e;
    }
  });

  app.delete('/api/dados/:col/:id', async (req, reply) => {
    const papel = checar(req, reply, true);
    if (!papel) return;
    const { col, id } = req.params;
    if (soCriar(col, papel) || col === 'config') return reply.code(403).send({ erro: 'Seu perfil não pode apagar este registro.', codigo: 'permissao' });
    await store.apagar(col, id, meta(req));
    return { ok: true };
  });
}
