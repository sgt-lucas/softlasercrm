// Agendamento e registro de sessão: a sessão de quem tem pacote precisa sair do pacote, e não virar cobrança avulsa.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { abrirSistema, hoje, emDias } from './ajuda/tela.js';

const cliente = (id, nome) => ({ id, nome, tel: '61999990000' });
const pacote = (id, clienteId, areas, extra = {}) => ({ id, clienteId, nome: `Pacote ${id}`, areas, sessoes: 10, valor: 400, status: 'ativo', criadoEm: '2026-01-10', ...extra });
const sessao = (id, clienteId, areas, extra = {}) => ({ id, clienteId, tipo: 'sessao', data: hoje(), hora: '10:00', duracao: 15, status: 'agendado', areas, profissionalId: 'p-apl', salaId: 's1', pacoteId: '', valor: 49.9, ...extra });

async function novoAgendamento(colecoes, papel = 'admin') {
  const t = await abrirSistema({ papel, tela: 'agenda', colecoes });
  await t.clicar('[data-act="newAg"]');
  return t;
}
const opcoes = (t) => [...t.$('#g_pkg').options].map((o) => o.textContent);

test('cliente com um pacote só: ele já vem escolhido e a sessão sai dele', async () => {
  const t = await novoAgendamento({ clientes: [cliente('c1', 'Cliente Um')], pacotes: [pacote('k1', 'c1', ['a1'])] });
  await t.escolher('#g_cli', 'c1');
  assert.equal(t.$('#g_pkg').value, 'k1');
  assert.deepEqual(t.$$('#g_areas input:checked').map((i) => i.value), ['a1']);
  await t.enviar();
  const [g] = t.gravados('agendamentos', 'PUT');
  assert.equal(g.corpo.pacoteId, 'k1');
  assert.equal(g.corpo.valor, null);
  assert.deepEqual(t.erros, []);
});

test('cliente com vários pacotes: não salva sem a pessoa escolher', async () => {
  const t = await novoAgendamento({ clientes: [cliente('c1', 'Cliente Um')], pacotes: [pacote('k1', 'c1', ['a1']), pacote('k2', 'c1', ['a2'])] });
  await t.escolher('#g_cli', 'c1');
  assert.equal(t.$('#g_pkg').value, '');
  assert.match(opcoes(t)[0], /Escolha o pacote/);
  t.$('#g_areas input[value=a1]').checked = true;
  await t.enviar();
  assert.equal(t.gravados('agendamentos').length, 0);
  await t.escolher('#g_pkg', 'k2');
  await t.enviar();
  assert.equal(t.gravados('agendamentos', 'PUT')[0].corpo.pacoteId, 'k2');
});

test('sessão avulsa de quem tem pacote só entra escolhida de propósito', async () => {
  const t = await novoAgendamento({ clientes: [cliente('c1', 'Cliente Um')], pacotes: [pacote('k1', 'c1', ['a1'])] });
  await t.escolher('#g_cli', 'c1');
  await t.escolher('#g_pkg', 'avulsa');
  assert.equal(t.$('#g_val').value, '49.9');
  await t.enviar();
  const { corpo } = t.gravados('agendamentos', 'PUT')[0];
  assert.equal(corpo.pacoteId, '');
  assert.equal(corpo.avulsa, true);
  assert.equal(corpo.valor, 49.9);
});

test('cliente sem pacote continua agendando avulsa direto', async () => {
  const t = await novoAgendamento({ clientes: [cliente('c1', 'Cliente Um')] });
  await t.escolher('#g_cli', 'c1');
  assert.match(opcoes(t)[0], /Sessão avulsa/);
  t.$('#g_areas input[value=a1]').checked = true;
  await t.enviar();
  assert.equal(t.gravados('agendamentos', 'PUT')[0].corpo.pacoteId, '');
});

test('pacote sem sessão livre não é escolhido sozinho', async () => {
  const t = await novoAgendamento({ clientes: [cliente('c1', 'Cliente Um')], pacotes: [pacote('k1', 'c1', ['a1'], { sessoes: 1 }), pacote('k2', 'c1', ['a2'])], agendamentos: [sessao('g1', 'c1', ['a1'], { pacoteId: 'k1', data: emDias(3) })] });
  await t.escolher('#g_cli', 'c1');
  assert.equal(t.$('#g_pkg').value, 'k2');
});

test('registrar sessão sem pacote de quem tem pacote desconta do pacote e não cobra', async () => {
  const t = await abrirSistema({ tela: 'agenda', colecoes: { clientes: [cliente('c1', 'Cliente Um')], pacotes: [pacote('k1', 'c1', ['a1'])], agendamentos: [sessao('g1', 'c1', ['a1'])] } });
  await t.clicar('.ev[data-id="g1"]');
  await t.clicar('#janRoot [data-act="openAg"]');
  await t.clicar('#agReg');
  assert.equal(t.$('#r_pkg').value, 'k1');
  await t.enviar();
  const p = t.gravados('agendamentos', 'PATCH').at(-1).corpo;
  assert.equal(p.status, 'realizado');
  assert.equal(p.pacoteId, 'k1');
  assert.equal(t.gravados('pagamentos').length, 0);
});

