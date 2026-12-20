// Testes da API: login, permissões por perfil, dados de saúde, assinatura por link e webhook.
// Rodar com: npm test (usa banco em memória, não mexe nos seus dados).
// Para testar com PostgreSQL: TEST_DATABASE_URL=postgres://... npm test (use um banco vazio só para testes).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { lerConfig } from '../server/config.js';
import { criarApp } from '../server/app.js';

let app;
const SEGREDO = 'segredo-de-teste';
const H = { 'x-sl': '1' };

function cookieDe(res) {
  const c = res.headers['set-cookie'];
  return (Array.isArray(c) ? c : [c]).find((x) => x && x.startsWith('sl_sessao=')).split(';')[0];
}
const req = (method, url, cookie, payload, extra = {}) =>
  app.inject({ method, url, payload, headers: { ...H, ...(cookie ? { cookie } : {}), ...extra } });

let admin, vendas, aplicadora;
// Selfie de teste: começa como JPEG (FF D8) e tem tamanho de foto.
const SELFIE = 'data:image/jpeg;base64,' + Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(800, 7)]).toString('base64');

before(async () => {
  app = await criarApp(lerConfig({ databaseUrl: process.env.TEST_DATABASE_URL || '', dataDir: 'memory://', logger: false, webhookPagolivre: SEGREDO, publicUrl: 'https://crm.exemplo.com' }));
  let r = await req('POST', '/api/configurar', null, { nome: 'Admin', login: 'admin', senha: 'umaSenhaBoa1' });
  assert.equal(r.statusCode, 200);
  admin = cookieDe(r);
  r = await req('PUT', '/api/dados/config/clinica', admin, {
    nome: 'Clínica Teste',
    profissionais: [{ id: 'm1', nome: 'Vera Vendas', funcao: 'vendas', ativo: true }, { id: 'm2', nome: 'Ana Aplicadora', funcao: 'aplicadora', ativo: true }],
  });
  assert.equal(r.statusCode, 200);
  for (const [membroId, login] of [['m1', 'vera'], ['m2', 'ana']]) {
    const c = await req('POST', '/api/admin/usuarios', admin, { membroId, login });
    assert.equal(c.statusCode, 200);
    const e = await req('POST', '/api/entrar', null, { login, senha: c.json().senhaTemporaria });
    assert.equal(e.json().trocarSenha, true);
    const ck = cookieDe(e);
    assert.equal((await req('GET', '/api/dados', ck)).statusCode, 403, 'senha temporária bloqueia os dados');
    assert.equal((await req('POST', '/api/eu/senha', ck, { atual: c.json().senhaTemporaria, nova: 'senhaPessoal9' })).statusCode, 200);
    if (login === 'vera') vendas = ck; else aplicadora = ck;
  }
});
after(async () => { await app.close(); });

test('chave "__proto__" no PATCH não muda o servidor (poluição de protótipo)', async () => {
  await req('PUT', '/api/dados/clientes/pp1', admin, { nome: 'Cliente Protótipo' });
  for (const chave of ['__proto__.permissoes', '__proto__', 'constructor.prototype.permissoes', 'a.__proto__.x']) {
    const r = await req('PATCH', '/api/dados/clientes/pp1', aplicadora, { [chave]: { aplicadora: { financeiro: true } } });
    assert.equal(r.statusCode, 200);
  }
  assert.equal(({}).permissoes, undefined, 'Object.prototype continua limpo');
  assert.equal(({}).x, undefined);
  assert.equal((await req('PUT', '/api/dados/despesas/pp-d1', aplicadora, { descricao: 'x', valor: 1 })).statusCode, 403, 'aplicadora segue sem o financeiro');
});

test('sem login a API recusa', async () => {
  assert.equal((await app.inject({ method: 'GET', url: '/api/dados' })).statusCode, 401);
});

test('primeiro acesso só funciona uma vez', async () => {
  const r = await req('POST', '/api/configurar', null, { nome: 'Outro', login: 'outro', senha: 'umaSenhaBoa1' });
  assert.equal(r.statusCode, 409);
});

test('senha errada e bloqueio após 5 tentativas', async () => {
  for (let i = 0; i < 5; i++) assert.equal((await req('POST', '/api/entrar', null, { login: 'vera', senha: 'errada' })).statusCode, 401);
  assert.equal((await req('POST', '/api/entrar', null, { login: 'vera', senha: 'senhaPessoal9' })).statusCode, 429);
});

