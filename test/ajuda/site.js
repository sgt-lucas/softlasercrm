// Abre a página inicial do site (com a página e os dados que o servidor de verdade manda) num navegador simulado.
import { afterEach } from 'node:test';
import { JSDOM, VirtualConsole } from 'jsdom';
import { lerPublico } from './tela.js';

const abertos = new Set();
afterEach(() => { for (const t of abertos) t.fechar(); });

export async function abrirSite(app, { guardado = {} } = {}) {
  const erros = []; const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => { if (!/Not implemented/.test(e.message)) erros.push(e); });
  const html = (await app.inject({ method: 'GET', url: '/' })).body;
  const dom = new JSDOM(html.replace(/<script src=[^>]+><\/script>/g, '').replace(/<link[^>]+>/g, ''), { url: 'https://teste.local/', runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: vc });
  const w = dom.window;
  const heroServidor = w.document.querySelector('#conteudo .hero')?.outerHTML || '';
  for (const [k, v] of Object.entries({ sl_cookies: '{"medicao":false}', sl_oferta: '1', ...guardado })) w.localStorage.setItem(k, v);
  const pedidos = [];
  w.fetch = async (url, o = {}) => {
    pedidos.push({ metodo: o.method || 'GET', url: String(url), corpo: o.body ? JSON.parse(o.body) : undefined });
    const r = await app.inject({ method: o.method || 'GET', url: String(url), ...(o.body ? { payload: o.body, headers: { 'content-type': 'application/json' } } : {}) });
    return { ok: r.statusCode < 400, status: r.statusCode, headers: { get: () => 'application/json' }, json: async () => JSON.parse(r.body || '{}') };
  };
  w.scrollTo = () => {}; w.Element.prototype.scrollIntoView = () => {};
  w.matchMedia = () => ({ matches: false, addEventListener() {}, addListener() {} });
  if (!w.CSS?.escape) w.CSS = { escape: (s) => String(s).replace(/[^\w-]/g, (c) => `\\${c}`) };
  w.addEventListener('error', (e) => erros.push(e.error || new Error(e.message)));
  w.addEventListener('unhandledrejection', (e) => erros.push(e.reason));
  const espera = (ms = 0) => new Promise((ok) => setTimeout(ok, ms));
  for (const src of ['js/manequim.js', 'js/site.js']) w.eval(`${lerPublico(src)}\n//# sourceURL=${src}`);
  await espera(60);
  const doc = w.document; const texto = (el) => (el?.textContent || '').replace(/\s+/g, ' ').trim();
  const achar = (a) => { const el = typeof a === 'string' ? doc.querySelector(a) : a; if (!el) throw new Error(`Não achei ${a}`); return el; };
  const t = {
    w, doc, erros, pedidos, heroServidor, espera, $: (s) => doc.querySelector(s), $$: (s) => [...doc.querySelectorAll(s)], texto: (s) => texto(typeof s === 'string' ? doc.querySelector(s) : s),
    // Itens que a visitante enxerga numa lista (nem escondidos pelo filtro, nem atrás do "Ver todos").
    visiveis: (grade) => [...doc.querySelectorAll(`${grade} > *`)].filter((el) => !el.hidden && !el.closest('[hidden]') && !el.classList.contains('oculto')),
    async clicar(a) { achar(a).dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true })); await espera(20); },
    async digitar(a, v) { const el = achar(a); el.value = v; el.dispatchEvent(new w.Event('input', { bubbles: true })); await espera(20); },
    async enviar(f) { achar(f).dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })); await espera(60); },
    fechar() { if (abertos.delete(t)) w.close(); },
  };
  abertos.add(t);
  return t;
}
