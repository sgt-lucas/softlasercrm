// Páginas de conteúdo do site (perguntas frequentes, como funciona, atendimento em Sobradinho).
// O texto vai pronto no HTML para o Google, o Bing e as IAs lerem sem rodar JavaScript.
// Regras da clínica: sem promessa de resultado, sem antes e depois, sem avaliação de cliente, preço só como está na página inicial.
// Os textos de saúde precisam da revisão da responsável técnica antes de irem ao ar.
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DIAS_PT = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

export const FAQ = [
  ['A depilação a laser dói?', 'A sensação varia de pessoa para pessoa e de área para área. Muitas clientes descrevem um calor ou um leve estalo na pele. Áreas mais sensíveis costumam incomodar mais. Se você sente desconforto, avise a profissional durante a sessão.'],
  ['Quantas sessões são necessárias?', 'Depende do tipo de pele, da cor e da espessura dos pelos, de fatores hormonais e da área tratada. Por isso a clínica oferece pacotes de 5 e de 10 sessões por área, e o resultado não é garantido: o laser reduz os pelos de forma progressiva e algumas pessoas precisam de sessões extras ou de manutenção.'],
  ['Qual o intervalo entre as sessões?', 'O intervalo é indicado pela profissional e costuma ser de algumas semanas, porque os pelos nascem em fases e o laser atua nos que estão em fase de crescimento. Respeitar o intervalo combinado faz diferença no tratamento.'],
  ['Como me preparar para a sessão?', 'Depile a área com lâmina, creme depilatório ou máquina de barbear 1 dia antes, não use cera ou pinça, e evite o bronzeamento de 15 a 20 dias antes da sessão e por 5 a 7 dias depois. Avise a clínica se estiver usando algum medicamento ou se estiver grávida. Venha com a pele limpa, sem cremes, perfumes ou desodorante na área.'],
  ['Posso tomar sol antes ou depois da sessão?', 'A pele bronzeada ou queimada aumenta o risco de irritação e manchas. A profissional informa quanto tempo evitar o sol e como usar protetor solar nos dias seguintes. Em caso de dúvida, fale com a equipe antes de marcar.'],
  ['Quem não pode fazer depilação a laser?', 'Antes da primeira sessão a profissional faz uma avaliação (anamnese) para confirmar se o procedimento é indicado para você. Gravidez, uso de alguns medicamentos, lesões ou infecções na pele da área e bronzeado recente são exemplos de situações que podem impedir ou adiar a sessão. Informe seu histórico com sinceridade.'],
  ['Funciona em pelos claros ou finos?', 'O laser age na pigmentação do pelo. Pelos muito claros, brancos ou muito finos podem responder menos. A avaliação diz se a área é indicada no seu caso.'],
  ['Menores de idade podem fazer?', 'Podem ser atendidos na clínica com autorização e presença da mãe, do pai ou responsável legal. A compra pelo site é só para maiores de idade.'],
  ['Quais são os preços?', 'Os preços de cada área e de cada pacote ficam na página inicial do site, com o valor à vista e o parcelado. Não há preço escondido: o resumo do pedido aparece antes do pagamento.'],
  ['Como pagar?', 'Com Pix ou cartão, direto no site, em ambiente seguro. A clínica não guarda os dados do seu cartão. Se preferir ajuda para pagar, a equipe finaliza a compra com você pelo WhatsApp. A nota fiscal é emitida em seu nome.'],
  ['Como agendar a sessão?', 'Pelo WhatsApp da clínica ou, para quem já é cliente, pelo próprio site em "Já sou cliente". Para remarcar sem perder a sessão, avise com antecedência, conforme os termos de uso.'],
  ['E se eu me arrepender da compra?', 'Você pode desistir em até 7 dias com devolução integral e cancelar o pacote depois, recebendo o valor das sessões não realizadas. As regras completas estão na política de cancelamento e reembolso.'],
];

function horarios(d) {
  return d.horarios.map((h) => `<li>${DIAS_PT[h.dia]}: ${h.aberto ? `${h.ini} às ${h.fim}` : 'fechado'}</li>`).join('');
}