test('requisição sem o cabeçalho anti-CSRF é bloqueada', async () => {
  const r = await app.inject({ method: 'PUT', url: '/api/dados/clientes/x1', payload: { nome: 'x' }, headers: { cookie: admin } });
  assert.equal(r.statusCode, 403);
});

test('aplicadora não vê nem grava financeiro e configurações', async () => {
  await req('PUT', '/api/dados/pagamentos/p1', admin, { valor: 100, status: 'pendente' });
  const d = (await req('GET', '/api/dados', aplicadora)).json();
  assert.equal(d.colecoes.pagamentos.length, 0);
  assert.equal((await req('PUT', '/api/dados/pagamentos/p2', aplicadora, { valor: 1 })).statusCode, 403);
  assert.equal((await req('PUT', '/api/dados/config/clinica', aplicadora, { nome: 'x' })).statusCode, 403);
  assert.equal((await req('GET', '/api/admin/usuarios', aplicadora)).statusCode, 403);
  // mas trabalha na agenda
  assert.equal((await req('PUT', '/api/dados/agendamentos/a1', aplicadora, { data: '2026-12-01', hora: '10:00' })).statusCode, 200);
});

test('lista de espera: quem trabalha na agenda ou no comercial usa; confirmação fica no agendamento', async () => {
  assert.equal((await req('PUT', '/api/dados/espera/e1', aplicadora, { clienteId: 'c1', dias: [1], periodos: ['m'], status: 'aguardando' })).statusCode, 200);
  assert.equal((await req('PUT', '/api/dados/espera/e2', vendas, { clienteId: 'c2', status: 'aguardando' })).statusCode, 200);
  assert.equal((await req('GET', '/api/dados', vendas)).json().colecoes.espera.length, 2);
  assert.equal((await req('PATCH', '/api/dados/agendamentos/a1', aplicadora, { status: 'confirmado', confirmacaoEnviada: new Date().toISOString() })).statusCode, 200);
});

test('vendas não recebe dados de saúde e não os apaga ao salvar o cadastro', async () => {
  await req('PUT', '/api/dados/clientes/c1', admin, { nome: 'Maria', anamnese: { gestante: true }, medicamentos: 'X' });
  const d = (await req('GET', '/api/dados', vendas)).json();
  const c = d.colecoes.clientes.find((x) => x.id === 'c1');
  assert.equal(c.anamnese, undefined);
  assert.equal(c.medicamentos, undefined);
  assert.equal(c._contra, true);
  // vendas salva o cadastro inteiro (sem anamnese): a anamnese continua lá
  assert.equal((await req('PUT', '/api/dados/clientes/c1', vendas, { nome: 'Maria Silva', anamnese: {} })).statusCode, 200);
  const adm = (await req('GET', '/api/dados', admin)).json().colecoes.clientes.find((x) => x.id === 'c1');
  assert.equal(adm.nome, 'Maria Silva');
  assert.deepEqual(adm.anamnese, { gestante: true });
});

test('atualização parcial com campo interno', async () => {
  await req('PUT', '/api/dados/vendas/v1', admin, { clienteId: 'c1', total: 900, contrato: { status: 'pendente' } });
  const r = await req('PATCH', '/api/dados/vendas/v1', admin, { 'contrato.obs': 'ok' });
  assert.deepEqual(r.json().data.contrato, { status: 'pendente', obs: 'ok' });
  assert.equal((await req('PATCH', '/api/dados/vendas/naoexiste', admin, { a: 1 })).statusCode, 404);
});

