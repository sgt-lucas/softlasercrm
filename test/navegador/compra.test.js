// A compra no site, do pacote até a tela de pagamento, em navegador de verdade: Chrome (Chromium) e o motor do
// Safari (WebKit), em celular e computador. O jsdom dos outros testes não desenha a tela e não vê botão cortado.
// Tudo aqui é de mentira: banco em memória, cliente inventada e Mercado Pago simulado. Nada sai desta máquina.
// NAVEGADORES=chromium roda só num deles; CAPTURAS=pasta guarda uma foto de cada tela.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdirSync } from 'node:fs';
import * as pw from 'playwright';
import { lerConfig } from '../../server/config.js';
import { criarApp } from '../../server/app.js';

// barras: espaço (px) que as barras do navegador do celular ocupam e que o vh conta como se fosse tela.
const TELAS = [
  { nome: 'iPhone 15', motor: 'webkit', aparelho: pw.devices['iPhone 15'], barras: 90, iphone: true, forma: 'parcelado' },
  { nome: 'iPhone SE', motor: 'webkit', aparelho: { ...pw.devices['iPhone SE'], viewport: { width: 320, height: 460 } }, barras: 90, iphone: true, forma: 'vista' },
  { nome: 'Mac com Safari', motor: 'webkit', aparelho: pw.devices['Desktop Safari'], forma: 'parcelado' },
  { nome: 'celular Android', motor: 'chromium', aparelho: pw.devices['Galaxy S24'], barras: 60, forma: 'vista' },
  { nome: 'computador com Chrome', motor: 'chromium', aparelho: pw.devices['Desktop Chrome'], forma: 'parcelado' },
];
const MOTORES = (process.env.NAVEGADORES || 'chromium,webkit').split(',');
const FOTOS = process.env.CAPTURAS;

const CONFIG = {
  nome: 'Soft Laser', contas: [{ id: 'ct1', nome: 'Online', tipo: 'gateway' }], profissionais: [], salas: [],
  areas: [{ id: 'ax', nome: 'Axilas', preco: 49.9, duracao: 5 }, { id: 'vi', nome: 'Virilha Completa', preco: 99.9, duracao: 15 }, { id: 'pe', nome: 'Perianal', preco: 49.9, duracao: 5 }],
  pacotesModelo: [
    { id: 'trio', nome: 'Virilha Completa + Perianal + Axilas · Feminino · 10 sessões · Promoção', areas: ['vi', 'pe', 'ax'], sessoes: 10, precoVista: 999, precoPrazo: 1099, maxParcelas: 10, promocional: true },
    { id: 'axF', nome: 'Axilas · Feminino · 10 sessões', areas: ['ax'], sessoes: 10, precoVista: 299, precoPrazo: 299, maxParcelas: 5 },
  ],
  site: { whatsapp: '(61) 99999-0000' },
};
const TOTAL = { vista: 999, parcelado: 1099 };
const CLIENTE = { cNome: 'Maria Aparecida dos Santos Albuquerque Cavalcante', cTel: '61999990000', cEmail: 'maria.teste@exemplo.com.br', cCpf: '52998224725' };

let app, mp, admin, site;
const preferencias = [];
before(async () => {
  mp = http.createServer((rq, rs) => {
    let corpo = ''; rq.on('data', (c) => { corpo += c; });
    rq.on('end', () => {
      if (rq.url.startsWith('/pagar')) { rs.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return rs.end('<!doctype html><title>Pagamento simulado</title><h1>Pagamento simulado</h1>'); }
      const pref = rq.url === '/checkout/preferences' && preferencias.push(JSON.parse(corpo));
      rs.writeHead(pref ? 201 : 200, { 'content-type': 'application/json' });
      rs.end(JSON.stringify(pref ? { id: `p${pref}`, init_point: `http://127.0.0.1:${mp.address().port}/pagar?pref=${pref}` } : { id: 1, nickname: 'CLINICA' }));
    });
  });
  await new Promise((ok) => mp.listen(0, '127.0.0.1', ok));
  app = await criarApp(lerConfig({ databaseUrl: '', dataDir: 'memory://', logger: false, publicUrl: '', mpBase: `http://127.0.0.1:${mp.address().port}`, codigoInstalacao: '' }));
  site = await app.listen({ port: 0, host: '127.0.0.1' });
  const pedir = (method, url, payload) => app.inject({ method, url, payload, headers: { 'x-sl': '1', cookie: admin || '' } });
  const r = await pedir('POST', '/api/configurar', { nome: 'Admin', login: 'admin', senha: 'umaSenhaBoa1' });
  admin = [].concat(r.headers['set-cookie']).find((x) => x.startsWith('sl_sessao=')).split(';')[0];
  assert.equal((await pedir('PUT', '/api/dados/config/clinica', CONFIG)).statusCode, 200);
  assert.equal((await pedir('PUT', '/api/admin/mercadopago', { token: 'TEST-1234567890123456789012345678901234' })).statusCode, 200);
});
after(async () => { await app?.close(); mp.close(); });

