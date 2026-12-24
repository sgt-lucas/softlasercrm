// Abre o sistema de verdade (public/index.html e os arquivos de public/js) num navegador simulado, com um servidor
// de mentira que devolve os dados de cada teste e guarda o que foi gravado. Serve para testar as telas sem subir o banco.
import { readFileSync } from 'node:fs';
import { afterEach } from 'node:test';
import { JSDOM, VirtualConsole } from 'jsdom';

const ler = (p) => readFileSync(new URL(`../../public/${p}`, import.meta.url), 'utf8');
export const lerPublico = ler;

export const hoje = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const emDias = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

export const CONFIG = {
  nome: 'Clínica Teste',
  profissionais: [
    { id: 'p-adm', nome: 'Dona Teste', funcao: 'admin', ativo: true },
    { id: 'p-ger', nome: 'Gerente Teste', funcao: 'gerente', ativo: true },
    { id: 'p-ven', nome: 'Vendedora Teste', funcao: 'vendas', ativo: true },
    { id: 'p-apl', nome: 'Aplicadora Teste', funcao: 'aplicadora', ativo: true },
    { id: 'p-ant', nome: 'Aplicadora Antiga', funcao: 'aplicadora', ativo: false },
  ],
  salas: [{ id: 's1', nome: 'Sala 1' }],
  areas: [
    { id: 'a1', nome: 'Axilas', preco: 49.9, duracao: 15 },
    { id: 'a2', nome: 'Virilha', preco: 89.9, duracao: 15 },
    { id: 'a3', nome: 'Pernas', preco: 199.9, duracao: 30 },
  ],
  pacotesModelo: [{ id: 'm1', nome: 'Axilas 10 sessões', areas: ['a1'], sessoes: 10, precoVista: 399, precoPrazo: 499, maxParcelas: 10 }],
};

// Fecha sozinho no fim de cada teste, mesmo quando ele falha (os relógios da tela segurariam o processo).
const abertos = new Set();
afterEach(() => { for (const t of abertos) t.fechar(); });

const espera = (ms = 0) => new Promise((ok) => setTimeout(ok, ms));
const copia = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));