test('gerente com acesso às configurações não muda permissões nem funções', async () => {
  const cfg = (await req('GET', '/api/dados', admin)).json().config;
  cfg.profissionais.push({ id: 'm3', nome: 'Gil Gerente', funcao: 'gerente', ativo: true });
  cfg.permissoes = { gerente: { config: true } };
  await req('PUT', '/api/dados/config/clinica', admin, cfg);
  const c = await req('POST', '/api/admin/usuarios', admin, { membroId: 'm3', login: 'gil' });
  const e = await req('POST', '/api/entrar', null, { login: 'gil', senha: c.json().senhaTemporaria });
  const gil = cookieDe(e);
  await req('POST', '/api/eu/senha', gil, { atual: c.json().senhaTemporaria, nova: 'senhaDoGil9' });
  const novo = structuredClone(cfg);
  novo.nome = 'Nome Novo';
  novo.permissoes = { vendas: { financeiro: true } };
  novo.profissionais = novo.profissionais.map((p) => (p.id === 'm1' ? { ...p, funcao: 'admin' } : p));
  assert.equal((await req('PUT', '/api/dados/config/clinica', gil, novo)).statusCode, 200);
  const salvo = (await req('GET', '/api/dados', admin)).json().config;
  assert.equal(salvo.nome, 'Nome Novo');
  assert.deepEqual(salvo.permissoes, { gerente: { config: true } });
  assert.equal(salvo.profissionais.find((p) => p.id === 'm1').funcao, 'vendas');
});

test('desativar a pessoa na equipe corta o acesso na hora', async () => {
  const cfg = (await req('GET', '/api/dados', admin)).json().config;
  cfg.profissionais = cfg.profissionais.map((p) => (p.id === 'm3' ? { ...p, ativo: false } : p));
  await req('PUT', '/api/dados/config/clinica', admin, cfg);
  const e = await req('POST', '/api/entrar', null, { login: 'gil', senha: 'senhaDoGil9' });
  assert.equal(e.statusCode, 403);
});

test('assinatura do contrato por link', async () => {
  const texto = 'CONTRATO DE PRESTAÇÃO DE SERVIÇOS DE DEPILAÇÃO A LASER. Texto de teste com mais de cinquenta caracteres.';
  const r = await req('POST', '/api/contratos/link', vendas, { col: 'vendas', id: 'v1', texto });
  assert.equal(r.statusCode, 200);
  const tk = r.json().url.split('/assinar/')[1];
  assert.ok(r.json().url.startsWith('https://crm.exemplo.com/assinar/'));
  const g = await app.inject({ method: 'GET', url: `/api/publico/contrato/${tk}` });
  assert.equal(g.json().texto, texto);
  const sem = await app.inject({ method: 'POST', url: `/api/publico/contrato/${tk}`, payload: { nome: 'Maria Silva', assinatura: 'data:image/png;base64,AAAA' } });
  assert.equal(sem.statusCode, 400, 'precisa aceitar');
  let ok = await app.inject({ method: 'POST', url: `/api/publico/contrato/${tk}`, payload: { nome: 'Maria Silva', cpf: '123', assinatura: 'data:image/png;base64,AAAA', aceite: true } });
  assert.equal(ok.statusCode, 400, 'sem selfie não assina');
  ok = await app.inject({ method: 'POST', url: `/api/publico/contrato/${tk}`, payload: { nome: 'Maria Silva', cpf: '123', assinatura: 'data:image/png;base64,AAAA', aceite: true, selfie: SELFIE } });
  assert.equal(ok.statusCode, 200);
  const v = (await req('GET', '/api/dados', admin)).json().colecoes.vendas.find((x) => x.id === 'v1');
  assert.equal(v.contrato.status, 'assinado');
  assert.equal(v.contrato.via, 'link');
  assert.equal(v.contrato.textoSha256, crypto.createHash('sha256').update(texto).digest('hex'));
  const de_novo = await app.inject({ method: 'POST', url: `/api/publico/contrato/${tk}`, payload: { nome: 'X Y Z', assinatura: 'data:image/png;base64,AAAA', aceite: true } });
  assert.equal(de_novo.statusCode, 410);
});

