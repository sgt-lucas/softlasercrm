// Correções únicas do catálogo, aplicadas uma vez ao ligar o servidor (ficam marcadas em config.correcoes).
// Cada ajuste só vale se o registro ainda estiver exatamente como estava quando a correção foi escrita:
// se alguém já mudou pelo Catálogo, a mudança da pessoa é mantida.
//
// 09/12/2026 (conferência do site antes de divulgar, pedida pelo Lucas):
// - preços e dados errados em 4 pacotes; parcelas iguais entre pacotes femininos e masculinos de mesmo preço;
// - preço pela métrica da tabela (pacote masculino de área grande = feminino + R$ 100; manutenção = R$ 40);
// - pacote recorrente escondido do site (no site ele virava compra única);
// - nomes padronizados: "Área(s) · Gênero · N sessões · Promoção". O nome antigo fica em nomesAntigos,
//   para a importação do sistema antigo continuar achando o pacote e a área pelo nome de lá.

export const MARCA_CATALOGO = 'catalogo-2026-12-09';

// Áreas: só ajustes de escrita (espaço sobrando, maiúsculas, plural), sem mudar a palavra-chave
// que o manequim do site usa para achar a área.
export const NOMES_AREAS = {
  'mig-ar-fe7d7ab46f82e8a6': { antigo: 'Pernas Inteiras ', novo: 'Pernas Inteiras' },
  'mig-ar-e2e3deefae462556': { antigo: 'Braços Inteiros ', novo: 'Braços Inteiros' },
  'mig-ar-5e93de1876afb831': { antigo: 'Meia Perna ', novo: 'Meia Perna' },
  'mig-ar-e991b0ad4462eb45': { antigo: 'Buço - Feminino', novo: 'Buço' },
  'mig-ar-3e5dd383b44c13e9': { antigo: 'Joelho', novo: 'Joelhos' },
  'mig-ar-461b8c143c26da4f': { antigo: 'Mento (queixo)', novo: 'Mento (Queixo)' },
  'mig-ar-a8c8973eeee988d5': { antigo: 'Orelha', novo: 'Orelhas' },
  'mig-ar-298a47f7e2e21bdc': { antigo: 'Perianal (ânus)', novo: 'Perianal' },
  'mig-ar-65c3fccaa51e30f2': { antigo: 'Aréola', novo: 'Aréolas' },
  'mig-ar-9dd7881f8d4ec24e': { antigo: 'Mãos e dedos', novo: 'Mãos e Dedos' },
  mx40f1ls6fb9k: { antigo: 'Base de Pênis', novo: 'Base do Pênis' },
  mxeqn4o3ogqaf: { antigo: 'Antebraço', novo: 'Antebraços' },
};

const MAOS = 'mig-ar-9dd7881f8d4ec24e';

// Ajustes de preço e dados: { antes: o que precisa estar lá, depois: o que passa a valer }.
export const AJUSTES_PACOTES = {
  // Full Body: à vista (1.999) estava mais caro que o total no cartão (1.990).
  'mig-pm-a47a685aa699b42f': { antes: { precoVista: 1999, precoPrazo: 1990 }, depois: { precoVista: 1990, precoPrazo: 1990 } },
  // Joelhos feminino: à vista 299 e cartão 199 (invertido). Pacote de 10 sessões de área pequena = 299 (igual ao masculino).
  'mig-pm-9281bda50972084a': { antes: { precoVista: 299, precoPrazo: 199 }, depois: { precoVista: 299, precoPrazo: 299, maxParcelas: 5 } },
  // Perianal masculino promocional: o nome dizia 5 sessões e o cadastro vendia 10 (o feminino igual tem 5 por R$ 199).
  'mig-pm-8f1be4c02da90b5e': { antes: { sessoes: 10, precoVista: 199 }, depois: { sessoes: 5 } },
  // Braços + Mãos e Dedos: só Braços estava cadastrado.
  'mig-pm-125787a6be61f263': { antes: { areas: ['mig-ar-e2e3deefae462556'] }, depois: { areas: ['mig-ar-e2e3deefae462556', MAOS] } },
  // Braços masculino 10 sessões: 999 = 10 avulsas (sem vantagem). Métrica: masculino de área grande = feminino (699) + 100.
  'mig-pm-dc4a1980726dc931': { antes: { precoVista: 999, precoPrazo: 999 }, depois: { precoVista: 799, precoPrazo: 799 } },
  // Manutenção (1 sessão) da Bananinha: 60 era mais caro que a avulsa (49,90). Métrica das outras manutenções: 40.
  'mig-pm-907a85f474088d9f': { antes: { precoVista: 60, precoPrazo: 60 }, depois: { precoVista: 40, precoPrazo: 40 } },
  // Pacotes masculinos de 10 sessões que só aceitavam 1x: mesma regra dos femininos (299 = 5x; 399 e 499 = 10x).
  'mig-pm-4dd720916d692453': { antes: { maxParcelas: 1 }, depois: { maxParcelas: 10 } },
  'mig-pm-6de7426004b1f1ef': { antes: { maxParcelas: 1 }, depois: { maxParcelas: 5 } },
  'mig-pm-1a1fc95c74b06c9e': { antes: { maxParcelas: 1 }, depois: { maxParcelas: 10 } },
  'mig-pm-f44a3279c6007a37': { antes: { maxParcelas: 1 }, depois: { maxParcelas: 10 } },
  'mig-pm-1b18e99454e18e5e': { antes: { maxParcelas: 1 }, depois: { maxParcelas: 5 } },
  'mig-pm-daae3fc2afc7a230': { antes: { maxParcelas: 1 }, depois: { maxParcelas: 10 } },
  'mig-pm-09739bb3319a63b4': { antes: { maxParcelas: 1 }, depois: { maxParcelas: 5 } },
};

