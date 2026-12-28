// Páginas públicas do site: cabeçalho para o Google (título, descrição, endereço oficial, dados da
// clínica), robots.txt, sitemap.xml, security.txt, página 404 e cache das imagens da marca.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './config.js';
import crypto from 'node:crypto';
import { PAGINAS_CONTEUDO, llmsTxt } from './conteudo.js';
import { SITE_PADRAO, VERSAO_POLITICAS, bairroDoSite, codigoVerificacao, instagramDoSite } from './routes/site.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const soDig = (s) => String(s || '').replace(/\D/g, '');
const local = (b) => (b ? `${b}, Brasília-DF` : 'Brasília-DF');
const PAGINAS = {
  '/': {
    titulo: (n, b) => `Depilação a Laser em ${local(b)} | ${n}`,
    desc: (n, b) => `Clínica de depilação a laser em ${local(b)}. Veja os preços das áreas e dos pacotes, pague com Pix ou cartão e agende sua sessão pelo WhatsApp.`,
  },
  '/termos': { titulo: (n) => `Termos de uso e compra · ${n}`, desc: 'Regras de uso do site, compra, agendamento, remarcação e resultados das sessões compradas pelo site.' },
  '/cancelamento': { titulo: (n) => `Cancelamento e reembolso · ${n}`, desc: 'Direito de arrependimento em 7 dias, cancelamento de pacotes, prazos e formas de reembolso.' },
  '/privacidade': { titulo: (n) => `Política de privacidade · ${n}`, desc: 'Como a clínica trata os seus dados pessoais, conforme a LGPD, e como exercer os seus direitos.' },
  '/acessibilidade': { titulo: (n) => `Declaração de acessibilidade · ${n}`, desc: 'Recursos de acessibilidade do site (alto contraste, tamanho do texto, atalhos, Libras), padrões seguidos e como pedir ajuda.' },
  '/cookies': { titulo: (n) => `Política de cookies · ${n}`, desc: 'Quais cookies o site usa e como mudar as suas preferências.' },
};
// Áreas que não devem aparecer no Google (recebem o cabeçalho X-Robots-Tag: noindex).
export const NAO_INDEXAR = ['/sistema', '/entrar', '/assinar/', '/resumo/', '/pedido/', '/vale/', '/c/', '/api/'];
// Destas, o robots.txt bloqueia só a API e os links com código (o Google precisa abrir /sistema e /entrar
// para ler o "noindex"; se o robots.txt bloquear, ele pode listar o endereço sem descrição).
for (const [k, v] of Object.entries(PAGINAS_CONTEUDO)) PAGINAS[k] = v;
const BLOQUEAR_ROBOS = ['/api/', '/assinar/', '/resumo/', '/pedido/', '/vale/', '/c/'];
const DIAS_LD = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DIAS_PT = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const BRL = (n) => Number(n || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const nSessoes = (n) => `${n} ${+n === 1 ? 'sessão' : 'sessões'}`;
const jsonSeguro = (o) => JSON.stringify(o).replace(/</g, '\\u003c').replace(/\u2028|\u2029/g, '');
const INICIO = new Date().toISOString().slice(0, 10); // data da versão publicada (sitemap)

export default async function rotasPaginas(app, ctx) {
  const { cfg, store } = ctx;
  const modelo = fs.readFileSync(path.join(ROOT, 'public', 'site.html'), 'utf8');
  const base = (req) => cfg.publicUrl || `${req.protocol}://${req.headers.host}`;

  // Versão de cada arquivo do site no endereço (?v=...): o navegador guarda por 1 ano e baixa de novo só quando muda.
  const versao = (arq) => { try { return crypto.createHash('sha1').update(fs.readFileSync(path.join(ROOT, 'public', arq))).digest('hex').slice(0, 10); } catch { return INICIO; } };
  // fontes.css vai direto no HTML (é pequeno): o navegador já sabe quais fontes baixar sem esperar outro arquivo.
  const fontesCss = (() => { try { return fs.readFileSync(path.join(ROOT, 'public', 'css', 'fontes.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s*\n\s*/g, ''); } catch { return ''; } })();
  const modeloV = ['css/site.css', 'css/acessibilidade.css', 'js/site.js', 'js/manequim.js', 'js/acessibilidade.js'].reduce((h, arq) => h.replace(`"/${arq}"`, `"/${arq}?v=${versao(arq)}"`), modelo)
    .replace('<link rel="stylesheet" href="/css/fontes.css">', fontesCss ? `<style>${fontesCss}</style>` : '<link rel="stylesheet" href="/css/fontes.css">');
  // Fontes usadas no topo da página: baixadas logo no início para o texto não "pular" quando elas chegam.
  const PRELOAD_FONTES = ['montserrat', 'inter']
    .map((f) => `<link rel="preload" as="font" type="font/woff2" href="/fontes/${f}.woff2" crossorigin>`).join('\n');

  // Dados estruturados (schema.org) para o Google: empresa local, endereço, horário, preços e perfis.
  function dadosEstruturados(url, d, s, nome, desc) {
    const b = d.google?.bairro || '';
    const precos = [...d.areas.map((a) => a.preco), ...d.pacotes.map((p) => p.precoVista)].filter((v) => v > 0);
    const grupos = new Map();
    for (const h of d.horarios.filter((x) => x.aberto)) {
      const k = `${h.ini}-${h.fim}`; if (!grupos.has(k)) grupos.set(k, { ini: h.ini, fim: h.fim, dias: [] }); grupos.get(k).dias.push(DIAS_LD[h.dia]);
    }
    const atendidas = String(s.areasAtendidas || '').split(/[,;\n]/).map((x) => x.trim()).filter(Boolean);
    const sameAs = [`https://www.instagram.com/${instagramDoSite(s)}/`, d.google?.perfil].filter(Boolean);
    const oferta = (nomeItem, preco, descItem) => ({ '@type': 'Offer', price: preco.toFixed(2), priceCurrency: 'BRL', itemOffered: { '@type': 'Service', name: nomeItem, ...(descItem ? { description: descItem } : {}) } });
    const empresa = {
      '@type': 'BeautySalon', '@id': `${url}/#clinica`, name: nome, url: `${url}/`, description: desc,
      image: [`${url}/marca/foto-rosto.jpg`], logo: `${url}/marca/logo-azul.png`,
      ...(s.razaoSocial ? { legalName: s.razaoSocial } : {}),
      ...(s.cnpj ? { taxID: s.cnpj } : {}),
      ...(s.whatsapp || s.telefone ? { telephone: `+55${soDig(s.telefone || s.whatsapp)}` } : {}),
      ...(s.email ? { email: s.email } : {}),
      ...(s.endereco ? { address: { '@type': 'PostalAddress', streetAddress: s.endereco, addressLocality: b || 'Brasília', addressRegion: 'DF', ...(soDig(s.cep).length === 8 ? { postalCode: soDig(s.cep).replace(/(\d{5})(\d{3})/, '$1-$2') } : {}), addressCountry: 'BR' } } : {}),
      ...(/^https:\/\//.test(s.mapa || '') ? { hasMap: s.mapa } : s.endereco ? { hasMap: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(s.endereco)}` } : {}),
      ...(grupos.size ? { openingHoursSpecification: [...grupos.values()].map((g) => ({ '@type': 'OpeningHoursSpecification', dayOfWeek: g.dias, opens: g.ini, closes: g.fim })) } : {}),
      areaServed: (atendidas.length ? atendidas : [b, 'Brasília'].filter(Boolean)).map((n) => ({ '@type': 'Place', name: n })),
      ...(sameAs.length ? { sameAs } : {}),
      ...(precos.length ? { priceRange: `${BRL(Math.min(...precos))} a ${BRL(Math.max(...precos))}` } : {}),
      currenciesAccepted: 'BRL', paymentAccepted: 'Pix, Cartão de crédito, Cartão de débito',
      ...(precos.length ? { hasOfferCatalog: { '@type': 'OfferCatalog', name: 'Pacotes e sessões', itemListElement: [
        ...d.pacotes.map((p) => oferta(p.nome, p.precoVista, nSessoes(p.sessoes))),
        ...d.areas.map((a) => oferta(a.nome, a.preco, 'Sessão avulsa')),
      ].slice(0, 60) } } : {}),
    };
    return { '@context': 'https://schema.org', '@graph': [
      { '@type': 'WebSite', '@id': `${url}/#site`, name: nome, url: `${url}/`, inLanguage: 'pt-BR', publisher: { '@id': `${url}/#clinica` } },
      empresa,
    ] };
  }

  // Conteúdo da página inicial já no HTML (o Google, o Bing e as IAs leem sem rodar o JavaScript).
  // O site.js desenha a versão completa por cima assim que carrega.
  function conteudoInicial(d) {
    const b = d.google?.bairro || ''; const c = d.contato;
    const lista = (itens) => `<ul class="pre-lista">${itens.join('')}</ul>`;
    // O topo (hero) precisa ser igual ao que o site.js desenha depois, senão a página "pula" (CLS).
    const online = d.agendamentoOnline === true;
    const zapNum = String(c.whatsapp || '').replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '');
    const zap = zapNum ? `https://wa.me/55${zapNum}?text=${encodeURIComponent('Olá! Vim pelo site e quero agendar a minha avaliação gratuita.')}` : '';
    const maxParc = d.pacotes.some((p) => p.maxParcelas > 1) ? Math.max(...d.pacotes.map((p) => p.maxParcelas)) : 0;
    const menorPreco = d.avulsaAPartirDe || (d.areas.length ? Math.min(...d.areas.map((a) => a.preco)) : 0);
    const zapDuvida = zapNum ? `https://wa.me/55${zapNum}?text=${encodeURIComponent('Olá! Vim pelo site e tenho uma dúvida.')}` : '';
    const ig = String(c.instagram || '').replace(/^@/, ''); const g = d.google || {};
    const nota = g.nota > 0 && g.avaliacoes > 0 ? `<b>${g.nota.toFixed(1).replace('.', ',')}</b> no Google, ${g.avaliacoes} ${g.avaliacoes === 1 ? 'avaliação' : 'avaliações'}` : 'Veja as avaliações no Google';
    const normais = d.pacotes.some((p) => !p.promocional || p.tambemComum);
    return `<section class="hero"><div class="secao"><div class="hero-caixa">
      <div class="texto">
        <h1>Menos lâmina. Menos cera. <span>Mais tempo pra você.</span></h1>
        <p class="sub">${esc(d.frase)}</p>
        <div class="acoes">
          <a class="btn primario" href="#${normais ? 'pacotes' : d.pacotes.length || (d.combos || []).length ? 'promocoes' : 'areas'}">Escolher minhas áreas</a>
          ${online ? '<a class="btn claro" href="#cliente">Já sou cliente: agendar</a>' : zap ? `<a class="btn claro" href="${esc(zap)}" target="_blank" rel="noopener">Agendar avaliação gratuita</a>` : ''}
        </div>
        ${g.perfil ? `<a class="nota-google" href="${esc(g.perfil)}" target="_blank" rel="noopener"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.4l-5.8 3.1 1.1-6.5L2.6 9.4l6.5-.9z"/></svg><span>${nota}</span></a>` : ''}
        <p class="primeiro-passo">Não precisa decidir tudo agora. ${menorPreco ? `Experimente uma <a href="#areas">sessão avulsa a partir de ${BRL(menorPreco)}</a>, ou converse` : 'Converse'} com a gente${zapDuvida ? ` pelo <a href="${esc(zapDuvida)}" target="_blank" rel="noopener">WhatsApp</a>` : ''}${zapDuvida && ig ? ' ou' : ''}${ig ? ` pelo <a href="https://ig.me/m/${esc(ig)}" target="_blank" rel="noopener">direct do Instagram</a>` : ''}, como sempre.</p>
      </div>
      <div class="foto" role="img" aria-label="Pernas com a pele lisa e hidratada">
        ${maxParc > 1 ? `<div class="tag t2"><b>Pix ou cartão</b>em até ${maxParc}x no cartão</div>` : '<div class="tag t2"><b>Pix ou cartão</b>pagamento online seguro</div>'}
        ${menorPreco ? `<div class="tag t1">Sessão avulsa a partir de<b>${BRL(menorPreco)}</b></div>` : ''}
      </div>
    </div></div></section>
    ${d.pacotes.length ? `<section class="bloco" id="pacotes"><div class="secao"><h2>Pacotes de depilação a laser</h2>${lista(d.pacotes.map((p) => `<li>${esc(p.nome)}: ${nSessoes(p.sessoes)}, ${BRL(p.precoVista)} à vista</li>`))}</div></section>` : ''}
    ${d.areas.length ? `<section class="bloco" id="areas"><div class="secao"><h2>Sessão avulsa por área</h2>${lista(d.areas.map((a) => `<li>${esc(a.nome)}: ${BRL(a.preco)}</li>`))}</div></section>` : ''}
    <section class="bloco" id="contato"><div class="secao"><h2>Contato e endereço</h2>
      <p>Clínica de depilação a laser em ${esc(local(b))}.${c.endereco ? ` Endereço: ${esc(c.endereco)}.` : ''}${c.whatsapp ? ` WhatsApp: ${esc(c.whatsapp)}.` : ''}</p>
      ${lista(d.horarios.map((h) => `<li>${DIAS_PT[h.dia]}: ${h.aberto ? `${h.ini} às ${h.fim}` : 'fechado'}</li>`))}
    </div></section>`;
  }

  async function pagina(req, reply, caminho, status = 200) {
    const url = base(req);
    const c = store.config(); const s = { ...SITE_PADRAO, ...(c.site || {}) };
    if (!s.cnpj && c.nfse?.cnpj) s.cnpj = c.nfse.cnpj;
    const nome = c.nome || 'Soft Laser Clinic';
    let d = null;
    try { d = await ctx.site?.dadosPublicos?.(); } catch { d = null; }
    const b = d?.google?.bairro || bairroDoSite(s);
    const p = PAGINAS[caminho] || { titulo: (n) => `Página não encontrada · ${n}`, desc: () => '' };
    const inicio = caminho === '/';
    const titulo = (inicio && String(s.tituloGoogle || '').trim()) || p.titulo(nome, b);
    const desc = (inicio && String(s.descricaoGoogle || '').trim()) || (typeof p.desc === 'function' ? p.desc(nome, b) : p.desc);
    const gv = codigoVerificacao(s.googleVerificacao); const bv = codigoVerificacao(s.bingVerificacao);
    const cab = [
      `<title>${esc(titulo)}</title>`,
      desc ? `<meta name="description" content="${esc(desc)}">` : '',
      PAGINAS[caminho] ? `<link rel="canonical" href="${esc(url + caminho)}">` : '<meta name="robots" content="noindex">',
      inicio && gv ? `<meta name="google-site-verification" content="${esc(gv)}">` : '',
      inicio && bv ? `<meta name="msvalidate.01" content="${esc(bv)}">` : '',
      '<meta property="og:type" content="website">',
      '<meta property="og:locale" content="pt_BR">',
      `<meta property="og:site_name" content="${esc(nome)}">`,
      `<meta property="og:title" content="${esc(titulo)}">`,
      desc ? `<meta property="og:description" content="${esc(desc)}">` : '',
      `<meta property="og:url" content="${esc(url + caminho)}">`,
      `<meta property="og:image" content="${esc(url)}/marca/foto-rosto.jpg">`,
      '<meta property="og:image:width" content="2000">',
      '<meta property="og:image:height" content="1333">',
      `<meta property="og:image:alt" content="${esc(`${nome}, depilação a laser em ${local(b)}`)}">`,
      '<meta name="twitter:card" content="summary_large_image">',
      PRELOAD_FONTES,
      inicio ? '<link rel="preload" as="image" href="/marca/foto-pernas.webp" media="(min-width: 861px)" fetchpriority="high">' : '',
      inicio ? '<link rel="preload" as="image" href="/marca/foto-pernas-600.webp" media="(max-width: 860px)" fetchpriority="high">' : '',
      inicio && d ? `<script type="application/ld+json">${jsonSeguro(dadosEstruturados(url, d, s, nome, desc))}</script>` : '',
      PAGINAS_CONTEUDO[caminho]?.estruturado ? `<script type="application/ld+json">${jsonSeguro({ '@context': 'https://schema.org', ...PAGINAS_CONTEUDO[caminho].estruturado() })}</script>` : '',
    ].filter(Boolean).join('\n');
    let html = modeloV
      .replace(/<title>[\s\S]*?<\/title>\n/, '')
      .replace(/<meta name="description"[^>]*>\n/, '')
      .replace(/<meta property="og:image"[^>]*>\n/, '')
      .replace('<!--CABECALHO-->', cab);
    if (d) html = html.replace('<script src="/js/site.js', `<script type="application/json" id="dadosSite">${jsonSeguro(d)}</script>\n<script src="/js/site.js`);
    const cont = PAGINAS_CONTEUDO[caminho];
    if (cont && d) html = html.replace('<body>', '<body data-conteudo="1">').replace('<div class="carregando">Carregando…</div>', cont.corpo(d));
    if (inicio && d && d.ativo) html = html.replace('<div class="carregando">Carregando…</div>', conteudoInicial(d));
    return reply.code(status).type('text/html; charset=utf-8').send(html);
  }

  app.get('/', (req, reply) => pagina(req, reply, '/'));
  app.get('/termos', (req, reply) => pagina(req, reply, '/termos'));
  app.get('/privacidade', (req, reply) => pagina(req, reply, '/privacidade'));
  app.get('/cancelamento', (req, reply) => pagina(req, reply, '/cancelamento'));
  app.get('/cookies', (req, reply) => pagina(req, reply, '/cookies'));
  app.get('/acessibilidade', (req, reply) => pagina(req, reply, '/acessibilidade'));
  for (const k of Object.keys(PAGINAS_CONTEUDO)) app.get(k, (req, reply) => pagina(req, reply, k));
  app.get('/llms.txt', async (req, reply) => {
    let d = null; try { d = await ctx.site?.dadosPublicos?.(); } catch { d = null; }
    if (!d) return reply.code(404).type('text/plain').send('');
    return reply.type('text/plain; charset=utf-8').send(llmsTxt(d, base(req)));
  });
  app.get('/pedido/:token', (req, reply) => pagina(req, reply, '/pedido'));

  app.get('/robots.txt', (req, reply) => reply.type('text/plain; charset=utf-8').send(
    `User-agent: *\nAllow: /\n${BLOQUEAR_ROBOS.map((p) => `Disallow: ${p}`).join('\n')}\n\n# Robôs de busca e de IA liberados de propósito: o site quer ser lido e citado com os dados certos.\n${['Googlebot', 'Bingbot', 'GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-SearchBot', 'PerplexityBot', 'Google-Extended', 'Applebot'].map((b) => `User-agent: ${b}\nAllow: /\n${BLOQUEAR_ROBOS.map((p) => `Disallow: ${p}`).join('\n')}\n`).join('\n')}\nSitemap: ${base(req)}/sitemap.xml\n`,
  ));

  app.get('/sitemap.xml', (req, reply) => {
    // Data real da última mudança: a página inicial muda com a versão publicada; as políticas, com VERSAO_POLITICAS.
    const url = base(req);
    const itens = Object.keys(PAGINAS).map((p) => `  <url><loc>${esc(url + p)}</loc><lastmod>${p === '/' ? INICIO : VERSAO_POLITICAS}</lastmod></url>`).join('\n');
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