test('contrato e termo de ciência pelo mesmo link: os dois são exigidos e guardados', async () => {
  await req('PUT', '/api/dados/clientes/ct1', admin, { nome: 'Carla Termo', tel: '61999990000' });
  await req('PUT', '/api/dados/vendas/vt1', admin, { clienteId: 'ct1', total: 500, contrato: { status: 'pendente' } });
  const texto = 'CONTRATO DE PRESTAÇÃO DE SERVIÇOS – SOFT LASER CLINIC. Texto de teste com mais de cinquenta caracteres.';
  const termo = 'TERMO DE CIÊNCIA SOFT LASER CLINIC. Estou ciente das orientações de pré e pós tratamento.';
  const r = await req('POST', '/api/contratos/link', vendas, { col: 'vendas', id: 'vt1', texto, termo });
  assert.equal(r.statusCode, 200, r.body);
  const tk = r.json().url.split('/assinar/')[1];
  const g = (await app.inject({ method: 'GET', url: `/api/publico/contrato/${tk}` })).json();
  assert.equal(g.texto, texto);
  assert.equal(g.termo, termo);
  const base = { nome: 'Carla Termo', cpf: '123', assinatura: 'data:image/png;base64,AAAA', aceite: true, selfie: SELFIE };
  const semTermo = await app.inject({ method: 'POST', url: `/api/publico/contrato/${tk}`, payload: base });
  assert.equal(semTermo.statusCode, 400, 'precisa marcar o termo também');
  const ok = await app.inject({ method: 'POST', url: `/api/publico/contrato/${tk}`, payload: { ...base, aceiteTermo: true } });
  assert.equal(ok.statusCode, 200, ok.body);
  const d = (await req('GET', '/api/dados', admin)).json().colecoes;
  const v = d.vendas.find((x) => x.id === 'vt1');
  assert.equal(v.contrato.texto, texto);
  assert.equal(v.contrato.termo, termo);
  assert.ok(v.contrato.textoSha256 && v.contrato.textoSha256.length === 64);
  assert.ok(d.clientes.find((x) => x.id === 'ct1').termoData, 'consentimento marcado na ficha');
  assert.equal(v.contrato.selfie, true);
  assert.equal(d.selfiesContrato, undefined, 'a foto não vai no carregamento geral');
  const foto = await req('GET', '/api/contratos/selfie/vendas/vt1', vendas);
  assert.equal(foto.statusCode, 200);
  assert.equal(foto.headers['content-type'], 'image/jpeg');
  assert.equal((await req('GET', '/api/contratos/selfie/vendas/vt1', aplicadora)).statusCode, 403, 'aplicadora não vê a selfie do contrato');
  assert.equal((await app.inject({ method: 'GET', url: '/api/contratos/selfie/vendas/vt1', headers: H })).statusCode, 401, 'sem login não vê');
});

test('selfie na clínica: só imagem JPEG, só antes de assinar', async () => {
  await req('PUT', '/api/dados/vendas/vs1', admin, { clienteId: 'ct1', total: 300, contrato: { status: 'pendente' } });
  assert.equal((await req('POST', '/api/contratos/selfie', vendas, { col: 'vendas', id: 'vs1', imagem: 'data:image/png;base64,AAAA' })).statusCode, 400);
  assert.equal((await req('POST', '/api/contratos/selfie', aplicadora, { col: 'vendas', id: 'vs1', imagem: SELFIE })).statusCode, 403);
  assert.equal((await req('POST', '/api/contratos/selfie', vendas, { col: 'vendas', id: 'vs1', imagem: SELFIE })).statusCode, 200);
  await req('PATCH', '/api/dados/vendas/vs1', admin, { contrato: { status: 'assinado' } });
  assert.equal((await req('POST', '/api/contratos/selfie', vendas, { col: 'vendas', id: 'vs1', imagem: SELFIE })).statusCode, 409, 'contrato assinado não troca a selfie');
});

test('venda nova ganha número sequencial que não muda nem some', async () => {
  const a = (await req('PUT', '/api/dados/vendas/vn1', admin, { clienteId: 'c1', total: 100, numero: '1' })).json().data;
  const b = (await req('PUT', '/api/dados/vendas/vn2', admin, { clienteId: 'c1', total: 100 })).json().data;
  assert.ok(+a.numero > 20000, 'número escolhido pela tela é ignorado: vem do contador');
  assert.equal(+b.numero, +a.numero + 1);
  const c = (await req('PUT', '/api/dados/vendas/vn1', admin, { clienteId: 'c1', total: 150 })).json().data;
  assert.equal(c.numero, a.numero, 'regravar sem o número mantém o número');
  const imp = (await req('PUT', '/api/dados/vendas/vn3', admin, { clienteId: 'c1', total: 100, importado: true, codigoAntigo: '16420' })).json().data;
  assert.equal(imp.numero, undefined, 'venda importada usa o código antigo');
});

