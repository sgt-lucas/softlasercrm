// Telas do site: primeira tela igual à do servidor, busca, selo único, cartão que não sai do lugar, aviso de
// pacote repetido, resumo e erros ao lado do campo em "Seus dados".
import fs from 'node:fs';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { lerConfig } from '../server/config.js';
import { criarApp } from '../server/app.js';
import { PERFIL_GOOGLE } from '../server/correcoes.js';
import { abrirSite } from './ajuda/site.js';

const pac = (id, nome, areas, sessoes, vista, mais = {}) => ({ id, nome, areas, sessoes, precoVista: vista, precoPrazo: vista, maxParcelas: vista >= 599 ? 10 : 5, ...mais });
const PACOTES = [
  pac('axF', 'Axilas · Feminino · 10 sessões', ['ax'], 10, 299, { maisEscolhido: true }),
  pac('axFp', 'Axilas · Feminino · 10 sessões · Promoção', ['ax'], 10, 199, { promocional: true, maisEscolhido: true }),
  pac('buP', 'Buço + Mento (Queixo) · Feminino · 10 sessões · Promoção', ['bu'], 10, 399, { promocional: true, maisEscolhido: true }),
  pac('peF', 'Pernas Inteiras · Feminino · 10 sessões', ['pe'], 10, 1299),
  pac('peF5', 'Pernas Inteiras · Feminino · 5 sessões', ['pe'], 5, 999),
  pac('liF', 'Linha Alba · Feminino · 10 sessões', ['li'], 10, 299),
  pac('baM', 'Barba Completa · Masculino · 10 sessões', ['ba'], 10, 799, { maisEscolhido: true }),
  // A caixa de busca só aparece com lista comprida: pacotes de enchimento.
  ...[2, 3, 4, 5, 6, 7, 8, 9, 12].map((n) => pac(`peM${n}`, `Pernas Inteiras · Masculino · ${n} sessões`, ['pe'], n, 1000 + n * 40)),
];
const AREAS = [['pe', 'Pernas Inteiras', 159.9, 40], ['ab', 'Abdômen', 99.9, 15], ['ax', 'Axilas', 49.9, 5], ['bu', 'Buço', 39.9, 5], ['li', 'Linha Alba', 39.9, 5], ['ba', 'Barba Completa', 99.9, 20], ...['Coxas', 'Joelhos', 'Lombar', 'Mãos e Dedos', 'Pés e Dedos', 'Ombros', 'Nuca', 'Orelhas'].map((n, i) => [`x${i}`, n, 69.9, 10])].map(([id, nome, preco, duracao]) => ({ id, nome, preco, duracao }));
const SITE = { whatsapp: '(61) 99999-0000', instagram: '@softlaserclinic_', perfilGoogle: PERFIL_GOOGLE, notaGoogle: 5, avaliacoesGoogle: 13, notaGoogleEm: new Date().toISOString().slice(0, 10) };
const CONFIG = { nome: 'Soft Laser', contas: [{ id: 'ct1', nome: 'Online', tipo: 'gateway' }], profissionais: [], salas: [], areas: AREAS, pacotesModelo: PACOTES, site: SITE };

let app, mock, admin;
const req = (method, url, payload) => app.inject({ method, url, payload, headers: { 'x-sl': '1', ...(admin ? { cookie: admin } : {}) } });
const configurar = async (site = {}, mais = {}) => { const r = await req('PUT', '/api/dados/config/clinica', { ...CONFIG, ...mais, site: { ...SITE, ...site } }); assert.equal(r.statusCode, 200, r.body); };
before(async () => {
  mock = http.createServer((rq, rs) => { rs.writeHead(200, { 'content-type': 'application/json' }); rs.end(JSON.stringify({ id: 1, nickname: 'CLINICA' })); });
  await new Promise((ok) => mock.listen(0, '127.0.0.1', ok));
  app = await criarApp(lerConfig({ databaseUrl: process.env.TEST_DATABASE_URL || '', dataDir: 'memory://', logger: false, publicUrl: 'https://softlaser.exemplo.com.br', mpBase: `http://127.0.0.1:${mock.address().port}`, codigoInstalacao: '' }));
  const r = await req('POST', '/api/configurar', { nome: 'Admin', login: 'admin', senha: 'umaSenhaBoa1' });
  admin = [].concat(r.headers['set-cookie']).find((x) => x.startsWith('sl_sessao=')).split(';')[0];
  await configurar();
  await req('PUT', '/api/admin/mercadopago', { token: 'TEST-1234567890123456789012345678901234' });
});
after(async () => { await app.close(); mock.close(); });
const semEspaco = (h) => h.replace(/>\s+/g, '>').replace(/\s+</g, '<').replace(/\s+/g, ' ').trim();
const nomes = (t, grade) => t.visiveis(grade).map((el) => t.texto(el.querySelector('h3, b')));