// Roda dentro da página: lista o que a cliente não conseguiria ver inteiro ou tocar em `raiz`.
function defeitos({ raiz, iphone }) {
  const caixa = document.querySelector(raiz); const largura = document.documentElement.clientWidth; const ruins = [];
  const nome = (el) => `"${(el.innerText || el.labels?.[0]?.innerText || el.getAttribute('aria-label') || el.id || el.tagName).trim().replace(/\s+/g, ' ').slice(0, 40)}"`;
  const aVista = (el) => { const r = el.getBoundingClientRect(); return el.checkVisibility() && r.width > 1 && r.height > 1; };
  // O campo de data nativo do iPhone ignora o border-box; os navegadores de teste, não.
  if (iphone) caixa.querySelectorAll('input[type=date]').forEach((el) => { if (getComputedStyle(el).appearance !== 'none') el.style.setProperty('box-sizing', 'content-box', 'important'); });
  if (document.documentElement.scrollWidth > largura) ruins.push('a página anda para o lado');
  const direita = Math.max(...[...caixa.querySelectorAll('*')].filter(aVista).map((el) => el.getBoundingClientRect().right));
  if (direita > largura + 1) ruins.push(`o conteúdo vai até ${Math.round(direita)} px numa tela de ${largura} px de largura`);
  for (const el of caixa.querySelectorAll('button:not([disabled]), a.btn, input, select')) {
    if (!aVista(el)) continue;
    if (el.getBoundingClientRect().right > el.parentElement.getBoundingClientRect().right + 1) ruins.push(`${nome(el)} passa do espaço dele`);
    if (el.scrollWidth > el.clientWidth + 1 && el.tagName !== 'INPUT') ruins.push(`${nome(el)} está com o texto cortado`);
    el.scrollIntoView({ block: 'center', behavior: 'instant' });
    const r = el.getBoundingClientRect();
    if (r.top < -1 || r.bottom > innerHeight + 1) { ruins.push(`${nome(el)} fica cortado: vai até ${Math.round(r.bottom)} px numa tela de ${innerHeight} px de altura`); continue; }
    if (r.right > largura + 1) { ruins.push(`${nome(el)} fica cortado: vai até ${Math.round(r.right)} px numa tela de ${largura} px de largura`); continue; }
    const x = r.left + r.width / 2; const livre = (y) => { const em = document.elementFromPoint(x, y); return el.contains(em) || el.closest('label')?.contains(em); };
    if (![r.top + 3, r.top + r.height / 2, r.bottom - 3].every(livre)) ruins.push(`${nome(el)} está coberto por outra coisa`);
  }
  return ruins;
}