// Pacote recorrente: no site virava compra única em 1x. Continua no CRM, só sai do site.
export const OCULTAR_DO_SITE = ['mig-pm-f8b4f0c158fb01ea'];

const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const num = (v) => (v === undefined || v === null || v === '' ? v : +v);
const confere = (m, antes) => Object.entries(antes).every(([k, v]) => (Array.isArray(v) ? igual(m[k] || [], v) : num(m[k]) === v));

// Nome padrão: "Área(s) · Gênero · N sessões · Promoção" (gênero e promoção só quando houver).
export function nomePadraoPacote(m, areas) {
  const antigo = String(m.nome || '');
  if (m.vitalicio) return antigo;
  const porId = new Map((areas || []).map((a) => [a.id, String(a.nome || '').trim()]));
  // Áreas na mesma ordem em que o nome antigo as citava ("Virilha + Perianal" continua assim).
  const semAc = (t) => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const velho = semAc(antigo);
  const pos = (nome) => { const i = velho.indexOf(semAc(nome).split(/[\s(]/)[0]); return i < 0 ? 1e6 : i; };
  const nomes = (m.areas || []).map((id, i) => ({ nome: porId.get(id), i })).filter((x) => x.nome)
    .sort((a, b) => pos(a.nome) - pos(b.nome) || a.i - b.i).map((x) => x.nome);
  const corpoTodo = /full\s*body|corpo\s+todo/i.test(antigo);
  if (!corpoTodo && (!nomes.length || nomes.length !== (m.areas || []).length)) return antigo;
  const gen = /femin|\(fem\)/i.test(antigo) ? 'Feminino' : /mascul|\(masc\)/i.test(antigo) ? 'Masculino' : '';
  const n = +m.sessoes || 1;
  const partes = [corpoTodo ? 'Corpo Todo (Full Body)' : nomes.join(' + ')];
  if (gen) partes.push(gen);
  if (/recorrente/i.test(antigo)) partes.push('Recorrente');
  if (/manuten/i.test(antigo)) partes.push('Manutenção');
  partes.push(`${n} ${n === 1 ? 'sessão' : 'sessões'}`);
  if (m.promocional || /promocional/i.test(antigo)) partes.push('Promoção');
  return partes.join(' · ');
}

const comAntigo = (x, nome) => {
  const antigos = new Set([...(x.nomesAntigos || []), nome]);
  antigos.delete(x.nome);
  return [...antigos];
};

// Calcula o catálogo corrigido (função pura, testável). Devolve { config, mudancas }.
export function corrigirCatalogo(c) {
  const mudancas = [];
  const areas = (c.areas || []).map((a) => {
    const r = NOMES_AREAS[a.id];
    if (!r || a.nome !== r.antigo) return a;
    mudancas.push(`área "${a.nome.trim()}" → "${r.novo}"`);
    return { ...a, nome: r.novo, nomesAntigos: comAntigo({ ...a, nome: r.novo }, a.nome) };
  });
  const pacotesModelo = (c.pacotesModelo || []).map((m0) => {
    let m = { ...m0 };
    const aj = AJUSTES_PACOTES[m.id];
    if (aj && confere(m, aj.antes)) { m = { ...m, ...aj.depois }; mudancas.push(`pacote "${m0.nome}": ${JSON.stringify(aj.depois)}`); }
    if (!m.vitalicio && /promocional/i.test(m.nome || '') && !m.promocional) m.promocional = true;
    const novo = nomePadraoPacote(m, areas);
    if (novo && novo !== m.nome) { m.nomesAntigos = comAntigo({ ...m, nome: novo }, m.nome); m.nome = novo; }
    return m;
  });
  // Nomes repetidos depois da troca: mantém o nome antigo nos dois para ninguém confundir.
  const vistos = new Map();
  pacotesModelo.forEach((m) => vistos.set(m.nome, (vistos.get(m.nome) || 0) + 1));
  const final = pacotesModelo.map((m, i) => {
    if (vistos.get(m.nome) > 1 && m.nome !== c.pacotesModelo[i].nome) {
      const orig = c.pacotesModelo[i];
      return { ...m, nome: orig.nome, nomesAntigos: orig.nomesAntigos };
    }
    if (m.nome !== c.pacotesModelo[i].nome) mudancas.push(`nome "${c.pacotesModelo[i].nome}" → "${m.nome}"`);
    return m;
  });
  const site = { ...(c.site || {}) };
  const ocultos = new Set(site.pacotesOcultos || []);
  for (const id of OCULTAR_DO_SITE) if (final.some((m) => m.id === id) && !ocultos.has(id)) { ocultos.add(id); mudancas.push(`pacote ${id} escondido do site`); }
  site.pacotesOcultos = [...ocultos];
  return { config: { ...c, areas, pacotesModelo: final, site, correcoes: { ...(c.correcoes || {}), [MARCA_CATALOGO]: new Date().toISOString() } }, mudancas };
}

// 28/12/2026 (relatório de UX do site): a frase do topo diz onde fica e que o horário é marcado, no lugar de
// "tecnologia de ponta"; e a nota do Google, conferida no perfil da clínica naquele dia, passa a aparecer.
export const MARCA_SITE = 'site-2026-12-28';
const FRASES_ANTIGAS = [
  'Depilação a laser com tecnologia de ponta, conforto e acompanhamento profissional em cada sessão.',
  'Depilação a laser com tecnologia, conforto e acompanhamento profissional em cada sessão.',
];
export const FRASE_SITE = 'Depilação a laser em Sobradinho, com hora marcada e acompanhamento profissional em cada sessão.';
export const PERFIL_GOOGLE = 'https://maps.app.goo.gl/5i2eksNDJCTyBFm18';
export const NOTA_CONFERIDA = { notaGoogle: 5, avaliacoesGoogle: 13, notaGoogleEm: '2026-12-28' };

export function corrigirSite(c) {
  const mudancas = []; const site = { ...(c.site || {}) };
  if (FRASES_ANTIGAS.includes(site.frase)) { site.frase = FRASE_SITE; mudancas.push('frase do topo do site'); }
  if (!(+site.notaGoogle > 0) && !(+site.avaliacoesGoogle > 0) && site.perfilGoogle === PERFIL_GOOGLE) { Object.assign(site, NOTA_CONFERIDA); mudancas.push('nota do Google no site'); }
  return { config: { ...c, site, correcoes: { ...(c.correcoes || {}), [MARCA_SITE]: new Date().toISOString() } }, mudancas };
}

// 30/12/2026 (decisão do Lucas): quem pede para cancelar não paga multa, como o site já diz. O modelo padrão mudou em
// public/js/app.js; aqui muda o modelo salvo em Configurações, só nos trechos ainda iguais ao padrão antigo.
// Contratos já assinados guardam o próprio texto e não passam por aqui.
export const MARCA_CONTRATO = 'contrato-2026-12-30';
export const TRECHOS_CONTRATO = [
  ['II) poderá ser retida multa compensatória de 10% (dez por cento) sobre o valor das sessões não realizadas;',
    'II) a(o) Contratante que pedir a rescisão, nos termos das cláusulas 11.7 e 14, não paga multa. Somente na rescisão por inadimplemento, prevista na cláusula 11.5, poderá ser retida multa compensatória de 10% (dez por cento) sobre o valor das sessões não realizadas;'],
  ['somado à multa do item II, a diferença', 'somado à multa do item II, quando houver, a diferença'],
  ['aplicando-se o mesmo acerto de contas da cláusula 11.6.', 'aplicando-se o acerto de contas da cláusula 11.6, sem multa.'],
  ['14.2. Nos demais casos, aplica-se o acerto de contas da cláusula 11.6.', '14.2. Nos demais casos, aplica-se o acerto de contas da cláusula 11.6, sem multa.'],
];

export function corrigirContrato(c) {
  const mudancas = []; let modelo = c.contratoModelo;
  for (const [antigo, novo] of TRECHOS_CONTRATO) if (modelo?.includes(antigo)) { modelo = modelo.replace(antigo, novo); mudancas.push(novo); }
  return { config: { ...c, ...(mudancas.length ? { contratoModelo: modelo } : {}), correcoes: { ...(c.correcoes || {}), [MARCA_CONTRATO]: new Date().toISOString() } }, mudancas };
}

async function aplicarUma(store, marca, corrigir, quem, acao, log) {
  if (store.config()?.correcoes?.[marca]) return;
  let n = 0;
  await store.gravar('config', 'clinica', (atual) => {
    if (atual?.correcoes?.[marca]) return atual;
    const r = corrigir(atual || {});
    n = r.mudancas.length;
    return r.config;
  }, { usuario: { id: null, nome: quem }, acao });
  log.log?.(`Correção ${marca}: ${n} mudanças.`);
}

export async function aplicarCorrecoes(store, log = console) {
  if (!(store.config()?.pacotesModelo || []).length) return;
  await aplicarUma(store, MARCA_CATALOGO, corrigirCatalogo, 'Sistema (correção do catálogo 09/12)', 'padronizou nomes e corrigiu preços do catálogo', log);
  await aplicarUma(store, MARCA_SITE, corrigirSite, 'Sistema (site, 28/12)', 'atualizou a frase e a nota do Google no site', log);
  await aplicarUma(store, MARCA_CONTRATO, corrigirContrato, 'Sistema (contrato, 30/12)', 'tirou do modelo de contrato a multa de quem pede para cancelar', log);
}