test('primeira tela: o que o servidor manda pronto é igual ao que o site desenha (nada pula ao abrir)', async () => {
  const t = await abrirSite(app);
  assert.deepEqual(t.erros, []);
  assert.ok(t.heroServidor, 'o topo já vem no HTML');
  assert.equal(semEspaco(t.$('#conteudo .hero').outerHTML), semEspaco(t.heroServidor));
  assert.match(t.texto('.hero .sub'), /Sobradinho.*hora marcada/);
  assert.match(t.texto('.nota-google'), /5,0 no Google, 13 avaliações/);
  assert.equal(t.$('.nota-google').getAttribute('href'), PERFIL_GOOGLE);
  assert.doesNotMatch(t.texto('#conteudo'), /tecnologia de ponta/i);
});

test('busca: acha sem acento e pelo apelido, inclui promoções e, sem resultado, leva ao WhatsApp', async () => {
  const t = await abrirSite(app);
  await t.digitar('#buscaPacote', 'buco');
  assert.deepEqual(nomes(t, '#gradePacotes'), ['Buço + Mento (Queixo)']);
  assert.match(t.texto(t.visiveis('#gradePacotes')[0]), /em promoção/);
  await t.digitar('#buscaPacote', 'barriga');
  assert.deepEqual(nomes(t, '#gradePacotes'), ['Linha Alba']);
  await t.digitar('#buscaArea', 'abdomen');
  assert.deepEqual(nomes(t, '#listaAreas'), ['Abdômen']);
  await t.digitar('#buscaPacote', 'barba');
  assert.equal(t.visiveis('#gradePacotes').length, 0);
  assert.match(t.texto('#semPacote'), /Ver no masculino/);
  await t.clicar('#semPacote [data-trocar-gen]');
  assert.deepEqual(nomes(t, '#gradePacotes'), ['Barba Completa']);
  await t.digitar('#buscaPacote', 'xyz');
  assert.match(t.$('#semPacote a').getAttribute('href'), /^https:\/\/wa\.me\/5561999990000/);
  await t.digitar('#buscaPacote', '');
  assert.ok(!nomes(t, '#gradePacotes').includes('Buço + Mento (Queixo)'), 'sem busca, a promoção fica só na lista dela');
});

test('sessão avulsa abre pela área do preço anunciado e há um selo só', async () => {
  const t = await abrirSite(app);
  assert.match(t.texto(t.visiveis('#listaAreas')[0]), /Buço.*39,90/);
  assert.equal(t.$$('.selo.mais-escolhido').length, 1);
  assert.equal(t.$('.selo.mais-escolhido').closest('[data-pac]').dataset.pac, 'axFp');
});

test('no toque o cartão não sai do lugar, ganha contorno e o aviso leva ao carrinho; só na próxima busca ele sobe', async () => {
  const t = await abrirSite(app);
  const ordem = () => [...t.$('#gradePacotes').children].map((el) => el.dataset.pac);
  const antes = ordem(); const ultimo = antes.at(-1);
  await t.clicar(`#gradePacotes [data-pac="${ultimo}"] [data-add]`);
  assert.deepEqual(ordem(), antes);
  assert.ok(t.$(`#gradePacotes [data-pac="${ultimo}"]`).classList.contains('escolhido'));
  assert.equal(t.$('#aviso').hidden, false); assert.match(t.texto('#aviso'), /Adicionado.*Ver carrinho/);
  await t.clicar('#aviso [data-ver-carrinho]');
  assert.equal(t.$('#gaveta').hidden, false);
  await t.clicar('[data-gen="m"]'); await t.clicar('[data-gen=""]');
  assert.equal(ordem()[0], ultimo, 'ao filtrar, o escolhido vai para o topo');
});

test('mesmo pacote duas vezes: o carrinho avisa e deixa só o mais barato com um toque', async () => {
  const t = await abrirSite(app, { guardado: { sl_carrinho: JSON.stringify([{ tipo: 'pacote', id: 'axF' }, { tipo: 'pacote', id: 'axFp' }]) } });
  await t.clicar('#abrirCarrinho');
  assert.match(t.texto('.repetido'), /entrou duas vezes.*199,00.*299,00/);
  await t.clicar('.repetido [data-rm]');
  assert.equal(t.$('.repetido'), null);
  assert.match(t.texto('#gaveta'), /199,00/); assert.doesNotMatch(t.texto('#gaveta'), /299,00/);
});

test('um preço só ligado: some o preço repetido, a promoção entra nas duas listas e o carrinho antigo é trocado', async () => {
  await configurar({ umPrecoPorPacote: true });
  const t = await abrirSite(app, { guardado: { sl_carrinho: JSON.stringify([{ tipo: 'pacote', id: 'axF' }]) } });
  assert.equal(t.$('[data-pac="axF"]'), null);
  assert.ok(t.$('#gradePacotes [data-pac="axFp"]')); assert.ok(t.$('#gradePromo [data-pac="axFp"]'));
  await t.digitar('#buscaPacote', 'axilas');
  assert.equal(t.visiveis('#gradePacotes').length, 1, 'na busca aparece uma vez só');
  await t.clicar('#abrirCarrinho');
  assert.match(t.texto('#gaveta'), /199,00/); assert.doesNotMatch(t.texto('#gaveta'), /299,00/);
  await configurar();
});

