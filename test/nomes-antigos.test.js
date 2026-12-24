// Quem atendeu e quem vendeu no sistema antigo: nome completo igual vale; primeiro nome igual é só sugestão.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { acharPessoa, acharVendedora, sugerirPessoa } from '../server/nomesAntigos.js';

const equipe = [
  { id: 'atual', nome: 'Ana Lima', ativo: true },
  { id: 'antiga', nome: 'Beatriz  Souza', ativo: false },
  { id: 'so1', nome: 'Carla', ativo: true },
  { id: 'dora1', nome: 'Dora Reis', nomesAntigos: ['DORINHA'] },
];

test('acha pelo nome completo, sem ligar para acento, maiúscula e espaço, inclusive inativas', () => {
  assert.equal(acharPessoa(equipe, 'ANA LIMA'), 'atual');
  assert.equal(acharPessoa(equipe, 'beatriz souza'), 'antiga');
  assert.equal(acharPessoa(equipe, 'Dorinha'), 'dora1');
});

test('primeiro nome igual não basta: era assim que a sessão ia para a pessoa errada', () => {
  assert.equal(acharPessoa(equipe, 'Ana Souza'), '');
  assert.equal(acharPessoa(equipe, 'Ana'), '');
  assert.equal(acharPessoa(equipe, ''), '');
});

test('vendedora só com o primeiro nome na planilha: vale quando uma pessoa só tem esse nome', () => {
  assert.equal(acharVendedora(equipe, 'Ana'), 'atual');
  assert.equal(acharVendedora(equipe, 'Ana Souza'), '');
  assert.equal(acharVendedora([...equipe, { id: 'w', nome: 'Ana Reis' }], 'Ana'), '');
});

test('duas pessoas com o mesmo nome: não escolhe', () => {
  assert.equal(acharPessoa([{ id: 'x', nome: 'Eva Dias' }, { id: 'y', nome: 'Eva Dias' }], 'Eva Dias'), '');
});

test('a sugestão usa parte do nome e só aparece quando há uma candidata', () => {
  assert.equal(sugerirPessoa(equipe, 'Ana Paula Lima'), 'atual');
  assert.equal(sugerirPessoa(equipe, 'Carla Mendes'), 'so1');
  assert.equal(sugerirPessoa([...equipe, { id: 'z', nome: 'Carla Nunes' }], 'Carla Mendes'), 'so1');
  assert.equal(sugerirPessoa(equipe, 'Zélia'), '');
});
