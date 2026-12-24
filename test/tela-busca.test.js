// Busca nas listas compridas (clientes, pacotes): só escolhe quando a pessoa clica, e não aparece nos filtros das telas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { abrirSistema, CONFIG } from './ajuda/tela.js';

const NOMES = ['Ana Prado', 'Bia Prado', 'Carla Nunes', 'Dora Lima', 'Eva Castro', 'Fabi Melo', 'Gabi Rocha', 'Heli Souza', 'Iris Dias', 'Júlia Alves', 'Katia Reis', 'Lara Pinto', 'Mara Teles', 'Nina Costa'];
const clientes = NOMES.map((nome, i) => ({ id: `c${i + 1}`, nome, tel: `6199999${String(1000 + i)}` }));
const abrir = async (col = {}, extra = {}) => { const t = await abrirSistema({ tela: 'agenda', colecoes: { clientes, ...col }, ...extra }); await t.clicar('[data-act="newAg"]'); return t; };
const busca = (t, id = 'g_cli') => t.$(`#${id}`).closest('.sel-b').querySelector('.sel-q');
const itens = (t, id = 'g_cli') => [...t.$(`#${id}`).closest('.sel-b').querySelectorAll('.sel-l [role=option]')];

test('digitar mostra os resultados e não escolhe ninguém sozinho', async () => {
  const t = await abrir();
  await t.digitar(busca(t), 'prado');
  assert.deepEqual(itens(t).map((x) => x.textContent.split(' · ')[0]), ['Ana Prado', 'Bia Prado']);
  assert.equal(t.$('#g_cli').value, '');
  await t.clicar(itens(t)[1]);
  assert.equal(t.$('#g_cli').value, 'c2');
  assert.match(busca(t).value, /Bia Prado/);
  assert.equal(itens(t).length, 0);
  assert.deepEqual(t.erros, []);
});

test('acha por acento, por telefone e avisa quando não acha', async () => {
  const t = await abrir();
  await t.digitar(busca(t), 'julia');
  assert.equal(itens(t).length, 1);
  await t.digitar(busca(t), '9999-1003');
  assert.match(itens(t)[0].textContent, /Dora Lima/);
  await t.digitar(busca(t), 'zzz');
  assert.match(t.texto('.sel-l'), /Nada encontrado/);
});

test('sair do campo sem escolher devolve o que estava escolhido', async () => {
  const t = await abrir();
  await t.escolher('#g_cli', 'c3');
  assert.match(busca(t).value, /Carla Nunes/);
  await t.digitar(busca(t), 'bia');
  busca(t).focus(); t.$('#g_obs').focus(); await t.espera(250);
  assert.match(busca(t).value, /Carla Nunes/);
  assert.equal(t.$('#g_cli').value, 'c3');
});

test('as setas e o Enter escolhem sem enviar o formulário', async () => {
  const t = await abrir();
  await t.digitar(busca(t), 'prado');
  const tecla = (key) => busca(t).dispatchEvent(new t.w.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  tecla('ArrowDown'); tecla('ArrowDown'); tecla('Enter');
  assert.equal(t.$('#g_cli').value, 'c2');
  assert.equal(t.gravados('agendamentos').length, 0);
});

test('nos filtros das telas não entra busca nenhuma', async () => {
  const equipe = Array.from({ length: 20 }, (_, i) => ({ id: `x${i}`, nome: `Pessoa ${i}`, funcao: 'vendas', ativo: true }));
  const t = await abrirSistema({ tela: 'pacotes', config: { profissionais: [...CONFIG.profissionais, ...equipe] }, colecoes: { clientes } });
  await t.clicar('[data-act="vdFiltTog"]');
  await t.espera(60);
  assert.ok(t.$('#vdVend').options.length > 20);
  assert.equal(t.$$('#main .sel-q').length, 0);
  await t.ir('clientes');
  await t.espera(60);
  assert.equal(t.$$('#main .sel-q').length, 0);
});

test('em Nova venda a busca não cria coluna a mais na linha do item', async () => {
  const pacotesModelo = Array.from({ length: 20 }, (_, i) => ({ id: `m${i}`, nome: `Modelo ${i}`, areas: ['a1'], sessoes: 10, precoVista: 100, precoPrazo: 120, maxParcelas: 5 }));
  const t = await abrirSistema({ tela: 'pacotes', config: { pacotesModelo }, colecoes: { clientes } });
  await t.clicar('[data-act="newVenda"]');
  await t.espera(60);
  const mod = t.$('#vi_list [data-f=mod]');
  assert.ok(mod.closest('.sel-b'), 'a lista de pacotes ficou sem busca');
  const linha = mod.closest('.vi-main');
  assert.equal([...linha.children].filter((x) => x.matches('.sel-q')).length, 0);
  await t.digitar(mod.closest('.sel-b').querySelector('.sel-q'), 'modelo 13');
  await t.clicar(mod.closest('.sel-b').querySelector('.sel-l [role=option]'));
  assert.equal(t.$('#vi_list [data-f=mod]').value, 'm:m13');
});