test('webhook: recusa sem assinatura e dá baixa com assinatura válida', async () => {
  await req('PUT', '/api/dados/pagamentos/parc1', admin, { valor: 300, status: 'pendente', clienteId: 'c1' });
  const corpo = JSON.stringify({ event: 'charge.paid', data: { external_reference: 'parc1', id: 'ch_1', amount: 300 } });
  const sem = await app.inject({ method: 'POST', url: '/api/webhooks/pagolivre', payload: corpo, headers: { 'content-type': 'application/json' } });
  assert.equal(sem.statusCode, 401);
  const sig = crypto.createHmac('sha256', SEGREDO).update(corpo).digest('hex');
  const ok = await app.inject({ method: 'POST', url: '/api/webhooks/pagolivre', payload: corpo, headers: { 'content-type': 'application/json', 'x-signature': sig } });
  assert.equal(ok.statusCode, 200);
  assert.equal(ok.json().pagamentoId, 'parc1');
  const p = (await req('GET', '/api/dados', admin)).json().colecoes.pagamentos.find((x) => x.id === 'parc1');
  assert.equal(p.status, 'pago');
  assert.equal(p.baixaAutomatica.provedor, 'pagolivre');
  // Afinz sem segredo configurado fica desligada
  assert.equal((await app.inject({ method: 'POST', url: '/api/webhooks/afinz', payload: corpo, headers: { 'content-type': 'application/json' } })).statusCode, 503);
});

test('histórico registra quem alterou', async () => {
  const h = (await req('GET', '/api/admin/historico', admin)).json();
  assert.ok(h.some((x) => x.acao === 'baixa automática' && x.usuario_nome === 'Webhook pagolivre'));
  assert.ok(h.some((x) => x.col === 'clientes' && x.usuario_nome === 'Vera Vendas'));
});

test('cópia de segurança e importação', async () => {
  const b = await req('GET', '/api/admin/backup', admin);
  assert.equal(b.statusCode, 200);
  const j = b.json();
  assert.ok(j.colecoes.clientes.length >= 1);
  j.colecoes.clientes.push({ id: 'imp1', nome: 'Importada' });
  const r = await req('POST', '/api/admin/importar', admin, j);
  assert.equal(r.statusCode, 200);
  const d = (await req('GET', '/api/dados', admin)).json();
  assert.ok(d.colecoes.clientes.some((c) => c.id === 'imp1'));
});

test('cópias guardadas no servidor: fazer, baixar e restaurar', async () => {
  assert.equal((await req('POST', '/api/admin/copias', vendas, {})).statusCode, 403, 'só a administração');
  const c = (await req('POST', '/api/admin/copias', admin, {})).json();
  assert.ok(c.id && c.registros > 0);
  // Depois da cópia, cria um registro que deve sumir ao restaurar.
  assert.equal((await req('PUT', '/api/dados/clientes/depois1', admin, { nome: 'Depois da cópia' })).statusCode, 200);
  const baixada = await req('GET', `/api/admin/copias/${c.id}`, admin);
  assert.equal(baixada.statusCode, 200);
  assert.equal(baixada.headers['content-encoding'], 'gzip', 'vai compactada, sem remontar na memória');
  const conteudo = JSON.parse(zlib.gunzipSync(baixada.rawPayload).toString('utf8'));
  assert.ok(!conteudo.colecoes.clientes.some((x) => x.id === 'depois1'));
  assert.equal((await req('POST', `/api/admin/copias/${c.id}/restaurar`, admin, {})).statusCode, 400, 'exige confirmação');
  const r = await req('POST', `/api/admin/copias/${c.id}/restaurar`, admin, { confirmar: 'RESTAURAR' });
  assert.equal(r.statusCode, 200);
  const d = (await req('GET', '/api/dados', admin)).json();
  assert.ok(!d.colecoes.clientes.some((x) => x.id === 'depois1'));
  const lista = (await req('GET', '/api/admin/copias', admin)).json();
  assert.ok(lista.copias.some((x) => x.motivo === 'antes de restaurar' && x.id === r.json().copiaAnterior));
  const st = (await req('GET', '/api/admin/status', admin)).json();
  assert.equal(st.https, true);
  assert.ok(st.ultimaCopia);
});