for (const { nome, motor, aparelho, barras = 0, iphone = false, forma } of TELAS) {
  test(`compra no site: ${nome} (${motor}), ${forma === 'vista' ? 'à vista' : 'parcelado'}`, { skip: !MOTORES.includes(motor) && 'navegador não pedido', timeout: 120_000 }, async (t) => {
    const navegador = await pw[motor].launch(); t.after(() => navegador.close());
    const ctx = await navegador.newContext({ ...aparelho, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' });
    ctx.setDefaultTimeout(15_000);
    await ctx.addInitScript(() => localStorage.setItem('sl_oferta', '1')); // a oferta de cadastro abre sozinha em 20 s
    const page = await ctx.newPage();
    const erros = []; const fora = [];
    page.on('pageerror', (e) => erros.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') erros.push(m.text()); });
    await ctx.route((u) => u.hostname !== '127.0.0.1', (r) => { fora.push(r.request().url()); return r.abort(); });
    // No celular, vh é a altura SEM as barras do navegador, maior que a tela visível. O navegador de teste não tem barras.
    if (barras) await ctx.route(/\.css(\?|$)/, async (r) => {
      const resposta = await r.fetch(); const cheia = aparelho.viewport.height + barras;
      await r.fulfill({ response: resposta, body: (await resposta.text()).replace(/([\d.]+)l?vh\b/g, (_, n) => `${(n * cheia) / 100}px`) });
    });

    const tocar = (s) => (aparelho.hasTouch ? page.locator(s).tap() : page.locator(s).click());
    const texto = async (s) => (await page.locator(s).innerText()).replace(/\s+/g, ' ');
    let n = 0;
    const foto = async (parte) => { if (!FOTOS) return; mkdirSync(FOTOS, { recursive: true }); await page.screenshot({ path: `${FOTOS}/${nome.replace(/\s/g, '-')}-${n}-${parte}.png` }); };
    const conferir = async (raiz, etapa) => {
      n += 1; await foto('comeco');
      const ruins = await page.evaluate(defeitos, { raiz, iphone }); await foto('fim');
      assert.deepEqual(ruins, [], `defeito na tela "${etapa}"`);
    };

    await page.goto(site);
    await conferir('#avisoCookies', 'aviso de cookies');
    await tocar('[data-cookies="nao"]');
    await conferir('[data-pac="trio"]', 'cartão do pacote');
    await tocar('[data-pac="trio"] [data-add]');
    assert.equal(await texto('#qtdCarrinho'), '1');

    await tocar('#abrirCarrinho');
    await tocar(`.forma:has([value="${forma}"])`);
    await conferir('#gaveta .gaveta-painel', 'carrinho');
    await tocar('#finalizar');

    await conferir('#janela .janela-caixa', 'Seus dados');
    await tocar('#fDados .primario');
    assert.match(await texto('#eDados'), /Falta acertar 5 campos/);
    await conferir('#janela .janela-caixa', 'Seus dados, com os avisos de erro');
    for (const [id, valor] of Object.entries(CLIENTE)) await page.locator(`#${id}`).pressSequentially(valor);
    await page.locator('#cNasc').fill('1990-05-10');
    assert.equal(await page.locator('#cCpf').inputValue(), '529.982.247-25');
    assert.equal(await page.locator('#cTel').inputValue(), '(61) 99999-0000');
    await conferir('#janela .janela-caixa', 'Seus dados, preenchido');
    await tocar('#fDados .primario');

    await conferir('#janela .janela-caixa', 'Revisar e pagar');
    assert.match(await texto('#janelaCorpo'), new RegExp(CLIENTE.cNome));
    assert.match(await texto('#janelaCorpo .t'), forma === 'vista' ? /Total.*999,00/ : /Total.*1\.099,00/);
    await tocar('#pagar');
    assert.match(await texto('#ePag'), /aceita os termos/);
    await page.locator('#aceite').check();
    await tocar('#pagar');
    await conferir('#janela .janela-caixa', 'Tudo certo para pagar?');
    await tocar('#pagar');
    await page.waitForURL(/\/pagar\?pref=/);
    assert.equal(await texto('h1'), 'Pagamento simulado');

    // O que chegou ao Mercado Pago e ficou no sistema é o que a cliente viu.
    const pref = preferencias.at(-1);
    assert.deepEqual(pref.items.map((i) => i.unit_price), [TOTAL[forma]]);
    assert.equal(pref.payment_methods.installments, forma === 'vista' ? 1 : 10);
    const { colecoes } = (await app.inject({ url: '/api/dados', headers: { cookie: admin } })).json();
    const pedido = colecoes.pedidosSite.find((p) => p.id === pref.external_reference.replace('site:', ''));
    assert.deepEqual([pedido.status, pedido.total, pedido.forma, pedido.nome], ['aguardando', TOTAL[forma], forma, CLIENTE.cNome]);
    assert.deepEqual(erros, [], 'erros no navegador');
    assert.deepEqual(fora, [], 'o site chamou endereços de fora');
  });
}
