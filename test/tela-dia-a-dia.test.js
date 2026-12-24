// Dia a dia da equipe: ficha em janela, WhatsApp na agenda, filtros, painel por função, parcelas vencidas e logins
// (revisão das telas de 24/12/2026, lote 3).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { abrirSistema, emDias, hoje, CONFIG } from './ajuda/tela.js';

const cliente = (id, nome, x = {}) => ({ id, nome, tel: '61999990000', criadoEm: '2026-01-01', ...x });
const pacote = (id, clienteId, x = {}) => ({ id, clienteId, nome: 'Axilas 10', areas: ['a1'], sessoes: 10, valor: 500, status: 'ativo', criadoEm: '2026-01-01', ...x });
const sessao = (id, clienteId, x = {}) => ({ id, clienteId, tipo: 'sessao', data: hoje(), hora: '10:00', duracao: 30, status: 'agendado', areas: ['a1'], profissionalId: 'p-apl', salaId: 's1', pacoteId: '', ...x });
const parcela = (id, clienteId, dias, x = {}) => ({ id, clienteId, valor: 100, vencimento: emDias(dias), status: 'pendente', forma: 'boleto', descricao: 'Parcela', criadoEm: '2026-01-01', ...x });
const JAN = '#janRoot';

// ---------- 9. ficha em janela e WhatsApp ----------
test('clicar na sessão abre a ficha em janela, com todas as abas e os botões da sessão', async () => {
  const t = await abrirSistema({ tela: 'agenda', colecoes: { clientes: [cliente('c1', 'Cliente Um')], pacotes: [pacote('k1', 'c1')], agendamentos: [sessao('g1', 'c1', { pacoteId: 'k1' })] } });
  await t.clicar('.ev[data-id="g1"]');
  assert.equal(t.w.location.hash, '#agenda');
  assert.equal(t.$('.ag-grid') !== null, true, 'a agenda continua atrás');
  assert.match(t.texto(JAN), /Cliente Um/);
  assert.deepEqual(t.$$(`${JAN} [role=tab]`).map((b) => b.dataset.t), ['resumo', 'anamnese', 'sessoes', 'pacotes', 'fotos', 'documentos', 'pagamentos']);
  await t.clicar(`${JAN} [data-act="cliTab"][data-t="pacotes"]`);
  assert.match(t.texto(JAN), /Axilas 10/);
  assert.equal(t.texto(`${JAN} .modal-h h2`), 'Ficha da cliente');
  // Os botões da sessão clicada: registrar e editar abrem por cima, e a ficha continua ali.
  await t.clicar(`${JAN} .jan-ses [data-act="openAg"]`);
  assert.match(t.texto('#modalRoot'), /Agendamento/);
  assert.match(t.texto(JAN), /Axilas 10/);
  t.doc.dispatchEvent(new t.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.equal(t.$('#modalRoot form'), null);
  assert.ok(t.$('#janOvl'), 'o Esc fecha uma janela de cada vez');
  t.doc.dispatchEvent(new t.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.equal(t.$('#janOvl'), null);
});

test('na página Clientes a ficha continua sendo página, e a janela tem botão para abri-la', async () => {
  const t = await abrirSistema({ tela: 'clientes', colecoes: { clientes: [cliente('c1', 'Cliente Um')] } });
  await t.clicar('tr[data-id="c1"]');
  assert.equal(t.$('#janOvl'), null);
  assert.match(t.texto('#main h1'), /Cliente Um/);
  const u = await abrirSistema({ tela: 'pagamentos', colecoes: { clientes: [cliente('c1', 'Cliente Um')], pagamentos: [parcela('p1', 'c1', 3)] } });
  await u.clicar('#main a[data-act="openCli"]');
  assert.equal(u.w.location.hash, '#pagamentos');
  await u.clicar(`${JAN} [data-act="janPagina"]`);
  await u.espera(40);
  assert.equal(u.$('#janOvl'), null);
  assert.equal(u.w.location.hash, '#clientes');
  assert.match(u.texto('#main h1'), /Cliente Um/);
});

test('mudar de tela fecha a ficha em janela', async () => {
  const t = await abrirSistema({ tela: 'agenda', colecoes: { clientes: [cliente('c1', 'Cliente Um')], agendamentos: [sessao('g1', 'c1')] } });
  await t.clicar('.ev[data-id="g1"]');
  await t.ir('painel');
  assert.equal(t.$('#janOvl'), null);
});

test('o ícone de WhatsApp ao lado do nome abre a conversa, sem abrir a sessão', async () => {
  const t = await abrirSistema({ tela: 'agenda', colecoes: { clientes: [cliente('c1', 'Cliente Um'), cliente('c2', 'Sem Telefone', { tel: '' })], agendamentos: [sessao('g1', 'c1'), sessao('g2', 'c2', { hora: '14:00' })] } });
  const wa = t.$('.ev[data-id="g1"] a.wa-ico');
  assert.match(wa.href, /phone=5561999990000$/);
  assert.match(wa.getAttribute('aria-label'), /WhatsApp/);
  // Antes do nome: depois dele, um nome comprido cortaria o ícone.
  assert.match(wa.nextSibling.textContent, /Cliente Um/);
  wa.addEventListener('click', (e) => e.preventDefault());
  await t.clicar(wa);
  assert.equal(t.$('#janOvl'), null);
  assert.equal(t.$('.ev[data-id="g2"] a.wa-ico'), null);
});

// ---------- 10. filtros em Clientes ----------
const nomes = (t) => t.$$('#main tbody tr[data-id]').map((r) => r.dataset.id).sort().join(' ');
test('Clientes filtra por pacote, saldo, última visita, parcela vencida e aplicadora, sozinhos ou juntos', async () => {
  const t = await abrirSistema({
    tela: 'clientes', colecoes: {
      clientes: ['c1', 'c2', 'c3', 'c4'].map((id) => cliente(id, `Cliente ${id}`, { origem: id === 'c1' ? 'Google' : 'Instagram' })),
      pacotes: [pacote('k1', 'c1', { sessoes: 1 }), pacote('k2', 'c2', { sessoes: 1, vitalicio: true }), pacote('k3', 'c3', { sessoes: 10 })],
      agendamentos: [sessao('g1', 'c1', { data: emDias(-10), status: 'realizado' }), sessao('g2', 'c2', { data: emDias(-100), status: 'realizado', profissionalId: 'p-ant' })],
      pagamentos: [parcela('p1', 'c1', -5), parcela('p2', 'c3', 5)],
    },
  });
  const casos = [['cfPac', 'ativo', 'c1 c2 c3'], ['cfPac', 'sem', 'c4'], ['cfPac', 'vit', 'c2'], ['cfSaldo', '1', 'c1'], ['cfSaldo', '6', 'c3'], ['cfVis', '30', 'c1'], ['cfVis', 'm90', 'c2'], ['cfVis', 'nunca', 'c3 c4'], ['cfVenc', 'sim', 'c1'], ['cfVenc', 'nao', 'c2 c3 c4'], ['cfApl', 'p-ant', 'c2'], ['cliOri', 'Google', 'c1']];
  for (const [campo, valor, certo] of casos) {
    await t.escolher(`#${campo}`, valor);
    assert.equal(nomes(t), certo, `${campo}=${valor}`);
    await t.escolher(`#${campo}`, '');
  }
  await t.escolher('#cfPac', 'ativo'); await t.escolher('#cfVis', 'nunca');
  assert.equal(nomes(t), 'c3');
  await t.clicar('[data-act="cliLimpa"]');
  assert.equal(nomes(t), 'c1 c2 c3 c4');
});

test('quem não vê pagamentos não tem o filtro de parcela vencida', async () => {
  const t = await abrirSistema({ papel: 'aplicadora', tela: 'clientes', colecoes: { clientes: [cliente('c1', 'Cliente Um')] } });
  assert.ok(t.$('#cfPac'));
  assert.equal(t.$('#cfVenc'), null);
});

// ---------- 11. Pacotes e saldos ----------
test('Pacotes e saldos busca por cliente ou pacote e filtra por tipo, validade e saldo', async () => {
  const t = await abrirSistema({
    tela: 'pacotes', colecoes: {
      clientes: [cliente('c1', 'Joana Teste'), cliente('c2', 'Carla Teste')],
      pacotes: [pacote('k1', 'c1', { nome: 'Axilas 10', sessoes: 10, validade: emDias(10) }), pacote('k2', 'c2', { nome: 'Buço 5', sessoes: 1, validade: emDias(-3) }), pacote('k3', 'c2', { nome: 'Corpo todo', sessoes: 1, vitalicio: true })],
    },
  });
  await t.clicar('[data-act="vdTab"][data-t="pacotes"]');
  const lista = () => t.$$('.pkgs .pkg').map((x) => /Axilas 10|Buço 5|Corpo todo/.exec(x.textContent)[0]).sort().join(' | ');
  assert.equal(lista(), 'Axilas 10 | Buço 5 | Corpo todo');
  await t.digitar('#pkQ', 'joana'); assert.equal(lista(), 'Axilas 10');
  await t.digitar('#pkQ', 'buco'); assert.equal(lista(), 'Buço 5');
  await t.digitar('#pkQ', '');
  for (const [campo, valor, certo] of [['pkTipo', 'vit', 'Corpo todo'], ['pkTipo', 'cont', 'Axilas 10 | Buço 5'], ['pkVal', 'venc', 'Buço 5'], ['pkVal', '30', 'Axilas 10'], ['pkSaldo', '1', 'Buço 5'], ['pkSaldo', '6', 'Axilas 10']]) {
    await t.escolher(`#${campo}`, valor); assert.equal(lista(), certo, `${campo}=${valor}`); await t.escolher(`#${campo}`, '');
  }
});

// ---------- 12 e 13. painel ----------
const doMes = `${hoje().slice(0, 7)}-01`;
const painel = (papel, x = {}) => abrirSistema({
  papel, tela: 'painel',
  config: { profissionais: CONFIG.profissionais.map((p) => (p.id === 'p-ven' ? { ...p, metaVendas: 2000 } : p)) },
  colecoes: {
    clientes: [cliente('c1', 'Cliente Um'), cliente('c2', 'Cliente Dois')],
    pacotes: [pacote('k1', 'c1', { valor: 500, criadoEm: doMes, vendedorId: 'p-ven' }), pacote('k2', 'c2', { valor: 7000, criadoEm: doMes, vendedorId: 'p-ger' })],
    pagamentos: [parcela('p1', 'c1', -5, { valor: 111 }), parcela('p2', 'c1', -35, { valor: 222 }), parcela('p3', 'c2', 5, { valor: 4444 }), parcela('p4', 'c2', 0, { valor: 3333, status: 'validado', pagoEm: hoje() })],
    ...x,
  },
});
test('vendas vê as próprias vendas, a própria meta e as cobranças a fazer, sem os totais da clínica', async () => {
  const t = await painel('vendas');
  const tx = t.texto('#main');
  assert.match(tx, /Minhas vendas/);
  assert.match(tx, /R\$\s?500,00/);
  assert.match(tx, /25%/);
  assert.match(tx, /1\s*cliente com parcela vencida/);
  for (const total of [/7\.000,00/, /4\.777,00/, /3\.333,00/, /333,00/]) assert.doesNotMatch(tx, total);
});

test('administração e gerência continuam vendo os totais', async () => {
  for (const papel of ['admin', 'gerente']) {
    const t = await painel(papel);
    assert.match(t.texto('#main .kpis'), /A receber.*4\.777,00/, papel);
    t.fechar();
  }
});

test('o comunicado fica no topo do painel, antes dos números', async () => {
  const t = await painel('vendas', { comunicados: [{ id: 'm1', titulo: 'Aviso novo', texto: 'Texto', inicio: emDias(-1), fim: emDias(3), para: ['todos'], criadoEm: hoje() }] });
  const com = t.$('.com-topo'); const kpi = t.$('#main .kpis');
  assert.match(com.textContent, /Aviso novo/);
  assert.ok(com.compareDocumentPosition(kpi) & t.w.Node.DOCUMENT_POSITION_FOLLOWING);
  // Sem comunicado, quem pode escrever vê a faixa inteira com o botão, e o resto da equipe não vê nada.
  const a = await painel('admin');
  assert.match(a.texto('.com-topo'), /Escrever comunicado/);
  await a.clicar('.com-topo [data-act="comNovo"]');
  assert.match(a.texto('#modalRoot'), /Novo comunicado/);
  const v = await painel('vendas');
  assert.equal(v.$('.com-topo'), null);
});

test('cliente com pacote e sem horário sai do painel e das pendências, e continua em Campanhas', async () => {
  const t = await painel('admin');
  assert.doesNotMatch(t.texto('#main'), /sem agendamento/);
  await t.ir('pacotes');
  assert.equal(t.texto('[data-act="vdTab"][data-t="pendencias"]'), 'Pendências (0)');
  await t.clicar('[data-act="vdTab"][data-t="pendencias"]');
  assert.doesNotMatch(t.texto('#main'), /Com pacote e sem agendamento/);
  await t.ir('relacionamento');
  await t.clicar('[data-act="newCamp"]');
  await t.escolher('#cp_seg', 'semagenda');
  assert.match(t.texto('#cp_cnt'), /^2 clientes/);
});

// ---------- 14. parcelas vencidas em janela ----------
test('cliente com mais de uma parcela vencida abre em janela, com total, cobrar e receber', async () => {
  const t = await abrirSistema({ tela: 'pagamentos', colecoes: { clientes: [cliente('c1', 'Cliente Um')], pagamentos: [parcela('p1', 'c1', -5, { valor: 100 }), parcela('p2', 'c1', -35, { valor: 250 }), parcela('p3', 'c1', 20, { valor: 999 })] } });
  await t.clicar('tr[data-act="pagGrupo"]');
  const tx = t.texto(JAN);
  assert.match(tx, /Cliente Um/); assert.match(tx, /R\$\s?350,00/); assert.match(tx, /2 parcelas vencidas/);
  assert.equal(t.$$(`${JAN} .li[data-parc]`).length, 2);
  assert.doesNotMatch(tx, /999,00/);
  assert.match(decodeURIComponent(t.$(`${JAN} a[data-cobrar]`).href), /2 parcelas em aberto no valor total de R\$\s?350,00/);
  // Desistir de receber não deixa parcelas marcadas na tela de trás.
  await t.clicar(`${JAN} [data-act="vencTodas"]`);
  await t.clicar('#modalRoot .x');
  assert.equal(t.$('#main .sel-bar'), null);
  // Receber uma: a janela continua aberta e mostra só o que falta.
  await t.clicar(`${JAN} .li[data-parc="p2"] [data-act="pagar"]`);
  await t.enviar();
  assert.match(t.texto(JAN), /1 parcela vencida/);
  await t.clicar(`${JAN} [data-act="vencTodas"]`);
  assert.match(t.texto('#modalRoot'), /1 cobrança · R\$\s?100,00/);
  await t.enviar();
  assert.match(t.texto(JAN), /Tudo em dia/);
});

// ---------- 15. logins ----------
test('Equipe e acesso lista os logins, sem senha', async () => {
  const usuarios = [
    { id: 'u1', login: 'dona', nome: 'Dona Teste', isOwner: true, membroId: null, ativo: true, ultimoLogin: '2026-12-23T12:30:00.000Z' },
    { id: 'u2', login: 'vendedora.teste', nome: 'Vendedora Teste', membroId: 'p-ven', ativo: true, ultimoLogin: null, trocarSenha: true },
    { id: 'u3', login: 'antiga', nome: 'Aplicadora Antiga', membroId: 'p-ant', ativo: false, ultimoLogin: '2026-01-05T12:00:00.000Z' },
  ];
  const t = await abrirSistema({ tela: 'config', api: { 'GET /api/admin/usuarios': usuarios } });
  await t.clicar('[data-act="cfgTab"][data-t="equipe"]');
  await t.espera(40);
  const l = (id) => t.texto(`#logins tr[data-login="${id}"]`);
  assert.match(l('u1'), /Dona Teste.*dona.*Administração.*Ativo.*23\/12\/2026/);
  assert.match(l('u2'), /Vendedora Teste.*vendedora\.teste.*Vendas.*Nunca entrou/);
  assert.match(l('u3'), /antiga.*Aplicadora.*Desativado/);
  assert.equal(t.$('#logins tr[data-login="u1"] [data-act="loginAtivo"]'), null);
  assert.ok(t.$('#logins tr[data-login="u2"] [data-act="loginReset"]'));
  await t.clicar('#logins tr[data-login="u2"] [data-act="loginAtivo"]');
  assert.deepEqual(t.pedidos.find((p) => p.url === '/api/admin/usuarios/u2').corpo, { ativo: false });
});