test('fotos de antes e depois: só com acesso à anamnese, imagem conferida e apagada na anonimização', async () => {
  await req('PUT', '/api/dados/clientes/ft1', admin, { nome: 'Foto Teste', tel: '61988887777' });
  const jpg = 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 0xff, 0xd9]).toString('base64');
  assert.equal((await req('POST', '/api/fotos', vendas, { clienteId: 'ft1', imagem: jpg })).statusCode, 403, 'vendas não tem anamnese');
  assert.equal((await req('POST', '/api/fotos', admin, { clienteId: 'ft1', imagem: 'data:image/jpeg;base64,' + Buffer.from('<svg>').toString('base64') })).statusCode, 400, 'conteúdo que não é imagem');
  const r = await req('POST', '/api/fotos', aplicadora, { clienteId: 'ft1', imagem: jpg, data: '2026-11-29', momento: 'antes', legenda: 'axila direita' });
  assert.equal(r.statusCode, 200, r.body);
  const id = r.json().id;
  const g = await req('GET', `/api/fotos/${id}`, aplicadora);
  assert.equal(g.statusCode, 200);
  assert.equal(g.headers['content-type'], 'image/jpeg');
  assert.equal((await req('GET', `/api/fotos/${id}`, vendas)).statusCode, 403);
  const dv = (await req('GET', '/api/dados', vendas)).json();
  assert.equal(dv.colecoes.fotos.length, 0, 'vendas não recebe nem os dados das fotos');
  const da = (await req('GET', '/api/dados', admin)).json();
  assert.equal(da.colecoes.fotos.find((f) => f.id === id).momento, 'antes');
  assert.equal(da.colecoes.fotosArquivos, undefined, 'imagens não vêm no carregamento');
  assert.equal((await req('PUT', `/api/dados/fotosArquivos/${id}`, vendas, { dados: 'x' })).statusCode, 403);
  const cp = (await req('GET', '/api/admin/backup', admin)).json();
  assert.ok(cp.colecoes.fotosArquivos.some((f) => f.id === id), 'a imagem entra na cópia de segurança');
  await req('POST', '/api/admin/lgpd/clientes/ft1/anonimizar', admin, { confirmar: 'ANONIMIZAR' });
  assert.equal((await req('GET', `/api/fotos/${id}`, admin)).statusCode, 404);
  assert.ok(!(await req('GET', '/api/dados', admin)).json().colecoes.fotos.some((f) => f.id === id));
});

test('créditos da cliente: vendas lança e usa; aplicadora não mexe', async () => {
  assert.equal((await req('PUT', '/api/dados/creditos/cr1', vendas, { clienteId: 'c1', valor: 50, tipo: 'indicacao', indicadaId: 'c2' })).statusCode, 200);
  assert.equal((await req('PUT', '/api/dados/creditos/cr2', aplicadora, { clienteId: 'c1', valor: 999, tipo: 'manual' })).statusCode, 403);
  assert.equal((await req('GET', '/api/dados', aplicadora)).json().colecoes.creditos.length, 1, 'aplicadora vê o saldo na ficha (módulo clientes)');
});

test('LGPD: exportar e anonimizar cliente', async () => {
  await req('PUT', '/api/dados/clientes/lg1', admin, { nome: 'Maria Titular', cpf: '123.456.789-00', tel: '61999990000', email: 'm@x.com', anamnese: { gestante: false }, origem: 'Instagram' });
  await req('PUT', '/api/dados/vendas/lgv1', admin, { clienteId: 'lg1', total: 900, contrato: { status: 'assinado', assinadoEm: '2026-11-01', nomeAssinante: 'Maria Titular', cpfAssinante: '123', assinatura: 'data:image/png;base64,AAA', texto: 'contrato com nome' } });
  await req('PUT', '/api/dados/pagamentos/lgp1', admin, { clienteId: 'lg1', valor: 300, status: 'pendente', vencimento: '2026-12-01' });
  const ex = await req('GET', '/api/admin/lgpd/clientes/lg1', admin);
  assert.equal(ex.statusCode, 200);
  assert.equal(ex.json().cliente.cpf, '123.456.789-00');
  assert.equal(ex.json().registros.vendas.length, 1);
  assert.equal((await req('GET', '/api/admin/lgpd/clientes/lg1', vendas)).statusCode, 403);
  const semConf = await req('POST', '/api/admin/lgpd/clientes/lg1/anonimizar', admin, { confirmar: 'ANONIMIZAR' });
  assert.equal(semConf.statusCode, 409, 'parcela em aberto pede confirmação extra');
  const an = await req('POST', '/api/admin/lgpd/clientes/lg1/anonimizar', admin, { confirmar: 'ANONIMIZAR', forcar: true });
  assert.equal(an.statusCode, 200);
  const d = (await req('GET', '/api/dados', admin)).json();
  const c = d.colecoes.clientes.find((x) => x.id === 'lg1');
  assert.equal(c.nome, 'Cliente anonimizada');
  assert.equal(c.cpf, undefined);
  assert.equal(c.origem, 'Instagram');
  const v = d.colecoes.vendas.find((x) => x.id === 'lgv1');
  assert.equal(v.total, 900);
  assert.equal(v.contrato.assinatura, undefined);
  assert.equal(v.contrato.status, 'assinado');
  const h = (await req('GET', '/api/admin/historico?limite=500', admin)).json();
  assert.ok(h.some((x) => x.acao === 'anonimizou a cliente (LGPD)'));
});