test('"Seus dados": resumo no topo, etapa e o erro ao lado de cada campo, sem enviar nada', async () => {
  const t = await abrirSite(app, { guardado: { sl_carrinho: JSON.stringify([{ tipo: 'pacote', id: 'axFp' }]) } });
  await t.clicar('#abrirCarrinho');
  const garantia = t.texto('#conteudo .garantia-lista');
  assert.ok(garantia && t.texto('#gaveta').includes(garantia), 'o reembolso aparece no carrinho, antes de continuar');
  await t.clicar('#finalizar');
  assert.match(t.texto('#janela'), /Etapa 1 de 2/);
  assert.match(t.texto('.resumo-pedido'), /Axilas.*Total.*199,00/);
  assert.ok(!t.texto('#janela').includes(garantia), 'o texto de reembolso não se repete nesta tela');
  const antes = t.pedidos.filter((p) => /pedido|carrinho$/.test(p.url)).length;
  await t.espera(60); // a janela põe o foco no título ao abrir
  await t.enviar('#fDados');
  const invalidos = t.$$('#fDados [aria-invalid="true"]');
  assert.equal(invalidos.length, 5);
  for (const el of invalidos) { const er = t.doc.getElementById(`e${el.id}`); assert.ok(t.texto(er).length > 5, `erro de ${el.name}`); assert.ok(el.getAttribute('aria-describedby').split(' ').includes(er.id)); }
  assert.equal(t.doc.activeElement, invalidos[0], 'o cursor vai para o primeiro campo com erro');
  assert.equal(t.pedidos.filter((p) => /pedido|carrinho$/.test(p.url)).length, antes);
});

test('preços: a comparação só aparece quando a sessão sai mesmo mais barata, e a economia diz a base', async () => {
  const t = await abrirSite(app);
  assert.match(t.texto('#gradePacotes [data-pac="peF"] .comparar'), /Por R\$ 300 a mais que o de 5 sessões, você leva o dobro/);
  assert.match(t.texto('#gradePromo [data-pac="axFp"]'), /Economia de R\$ 300 sobre 10 sessões avulsas/);
  assert.match(t.texto('#gradePromo [data-pac="axFp"]'), /5x R\$ 39,80.*R\$ 199,00 à vista/, 'parcela com o total logo abaixo');
  assert.equal(t.$('#gradePacotes [data-pac="baM"] .comparar'), null);
  await configurar({}, { pacotesModelo: PACOTES.filter((m) => m.id !== 'peF5') });
  assert.equal((await abrirSite(app)).$('#gradePacotes [data-pac="peF"] .comparar'), null, 'pacote feminino não se compara com o masculino');
  await configurar({}, { pacotesModelo: PACOTES.map((m) => (m.id === 'peF5' ? { ...m, precoVista: 649.8, precoPrazo: 649.8 } : m)) });
  const u = await abrirSite(app);
  assert.equal(u.$('#gradePacotes [data-pac="peF"] .comparar'), null, 'centavos de diferença não viram argumento');
  await configurar();
});

test('foto, responsável técnica, aparelho e "Dói?" só aparecem depois de preenchidos', async () => {
  let t = await abrirSite(app);
  assert.equal(t.$('#quem-cuida'), null); assert.doesNotMatch(t.texto('.duvidas'), /Dói\?/);
  await configurar({ responsavelTecnico: 'Nome de Teste, Enfermeira, Coren-DF 000.000', aparelho: 'Aparelho de Teste', textoDor: 'Texto aprovado de teste.' });
  t = await abrirSite(app);
  assert.match(t.texto('#quem-cuida'), /Nome de Teste.*Aparelho de Teste/);
  assert.match(t.texto('.duvidas'), /Dói\?.*Texto aprovado de teste\./);
  await configurar();
});

test('iPhone: a janela da compra mede a área visível (nunca vh) e o campo de data não passa da largura', () => {
  const css = fs.readFileSync(new URL('../public/css/site.css', import.meta.url), 'utf8');
  const caixa = css.match(/\.janela(-caixa)?\{[^}]*\}/g).join('');
  assert.match(caixa, /max-height:100%/); assert.doesNotMatch(caixa, /\dvh/);
  assert.match(css, /input\[type="date"\]\{[^}]*appearance:none/);
});

test('português: pacote de uma sessão no singular e o texto de reembolso com "vir"', async () => {
  await configurar({}, { pacotesModelo: [...PACOTES, pac('axM1', 'Axilas · Feminino · Manutenção · 1 sessão', ['ax'], 1, 40)] });
  const html = (await req('GET', '/')).body;
  assert.match(html, /Manutenção · 1 sessão: 1 sessão, R\$\s40,00 à vista/);
  assert.match(html, /"description":"1 sessão"/);
  const t = await abrirSite(app, { guardado: { sl_carrinho: JSON.stringify([{ tipo: 'pacote', id: 'axM1' }]) } });
  await t.clicar('#abrirCarrinho');
  assert.match(t.texto('#gaveta'), /1 sessão · Axilas/);
  assert.match(t.texto('#gaveta'), /Se na avaliação a profissional vir que/);
  assert.doesNotMatch(html + t.texto('body'), /\b1 sessões|profissional ver\b/);
  await configurar();
});