test('registrar sessão marcada como avulsa cria a cobrança', async () => {
  const t = await abrirSistema({ tela: 'agenda', colecoes: { clientes: [cliente('c1', 'Cliente Um')], pacotes: [pacote('k1', 'c1', ['a1'])], agendamentos: [sessao('g1', 'c1', ['a1'], { avulsa: true })] } });
  await t.clicar('.ev[data-id="g1"]');
  await t.clicar('#janRoot [data-act="openAg"]');
  await t.clicar('#agReg');
  assert.equal(t.$('#r_pkg'), null);
  await t.enviar();
  assert.equal(t.gravados('pagamentos', 'PUT')[0].corpo.valor, 49.9);
});

test('a aplicadora não tenta criar cobrança que o perfil dela não pode gravar', async () => {
  const t = await abrirSistema({ papel: 'aplicadora', tela: 'agenda', colecoes: { clientes: [cliente('c1', 'Cliente Um')], agendamentos: [sessao('g1', 'c1', ['a1'])] } });
  await t.clicar('.ev[data-id="g1"]');
  await t.clicar('#janRoot [data-act="openAg"]');
  await t.clicar('#agReg');
  assert.match(t.texto('#modalRoot'), /recepção lança a cobrança/i);
  await t.enviar();
  assert.equal(t.gravados('pagamentos').length, 0);
  assert.equal(t.gravados('agendamentos', 'PATCH').at(-1).corpo.status, 'realizado');
});

test('Pendências lista horários sem pacote, cobranças avulsas a conferir e sessões sem cobrança', async () => {
  const t = await abrirSistema({
    tela: 'pacotes',
    colecoes: {
      clientes: [cliente('c1', 'Cliente Um'), cliente('c2', 'Cliente Dois'), cliente('c3', 'Cliente Três')],
      pacotes: [pacote('k1', 'c1', ['a1']), pacote('k2', 'c2', ['a1'])],
      agendamentos: [
        sessao('g1', 'c1', ['a1'], { data: emDias(2) }),
        sessao('g2', 'c1', ['a1'], { data: emDias(5), avulsa: true }),
        sessao('g3', 'c2', ['a1'], { data: emDias(-3), status: 'realizado', registro: { em: emDias(-3) } }),
        sessao('g4', 'c3', ['a1'], { data: emDias(-2), status: 'realizado', registro: { em: emDias(-2) } }),
        sessao('g5', 'c3', ['a1'], { data: emDias(-900), status: 'realizado', valor: 0, importado: true, registro: { em: emDias(-900), obs: 'Sessão do sistema antigo' } }),
      ],
      pagamentos: [{ id: 'p1', clienteId: 'c2', agendamentoId: 'g3', pacoteId: '', descricao: 'Sessão avulsa: Axilas', valor: 49.9, vencimento: emDias(-3), status: 'pendente', forma: '', criadoEm: emDias(-3) }],
    },
  });
  await t.clicar('[data-act="vdTab"][data-t="pendencias"]');
  assert.deepEqual(t.$$('[data-semp]').map((x) => x.dataset.semp), ['g1']);
  assert.deepEqual(t.$$('[data-cobra]').map((x) => x.dataset.cobra), ['p1']);
  assert.deepEqual(t.$$('[data-semc]').map((x) => x.dataset.semc), ['g4']);

  // Vincular o horário ao pacote.
  await t.clicar('[data-act="semPkgVincular"][data-id="g1"]');
  assert.equal(t.banco.agendamentos.get('g1').pacoteId, 'k1');
  assert.equal(t.$$('[data-semp]').length, 0);

  // Cobrança errada: a sessão passa para o pacote e a cobrança é cancelada (não some do histórico).
  await t.clicar('[data-act="avulsaPacote"][data-id="p1"]');
  assert.equal(t.banco.agendamentos.get('g3').pacoteId, 'k2');
  assert.equal(t.banco.pagamentos.get('p1').status, 'cancelado');

  // Sessão feita sem cobrança: cria a cobrança.
  await t.clicar('[data-act="avulsaCobrar"][data-id="g4"]');
  const nova = [...t.banco.pagamentos.values()].find((p) => p.agendamentoId === 'g4');
  assert.equal(nova.valor, 49.9);
  assert.equal(nova.status, 'pendente');
  assert.deepEqual(t.erros, []);
});

test('vincular em lote só mexe em quem tem um pacote que serve', async () => {
  const t = await abrirSistema({
    tela: 'pacotes',
    colecoes: {
      clientes: [cliente('c1', 'Cliente Um'), cliente('c2', 'Cliente Dois')],
      pacotes: [pacote('k1', 'c1', ['a1'], { sessoes: 1 }), pacote('k2', 'c2', ['a1']), pacote('k3', 'c2', ['a1'])],
      agendamentos: [sessao('g1', 'c1', ['a1'], { data: emDias(2) }), sessao('g2', 'c1', ['a1'], { data: emDias(4) }), sessao('g3', 'c2', ['a1'], { data: emDias(2) })],
    },
  });
  await t.clicar('[data-act="vdTab"][data-t="pendencias"]');
  await t.clicar('[data-act="semPkgTodos"]');
  await t.enviar();
  await t.espera(200);
  assert.equal(t.banco.agendamentos.get('g1').pacoteId, 'k1');
  assert.equal(t.banco.agendamentos.get('g2').pacoteId, ''); // o pacote só tinha uma sessão
  assert.equal(t.banco.agendamentos.get('g3').pacoteId, ''); // dois pacotes servem: a equipe escolhe
});