function contato(d) {
  const c = d.contato;
  return `<h2>Contato e endereço</h2>
    <p>${esc(d.clinica)}${c.endereco ? `, ${esc(c.endereco)}` : ''}.${c.whatsapp ? ` WhatsApp: ${esc(c.whatsapp)}.` : ''}</p>
    <ul>${horarios(d)}</ul>`;
}

// "Como chegar": botões que abrem o Google Maps e o Waze (links comuns, nada é carregado antes do clique) e um mapa
// que só é carregado quando a visitante clica em "Mostrar o mapa aqui" (veja site.js e a política em app.js).
function comoChegar(d) {
  const c = d.contato; if (!c.endereco) return '';
  const q = encodeURIComponent(c.endereco);
  const abrir = /^https:\/\//.test(c.mapa || '') ? c.mapa : `https://www.google.com/maps/search/?api=1&query=${q}`;
  const rota = `https://www.google.com/maps/dir/?api=1&destination=${q}`;
  const waze = `https://waze.com/ul?q=${q}&navigate=yes`;
  const emb = `https://www.google.com/maps?q=${q}&output=embed`;
  return `<h2>Como chegar</h2>
    <div class="mapa-chegar" data-mapa-src="${esc(emb)}">
      <button type="button" class="mapa-abrir" data-mapa-abrir>Mostrar o mapa aqui</button>
      <p class="mapa-nota">O mapa é do Google e só carrega quando você clica. Se preferir, use os botões abaixo.</p>
    </div>
    <p class="mapa-botoes"><a class="btn primario" href="${esc(abrir)}" target="_blank" rel="noopener">Abrir no Google Maps</a> <a class="btn" href="${esc(rota)}" target="_blank" rel="noopener">Traçar rota</a> <a class="btn" href="${esc(waze)}" target="_blank" rel="noopener">Abrir no Waze</a></p>`;
}

const rodapePagina = '<p style="margin-top:28px"><a class="btn primario" href="/#pacotes">Ver pacotes e preços</a> <a class="btn" href="/">Voltar ao site</a></p>';

