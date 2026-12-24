// Configurações > Migração: os nomes do sistema antigo que a administração precisa decidir.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { abrirSistema } from './ajuda/tela.js';

test('mostra os nomes que não batem e aplica a escolha', async () => {
  let enviado = null;
  let nomes = { corrigidas: 1200, pendentes: [{ nome: 'Ana Souza', sessoes: 340, vendas: 2, hoje: { 'p-apl': 342 }, sugestao: 'p-ant' }] };
  const t = await abrirSistema({
    tela: 'config',
    api: {
      'GET /api/admin/migracao/lotes': [], 'GET /api/admin/migracao/nomes': () => nomes,
      'POST /api/admin/migracao/nomes': (c) => { enviado = c; nomes = { corrigidas: 1542, pendentes: [] }; return { ok: true, alterados: 342 }; },
    },
  });
  await t.clicar('[data-act="cfgTab"][data-t="migracao"]');
  await t.espera(60);
  assert.match(t.texto('#nomesAntigos'), /1\.200 registros corrigidos/);
  assert.match(t.texto('#nomesAntigos'), /Ana Souza.*340 sessões · 2 vendas · hoje aparece: Aplicadora Teste/);
  assert.equal(t.$('#nomeDe_0').value, '', 'nada escolhido sozinho');
  await t.escolher('#nomeDe_0', 'p-ant');
  await t.clicar('[data-act="nomeAplicar"]');
  await t.espera(60);
  assert.deepEqual(enviado, { nome: 'Ana Souza', pessoa: 'p-ant' });
  assert.equal(t.$$('#nomesAntigos .li').length, 0);
  assert.deepEqual(t.erros, []);
});