test('saúde confere o banco', async () => {
  const r = await app.inject({ method: 'GET', url: '/api/saude' });
  assert.equal(r.statusCode, 200);
  assert.equal(r.json().ok, true);
});

test('saúde responde 503 quando a cópia está desligando (atualização sem parada)', async () => {
  app.encerrando = true;
  try {
    const r = await app.inject({ method: 'GET', url: '/api/saude' });
    assert.equal(r.statusCode, 503);
    assert.equal(r.json().ok, false);
    assert.equal((await app.inject({ method: 'GET', url: '/' })).headers.connection, 'close');
  } finally { app.encerrando = false; }
  assert.equal((await app.inject({ method: 'GET', url: '/api/saude' })).statusCode, 200);
});

test('servidor na internet exige código de instalação no primeiro acesso', async () => {
  const outro = await criarApp(lerConfig({ databaseUrl: '', dataDir: 'memory://', logger: false, codigoInstalacao: 'codigo-secreto' }));
  try {
    const e = (await outro.inject({ method: 'GET', url: '/api/estado' })).json();
    assert.equal(e.pedeCodigo, true);
    const sem = await outro.inject({ method: 'POST', url: '/api/configurar', headers: H, payload: { nome: 'X', login: 'xx1', senha: 'umaSenhaBoa1' } });
    assert.equal(sem.statusCode, 403);
    const com = await outro.inject({ method: 'POST', url: '/api/configurar', headers: H, payload: { nome: 'X', login: 'xx1', senha: 'umaSenhaBoa1', codigo: 'codigo-secreto' } });
    assert.equal(com.statusCode, 200);
  } finally {
    await outro.close();
  }
});

test('senhas comuns são recusadas', async () => {
  const outro = await criarApp(lerConfig({ databaseUrl: '', dataDir: 'memory://', logger: false, codigoInstalacao: '' }));
  try {
    for (const senha of ['softlaser123', '1234567890', 'Senha@2026']) {
      const r = await outro.inject({ method: 'POST', url: '/api/configurar', headers: H, payload: { nome: 'X', login: 'xx2', senha } });
      assert.equal(r.statusCode, 400, senha);
    }
  } finally {
    await outro.close();
  }
});