// papel: função da pessoa que entrou (admin entra como dona do sistema). colecoes: { clientes: [{ id, ... }], ... }.
export async function abrirSistema({ papel = 'admin', config = {}, colecoes = {}, tela = 'painel', api = {} } = {}) {
  const erros = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => { if (!/Not implemented/.test(e.message)) erros.push(e); });
  const dom = new JSDOM(ler('index.html').replace(/<script src=[^>]+><\/script>/g, '').replace(/<link[^>]+>/g, ''), {
    url: `https://teste.local/sistema#${tela}`, runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: vc,
  });
  const w = dom.window;
  const cfg = copia({ ...CONFIG, ...config });
  const membro = { admin: 'p-adm', gerente: 'p-ger', vendas: 'p-ven', aplicadora: 'p-apl' }[papel];
  const banco = { ...Object.fromEntries(Object.entries(copia(colecoes)).map(([c, l]) => [c, new Map(l.map(({ id, ...d }) => [id, d]))])) };
  const pedidos = []; // tudo que a tela mandou gravar
  const eu = { id: 'u1', nome: 'Pessoa Teste', login: 'teste', papel, funcao: papel, isOwner: papel === 'admin', membroId: membro };
  const responder = (metodo, url, corpo) => {
    if (metodo !== 'GET') pedidos.push({ metodo, url, corpo });
    const chave = `${metodo} ${url}`;
    if (chave in api) return typeof api[chave] === 'function' ? api[chave](corpo) : copia(api[chave]);
    if (url === '/api/eu') return eu;
    if (url === '/api/dados') return { config: cfg, colecoes: Object.fromEntries(Object.entries(banco).map(([c, m]) => [c, [...m].map(([id, d]) => ({ id, ...d }))])) };
    const m = /^\/api\/dados\/([^/]+)\/([^/]+)$/.exec(url);
    if (m) {
      const [, col, id] = m.map(decodeURIComponent);
      const mapa = banco[col] || (banco[col] = new Map());
      if (metodo === 'DELETE') { mapa.delete(id); return { ok: true }; }
      const novo = metodo === 'PATCH' ? { ...(mapa.get(id) || {}), ...corpo } : corpo;
      if (col === 'config') Object.assign(cfg, corpo); else mapa.set(id, copia(novo));
      return { data: copia(novo) };
    }
    return {};
  };
  w.fetch = async (url, o = {}) => {
    let corpo; let status = 200; let j;
    try { corpo = o.body ? JSON.parse(o.body) : undefined; j = responder(o.method || 'GET', String(url), corpo); } catch (e) { status = e.status || 500; j = { erro: e.message }; }
    return { ok: status < 400, status, headers: { get: () => 'application/json' }, json: async () => copia(j ?? {}) };
  };
  w.EventSource = class { addEventListener() {} close() {} };
  w.scrollTo = () => {};
  w.matchMedia = w.matchMedia || (() => ({ matches: false, addEventListener() {}, addListener() {} }));
  w.HTMLCanvasElement.prototype.getContext = () => new Proxy({}, { get: () => () => {}, set: () => true });
  w.Element.prototype.scrollIntoView = () => {};
  // Os navegadores deixam ler um campo pelo nome (form.clienteId); o jsdom não. As telas usam muito isso.
  const pf = w.HTMLFormElement.prototype;
  Object.setPrototypeOf(pf, new Proxy(Object.getPrototypeOf(pf), {
    get: (alvo, k, quem) => (typeof k !== 'string' || k in alvo || !(quem instanceof w.HTMLFormElement) ? Reflect.get(alvo, k, quem) : quem.elements.namedItem(k) ?? undefined),
  }));
  // Os relógios da tela (atualizar a agenda, conferir a ligação) não podem segurar o teste.
  const reais = []; const si = w.setInterval.bind(w); w.setInterval = (f, t) => { const id = si(f, t); reais.push(id); return id; };
  w.addEventListener('error', (e) => erros.push(e.error || new Error(e.message)));
  w.addEventListener('unhandledrejection', (e) => erros.push(e.reason));
  for (const [, src] of ler('index.html').matchAll(/<script src="\/([^"]+)"/g)) w.eval(`${ler(src)}\n//# sourceURL=${src}`);
  await espera(90);

  const doc = w.document;
  const t = {
    w, doc, pedidos, banco, erros,
    $: (s) => doc.querySelector(s), $$: (s) => [...doc.querySelectorAll(s)],
    espera,
    texto: (s) => (doc.querySelector(s)?.textContent || '').replace(/\s+/g, ' ').trim(),
    async clicar(alvo) { const el = typeof alvo === 'string' ? doc.querySelector(alvo) : alvo; if (!el) throw new Error(`Não achei ${alvo}`); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true })); await espera(60); },
    async escolher(alvo, valor) { const el = typeof alvo === 'string' ? doc.querySelector(alvo) : alvo; if (!el) throw new Error(`Não achei ${alvo}`); el.value = valor; el.dispatchEvent(new w.Event('input', { bubbles: true })); el.dispatchEvent(new w.Event('change', { bubbles: true })); await espera(20); },
    async digitar(alvo, valor) { const el = typeof alvo === 'string' ? doc.querySelector(alvo) : alvo; if (!el) throw new Error(`Não achei ${alvo}`); el.value = valor; el.dispatchEvent(new w.Event('input', { bubbles: true })); await espera(400); },
    async enviar() { const f = doc.querySelector('#modalRoot form'); if (!f) throw new Error('Nenhuma janela aberta'); f.dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })); await espera(120); },
    async ir(nova) { w.location.hash = nova; await espera(60); },
    gravados: (col, metodo) => pedidos.filter((p) => p.url.startsWith(`/api/dados/${col}/`) && (!metodo || p.metodo === metodo)),
    fechar() { if (!abertos.delete(t)) return; reais.forEach((id) => w.clearInterval(id)); w.close(); },
  };
  abertos.add(t);
  return t;
}
