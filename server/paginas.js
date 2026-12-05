// Páginas públicas do site: cabeçalho para o Google (título, descrição, endereço oficial, dados da
// clínica), robots.txt, sitemap.xml, security.txt, página 404 e cache das imagens da marca.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './config.js';
import { SITE_PADRAO } from './routes/site.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const soDig = (s) => String(s || '').replace(/\D/g, '');
const PAGINAS = {
  '/': { titulo: (n) => `${n} · Depilação a laser em Brasília`, desc: 'Depilação a laser com tecnologia e cuidado. Veja preços de áreas e pacotes, compre online com segurança e agende sua sessão pelo WhatsApp.' },
  '/termos': { titulo: (n) => `Termos de uso e compra · ${n}`, desc: 'Regras de uso do site, compra, agendamento, remarcação e resultados das sessões compradas pelo site.' },
  '/cancelamento': { titulo: (n) => `Cancelamento e reembolso · ${n}`, desc: 'Direito de arrependimento em 7 dias, cancelamento de pacotes, prazos e formas de reembolso.' },
  '/privacidade': { titulo: (n) => `Política de privacidade · ${n}`, desc: 'Como a clínica trata os seus dados pessoais, conforme a LGPD, e como exercer os seus direitos.' },
  '/cookies': { titulo: (n) => `Política de cookies · ${n}`, desc: 'Quais cookies o site usa e como mudar as suas preferências.' },
};
// Áreas que não devem aparecer no Google.
export const NAO_INDEXAR = ['/sistema', '/entrar', '/assinar/', '/resumo/', '/pedido/', '/api/'];

export default async function rotasPaginas(app, { cfg, store }) {
  const modelo = fs.readFileSync(path.join(ROOT, 'public', 'site.html'), 'utf8');
  const base = (req) => cfg.publicUrl || `${req.protocol}://${req.headers.host}`;

  function dadosClinica(url) {
    const c = store.config(); const s = { ...SITE_PADRAO, ...(c.site || {}) };
    const nome = c.nome || 'Soft Laser Clinic';
    const ld = {
      '@context': 'https://schema.org', '@type': 'BeautySalon', name: nome, url: `${url}/`,
      image: `${url}/marca/foto-rosto.jpg`, logo: `${url}/marca/logo-azul.png`, description: s.frase,
      ...(s.razaoSocial ? { legalName: s.razaoSocial } : {}),
      ...(s.cnpj ? { taxID: s.cnpj } : {}),
      ...(s.whatsapp || s.telefone ? { telephone: `+55${soDig(s.telefone || s.whatsapp)}` } : {}),
      ...(s.email ? { email: s.email } : {}),
      ...(s.endereco ? { address: { '@type': 'PostalAddress', streetAddress: s.endereco, addressLocality: 'Brasília', addressRegion: 'DF', addressCountry: 'BR' } } : {}),
      ...(s.instagram ? { sameAs: [`https://instagram.com/${s.instagram.replace(/^@/, '')}`] } : {}),
      priceRange: 'R$',
    };
    return { nome, ld };
  }

  function pagina(req, reply, caminho, status = 200) {
    const url = base(req);
    const { nome, ld } = dadosClinica(url);
    const p = PAGINAS[caminho] || { titulo: (n) => `Página não encontrada · ${n}`, desc: '' };
    const titulo = p.titulo(nome);
    const cab = [
      `<title>${esc(titulo)}</title>`,
      p.desc ? `<meta name="description" content="${esc(p.desc)}">` : '',
      PAGINAS[caminho] ? `<link rel="canonical" href="${esc(url + caminho)}">` : '<meta name="robots" content="noindex">',
      '<meta property="og:type" content="website">',
      '<meta property="og:locale" content="pt_BR">',
      `<meta property="og:site_name" content="${esc(nome)}">`,
      `<meta property="og:title" content="${esc(titulo)}">`,
      p.desc ? `<meta property="og:description" content="${esc(p.desc)}">` : '',
      `<meta property="og:url" content="${esc(url + caminho)}">`,
      `<meta property="og:image" content="${esc(url)}/marca/foto-rosto.jpg">`,
      '<meta name="twitter:card" content="summary_large_image">',
      caminho === '/' ? `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>` : '',
    ].filter(Boolean).join('\n');
    const html = modelo
      .replace(/<title>[\s\S]*?<\/title>\n/, '')
      .replace(/<meta name="description"[^>]*>\n/, '')
      .replace(/<meta property="og:image"[^>]*>\n/, '')
      .replace('<!--CABECALHO-->', cab);
    return reply.code(status).type('text/html; charset=utf-8').send(html);
  }

  app.get('/', (req, reply) => pagina(req, reply, '/'));
  app.get('/termos', (req, reply) => pagina(req, reply, '/termos'));
  app.get('/privacidade', (req, reply) => pagina(req, reply, '/privacidade'));
  app.get('/cancelamento', (req, reply) => pagina(req, reply, '/cancelamento'));
  app.get('/cookies', (req, reply) => pagina(req, reply, '/cookies'));
  app.get('/pedido/:token', (req, reply) => pagina(req, reply, '/pedido'));

  app.get('/robots.txt', (req, reply) => reply.type('text/plain; charset=utf-8').send(
    `User-agent: *\nAllow: /\n${NAO_INDEXAR.map((p) => `Disallow: ${p}`).join('\n')}\n\nSitemap: ${base(req)}/sitemap.xml\n`,
  ));

  app.get('/sitemap.xml', (req, reply) => {
    const url = base(req); const hoje = new Date().toISOString().slice(0, 10);
    const itens = Object.keys(PAGINAS).map((p) => `  <url><loc>${esc(url + p)}</loc><lastmod>${hoje}</lastmod><priority>${p === '/' ? '1.0' : '0.3'}</priority></url>`).join('\n');
    return reply.type('application/xml; charset=utf-8').send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${itens}\n</urlset>\n`);
  });

  app.get('/.well-known/security.txt', (req, reply) => {
    const s = { ...SITE_PADRAO, ...(store.config().site || {}) };
    const contato = s.email ? `mailto:${s.email}` : `${base(req)}/#contato`;
    const expira = new Date(Date.now() + 365 * 864e5).toISOString();
    return reply.type('text/plain; charset=utf-8').send(`Contact: ${contato}\nExpires: ${expira}\nPreferred-Languages: pt, en\nCanonical: ${base(req)}/.well-known/security.txt\n`);
  });

  // Endereço que não existe: a API responde em JSON; o resto mostra a página "não encontrada" do site.
  app.setNotFoundHandler((req, reply) => {
    if (req.url.startsWith('/api/') || req.method !== 'GET') return reply.code(404).send({ erro: 'Não encontrado.' });
    return pagina(req, reply, '/404', 404);
  });
}
