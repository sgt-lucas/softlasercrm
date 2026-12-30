// Correção única do catálogo de 09/12/2026: preços, parcelas, nomes padronizados e pacote escondido do site.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { corrigirCatalogo, corrigirContrato, nomePadraoPacote, MARCA_CATALOGO, MARCA_CONTRATO, TRECHOS_CONTRATO } from '../server/correcoes.js';
import { CLAUSULA_RE } from '../server/inadimplencia.js';

const areas = [
  { id: 'mig-ar-e2e3deefae462556', nome: 'Braços Inteiros ', preco: 99.9 },
  { id: 'mig-ar-9dd7881f8d4ec24e', nome: 'Mãos e dedos', preco: 49.9 },
  { id: 'mig-ar-263991cd66de86a7', nome: 'Virilha', preco: 89.9 },
  { id: 'mig-ar-298a47f7e2e21bdc', nome: 'Perianal (ânus)', preco: 49.9 },
  { id: 'mig-ar-3e5dd383b44c13e9', nome: 'Joelho', preco: 49.9 },
  { id: 'mig-ar-993b5207b02a3fe9', nome: 'Rosto Inteiro', preco: 99.9 },
];
const base = () => ({
  areas: structuredClone(areas),
  pacotesModelo: [
    { id: 'mig-pm-a47a685aa699b42f', nome: 'PROMOCIONAL - FULL BODY (CORPO TODO) 5 SESSÕES', areas: ['mig-ar-263991cd66de86a7'], sessoes: 5, precoVista: 1999, precoPrazo: 1990, maxParcelas: 10 },
    { id: 'mig-pm-9281bda50972084a', nome: 'Áreas Femininas - Joelhos (10 sessões)', areas: ['mig-ar-3e5dd383b44c13e9'], sessoes: 10, precoVista: 299, precoPrazo: 199, maxParcelas: 5 },
    { id: 'mig-pm-8f1be4c02da90b5e', nome: 'Áreas Masculinas- PROMOCIONAL (05 SESSÕES) Perianal', areas: ['mig-ar-298a47f7e2e21bdc'], sessoes: 10, precoVista: 199, precoPrazo: 199, maxParcelas: 5 },
    { id: 'mig-pm-125787a6be61f263', nome: 'Áreas Femininas- PROMOCIONAL (10 SESSÕES)- Braços Completos + Mãos e Dedos (Fem)', areas: ['mig-ar-e2e3deefae462556'], sessoes: 10, precoVista: 799, precoPrazo: 799, maxParcelas: 10 },
    { id: 'mig-pm-dc4a1980726dc931', nome: 'Áreas Masculinas - Braços Inteiros (10 Sessões)', areas: ['mig-ar-e2e3deefae462556'], sessoes: 10, precoVista: 999, precoPrazo: 999, maxParcelas: 10 },
    { id: 'mig-pm-09739bb3319a63b4', nome: 'Áreas Masculinas - Testículos (10 sessões)', areas: ['mig-ar-263991cd66de86a7'], sessoes: 10, precoVista: 299, precoPrazo: 299, maxParcelas: 1 },
    { id: 'mig-pm-f8b4f0c158fb01ea', nome: 'RECORRENTE - 10 sessões de ROSTO COMPLETO', areas: ['mig-ar-993b5207b02a3fe9'], sessoes: 10, precoVista: 838.8, precoPrazo: 838.8, maxParcelas: 1 },
    { id: 'x1', nome: 'Áreas Femininas- PROMOCIONAL (10 SESSÕES) Virilha + Perianal (Fem)', areas: ['mig-ar-298a47f7e2e21bdc', 'mig-ar-263991cd66de86a7'], sessoes: 10, precoVista: 699, precoPrazo: 699, maxParcelas: 10 },
    { id: 'vit', nome: 'Vitalício Axilas', vitalicio: true, areas: [], sessoes: 0, precoVista: 1 },
  ],
  site: { pacotesOcultos: ['outro'] },
});
const achar = (c, id) => c.pacotesModelo.find((m) => m.id === id);

