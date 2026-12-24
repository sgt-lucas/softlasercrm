// Abre todas as telas de cada função e confere que nada quebra e que nenhum botão ficou sem ação.
// É a rede de proteção contra uma publicação que apague, sem querer, algo que outra acabou de colocar no ar.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { abrirSistema, hoje, emDias } from './ajuda/tela.js';

const colecoes = () => ({
  clientes: [{ id: 'c1', nome: 'Cliente Um', tel: '61999990000', nasc: '1990-05-10' }, { id: 'c2', nome: 'Cliente Dois' }],
  agendamentos: [
    { id: 'g1', clienteId: 'c1', data: hoje(), hora: '10:00', duracao: 15, status: 'agendado', tipo: 'sessao', areas: ['a1'], profissionalId: 'p-apl', pacoteId: 'k1' },
    { id: 'g2', clienteId: 'c2', data: hoje(), hora: '11:00', duracao: 15, status: 'realizado', tipo: 'sessao', areas: ['a2'], profissionalId: 'p-ant', pacoteId: 'k2', registro: { em: hoje() } },
    { id: 'g3', clienteId: 'c2', data: emDias(-400), hora: '11:00', duracao: 15, status: 'realizado', tipo: 'sessao', areas: ['a2'], profissionalId: '', pacoteId: '', importado: true, obs: 'Realizado por: Nome Antigo', registro: { em: emDias(-400), obs: 'Sessão do sistema antigo' } },
  ],
  vendas: [{ id: 'v1', clienteId: 'c1', data: hoje(), total: 12999.9, subtotal: 12999.9, forma: 'credito', parcelas: 2, status: 'ativa', criadoEm: hoje(), contrato: { status: 'pendente' }, itens: [{ pacoteId: 'k1', nome: 'Axilas', valor: 12999.9 }] }],
  pacotes: [
    { id: 'k1', clienteId: 'c1', vendaId: 'v1', nome: 'Axilas', areas: ['a1'], sessoes: 10, status: 'ativo', valor: 12999.9, vendedorId: 'p-ven', criadoEm: hoje() },
    { id: 'k2', clienteId: 'c2', nome: 'Corpo todo', areas: ['a1', 'a2', 'a3'], sessoes: 1, vitalicio: true, status: 'ativo', valor: 5000, criadoEm: emDias(-300) },
  ],
  pagamentos: [
    { id: 'p1', clienteId: 'c1', vendaId: 'v1', valor: 6499.95, vencimento: emDias(-20), forma: 'credito', status: 'pendente', parcela: '1/2', descricao: 'Venda: Axilas', criadoEm: hoje() },
    { id: 'p2', clienteId: 'c1', vendaId: 'v1', valor: 6499.95, vencimento: emDias(-2), forma: 'credito', status: 'pendente', parcela: '2/2', descricao: 'Venda: Axilas', criadoEm: hoje() },
    { id: 'p3', clienteId: 'c2', pacoteId: 'k2', valor: 5000, vencimento: hoje(), pagoEm: hoje(), forma: 'pix', status: 'validado', criadoEm: emDias(-300) },
  ],
});
const ESPERADAS = {
  admin: ['painel', 'agenda', 'clientes', 'missoes', 'conversas', 'comercial', 'pacotes', 'pagamentos', 'financeiro', 'equipe', 'estoque', 'relacionamento', 'relatorios', 'config'],
  gerente: ['painel', 'agenda', 'clientes', 'missoes', 'conversas', 'comercial', 'pacotes', 'pagamentos', 'financeiro', 'equipe', 'estoque', 'relacionamento', 'relatorios'],
  vendas: ['painel', 'agenda', 'clientes', 'missoes', 'conversas', 'comercial', 'pacotes', 'pagamentos', 'relacionamento'],
  aplicadora: ['painel', 'agenda', 'clientes', 'missoes', 'estoque'],
};

for (const [papel, telas] of Object.entries(ESPERADAS)) {
  test(`${papel}: todas as telas do menu abrem, com todas as abas, sem erro`, async () => {
    const t = await abrirSistema({ papel, colecoes: colecoes(), api: { 'GET /api/admin/usuarios': [], 'GET /api/admin/migracao/lotes': [], 'GET /api/admin/migracao/nomes': { corrigidas: 0, pendentes: [] } } });
    assert.deepEqual(t.$$('#nav a').map((a) => a.getAttribute('href').slice(1)), telas);
    for (const v of telas) {
      await t.ir(v);
      assert.ok(t.texto('#main').length > 40, `${v} abriu vazia`);
      // Passa por todas as abas da tela.
      const abas = t.$$('#main [role=tab][data-act], #main .cfg-nav button[data-act]').map((b) => `[data-act="${b.dataset.act}"][data-t="${b.dataset.t}"]`);
      for (const a of new Set(abas)) if (t.$(`#main ${a}`)) await t.clicar(`#main ${a}`);
      assert.deepEqual(t.erros.map((e) => e?.stack || e), [], `erro na tela ${v}`);
    }
  });
}

test('todo botão das telas tem uma ação no código', () => {
  const dir = new URL('../public/js/', import.meta.url);
  const publicas = ['site.js', 'entrar.js', 'assinar.js', 'resumo.js'];
  const src = readdirSync(dir).filter((f) => !publicas.includes(f)).map((f) => readFileSync(new URL(f, dir), 'utf8')).join('\n');
  const usados = new Set([...src.matchAll(/data-act="([A-Za-z]\w*)"/g)].map((m) => m[1]));
  const sem = [...usados].filter((a) => a !== 'semAcao' && !new RegExp(`\\b${a}\\s*[:(]|\\bA\\.${a}\\s*=`).test(src));
  assert.deepEqual(sem, []);
});