export const PAGINAS_CONTEUDO = {
  '/perguntas-frequentes': {
    titulo: (n) => `Perguntas frequentes sobre depilação a laser · ${n}`,
    desc: 'Respostas sobre dor, número de sessões, preparo, quem não pode fazer, pagamento e agendamento da depilação a laser.',
    corpo: (d) => `<article class="pagina">
      <h1>Perguntas frequentes sobre depilação a laser</h1>
      <p>Respostas gerais para quem está pensando em começar. Elas não substituem a avaliação da profissional, que confirma se o tratamento é indicado para você. Os resultados variam de pessoa para pessoa e não são garantidos.</p>
      ${FAQ.map(([p, r]) => `<h2>${esc(p)}</h2><p>${esc(r)}</p>`).join('')}
      ${contato(d)}${rodapePagina}</article>`,
    estruturado: () => ({ '@type': 'FAQPage', mainEntity: FAQ.map(([p, r]) => ({ '@type': 'Question', name: p, acceptedAnswer: { '@type': 'Answer', text: r } })) }),
  },
  '/como-funciona-depilacao-a-laser': {
    titulo: (n) => `Como funciona a depilação a laser · ${n}`,
    desc: 'Passo a passo da depilação a laser: avaliação, preparo, a sessão, intervalo entre sessões e cuidados depois.',
    corpo: (d) => `<article class="pagina">
      <h1>Como funciona a depilação a laser</h1>
      <p>A depilação a laser reduz os pelos de forma progressiva. A luz do laser é absorvida pela pigmentação do pelo e enfraquece o folículo. Por isso o tratamento é feito em várias sessões, e o resultado varia conforme a pele, os pelos e a área, sem garantia de eliminar todos os pelos.</p>
      <h2>1. Avaliação</h2><p>Antes da primeira sessão a profissional faz uma avaliação (anamnese) com perguntas sobre saúde, medicamentos, gravidez e exposição ao sol. Se houver contraindicação, a sessão não é feita.</p>
      <h2>2. Preparo</h2><p>Depile a área com lâmina, creme depilatório ou máquina de barbear 1 dia antes e venha com a pele limpa, sem cremes ou perfume na área. Não use cera ou pinça e evite o bronzeamento de 15 a 20 dias antes da sessão e por 5 a 7 dias depois.</p>
      <h2>3. A sessão</h2><p>A profissional protege os olhos, ajusta o equipamento ao seu caso e aplica o laser na área escolhida. A duração depende do tamanho da área. Se sentir desconforto, avise.</p>
      <h2>4. Intervalo entre sessões</h2><p>Os pelos nascem em fases, então as sessões precisam respeitar um intervalo indicado pela profissional. Nos primeiros dias os pelos tratados podem cair aos poucos.</p>
      <h2>5. Cuidados depois</h2><p>Evite sol, calor excessivo e atrito na área, use protetor solar e hidrate a pele. Se notar vermelhidão forte, bolhas ou dor, fale com a clínica.</p>
      <h2>Quanto custa e como agendar</h2><p>Os preços por área e por pacote estão na <a href="/#pacotes">página inicial</a>. O agendamento é pelo WhatsApp. Veja também as <a href="/perguntas-frequentes">perguntas frequentes</a>.</p>
      ${contato(d)}${rodapePagina}</article>`,
  },
  '/depilacao-a-laser-sobradinho': {
    titulo: (n, b) => `Depilação a laser em ${b || 'Sobradinho'}, Brasília-DF: endereço e horário · ${n}`,
    desc: (n, b) => `Como chegar, horário e contato da ${n}, clínica de depilação a laser em ${b || 'Sobradinho'}, Brasília-DF.`,
    corpo: (d) => {
      const c = d.contato; const b = d.google?.bairro || 'Sobradinho';
      return `<article class="pagina">
      <h1>Depilação a laser em ${esc(b)}, Brasília-DF</h1>
      <p>A ${esc(d.clinica)} atende com hora marcada${c.endereco ? ` em ${esc(c.endereco)}` : ''}. Os preços de todas as áreas e pacotes estão na <a href="/#pacotes">página inicial</a>, e o pagamento é por Pix ou cartão.</p>
      ${contato(d)}
      ${comoChegar(d)}
      <h2>Como agendar</h2><p>Pelo WhatsApp da clínica. Quem já é cliente também pode agendar no site, em "Já sou cliente". Antes de começar, leia o <a href="/como-funciona-depilacao-a-laser">passo a passo</a> e as <a href="/perguntas-frequentes">perguntas frequentes</a>.</p>
      ${rodapePagina}</article>`;
    },
  },
};

export function llmsTxt(d, url) {
  const c = d.contato;
  return `# ${d.clinica}

> Clínica de depilação a laser em ${d.google?.bairro || 'Sobradinho'}, Brasília-DF. Atendimento com hora marcada, preços publicados no site, pagamento por Pix ou cartão, agendamento pelo WhatsApp.

## Dados
- Endereço: ${c.endereco || ''}
- WhatsApp: ${c.whatsapp || ''}
- Horário: ${d.horarios.map((h) => `${DIAS_PT[h.dia]} ${h.aberto ? `${h.ini}-${h.fim}` : 'fechado'}`).join('; ')}

## Páginas
- [Preços e pacotes](${url}/#pacotes): valor de cada área e de cada pacote de 10 sessões
- [Perguntas frequentes](${url}/perguntas-frequentes)
- [Como funciona a depilação a laser](${url}/como-funciona-depilacao-a-laser)
- [Atendimento em ${d.google?.bairro || 'Sobradinho'}](${url}/depilacao-a-laser-sobradinho)
- [Termos de uso e compra](${url}/termos) · [Cancelamento e reembolso](${url}/cancelamento) · [Privacidade](${url}/privacidade)

## Observação
O resultado da depilação a laser varia de pessoa para pessoa e não é garantido.
`;
}
