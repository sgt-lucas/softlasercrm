// Painel: aviso de que a conferência automática do Mercado Pago está falhando e pedidos do site que venceram sem conferência.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { abrirSistema } from './ajuda/tela.js';

const falha = (x = {}) => ({ id: 'mercadopago', falhando: true, desde: new Date(Date.now() - 3600e3).toISOString(), motivo: 'fora', texto: 'O Mercado Pago não está respondendo.', ...x });
const pedido = (id, x = {}) => ({ id, status: 'expirado', semConferencia: true, nome: 'Maria <b>Souza', total: 900, criadoEm: '2026-12-28T12:00:00Z', ...x });

test('com a conferência falhando, o aviso é o primeiro item do Painel', async () => {
  const t = await abrirSistema({ colecoes: { monitor: [falha()] } });
  assert.match(t.texto('.agora .li'), /Mercado Pago sem conferência desde .*não está respondendo.*confira no Mercado Pago antes de cobrar/);
  assert.equal(t.$('.agora [data-act="cfgGo"]'), null, 'só tem botão quando há o que arrumar aqui');
  assert.deepEqual(t.erros, []);
});

test('credencial recusada leva a administração para Integrações; a gerência só vê o aviso', async () => {
  const m = [falha({ motivo: 'credencial', texto: 'O Mercado Pago recusou a credencial.' })];
  const t = await abrirSistema({ colecoes: { monitor: m } });
  await t.clicar('.agora [data-act="cfgGo"]');
  await t.espera(40);
  assert.equal(t.w.location.hash, '#config');
  assert.match(t.texto('#main'), /Access Token/);
  const g = await abrirSistema({ papel: 'gerente', colecoes: { monitor: m } });
  assert.match(g.texto('.agora'), /recusou a credencial/);
  assert.equal(g.$('.agora [data-act="cfgGo"]'), null);
});

test('pedido vencido sem conferência aparece com o botão que confere na hora', async () => {
  const situacoes = ['expirado', 'pago'];
  const t = await abrirSistema({
    colecoes: { pedidosSite: [pedido('1'), pedido('2', { semConferencia: undefined }), pedido('3', { status: 'pago' })] },
    api: { 'POST /api/pedidos-site/1/conferir': () => ({ status: situacoes.pop() }) },
  });
  const itens = t.$$('.agora .li');
  assert.equal(itens.length, 1);
  assert.match(itens[0].textContent, /Maria <b>Souza.*R\$\s?900,00/);
  await t.clicar('.agora [data-act="mpPedido"]');
  assert.match(t.texto('.toast'), /Foi pago/);
  await t.clicar('.agora [data-act="mpPedido"]');
  assert.match(t.texto('.toast'), /não foi pago/);
});

test('tudo certo: nada aparece; quem não cuida de pagamentos também não vê', async () => {
  const t = await abrirSistema({ colecoes: { monitor: [falha({ falhando: false })] } });
  assert.match(t.texto('.agora'), /Nada pendente agora/);
  const a = await abrirSistema({ papel: 'aplicadora', colecoes: { monitor: [falha()], pedidosSite: [pedido('1')] } });
  assert.doesNotMatch(a.texto('.agora'), /Mercado Pago|Maria/);
});