test('verificação em 2 etapas: liga, pede o código no login, não aceita código repetido', async () => {
  const { codigoTotp } = await import('../server/seguranca.js');
  // Cria um login só para este teste.
  let r = await req('PATCH', '/api/dados/config/clinica', admin, { profissionais: [...(await req('GET', '/api/dados', admin)).json().config.profissionais, { id: 'm9', nome: 'Gabi Gerente', funcao: 'gerente', ativo: true }] });
  assert.equal(r.statusCode, 200);
  const c = await req('POST', '/api/admin/usuarios', admin, { membroId: 'm9', login: 'gabi' });
  // IP próprio para não esbarrar no limite de tentativas dos outros testes.
  const entrar = (corpo) => app.inject({ method: 'POST', url: '/api/entrar', payload: corpo, headers: H, remoteAddress: '192.0.2.50' });
  let ck = cookieDe(await entrar({ login: 'gabi', senha: c.json().senhaTemporaria }));
  assert.equal((await req('POST', '/api/eu/senha', ck, { atual: c.json().senhaTemporaria, nova: 'senhaGabi123' })).statusCode, 200);
  assert.equal((await req('POST', '/api/eu/2fa/iniciar', ck, { senha: 'errada' })).statusCode, 400);
  r = await req('POST', '/api/eu/2fa/iniciar', ck, { senha: 'senhaGabi123' });
  assert.equal(r.statusCode, 200);
  assert.match(r.json().qr, /^data:image\/png;base64,/);
  const seg = r.json().segredo.replace(/\s/g, '');
  const passo = Math.floor(Date.now() / 30000);
  assert.equal((await req('POST', '/api/eu/2fa/ativar', ck, { codigo: '000000' === codigoTotp(seg, passo) ? '111111' : '000000' })).statusCode, 400);
  assert.equal((await req('POST', '/api/eu/2fa/ativar', ck, { codigo: codigoTotp(seg, passo) })).statusCode, 200);
  assert.equal((await req('GET', '/api/eu', ck)).json().doisFatores, true);
  // Login: senha certa sem código → pede o código, sem abrir sessão.
  r = await entrar({ login: 'gabi', senha: 'senhaGabi123' });
  assert.equal(r.json().precisaCodigo, true);
  assert.equal(r.headers['set-cookie'], undefined);
  // O mesmo código usado na ativação não vale de novo.
  r = await entrar({ login: 'gabi', senha: 'senhaGabi123', codigo: codigoTotp(seg, passo) });
  assert.equal(r.statusCode, 401);
  r = await entrar({ login: 'gabi', senha: 'senhaGabi123', codigo: codigoTotp(seg, passo + 1) });
  assert.equal(r.statusCode, 200);
  // Nova senha pela administração desliga as 2 etapas (celular perdido).
  const u = (await req('GET', '/api/admin/usuarios', admin)).json().find((x) => x.login === 'gabi');
  assert.equal(u.doisFatores, true);
  await req('POST', `/api/admin/usuarios/${u.id}/redefinir`, admin, {});
  assert.equal((await req('GET', '/api/admin/usuarios', admin)).json().find((x) => x.login === 'gabi').doisFatores, false);
});

test('código TOTP confere com o exemplo oficial (RFC 6238)', async () => {
  const { codigoTotp, base32 } = await import('../server/seguranca.js');
  const seg = base32(Buffer.from('12345678901234567890'));
  assert.equal(codigoTotp(seg, Math.floor(59 / 30)), '287082');
  assert.equal(codigoTotp(seg, Math.floor(1111111109 / 30)), '081804');
});

test('limite de tentativas não é burlado trocando o X-Forwarded-For', async () => {
  const a = await criarApp(lerConfig({ dataDir: 'memory://', logger: false, trustProxy: true }));
  const tentar = (xff, cf) => a.inject({ method: 'POST', url: '/api/entrar', payload: { login: 'ninguem', senha: 'x' }, headers: { 'x-sl': '1', 'x-forwarded-for': xff, ...(cf ? { 'cf-connecting-ip': cf } : {}) }, remoteAddress: '10.0.0.1' });
  // Valor inventado no começo do X-Forwarded-For é ignorado: vale o IP que o proxy acrescentou no fim.
  let codigos = [];
  for (let i = 0; i < 12; i++) codigos.push((await tentar(`203.0.113.${i}, 198.51.100.9`)).statusCode);
  assert.ok(codigos.includes(429), `esperava 429, veio ${codigos}`);
  // Outro IP real (último salto) tem o próprio limite.
  assert.equal((await tentar('1.1.1.1, 198.51.100.7')).statusCode, 401, 'outro IP real tem o próprio limite');
  await a.close();
});

test('CF-Connecting-IP inventado não burla o limite nem troca o IP (não há Cloudflare na frente)', async () => {
  const a = await criarApp(lerConfig({ dataDir: 'memory://', logger: false, trustProxy: true }));
  // O proxy (Traefik do Coolify) acrescenta o IP real no fim do X-Forwarded-For; o CF-Connecting-IP vem do navegador.
  const tentar = (cf) => a.inject({ method: 'POST', url: '/api/entrar', payload: { login: 'ninguem', senha: 'x' }, headers: { 'x-sl': '1', 'x-forwarded-for': '198.51.100.30', 'cf-connecting-ip': cf }, remoteAddress: '10.0.0.1' });
  const codigos = [];
  for (let i = 0; i < 12; i++) codigos.push((await tentar(`203.0.113.${i}`)).statusCode);
  assert.ok(codigos.includes(429), `trocar o CF-Connecting-IP não pode escapar do limite; veio ${codigos}`);
  await a.close();
});
