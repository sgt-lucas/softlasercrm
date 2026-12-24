// Janelas, cartões e listas: o que quebrou com o visual novo (revisão das telas de 24/12/2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { abrirSistema, lerPublico, emDias, hoje } from './ajuda/tela.js';

const css = () => `${lerPublico('css/app.css')}\n${lerPublico('css/vidro.css')}`.replace(/\/\*[\s\S]*?\*\//g, '');
const aberta = (t) => !!t.$('#modalRoot form');
async function novaCliente() {
  const t = await abrirSistema({ tela: 'clientes', colecoes: { clientes: [{ id: 'c1', nome: 'Cliente Um' }] } });
  await t.clicar('[data-act="newCli"]');
  return t;
}
const fundo = (t) => t.$('#ovl').dispatchEvent(new t.w.MouseEvent('mousedown', { bubbles: true }));

test('o fototipo desmarca com um segundo clique', async () => {
  const t = await novaCliente();
  const r = t.$('.foto-opt input[value="III"]');
  r.click(); assert.equal(r.checked, true);
  const outro = t.$('.foto-opt input[value="IV"]');
  outro.click(); assert.equal(outro.checked, true); assert.equal(r.checked, false);
  outro.click(); assert.equal(outro.checked, false);
  await t.digitar('#c_nome', 'Nova Pessoa');
  await t.enviar();
  assert.equal(t.gravados('clientes', 'PUT')[0].corpo.fototipo, '');
});

test('janela preenchida pede confirmação antes de fechar, e dá para continuar', async () => {
  const t = await novaCliente();
  await t.digitar('#c_nome', 'Nova Pessoa');
  fundo(t);
  assert.ok(aberta(t), 'clicar fora perdeu o que foi digitado');
  assert.match(t.texto('#modalRoot'), /será perdido/);
  await t.clicar('[data-modal="continuar"]');
  assert.ok(aberta(t));
  assert.equal(t.$('#c_nome').value, 'Nova Pessoa');
  assert.equal(t.$('.modal-conf'), null);
  t.doc.dispatchEvent(new t.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await t.clicar('[data-modal="descartar"]');
  assert.ok(!aberta(t));
});

test('janela sem nada preenchido fecha direto', async () => {
  const t = await novaCliente();
  fundo(t);
  assert.ok(!aberta(t));
  // Consultas (não gravam nada) também fecham direto, mesmo com a cliente escolhida.
  await t.ir('agenda');
  await t.clicar('[data-act="agCli"]');
  await t.escolher('#ac_c', 'c1');
  await t.clicar('#modalRoot .x');
  assert.ok(!aberta(t));
});

test('salvar não pergunta nada', async () => {
  const t = await novaCliente();
  await t.digitar('#c_nome', 'Nova Pessoa');
  await t.enviar();
  assert.equal(t.gravados('clientes', 'PUT').length, 1);
  assert.equal(t.$('.modal-conf'), null);
});

test('Abrir ficha fecha a janela e mostra a cliente', async () => {
  const t = await abrirSistema({ tela: 'agenda', colecoes: { clientes: [{ id: 'c1', nome: 'Cliente Um' }] } });
  await t.clicar('[data-act="agCli"]');
  await t.escolher('#ac_c', 'c1');
  await t.clicar('#ac_res [data-act="openCli"]');
  assert.ok(!aberta(t), 'a ficha abriu atrás da janela');
  assert.match(t.texto('#janRoot'), /Cliente Um/);
});

test('a janela rola por dentro, com uma barra só, e abrir o endereço não mexe no fundo', () => {
  const c = css();
  assert.match(c, /\.modal\{[^}]*max-height:/);
  assert.match(c, /\.modal-b\{[^}]*overflow-y:auto/);
  // a lista da busca empurra o conteúdo: solta por cima, seria cortada pela área que rola
  assert.match(c, /\.modal \.sel-l\{[^}]*position:static/);
  assert.match(c, /html:has\(#ovl,#janOvl\)\{[^}]*overflow:hidden/);
  assert.ok(!/:has\(details\[open\]\)/.test(c), 'qualquer "abrir e fechar" ainda tira o desfoque');
});

test('o tamanho do número no cartão depende do espaço e do número de dígitos', async () => {
  const pagamentos = [{ id: 'p1', clienteId: 'c1', valor: 1234567.89, vencimento: emDias(5), status: 'pendente', forma: 'pix', criadoEm: hoje() }];
  const t = await abrirSistema({ tela: 'pagamentos', colecoes: { clientes: [{ id: 'c1', nome: 'Cliente Um' }], pagamentos } });
  await t.espera(60);
  const b = t.$$('.kpi b').find((x) => /1\.234\.567,89/.test(x.textContent));
  assert.equal(b.style.getPropertyValue('--n'), String(b.textContent.length));
  assert.match(css(), /\.kpi\{[^}]*container-type:inline-size/);
  assert.match(css(), /\.kpi b\{[^}]*cqi/);
});

test('as abas de dentro não criam barra de rolagem na vertical', () => {
  assert.match(css(), /\.subtabs\{[^}]*overflow-y:hidden/);
  assert.ok(!/\.subtabs button\{[^}]*margin-bottom:-1px/.test(css()));
});

test('lista de clientes mostra uma linha para vários pacotes vitalícios', async () => {
  const pacotes = Array.from({ length: 12 }, (_, i) => ({ id: `k${i}`, clienteId: 'c1', nome: `Área ${i}`, areas: ['a1'], sessoes: 1, vitalicio: true, status: 'ativo', valor: 10, criadoEm: '2026-01-01' }));
  pacotes.push({ id: 'n1', clienteId: 'c2', nome: 'Axilas', areas: ['a1'], sessoes: 10, status: 'ativo', valor: 10, criadoEm: '2026-01-01' }, { id: 'n2', clienteId: 'c2', nome: 'Virilha', areas: ['a2'], sessoes: 5, status: 'ativo', valor: 10, criadoEm: '2026-01-01' });
  const t = await abrirSistema({ tela: 'clientes', colecoes: { clientes: [{ id: 'c1', nome: 'Cliente Um' }, { id: 'c2', nome: 'Cliente Dois' }], pacotes } });
  const cel = (id) => t.$(`#main tr[data-id="${id}"]`).cells[5];
  assert.equal(cel('c1').querySelectorAll('br').length, 0);
  assert.match(cel('c1').textContent, /Vitalício · 12 pacotes/);
  assert.match(cel('c2').textContent, /2 pacotes · 15 sessões restantes/);
});

test('cartão do pacote vitalício mostra só as áreas já tratadas, com as outras escondidas', async () => {
  const areas = Array.from({ length: 30 }, (_, i) => ({ id: `x${i}`, nome: `Área ${i}`, preco: 10, duracao: 5 }));
  const t = await abrirSistema({
    tela: 'pacotes', config: { areas },
    colecoes: {
      clientes: [{ id: 'c1', nome: 'Cliente Um' }],
      pacotes: [{ id: 'k1', clienteId: 'c1', nome: 'Corpo todo', areas: areas.map((a) => a.id), sessoes: 1, vitalicio: true, status: 'ativo', valor: 10, criadoEm: '2026-01-01' }],
      agendamentos: [{ id: 'g1', clienteId: 'c1', pacoteId: 'k1', tipo: 'sessao', data: emDias(-3), hora: '09:00', status: 'realizado', areas: ['x3'], profissionalId: 'p-apl' }],
    },
  });
  await t.clicar('[data-act="vdTab"][data-t="pacotes"]');
  assert.deepEqual(t.$$('.pkg .uso-area > span').map((x) => x.textContent.trim()), ['1 Área 3']);
  const d = t.$('.pkg details.ver-areas');
  assert.equal(d.open, false);
  assert.match(d.querySelector('summary').textContent, /ver as 30 áreas/i);
});

test('o contador de "Precisa de você agora" é legível', () => {
  assert.match(css(), /\.card-head \.cnt\{[^}]*color:#fff/);
});