test('corrige preços e dados errados dos pacotes', () => {
  const { config: c } = corrigirCatalogo(base());
  assert.deepEqual([achar(c, 'mig-pm-a47a685aa699b42f').precoVista, achar(c, 'mig-pm-a47a685aa699b42f').precoPrazo], [1990, 1990]);
  assert.deepEqual([achar(c, 'mig-pm-9281bda50972084a').precoVista, achar(c, 'mig-pm-9281bda50972084a').precoPrazo], [299, 299]);
  assert.equal(achar(c, 'mig-pm-8f1be4c02da90b5e').sessoes, 5);
  assert.deepEqual(achar(c, 'mig-pm-125787a6be61f263').areas, ['mig-ar-e2e3deefae462556', 'mig-ar-9dd7881f8d4ec24e']);
  assert.equal(achar(c, 'mig-pm-dc4a1980726dc931').precoVista, 799);
  assert.equal(achar(c, 'mig-pm-09739bb3319a63b4').maxParcelas, 5);
  assert.deepEqual(c.site.pacotesOcultos.sort(), ['mig-pm-f8b4f0c158fb01ea', 'outro']);
  assert.ok(c.correcoes[MARCA_CATALOGO]);
});

test('não sobrescreve o que a clínica já mudou pelo Catálogo', () => {
  const b = base();
  achar(b, 'mig-pm-dc4a1980726dc931').precoVista = 899; achar(b, 'mig-pm-dc4a1980726dc931').precoPrazo = 899;
  const { config: c } = corrigirCatalogo(b);
  assert.equal(achar(c, 'mig-pm-dc4a1980726dc931').precoVista, 899);
});

test('padroniza nomes e guarda o nome antigo para a importação', () => {
  const { config: c } = corrigirCatalogo(base());
  assert.equal(c.areas.find((a) => a.id === 'mig-ar-e2e3deefae462556').nome, 'Braços Inteiros');
  assert.equal(c.areas.find((a) => a.id === 'mig-ar-3e5dd383b44c13e9').nome, 'Joelhos');
  assert.deepEqual(c.areas.find((a) => a.id === 'mig-ar-3e5dd383b44c13e9').nomesAntigos, ['Joelho']);
  assert.equal(achar(c, 'x1').nome, 'Virilha + Perianal · Feminino · 10 sessões · Promoção');
  assert.equal(achar(c, 'x1').promocional, true);
  assert.deepEqual(achar(c, 'x1').nomesAntigos, ['Áreas Femininas- PROMOCIONAL (10 SESSÕES) Virilha + Perianal (Fem)']);
  assert.equal(achar(c, 'mig-pm-a47a685aa699b42f').nome, 'Corpo Todo (Full Body) · 5 sessões · Promoção');
  assert.equal(achar(c, 'mig-pm-8f1be4c02da90b5e').nome, 'Perianal · Masculino · 5 sessões · Promoção');
  assert.equal(achar(c, 'mig-pm-f8b4f0c158fb01ea').nome, 'Rosto Inteiro · Recorrente · 10 sessões');
  assert.equal(achar(c, 'vit').nome, 'Vitalício Axilas');
});

test('nome padrão não inventa: sem área conhecida mantém o nome', () => {
  assert.equal(nomePadraoPacote({ nome: 'Pacote X', areas: ['nao-existe'], sessoes: 3 }, areas), 'Pacote X');
  assert.equal(nomePadraoPacote({ nome: 'Cotovelos - Feminino - Manutenção', areas: ['mig-ar-3e5dd383b44c13e9'], sessoes: 1 }, [{ id: 'mig-ar-3e5dd383b44c13e9', nome: 'Cotovelos' }]), 'Cotovelos · Feminino · Manutenção · 1 sessão');
});

test('rodar de novo não muda nada', () => {
  const { config: c1 } = corrigirCatalogo(base());
  const { config: c2, mudancas } = corrigirCatalogo(c1);
  assert.deepEqual(c2.pacotesModelo, c1.pacotesModelo);
  assert.deepEqual(mudancas, []);
});

test('contrato: o modelo salvo com o texto antigo fica igual ao padrão novo, sem multa para quem pede para cancelar', () => {
  const padrao = readFileSync(new URL('../public/js/app.js', import.meta.url), 'utf8').match(/const CONTRATO_PADRAO=`([^`]*)`/)[1];
  for (const [, novo] of TRECHOS_CONTRATO) assert.equal(padrao.split(novo).length, 2, novo);
  assert.match(padrao, CLAUSULA_RE); // os contratos novos seguem na regra de inadimplência
  const antigo = TRECHOS_CONTRATO.reduce((t, [velho, novo]) => t.replace(novo, velho), padrao);
  assert.notEqual(antigo, padrao);
  const { config } = corrigirContrato({ contratoModelo: antigo });
  assert.equal(config.contratoModelo, padrao);
  assert.ok(config.correcoes[MARCA_CONTRATO]);
});

test('contrato: sem modelo salvo ou com texto próprio da clínica, nada muda', () => {
  assert.equal('contratoModelo' in corrigirContrato({}).config, false);
  assert.equal(corrigirContrato({ contratoModelo: 'Texto da clínica' }).config.contratoModelo, 'Texto da clínica');
});
