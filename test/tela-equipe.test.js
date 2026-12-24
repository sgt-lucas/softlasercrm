// Telas de Configurações > Equipe e acesso e de comissões, abertas num navegador simulado.
// Em 15/12/2026 uma publicação feita de uma cópia antiga apagou o filtro de ativas e a comissão por forma de pagamento:
// estes testes existem para isso não passar despercebido de novo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { abrirSistema, hoje, CONFIG } from './ajuda/tela.js';

const nomes = (t) => t.$$('.eq-row input[id^="cp_n_"]').map((i) => i.value);
async function abrirEquipe(extra = {}) {
  const t = await abrirSistema({ tela: 'config', api: { 'GET /api/admin/usuarios': [] }, ...extra });
  await t.clicar('[data-act="cfgTab"][data-t="equipe"]');
  return t;
}

test('Equipe e acesso mostra só as ativas e filtra inativas e todas', async () => {
  const t = await abrirEquipe();
  assert.ok(t.$('#eqFiltro'), 'o filtro de ativas sumiu da tela');
  assert.ok(!nomes(t).includes('Aplicadora Antiga'));
  assert.equal(nomes(t).length, 4);
  await t.escolher('#eqFiltro', 'inativas');
  assert.deepEqual(nomes(t), ['Aplicadora Antiga']);
  await t.escolher('#eqFiltro', 'todas');
  assert.equal(nomes(t).length, 5);
  assert.deepEqual(t.erros, []);
});

test('editar uma pessoa com o filtro ligado muda a pessoa certa', async () => {
  const t = await abrirEquipe();
  await t.escolher('#eqFiltro', 'inativas');
  await t.escolher(t.$('.eq-row input[id^="cp_n_"]'), 'Antiga Corrigida');
  await t.escolher('#eqFiltro', 'todas');
  assert.deepEqual(nomes(t).slice(-1), ['Antiga Corrigida']);
  assert.equal(nomes(t)[0], 'Dona Teste');
});

test('o perfil de comissão tem um percentual para cada forma de pagamento', async () => {
  const t = await abrirEquipe({ config: { perfisComissao: [{ id: 'pc1', nome: 'Vendas', faixasTxt: '' }] } });
  for (const f of ['credito', 'recorrente', 'debito', 'pix', 'boleto', 'dinheiro']) assert.ok(t.$(`#pc_${f}_0`), `falta o percentual de ${f}`);
});

test('a comissão usa o percentual da forma de pagamento de cada venda', async () => {
  const d = hoje();
  const venda = (id, forma, valor) => ({
    vendas: { id: `v${id}`, clienteId: 'c1', data: d, total: valor, subtotal: valor, forma, parcelas: 1, status: 'ativa', criadoEm: d, itens: [] },
    pacotes: { id: `k${id}`, clienteId: 'c1', vendaId: `v${id}`, nome: `Pacote ${id}`, areas: ['a1'], sessoes: 10, valor, vendedorId: 'p-ven', status: 'ativo', criadoEm: d },
    pagamentos: { id: `g${id}`, clienteId: 'c1', vendaId: `v${id}`, pacoteId: '', valor, vencimento: d, forma, status: 'pendente', criadoEm: d },
  });
  const vs = [venda(1, 'credito', 1000), venda(2, 'recorrente', 500)];
  const t = await abrirSistema({
    tela: 'financeiro',
    config: { perfisComissao: [{ id: 'pc1', nome: 'Vendas', faixasTxt: '', pctForma: { credito: '3', recorrente: '4' } }], profissionais: CONFIG.profissionais.map((p) => (p.id === 'p-ven' ? { ...p, comissao: 1, perfilComissaoId: 'pc1' } : p)) },
    colecoes: { clientes: [{ id: 'c1', nome: 'Cliente Um' }], vendas: vs.map((v) => v.vendas), pacotes: vs.map((v) => v.pacotes), pagamentos: vs.map((v) => v.pagamentos) },
  });
  await t.clicar(t.$$('[data-act="finTab"]').find((b) => b.textContent.trim() === 'Pagar'));
  await t.clicar('[data-act="finTab"][data-t="comissoes"]');
  const linha = t.$$('#main tr').find((r) => /Vendedora Teste/.test(r.textContent));
  assert.match(linha.textContent.replace(/\s+/g, ' '), /R\$ 50,00/); // 1000 x 3% + 500 x 4%
});
