(function(){
"use strict";
/* ---------- utilidades ---------- */
const $=(s,r=document)=>r.querySelector(s);
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const _fmtBRL=new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"});const BRL=n=>_fmtBRL.format(Number(n)||0);
const pad=n=>String(n).padStart(2,"0");
const ymd=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const parseYmd=s=>{const[a,b,c]=String(s).split("-").map(Number);return new Date(a,(b||1)-1,c||1)};
const addDays=(s,n)=>{const d=parseYmd(s);d.setDate(d.getDate()+n);return ymd(d)};
const addMonths=(s,n)=>{const d=parseYmd(s);const day=d.getDate();d.setDate(1);d.setMonth(d.getMonth()+n);const last=new Date(d.getFullYear(),d.getMonth()+1,0).getDate();d.setDate(Math.min(day,last));return ymd(d)};
const today=()=>ymd(new Date());
const toMin=h=>{const[a,b]=String(h||"0:0").split(":").map(Number);return a*60+(b||0)};
const fromMin=m=>`${pad(Math.floor(m/60))}:${pad(m%60)}`;
const fmtDate=s=>s?parseYmd(s).toLocaleDateString("pt-BR"):"—";
const fmtDateLong=s=>{const t=parseYmd(s).toLocaleDateString("pt-BR",{weekday:"long",day:"numeric",month:"long"});return t.charAt(0).toUpperCase()+t.slice(1)};
const fmtShort=s=>parseYmd(s).toLocaleDateString("pt-BR",{weekday:"short",day:"2-digit",month:"2-digit"});
const monthName=s=>parseYmd(s+"-01").toLocaleDateString("pt-BR",{month:"long"});
const age=s=>{if(!s)return null;const b=parseYmd(s),n=new Date();let a=n.getFullYear()-b.getFullYear();if(n.getMonth()<b.getMonth()||(n.getMonth()===b.getMonth()&&n.getDate()<b.getDate()))a--;return a};
const initials=n=>String(n||"?").trim().split(/\s+/).filter(Boolean).slice(0,2).map(w=>w[0].toUpperCase()).join("");
const clone=o=>JSON.parse(JSON.stringify(o??null));
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const digits=s=>String(s||"").replace(/\D/g,"");

/* ---------- domínio ---------- */
const FOTOTIPOS=[
  {v:"I",c:"#F6E3D4",d:"Muito clara, sempre queima, nunca bronzeia"},
  {v:"II",c:"#EFCFB4",d:"Clara, queima fácil, bronzeia pouco"},
  {v:"III",c:"#D9AE88",d:"Morena clara, bronzeia aos poucos"},
  {v:"IV",c:"#B98258",d:"Morena, queima pouco, bronzeia fácil"},
  {v:"V",c:"#875636",d:"Morena escura, raramente queima"},
  {v:"VI",c:"#4A2E1D",d:"Negra, nunca queima"}];
const ANAMNESE=[
  {k:"gestante",l:"Gestante ou amamentando",s:"contra"},
  {k:"isotretinoina",l:"Isotretinoína (Roacutan) nos últimos 6 meses",s:"contra"},
  {k:"cancer",l:"Câncer de pele ou lesão suspeita na área",s:"contra"},
  {k:"epilepsia",l:"Epilepsia ou crise desencadeada por luz",s:"contra"},
  {k:"fotossensibilizante",l:"Medicamento fotossensibilizante (antibiótico, ácidos, anti-inflamatório)",s:"atencao"},
  {k:"bronzeado",l:"Sol ou bronzeamento nos últimos 15 dias",s:"atencao"},
  {k:"queloide",l:"Queloide ou má cicatrização",s:"atencao"},
  {k:"herpes",l:"Herpes recorrente na área",s:"atencao"},
  {k:"diabetes",l:"Diabetes descompensada",s:"atencao"},
  {k:"implante",l:"Marca-passo ou implante metálico na área",s:"atencao"},
  {k:"tatuagem",l:"Tatuagem ou micropigmentação na área",s:"atencao"},
  {k:"hormonal",l:"Alteração hormonal (SOP, hirsutismo)",s:"atencao"},
  {k:"alergia",l:"Alergia (anestésico tópico, gel, cosméticos)",s:"atencao"}];
const ST_AG={agendado:"Agendado",confirmado:"Confirmado",compareceu:"Compareceu",andamento:"Em andamento",realizado:"Realizado",faltou:"Faltou",cancelado:"Cancelado"};
const ABERTO=s=>s==="agendado"||s==="confirmado"||s==="compareceu"||s==="andamento";
const ST_PG={pendente:"Pendente",pago:"Pago, a validar",validado:"Validado",cancelado:"Cancelado"};
const CANAIS={mercadopago:"Mercado Pago (baixa automática)",stone:"Stone: link ou maquininha (conferência pela Stone no dia seguinte)",afinz:"Afinz (baixa manual)",pagolivre:"PagoLivre (baixa manual)",clinica:"Na clínica: dinheiro, maquininha ou Pix na conta (baixa manual)"};
const CANAL_CURTO={mercadopago:"Mercado Pago",stone:"Stone",afinz:"Afinz",pagolivre:"PagoLivre",clinica:"Na clínica"};
const canalTag=p=>p.canal&&p.canal!=="clinica"?`<br><small style="color:var(--muted)">via ${esc(CANAL_CURTO[p.canal]||p.canal)}${p.canal!=="mercadopago"&&p.status==="pendente"?" · baixa manual":""}</small>`:"";
const cobravelMP=p=>!p.canal||p.canal==="mercadopago";
const FORMAS={pix:"PIX",credito:"Cartão de crédito",recorrente:"Cartão recorrente",boleto:"Boleto",debito:"Cartão de débito",dinheiro:"Dinheiro"};
const FUNCOES={admin:"Administração",gerente:"Gerência",vendas:"Vendas",aplicadora:"Aplicadora",agenda:"Agenda extra (encaixe, avaliação)"};
const MODULOS=[["agenda","Agenda"],["clientes","Clientes"],["comercial","Leads e orçamentos"],["anamnese","Anamnese e dados de saúde"],["pacotes","Vendas e pacotes"],["pagamentos","Contas a receber e valores"],["relacionamento","Relacionamento (campanhas e NPS)"],["estoque","Estoque de insumos"],["financeiro","Financeiro (caixa, despesas, comissões, DRE)"],["relatorios","Relatórios"],["missoes","Missões: criar para a equipe e acompanhar"],["rh","Equipe (RH): fichas, salários, ausências, jornada e avaliações"],["config","Configurações"]];
const PERM_PADRAO={gerente:{comercial:true,agenda:true,clientes:true,anamnese:true,pacotes:true,pagamentos:true,relacionamento:true,estoque:true,financeiro:true,relatorios:true,missoes:true,rh:true,config:false},vendas:{comercial:true,agenda:true,clientes:true,anamnese:false,pacotes:true,pagamentos:true,relacionamento:true,estoque:false,financeiro:false,relatorios:false,missoes:false,rh:false,config:false},aplicadora:{comercial:false,agenda:true,clientes:true,anamnese:true,pacotes:false,pagamentos:false,relacionamento:false,estoque:true,financeiro:false,relatorios:false,missoes:false,rh:false,config:false}};
const TEMPS={quente:"Quente",morno:"Morno",frio:"Frio"};
const ETAPAS=[["novo","Novo"],["andamento","Em atendimento"],["agendado","Avaliação agendada"],["confirmado","Avaliação confirmada"],["compareceu","Compareceu"],["convertido","Convertido"],["descartado","Descartado"]];
const ETAPA_IDX=Object.fromEntries(ETAPAS.map(([k],i)=>[k,i]));
const ORIGENS=["Instagram","WhatsApp","Indicação","Google","Facebook","Site","Passou na frente","Outro"];
const MOTIVOS_DESCARTE=["Preço","Sem interesse","Não respondeu","Contraindicação","Fechou com outra clínica","Outro"];
const CONTRATO_PADRAO=`CONTRATO DE PRESTAÇÃO DE SERVIÇOS – SOFT LASER CLINIC
Contrato nº {numero}

CONTRATANTE:
NOME: {cliente}
CPF/RNE: {cpf}
Data Nascimento: {nascimento}
Sexo: {sexo}
Residente à {endereco}
Telefone Celular: {celular}
Telefone Fixo: {telFixo}
E-mail: {email}

CONTRATADO
Razão Social: {razaoSocial}
CNPJ: {cnpj}
Endereço: {enderecoClinica}, doravante denominada Soft Laser Clinic.
Telefone: {telefoneClinica}

As partes qualificadas acima, de comum acordo, têm entre si certo e ajustado o presente contrato de prestação de serviços de depilação a laser, que será regido pelas cláusulas e condições adiante descritas: A SOFT LASER CLINIC é empresa especializada em depilação a laser, atuante no segmento da estética e beleza, que conta com uma equipe qualificada, formada por profissionais experientes na realização de procedimentos estéticos de depilação à laser com a utilização de modernos equipamentos.

Informações Básicas:
I) o número de sessões pode variar de pessoa para pessoa;
II) Distúrbio hormonal, fatores genéticos, cor da pele, cor do pelo, espessura do pelo, podem influenciar no número de sessões, bem como na eliminação parcial ou completa dos pelos para a região contratada.
III) esse tratamento é ineficaz para pelos brancos, ruivos, loiros e/ou muito finos.

Contrato nº: {numero} Data: {data}, DO TRATAMENTO CONTRATADO.

Código da Venda: {numero}
Data do Contrato: {data}

Itens da Venda (descrição — quantidade)
{itens}

Status da Venda: {statusVenda}
Número de Parcelas: {numParcelas}
Forma de pagamento principal (vencimento — forma de pagamento — valor)
{parcelas}

01. O presente contrato tem por OBJETO a prestação de serviços de depilação a laser pela SOFT LASER CLINIC diretamente a(o) Contratante.
02. A(o) Contratante obriga-se a:
I) Agendar as sessões previamente.
II) Comparecer às sessões no horário agendado.
III) Respeitar o intervalo entre uma sessão e outra, que ocorrerão entre 45 a 60 dias, de acordo com a área escolhida no tratamento, devendo o prazo ser ajustado e validado pelo profissional da unidade.
IV) Efetuar o pagamento do preço pontualmente e nas condições ajustadas.
03. A SOFT LASER CLINIC compromete-se a prestar o serviço contratado pela(o) Contratante com profissionalismo, dedicação e respeito.
03.1. Ao término das 10 sessões (tratamento), a SOFT LASER CLINIC, após análise, poderá realizar mais 03 sessões com o objetivo de melhorar o resultado, na forma de retoque, com o conhecimento e autorização do Cliente dos valores que serão acrescidos a cada nova sessão.
03.2. As sessões aqui contratadas NÃO podem ser trocadas ou aplicadas em região do corpo diversa daquela inicialmente contratada, nem cedidas a terceiros.
04. No caso da(o) Contratante possuir voucher impresso concedendo sessões gratuitas, fica a SOFT LASER CLINIC comprometida a realizar o total de sessões de forma totalmente gratuita.
05. A SOFT LASER CLINIC obriga-se a executar o número de sessões contratadas pela(o) Contratante.
06. A depilação a laser será realizada em sessões periódicas, com intervalos definidos pelo profissional responsável, entre 45 e 60 dias, conforme a área a ser tratada.
07. As sessões devem ser agendadas pela(o) Contratante pessoalmente, por WhatsApp ou telefone, conforme a disponibilidade da agenda da SOFT LASER CLINIC.
08. Caso a(o) Contratante não possa comparecer a qualquer sessão agendada, deverá comunicar a SOFT LASER CLINIC com no mínimo 24 (vinte e quatro) horas de antecedência.
09. A falta injustificada da(o) Contratante será computada como parte do tratamento. A reposição só poderá ocorrer mediante pagamento avulso, conforme tabela vigente.
09.1. Sessões de cortesia devem ser reagendadas conforme a disponibilidade da agenda da SOFT LASER CLINIC.
10. Este contrato é válido apenas para a cidade de Brasília/DF.
11. A(o) Contratante obriga-se a pagar à SOFT LASER CLINIC o valor total ajustado, conforme as condições aqui estipuladas. Em caso de inadimplência, a Clínica poderá suspender o atendimento até a regularização.
11.1. DA INADIMPLÊNCIA NO PAGAMENTO RECORRENTE. Quando o pagamento for feito por cobrança recorrente no cartão de crédito, considera-se em aberto a parcela que não for aprovada até a data do seu vencimento, inclusive por recusa da operadora, cartão vencido, cancelado, bloqueado ou sem limite disponível.
11.2. Sobre a parcela paga com atraso incidirão multa de 2% (dois por cento) sobre o valor da parcela, juros de mora de 1% (um por cento) ao mês, calculados por dia de atraso, e atualização monetária pelo IPCA/IBGE.
11.3. SUSPENSÃO DO ATENDIMENTO. Enquanto houver parcela em aberto, a SOFT LASER CLINIC poderá suspender o agendamento e a realização de novas sessões deste contrato, até a regularização do débito. Quitado ou renegociado o débito, o atendimento é retomado conforme a disponibilidade da agenda.
11.4. NOTIFICAÇÃO PRÉVIA. Atingidas 04 (quatro) ou mais parcelas em aberto, consecutivas ou não, a SOFT LASER CLINIC notificará a(o) Contratante por escrito, por WhatsApp, e-mail ou carta com aviso de recebimento, nos contatos informados neste contrato. A notificação informará as parcelas em aberto, o valor atualizado e o prazo de 15 (quinze) dias corridos, contados do envio, para a(o) Contratante quitar ou renegociar o débito.
11.5. RESCISÃO POR INADIMPLEMENTO. Não regularizado o débito no prazo da notificação, a SOFT LASER CLINIC poderá considerar este contrato rescindido de pleno direito, nos termos do art. 474 do Código Civil, mediante comunicação escrita à(ao) Contratante. Com a rescisão, cessam as cobranças das parcelas futuras e a cobrança recorrente no cartão.
11.6. ACERTO DE CONTAS. Rescindido o contrato por qualquer das partes, será feito o acerto de contas da seguinte forma:
I) cada sessão já realizada será considerada pelo valor proporcional deste contrato, isto é, o valor total contratado dividido pelo número de sessões contratadas;
II) a(o) Contratante que pedir a rescisão, nos termos das cláusulas 11.7 e 14, não paga multa. Somente na rescisão por inadimplemento, prevista na cláusula 11.5, poderá ser retida multa compensatória de 10% (dez por cento) sobre o valor das sessões não realizadas;
III) se o valor pago superar o valor das sessões realizadas somado à multa do item II, quando houver, a diferença será devolvida à(ao) Contratante em até 30 (trinta) dias;
IV) se o valor pago for menor, a diferença, com os acréscimos da cláusula 11.2, continuará devida e poderá ser cobrada pelos meios legais, inclusive com inscrição em cadastros de proteção ao crédito, sempre com comunicação prévia à(ao) Contratante.
11.7. RECIPROCIDADE. A(o) Contratante também poderá rescindir este contrato a qualquer tempo, mediante solicitação por escrito, aplicando-se o acerto de contas da cláusula 11.6, sem multa.
11.8. A tolerância da SOFT LASER CLINIC quanto a atrasos não significa renúncia, novação ou alteração das condições deste contrato.
11.9. A(o) Contratante obriga-se a manter atualizados telefone, e-mail e endereço. A notificação enviada aos contatos informados neste contrato, ou atualizados por escrito pela(o) Contratante, será considerada válida.
12. A(o) Contratante autoriza a SOFT LASER CLINIC a realizar o tratamento estético contratado.
13. O contrato é pessoal e intransferível. O tratamento não pode ser utilizado por terceiros nem para outras regiões do corpo.
13.1. Excepcionalmente, mediante solicitação formal e presencial, o tratamento poderá ser cedido a terceiros para execução das sessões remanescentes.
14. A(o) Contratante poderá rescindir este contrato a qualquer tempo, mediante solicitação por escrito, presencialmente na Clínica ou pelo e-mail/WhatsApp oficial.
14.1. Se a rescisão for pedida em até 07 (sete) dias da assinatura e nenhuma sessão tiver sido realizada, os valores pagos serão devolvidos integralmente.
14.2. Nos demais casos, aplica-se o acerto de contas da cláusula 11.6, sem multa.
14.3. A devolução, quando houver, será feita em até 30 (trinta) dias da data da solicitação.
15. A(o) Contratante declara-se ciente das seguintes advertências e cuidados:
I) Não realizar procedimentos que arranquem os pelos pela raiz entre sessões.
II) Pode ocorrer ardência e irritação na pele após o laser.
III) Suspender o uso de ácidos na região 07 dias antes e depois de cada sessão.
IV) Evitar bronzeamento durante todo o tratamento.
V) Após o laser, aguardar 07 dias para se bronzear; após o bronzeamento, aguardar 30 dias para nova sessão.
VI) Utilizar protetor solar FPS 30 diariamente.
VII) Pode surgir crosta escura, principalmente em peles bronzeadas, que tende a desaparecer.
VIII) Manchas temporárias podem surgir, mas tendem a desaparecer.
IX) O laser não deve ser aplicado em caso de gravidez — a(o) Contratante deve informar.
X) Seguir sempre as recomendações da Clínica após a aplicação do laser.
16. A(o) Contratante obriga-se a informar sobre o uso de qualquer medicamento antes do início do tratamento.
17. A(o) Contratante declara expressamente que leu e entendeu todas as cláusulas deste contrato, bem como as advertências e cuidados, assumindo total responsabilidade por eventual descumprimento.
18. Declara ainda que não omitiu informações sobre seu histórico clínico e autoriza a realização dos procedimentos contratados por profissional indicado pela SOFT LASER CLINIC.
19. Fica eleito o Foro Central da Comarca de Brasília-DF para resolução de qualquer questão oriunda deste contrato nº {numero}.

Brasília, {dataExtenso}.`;
/* Modelo padrão até 08/12/2026 (sem as cláusulas 11.1 a 11.9). Usado só para exibir/imprimir contratos já assinados
   que não guardaram o próprio texto (ex.: migrados): o contrato novo nunca é aplicado a eles. */
const CONTRATO_ANTERIOR=`CONTRATO DE PRESTAÇÃO DE SERVIÇOS – SOFT LASER CLINIC
Contrato nº {numero}

CONTRATANTE:
NOME: {cliente}
CPF/RNE: {cpf}
Data Nascimento: {nascimento}
Sexo: {sexo}
Residente à {endereco}
Telefone Celular: {celular}
Telefone Fixo: {telFixo}
E-mail: {email}

CONTRATADO
Razão Social: {razaoSocial}
CNPJ: {cnpj}
Endereço: {enderecoClinica}, doravante denominada Soft Laser Clinic.
Telefone: {telefoneClinica}

As partes qualificadas acima, de comum acordo, têm entre si certo e ajustado o presente contrato de prestação de serviços de depilação a laser, que será regido pelas cláusulas e condições adiante descritas: A SOFT LASER CLINIC é empresa especializada em depilação a laser, atuante no segmento da estética e beleza, que conta com uma equipe qualificada, formada por profissionais experientes na realização de procedimentos estéticos de depilação à laser com a utilização de modernos equipamentos.

Informações Básicas:
I) o número de sessões pode variar de pessoa para pessoa;
II) Distúrbio hormonal, fatores genéticos, cor da pele, cor do pelo, espessura do pelo, podem influenciar no número de sessões, bem como na eliminação parcial ou completa dos pelos para a região contratada.
III) esse tratamento é ineficaz para pelos brancos, ruivos, loiros e/ou muito finos.

Contrato nº: {numero} Data: {data}, DO TRATAMENTO CONTRATADO.

Código da Venda: {numero}
Data do Contrato: {data}

Itens da Venda (descrição — quantidade)
{itens}

Status da Venda: {statusVenda}
Número de Parcelas: {numParcelas}
Forma de pagamento principal (vencimento — forma de pagamento — valor)
{parcelas}

01. O presente contrato tem por OBJETO a prestação de serviços de depilação a laser pela SOFT LASER CLINIC diretamente a(o) Contratante.
02. A(o) Contratante obriga-se a:
I) Agendar as sessões previamente.
II) Comparecer às sessões no horário agendado.
III) Respeitar o intervalo entre uma sessão e outra, que ocorrerão entre 45 a 60 dias, de acordo com a área escolhida no tratamento, devendo o prazo ser ajustado e validado pelo profissional da unidade.
IV) Efetuar o pagamento do preço pontualmente e nas condições ajustadas.
03. A SOFT LASER CLINIC compromete-se a prestar o serviço contratado pela(o) Contratante com profissionalismo, dedicação e respeito.
03.1. Ao término das 10 sessões (tratamento), a SOFT LASER CLINIC, após análise, poderá realizar mais 03 sessões com o objetivo de melhorar o resultado, na forma de retoque, com o conhecimento e autorização do Cliente dos valores que serão acrescidos a cada nova sessão.
03.2. As sessões aqui contratadas NÃO podem ser trocadas ou aplicadas em região do corpo diversa daquela inicialmente contratada, nem cedidas a terceiros.
04. No caso da(o) Contratante possuir voucher impresso concedendo sessões gratuitas, fica a SOFT LASER CLINIC comprometida a realizar o total de sessões de forma totalmente gratuita.
05. A SOFT LASER CLINIC obriga-se a executar o número de sessões contratadas pela(o) Contratante.
06. A depilação a laser será realizada em sessões periódicas, com intervalos definidos pelo profissional responsável, entre 45 e 60 dias, conforme a área a ser tratada.
07. As sessões devem ser agendadas pela(o) Contratante pessoalmente, por WhatsApp ou telefone, conforme a disponibilidade da agenda da SOFT LASER CLINIC.
08. Caso a(o) Contratante não possa comparecer a qualquer sessão agendada, deverá comunicar a SOFT LASER CLINIC com no mínimo 24 (vinte e quatro) horas de antecedência.
09. A falta injustificada da(o) Contratante será computada como parte do tratamento. A reposição só poderá ocorrer mediante pagamento avulso, conforme tabela vigente.
09.1. Sessões de cortesia devem ser reagendadas conforme a disponibilidade da agenda da SOFT LASER CLINIC.
10. Este contrato é válido apenas para a cidade de Brasília/DF.
11. A(o) Contratante obriga-se a pagar à SOFT LASER CLINIC o valor total ajustado, conforme as condições aqui estipuladas. Em caso de inadimplência, a Clínica poderá suspender o atendimento até a regularização.
12. A(o) Contratante autoriza a SOFT LASER CLINIC a realizar o tratamento estético contratado.
13. O contrato é pessoal e intransferível. O tratamento não pode ser utilizado por terceiros nem para outras regiões do corpo.
13.1. Excepcionalmente, mediante solicitação formal e presencial, o tratamento poderá ser cedido a terceiros para execução das sessões remanescentes.
14. A(o) Contratante poderá rescindir este contrato somente por justa causa e caso não tenha realizado nenhuma sessão, no prazo de 07 (sete) dias após a assinatura. A solicitação deve ser feita presencialmente e por escrito na Clínica.
14.a. Após a solicitação formal de rescisão, a SOFT LASER CLINIC restituirá os valores pagos no prazo de 30 (trinta) dias.
14.1. Caso já tenha ocorrido uma ou mais sessões, a(o) Contratante deverá solicitar o cancelamento presencialmente e por escrito.
14.2. A devolução dos valores será feita em até 30 (trinta) dias da data da solicitação.
14.3. Não haverá devolução integral dos valores pagos, sendo descontadas as sessões já realizadas.
15. A(o) Contratante declara-se ciente das seguintes advertências e cuidados:
I) Não realizar procedimentos que arranquem os pelos pela raiz entre sessões.
II) Pode ocorrer ardência e irritação na pele após o laser.
III) Suspender o uso de ácidos na região 07 dias antes e depois de cada sessão.
IV) Evitar bronzeamento durante todo o tratamento.
V) Após o laser, aguardar 07 dias para se bronzear; após o bronzeamento, aguardar 30 dias para nova sessão.
VI) Utilizar protetor solar FPS 30 diariamente.
VII) Pode surgir crosta escura, principalmente em peles bronzeadas, que tende a desaparecer.
VIII) Manchas temporárias podem surgir, mas tendem a desaparecer.
IX) O laser não deve ser aplicado em caso de gravidez — a(o) Contratante deve informar.
X) Seguir sempre as recomendações da Clínica após a aplicação do laser.
16. A(o) Contratante obriga-se a informar sobre o uso de qualquer medicamento antes do início do tratamento.
17. A(o) Contratante declara expressamente que leu e entendeu todas as cláusulas deste contrato, bem como as advertências e cuidados, assumindo total responsabilidade por eventual descumprimento.
18. Declara ainda que não omitiu informações sobre seu histórico clínico e autoriza a realização dos procedimentos contratados por profissional indicado pela SOFT LASER CLINIC.
19. Fica eleito o Foro Central da Comarca de Brasília-DF para resolução de qualquer questão oriunda deste contrato nº {numero}.

Brasília, {dataExtenso}.`;
const TERMO_PADRAO=`TERMO DE CIÊNCIA SOFT LASER CLINIC
Contrato nº {numero}

Venho através do presente termo, comprometer-me a seguir todas as orientações de pré e pós tratamento na qual fui orientada. Ressalto a ciência de que o não cumprimento das orientações, estou passível de sofrer intercorrências do tipo, alergias, foliculites, queimaduras, manchas transitórias ou não efetividade do tratamento em pelos brancos, loiros, ruivos e/ou finos, e ainda em região de ação hormonal, caso seja submetido ao tratamento com aplicação de Laser.

Estou ciente também que a Soft Laser Clinic disponibiliza de profissionais qualificados para indicar o melhor tratamento de reversão, caso ocorra qualquer intercorrência que venho sofrer em função da aplicação do laser, sendo imprescindível COMUNICAÇÃO IMEDIATA do ocorrido para unidade que realizou a sessão, para que se possa realizar o primeiro atendimento de acordo com o grau de intercorrência, para reversão do quadro.

Asseguro que, não pertenço ao grupo de CONTRA INDICAÇÕES mencionadas e concordo que, caso ocorra minha inclusão em um ou mais grupos, comunicarei imediatamente a clínica, que poderá descontinuar o tratamento.

Entendo que, uma avaliação médica por escrito poderá analisar meu caso de maneira individualizada (em caso de contraindicações mencionadas abaixo).

Reconheço que, a prática de procedimentos estéticos não é uma ciência exata, pois o organismo humano é vivo e em constante alterações hormonais, seja por medicação ou distúrbios endócrinos. Portanto, posso não ter garantia de resultado absoluto.

Asseguro que li e compreendi toda informação acima prestada, estou de acordo com este termo de consentimento e autorizo a realizar o procedimento de Depilação a Laser na clínica Soft Laser Clinic.

CONTRAINDICAÇÕES
• Vitiligo • Neoplasias • Diabetes descontrolada • Imunossupressão • Gravidez • Lactantes até o bebê ingerir alimentos • Cicatrizes hipertróficas ou Queloides • Doenças autoimunes como Lúpus, Psoríase • Consumo de anticoagulantes • Pintas grandes e elevadas • Doenças hepáticas ativas • Patologias Vasculares • Insuficiência Renal • Implantes metálicos no local da aplicação • Áreas inflamadas • Infecções ativas • Osteoporose • Cabeça • Áreas ganglionares

CIENTE,
Brasília, {dataExtenso}.`;
const CATEGORIAS_PADRAO=["Aluguel","Condomínio e IPTU","Energia","Internet e telefone","Salários","Comissões","Impostos","Taxas de cartão e boleto","Insumos (gel, descartáveis)","Manutenção de equipamento","Marketing","Contabilidade","Sistemas","Outros"];
const CUSTOS_DIRETOS=["Comissões","Taxas de cartão e boleto","Insumos (gel, descartáveis)","Manutenção de equipamento"];const IMPOSTOS=["Impostos"];
const TIPOS_CONTA={caixa:"Caixa (dinheiro)",banco:"Conta bancária",gateway:"Maquininha / gateway"};
const DIAS=["Domingo","Segunda","Terça","Quarta","Quinta","Sexta","Sábado"];
// O que falta preencher em Configurações > Site para o site cumprir as regras (rodapé, termos, LGPD).
function pendenciasSite(st){const l=[];const v=k=>String(st?.[k]||"").trim();
  if(!v("razaoSocial"))l.push("Razão social (Empresa e políticas)");if(String(v("cnpj")).replace(/\D/g,"").length!==14)l.push("CNPJ (Empresa e políticas)");
  if(!v("endereco"))l.push("Endereço completo (Vitrine e contato)");if(!v("email")&&!v("encarregadoEmail"))l.push("E-mail de contato (Vitrine e contato) ou e-mail para assuntos de dados");
  if(!v("whatsapp")&&!v("telefone"))l.push("WhatsApp ou telefone (Vitrine e contato)");if(!v("creditoImagens"))l.push("Origem das fotos do site: confirme que são próprias ou licenciadas (Empresa e políticas)");return l}
const SITE_PADRAO={ativo:true,agendamentoOnline:false,avulsaAPartirDe:39.9,frase:"Depilação a laser em Sobradinho, com hora marcada e acompanhamento profissional em cada sessão.",sobre:"",whatsapp:"",telefone:"",email:"",instagram:"",endereco:"",mapa:"",razaoSocial:"",cnpj:"",areasOcultas:[],pacotesOcultos:[],umPrecoPorPacote:false,antecedenciaHoras:12,diasAgenda:30,reservaMinutos:30,intervaloMinDias:25,passoMinutos:30,responsavelTecnico:"",encarregadoNome:"",encarregadoEmail:"",creditoImagens:"",aparelho:"",textoDor:"",remarcarHoras:24,faltaContaSessao:true,validadeMeses:24,multaCancelamentoPct:0,descontoSessoesFeitas:"proporcional",prazoReembolsoDias:10,metaPixelId:"",googleAnalyticsId:"",gtmId:"GTM-K7GV6JCH",bairro:"",cep:"",areasAtendidas:"",perfilGoogle:"",notaGoogle:0,avaliacoesGoogle:0,notaGoogleEm:"",googleVerificacao:"",bingVerificacao:"",tituloGoogle:"",descricaoGoogle:""};
const HORARIO_VAZIO={pausaIni:"",pausaFim:""};
const HORARIO_PADRAO={0:{aberto:false,ini:"08:00",fim:"12:00"},1:{aberto:true,ini:"08:00",fim:"20:00"},2:{aberto:true,ini:"08:00",fim:"20:00"},3:{aberto:true,ini:"08:00",fim:"20:00"},4:{aberto:true,ini:"08:00",fim:"20:00"},5:{aberto:true,ini:"08:00",fim:"20:00"},6:{aberto:true,ini:"08:00",fim:"14:00"}};
const SENSIB=["Sem desconforto","Pouquíssimo desconforto","Pouco desconforto","Alto desconforto","Muito desconforto"];
const TECNICAS=["Varredura","Pontual (padrão)","Pontual (deslizado)","Múltiplas técnicas"];
const ASPECTOS=["Íntegra","Alterada"];
const MOTIVOS_CANC_AG=["Pedido da cliente","Imprevisto da cliente","Doença ou saúde","Pele irritada ou reação","Bronzeamento recente","Clínica: equipamento","Clínica: aplicadora indisponível","Remarcado para outra data","Outro"];
const REACOES=["Nenhuma","Eritema leve","Edema perifolicular (esperado)","Eritema intenso","Ardor/desconforto","Bolha ou crosta","Hipo/hiperpigmentação"];
const DAY_START=7*60,DAY_END=21*60,PX=4,PASSO_AG=5,EV_MIN=18; // a agenda trabalha de 5 em 5 minutos; 5 min = 20 px, cabe um cartão de uma linha (EV_MIN)

/* ---------- estado ---------- */
const S={db:null,dbState:"loading",readOnly:false,
  config:{nome:"Soft Laser",profissionais:[],salas:[],areas:[],pacotesModelo:[]},configLoaded:false,
  clientes:[],ags:[],pacotes:[],pags:[],bloqueios:[],solicitacoes:[],leads:[],orcs:[],despesas:[],fechamentos:[],comissoes:[],fornecedores:[],exclusoes:[],produtos:[],movs:[],nps:[],campanhas:[],vendas:[],espera:[],fotos:[],creditos:[],arquivos:[],prontuario:[],receitas:[],comunicados:[],comLidos:[],missoes:[],rotinas:[],procedimentos:[],conciliacao:[],conversas:[],pedDir:[],vales:[],investMidia:[],monitor:[],pedSite:[],loaded:{pedDir:false,conversas:false,missoes:false,rotinas:false,procedimentos:false,conciliacao:false,espera:false,fotos:false,creditos:false,arquivos:false,prontuario:false,receitas:false,comunicados:false,comLidos:false,vendas:false,produtos:false,movs:false,nps:false,campanhas:false,comissoes:false,fornecedores:false,exclusoes:false,despesas:false,fechamentos:false,clientes:false,ags:false,pacotes:false,pags:false,bloqueios:false,solicitacoes:false,leads:false,orcs:false},
  comTab:"funil",finTab:"resumo",finDate:today(),finDesp:"abertas",finConta:"",finMes:today().slice(0,7),comResp:"",comQ:"",comPer:"mes",relTab:"indicadores",rcTab:"campanhas",campSel:"",npsPer:90,estQ:"",relDe:today().slice(0,8)+"01",relAte:today(),dl:null,
  me:null,userNs:null,verComo:"",cfgTab:"clinica",
  view:"painel",agDate:today(),agMode:"dia",agGroup:"prof",agProf:"",
  cliSearch:"",cliFil:"",cliOri:"",cfPac:"",cfSaldo:"",cfVis:"",cfVenc:"",cfApl:"",jan:null,pkQ:"",pkTipo:"",pkVal:"",pkSaldo:"",selCli:null,cliTab:"resumo",
  pagStatus:"abertos",pagForma:"",pagQ:"",pkgFilter:"ativos",vdTab:"vendas",cxTroco:null,pagDt:"venc",pagDe:"",pagAte:"",pagSel:[],pagPlano:false,vdFiltAberto:false,ldEt:"",ldTemp:"",ldOri:"",ldPer:"",vdMes:today().slice(0,7),vdSel:[],vdOri:"",pagOri:"",vdSt:"",vdVend:"",vdQ:"",cfgDraft:null,slow:false,ord:{},pg:{},pgSig:{},pkOrd:""};

/* Índices em memória: com dezenas de milhares de parcelas e sessões, procurar item a item travaria a tela.
   Cada lista (S.pags, S.ags…) é trocada por uma nova a cada mudança, então o índice se refaz sozinho. */
const _indices=new WeakMap();
function grupo(arr,campo){let m=_indices.get(arr);if(!m){m={};_indices.set(arr,m)}let g=m[campo];if(!g){g=new Map();for(const x of arr){const k=x[campo];let l=g.get(k);if(!l){l=[];g.set(k,l)}l.push(x)}m[campo]=g}return g}
const cli=id=>grupo(S.clientes,"id").get(id)?.[0];
/* Guarda o resultado de contas pesadas enquanto as listas usadas não mudam. */
const _memo={};function memo(k,deps,fn){const m=_memo[k];if(m&&m.deps.length===deps.length&&m.deps.every((d,i)=>d===deps[i]))return m.v;const v=fn();_memo[k]={deps,v};return v}
const prof=id=>S.config.profissionais.find(p=>p.id===id);
// Quem atendeu: a pessoa da equipe ou, nas sessões do sistema antigo de quem não está cadastrada, o nome que veio de lá.
const quemAtendeu=a=>prof(a.profissionalId)?.nome||(a.importado&&((a.obs||"").match(/Realizado por: ([^\n]+)/)||[])[1])||"";
const sala=id=>S.config.salas.find(p=>p.id===id);
const area=id=>grupo(S.config.areas,"id").get(id)?.[0];
const norm=v=>String(v||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
/* Lista de escolha com busca e rolagem (áreas, pacotes): com o catálogo grande, mostrar tudo como botões poluía a tela.
   As marcadas aparecem primeiro. attr = atributo das caixinhas (ex.: name="areas"), para os formulários seguirem iguais. */
function pickList(items,{attr,sel,label,ph="Buscar área",id="",nome="marcada"}){const s=new Set(sel||[]);const ord=items.filter(x=>String(x.nome||"").trim()).sort((a,b)=>(s.has(b.id)-s.has(a.id))||String(a.nome).localeCompare(String(b.nome),"pt-BR"));
  return `<div class="apick"${id?` id="${id}"`:""} data-nome="${esc(nome)}"><div class="apick-top"><input type="search" class="apick-q" placeholder="${esc(ph)}" aria-label="${esc(ph)}" autocomplete="off"><span class="apick-n">${apickN(s.size,nome)}</span></div><div class="apick-list">${ord.map(x=>`<label class="chip"><input type="checkbox" ${attr} value="${esc(x.id)}" ${s.has(x.id)?"checked":""}><span>${esc(label?label(x):x.nome)}</span></label>`).join("")||`<span style="color:var(--muted)">Nada cadastrado no catálogo.</span>`}</div></div>`}
const apickN=(n,nome)=>nome==="no site"?`${n} no site`:`${n} marcada${n===1?"":"s"}`;
const areaPick=(attr,sel,comPreco,id)=>pickList(S.config.areas,{attr,sel,id,label:comPreco?a=>`${a.nome} · ${BRL(a.preco)}`:null});
document.addEventListener("input",e=>{const q=e.target;if(!q.classList?.contains("apick-q"))return;const n=norm(q.value);q.closest(".apick").querySelectorAll(".apick-list label").forEach(l=>{l.hidden=!!n&&!norm(l.textContent).includes(n)})});
document.addEventListener("keydown",e=>{if(e.key==="Enter"&&e.target.classList?.contains("apick-q"))e.preventDefault()});
document.addEventListener("change",e=>{const t=e.target;if(t.dataset?.pedst){patch("pedidosDireitos",t.dataset.id,{status:t.value,...(t.value==="respondido"?{respondidoEm:new Date().toISOString(),respondidoPor:S.me?.nome||""}:{})}).then(ok=>{if(ok)toast("Situação atualizada")})}});
document.addEventListener("change",e=>{const w=e.target.closest?.(".apick");if(!w||e.target.type!=="checkbox")return;const c=w.querySelector(".apick-n");if(c)c.textContent=apickN(w.querySelectorAll(".apick-list input:checked").length,w.dataset.nome)});
const AREAS_VER=4,areasCurto=ids=>(ids||[]).length>AREAS_VER?`${ids.length} áreas`:areasTxt(ids);
const areasTxt=ids=>(ids||[]).map(i=>area(i)?.nome||"Área removida").join(", ")||"—";
const byHora=(a,b)=>(a.data+a.hora).localeCompare(b.data+b.hora);
const somaArea=o=>Object.values(o||{}).reduce((s,n)=>s+(+n||0),0);
const realizadas=p=>(grupo(S.ags,"pacoteId").get(p.id)||[]).filter(a=>a.status==="realizado").length+(+p.jaRealizadas||0)+somaArea(p.jaRealizadasArea);
/* Sessões feitas por área (usado no pacote vitalício): sessões realizadas no sistema + as lançadas como feitas antes. */
function usoPorArea(p){const n={};(grupo(S.ags,"pacoteId").get(p.id)||[]).filter(a=>a.status==="realizado").forEach(a=>{const ar=(a.areas&&a.areas.length?a.areas:p.areas)||[];ar.forEach(id=>{n[id]=(n[id]||0)+1})});
  Object.entries(p.jaRealizadasArea||{}).forEach(([id,q])=>{if(+q>0)n[id]=(n[id]||0)+(+q)});return n}
const totalSes=p=>(Number(p.sessoes)||0)+(+p.extras||0);
const reservadas=p=>(grupo(S.ags,"pacoteId").get(p.id)||[]).filter(a=>(ABERTO(a.status))).length;
const saldo=p=>p.vitalicio?Infinity:totalSes(p)-realizadas(p);
// Pacote vitalício: sessões ilimitadas e sem validade. saldoN entra em somas; saldoTxt é o que aparece na tela.
const saldoN=p=>p.vitalicio?0:saldo(p);
const saldoTxt=p=>p.vitalicio?"ilimitadas":String(saldo(p));
/* Gênero da área pelo nome ("Áreas Femininas - Axilas", "Peito - masculino"); sem gênero no nome = serve para todos. */
const generoArea=a=>/femin/i.test(a?.nome||"")?"Feminino":/mascul/i.test(a?.nome||"")?"Masculino":"";
const areaDoGenero=(a,c)=>{const g=generoArea(a);return !g||!c||!["Feminino","Masculino"].includes(c.genero)||g===c.genero};
/* Áreas que podem ser agendadas para a cliente: vitalícia = todas do gênero dela; demais = só as áreas dos pacotes ativos
   (ou só as do pacote escolhido). null = sem restrição (sem cliente escolhida). */
function areasLiberadas(cid,pacoteId){const c=cli(cid);if(!c)return null;
  if(temVitalicio(cid))return new Set(S.config.areas.filter(a=>areaDoGenero(a,c)).map(a=>a.id));
  const pk=(grupo(S.pacotes,"clienteId").get(cid)||[]).filter(p=>pacoteId?p.id===pacoteId:pacoteAtivo(p));
  return new Set(pk.flatMap(p=>p.areas||[]))}
const temVitalicio=cid=>(grupo(S.pacotes,"clienteId").get(cid)||[]).some(p=>p.vitalicio&&p.status!=="cancelado");
const pacoteAtivo=p=>p.status!=="cancelado"&&saldo(p)>0;
/* Pacotes da cliente que servem para uma sessão: com sessão livre e com alguma das áreas (se um cobre todas, só ele conta). */
function pacotesQueServem(cid,areas=[]){const l=(grupo(S.pacotes,"clienteId").get(cid)||[]).filter(p=>pacoteAtivo(p)&&(p.vitalicio||saldo(p)-reservadas(p)>0)&&(!areas.length||p.vitalicio||(p.areas||[]).some(a=>areas.includes(a))));
  const todas=areas.length?l.filter(p=>p.vitalicio||areas.every(a=>(p.areas||[]).includes(a))):l;return todas.length?todas:l}
const temPacoteAtivo=cid=>(grupo(S.pacotes,"clienteId").get(cid)||[]).some(pacoteAtivo);
/* Sessão de quem tem pacote, mas sem pacote ligado. "avulsa" = a equipe escolheu cobrar à parte; pedidoSiteId = compra do site ainda sem pagamento. */
const semPacoteAg=a=>a.tipo!=="avaliacao"&&!a.pacoteId&&!a.avulsa&&!a.pedidoSiteId&&temPacoteAtivo(a.clienteId);
const agsSemPacote=()=>memo("agsSemPac",[S.ags,S.pacotes,today()],()=>{const t=today();return S.ags.filter(a=>a.data>=t&&ABERTO(a.status)&&semPacoteAg(a)).sort(byHora)});
/* Cobranças avulsas em aberto de quem tem pacote que serve: podem ter nascido por engano. */
const avulsasAConferir=()=>memo("avulConf",[S.pags,S.ags,S.pacotes],()=>S.pags.filter(p=>{if(p.status!=="pendente"||!p.agendamentoId)return false;const a=(grupo(S.ags,"id").get(p.agendamentoId)||[])[0];return!!a&&semPacoteAg(a)&&pacotesQueServem(a.clienteId,a.areas||[]).length>0}).sort((a,b)=>(a.vencimento||"").localeCompare(b.vencimento||"")));
/* Sessões avulsas feitas neste sistema que ficaram sem cobrança (a aplicadora registra, mas não cria cobrança). */
const avulsasSemCobranca=()=>memo("avulSem",[S.pags,S.ags],()=>S.ags.filter(a=>a.status==="realizado"&&a.tipo!=="avaliacao"&&!a.pacoteId&&!a.pedidoSiteId&&a.registro&&a.registro.obs!=="Sessão do sistema antigo"&&!a.semCobranca&&+(a.valor??priceOf(a.areas||[]))>0&&!grupo(S.pags,"agendamentoId").has(a.id)).sort((a,b)=>byHora(b,a)));
const cobrancaAvulsa=a=>({clienteId:a.clienteId,agendamentoId:a.id,pacoteId:"",descricao:`Sessão avulsa: ${areasTxt(a.areas)}`,valor:Number(a.valor??priceOf(a.areas||[])),vencimento:a.data,status:"pendente",forma:"",criadoEm:today()});
const podeCobrar=()=>pode("pagamentos")||pode("pacotes")||pode("financeiro");
const pagStatus=p=>p.status==="pendente"&&p.vencimento&&p.vencimento<today()?"vencido":p.status;
const funcaoOf=p=>p?.funcao||"aplicadora";
const profsAgenda=()=>S.config.profissionais.filter(p=>(funcaoOf(p)==="aplicadora"||funcaoOf(p)==="agenda")&&p.ativo!==false);
const horarios=()=>{const h=S.config.horarios||{};const o={};for(let i=0;i<7;i++)o[i]={...HORARIO_PADRAO[i],...(h[i]||{})};return o};
const permissoes=()=>{const p=S.config.permissoes||{};return{gerente:{...PERM_PADRAO.gerente,...(p.gerente||{})},vendas:{...PERM_PADRAO.vendas,...(p.vendas||{})},aplicadora:{...PERM_PADRAO.aplicadora,...(p.aplicadora||{})}}};
const membroDe=uid=>uid?S.config.profissionais.find(p=>(p.id===S.me?.membroId&&uid===S.me?.id||p.userId===uid)&&p.ativo!==false):null;
/* função efetiva de quem está vendo: dono = administração; demais pelo vínculo na Equipe */
function papelReal(){if(!S.me)return"sem";if(S.me.isOwner)return"admin";const m=membroDe(S.me.id);const f=m?funcaoOf(m):"";return["admin","gerente","vendas","aplicadora"].includes(f)?f:"sem"}
function papel(){const r=papelReal();return r==="admin"&&S.verComo?S.verComo:r}
function pode(mod){if(mod==="painel")return true;const r=papel();if(r==="admin")return true;if(r==="sem")return false;return!!permissoes()[r]?.[mod]}
const lead=id=>S.leads.find(l=>l.id===id);
const TAGS_CLI=[["intercorrencia","Intercorrência","tec"],["faltaResultado","Falta de resultado","tec"],["retida","Cliente retida","tec"],["transferencia","Transferência","tec"],["insatisfeita","Insatisfeita","tec"],["procon","Procon","tec"],["reclameAqui","Reclame Aqui","tec"],["prioridade","Prioridade no atendimento","tec"],["semPromo","Não quer promoções","tec"],["bloqueada","Bloqueada","fin"],["migradaRecorrente","Migrada do recorrente","fin"],["cancelamento","Em processo de cancelamento","fin"],["vitalicia","Cliente vitalícia","fin"]];
/* Alertas que aparecem no horário da agenda, na lista do dia e na busca rápida (como no sistema antigo). */
const inadSet=()=>memo("inadSet",[S.pags,today()],()=>{const t=today();return new Set(S.pags.filter(p=>p.status==="pendente"&&p.vencimento&&p.vencimento<t).map(p=>p.clienteId))});
/* Inadimplência no cartão recorrente (cláusulas 11.1 a 11.9): venda com N+ parcelas recorrentes vencidas fica suspensa.
   O servidor confere as mesmas regras (server/inadimplencia.js) ao notificar, rescindir e no agendamento pelo site/robô. */
function inadRegras(){const c=S.config||{};const n=(v,d,a,b)=>{const x=Number(v);return v!==""&&v!=null&&Number.isFinite(x)&&x>=a&&x<=b?x:d};return{parcelas:Math.round(n(c.inadParcelas,4,1,24)),prazoDias:Math.round(n(c.inadPrazoDias,15,1,90)),multaPct:n(c.inadMultaPct,10,0,50)}}
const ehRec=p=>(p.formaPrevista||p.forma)==="recorrente";
/* Não retroativa: só vendas cujo contrato assinado traz a cláusula de rescisão por inadimplemento. */
const temClausulaInad=v=>v?.contrato?.status==="assinado"&&/RESCIS[ÃA]O POR INADIMPLEMENTO/i.test(String(v.contrato.texto||""));
const inadVendas=()=>memo("inadVendas",[S.pags,S.vendas,S.config,today()],()=>{const t=today();const r=inadRegras();const m=new Map();
  S.pags.forEach(p=>{if(p.vendaId&&p.status==="pendente"&&p.vencimento&&p.vencimento<t&&ehRec(p)){const x=m.get(p.vendaId)||{vendaId:p.vendaId,clienteId:p.clienteId,parcelas:[],valor:0};x.parcelas.push(p);x.valor+=(+p.valor||0);m.set(p.vendaId,x)}});
  const out=new Map();m.forEach((x,id)=>{const v=venda(id);if(!v||v.status==="cancelada"||!temClausulaInad(v)||x.parcelas.length<r.parcelas)return;x.parcelas.sort((a,b)=>a.vencimento.localeCompare(b.vencimento));
    const ns=v.inadimplencia?.notificacoes||[];const u=ns[ns.length-1];const nt=u&&String(u.em).slice(0,10)>=x.parcelas[0].vencimento?u:null;
    out.set(id,{...x,clienteId:v.clienteId||x.clienteId,valor:Math.round(x.valor*100)/100,qtd:x.parcelas.length,notificacao:nt,prazoVencido:!!nt&&t>nt.prazoAte})});return out});
const vendaSuspensa=id=>id?inadVendas().get(id)||null:null;
const cliSuspensa=cid=>{for(const x of inadVendas().values())if(x.clienteId===cid)return true;return false};
const pacoteSuspenso=pid=>{const p=pid&&(grupo(S.pacotes,"id").get(pid)||[])[0];return p?.vendaId?vendaSuspensa(p.vendaId):null};
const TAG_ICONE={inad:["$","Inadimplente","bad"],susp:["S","Atendimento suspenso por inadimplência no recorrente","bad"],bloqueada:["B","Bloqueada no financeiro","bad"],cancelamento:["C","Em processo de cancelamento","bad"],procon:["P","Procon","bad"],reclameAqui:["R","Reclame Aqui","bad"],intercorrencia:["!","Histórico de intercorrência","warn"],faltaResultado:["F","Falta de resultado","warn"],insatisfeita:["☹","Insatisfeita","warn"],semPromo:["✉","Não quer promoções","info"],prioridade:["★","Prioridade no atendimento","info"],vitalicia:["V","Cliente vitalícia","info"],site:["@","Agendada pelo site","info"]};
function tagsAlerta(c,a){if(!c)return[];const out=[];if(inadSet().has(c.id))out.push("inad");if(cliSuspensa(c.id))out.push("susp");Object.keys(TAG_ICONE).forEach(k=>{if(k!=="inad"&&k!=="susp"&&k!=="site"&&(c.tags?.[k]||(k==="vitalicia"&&temVitalicio(c.id))))out.push(k)});if(a&&a.origem==="site")out.push("site");return out}
const tagIcones=(c,a)=>tagsAlerta(c,a).map(k=>{const[s,l,t]=TAG_ICONE[k];return `<i class="tg tg-${t}" title="${esc(l)}" aria-label="${esc(l)}">${s}</i>`}).join("");
const origens=()=>S.config.origens&&S.config.origens.length?S.config.origens:ORIGENS;
const campanhasMkt=()=>S.config.campanhasMkt||[];
const safeImg=v=>/^data:image\/(png|jpeg|webp);base64,/.test(String(v||""))?String(v):"";
const nomeExib=c=>c?(c.nomeSocial?`${c.nomeSocial} (${c.nome})`:c.nome):"";
const menor=c=>{const a=age(c?.nasc);return a!=null&&a<18};
const endTxt=e=>e?[e.logradouro&&`${e.logradouro}${e.numero?", "+e.numero:""}${e.complemento?" "+e.complemento:""}`,e.bairro,e.cidade&&`${e.cidade}${e.uf?"/"+e.uf:""}`,e.cep&&"CEP "+e.cep].filter(Boolean).join(" · "):"";
function lerFoto(file,max=320){return new Promise((res,rej)=>{const fr=new FileReader();fr.onload=()=>{const im=new Image();im.onload=()=>{const k=Math.min(1,max/Math.max(im.width,im.height));const cv=document.createElement("canvas");cv.width=Math.round(im.width*k);cv.height=Math.round(im.height*k);cv.getContext("2d").drawImage(im,0,0,cv.width,cv.height);res(cv.toDataURL("image/jpeg",.82))};im.onerror=rej;im.src=fr.result};fr.onerror=rej;fr.readAsDataURL(file)})}
const equipeVendas=()=>{const v=S.config.profissionais.filter(p=>p.ativo!==false&&!["aplicadora","agenda"].includes(funcaoOf(p)));return v.length?v:S.config.profissionais.filter(p=>p.ativo!==false)};
const euMembro=()=>membroDe(S.me?.id);
const agDesc=a=>a.tipo==="avaliacao"?"Avaliação":areasTxt(a.areas);
const waTo=(tel,msg)=>{let d=digits(tel);if(!d)return null;if(d.length<=11)d="55"+d;return`https://wa.me/${d}?text=${encodeURIComponent(msg)}`};
const mesAtual=()=>today().slice(0,7);
const vendasDe=per=>{const pre=per==="tudo"?"":per==="mes"?mesAtual():per;return memo("vendasDe:"+pre,[S.pacotes],()=>S.pacotes.filter(p=>p.status!=="cancelado"&&(!pre||(p.criadoEm||"").startsWith(pre))))};
const semContrato=()=>memo("semContrato",[S.vendas,S.pacotes],()=>[...S.vendas.filter(v=>v.status!=="cancelada"&&v.contrato&&v.contrato.status!=="assinado").map(v=>({act:"assinarVenda",id:v.id,clienteId:v.clienteId,nome:vendaDesc(v),criadoEm:v.data||v.criadoEm})),
  ...S.pacotes.filter(p=>!p.vendaId&&p.status!=="cancelado"&&p.contrato&&p.contrato.status!=="assinado").map(p=>({act:"assinar",id:p.id,clienteId:p.clienteId,nome:p.nome,criadoEm:p.criadoEm}))]);
const TIPO_VENDA={nova:"Nova",renovacao:"Renovação",migracao:"Migração"};
const VST={pendente:"Pendente de pagamento",faturada:"Em pagamento",quitada:"Quitada",cancelada:"Cancelada"};
const VST_PILL={pendente:"pendente",faturada:"confirmado",quitada:"realizado",cancelada:"cancelado"};
const venda=id=>(grupo(S.vendas,"id").get(id)||[]).find(v=>true);
const pacsVenda=v=>(grupo(S.pacotes,"vendaId").get(v.id)||[]).filter(p=>true);
const pagsVenda=v=>(grupo(S.pags,"vendaId").get(v.id)||[]).filter(p=>p.status!=="cancelado");
const vendaDesc=v=>(v.itens&&v.itens.length?v.itens.map(i=>i.nome):pacsVenda(v).map(p=>p.nome)).join(" + ")||"Venda";
function vendaStatus(v){if(v.status==="cancelada")return"cancelada";const ps=pagsVenda(v);const r=ps.filter(recebido).length;return!ps.length||r===ps.length?"quitada":r?"faturada":"pendente"}
function pagoPacote(p){let v=(grupo(S.pags,"pacoteId").get(p.id)||[]).filter(x=>recebido(x)).reduce((s,x)=>s+(+x.valor||0),0);if(p.vendaId){const vd=venda(p.vendaId);if(vd&&+vd.total)v+=pagsVenda(vd).filter(recebido).reduce((s,x)=>s+(+x.valor||0),0)*(+p.valor||0)/(+vd.total)}return Math.round(v*100)/100}
const qtdVendas=l=>new Set(l.map(p=>p.vendaId||p.id)).size;
function vendasLista(){return memo("vendasLista",[S.vendas,S.pacotes,S.pags,S.config.areas],vendasListaCalc)}
function vendasListaCalc(){const out=S.vendas.map(v=>({k:"v",id:v.id,imp:!!v.importado,data:v.data||v.criadoEm||"",clienteId:v.clienteId,desc:vendaDesc(v),vends:[...new Set(((v.itens&&v.itens.length)?v.itens:pacsVenda(v)).map(i=>i.vendedorId).filter(Boolean))],total:+v.total||0,st:vendaStatus(v),tipo:v.tipoVenda||"nova",contrato:v.contrato}));
  S.pacotes.filter(p=>!p.vendaId).forEach(p=>{const pg=(grupo(S.pags,"pacoteId").get(p.id)||[]).filter(x=>x.status!=="cancelado");const r=pg.filter(recebido).length;out.push({k:"p",id:p.id,data:p.criadoEm||"",clienteId:p.clienteId,desc:p.nome,vends:p.vendedorId?[p.vendedorId]:[],total:+p.valor||0,st:p.status==="cancelado"?"cancelada":!pg.length||r===pg.length?"quitada":r?"faturada":"pendente",tipo:"nova",contrato:p.contrato})});
  return out.sort((a,b)=>b.data.localeCompare(a.data))}
const contratoTextoVenda=v=>contratoTexto(v);
const semAgendamento=()=>{const t=today();return memo("semAg",[S.clientes,S.pacotes,S.ags,t],()=>S.clientes.filter(c=>(grupo(S.pacotes,"clienteId").get(c.id)||[]).some(p=>pacoteAtivo(p)&&(!p.validade||p.validade>=t))&&!(grupo(S.ags,"clienteId").get(c.id)||[]).some(a=>a.data>=t&&(ABERTO(a.status)))))};
/* avança a etapa do lead ligado à cliente; nunca volta etapa, exceto quando forçado */
async function syncLead(clienteId,etapa,nota){const l=S.leads.find(x=>x.clienteId===clienteId&&x.etapa!=="descartado"&&x.etapa!=="convertido")||(etapa==="convertido"?S.leads.find(x=>x.clienteId===clienteId&&x.etapa!=="convertido"):null);if(!l)return;
  if(ETAPA_IDX[etapa]<=ETAPA_IDX[l.etapa||"novo"]&&l.etapa!=="descartado")return;
  const hist=[...(l.historico||[]),{em:new Date().toISOString(),texto:nota||`Etapa: ${ETAPAS[ETAPA_IDX[etapa]][1]}`}];
  await patch("leads",l.id,{etapa,historico:hist,...(etapa==="convertido"?{convertidoEm:today()}:{})})}
/* garante um cadastro de cliente para o lead (usado ao agendar avaliação, orçar ou vender) */
async function clienteDoLead(l){if(l.clienteId&&cli(l.clienteId))return l.clienteId;
  const id=await save("clientes",null,{nome:l.nome,tel:l.tel||"",email:l.email||"",origem:l.origem||"",criadoEm:today(),prospect:true,leadId:l.id,obs:l.obs||""});
  if(id)await patch("leads",l.id,{clienteId:id});return id}
/* Contrato e termo de ciência no modelo do sistema antigo: os campos {x} do texto são trocados pelos dados da venda. */
const naoInf=v=>String(v??"").trim()||"Não informado.";
function endContrato(e){if(!e||!(e.logradouro||e.cidade||e.cep))return"Não informado.";return[e.logradouro&&`${e.logradouro}${e.numero?", número "+e.numero:""}${e.complemento?" "+e.complemento:""}`,e.bairro,e.cidade&&`cidade de ${e.cidade}${e.uf?" - "+e.uf:""}`,e.cep&&"CEP "+e.cep].filter(Boolean).join(", ")}
function numeroVenda(v){return String(v?.numero||v?.codigoAntigo||"").trim()}
function camposContrato(p){const isV=!!p.itens;const v=isV?(venda(p.id)||p):p;const c=cli(v.clienteId)||{};const st=S.config.site||{};
  const ps=isV?pacsVenda(v).filter(x=>x.status!=="cancelado"):[v];
  const pgs=(isV?pagsVenda(v):(grupo(S.pags,"pacoteId").get(v.id)||[])).filter(x=>x.status!=="cancelado").sort((a,b)=>(a.vencimento||"").localeCompare(b.vencimento||""));
  const qt=new Map();(isV&&v.itens.length?v.itens.map(i=>i.nome):ps.map(x=>x.nome)).forEach(n=>qt.set(n,(qt.get(n)||0)+1));
  const forma=pgs[0]?.forma||v.forma;const dataC=String(v.data||v.criadoEm||today()).slice(0,10);
  const pag=pgs.length>1?`${pgs.length} parcelas (${FORMAS[forma]||"a definir"}), a primeira de ${BRL(pgs[0].valor)} em ${fmtDate(pgs[0].vencimento)}`:pgs.length?`à vista via ${FORMAS[forma]||"a definir"} em ${fmtDate(pgs[0].vencimento)}`:"conforme combinado";
  const rp=menor(c)&&c.resp?.nome?c.resp:null;
  return{clinica:S.config.nome||"Soft Laser Clinic",numero:numeroVenda(isV?v:(v.vendaId?venda(v.vendaId):null))||"—",
    cliente:rp?`${c.nome||""}, menor de idade, neste ato representada por ${rp.nome}${rp.parentesco?" ("+rp.parentesco+")":""}`:(c.nome||""),
    cpf:rp?(rp.cpf||"não informado"):(c.cpf||"não informado"),responsavel:rp?rp.nome:"",
    nascimento:c.nasc?fmtDate(c.nasc):"Não informado.",sexo:naoInf(c.genero),endereco:endContrato(c.end),celular:naoInf(c.tel),telFixo:naoInf(c.telFixo),email:naoInf(c.email),
    razaoSocial:naoInf(st.razaoSocial),cnpj:naoInf(st.cnpj||S.config.docCnpj||S.config.nfse?.cnpj),enderecoClinica:naoInf(S.config.docEndereco||st.endereco),telefoneClinica:naoInf(S.config.docTelefone||st.telefone||st.whatsapp),
    itens:[...qt].map(([n,q])=>`• ${n} — ${q}`).join("\n")||"—",
    statusVenda:isV?(VST[vendaStatus(v)]||""):"",numParcelas:pgs.length||(+v.parcelas||1),formaPrincipal:FORMAS[forma]||"a definir",
    parcelas:pgs.map(x=>`• ${fmtDate(x.vencimento)} — ${FORMAS[x.forma]||"a definir"} — ${BRL(x.valor)}`).join("\n")||"—",
    sessoes:ps.reduce((s,x)=>s+(+x.sessoes||0),0),areas:areasTxt([...new Set(ps.flatMap(x=>x.areas||[]))]),pacote:ps.map(x=>x.nome).join("; "),
    valor:BRL(isV?v.total:v.valor),pagamento:pag,validade:fmtDate(v.validade),data:fmtDate(dataC),
    dataExtenso:parseYmd(today()).toLocaleDateString("pt-BR",{day:"numeric",month:"long",year:"numeric"})}}
const preencher=(tpl,map)=>String(tpl).replace(/\{(\w+)\}/g,(m,k)=>k in map?String(map[k]):m);
function contratoTexto(p){const ja=p?.contrato?.status==="assinado";return preencher(S.config.contratoModelo||(ja?CONTRATO_ANTERIOR:CONTRATO_PADRAO),camposContrato(p))}
function termoTexto(p){return preencher(S.config.termoModelo||TERMO_PADRAO,camposContrato(p))}
const contas=()=>S.config.contas||[];
const conta=id=>contas().find(c=>c.id===id);
const contaPadrao=forma=>{const cs=contas();return(forma==="dinheiro"?cs.find(c=>c.tipo==="caixa"):(forma==="credito"||forma==="debito"||forma==="recorrente")?cs.find(c=>c.tipo==="gateway")||cs.find(c=>c.tipo==="banco"):cs.find(c=>c.tipo==="banco"))?.id||cs[0]?.id||""};
const categorias=()=>(S.config.categoriasDespesa&&S.config.categoriasDespesa.length?S.config.categoriasDespesa:CATEGORIAS_PADRAO);
const recebido=p=>p.status==="pago"||p.status==="validado";
const despStatus=d=>d.status==="pendente"&&d.vencimento&&d.vencimento<today()?"vencido":d.status;
const sumV=a=>a.reduce((s,x)=>s+(+x.valor||0),0);
const dezena=ds=>{const d=+ds.slice(8,10);return d<=10?1:d<=20?2:3};
const mesmaDezena=(a,b)=>a&&b&&a.slice(0,7)===b.slice(0,7)&&dezena(a)===dezena(b);
const diasAtraso=v=>Math.max(0,Math.round((parseYmd(today())-parseYmd(v))/864e5));
function movimentos(contaId){const ent=S.pags.filter(p=>recebido(p)&&p.pagoEm&&(p.contaId||"")===contaId).map(p=>({data:p.pagoEm,desc:`${cli(p.clienteId)?.nome||"Cliente"} · ${p.descricao||""}${p.parcela?" ("+p.parcela+")":""}`,valor:+p.valor||0,forma:p.forma}));
  const sai=S.despesas.filter(d=>d.status==="pago"&&d.pagoEm&&(d.contaId||"")===contaId).map(d=>({data:d.pagoEm,desc:`${d.descricao}${d.fornecedor?" · "+d.fornecedor:""}`,valor:-(+d.valor||0),forma:d.forma}));
  const out=(S.receitas||[]).filter(r=>r.data&&(r.contaId||"")===contaId).map(r=>({data:r.data,desc:`${r.categoria||"Outra entrada"}: ${r.descricao||""}`,valor:+r.valor||0,forma:r.forma,receitaId:r.id}));
  return[...ent,...sai,...out].sort((a,b)=>a.data.localeCompare(b.data))}
const saldoConta=c=>(+c.saldoInicial||0)+movimentos(c.id).reduce((s,m)=>s+m.valor,0);
/* ---------- fase 4: comissões, DRE, aniversários, exclusões ---------- */
const CUSTOS=()=>S.config.custosDiretos&&S.config.custosDiretos.length?S.config.custosDiretos:CUSTOS_DIRETOS;
const fimMes=m=>`${m}-${pad(new Date(+m.slice(0,4),+m.slice(5,7),0).getDate())}`;
const noPer=(d,de,ate)=>!!d&&d.slice(0,10)>=de&&d.slice(0,10)<=ate;
const pacote=id=>(grupo(S.pacotes,"id").get(id)||[]).find(p=>true);
const valorSessao=a=>{if(a.pacoteId){const p=pacote(a.pacoteId);return p?Math.round((+p.valor||0)/(+p.sessoes||1)*100)/100:0}return +(a.valor??priceOf(a.areas||[]))||0};
const baseComissao=()=>S.config.comissaoBase==="recebido"?"recebido":"venda";
function comissaoCalc(m,de,ate){let itens;const tipo=funcaoOf(m)==="aplicadora"?"sessoes":baseComissao();
  if(tipo==="sessoes")itens=S.ags.filter(a=>a.profissionalId===m.id&&a.status==="realizado"&&a.tipo!=="avaliacao"&&noPer(a.data,de,ate)).sort(byHora).map(a=>({data:a.data,desc:`Sessão · ${cli(a.clienteId)?.nome||"Cliente"} · ${areasTxt(a.areas)}${a.pacoteId?"":" (avulsa)"}`,valor:valorSessao(a)}));
  else if(tipo==="recebido"){itens=[];S.pags.filter(p=>recebido(p)&&noPer(p.pagoEm,de,ate)).sort((a,b)=>a.pagoEm.localeCompare(b.pagoEm)).forEach(p=>{const d=`Recebido · ${cli(p.clienteId)?.nome||"Cliente"} · ${p.descricao||""}${p.parcela?" ("+p.parcela+")":""}`;
    if(p.pacoteId){if(pacote(p.pacoteId)?.vendedorId===m.id)itens.push({data:p.pagoEm,desc:d,valor:+p.valor||0,formas:[{f:p.forma||"",v:+p.valor||0}]})}
    else if(p.vendaId){const v=venda(p.vendaId);if(!v||!(+v.total))return;const mine=pacsVenda(v).filter(k=>k.vendedorId===m.id).reduce((s,k)=>s+(+k.valor||0),0);const vl=Math.round((+p.valor||0)*mine/v.total*100)/100;if(mine>0)itens.push({data:p.pagoEm,desc:d+(mine<+v.total?` · sua parte ${Math.round(mine/v.total*100)}%`:""),valor:vl,formas:[{f:p.forma||"",v:vl}]})}})}
  else itens=S.pacotes.filter(p=>p.vendedorId===m.id&&p.status!=="cancelado"&&noPer(p.criadoEm,de,ate)).sort((a,b)=>(a.criadoEm||"").localeCompare(b.criadoEm||"")).map(p=>({data:p.criadoEm,desc:`Venda · ${cli(p.clienteId)?.nome||"Cliente"} · ${p.nome}`,valor:+p.valor||0,formas:formasDoPacote(p)}));
  return aplicarPct(m,{itens,tipo})}
/* Comissão por forma de pagamento: o perfil pode ter um % para cada forma (crédito, recorrente, débito...).
   Forma sem % própria usa a faixa do perfil (ou o % fixo da pessoa). Venda com várias formas é dividida na proporção do que foi lançado em cada uma. */
const FORMAS_COM=["credito","recorrente","debito","pix","boleto","dinheiro"];
function formasDoPacote(p){const v=p.vendaId&&venda(p.vendaId);const ps=v?pagsVenda(v):(grupo(S.pags,"pacoteId").get(p.id)||[]).filter(x=>x.status!=="cancelado");const tot=sumV(ps);if(!(tot>0))return[];const val=+p.valor||0;const by={};ps.forEach(x=>{by[x.forma||""]=(by[x.forma||""]||0)+(+x.valor||0)});return Object.entries(by).map(([f,v])=>({f,v:Math.round(val*v/tot*100)/100}))}
const pctBR=x=>String(x).replace(".",",");const pctNum=x=>x===""||x==null||!isFinite(+String(x).replace(",","."))?null:+String(x).replace(",",".");
function aplicarPct(m,{itens,tipo}){const base=Math.round(sumV(itens)*100)/100;const perfil=(S.config.perfisComissao||[]).find(x=>x.id===m.perfilComissaoId);
  const padrao=perfil&&String(perfil.faixasTxt||"").trim()?pctFaixa(perfil.faixasTxt,base):(+m.comissao||0);const pf=(perfil&&perfil.pctForma)||{};
  const pctDe=f=>{const n=pctNum(pf[f]);return n==null?padrao:n};let bruto=0;const usados=new Set();
  itens.forEach(i=>{const parts=i.formas&&i.formas.length?i.formas:[{f:"",v:+i.valor||0}];let c=0;const ps=[];parts.forEach(x=>{const q=pctDe(x.f);c+=x.v*q;usados.add(q);if(!ps.includes(q))ps.push(q)});bruto+=c;i.pct=ps.map(pctBR).join(" / ");i.com=Math.round(c)/100;i.formaTxt=[...new Set(parts.map(x=>FORMAS[x.f]||(x.f?x.f:"")).filter(Boolean))].join(" + ")});
  const porForma=usados.size>1;const valor=Math.round(bruto)/100;const pct=porForma?Math.round(valor/base*10000)/100:(usados.size?[...usados][0]:padrao);
  return{itens,base,pct,valor,tipo,perfil:perfil?.nome||"",porForma}}
function pctFaixa(txt,base){const fx=String(txt||"").split("\n").map(l=>{const ns=(l.match(/\d[\d.]*(,\d+)?/g)||[]).map(x=>+x.replace(/\./g,"").replace(",","."));if(!ns.length)return null;return/acima|mais/i.test(l)||ns.length<2?{ate:null,pct:ns[ns.length-1]}:{ate:ns[0],pct:ns[ns.length-1]}}).filter(Boolean).sort((a,b)=>(a.ate??1e15)-(b.ate??1e15));for(const f of fx)if(f.ate==null||base<=f.ate)return f.pct;return fx.length?fx[fx.length-1].pct:0}
const tipoBaseTxt=(t,n)=>t==="sessoes"?`${n} sess${n===1?"ão realizada":"ões realizadas"}`:t==="recebido"?`${n} recebimento${n===1?"":"s"} de vendas`:`${n} venda${n===1?"":"s"}`;
const comissionados=()=>S.config.profissionais.filter(p=>+p.comissao>0||p.perfilComissaoId||S.comissoes.some(c=>c.membroId===p.id));
function anivEntre(de,ate){const out=[];for(let y=+de.slice(0,4);y<=+ate.slice(0,4);y++)S.clientes.forEach(c=>{if(!c.nasc||c.nasc.length<10)return;const d=`${y}-${c.nasc.slice(5,10)}`;if(d>=de&&d<=ate)out.push({c,d,idade:y-+c.nasc.slice(0,4)})});return out.sort((a,b)=>a.d.localeCompare(b.d))}
const msgAniv=c=>`Feliz aniversário, ${(c.nome||"").split(" ")[0]}! Toda a equipe da ${S.config.nome||"clínica"} deseja um dia lindo e um novo ano cheio de alegrias. Um abraço!`;
async function logExclusao(tipo,resumo,extra={}){await save("exclusoes",null,{tipo,resumo,...extra,excluidoEm:new Date().toISOString(),excluidoPor:euMembro()?.nome||(papelReal()==="admin"?"Administração":"")})}
function dreDados(mes){const meses=[2,1,0].map(i=>addMonths(mes+"-01",-i).slice(0,7));
  const rec=m=>S.pags.filter(p=>recebido(p)&&(p.pagoEm||"").startsWith(m));const dsp=m=>S.despesas.filter(x=>x.status==="pago"&&(x.pagoEm||"").startsWith(m));
  const cats=[...new Set(S.despesas.filter(x=>x.status==="pago"&&meses.some(m=>(x.pagoEm||"").startsWith(m))).map(x=>x.categoria||"Outros"))];
  const imp=cats.filter(c=>IMPOSTOS.includes(c)),cus=cats.filter(c=>!imp.includes(c)&&CUSTOS().includes(c)),ope=cats.filter(c=>!imp.includes(c)&&!cus.includes(c)).sort();
  const formas=Object.keys(FORMAS).filter(k=>meses.some(m=>rec(m).some(p=>p.forma===k)));const semForma=meses.some(m=>rec(m).some(p=>!FORMAS[p.forma]));
  const L=[];const row=(nome,f,cls)=>{const v=meses.map(f);v.push(v.reduce((s,x)=>s+x,0));L.push({nome,v,cls});return v};
  const catV=(c,m)=>sumV(dsp(m).filter(x=>(x.categoria||"Outros")===c));
  const rb=row("Receita bruta (recebido)",m=>sumV(rec(m)),"tot");
  formas.forEach(k=>row(FORMAS[k],m=>sumV(rec(m).filter(p=>p.forma===k)),"sub"));if(semForma)row("Sem forma informada",m=>sumV(rec(m).filter(p=>!FORMAS[p.forma])),"sub");
  const ti=row("(−) Impostos",m=>imp.reduce((s,c)=>s+catV(c,m),0));
  const rl=row("Receita líquida",(m,i)=>rb[i]-ti[i],"tot");
  const tc=row("(−) Custos diretos",m=>cus.reduce((s,c)=>s+catV(c,m),0));cus.forEach(c=>row(c,m=>catV(c,m),"sub"));
  const mc=row("Margem de contribuição",(m,i)=>rl[i]-tc[i],"tot");
  const to=row("(−) Despesas operacionais",m=>ope.reduce((s,c)=>s+catV(c,m),0));ope.forEach(c=>row(c,m=>catV(c,m),"sub"));
  const rs=row("Resultado do período",(m,i)=>mc[i]-to[i],"tot big");
  L.push({nome:"Margem líquida",v:rs.map((x,i)=>rl[i]?x/rl[i]*100:null),pct:true});
  row("Entradas que não são venda (aportes, empréstimos)",m=>sumV((S.receitas||[]).filter(r=>(r.data||"").startsWith(m))),"info");
  row("Faturamento por competência (vendas + avulsas)",m=>sumV(vendasDe(m))+sumV(S.pags.filter(p=>p.agendamentoId&&(p.criadoEm||"").startsWith(m))),"info");
  return{meses,linhas:L}}
/* ---------- fase 5: estoque, NPS, campanhas, notas fiscais ---------- */
const UNIDADES=["un","frasco","caixa","pacote","litro","rolo","kit"];
const CAT_PROD=["Gel e cosméticos","Descartáveis","Pós-sessão (venda ou uso)","Limpeza","Peça de equipamento","Outros"];
const prodById=id=>S.produtos.find(p=>p.id===id);
const saldoProd=id=>Math.round(S.movs.filter(m=>m.produtoId===id).reduce((s,m)=>s+(+m.qtd||0),0)*100)/100;
const prodBaixo=()=>S.produtos.filter(p=>p.ativo!==false&&p.minimo!==""&&p.minimo!=null&&saldoProd(p.id)<=+p.minimo);
const consumo30=id=>-S.movs.filter(m=>m.produtoId===id&&m.tipo==="saida"&&m.data>=addDays(today(),-30)).reduce((s,m)=>s+(+m.qtd||0),0);
const fmtQ=v=>(Math.round(v*100)/100).toLocaleString("pt-BR");
const npsClasse=n=>n>=9?"promotor":n>=7?"neutro":"detrator";
function npsCalc(list){const t=list.length;const pr=list.filter(x=>x.nota>=9).length,de=list.filter(x=>x.nota<=6).length;return{t,pr,ne:t-pr-de,de,score:t?Math.round((pr-de)/t*100):null}}
const msgNps=c=>`Olá, ${(c?.nome||"").split(" ")[0]}! Obrigada pela visita na ${S.config.nome||"clínica"}. De 0 a 10, quanto você recomendaria a nossa clínica para uma amiga? Se quiser, conte o motivo da nota. Sua opinião nos ajuda muito!`;
const SEGMENTOS=[["inativas","Inativas: sem sessão há mais de 60 dias e sem horário marcado"],["aniversario","Aniversariantes do mês"],["acabando","Pacote acabando ou concluído, sem pacote novo"],["semagenda","Com pacote ativo e sem agendamento"],["prospects","Fizeram avaliação e não compraram"],["promotoras","Promotoras no NPS (nota 9 ou 10): pedir indicação"],["todas","Todas as clientes com telefone"]];
const MSG_SEG={inativas:"Olá, {nome}! Sentimos sua falta aqui na {clinica}. Que tal agendar sua próxima sessão de depilação a laser? Temos horários esta semana.",
  aniversario:"Olá, {nome}! Neste mês de aniversário a {clinica} quer te mimar. Fale com a gente para conhecer a condição especial que preparamos para você.",
  acabando:"Olá, {nome}! Seu pacote na {clinica} está terminando. Para manter os resultados, temos condições especiais de renovação. Posso te mandar os valores?",
  semagenda:"Olá, {nome}! Você ainda tem sessões no seu pacote da {clinica}. Vamos agendar a próxima? Me diga o melhor dia e horário.",
  prospects:"Olá, {nome}! Foi um prazer receber você para a avaliação na {clinica}. Ficou alguma dúvida sobre o tratamento? Posso te enviar uma proposta?",
  promotoras:"Olá, {nome}! Ficamos muito felizes com a sua avaliação. Se tiver uma amiga que também queira se livrar da lâmina, indique a {clinica}: vamos cuidar dela com o mesmo carinho.",
  todas:"Olá, {nome}! Aqui é da {clinica}. "};
function segClientes(k){const t=today();const comTel=S.clientes.filter(c=>digits(c.tel).length>=10);let ids;
  if(k==="inativas")ids=comTel.filter(c=>{const l=(grupo(S.ags,"clienteId").get(c.id)||[]).filter(a=>a.status==="realizado"&&a.tipo!=="avaliacao").sort(byHora).pop();return l&&l.data<addDays(t,-60)&&!proxSessao(c.id)});
  else if(k==="aniversario"){const m=t.slice(5,7);ids=comTel.filter(c=>(c.nasc||"").slice(5,7)===m)}
  else if(k==="acabando")ids=comTel.filter(c=>{const ps=(grupo(S.pacotes,"clienteId").get(c.id)||[]).filter(p=>p.status!=="cancelado");return ps.length&&!ps.some(p=>saldo(p)>1)&&ps.some(p=>saldo(p)<=1)});
  else if(k==="semagenda"){const sa=new Set(semAgendamento().map(c=>c.id));ids=comTel.filter(c=>sa.has(c.id))}
  else if(k==="prospects")ids=comTel.filter(c=>!(grupo(S.pacotes,"clienteId").get(c.id)||[]).some(p=>true)&&(grupo(S.ags,"clienteId").get(c.id)||[]).some(a=>a.tipo==="avaliacao"&&a.status==="realizado"));
  else if(k==="promotoras"){const lim=addDays(t,-365);ids=comTel.filter(c=>{const l=S.nps.filter(n=>n.clienteId===c.id&&n.data>=lim).sort((a,b)=>a.data.localeCompare(b.data)).pop();return l&&l.nota>=9})}
  else ids=comTel;
  // Quem pediu para não receber promoções (etiqueta ou consentimento retirado pelo site) fica de fora (LGPD).
  ids=ids.filter(c=>!c.tags?.semPromo&&c.consentimentos?.marketing?.aceito!==false);
  return ids.sort((a,b)=>(a.nome||"").localeCompare(b.nome||"","pt-BR"))}
const msgCamp=(tpl,c)=>String(tpl||"").replace(/\{nome\}/g,(c?.nome||"").split(" ")[0]).replace(/\{clinica\}/g,S.config.nome||"clínica");
const REL=[["indicadores","Indicadores da clínica (comparado ao período anterior)"],["faturamento","Faturamento mês a mês"],["vendas","Vendas por vendedora e origem"],["comissoes","Comissões"],["agendamentos","Agendamentos"],["ocupacao","Ocupação da agenda"],["sessoes","Clientes e sessões"],["itens","Itens vendidos"],["formas","Formas de pagamento"],["aniversariantes","Aniversariantes"],["inativos","Clientes inativos"],["estoque","Estoque: entradas e saídas"],["nps","NPS: respostas"],["notas","Notas fiscais"],["vendaslista","Vendas: lista detalhada"],["tipovenda","Vendas por tipo (nova, renovação, migração)"],["canceladas","Vendas canceladas"],["pendentes","Vendas pendentes de pagamento"],["semcontrato","Vendas sem contrato assinado"],["sesvendidas","Sessões vendidas por área"],["itenscli","Itens por cliente (saldo)"],["previsao","Previsão de agendamento"],["aovivo","Site ao vivo (quem está navegando agora)"],["site","Métricas do site (visitas, carrinhos e compras)"],["leads","Leads e conversão por mídia"],["receber","Contas a receber"],["equipamento","Uso do equipamento (sessões por sala)"],["exclusoes","Histórico de exclusões"],["fechamento","Fechamento do dia (caixa por forma)"],["composicao","Composição do faturamento"],["vendashora","Vendas por dia da semana e horário"],["mesano","Faturamento: mês x ano"],["avaliacoes","Avaliações: quem agendou, quem realizou e conversão"],["interesse","Áreas de interesse x compra"],["tagscli","Clientes por alerta (tags)"]];
// Indicadores da clínica num período: a base dos números que as redes acompanham toda semana.
function indicadores(de,ate){const vs=S.pacotes.filter(p=>p.status!=="cancelado"&&noPer(p.criadoEm,de,ate));const vendas=sumV(vs);
  const avulsas=S.ags.filter(a=>a.status==="realizado"&&!a.pacoteId&&a.tipo!=="avaliacao"&&noPer(a.data,de,ate)).reduce((s,a)=>s+(+a.valor||0),0);
  const ags=S.ags.filter(a=>noPer(a.data,de,ate)&&a.tipo!=="avaliacao");const feitas=ags.filter(a=>a.status==="realizado").length,faltas=ags.filter(a=>a.status==="faltou").length,canc=ags.filter(a=>a.status==="cancelado").length;
  const aval=S.ags.filter(a=>a.tipo==="avaliacao"&&noPer(a.data,de,ate)&&(a.status==="realizado"||a.status==="compareceu"));
  const convAval=aval.filter(a=>(grupo(S.pacotes,"clienteId").get(a.clienteId)||[]).some(p=>p.status!=="cancelado"&&(p.criadoEm||"")>=a.data&&(p.criadoEm||"")<=addDays(a.data,30))).length;
  const leads=S.leads.filter(l=>noPer(l.criadoEm,de,ate));const leadsConv=leads.filter(l=>l.etapa==="convertido").length;
  const vds=S.vendas.filter(v=>v.status!=="cancelada"&&noPer(v.data||v.criadoEm,de,ate));const renov=vds.filter(v=>v.tipoVenda==="renovacao").length;
  const novas=S.clientes.filter(c=>noPer(c.criadoEm,de,ate)&&!c.prospect).length;
  const receb=S.pags.filter(p=>(p.status==="pago"||p.status==="validado")&&noPer(p.pagoEm,de,ate)).reduce((s,p)=>s+(+p.valor||0),0);
  const nps=npsCalc(S.nps.filter(n=>noPer(n.data,de,ate)));
  return{fat:vendas+avulsas,vendas,nVendas:vs.length,ticket:vs.length?vendas/vs.length:null,avulsas,receb,feitas,faltas,txFaltas:feitas+faltas?faltas/(feitas+faltas)*100:null,canc,
    aval:aval.length,txConvAval:aval.length?convAval/aval.length*100:null,leads:leads.length,txLeads:leads.length?leadsConv/leads.length*100:null,novas,txRenov:vds.length?renov/vds.length*100:null,nps:nps.t?nps.score:null,npsN:nps.t}}
function relDados(k,de,ate){let cols=[],rows=[],tot=null,nota="";const tel=c=>c?.tel||"";
  if(k==="indicadores"){const dias=Math.round((parseYmd(ate)-parseYmd(de))/864e5)+1;const pAte=addDays(de,-1),pDe=addDays(de,-dias);const A=indicadores(de,ate),P=indicadores(pDe,pAte);
    const L=[["Faturamento (vendas + sessões avulsas)","fat","$",1],["Vendas de pacotes","vendas","$",1],["Quantidade de vendas","nVendas","n",1],["Ticket médio por venda","ticket","$",1],["Recebido no caixa","receb","$",1],["Sessões realizadas","feitas","n",1],["Taxa de faltas","txFaltas","%",-1],["Cancelamentos de horário","canc","n",-1],["Avaliações realizadas","aval","n",1],["Conversão de avaliações em venda (até 30 dias)","txConvAval","%",1],["Leads novos","leads","n",1],["Leads convertidos","txLeads","%",1],["Clientes novas","novas","n",1],["Renovações entre as vendas","txRenov","%",1],["NPS (satisfação)","nps","1",1]];
    cols=[["Indicador","t"],["Período","x"],["Período anterior","x"],["Variação","t"]];
    const f=(v,ty)=>v==null?"—":ty==="$"?BRL(v):ty==="%"?(+v).toFixed(1).replace(".",",")+"%":ty==="1"?String(Math.round(v)):String(v);
    rows=L.map(([l,key,ty,bom])=>{const a=A[key],b=P[key];let vr="—";if(a!=null&&b!=null){if(ty==="%"||ty==="1"){const d=a-b;vr=d===0?"igual":`${d>0?"▲":"▼"} ${Math.abs(d).toFixed(1).replace(".",",")}${ty==="%"?" p.p.":""}`}else if(b){const d=(a-b)/b*100;vr=Math.abs(d)<.05?"igual":`${d>0?"▲":"▼"} ${Math.abs(d).toFixed(1).replace(".",",")}%`}else if(a)vr="novo"}
      const r=[l,f(a,ty),f(b,ty),vr];r.cls=vr.startsWith("▲")?(bom>0?"up":"down"):vr.startsWith("▼")?(bom>0?"down":"up"):"";return r});
    nota=`Período anterior: ${fmtDate(pDe)} a ${fmtDate(pAte)} (mesmo número de dias). Setas verdes são melhora; vermelhas, piora.`;
    return{cols,rows,tot,nota,ind:{A,P}}}
  if(k==="faturamento"){const ms=[];for(let m=de.slice(0,7);m<=ate.slice(0,7)&&ms.length<60;m=addMonths(m+"-01",1).slice(0,7))ms.push(m);
    cols=[["Mês","t"],["Vendas","n"],["Valor vendido","$"],["Sessões avulsas","$"],["Faturamento","$"],["Recebido","$"],["Despesas pagas","$"],["Resultado de caixa","$"]];
    rows=ms.map(m=>{const v=vendasDe(m);v.n=qtdVendas(v);const av=sumV(S.pags.filter(p=>p.agendamentoId&&(p.criadoEm||"").startsWith(m)));const rc=sumV(S.pags.filter(p=>recebido(p)&&(p.pagoEm||"").startsWith(m)));const dp=sumV(S.despesas.filter(x=>x.status==="pago"&&(x.pagoEm||"").startsWith(m)));return[`${monthName(m)}/${m.slice(0,4)}`,v.n,sumV(v),av,sumV(v)+av,rc,dp,rc-dp]});
    nota="Considera os meses inteiros entre as datas escolhidas.";}
  else if(k==="vendas"){const vs=S.pacotes.filter(p=>p.status!=="cancelado"&&noPer(p.criadoEm,de,ate));const T=sumV(vs);
    const grp=(lab,kf)=>{const g={};vs.forEach(p=>{const x=kf(p);(g[x]=g[x]||[]).push(p)});return Object.entries(g).sort((a,b)=>sumV(b[1])-sumV(a[1])).map(([x,ps])=>[lab,x,ps.length,sumV(ps),sumV(ps)/ps.length,T?sumV(ps)/T*100:0])};
    cols=[["Agrupado por","t"],["Nome","t"],["Vendas","n"],["Valor","$"],["Ticket médio","$"],["% do valor","%"]];
    rows=[...grp("Vendedora",p=>prof(p.vendedorId)?.nome||"Sem vendedora"),...grp("Origem",p=>cli(p.clienteId)?.origem||"Sem origem")];
    nota=`${vs.length} venda${vs.length===1?"":"s"} no período, total de ${BRL(T)}. Origem é o “como conheceu” do cadastro da cliente.`;}
  else if(k==="comissoes"){cols=[["Pessoa","t"],["Função","t"],["Base","t"],["Valor base","$"],["%","n"],["Comissão","$"]];
    rows=comissionados().map(m=>{const r=comissaoCalc(m,de,ate);return[m.nome,FUNCOES[funcaoOf(m)],tipoBaseTxt(r.tipo,r.itens.length),r.base,r.pct,r.valor]});
    tot=[null,null,null,rows.reduce((s,r)=>s+r[3],0),null,rows.reduce((s,r)=>s+r[5],0)];
    nota=`Cálculo pelo período escolhido. Vendas: sobre o ${baseComissao()==="recebido"?"valor recebido":"valor vendido"}. Aplicadoras: sobre as sessões realizadas.`;}
  else if(k==="agendamentos"){const as=S.ags.filter(a=>noPer(a.data,de,ate)).sort(byHora);
    cols=[["Data","d"],["Hora","t"],["Cliente","t"],["Tipo","t"],["Áreas","t"],["Profissional","t"],["Status","t"],["Cancelado por / motivo","t"]];
    rows=as.map(a=>[a.data,a.hora,cli(a.clienteId)?.nome||"Cliente removida",a.tipo==="avaliacao"?"Avaliação":a.pacoteId?"Sessão de pacote":"Sessão avulsa",areasTxt(a.areas),quemAtendeu(a)||"—",ST_AG[a.status]||a.status,a.cancelamento?`${a.cancelamento.quem==="clinica"?"Clínica":"Cliente"}: ${a.cancelamento.motivo||""}`:""]);
    const ct=s=>as.filter(a=>a.status===s).length;nota=`${ct("realizado")} realizados, ${ct("faltou")} faltas, ${ct("cancelado")} cancelados, ${ct("agendado")+ct("confirmado")+ct("compareceu")+ct("andamento")} em aberto.`;}
  else if(k==="ocupacao"){const ps=S.config.profissionais.filter(p=>funcaoOf(p)==="aplicadora"&&(p.ativo!==false||S.ags.some(a=>a.profissionalId===p.id&&noPer(a.data,de,ate))));const H=horarios();const dias=[];for(let d=de;d<=ate&&dias.length<400;d=addDays(d,1))dias.push(d);
    cols=[["Aplicadora","t"],["Horas disponíveis","1"],["Horas agendadas","1"],["Ocupação","%"],["Realizadas","n"],["Faltas","n"],["Cancelados","n"]];
    rows=ps.map(p=>{let disp=0;dias.forEach(d=>{intervalos(d,p.id).forEach(([a0,z0])=>{let m=z0-a0;blqDoDia(d,p.id).forEach(b=>{const[a,z]=blqFaixa(b);m-=Math.max(0,Math.min(z,z0)-Math.max(a,a0))});disp+=Math.max(0,m)})});
      const ag=S.ags.filter(a=>a.profissionalId===p.id&&noPer(a.data,de,ate));const min=ag.filter(a=>a.status!=="cancelado").reduce((s,a)=>s+(+a.duracao||30),0);
      return[p.nome,disp/60,min/60,disp?min/disp*100:0,ag.filter(a=>a.status==="realizado").length,ag.filter(a=>a.status==="faltou").length,ag.filter(a=>a.status==="cancelado").length]});
    nota="Horas disponíveis: horário de atendimento menos bloqueios e folgas. Agendadas: tudo que não foi cancelado, inclusive faltas.";}
  else if(k==="sessoes"){const t=today();cols=[["Cliente","t"],["Sessões no período","n"],["Realizadas no total","n"],["Sessões restantes","n"],["Última sessão","d"],["Dias sem agendar","n"],["Próxima","d"],["Valor por sessão","$"],["Valor a realizar","$"],["Telefone","t"]];
    rows=S.clientes.map(c=>{const re=(grupo(S.ags,"clienteId").get(c.id)||[]).filter(a=>a.status==="realizado"&&a.tipo!=="avaliacao").sort(byHora);const ativos=(grupo(S.pacotes,"clienteId").get(c.id)||[]).filter(p=>pacoteAtivo(p));const sal=ativos.reduce((s,p)=>s+saldo(p),0);const nx=proxSessao(c.id);
      const ses=ativos.reduce((s,p)=>s+(totalSes(p)||0),0),val=sumV(ativos);const vu=ses?val/ses:0;const ult=re.length?re[re.length-1].data:"";
      return{c,r:[c.nome,re.filter(a=>noPer(a.data,de,ate)).length,re.length,sal,ult,ult&&!nx?Math.round((parseYmd(t)-parseYmd(ult))/864e5):null,nx?nx.data:"",vu,Math.round(vu*sal*100)/100,tel(c)]}}).filter(x=>x.r[1]||x.r[3]).sort((a,b)=>(a.c.nome||"").localeCompare(b.c.nome||"","pt-BR")).map(x=>x.r);
    tot=[null,rows.reduce((s,x)=>s+x[1],0),rows.reduce((s,x)=>s+x[2],0),rows.reduce((s,x)=>s+x[3],0),null,null,null,null,rows.reduce((s,x)=>s+x[8],0),null];
    nota="Clientes com sessão no período ou com sessões restantes em pacote ativo. Dias sem agendar: desde a última sessão, para quem não tem próxima marcada. Valor por sessão: valor dos pacotes ativos dividido pelas sessões; o valor a realizar é o que ainda falta entregar.";}
  else if(k==="itens"){const vs=S.pacotes.filter(p=>p.status!=="cancelado"&&noPer(p.criadoEm,de,ate));const pk={},ar={};
    vs.forEach(p=>{const nm=(S.config.pacotesModelo||[]).find(m=>m.id===p.modeloId)?.nome||p.nome||"Pacote";const x=pk[nm]=pk[nm]||[0,0,0];x[0]++;x[1]+=+p.sessoes||0;x[2]+=+p.valor||0;
      const as=p.areas||[];as.forEach(id=>{const n=area(id)?.nome||"Área removida";const y=ar[n]=ar[n]||[0,0,0];y[0]++;y[1]+=+p.sessoes||0;y[2]+=(+p.valor||0)/as.length})});
    S.ags.filter(a=>a.status==="realizado"&&!a.pacoteId&&a.tipo!=="avaliacao"&&noPer(a.data,de,ate)).forEach(a=>{const as=a.areas||[];as.forEach(id=>{const n=area(id)?.nome||"Área removida";const y=ar[n]=ar[n]||[0,0,0];y[0]++;y[1]++;y[2]+=valorSessao(a)/as.length})});
    cols=[["Tipo","t"],["Item","t"],["Quantidade","n"],["Sessões","n"],["Valor","$"]];
    rows=[...Object.entries(pk).sort((a,b)=>b[1][2]-a[1][2]).map(([n,v])=>["Pacote",n,...v]),...Object.entries(ar).sort((a,b)=>b[1][2]-a[1][2]).map(([n,v])=>["Área",n,...v])];
    nota="Áreas somam pacotes vendidos e sessões avulsas realizadas. O valor do pacote é dividido igualmente entre as áreas.";}
  else if(k==="formas"){const t=today();cols=[["Forma","t"],["Recebimentos","n"],["Recebido","$"],["A vencer no período","$"],["Vencido no período","$"]];
    const all=[...Object.keys(FORMAS),""];rows=all.map(f=>{const ok=p=>(p.forma||"")===f;const rc=S.pags.filter(p=>ok(p)&&recebido(p)&&noPer(p.pagoEm,de,ate));const pe=S.pags.filter(p=>ok(p)&&p.status==="pendente"&&noPer(p.vencimento,de,ate));
      return[FORMAS[f]||"A definir",rc.length,sumV(rc),sumV(pe.filter(p=>p.vencimento>=t)),sumV(pe.filter(p=>p.vencimento<t))]}).filter(r=>r[1]||r[3]||r[4]);
    tot=[null,rows.reduce((s,r)=>s+r[1],0),rows.reduce((s,r)=>s+r[2],0),rows.reduce((s,r)=>s+r[3],0),rows.reduce((s,r)=>s+r[4],0)];}
  else if(k==="aniversariantes"){cols=[["Aniversário","d"],["Cliente","t"],["Idade","n"],["Telefone","t"]];
    rows=anivEntre(de,ate).map(({c,d,idade})=>{const r=[d,c.nome,idade,tel(c)];r.wa=waTo(c.tel,msgAniv(c));return r});nota="Pela data de nascimento do cadastro.";}
  else if(k==="inativos"){const t=today();const lim=addDays(ate,-60);cols=[["Cliente","t"],["Última sessão","d"],["Dias sem vir","n"],["Sessões restantes","n"],["Telefone","t"]];
    rows=S.clientes.map(c=>{const last=(grupo(S.ags,"clienteId").get(c.id)||[]).filter(a=>a.status==="realizado"&&a.tipo!=="avaliacao").sort(byHora).pop();return{c,last}}).filter(({c,last})=>last&&last.data<lim&&!proxSessao(c.id)).sort((a,b)=>a.last.data.localeCompare(b.last.data))
      .map(({c,last})=>{const sal=(grupo(S.pacotes,"clienteId").get(c.id)||[]).filter(p=>pacoteAtivo(p)).reduce((s,p)=>s+saldoN(p),0);const r=[c.nome,last.data,Math.round((parseYmd(t)-parseYmd(last.data))/864e5),sal,tel(c)];r.wa=waTo(c.tel,`Olá, ${(c.nome||"").split(" ")[0]}! Sentimos sua falta aqui na ${S.config.nome||"clínica"}. ${sal?`Você ainda tem ${sal} sess${sal===1?"ão":"ões"} no seu pacote. `:""}Vamos agendar a próxima?`);return r});
    nota="Sem sessão realizada há mais de 60 dias (contando até a data final) e sem horário marcado. O período inicial não se aplica.";}
  else if(k==="vendaslista"||k==="canceladas"||k==="pendentes"||k==="semcontrato"){let l=vendasLista().filter(r=>noPer(r.data,de,ate));if(k==="canceladas")l=l.filter(r=>r.st==="cancelada");else if(k==="pendentes")l=l.filter(r=>r.st==="pendente"||r.st==="faturada");else if(k==="semcontrato")l=l.filter(r=>r.st!=="cancelada"&&r.contrato&&r.contrato.status!=="assinado");else l=l.filter(r=>r.st!=="cancelada");
    const ab=r=>r.k==="v"?sumV(pagsVenda(venda(r.id)).filter(p=>p.status==="pendente")):sumV((grupo(S.pags,"pacoteId").get(r.id)||[]).filter(p=>p.status==="pendente"));
    cols=[["Data","d"],["Cliente","t"],["Itens","t"],["Tipo","t"],["Vendedora","t"],["Total","$"],["Em aberto","$"],["Status","t"],...(k==="canceladas"?[["Motivo","t"]]:[]),["Telefone","t"]];
    rows=l.map(r=>[r.data,cli(r.clienteId)?.nome||"",r.desc,TIPO_VENDA[r.tipo]||"",r.vends.map(i=>prof(i)?.nome).filter(Boolean).join(", "),r.total,ab(r),VST[r.st],...(k==="canceladas"?[venda(r.id)?.motivoCancel||""]:[]),tel(cli(r.clienteId))]);
    tot=[null,null,null,null,null,rows.reduce((s,x)=>s+x[5],0),rows.reduce((s,x)=>s+x[6],0),null,...(k==="canceladas"?[null]:[]),null];nota=`${rows.length} venda${rows.length===1?"":"s"} pela data da venda.`}
  else if(k==="tipovenda"){const l=vendasLista().filter(r=>r.st!=="cancelada"&&noPer(r.data,de,ate));const T=l.reduce((s,r)=>s+r.total,0);cols=[["Tipo","t"],["Vendas","n"],["Valor","$"],["Ticket médio","$"],["% do valor","%"]];
    rows=Object.entries(TIPO_VENDA).map(([k2,lab])=>{const x=l.filter(r=>r.tipo===k2);const v=x.reduce((s,r)=>s+r.total,0);return[lab,x.length,v,x.length?v/x.length:0,T?v/T*100:0]});tot=[null,l.length,T,l.length?T/l.length:0,100];nota="Vendas antigas, lançadas antes do campo tipo, contam como Nova."}
  else if(k==="sesvendidas"){const ps=S.pacotes.filter(p=>p.status!=="cancelado"&&noPer(p.criadoEm,de,ate));const g={};ps.forEach(p=>{const ar=p.areas||[];const share=(+p.valor||0)/(ar.length||1);ar.forEach(a=>{const n=area(a)?.nome||"Área removida";g[n]=g[n]||[0,0,0];g[n][0]+=+p.sessoes||0;g[n][1]+=share;g[n][2]++})});
    cols=[["Área","t"],["Pacotes","n"],["Sessões vendidas","n"],["Valor (rateado)","$"]];rows=Object.entries(g).sort((a,b)=>b[1][0]-a[1][0]).map(([n,v])=>[n,v[2],v[0],v[1]]);tot=[null,rows.reduce((s,x)=>s+x[1],0),rows.reduce((s,x)=>s+x[2],0),rows.reduce((s,x)=>s+x[3],0)];nota="Pacote com várias áreas tem o valor dividido igualmente entre elas."}
  else if(k==="itenscli"){const ps=S.pacotes.filter(p=>p.status!=="cancelado"&&noPer(p.criadoEm,de,ate)).sort((a,b)=>(cli(a.clienteId)?.nome||"").localeCompare(cli(b.clienteId)?.nome||"","pt-BR"));
    cols=[["Cliente","t"],["Item","t"],["Compra","d"],["Sessões","n"],["Feitas","n"],["Saldo","n"],["Agendadas","n"],["Validade","d"],["Valor","$"]];rows=ps.map(p=>[cli(p.clienteId)?.nome||"",p.nome+(p.vitalicio?" (vitalício)":""),p.criadoEm,totalSes(p),realizadas(p),saldoN(p),reservadas(p),p.validade||"",+p.valor||0]);tot=[null,null,null,rows.reduce((s,x)=>s+x[3],0),rows.reduce((s,x)=>s+x[4],0),rows.reduce((s,x)=>s+x[5],0),rows.reduce((s,x)=>s+x[6],0),null,rows.reduce((s,x)=>s+x[8],0)]}
  else if(k==="previsao"){const iv=+S.config.intervaloSessoes||30;const ps=S.pacotes.filter(pacoteAtivo);rows=[];ps.forEach(p=>{const fut=(grupo(S.ags,"pacoteId").get(p.id)||[]).filter(a=>a.data>=today()&&ABERTO(a.status)).sort(byHora)[0];const ult=(grupo(S.ags,"pacoteId").get(p.id)||[]).filter(a=>a.status==="realizado").sort(byHora).pop();const prev=ult?addDays(ult.data,iv):(p.criadoEm||today());if(!fut&&!noPer(prev<today()?today():prev,de,ate)&&!(prev<de))return;if(fut)return;const c=cli(p.clienteId);rows.push([c?.nome||"",p.nome,ult?.data||"",prev,saldo(p),prev<today()?"Atrasada":"No prazo",tel(c)])});
    rows.sort((a,b)=>String(a[3]).localeCompare(String(b[3])));cols=[["Cliente","t"],["Pacote","t"],["Última sessão","d"],["Próxima prevista","d"],["Saldo","n"],["Situação","t"],["Telefone","t"]];nota=`Pacotes ativos sem sessão marcada. Próxima prevista = última sessão + ${iv} dias (ajuste em Configurações, Financeiro). Atrasadas aparecem sempre.`}
  else if(k==="site"){const ch=de+"|"+ate;S.mxSite=S.mxSite||{};const M=S.mxSite[ch];
    if(!M&&!S._mxCarr?.[ch]){(S._mxCarr=S._mxCarr||{})[ch]=true;SL.api("GET","/api/metricas-site?de="+de+"&ate="+ate).then(r=>{S.mxSite[ch]=r;render()}).catch(e=>{S.mxSite[ch]={erro:e.userMessage||"Não foi possível carregar as métricas",dias:[],origens:[],totais:{}};render()})}
    const NO={instagram:"Instagram",facebook:"Facebook",google:"Google (busca)",google_ads:"Google Ads",direto:"Direto (digitou o endereço ou link sem origem)",outros:"Outros sites"};
    cols=[["Dia","d"],["Acessos ao site","n"],["Adicionaram ao carrinho","n"],["Iniciaram a compra","n"],["Pediram ajuda no WhatsApp","n"],["Pedidos criados","n"],["Pagos","n"],["Expirados","n"],["Valor pago","$"]];
    if(!M){nota="Carregando as métricas…"}else if(M.erro){nota=M.erro}else{
      rows=M.dias.map(d=>[d.dia,d.acesso,d.carrinho,d.checkout,d.ajuda||0,d.pedidos,d.pagos,d.expirados,d.valorPago]);const T=M.totais;tot=[null,T.acesso,T.carrinho,T.checkout,T.ajuda||0,T.criados,T.pagos,T.expirados,T.valorPago];
      nota="Acessos, carrinhos e compras iniciadas são contados pelo site sem guardar nenhum dado pessoal (sem IP e sem cookie), então incluem quem recusou os cookies. É uma contagem de acessos, não de pessoas. Pedidos, pagos e expirados vêm dos pedidos do CRM."+(M.origens.length?" Origem dos acessos: "+M.origens.filter(o=>o.acesso).map(o=>(NO[o.origem]||o.origem)+" "+o.acesso).join("; ")+".":"")}}
  else if(k==="leads"){const ls=S.leads.filter(l=>noPer(l.criadoEm,de,ate));const g={};ls.forEach(l=>{const o=l.origem||"Sem mídia";g[o]=g[o]||[0,0,0,0];g[o][0]++;if(["agendado","confirmado","compareceu","convertido"].includes(l.etapa))g[o][1]++;if(l.etapa==="convertido")g[o][2]++;if(l.etapa==="descartado")g[o][3]++});
    cols=[["Mídia","t"],["Leads","n"],["Chegaram à avaliação","n"],["Convertidos","n"],["Descartados","n"],["Conversão","%"]];rows=Object.entries(g).sort((a,b)=>b[1][0]-a[1][0]).map(([o,v])=>[o,v[0],v[1],v[2],v[3],v[0]?v[2]/v[0]*100:0]);const T=rows.reduce((a,x)=>a.map((y,i)=>i&&i<5?y+x[i]:y),[null,0,0,0,0]);tot=[...T,T[1]?T[3]/T[1]*100:0];nota="Leads cadastrados no período, pela etapa em que estão hoje."}
  else if(k==="equipamento"){const ag=S.ags.filter(a=>a.status==="realizado"&&a.tipo!=="avaliacao"&&noPer(a.data,de,ate));const g={};ag.forEach(a=>{const sl=S.config.salas.find(x=>x.id===a.salaId);const kk=sl?`${sl.nome}${sl.equipamento?" · "+sl.equipamento:""}`:"Sem sala";g[kk]=g[kk]||[0,0,0,0];g[kk][0]++;g[kk][1]+=+a.duracao||0;g[kk][2]+=(a.areas||[]).length;g[kk][3]+=((a.registro&&a.registro.params)||[]).reduce((s,x)=>s+(parseInt(String(x.disparos||"").replace(/\D/g,""),10)||0),0)});
    cols=[["Sala / equipamento","t"],["Sessões","n"],["Áreas tratadas","n"],["Horas de uso","n"],["Disparos registrados","n"]];rows=Object.entries(g).sort((a,b)=>b[1][0]-a[1][0]).map(([n,v])=>[n,v[0],v[2],Math.round(v[1]/6)/10,v[3]]);tot=[null,rows.reduce((a,x)=>a+x[1],0),rows.reduce((a,x)=>a+x[2],0),Math.round(rows.reduce((a,x)=>a+x[3],0)*10)/10,rows.reduce((a,x)=>a+x[4],0)];nota="Sessões realizadas no período, pela sala do agendamento. O equipamento é o cadastrado em cada sala (Configurações, Clínica e salas). Disparos: soma do que as aplicadoras anotaram na ficha técnica de cada sessão, útil para conferir com o contador do laser."}
  else if(k==="receber"){const l=S.pags.filter(p=>p.status!=="cancelado"&&noPer(p.vencimento,de,ate)).sort((a,b)=>(a.vencimento||"").localeCompare(b.vencimento||""));cols=[["Vencimento","d"],["Cliente","t"],["Descrição","t"],["Forma","t"],["Valor","$"],["Status","t"],["Pago em","d"]];
    rows=l.map(p=>[p.vencimento,cli(p.clienteId)?.nome||"",`${p.descricao||""}${p.parcela?" ("+p.parcela+")":""}`,FORMAS[p.forma]||"",+p.valor||0,pagStatus(p)==="vencido"?"Vencido":ST_PG[p.status]||"",p.pagoEm||""]);tot=[null,null,null,null,rows.reduce((s,x)=>s+x[4],0),null,null];nota="Pela data de vencimento."}
  else if(k==="exclusoes"){cols=[["Excluído em","t"],["Por","t"],["O que","t"],["Registro","t"],["Quem pediu","t"],["Motivo","t"]];
    rows=S.exclusoes.filter(x=>noPer(x.excluidoEm?.slice(0,10)&&ymd(new Date(x.excluidoEm)),de,ate)).sort((a,b)=>(b.excluidoEm||"").localeCompare(a.excluidoEm||"")).map(x=>[new Date(x.excluidoEm).toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short"}),x.excluidoPor||"—",{agendamento:"Agendamento",despesa:"Despesa",pagamento:"Cobrança"}[x.tipo]||x.tipo,x.resumo||"",x.quem==="clinica"?"Clínica":x.quem==="cliente"?"Cliente":"",[x.motivo,x.obs].filter(Boolean).join(" · ")]);
    nota="Registra agendamentos, cobranças e despesas excluídos a partir desta versão.";}
  else if(k==="estoque"){cols=[["Produto","t"],["Unidade","t"],["Entradas","1"],["Saídas","1"],["Ajustes","1"],["Saldo atual","1"],["Custo das entradas","$"]];
    rows=[...S.produtos].sort((a,b)=>(a.nome||"").localeCompare(b.nome||"","pt-BR")).map(p=>{const ms=S.movs.filter(m=>m.produtoId===p.id&&noPer(m.data,de,ate));const sq=t=>ms.filter(m=>m.tipo===t).reduce((s,m)=>s+(+m.qtd||0),0);
      return[p.nome,p.unidade||"un",sq("entrada"),-sq("saida"),sq("ajuste"),saldoProd(p.id),ms.filter(m=>m.tipo==="entrada").reduce((s,m)=>s+(+m.qtd||0)*(+m.custo||0),0)]}).filter(r=>r[2]||r[3]||r[4]||r[5]);
    tot=[null,null,null,null,null,null,rows.reduce((s,r)=>s+r[6],0)];}
  else if(k==="nps"){const ns=S.nps.filter(n=>noPer(n.data,de,ate)).sort((a,b)=>b.data.localeCompare(a.data));const r=npsCalc(ns);
    cols=[["Data","d"],["Cliente","t"],["Nota","n"],["Classificação","t"],["Aplicadora","t"],["Comentário","t"]];
    rows=ns.map(n=>[n.data,cli(n.clienteId)?.nome||"Cliente removida",n.nota,{promotor:"Promotora",neutro:"Neutra",detrator:"Detratora"}[npsClasse(n.nota)],prof(n.profissionalId)?.nome||"—",n.comentario||""]);
    nota=r.t?`NPS ${r.score} com ${r.t} respostas: ${r.pr} promotoras, ${r.ne} neutras, ${r.de} detratoras.`:"";}
  else if(k==="fechamento"){const g={};const add=(f,i,v)=>{const kk=FORMAS[f]||"Sem forma";g[kk]=g[kk]||[0,0,0,0];g[kk][i]+=v;if(i===0)g[kk][3]++};
    S.pags.filter(p=>recebido(p)&&noPer(p.pagoEm,de,ate)).forEach(p=>add(p.forma,0,+(p.valorRecebidoGateway||p.valor)||0));
    (S.receitas||[]).filter(r=>noPer(r.data,de,ate)).forEach(r=>add(r.forma,1,+r.valor||0));
    S.despesas.filter(x=>x.status==="pago"&&noPer(x.pagoEm,de,ate)).forEach(x=>add(x.forma,2,+x.valor||0));
    cols=[["Forma","t"],["Recebimentos","n"],["Recebido de clientes","$"],["Outras entradas","$"],["Saídas (despesas)","$"],["Saldo","$"]];
    rows=Object.entries(g).sort((a,b)=>(b[1][0]+b[1][1])-(a[1][0]+a[1][1])).map(([n,v])=>[n,v[3],v[0],v[1],v[2],v[0]+v[1]-v[2]]);
    tot=[null,...[1,2,3,4,5].map(i=>rows.reduce((s,x)=>s+x[i],0))];
    const vds=vendasLista().filter(r=>r.st!=="cancelada"&&noPer(r.data,de,ate));const ses=S.ags.filter(a=>a.status==="realizado"&&a.tipo!=="avaliacao"&&noPer(a.data,de,ate)).length;
    nota=`${de===ate?"Dia "+fmtDate(de):"De "+fmtDate(de)+" a "+fmtDate(ate)}: ${vds.length} venda${vds.length===1?"":"s"} (${BRL(vds.reduce((s,r)=>s+r.total,0))}) e ${ses} sess${ses===1?"ão realizada":"ões realizadas"}. Escolha o mesmo dia em De e Até para o fechamento diário.`}
  else if(k==="composicao"){const l=vendasLista().filter(r=>r.st!=="cancelada"&&noPer(r.data,de,ate));const g={};l.forEach(r=>{const kk="Vendas: "+(TIPO_VENDA[r.tipo]||"Nova");g[kk]=g[kk]||[0,0];g[kk][0]++;g[kk][1]+=r.total});
    const av=S.ags.filter(a=>a.status==="realizado"&&!a.pacoteId&&a.tipo!=="avaliacao"&&noPer(a.data,de,ate));if(av.length)g["Sessões avulsas"]=[av.length,av.reduce((s,a)=>s+(+a.valor||0),0)];
    const T=Object.values(g).reduce((s,v)=>s+v[1],0);cols=[["Componente","t"],["Quantidade","n"],["Valor","$"],["% do faturamento","%"],["Ticket médio","$"]];
    rows=Object.entries(g).map(([n,v])=>[n,v[0],v[1],T?v[1]/T*100:0,v[0]?v[1]/v[0]:0]);tot=[null,rows.reduce((s,x)=>s+x[1],0),T,100,null];
    const fp={};l.forEach(r=>{const v=venda(r.id);const f=v?FORMAS[v.forma]||"—":"Pacote avulso";fp[f]=(fp[f]||0)+r.total});
    nota="Faturamento pela data da venda, separado por tipo. Na forma combinada na venda: "+Object.entries(fp).sort((a,b)=>b[1]-a[1]).map(([f,v])=>`${f} ${BRL(v)}`).join(" · ")}
  else if(k==="vendashora"){const l=vendasLista().filter(r=>r.st!=="cancelada"&&noPer(r.data,de,ate));const T=l.reduce((s,r)=>s+r.total,0);const dw=[0,1,2,3,4,5,6].map(()=>[0,0]);const hr={};let semHora=0;
    l.forEach(r=>{const d=parseYmd(r.data.slice(0,10)).getDay();dw[d][0]++;dw[d][1]+=r.total;const v=venda(r.id);const ts=v?.criadoTs||(String(v?.criadoEm||"").includes("T")?v.criadoEm:"");if(ts){const h=new Date(ts).getHours();hr[h]=hr[h]||[0,0];hr[h][0]++;hr[h][1]+=r.total}else semHora++});
    cols=[["Quando","t"],["Vendas","n"],["Valor","$"],["% do valor","%"]];
    rows=[...[1,2,3,4,5,6,0].map(d=>[DIAS[d],dw[d][0],dw[d][1],T?dw[d][1]/T*100:0]),...Object.keys(hr).map(Number).sort((a,b)=>a-b).map(h=>[`${String(h).padStart(2,"0")}h às ${String(h+1).padStart(2,"0")}h`,hr[h][0],hr[h][1],T?hr[h][1]/T*100:0])];
    nota=`Primeiro os dias da semana, depois as faixas de horário.${semHora?` ${semHora} venda${semHora===1?"":"s"} sem horário registrado (antigas ou importadas) entram só nos dias da semana.`:""}`}
  else if(k==="mesano"){const y0=+de.slice(0,4),y1=+ate.slice(0,4);const anos=[];for(let y=Math.max(y0,y1-5);y<=y1;y++)anos.push(y);
    const fm=m=>sumV(vendasDe(m))+sumV(S.pags.filter(p=>p.agendamentoId&&(p.criadoEm||"").startsWith(m)));
    cols=[["Mês","t"],...anos.map(y=>[String(y),"$"]),...(anos.length>1?[[`${anos[anos.length-1]} x ${anos[anos.length-2]}`,"t"]]:[])];
    rows=Array.from({length:12},(_,i)=>{const mm=String(i+1).padStart(2,"0");const v=anos.map(y=>fm(`${y}-${mm}`));const r=[monthName(`${anos[0]}-${mm}`),...v];if(anos.length>1){const a=v[v.length-1],b=v[v.length-2];r.push(b?`${a>=b?"+":""}${((a-b)/b*100).toFixed(1).replace(".",",")}%`:"—")}return r});
    tot=[null,...anos.map((_,j)=>rows.reduce((s,x)=>s+x[j+1],0)),...(anos.length>1?[null]:[])];nota="Faturamento por competência (vendas + sessões avulsas), comparando os mesmos meses de cada ano entre as datas escolhidas (até 6 anos)."}
  else if(k==="avaliacoes"){const av=S.ags.filter(a=>a.tipo==="avaliacao"&&noPer(a.data,de,ate));const fechou=a=>(grupo(S.pacotes,"clienteId").get(a.clienteId)||[]).filter(p=>p.status!=="cancelado"&&(p.criadoEm||"")>=a.data&&(p.criadoEm||"")<=addDays(a.data,30));
    const comp=a=>a.status==="realizado"||a.status==="compareceu";const g={};
    const add=(papel,nome,a)=>{const kk=papel+"|"+nome;g[kk]=g[kk]||{papel,nome,n:0,c:0,f:0,v:0};const x=g[kk];x.n++;if(comp(a)){x.c++;const ps=fechou(a);if(ps.length){x.f++;x.v+=sumV(ps)}}};
    av.forEach(a=>{add("Agendou",a.agendadoPorNome||(a.origem==="site"?"Site":"Não registrado"),a);add("Realizou",prof(a.profissionalId)?.nome||"Sem profissional",a)});
    cols=[["Quem","t"],["Papel","t"],["Avaliações","n"],["Compareceram","n"],["Fecharam (até 30 dias)","n"],["Conversão","%"],["Valor fechado","$"]];
    rows=Object.values(g).sort((a,b)=>a.papel.localeCompare(b.papel)||b.n-a.n).map(x=>[x.nome,x.papel,x.n,x.c,x.f,x.c?x.f/x.c*100:0,x.v]);
    const tc=av.filter(comp),tf=tc.filter(a=>fechou(a).length);nota=`${av.length} avaliações no período, ${tc.length} compareceram, ${tf.length} fecharam (${tc.length?(tf.length/tc.length*100).toFixed(1).replace(".",","):"0"}%). Conversão = fecharam ÷ compareceram. Quem agendou só é registrado nos agendamentos feitos a partir desta versão.`}
  else if(k==="interesse"){const av=S.ags.filter(a=>a.tipo==="avaliacao"&&noPer(a.data,de,ate)&&(a.status==="realizado"||a.status==="compareceu"));const g={};
    av.forEach(a=>{const comprou=new Set((grupo(S.pacotes,"clienteId").get(a.clienteId)||[]).filter(p=>p.status!=="cancelado"&&(p.criadoEm||"")>=a.data&&(p.criadoEm||"")<=addDays(a.data,30)).flatMap(p=>p.areas||[]));
      const ints=(a.areas||[]).length?a.areas:[];ints.forEach(id=>{const n=area(id)?.nome||"Área removida";g[n]=g[n]||[0,0,0];g[n][0]++;if(comprou.has(id))g[n][1]++});
      comprou.forEach(id=>{if(!ints.includes(id)){const n=area(id)?.nome||"Área removida";g[n]=g[n]||[0,0,0];g[n][2]++}})});
    cols=[["Área","t"],["Interesse na avaliação","n"],["Comprou a área","n"],["Conversão do interesse","%"],["Comprou sem ter marcado interesse","n"]];
    rows=Object.entries(g).sort((a,b)=>b[1][0]-a[1][0]).map(([n,v])=>[n,v[0],v[1],v[0]?v[1]/v[0]*100:0,v[2]]);tot=[null,rows.reduce((s,x)=>s+x[1],0),rows.reduce((s,x)=>s+x[2],0),null,rows.reduce((s,x)=>s+x[4],0)];
    nota="Avaliações realizadas no período. Interesse = áreas marcadas no agendamento da avaliação; compra = pacotes com a área em até 30 dias depois."}
  else if(k==="tagscli"){const ks=[...TAGS_CLI.map(t=>[t[0],t[1]]),["inad","Inadimplente"]];const inad=inadSet();
    cols=[["Cliente","t"],["Alertas","t"],["Sessões restantes","n"],["Última sessão","d"],["Telefone","t"]];
    const sel=S.clientes.filter(c=>!c.anonimizadaEm&&(inad.has(c.id)||ks.some(([kk])=>c.tags?.[kk])));
    rows=sel.map(c=>{const re=(grupo(S.ags,"clienteId").get(c.id)||[]).filter(a=>a.status==="realizado"&&a.tipo!=="avaliacao").sort(byHora);return[c.nome,ks.filter(([kk])=>kk==="inad"?inad.has(c.id):c.tags?.[kk]).map(x=>x[1]).join(", "),(grupo(S.pacotes,"clienteId").get(c.id)||[]).filter(pacoteAtivo).reduce((s,p)=>s+saldo(p),0),re.length?re[re.length-1].data:"",tel(c)]}).sort((a,b)=>a[0].localeCompare(b[0],"pt-BR"));
    const cont=ks.map(([kk,l])=>[l,kk==="inad"?sel.filter(c=>inad.has(c.id)).length:sel.filter(c=>c.tags?.[kk]).length]).filter(x=>x[1]);
    nota=(cont.length?cont.map(([l,n])=>`${l}: ${n}`).join(" · "):"Nenhuma cliente com alerta.")+". Não depende das datas: mostra a situação atual."}
  else if(k==="notas"){const ps=S.pags.filter(p=>recebido(p)&&noPer(p.pagoEm,de,ate)).sort((a,b)=>a.pagoEm.localeCompare(b.pagoEm));
    cols=[["Recebido em","d"],["Cliente","t"],["CPF","t"],["E-mail","t"],["Descrição","t"],["Forma","t"],["Valor","$"],["NF número","t"],["NF data","d"]];
    rows=ps.map(p=>{const c=cli(p.clienteId);return[p.pagoEm,c?.nome||"Cliente removida",c?.cpf||"",c?.email||"",`${p.descricao||""}${p.parcela?" ("+p.parcela+")":""}`,FORMAS[p.forma]||"—",+p.valor||0,p.nf?.numero||"",p.nf?.data||""]});
    tot=[null,null,null,null,null,null,rows.reduce((s,r)=>s+r[6],0),null,null];nota=`${ps.filter(p=>!p.nf).length} recebimento(s) sem nota registrada no período.`;}
  return{cols,rows,tot,nota}}
function csvCell(v,t){if(v==null)return"";if(t==="$"||t==="1"||t==="%")v=(Math.round(+v*100)/100).toFixed(2).replace(".",",");else if(t==="d")v=v?fmtDate(v):"";v=String(v);return/[;"\n\r]/.test(v)?`"${v.replace(/"/g,'""')}"`:v}
async function baixarCSV(nome,cols,rows,tot){if(!S.dl)return;
  const lines=[cols.map(c=>csvCell(c[0],"t")),...rows.map(r=>r.map((v,i)=>csvCell(v,cols[i][1]))),...(tot?[tot.map((v,i)=>i===0?"Total":csvCell(v,cols[i][1]))]:[])].map(l=>l.join(";"));
  const filename=nome.normalize("NFD").replace(/[̀-ͯ]/g,"").replace(/[^\w.-]+/g,"-").replace(/-+/g,"-")+".csv";
  try{await S.dl.save({filename,data:"﻿"+lines.join("\r\n")});toast("Planilha pronta")}
  catch(e){const c=e?.code;if(c==="declined")return;if(c==="rate_limited"){toast("Aguarde um instante e tente de novo");return}
    if(c==="host_unavailable"){toast("Abra o app no navegador do computador para baixar arquivos");return}
    if(["bad_request","transform_error","too_large","rejected_extension","extension_not_enabled"].includes(c)){toast("Não foi possível gerar o arquivo");return}
    S.dl=null;render();toast("Download indisponível nesta visualização")}}
const VIEW_MOD={avisos:"painel",equipe:"rh",painel:"painel",missoes:"painel",conversas:"comercial",comercial:"comercial",financeiro:"financeiro",agenda:"agenda",clientes:"clientes",pacotes:"pacotes",pagamentos:"pagamentos",relacionamento:"relacionamento",estoque:"estoque",relatorios:"relatorios",config:"config"};
function blqDoDia(date,profId){return S.bloqueios.filter(b=>(b.semanal?(b.data<=date&&(!b.dataFim||b.dataFim>=date)&&parseYmd(b.data).getDay()===parseYmd(date).getDay()):(b.data<=date&&(b.dataFim||b.data)>=date))&&(!b.profissionalId||(profId!==undefined&&b.profissionalId===profId)))}
function blqFaixa(b){return b.diaInteiro?[0,24*60]:[toMin(b.horaIni),toMin(b.horaFim)]}
function intervalos(date,profId){const dw=parseYmd(date).getDay();const m=profId?prof(profId):null;const src=m?.horarioProprio&&m.horarios?m.horarios:horarios();const h={...HORARIO_PADRAO[dw],...HORARIO_VAZIO,...(src[dw]||{})};if(!h.aberto)return[];
  const a=toMin(h.ini),z=toMin(h.fim);if(z<=a)return[];const pa=h.pausaIni?toMin(h.pausaIni):0,pz=h.pausaFim?toMin(h.pausaFim):0;return pa>a&&pz<z&&pz>pa?[[a,pa],[pz,z]]:[[a,z]]}
function avisosHorario(date,hora,dur,profId){const out=[];if(!date||!hora)return out;const s=toMin(hora),e=s+(Number(dur)||30);const iv=intervalos(date,profId);const pm=profId&&prof(profId)?.horarioProprio?prof(profId):null;
  if(!iv.length)out.push(`${pm?esc(pm.nome)+" não atende":"A clínica não atende"} ${DIAS[parseYmd(date).getDay()].toLowerCase()}.`);
  else if(!iv.some(([a,z])=>s>=a&&e<=z))out.push(`Fora do horário de atendimento${pm?" de "+pm.nome:""} (${iv.map(([a,z])=>fromMin(a)+" às "+fromMin(z)).join(" e ")}).`);
  blqDoDia(date,profId||"").forEach(b=>{const[a,z]=blqFaixa(b);if(a<e&&z>s)out.push(`Horário bloqueado: ${b.motivo||"bloqueio"}${b.profissionalId?` (${prof(b.profissionalId)?.nome||"profissional"})`:" (clínica toda)"}.`)});return out}
function alertas(c){if(!c)return[];const a=c.anamnese||{};const out=ANAMNESE.filter(x=>a[x.k]).map(x=>({s:x.s,l:x.l}));if(c._contra&&!c.anamnese)out.push({s:"contra",l:"Contraindicação registrada na anamnese"});
  if(!c.termoData)out.push({s:"atencao",l:"Termo de consentimento não assinado"});
  if(!c.anamneseData)out.push({s:"atencao",l:"Anamnese não preenchida"});return out}
function proxSessao(cid){const t=today();return (grupo(S.ags,"clienteId").get(cid)||[]).filter(a=>a.data>=t&&(ABERTO(a.status))).sort(byHora)[0]}
function conflitos(ag){const s=toMin(ag.hora),e=s+(Number(ag.duracao)||30);
  return (grupo(S.ags,"data").get(ag.data)||[]).filter(o=>o.id!==ag.id&&o.status!=="cancelado"&&o.status!=="faltou"&&
    ((ag.profissionalId&&o.profissionalId===ag.profissionalId)||(ag.salaId&&o.salaId===ag.salaId))&&
    toMin(o.hora)<e&&toMin(o.hora)+(Number(o.duracao)||30)>s)}
function livres(date,profId,dur){const out=[];const st=PASSO_AG;const busy=(grupo(S.ags,"data").get(date)||[]).filter(o=>o.profissionalId===profId&&o.status!=="cancelado"&&o.status!=="faltou").map(o=>[toMin(o.hora),toMin(o.hora)+(Number(o.duracao)||30)]);
  blqDoDia(date,profId).forEach(b=>busy.push(blqFaixa(b)));const agora=date===today()?new Date().getHours()*60+new Date().getMinutes():-1;
  intervalos(date,profId).forEach(([a,z])=>{for(let m=Math.ceil(a/st)*st;m+dur<=z;m+=st){if(m<agora)continue;if(!busy.some(([x,y])=>x<m+dur&&y>m))out.push(m)}});
  // De 5 em 5 minutos: mostra as horas cheias e meias e o primeiro horário logo depois de cada atendimento.
  return out.filter((m,i)=>m%30===0||out[i-1]!==m-st)}
function buscaHorModal(){const profs=profsAgenda();const clis=[...S.clientes].sort((a,b)=>(a.nome||"").localeCompare(b.nome||"","pt-BR"));
  openModal({title:"Buscar horário livre",wide:true,submit:"Buscar",consulta:true,
    body:`<div class="fgrid">${fld("bh_c","Cliente (opcional)",`<select id="bh_c" name="cli"><option value="">—</option>${clis.map(c=>opt(c.id,c.nome,false)).join("")}</select>`)}${fld("bh_p","Agenda",`<select id="bh_p" name="prof"><option value="">Todas</option>${profs.map(p=>opt(p.id,p.nome,false)).join("")}</select>`)}</div>
      <div class="fgrid">${fld("bh_d","A partir de",`<input type="date" id="bh_d" name="de" value="${esc(today())}">`)}${fld("bh_m","Duração (min)",`<input type="number" id="bh_m" name="dur" min="5" step="5" value="30">`)}${fld("bh_t","Período",`<select id="bh_t" name="per">${opt("","Qualquer horário",true)}${opt("m","Manhã (até 12h)",false)}${opt("t","Tarde (12h às 18h)",false)}${opt("n","Noite (após 18h)",false)}</select>`)}</div>
      <p style="margin:0;color:var(--muted);font-size:.82rem">Escolha a cliente para usar a duração das áreas do pacote dela.</p><div id="bh_res"></div>`,
    onOpen:form=>{form.cli.addEventListener("change",()=>{const p=(grupo(S.pacotes,"clienteId").get(form.cli.value)||[]).find(x=>pacoteAtivo(x));if(p)form.dur.value=durOf(p.areas||[])})},
    onSubmit:(fd,form)=>{const dur=Math.max(15,+fd.get("dur")||30),per=fd.get("per"),pf=fd.get("prof");const ok=m=>!per||(per==="m"&&m<720)||(per==="t"&&m>=720&&m<1080)||(per==="n"&&m>=1080);
      let html="",d=fd.get("de")||today(),dias=0;for(let i=0;i<45&&dias<6;i++,d=addDays(d,1)){const ps=(pf?profs.filter(p=>p.id===pf):profs.filter(p=>!p.soAvaliacao));const ch=[];ps.forEach(p=>livres(d,p.id,dur).filter(ok).forEach(m=>ch.push([m,p])));if(!ch.length)continue;dias++;ch.sort((a,b)=>a[0]-b[0]);
        html+=`<div class="slot-day"><h3>${esc(fmtDateLong(d))}</h3><div class="slots">${ch.slice(0,24).map(([m,p])=>`<button type="button" class="btn sm" data-act="pickHor" data-date="${d}" data-hora="${fromMin(m)}" data-prof="${esc(p.id)}" data-cli="${esc(fd.get("cli")||"")}">${fromMin(m)}${ps.length>1?" · "+esc(p.nome):""}</button>`).join("")}${ch.length>24?`<span style="color:var(--muted);align-self:center">+${ch.length-24}</span>`:""}</div></div>`}
      $("#bh_res").innerHTML=html||`<div class="empty">Nenhum horário livre nas próximas semanas com esses filtros.</div>`;return false}})}
function agCliModal(){const clis=[...S.clientes].sort((a,b)=>(a.nome||"").localeCompare(b.nome||"","pt-BR"));
  openModal({title:"Agenda da cliente",wide:true,submit:"Fechar",consulta:true,
    body:`${fld("ac_c","Cliente",`<select id="ac_c" name="cli"><option value="">Escolha…</option>${clis.map(c=>opt(c.id,c.nome,false)).join("")}</select>`)}<div id="ac_res"></div>`,
    onOpen:form=>{const go=()=>{const id=form.cli.value;if(!id){$("#ac_res").innerHTML="";return}const l=(grupo(S.ags,"clienteId").get(id)||[]).filter(a=>true).sort((a,b)=>(b.data+b.hora).localeCompare(a.data+a.hora));const fut=l.filter(a=>a.data>=today()&&ABERTO(a.status)).reverse(),pas=l.filter(a=>!(a.data>=today()&&ABERTO(a.status)));
      const row=a=>`<tr class="click" data-act="openAg" data-id="${esc(a.id)}"><td>${fmtDate(a.data)} ${esc(a.hora)}</td><td>${a.tipo==="avaliacao"?"Avaliação":esc((a.areas||[]).map(i=>area(i)?.nome).filter(Boolean).join(", ")||"—")}</td><td>${esc(quemAtendeu(a)||"—")}</td><td><span class="pill ${esc(a.status)}">${esc(ST_AG[a.status]||a.status)}</span></td></tr>`;
      $("#ac_res").innerHTML=`<h3 style="margin:14px 0 6px">Próximos (${fut.length})</h3>${fut.length?`<div class="tbl-wrap"><table><tbody>${fut.map(row).join("")}</tbody></table></div>`:`<div class="empty">Nada agendado.</div>`}<h3 style="margin:14px 0 6px">Histórico (${pas.length})</h3>${pas.length?`<div class="tbl-wrap"><table><tbody>${pas.slice(0,40).map(row).join("")}</tbody></table></div>`:`<div class="empty">Sem histórico.</div>`}<div class="row" style="margin-top:12px"><button type="button" class="btn" data-act="openCli" data-id="${esc(id)}">Abrir ficha</button><button type="button" class="btn primary" data-act="multiAg" data-cli="${esc(id)}">Agendar</button></div>`};form.cli.addEventListener("change",go)},
    onSubmit:()=>{}})}
function multiAgModal(pre={}){if(needSetup())return;const clis=[...S.clientes].sort((a,b)=>(a.nome||"").localeCompare(b.nome||"","pt-BR"));const profs=profsAgenda();
  openModal({title:"Agendar vários pacotes",wide:true,submit:"Agendar",
    body:`<div class="fgrid">${fld("ma_c","Cliente *",`<select id="ma_c" name="cli" required><option value="">Escolha…</option>${clis.map(c=>opt(c.id,c.nome,c.id===pre.cli)).join("")}</select>`)}${fld("ma_d","Data",`<input type="date" id="ma_d" name="data" required value="${esc(pre.date||S.agDate||today())}">`)}${fld("ma_h","Início",`<input type="time" id="ma_h" name="hora" required step="300" value="${esc(pre.hora||"09:00")}">`)}</div>
      <div class="fgrid">${fld("ma_p","Agenda",`<select id="ma_p" name="prof">${profs.map(p=>opt(p.id,p.nome,p.id===(pre.prof||S.agProf))).join("")}</select>`)}${fld("ma_s","Sala",`<select id="ma_s" name="sala">${S.config.salas.map(x=>opt(x.id,x.nome,x.id===pre.sala)).join("")}</select>`)}</div>
      <div class="fsec"><h3>Pacotes com saldo</h3><div id="ma_l"></div></div><div id="ma_w"></div>`,
    onOpen:form=>{const go=()=>{const id=form.cli.value;const ps=(grupo(S.pacotes,"clienteId").get(id)||[]).filter(p=>pacoteAtivo(p));
      $("#ma_l").innerHTML=!id?`<div class="empty">Escolha a cliente.</div>`:ps.length?ps.map(p=>{const fut=(grupo(S.ags,"pacoteId").get(p.id)||[]).some(a=>a.data>=today()&&ABERTO(a.status));const sem=saldo(p)-reservadas(p)<=0;return `<label class="chk-row"><input type="checkbox" name="pk" value="${esc(p.id)}" ${!fut&&!sem?"checked":""}><span><b>${esc(p.nome||(p.areas||[]).map(i=>area(i)?.nome).join(", "))}</b> · ${saldo(p)} restante${saldo(p)===1?"":"s"} · ${durOf(p.areas||[])} min${fut?` <span class="pill atencao">já agendado</span>`:""}${sem?` <span class="pill vencido">sem saldo livre</span>`:""}</span></label>`}).join(""):`<div class="empty">Esta cliente não tem pacote com saldo.</div>`};form.cli.addEventListener("change",go);go()},
    onSubmit:async fd=>{const ids=fd.getAll("pk");if(!ids.length){toast("Marque pelo menos um pacote");return false}
      {const susp=ids.map(id=>(grupo(S.pacotes,"id").get(id)||[])[0]).filter(p=>p&&pacoteSuspenso(p.id));if(susp.length){$("#ma_w").innerHTML=`<div class="note bad">Contrato suspenso por inadimplência no recorrente: ${esc(susp.map(p=>p.nome).join(", "))}. Desmarque ou use o agendamento normal (a gerência pode liberar exceção).</div>`;return false}}
      {const semS=ids.map(id=>(grupo(S.pacotes,"id").get(id)||[])[0]).filter(p=>p&&!p.vitalicio&&saldo(p)-reservadas(p)<=0);if(semS.length){$("#ma_w").innerHTML=`<div class="note bad">Sem sessões disponíveis em: ${esc(semS.map(p=>p.nome).join(", "))}. Desmarque ${semS.length>1?"esses pacotes":"esse pacote"} ou use o agendamento normal (a gerência pode liberar exceção).</div>`;return false}}
      let cur=toMin(fd.get("hora"));const list=[];
      for(const id of ids){const p=(grupo(S.pacotes,"id").get(id)||[]).find(x=>true);const dur=durOf(p.areas||[]);list.push({tipo:"sessao",clienteId:fd.get("cli"),pacoteId:id,data:fd.get("data"),hora:fromMin(cur),duracao:dur,status:"agendado",profissionalId:fd.get("prof")||"",salaId:fd.get("sala")||"",areas:[...(p.areas||[])],obs:"",valor:null,criadoEm:new Date().toISOString()});cur+=dur}
      const cf=list.flatMap(a=>conflitos(a));if(cf.length){$("#ma_w").innerHTML=`<div class="note bad">Conflito com ${cf.length} agendamento${cf.length>1?"s":""} nesse horário. Escolha outro início ou outra agenda.</div>`;return false}
      const av=list.flatMap(a=>avisosHorario(a.data,a.hora,a.duracao,a.profissionalId));if(av.length&&!$("#ma_w").dataset.ok){$("#ma_w").dataset.ok="1";$("#ma_w").innerHTML=`<div class="note warn">${esc(av[0])} Clique em Agendar de novo para confirmar.</div>`;return false}
      for(const a of list)await save("agendamentos",null,a);toast(`${list.length} sessõe${list.length>1?"s":""} agendada${list.length>1?"s":""}`.replace("sessõe agendada","sessão agendada"))}})}
function horProfModal(i){const d=S.cfgDraft;const p=d.profissionais[i];const H=p.horarios||clone(horarios());
  openModal({title:`Horário de ${p.nome||"agenda"}`,wide:true,submit:"Aplicar",
    body:`<label style="display:flex;gap:8px;align-items:center;margin-bottom:8px"><input type="checkbox" name="proprio" ${p.horarioProprio?"checked":""}> Usar horário próprio (senão segue o horário da clínica)</label>
      ${DIAS.map((dn,k)=>`<div class="hr-row"><b>${dn}</b><label style="display:flex;gap:6px;align-items:center"><input type="checkbox" name="ab_${k}" ${H[k]?.aberto?"checked":""}> Atende</label><input type="time" name="ini_${k}" value="${esc(H[k]?.ini||"09:00")}" step="300" aria-label="Início"><input type="time" name="fim_${k}" value="${esc(H[k]?.fim||"18:00")}" step="300" aria-label="Fim"><input type="time" name="pi_${k}" value="${esc(H[k]?.pausaIni||"")}" step="300" aria-label="Pausa de"><input type="time" name="pf_${k}" value="${esc(H[k]?.pausaFim||"")}" step="300" aria-label="Pausa até"></div>`).join("")}
      <p style="margin:6px 0 0;color:var(--muted);font-size:.82rem">Depois de aplicar, clique em Salvar alterações nas configurações.</p>`,
    onSubmit:fd=>{p.horarioProprio=fd.get("proprio")==="on";p.horarios=DIAS.map((_,k)=>({aberto:fd.get("ab_"+k)==="on",ini:fd.get("ini_"+k)||"09:00",fim:fd.get("fim_"+k)||"18:00",pausaIni:fd.get("pi_"+k)||"",pausaFim:fd.get("pf_"+k)||""}));render()}})}
function dadosProfModal(i){const p=S.cfgDraft.profissionais[i];const x=p.dados||{};
  openModal({title:`Dados de ${p.nome||"colaborador"}`,wide:true,submit:"Aplicar",
    body:`<div class="fgrid">${fld("dp_cpf","CPF",`<input type="text" id="dp_cpf" name="cpf" value="${esc(x.cpf||"")}">`)}${fld("dp_rg","RG",`<input type="text" id="dp_rg" name="rg" value="${esc(x.rg||"")}">`)}${fld("dp_n","Nascimento",`<input type="date" id="dp_n" name="nasc" value="${esc(x.nasc||"")}">`)}</div>
      <div class="fgrid">${fld("dp_t","Telefone",`<input type="tel" id="dp_t" name="tel" value="${esc(x.tel||"")}">`)}${fld("dp_e","E-mail pessoal",`<input type="email" id="dp_e" name="email" value="${esc(x.email||"")}">`)}${fld("dp_a","Admissão",`<input type="date" id="dp_a" name="admissao" value="${esc(x.admissao||"")}">`)}</div>
      <div class="fgrid">${fld("dp_end","Endereço",`<input type="text" id="dp_end" name="endereco" value="${esc(x.endereco||"")}">`)}${fld("dp_px","Chave Pix (comissão)",`<input type="text" id="dp_px" name="pix" value="${esc(x.pix||"")}">`)}</div>
      <p style="margin:0;color:var(--muted);font-size:.82rem">Depois de aplicar, clique em Salvar alterações nas configurações.</p>`,
    onSubmit:fd=>{p.dados={};["cpf","rg","nasc","tel","email","admissao","endereco","pix"].forEach(k=>p.dados[k]=String(fd.get(k)||"").trim());render()}})}
/* ---------- clientes: CSV ---------- */
function cliCsvRows(list){return list.map(c=>[c.nome,c.nomeSocial||"",c.tel||"",c.telFixo||"",c.email||"",c.cpf||"",c.rg||"",c.nasc?fmtDate(c.nasc):"",c.genero||"",c.fototipo||"",c.origem||"",c.campanha||"",c.end?.cep||"",c.end?.logradouro||"",c.end?.numero||"",c.end?.bairro||"",c.end?.cidade||"",c.end?.uf||"",TAGS_CLI.filter(([k])=>c.tags?.[k]).map(t=>t[1]).join(", "),c.criadoEm?fmtDate(c.criadoEm):"",ultVenda(c.id)?fmtDate(ultVenda(c.id)):""])}
const CLI_CSV_COLS=[["Nome","t"],["Nome social","t"],["Celular","t"],["Telefone fixo","t"],["E-mail","t"],["CPF","t"],["RG","t"],["Nascimento","t"],["Gênero","t"],["Fototipo","t"],["Mídia","t"],["Campanha","t"],["CEP","t"],["Logradouro","t"],["Número","t"],["Bairro","t"],["Cidade","t"],["UF","t"],["Tags","t"],["Cliente desde","t"],["Última venda","t"]];
const ultVenda=id=>(grupo(S.pacotes,"clienteId").get(id)||[]).filter(p=>p.status!=="cancelado").map(p=>p.data||String(p.criadoEm||"").slice(0,10)).filter(Boolean).sort().pop()||"";
function parseCSV(txt){txt=txt.replace(/^﻿/,"");const first=txt.split(/\r?\n/)[0]||"";const sep=(first.match(/;/g)||[]).length>=(first.match(/,/g)||[]).length?";":",";const rows=[];let row=[],cell="",q=false;
  for(let i=0;i<txt.length;i++){const ch=txt[i];if(q){if(ch==='"'){if(txt[i+1]==='"'){cell+='"';i++}else q=false}else cell+=ch}else if(ch==='"')q=true;else if(ch===sep){row.push(cell);cell=""}else if(ch==="\n"||ch==="\r"){if(ch==="\r"&&txt[i+1]==="\n")i++;row.push(cell);rows.push(row);row=[];cell=""}else cell+=ch}
  if(cell||row.length){row.push(cell);rows.push(row)}return rows.filter(r=>r.some(x=>String(x).trim()))}
const normH=h=>String(h||"").normalize("NFD").replace(/[̀-ͯ]/g,"").toLowerCase().replace(/[^a-z]/g,"");
const IMP_MAP={nome:["nome","nomecompleto","cliente"],nomeSocial:["nomesocial"],tel:["celular","telefone","whatsapp","fone","telefonecelular"],telFixo:["telefonefixo","fixo"],email:["email"],cpf:["cpf","documento"],rg:["rg"],nasc:["nascimento","datanascimento","datadenascimento","aniversario"],genero:["genero","sexo"],origem:["midia","origem","comoconheceu"],cep:["cep"],logradouro:["logradouro","endereco","rua"],numero:["numero"],bairro:["bairro"],cidade:["cidade"],uf:["uf","estado"]};
const dataBR=v=>{v=String(v||"").trim();let m=v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);if(m)return`${m[3]}-${pad(+m[2])}-${pad(+m[1])}`;m=v.match(/^(\d{4})-(\d{2})-(\d{2})/);return m?m[0]:""};
function importCliModal(){let rows=null;
  openModal({title:"Importar clientes (CSV)",wide:true,submit:"Importar",
    body:`<p style="margin:0 0 10px;color:var(--muted)">Use uma planilha salva como CSV, com uma linha de cabeçalho. Colunas reconhecidas: Nome, Celular, E-mail, CPF, Nascimento, Mídia, CEP, Endereço, Bairro, Cidade, UF, RG, Gênero. Clientes com o mesmo CPF ou celular já cadastrados são ignorados.</p>
      <input type="file" id="imp_f" accept=".csv,text/csv"><div id="imp_r" style="margin-top:12px"></div>`,
    onOpen:()=>{$("#imp_f").addEventListener("change",async e=>{const f=e.target.files[0];if(!f)return;const txt=await f.text();const all=parseCSV(txt);if(all.length<2){$("#imp_r").innerHTML=`<div class="note bad">Arquivo vazio ou sem linhas de dados.</div>`;rows=null;return}
      const hd=all[0].map(normH);const idx={};Object.entries(IMP_MAP).forEach(([k,al])=>{const i=hd.findIndex(h=>al.includes(h));if(i>=0)idx[k]=i});
      if(idx.nome==null){$("#imp_r").innerHTML=`<div class="note bad">Não achei a coluna Nome no cabeçalho.</div>`;rows=null;return}
      rows=all.slice(1).map(r=>{const g=k=>idx[k]!=null?String(r[idx[k]]||"").trim():"";return{nome:g("nome"),nomeSocial:g("nomeSocial"),tel:g("tel"),telFixo:g("telFixo"),email:g("email"),cpf:g("cpf"),rg:g("rg"),nasc:dataBR(g("nasc")),genero:g("genero"),origem:g("origem"),end:{cep:g("cep"),logradouro:g("logradouro"),numero:g("numero"),bairro:g("bairro"),cidade:g("cidade"),uf:g("uf").toUpperCase().slice(0,2)}}}).filter(r=>r.nome);
      const dup=r=>S.clientes.some(c=>(digits(r.cpf).length===11&&digits(c.cpf)===digits(r.cpf))||(digits(r.tel).length>=10&&digits(c.tel)===digits(r.tel)));rows.forEach(r=>r._dup=dup(r));
      $("#imp_r").innerHTML=`<div class="note info">${rows.length} linha${rows.length===1?"":"s"} com nome · <b>${rows.filter(r=>!r._dup).length}</b> nova${rows.filter(r=>!r._dup).length===1?"":"s"} · ${rows.filter(r=>r._dup).length} já cadastrada${rows.filter(r=>r._dup).length===1?"":"s"}. Colunas usadas: ${Object.keys(idx).join(", ")}.</div>
        <div class="tbl-wrap" style="margin-top:8px;max-height:240px;overflow:auto"><table><thead><tr><th>Nome</th><th>Celular</th><th>CPF</th><th>Nascimento</th><th></th></tr></thead><tbody>${rows.slice(0,50).map(r=>`<tr><td>${esc(r.nome)}</td><td>${esc(r.tel)}</td><td>${esc(r.cpf)}</td><td>${fmtDate(r.nasc)}</td><td>${r._dup?`<span class="pill">já existe</span>`:""}</td></tr>`).join("")}</tbody></table></div>`})},
    onSubmit:async()=>{if(!rows){toast("Escolha o arquivo CSV");return false}const nv=rows.filter(r=>!r._dup);let k=0;for(const r of nv){const d={...r};delete d._dup;d.criadoEm=today();d.importado=true;if(await save("clientes",null,d))k++}toast(`${k} cliente${k===1?"":"s"} importada${k===1?"":"s"}`)}})}
/* Conversa da cliente, sem mensagem pronta. No computador vai direto para o WhatsApp Web, sempre na mesma aba. */
const naMao=/Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
function waConversa(c){const tel=c&&menor(c)&&digits(c.resp?.tel)?c.resp.tel:c?.tel;let d=digits(tel);if(d.length<10)return"";if(d.length<=11)d="55"+d;return naMao?`https://wa.me/${d}`:`https://web.whatsapp.com/send?phone=${d}`}
const waIcone=c=>{const u=waConversa(c);return u?`<a class="wa-ico" href="${u}" target="whatsapp" data-act="semAcao" title="Abrir a conversa no WhatsApp" aria-label="Abrir a conversa de ${esc(c.nome)} no WhatsApp"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 3a9 9 0 0 0-7.8 13.5L3 21l4.6-1.2A9 9 0 1 0 12 3Z"/><path d="M8 12h.01M12 12h.01M16 12h.01" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/></svg></a>`:""};
function waLink(c,ag){let d=digits(c?.tel);if(!d)return null;if(d.length<=11)d="55"+d;
  const nome=(c.nome||"").split(" ")[0];let msg=`Olá, ${nome}!`;
  if(ag)msg+=` Passando para lembrar da sua sessão de depilação a laser na ${S.config.nome||"clínica"} em ${fmtDate(ag.data)} às ${ag.hora}. Lembre de raspar a área 24h antes, evitar sol e não usar cremes no dia. Pode confirmar?`;
  return`https://wa.me/${d}?text=${encodeURIComponent(msg)}`}

/* ---------- banco ---------- */
async function save(col,id,data){if(S.readOnly){toast("Você só tem acesso de leitura");return false}
  try{const ref=id?S.db.collection(col).doc(id):S.db.collection(col).doc();await ref.set(data);return ref.id}
  catch(e){toast(e?.userMessage||"Não foi possível salvar. Tente de novo.");return false}}
async function patch(col,id,data){if(S.readOnly){toast("Você só tem acesso de leitura");return false}
  try{await S.db.collection(col).doc(id).update(data);return true}catch(e){toast(e?.userMessage||"Não foi possível salvar. Tente de novo.");return false}}
async function del(col,id){try{await S.db.collection(col).doc(id).delete();return true}catch(e){toast(e?.userMessage||"Não foi possível apagar.");return false}}

function subscribe(){
  const timer=setTimeout(()=>{S.slow=true;render()},10000);
  const done=()=>{if(S.configLoaded&&Object.values(S.loaded).every(Boolean)){clearTimeout(timer);S.slow=false}};
  S.db.doc("config/clinica").onSnapshot(s=>{if(s.exists){const d=clone(s.data());S.config={nome:"Soft Laser",profissionais:[],salas:[],areas:[],pacotesModelo:[],...d}}
    if(!s.metadata.fromCache)S.configLoaded=true;done();render()},err);
  [["clientes","clientes"],["agendamentos","ags"],["pacotes","pacotes"],["pagamentos","pags"],["bloqueios","bloqueios"],["solicitacoes","solicitacoes"],["leads","leads"],["orcamentos","orcs"],["despesas","despesas"],["fechamentos","fechamentos"],["comissoes","comissoes"],["fornecedores","fornecedores"],["exclusoes","exclusoes"],["produtos","produtos"],["movEstoque","movs"],["nps","nps"],["campanhas","campanhas"],["vendas","vendas"],["espera","espera"],["fotos","fotos"],["creditos","creditos"],["arquivos","arquivos"],["prontuario","prontuario"],["receitas","receitas"],["comunicados","comunicados"],["comunicadosLidos","comLidos"],["missoes","missoes"],["rotinas","rotinas"],["procedimentos","procedimentos"],["conciliacao","conciliacao"],["conversas","conversas"],["pedidosDireitos","pedDir"],["rhFichas","rhFichas"],["rhConfig","rhConfig"],["rhAusencias","rhAus"],["rhCertificados","rhCert"],["rhExames","rhExames"],["rhAvaliacoes","rhAval"],["rhJornada","rhJor"],["rhDocs","rhDocs"],["rhClima","rhClima"],["rhVagas","rhVagas"],["rhCandidatos","rhCand"],["contabConfig","contabCfg"],["contabMeses","contabMeses"],["valesPresente","vales"],["investimentosMidia","investMidia"],["monitor","monitor"],["pedidosSite","pedSite"]].forEach(([col,key])=>{
    S.db.collection(col).onSnapshot(s=>{S[key]=s.docs.map(d=>({id:d.id,...clone(d.data())}));if(!s.metadata.fromCache)S.loaded[key]=true;done();render()},err)});
  function err(e){clearTimeout(timer);S.dbState=e?.code==="revoked"?"revoked":"error";render()}
}

/* ---------- logins, segurança e integrações (versão em código próprio) ---------- */
const semAcento=t=>String(t||"").normalize("NFD").replace(/[̀-ͯ]/g,"");
function carregarUsuarios(forcar){if(S._carregUs&&!forcar)return;S._carregUs=true;
  SL.api("GET","/api/admin/usuarios").then(l=>{S.usuarios=l;render()}).catch(e=>{S.usuarios=[];toast(e.userMessage||"Não foi possível carregar os logins")})}
function loginCelula(p){if(papelReal()!=="admin"||funcaoOf(p)==="agenda")return"";
  if(!S.usuarios){carregarUsuarios();return`<span class="pill">Carregando login…</span>`}
  const u=S.usuarios.find(x=>x.membroId===p.id);const salvo=(S.config.profissionais||[]).some(x=>x.id===p.id&&String(x.nome||"").trim());
  if(!u)return salvo?`<button class="btn sm" data-act="loginNovo" data-id="${esc(p.id)}">Criar login</button>`:`<span class="pill">Salve as configurações para criar o login</span>`;
  return`<span class="pill ${u.ativo?"realizado":"cancelado"}">Login: ${esc(u.login)}</span>${u.bloqueado?`<span class="pill pendente">bloqueado por tentativas</span>`:""}${u.trocarSenha?`<span class="pill">ainda não entrou</span>`:""}${u.doisFatores?`<span class="pill realizado" title="Verificação em 2 etapas ligada">2 etapas</span>`:""}`}
const acessoTxt=x=>x?new Date(x).toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short",timeZone:"America/Sao_Paulo"}):"Nunca entrou";
function loginsCard(){if(papelReal()!=="admin")return"";const l=[...(S.usuarios||[])].sort((a,b)=>!!b.isOwner-!!a.isOwner||!!b.ativo-!!a.ativo||COLADOR.compare(a.nome||"",b.nome||""));
  const linha=u=>{const m=S.config.profissionais.find(p=>p.id===u.membroId);const id=esc(u.id);
    const sit=[u.ativo?["realizado","Ativo"]:["cancelado","Desativado"],u.bloqueado&&["pendente","Bloqueado por tentativas"],u.ativo&&u.trocarSenha&&["","Senha temporária"],u.doisFatores&&["realizado","2 etapas"],!u.isOwner&&!m&&["pendente","Sem cadastro na equipe"]].filter(Boolean);
    return `<tr data-login="${id}"><td><b>${esc(m?.nome||u.nome)}</b></td><td>${esc(u.login)}</td><td>${esc(u.isOwner?"Administração principal":m?FUNCOES[funcaoOf(m)]:"—")}</td><td>${sit.map(([c,x])=>`<span class="pill ${c}">${x}</span>`).join(" ")}</td><td class="num">${esc(acessoTxt(u.ultimoLogin))}</td>
      <td><div class="row acoes" style="flex-wrap:nowrap;justify-content:flex-end">${u.isOwner?"":`<button class="btn sm" data-act="loginReset" data-id="${id}">Nova senha</button><button class="btn sm ghost" data-act="loginAtivo" data-id="${id}" data-v="${u.ativo?"0":"1"}">${u.ativo?"Desativar":"Reativar"}</button>`}</div></td></tr>`};
  return`<div class="card" id="logins"><div class="card-head"><h2>Logins</h2><span>${l.filter(u=>u.ativo).length} ativo(s) de ${l.length}</span></div>
    ${S.usuarios?`<div class="tbl-wrap"><table><thead><tr><th>Pessoa</th><th>Usuário</th><th>Função</th><th>Situação</th><th>Último acesso</th><th></th></tr></thead><tbody>${l.map(linha).join("")}</tbody></table></div>`:`<div class="empty">Carregando…</div>`}
    <p style="margin:10px 0 0;color:var(--muted);max-width:80ch">A senha não aparece porque o sistema não a guarda, só um código para conferi-la. Quem esqueceu recebe uma <b>Nova senha</b> temporária e escolhe outra ao entrar. Para dar acesso a alguém, use <b>Criar login</b> na linha da pessoa. Desativar corta o acesso na hora.</p></div>`}
function mostrarSenhaModal(nome,login,senha){
  openModal({title:"Login pronto",submit:"",body:`<p style="margin:0">Passe estes dados para <b>${esc(nome)}</b>. A senha aparece só agora; no primeiro acesso ela troca por uma senha pessoal.</p>
    <dl class="dl"><div><dt>Endereço</dt><dd>${esc(location.origin)}/sistema</dd></div><div><dt>Usuário</dt><dd><b>${esc(login)}</b></dd></div><div><dt>Senha temporária</dt><dd><b style="font-size:1.15rem;letter-spacing:.04em">${esc(senha)}</b></dd></div></dl>
    <div class="row"><button type="button" class="btn" id="cpSenha">Copiar dados</button></div>`,
    onOpen:()=>{$("#cpSenha").onclick=()=>{navigator.clipboard?.writeText(`Soft Laser CRM\nEndereço: ${location.origin}/sistema\nUsuário: ${login}\nSenha temporária: ${senha}`).then(()=>toast("Copiado"),()=>toast("Copie manualmente"))}}})}
/* Retenção (LGPD, art. 15 e 16): clientes sem nenhum atendimento, compra ou parcela há mais de 5 anos e sem dívida
   em aberto podem ser anonimizadas. A política de privacidade do site promete esse prazo. */
function retencaoVencida(){return memo("retencao",[S.clientes,S.ags,S.vendas,S.pags,today()],()=>{const lim=addDays(today(),-365*5);const ult=new Map();
  const marca=(id,d)=>{if(!id||!d)return;d=String(d).slice(0,10);if(!ult.has(id)||ult.get(id)<d)ult.set(id,d)};
  S.ags.forEach(a=>marca(a.clienteId,a.data));S.vendas.forEach(v=>marca(v.clienteId,v.data));S.pags.forEach(p=>{marca(p.clienteId,p.pagoEm||p.vencimento);});
  const deve=new Set(S.pags.filter(p=>p.status==="pendente").map(p=>p.clienteId));
  return S.clientes.filter(c=>!c.anonimizadaEm&&!deve.has(c.id)&&(ult.get(c.id)||String(c.criadoEm||"").slice(0,10)||"9999")<lim).map(c=>({c,ult:ult.get(c.id)||String(c.criadoEm||"").slice(0,10)})).sort((a,b)=>a.ult.localeCompare(b.ult))})}
function retencaoCard(){const l=retencaoVencida();
  return`<div class="card"><div class="card-head"><h2>Retenção de dados (LGPD)</h2><span>${l.length} cliente${l.length===1?"":"s"}</span></div>
    <p style="margin:0 0 10px;color:var(--muted);max-width:75ch">A política de privacidade diz que os dados ficam por 5 anos depois do último atendimento. Aqui aparecem as clientes sem agendamento, compra ou parcela há mais de 5 anos e sem dívida em aberto. Anonimizar mantém valores e datas para os relatórios, mas apaga nome, contatos, fotos e arquivos. Não dá para desfazer (a não ser restaurando uma cópia).</p>
    ${l.length?`<div class="tbl-wrap" style="max-height:300px;overflow:auto"><table><thead><tr><th>Cliente</th><th>Último registro</th><th></th></tr></thead><tbody>${l.slice(0,50).map(x=>`<tr><td>${esc(x.c.nome||"")}</td><td>${x.ult?esc(fmtDate(x.ult)):"sem data"}</td><td class="num"><button class="btn sm" data-act="openCli" data-id="${esc(x.c.id)}">Abrir ficha</button></td></tr>`).join("")}</tbody></table></div>${l.length>50?`<p style="margin:6px 0 0;color:var(--muted)">Mostrando as 50 mais antigas.</p>`:""}
    <div class="row" style="margin-top:10px"><button class="btn" data-act="retencaoAnon">Anonimizar as ${l.length}</button></div>`:`<div class="empty">Nenhuma cliente passou do prazo.</div>`}</div>`}
function segurancaTab(){if(!S.hist&&!S._carregHist){S._carregHist=true;SL.api("GET","/api/admin/historico?limite=200").then(h=>{S.hist=h;render()}).catch(()=>{S.hist=[]})}
  const COL={clientes:"Cliente",agendamentos:"Agendamento",vendas:"Venda",pacotes:"Pacote",pagamentos:"Conta a receber",despesas:"Despesa",config:"Configurações",leads:"Lead",orcamentos:"Orçamento",bloqueios:"Bloqueio",comissoes:"Comissão",fechamentos:"Caixa",produtos:"Produto",movEstoque:"Estoque",nps:"NPS",campanhas:"Campanha",fornecedores:"Fornecedor",exclusoes:"Exclusão"};
  const nomeDoc=h=>{if(h.col==="clientes")return cli(h.doc_id)?.nome||"";if(h.col==="agendamentos"){const a=(grupo(S.ags,"id").get(h.doc_id)||[]).find(x=>true);return a?`${cli(a.clienteId)?.nome||""} ${fmtDate(a.data)} ${a.hora||""}`:""}if(h.col==="vendas"){const v=venda(h.doc_id);return v?cli(v.clienteId)?.nome||"":""}if(h.col==="pagamentos"){const p=(grupo(S.pags,"id").get(h.doc_id)||[]).find(x=>true);return p?`${cli(p.clienteId)?.nome||""} ${BRL(p.valor)}`:""}return""};
  if(!S.cop&&!S._carregCop){S._carregCop=true;Promise.all([SL.api("GET","/api/admin/copias"),SL.api("GET","/api/admin/status")]).then(([c,st])=>{S.cop=c;S.sist=st;render()}).catch(()=>{S.cop={copias:[]};S.sist={}})}
  const st=S.sist||{},cp=S.cop||{copias:[]};const quando=d=>new Date(d).toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short"});
  const kb=n=>n>1048576?`${(n/1048576).toFixed(1)} MB`:`${Math.max(1,Math.round(n/1024))} KB`;
  const idadeH=st.ultimaCopia?(Date.now()-new Date(st.ultimaCopia.em))/36e5:null;
  const okCopia=idadeH!=null&&idadeH<30;
  return`<div class="card"><div class="card-head"><h2>Situação do sistema</h2><button class="btn sm ghost" data-act="copRecarregar">Atualizar</button></div>
    ${!S.sist?`<div class="empty">Carregando…</div>`:`<div class="list">
      <div class="li"><div class="who"><b>Endereço</b><small>${esc(st.endereco||location.origin)}</small></div>${st.https?`<span class="pill realizado">Conexão segura (HTTPS)</span>`:`<span class="pill pendente">Sem HTTPS: use só na rede da clínica</span>`}</div>
      <div class="li"><div class="who"><b>Banco de dados</b><small>${st.banco==="postgres"?"PostgreSQL no servidor":"Banco embutido neste computador (pasta dados)"} · ${esc(String(st.registros||0))} registros · ${esc(String(st.loginsAtivos||0))} login(s) ativo(s)</small></div><span class="pill realizado">Funcionando</span></div>
      <div class="li"><div class="who"><b>Última cópia de segurança</b><small>${st.ultimaCopia?`${quando(st.ultimaCopia.em)} (${esc(st.ultimaCopia.motivo)})`:"Nenhuma ainda"}</small></div>${okCopia?`<span class="pill realizado">Em dia</span>`:`<span class="pill vencido">Atrasada</span>`}</div>
      <div class="li"><div class="who"><b>Cópia fora do servidor</b><small>${st.copiaExterna?"Cada cópia também vai para o armazenamento externo configurado.":"Não configurada. As cópias ficam só no banco do servidor; baixe uma de vez em quando e guarde no Google Drive."}</small></div>${st.copiaExterna?`<span class="pill realizado">Ligada</span>`:`<span class="pill pendente">Desligada</span>`}</div>
      <div class="li"><div class="who"><b>Versão</b><small>${esc(st.versao||"")}</small></div></div></div>`}</div>
  <div class="card"><div class="card-head"><h2>Cópias de segurança</h2><span>${cp.automatica?`automática todo dia às ${esc(String(cp.hora))}h · guarda ${esc(String(cp.manter))}`:"automática desligada"}</span></div>
    <p style="margin:0 0 10px;color:var(--muted);max-width:75ch">O sistema faz uma cópia de todos os dados (clientes, agenda, vendas, financeiro e configurações) uma vez por dia. Você pode fazer uma agora, baixar qualquer cópia ou voltar o sistema para ela. As senhas não vão na cópia.</p>
    <div class="row"><button class="btn primary" data-act="copiaAgora">Fazer cópia agora</button><a class="btn" href="/api/admin/backup" download>Baixar os dados de agora</a><label class="btn">Importar arquivo…<input type="file" id="impBackup" accept=".json,application/json" hidden></label></div>
    ${!S.cop?"":cp.copias.length?`<div class="tbl-wrap" style="margin-top:12px;max-height:340px;overflow:auto"><table><thead><tr><th>Quando</th><th>Tipo</th><th class="num">Registros</th><th class="num">Tamanho</th><th>Fora do servidor</th><th></th></tr></thead><tbody>${cp.copias.map(c=>`<tr><td class="num" style="white-space:nowrap">${quando(c.em)}</td><td>${esc(c.motivo)}${c.criado_por?` · ${esc(c.criado_por)}`:""}</td><td class="num">${c.registros}</td><td class="num">${kb(c.tamanho)}</td><td>${!c.externa?"—":String(c.externa).startsWith("ERRO")?`<span class="pill vencido" title="${esc(c.externa)}">falhou</span>`:`<span class="pill realizado">enviada</span>`}</td><td><div class="row" style="flex-wrap:nowrap;justify-content:flex-end"><a class="btn sm ghost" href="/api/admin/copias/${c.id}" download>Baixar</a><button class="btn sm ghost" data-act="copiaRestaurar" data-id="${c.id}">Voltar para esta</button></div></td></tr>`).join("")}</tbody></table></div>`:`<div class="empty" style="margin-top:12px">Nenhuma cópia guardada ainda.</div>`}</div>
  ${retencaoCard()}
  <div class="card"><div class="card-head"><h2>Histórico de alterações</h2><button class="btn sm ghost" data-act="histRecarregar">Atualizar</button></div>
    <p style="margin:0 0 10px;color:var(--muted)">Quem fez o quê e quando: entradas no sistema, cadastros, alterações e exclusões. Últimos 200 registros.</p>
    ${!S.hist?`<div class="empty">Carregando…</div>`:S.hist.length?`<div class="tbl-wrap" style="max-height:480px;overflow:auto"><table><thead><tr><th>Quando</th><th>Quem</th><th>O quê</th><th>Registro</th><th>Campos</th></tr></thead><tbody>${S.hist.map(h=>`<tr><td class="num" style="white-space:nowrap">${esc(new Date(h.em).toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short"}))}</td><td>${esc(h.usuario_nome||"—")}</td><td>${esc(h.acao)}</td><td>${h.col?`${esc(COL[h.col]||h.col)} <small style="color:var(--muted)">${esc(nomeDoc(h))}</small>`:""}</td><td style="font-size:.8rem;color:var(--muted)">${esc((h.campos||[]).slice(0,6).join(", "))}${(h.campos||[]).length>6?"…":""}</td></tr>`).join("")}</tbody></table></div>`:`<div class="empty">Nada registrado ainda.</div>`}</div>`}
const INT_SUBS=[["geral","Visão geral"],["pagamentos","Pagamentos"],["nfse","Nota fiscal"],["whatsapp","WhatsApp"],["email","E-mail"],["google","Google"],["meta","Meta"],["outros","Outros"]];
function integracoesTab(){if(!S.integ&&!S._carregInteg){S._carregInteg=true;SL.api("GET","/api/admin/integracoes").then(r=>{S.integ=r;render()}).catch(()=>{S.integ={}})}
  const g=S.integ;if(!g)return`<div class="empty">Carregando…</div>`;
  const sub=S.intSub||"geral";const X=XT?XT.cardsIntegracoes():{};
  const eventos=(g.eventos||[]).length?`<div class="card"><div class="card-head"><h2>Avisos de pagamento recebidos</h2></div><div class="tbl-wrap"><table><thead><tr><th>Quando</th><th>De</th><th>Válido</th><th>Resultado</th></tr></thead><tbody>${g.eventos.map(e=>`<tr><td>${esc(new Date(e.recebido_em).toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short"}))}</td><td>${esc(e.provedor)}${e.formato?`<br><small style="color:var(--muted)">${esc(e.formato)}</small>`:""}</td><td>${e.valido?"Sim":/^ignorado/.test(e.resultado||"")?"Ignorado":"Não"}</td><td>${esc(e.resultado||"")}</td></tr>`).join("")}</tbody></table></div></div>`:"";
  const nav=`<div class="tabs" role="tablist" style="margin-bottom:12px">${INT_SUBS.map(([k,l])=>`<button type="button" class="tab ${sub===k?"on":""}" data-act="intSub" data-t="${k}">${l}</button>`).join("")}</div>`;
  const intro=(t)=>`<p style="margin:0 0 12px;color:var(--muted);max-width:80ch">${t}</p>`;
  let corpo="";
  if(sub==="geral"){
    // Chama os cartões só para carregar o estado de cada integração.
    mercadoPagoCard();nfseCard();if(XC)XC.cardRobo();if(XV)XV.cardRegua();
    const on=(b)=>b?`<span class="pill realizado">Ligado</span>`:`<span class="pill pendente">Desligado</span>`;
    const nf=S.nfse?.certificado;const rb=S._robo;const em=S._email||{};
    const linhas=[
      ["pagamentos","Mercado Pago","Cobrar online (Pix, boleto, cartão), recorrente e baixa automática",S.mp?on(S.mp.token?.configurado):""],
      ["pagamentos","Maquininha Point","Cobrar na maquininha do Mercado Pago",on(!!S.config.mpPoint?.terminalId)],
      ["pagamentos","Stone (Conciliação)","Vendas do dia anterior para conferir as parcelas",S._stone&&!S._stone.erro?on((S._stone.contas||[]).some(c=>c.chave?.configurado)):""],
      ["nfse","Nota fiscal (NFS-e)","Emitir a nota de serviço pelo Emissor Nacional",S.nfse?(!nf?`<span class="pill pendente">Falta o certificado</span>`:!nf.ok?`<span class="pill vencido">Certificado com problema</span>`:S.nfse.config?.ambiente==="producao"?`<span class="pill realizado">Emitindo de verdade</span>`:`<span class="pill pendente">Modo de teste</span>`):""],
      ["whatsapp","Robô do WhatsApp","Atendimento automático no número da clínica",rb&&!rb.erro?on(rb.ativo):""],
      ["email","E-mails para as clientes","Recibos, compra confirmada e régua de mensagens",S._email?on(em.ativo&&em.senhaSmtp?.configurado):""],
      ["google","Avaliações no Google","Link para pedir avaliação às clientes",on(!!S.config.google?.link)],
      ["meta","Instagram e Facebook","Leads dos anúncios entram sozinhos no funil",S._meta?on(S._meta.leads):""],
    ];
    corpo=`<div class="card"><div class="card-head"><h2>Suas integrações</h2></div>
      ${intro("Cada integração liga o sistema a um serviço de fora. Toque em uma para configurar.")}
      <div class="list">${linhas.map(([k,n,d,st])=>`<div class="li click" data-act="intSub" data-t="${k}" style="cursor:pointer"><div class="who"><b>${esc(n)}</b><small>${esc(d)}</small></div>${st||`<span class="pill">…</span>`}<button type="button" class="btn sm ghost" data-act="intSub" data-t="${k}">Abrir</button></div>`).join("")}</div></div>`;
  }
  else if(sub==="pagamentos")corpo=`${mercadoPagoCard()}${X.stone||""}${X.point||""}${X.pix||""}${eventos}`;
  else if(sub==="nfse")corpo=nfseCard();
  else if(sub==="whatsapp")corpo=`${XC?XC.cardRobo():""}<div class="note info">O gasto de IA, a Base da clínica (o que o robô sabe) e o registro das conversas ficam em <a href="#config" data-act="cfgGo" data-t="agentes">Configurações → Robô de IA</a>. As conversas aparecem em Dia a dia → Conversas.</div>`;
  else if(sub==="email")corpo=`${X.email||""}${XV?XV.cardRegua():""}`;
  else if(sub==="google")corpo=X.google||"";
  else if(sub==="meta")corpo=X.meta||"";
  else corpo=`  <div class="card"><div class="card-head"><h2>Endereço pelo CEP</h2><span class="pill realizado">Ligado</span></div>
    <p style="margin:0;color:var(--muted)">No cadastro da cliente, ao digitar o CEP o endereço é preenchido sozinho (ViaCEP).</p></div>
  <div class="card"><div class="card-head"><h2>Assinatura de contrato pelo celular</h2><span class="pill realizado">Ligado</span></div>
    <p style="margin:0;color:var(--muted);max-width:75ch">Na assinatura do contrato, use <b>Enviar link para o celular</b>. A cliente abre o link, lê e assina com o dedo. Ficam registrados data, hora, IP, aparelho e um código do texto assinado. No computador da clínica, o link funciona para celulares conectados no mesmo Wi-Fi; com o sistema hospedado na internet, funciona de qualquer lugar.</p></div>`;
  return nav+corpo}

/* ---------- Mercado Pago: cobrar online, recorrente e credenciais ---------- */
function mpOn(){if(!S._ativas){S._ativas={};SL.api("GET","/api/integracoes/ativas").then(r=>{S._ativas=r;render()}).catch(()=>{})}return !!S._ativas.mercadopago}
const MP_REC={pending:["pendente","Aguardando a cliente cadastrar o cartão"],authorized:["realizado","Ativa: cobra todo mês sozinha"],paused:["pendente","Pausada"],cancelled:["cancelado","Cancelada"]};
function recorrenteBloco(v,pg){const r=v.recorrente;const n=pg.filter(p=>p.status==="pendente").length;
  if(!r||r.status==="cancelled")return`<h3 class="det-h">Cobrança recorrente no cartão</h3><div class="row"><span style="color:var(--muted);font-size:.88rem">O Mercado Pago cobra ${n} parcela(s) de ${BRL(pg.find(p=>p.status==="pendente")?.valor||0)} todo mês no cartão da cliente, sem ocupar o limite total.</span><button type="button" class="btn sm" data-act="recNovo" data-id="${esc(v.id)}">Gerar cobrança recorrente</button></div>`;
  const [pill,txt]=MP_REC[r.status]||["pendente",r.status];
  return`<h3 class="det-h">Cobrança recorrente no cartão</h3><div class="row"><span class="pill ${pill}">${esc(txt)}</span><span style="color:var(--muted);font-size:.86rem">${r.parcelas}x de ${BRL(r.valor)}</span>${r.status==="pending"?`<button type="button" class="btn sm" data-act="recLink" data-id="${esc(v.id)}">Enviar link de novo</button>`:""}<button type="button" class="btn sm ghost" data-act="recCancelar" data-id="${esc(v.id)}">Cancelar recorrência</button></div>`}
function linkCobrancaModal(titulo,url,tel,msg,extra=""){const wa=waTo(tel,msg);
  openModal({title:titulo,submit:"",body:`${extra}<input type="text" readonly value="${esc(url)}" id="mpUrl"><div class="row">${wa?`<a class="btn primary" href="${esc(wa)}" target="_blank" rel="noopener">Enviar pelo WhatsApp</a>`:""}<button type="button" class="btn" id="mpCopy">Copiar</button></div>`,
    onOpen:()=>{$("#mpUrl").onfocus=e=>e.target.select();$("#mpCopy").onclick=()=>navigator.clipboard?.writeText(url).then(()=>toast("Copiado"),()=>toast("Copie manualmente"))}})}
function mostrarCobranca(p){const c=cli(p.clienteId)||{};const tel=menor(c)&&c.resp?.tel?c.resp.tel:c.tel;const k=p.cobranca;const nome=(c.nome||"").split(" ")[0];
  const desc=`${p.parcela||p.descricao||"pagamento"} de ${BRL(p.valor)}`;
  if(k.tipo==="pix"){const msg=`Olá, ${nome}! Segue o Pix da ${S.config.nome||"clínica"} (${desc}). Copie o código abaixo e cole no app do seu banco, em Pix > Copia e cola:\n\n${k.pixCopiaCola}`;
    linkCobrancaModal("Pix copia e cola",k.pixCopiaCola,tel,msg,`<p style="margin:0">${esc(desc)} · vale até ${esc(new Date(k.expiraEm).toLocaleDateString("pt-BR"))}. Quando a cliente pagar, a parcela baixa sozinha.</p>${/^[A-Za-z0-9+/=]+$/.test(k.qr||"")?`<img src="data:image/png;base64,${k.qr}" alt="QR Code do Pix" style="width:200px;height:200px;align-self:center">`:""}`)}
  else{const msg=`Olá, ${nome}! Segue o link para pagar ${desc} na ${S.config.nome||"clínica"}. Você pode pagar com Pix, boleto ou cartão: ${k.url}`;
    linkCobrancaModal("Link de pagamento",k.url,tel,msg,`<p style="margin:0">${esc(desc)}. A cliente escolhe Pix, boleto ou cartão. Quando ela pagar, a parcela baixa sozinha.</p>`)}}
function cobrarOnlineModal(p){const c=cli(p.clienteId)||{};const k=p.cobranca;
  openModal({title:"Cobrar online (Mercado Pago)",submit:"Gerar cobrança",
    left:k?`<button type="button" class="btn" data-act="cobConferir" data-id="${esc(p.id)}">Conferir pagamento</button>`:"",
    body:`<p style="margin:0">${esc(c.nome||"")} · ${esc(p.parcela||p.descricao||"")} · <b>${BRL(p.valor)}</b> · vence ${fmtDate(p.vencimento)}</p>
      ${k?`<div class="note info">Já existe ${k.tipo==="pix"?"um Pix":"um link"} gerado em ${esc(new Date(k.criadaEm).toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short"}))}. <a href="#" data-act="cobVer" data-id="${esc(p.id)}">Ver e reenviar</a>, ou gere outro abaixo.</div>`:""}
      <label style="display:flex;gap:8px;align-items:flex-start"><input type="radio" name="tipo" value="link" checked> <span><b>Link de pagamento</b>: a cliente escolhe Pix, boleto ou cartão (pode parcelar).</span></label>
      <label style="display:flex;gap:8px;align-items:flex-start"><input type="radio" name="tipo" value="pix" ${c.email?"":"disabled"}> <span><b>Pix copia e cola</b>: código para colar no app do banco${c.email?"":" (precisa do e-mail da cliente na ficha)"}.</span></label>`,
    onSubmit:async fd=>{try{const r=await SL.api("POST",`/api/pagamentos/${encodeURIComponent(p.id)}/cobrar`,{tipo:fd.get("tipo")});setTimeout(()=>mostrarCobranca({...p,cobranca:r.cobranca}),0);
        if(!r.avisoAutomatico)toast("Sistema fora da internet: a baixa é conferida a cada 10 minutos");return true}catch(e){toast(e.userMessage||"Não foi possível gerar a cobrança");return false}}})}
function mercadoPagoCard(){if(!S.mp&&!S._carregMp){S._carregMp=true;SL.api("GET","/api/admin/mercadopago").then(r=>{S.mp=r;render()}).catch(()=>{S.mp={}})}
  const m=S.mp;if(!m)return`<div class="card"><div class="empty">Carregando…</div></div>`;const on=m.token?.configurado;
  return`<div class="card"><div class="card-head"><h2>Mercado Pago</h2>${on?`<span class="pill realizado">Ligado · token ••••${esc(m.token.final)}</span>`:`<span class="pill pendente">Desligado</span>`}</div>
    <p style="margin:0 0 10px;color:var(--muted);max-width:75ch">Com o Mercado Pago ligado, cada parcela em Contas a receber ganha o botão <b>Cobrar online</b> (link com Pix, boleto ou cartão, ou Pix copia e cola), a venda pode ter <b>cobrança recorrente no cartão</b>, e quando a cliente paga a parcela muda sozinha para <b>Pago, a validar</b>, já com a taxa descontada anotada.</p>
    <div class="fgrid">${fld("mp_tok","Access Token (Mercado Pago > Suas integrações > Credenciais)",`<input type="password" id="mp_tok" autocomplete="off" placeholder="${on?"deixe vazio para manter o atual":"APP_USR-... ou TEST-..."}">`)}${fld("mp_seg","Assinatura secreta dos avisos (Webhooks) — opcional",`<input type="password" id="mp_seg" autocomplete="off" placeholder="${m.webhookSegredo?.configurado?"configurada (vazio = manter)":"cole aqui"}">`)}</div>
    <div class="row"><button class="btn primary" data-act="mpSalvar">Salvar credenciais</button>${on?`<button class="btn" data-act="mpTestar">Testar conexão</button><button class="btn ghost" data-act="mpDesligar">Desligar</button>`:""}</div>
    <div class="note ${m.avisoAceito?"info":"warn"}" style="margin-top:10px">${m.avisoAceito?`Endereço dos avisos para cadastrar em Mercado Pago > Suas integrações > Webhooks (evento <b>Pagamentos</b> e <b>Planos e assinaturas</b>): <code>${esc(m.avisoUrl)}</code>`:`O sistema está rodando neste computador, então o Mercado Pago não consegue avisar na hora. Sem problema: ele confere as cobranças a cada 10 minutos e dá a baixa sozinho. Com o sistema hospedado, o aviso passa a ser imediato.`}</div></div>`}
async function linkContrato(col,p,texto,termo){
  try{const r=await SL.api("POST","/api/contratos/link",{col,id:p.id,texto,termo});const c=cli(p.clienteId)||{};const tel=menor(c)&&c.resp?.tel?c.resp.tel:c.tel;
    const msg=`Olá! Segue o link para ler e assinar seu contrato e o termo de ciência da ${S.config.nome||"clínica"}: ${r.url}`;const wa=waTo(tel,msg);
    closeModal();openModal({title:"Link de assinatura",submit:"",body:`<p style="margin:0">Envie este link para a cliente. Ele vale por 7 dias e só pode ser usado uma vez. Quando ela assinar, o contrato aparece como assinado aqui.</p>
      <input type="text" readonly value="${esc(r.url)}" id="lkUrl">
      <div class="row">${wa?`<a class="btn primary" href="${esc(wa)}" target="_blank" rel="noopener">Enviar pelo WhatsApp</a>`:""}<button type="button" class="btn" id="lkCopy">Copiar link</button></div>
      ${/\/\/(10\.|192\.168\.|172\.)/.test(r.url)?`<div class="note warn">O sistema está rodando neste computador: o link só abre em celulares conectados no mesmo Wi-Fi da clínica.</div>`:""}`,
      onOpen:()=>{$("#lkUrl").onfocus=e=>e.target.select();$("#lkCopy").onclick=()=>navigator.clipboard?.writeText(r.url).then(()=>toast("Link copiado"),()=>toast("Copie manualmente"))}})}
  catch(e){toast(e.userMessage||"Não foi possível gerar o link")}}
async function buscarCep(v){const d=digits(v);if(d.length!==8)return;
  try{const r=await SL.api("GET","/api/cep/"+d);const set=(id,val)=>{const el=document.getElementById(id);if(el&&!el.value.trim()&&val)el.value=val};
    set("c_log",r.logradouro);set("c_bai",r.bairro);set("c_cid",r.cidade);set("c_uf",r.uf);const n=document.getElementById("c_num");if(n&&!n.value)n.focus()}
  catch(e){toast(e.userMessage||"CEP não encontrado")}}
document.addEventListener("change",e=>{if(e.target.id==="c_cep")buscarCep(e.target.value)});
document.addEventListener("change",async e=>{if(e.target.id!=="impBackup")return;const f=e.target.files[0];e.target.value="";if(!f)return;
  let j;try{j=JSON.parse(await f.text())}catch(err){toast("Arquivo inválido");return}
  if(!j||!j.colecoes){toast("Arquivo sem dados reconhecidos");return}
  const tot=Object.values(j.colecoes).reduce((s,l)=>s+(Array.isArray(l)?l.length:0),0);
  openModal({title:"Importar arquivo",submit:"Importar",body:`<p style="margin:0">O arquivo <b>${esc(f.name)}</b> tem ${tot} registro(s) em ${Object.keys(j.colecoes).length} grupo(s). Antes de qualquer mudança o sistema guarda uma cópia do estado atual.</p>
    <label style="display:flex;gap:8px;align-items:flex-start"><input type="radio" name="modo" value="mesclar" checked> <span><b>Juntar</b> com os dados atuais (registros com o mesmo identificador são substituídos, os outros ficam). Use para trazer os dados do protótipo.</span></label>
    <label style="display:flex;gap:8px;align-items:flex-start"><input type="radio" name="modo" value="substituir"> <span><b>Substituir tudo</b> pelos dados do arquivo (restaurar uma cópia). O que não estiver no arquivo some.</span></label>
    ${fld("imp_conf","Para substituir tudo, digite RESTAURAR",`<input type="text" id="imp_conf" name="conf" autocomplete="off">`)}`,
    onSubmit:async fd=>{const subst=fd.get("modo")==="substituir";
      if(subst&&String(fd.get("conf")||"").trim().toUpperCase()!=="RESTAURAR"){toast("Digite RESTAURAR para confirmar");return false}
      try{if(subst)await SL.api("POST","/api/admin/restaurar-arquivo",{...j,confirmar:"RESTAURAR"});else{await SL.api("POST","/api/admin/copias",{});await SL.api("POST","/api/admin/importar",j)}
        toast(subst?"Dados restaurados":"Importação concluída");S.hist=null;S._carregHist=false;S.cop=null;S._carregCop=false;S.cfgDraft=null;return true}catch(err){toast(err.userMessage||"Falha ao importar");return false}}})});
function trocarSenhaModal(){openModal({title:"Trocar minha senha",submit:"Trocar senha",
  body:`${fld("ts_a","Senha atual",`<input type="password" id="ts_a" name="atual" required autocomplete="current-password">`)}${fld("ts_n","Nova senha (mínimo 8 caracteres)",`<input type="password" id="ts_n" name="nova" required minlength="8" autocomplete="new-password">`)}${fld("ts_c","Repita a nova senha",`<input type="password" id="ts_c" name="conf" required autocomplete="new-password">`)}`,
  onSubmit:async fd=>{if(fd.get("nova")!==fd.get("conf")){toast("As senhas novas não são iguais");return false}
    try{await SL.api("POST","/api/eu/senha",{atual:fd.get("atual"),nova:fd.get("nova")});toast("Senha trocada");return true}catch(e){toast(e.userMessage||"Não foi possível trocar");return false}}})}
function contaModal(){openModal({title:"Minha conta",submit:"",body:`<p style="margin:0"><b>${esc(S.me?.nome||"")}</b><br><span style="color:var(--muted)">${esc(FUNCOES[papelReal()]||"")} · usuário ${esc(S.me?.login||"")}</span></p>
  <p style="margin:10px 0 0">Verificação em 2 etapas: ${S.me?.doisFatores?`<span class="pill realizado">ligada</span>`:`<span class="pill pendente">desligada</span>`}<br><span style="color:var(--muted);font-size:.85rem">Além da senha, pede um código do aplicativo autenticador do celular. Mesmo que alguém descubra sua senha, não consegue entrar.</span></p>
  <div class="row"><button type="button" class="btn" data-act="trocarSenha">Trocar senha</button><button type="button" class="btn" data-act="doisFatores">${S.me?.doisFatores?"Desligar 2 etapas":"Ligar 2 etapas"}</button><button type="button" class="btn" data-act="sair">Sair</button></div>${temChaves()?`<div class="card" style="margin-top:12px"><div class="card-head"><h2>Entrar com ${esc(ChaveAcesso.nome)}</h2></div>
    <p style="margin:0 0 8px;color:var(--muted)">Cadastre este aparelho e, da próxima vez, entre sem digitar senha nem código. A senha com o código continua valendo como reserva.</p>
    <div id="chavesBox"></div><div class="row"><button type="button" class="btn" data-act="chaveCadastrar">Cadastrar este aparelho</button></div></div>`:""}${XT?XT.contaExtras():""}`});if(temChaves())carregarChaves()}
/* Entrar com Face ID, digital ou Windows Hello: por enquanto só no login principal da administração (o servidor confere). */
const temChaves=()=>!!(S.me?.isOwner&&window.ChaveAcesso?.disponivel());
async function carregarChaves(){let l;try{l=await SL.api("GET","/api/eu/chaves")}catch(e){return}
  const box=$("#chavesBox");if(!box||!Array.isArray(l))return;const dia=t=>new Date(t).toLocaleDateString("pt-BR");
  box.innerHTML=l.map(c=>`<div class="row" style="justify-content:space-between;margin-bottom:8px"><span style="flex:1;min-width:0"><b>${esc(c.nome)}</b><br><small style="color:var(--muted)">cadastrado em ${dia(c.criadoEm)} · ${c.usadoEm?`último uso em ${dia(c.usadoEm)}`:"ainda não usado"}</small></span><button type="button" class="btn sm ghost" data-act="chaveRemover" data-id="${esc(c.id)}" data-nome="${esc(c.nome)}">Remover</button></div>`).join("")}
function chaveCadastrarModal(){const df=S.me?.doisFatores;openModal({title:"Cadastrar este aparelho",submit:"Continuar",
  body:`<p style="margin-top:0">Confirme que é você. Depois o aparelho vai pedir seu ${esc(ChaveAcesso.nome)}.</p>${fld("ch_s","Sua senha",`<input type="password" id="ch_s" name="senha" required autocomplete="current-password">`)}${df?fld("ch_c","Código atual do aplicativo",`<input type="text" id="ch_c" name="codigo" required inputmode="numeric" maxlength="7" autocomplete="one-time-code">`):""}
    <div class="note warn">Cadastre só um aparelho que é seu. Quem souber o código de desbloqueio dele também consegue entrar no sistema.</div>`,
  onSubmit:async fd=>{try{const o=await SL.api("POST","/api/eu/chaves/opcoes",{senha:fd.get("senha"),codigo:fd.get("codigo")||""});await SL.api("POST","/api/eu/chaves",await ChaveAcesso.criar(o));
    ChaveAcesso.marcar(true);toast("Pronto! Na próxima entrada, toque em Entrar com "+ChaveAcesso.nome);setTimeout(contaModal,0);return true}catch(e){toast(e.userMessage||e.message||"Não foi possível cadastrar");return false}}})}
function chaveRemoverModal(d){openModal({title:"Remover aparelho",submit:"Remover",
  body:`<p style="margin:0">O aparelho <b>${esc(d.nome)}</b> deixa de entrar sem senha, e o sistema sai de todos os outros aparelhos em que seu login está aberto.</p>`,
  onSubmit:async()=>{try{await SL.api("DELETE","/api/eu/chaves/"+encodeURIComponent(d.id));toast("Aparelho removido");setTimeout(contaModal,0);return true}catch(e){toast(e.userMessage||"Não foi possível remover");return false}}})}
function doisFatoresModal(){
  if(S.me?.doisFatores){openModal({title:"Desligar a verificação em 2 etapas",submit:"Desligar",
    body:`${fld("df_s","Sua senha",`<input type="password" id="df_s" name="senha" required autocomplete="current-password">`)}${fld("df_c","Código atual do aplicativo",`<input type="text" id="df_c" name="codigo" required inputmode="numeric" maxlength="7" autocomplete="one-time-code">`)}`,
    onSubmit:async fd=>{try{await SL.api("POST","/api/eu/2fa/desligar",{senha:fd.get("senha"),codigo:fd.get("codigo")});S.me.doisFatores=false;toast("Verificação em 2 etapas desligada");return true}catch(e){toast(e.userMessage||"Não foi possível desligar");return false}}});return}
  openModal({title:"Ligar a verificação em 2 etapas",submit:"Continuar",
    body:`<p style="margin-top:0">Instale no celular um aplicativo autenticador gratuito (Google Authenticator, Microsoft Authenticator ou Authy). Depois confirme sua senha para ver o QR code.</p>${fld("df_s","Sua senha",`<input type="password" id="df_s" name="senha" required autocomplete="current-password">`)}`,
    onSubmit:async fd=>{let r;try{r=await SL.api("POST","/api/eu/2fa/iniciar",{senha:fd.get("senha")})}catch(e){toast(e.userMessage||"Senha não confere");return false}
      setTimeout(()=>openModal({title:"Leia o QR code no aplicativo",submit:"Ativar",
        body:`<p style="margin-top:0">No aplicativo, toque em <b>+</b> e escolha ler QR code. Se não der para ler, digite a chave abaixo.</p><p style="text-align:center"><img src="${esc(r.qr)}" alt="QR code" width="220" height="220" style="background:#fff;padding:6px;border-radius:8px"></p><p style="text-align:center;font-family:monospace;font-size:.95rem;word-break:break-all">${esc(r.segredo)}</p>${fld("df_c","Código de 6 números que aparece no aplicativo",`<input type="text" id="df_c" name="codigo" required inputmode="numeric" maxlength="7" autocomplete="one-time-code">`)}`,
        onSubmit:async f2=>{try{await SL.api("POST","/api/eu/2fa/ativar",{codigo:f2.get("codigo")});S.me.doisFatores=true;toast("Verificação em 2 etapas ligada");return true}catch(e){toast(e.userMessage||"Código incorreto");return false}}}),0);
      return true}})}
const ACOES_EXTRAS={
  sair:async()=>{await SL.sair()},
  orcCli:(d,e)=>{closeModal();A.openCli(d,e)},
  trocarSenha:()=>{closeModal();trocarSenhaModal()},
  doisFatores:()=>{closeModal();doisFatoresModal()},
  chaveCadastrar:()=>{closeModal();chaveCadastrarModal()},
  chaveRemover:d=>{closeModal();chaveRemoverModal({id:d.id,nome:d.nome})},
  conta:()=>contaModal(),
  histRecarregar:()=>{S.hist=null;S._carregHist=false;render()},
  cobrarOnline:d=>{const p=(grupo(S.pags,"id").get(d.id)||[]).find(x=>true);if(p)cobrarOnlineModal(p)},
  cobVer:(d,e)=>{e?.preventDefault?.();const p=(grupo(S.pags,"id").get(d.id)||[]).find(x=>true);if(p?.cobranca){closeModal();mostrarCobranca(p)}},
  cobConferir:async d=>{try{const r=await SL.api("POST",`/api/pagamentos/${encodeURIComponent(d.id)}/conferir`,{});toast(r.pago?"Pagamento confirmado: parcela baixada":`Ainda não pago (${r.situacao==="pending"?"aguardando":r.situacao})`);if(r.pago)closeModal()}catch(e){toast(e.userMessage||"Não foi possível conferir")}},
  recNovo:d=>{const v=venda(d.id);if(!v)return;const c=cli(v.clienteId)||{};
    openModal({title:"Cobrança recorrente no cartão",submit:"Gerar link",body:`<p style="margin:0">A cliente recebe um link do Mercado Pago, cadastra o cartão uma vez e as parcelas em aberto desta venda são cobradas todo mês, na data do vencimento. Cada cobrança aprovada baixa a parcela mais antiga em aberto.</p>${fld("rc_em","E-mail da cliente",`<input type="email" id="rc_em" name="email" value="${esc(c.email||"")}" required>`)}`,
      onSubmit:async fd=>{try{const r=await SL.api("POST",`/api/vendas/${encodeURIComponent(v.id)}/recorrente`,{email:String(fd.get("email")||"").trim()});
        setTimeout(()=>linkCobrancaModal("Link da cobrança recorrente",r.recorrente.url,c.tel,`Olá, ${(c.nome||"").split(" ")[0]}! Para ativar o pagamento mensal do seu pacote na ${S.config.nome||"clínica"} (${r.recorrente.parcelas}x de ${BRL(r.recorrente.valor)}), cadastre seu cartão neste link: ${r.recorrente.url}`),0);return true}
        catch(e){toast(e.userMessage||"Não foi possível gerar");return false}}})},
  recLink:d=>{const v=venda(d.id);const c=cli(v?.clienteId)||{};if(v?.recorrente?.url){closeModal();linkCobrancaModal("Link da cobrança recorrente",v.recorrente.url,c.tel,`Olá, ${(c.nome||"").split(" ")[0]}! Segue o link para ativar o pagamento mensal do seu pacote na ${S.config.nome||"clínica"}: ${v.recorrente.url}`)}},
  recCancelar:d=>{openModal({title:"Cancelar cobrança recorrente",submit:"Cancelar recorrência",body:`<p style="margin:0">O Mercado Pago para de cobrar o cartão da cliente. As parcelas em aberto continuam em Contas a receber para cobrar de outro jeito.</p>`,
    onSubmit:async()=>{try{await SL.api("POST",`/api/vendas/${encodeURIComponent(d.id)}/recorrente/cancelar`,{});toast("Recorrência cancelada");return true}catch(e){toast(e.userMessage||"Não foi possível cancelar");return false}}})},
  mpSalvar:async()=>{const t=$("#mp_tok")?.value.trim(),w=$("#mp_seg")?.value.trim();const corpo={};if(t)corpo.token=t;if(w)corpo.webhookSegredo=w;if(!t&&!w){toast("Cole o Access Token");return}
    try{await SL.api("PUT","/api/admin/mercadopago",corpo);toast("Mercado Pago ligado");S._ativas=null;S.mp=null;S._carregMp=false;render()}catch(e){toast(e.userMessage||"Não foi possível salvar")}},
  mpPedido:async d=>{try{const r=await SL.api("POST",`/api/pedidos-site/${encodeURIComponent(d.id)}/conferir`,{});toast(r.status==="pago"?"Foi pago: a venda entrou no sistema":r.valorMenor?"O valor pago é menor que o do pedido. Confira no Mercado Pago.":"O Mercado Pago respondeu: não foi pago até agora")}catch(e){toast(e.userMessage||"Não foi possível conferir")}},
  mpTestar:async()=>{try{const r=await SL.api("POST","/api/admin/mercadopago/testar",{});toast(`Conectado à conta ${r.conta}${r.teste?" (conta de teste)":""}`)}catch(e){toast(e.userMessage||"Falhou")}},
  mpDesligar:async()=>{try{await SL.api("PUT","/api/admin/mercadopago",{token:"",webhookSegredo:""});toast("Mercado Pago desligado");S._ativas=null;S.mp=null;S._carregMp=false;render()}catch(e){toast(e.userMessage||"Falhou")}},
  nfCert:async()=>{const f=$("#nf_pfx")?.files?.[0];const senha=$("#nf_sen")?.value||"";if(!f){toast("Escolha o arquivo do certificado");return}
    const b64=await new Promise((ok,er)=>{const r=new FileReader();r.onload=()=>ok(String(r.result).split(",")[1]||"");r.onerror=er;r.readAsDataURL(f)});
    try{const r=await SL.api("POST","/api/admin/nfse/certificado",{pfx:b64,senha});toast(`Certificado de ${r.titular} salvo`);S._ativas=null;S.nfse=null;S._carregNfse=false;render()}catch(e){toast(e.userMessage||"Não foi possível ler o certificado")}},
  nfCertDel:async()=>{try{await SL.api("DELETE","/api/admin/nfse/certificado");toast("Certificado removido");S._ativas=null;S.nfse=null;S._carregNfse=false;render()}catch(e){toast(e.userMessage||"Falhou")}},
  nfCfgSalvar:async()=>{const d={};document.querySelectorAll("#nfCfgForm [name]").forEach(el=>{d[el.name]=el.value});
    if(d.ambiente==="producao"&&nfAmb()!=="producao"&&!confirm("Mudar para Produção? A partir daqui as notas emitidas valem de verdade."))return;
    try{await SL.api("PUT","/api/admin/nfse",d);toast("Dados da nota salvos");S._ativas=null;S.nfse=null;S._carregNfse=false;render()}catch(e){toast(e.userMessage||"Não foi possível salvar")}},
  nfEmitir:d=>{const p=(grupo(S.pags,"id").get(d.id)||[]).find(x=>true);if(!p)return;const c=cli(p.clienteId)||{};const cf=S.config.nfse||{};
    openModal({title:nfAmb()==="producao"?"Emitir nota fiscal":"Emitir nota de TESTE",submit:"Emitir",body:`<p style="margin:0"><b>${esc(c.nome||"")}</b>${c.cpf?` · CPF ${esc(c.cpf)}`:""}</p>
      ${fld("ne_v","Valor da nota",`<input type="number" step="0.01" min="0.01" id="ne_v" name="valor" value="${esc(p.valorRecebidoGateway||p.valor)}">`)}
      ${fld("ne_d","Descrição",`<input type="text" id="ne_d" name="descricao" value="${esc(`${cf.descricao||"Serviço de depilação a laser"}${p.descricao?` - ${p.descricao}`:""}${p.parcela?` (parcela ${p.parcela})`:""}`)}">`)}
      ${nfAmb()==="producao"?"":`<div class="note warn">Modo de teste: a nota não tem valor fiscal.</div>`}`,
      onSubmit:async fd=>{try{const r=await SL.api("POST",`/api/pagamentos/${encodeURIComponent(p.id)}/nfse`,{valor:+fd.get("valor"),descricao:String(fd.get("descricao")||"")});toast(`Nota ${r.nf.numero||""} emitida`);return true}
        catch(e){toast(e.userMessage||"A nota não foi emitida");return false}}})},
  nfPortal:d=>{const p=(grupo(S.pags,"id").get(d.id)||[]).find(x=>true);if(!p)return;const x=p[nfCampo()]||{};const teste=x.ambiente!=="producao";const base=teste?"https://www.producaorestrita.nfse.gov.br":"https://www.nfse.gov.br";
    openModal({title:"PDF pelo portal do governo",submit:"",body:`<p style="margin:0">Desde a NT 008/2026 o governo não entrega mais o PDF para sistemas. A cópia oficial sai à mão, no portal, com login gov.br.</p>
      <ol style="margin:10px 0 0 18px;padding:0;line-height:1.6"><li>Copie a chave de acesso abaixo.</li><li>Abra o portal, entre com a conta gov.br da clínica (certificado ou login) e vá em <b>Notas emitidas</b>.</li><li>Localize a nota pela chave ou pelo número <b>${esc(x.numero||"")}</b> e clique em <b>Download DANFSe</b>.</li></ol>
      <div class="row" style="margin-top:12px;gap:8px;flex-wrap:wrap"><input type="text" readonly value="${esc(x.chave||"")}" id="nfChave" style="flex:1;min-width:260px;font-family:monospace"><button type="button" class="btn sm" id="nfCopiar">Copiar chave</button></div>
      <div class="row" style="margin-top:12px;gap:8px;flex-wrap:wrap"><a class="btn primary" href="${base}/EmissorNacional" target="_blank" rel="noopener">Abrir o portal${teste?" de teste":""}</a>${teste?"":`<a class="btn" href="https://www.nfse.gov.br/ConsultaPublica/?tpc=1&chave=${encodeURIComponent(x.chave||"")}" target="_blank" rel="noopener">Consulta pública</a>`}</div>`,
      onOpen:()=>{const b=$("#nfCopiar");if(b)b.onclick=async()=>{try{await navigator.clipboard.writeText(x.chave||"");toast("Chave copiada")}catch{$("#nfChave").select()}}}})},
  nfCancelar:d=>{const p=(grupo(S.pags,"id").get(d.id)||[]).find(x=>true);if(!p)return;const f=nfCampo();
    openModal({title:"Cancelar nota fiscal",submit:"Cancelar nota",body:`<p style="margin:0">Nota nº ${esc(p[f]?.numero||"")} de ${BRL(p[f]?.valor||p.valor)}. O cancelamento vai para a Receita e não pode ser desfeito.</p>
      ${fld("nc_c","Motivo",`<select id="nc_c" name="codigo"><option value="1">Erro na emissão</option><option value="2">Serviço não prestado</option><option value="4">Nota duplicada</option></select>`)}${fld("nc_m","Explique (mínimo 15 letras)",`<textarea id="nc_m" name="motivo" required minlength="15"></textarea>`)}`,
      onSubmit:async fd=>{try{await SL.api("POST",`/api/pagamentos/${encodeURIComponent(p.id)}/nfse/cancelar`,{teste:f==="nfTeste",codigo:+fd.get("codigo"),motivo:String(fd.get("motivo")||"")});toast("Nota cancelada");return true}catch(e){toast(e.userMessage||"Não foi possível cancelar");return false}}})},
  copRecarregar:()=>{S.cop=null;S._carregCop=false;S.sist=null;render()},
  retencaoAnon:()=>{const l=retencaoVencida();if(!l.length)return;openModal({title:`Anonimizar ${l.length} cliente${l.length===1?"":"s"}`,submit:"Anonimizar",
    body:`<p style="margin:0 0 10px">Antes, o sistema faz uma cópia de segurança. Depois apaga nome, contatos, fotos e arquivos dessas clientes (sem atendimento há mais de 5 anos). Valores e datas ficam para os relatórios.</p>${fld("ret_conf","Digite ANONIMIZAR para confirmar",`<input id="ret_conf" name="conf" autocomplete="off">`)}`,
    onSubmit:async fd=>{if(fd.get("conf")!=="ANONIMIZAR"){toast("Digite ANONIMIZAR para confirmar");return false}
      try{await SL.api("POST","/api/admin/copias",{})}catch(e){toast("Não foi possível fazer a cópia antes; nada foi apagado");return false}
      let ok=0,erro=0;for(const x of l){try{await SL.api("POST",`/api/admin/lgpd/clientes/${encodeURIComponent(x.c.id)}/anonimizar`,{confirmar:"ANONIMIZAR"});ok++}catch(e){erro++}}
      toast(`${ok} anonimizada${ok===1?"":"s"}${erro?`, ${erro} com erro`:""}`);return true}})},
  copiaAgora:async()=>{try{const c=await SL.api("POST","/api/admin/copias",{});toast(`Cópia nº ${c.id} feita`+(c.externa&&String(c.externa).startsWith("ERRO")?" (o envio para fora falhou)":""));S.cop=null;S._carregCop=false;S.sist=null;render()}catch(e){toast(e.userMessage||"Não foi possível fazer a cópia")}},
  copiaRestaurar:d=>{const c=(S.cop?.copias||[]).find(x=>String(x.id)===String(d.id));if(!c)return;
    openModal({title:"Voltar o sistema para esta cópia",submit:"Restaurar",body:`<p style="margin:0">Todos os dados voltam a ser como estavam em <b>${esc(new Date(c.em).toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short"}))}</b> (${c.registros} registros). O que foi feito depois disso some. Os logins e senhas não mudam.</p><div class="note info">Antes de restaurar, o sistema guarda uma cópia do estado atual, então dá para desfazer.</div>${fld("rc_conf","Digite RESTAURAR para confirmar",`<input type="text" id="rc_conf" name="conf" autocomplete="off" required>`)}`,
      onSubmit:async fd=>{if(String(fd.get("conf")||"").trim().toUpperCase()!=="RESTAURAR"){toast("Digite RESTAURAR para confirmar");return false}
        try{await SL.api("POST",`/api/admin/copias/${c.id}/restaurar`,{confirmar:"RESTAURAR"});toast("Dados restaurados");S.cop=null;S._carregCop=false;S.sist=null;S.hist=null;S._carregHist=false;return true}catch(e){toast(e.userMessage||"Não foi possível restaurar");return false}}})},
  lgpdExportar:d=>{location.href=`/api/admin/lgpd/clientes/${encodeURIComponent(d.id)}`},
  lgpdAnonimizar:d=>{const c=cli(d.id);if(!c)return;const pend=(grupo(S.pags,"clienteId").get(c.id)||[]).filter(p=>p.status==="pendente").length;
    openModal({title:"Anonimizar cliente (LGPD)",submit:"Anonimizar",body:`<p style="margin:0">Use quando <b>${esc(c.nome)}</b> pedir a exclusão dos dados dela. O nome, contatos, documentos, endereço, foto, anamnese, assinaturas e observações são apagados de vez. Ficam só valores, datas e sessões, sem identificar a pessoa, para a contabilidade e os relatórios.</p>
      <div class="note warn">Não dá para desfazer. Baixe antes os dados dela em "Exportar dados (LGPD)" se precisar entregar uma cópia.</div>
      ${pend?`<label style="display:flex;gap:8px;align-items:flex-start"><input type="checkbox" name="forcar"> <span>Ela tem ${pend} parcela(s) em aberto. Entendo que, depois de anonimizar, não será possível identificar a cliente para cobrar.</span></label>`:""}
      ${fld("an_conf","Digite ANONIMIZAR para confirmar",`<input type="text" id="an_conf" name="conf" autocomplete="off" required>`)}`,
      onSubmit:async fd=>{if(String(fd.get("conf")||"").trim().toUpperCase()!=="ANONIMIZAR"){toast("Digite ANONIMIZAR para confirmar");return false}
        try{await SL.api("POST",`/api/admin/lgpd/clientes/${encodeURIComponent(c.id)}/anonimizar`,{confirmar:"ANONIMIZAR",forcar:fd.get("forcar")==="on"});toast("Cliente anonimizada");return true}catch(e){toast(e.userMessage||"Não foi possível anonimizar");return false}}})},
  loginNovo:d=>{const p=S.config.profissionais.find(x=>x.id===d.id);if(!p)return;const sug=semAcento(p.nome).toLowerCase().trim().split(/\s+/).filter(Boolean);const base=sug.length>1?`${sug[0]}.${sug[sug.length-1]}`:(sug[0]||"");
    openModal({title:`Criar login para ${p.nome}`,submit:"Criar login",body:`${fld("lg_u","Usuário (sem espaço e sem acento)",`<input type="text" id="lg_u" name="login" required value="${esc(base.replace(/[^a-z0-9._-]/g,""))}" autocapitalize="none" spellcheck="false">`)}<p style="margin:0;color:var(--muted)">Função: <b>${esc(FUNCOES[funcaoOf(p)])}</b>. Ela verá as telas liberadas para essa função.</p>`,
      onSubmit:async fd=>{try{const r=await SL.api("POST","/api/admin/usuarios",{membroId:p.id,login:fd.get("login")});carregarUsuarios(true);setTimeout(()=>mostrarSenhaModal(p.nome,r.login,r.senhaTemporaria),0);return true}catch(e){toast(e.userMessage||"Não foi possível criar");return false}}})},
  loginReset:async d=>{const u=(S.usuarios||[]).find(x=>x.id===d.id);if(!u)return;
    openModal({title:"Gerar nova senha",submit:"Gerar senha temporária",body:`<p style="margin:0">A senha atual de <b>${esc(u.nome)}</b> deixa de funcionar e as sessões abertas dela são encerradas.</p>`,
      onSubmit:async()=>{try{const r=await SL.api("POST",`/api/admin/usuarios/${u.id}/redefinir`);carregarUsuarios(true);setTimeout(()=>mostrarSenhaModal(u.nome,r.login,r.senhaTemporaria),0);return true}catch(e){toast(e.userMessage||"Falhou");return false}}})},
  loginAtivo:async d=>{try{await SL.api("PATCH",`/api/admin/usuarios/${d.id}`,{ativo:d.v==="1"});toast(d.v==="1"?"Login reativado":"Login desativado");carregarUsuarios(true)}catch(e){toast(e.userMessage||"Falhou")}}};

/* ---------- ícones ---------- */
const I={
  conversas:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 19.5 5.3 16A8 8 0 1 1 8 18.7z"/><path d="M9 10h6M9 13.5h4"/></svg>',
  missoes:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="4" y="3.5" width="16" height="17.5" rx="2"/><path d="M9 3.5h6v3H9zM8 11.5l2 2 4-4M8 17h8"/></svg>',
  painel:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/></svg>',
  agenda:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
  clientes:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><circle cx="17" cy="9" r="2.5"/><path d="M17 14.5c2.3 0 4 1.4 4.6 4"/></svg>',
  pacotes:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5z"/><path d="M3 7.5 12 12l9-4.5M12 12v9"/></svg>',
  comercial:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 4h18l-7 8.5V19l-4 2v-8.5z"/></svg>',
  financeiro:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
  pagamentos:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="2.5" y="5.5" width="19" height="13" rx="2"/><path d="M2.5 10h19M6.5 15h4"/></svg>',
  estoque:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="4" width="18" height="5" rx="1.2"/><path d="M5 9v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9M10 13h4"/></svg>',
  relacionamento:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 5h16v11H9l-5 4z"/><path d="M12 13.2s-3-1.8-3-3.7a1.6 1.6 0 0 1 3-.8 1.6 1.6 0 0 1 3 .8c0 1.9-3 3.7-3 3.7z"/></svg>',
  relatorios:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4M9 12h7M9 16h7M9 8h2"/></svg>',
  equipe:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="8" cy="8" r="3"/><circle cx="17" cy="9" r="2.5"/><path d="M2.5 19.5c.7-3.3 2.9-5 5.5-5s4.8 1.7 5.5 5M14 14.6c.9-.4 1.9-.6 3-.6 2.3 0 4 1.5 4.5 4.5"/></svg>',
  config:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>'};
const VIEWS=[["painel","Painel","Dia a dia"],["agenda","Agenda","Dia a dia"],["clientes","Clientes","Dia a dia"],["missoes","Missões","Dia a dia"],["conversas","Conversas","Dia a dia"],["comercial","Leads e orçamentos","Vendas e cobrança"],["pacotes","Vendas","Vendas e cobrança"],["pagamentos","Contas a receber","Vendas e cobrança"],["financeiro","Financeiro","Gestão"],["equipe","Equipe","Gestão"],["estoque","Estoque","Gestão"],["relacionamento","Relacionamento","Gestão"],["relatorios","Relatórios","Gestão"],["config","Configurações",""]];

/* ---------- render ---------- */
function renderNav(){const aval=(grupo(S.pags,"status").get("pago")||[]).length;
  let gAnt=null;$("#nav").innerHTML=VIEWS.filter(([k])=>papel()!=="sem"&&pode(VIEW_MOD[k])).map(([k,l,g])=>{const h=g!==gAnt?(gAnt=g,g?`<div class="nav-g">${g}</div>`:`<div class="nav-g"></div>`):"";return h+`<a href="#${k}" class="${S.view===k?"on":""}">${I[k]}<span class="lbl">${l}</span>${k==="pagamentos"&&aval&&pode("pagamentos")?`<span class="badge" title="Pagamentos aguardando validação">${aval}</span>`:""}${k==="missoes"&&XT?XT.badge():""}${k==="conversas"&&XC?XC.badge():""}</a>`}).join("");
  $("#brandName").textContent=S.config.nome||"Soft Laser";
  const real=papelReal();const foot=$("#sideFoot");
  const conta=`<div class="row acct-row"><button class="btn sm ghost" data-act="trocarSenha">Trocar senha</button><button class="btn sm ghost" data-act="sair">Sair</button></div>`;
  const mini=$("#acctMini");if(mini&&S.me){mini.hidden=false;mini.textContent=initials(S.me.nome)};const sb=$('.side-search[data-act="buscaRapida"]');if(sb)sb.hidden=!S.me;if(XAv)XAv.sino()
  if(real==="admin"&&S.userNs){foot.innerHTML=`<div class="role-chip"><span><b>${esc(S.me?.nome||"")}</b> · Administração</span><label for="verComoSel" style="font-size:.75rem">Ver o sistema como</label><select id="verComoSel" aria-label="Ver o sistema como"><option value="">Administração</option><option value="gerente" ${S.verComo==="gerente"?"selected":""}>Gerência</option><option value="vendas" ${S.verComo==="vendas"?"selected":""}>Vendas</option><option value="aplicadora" ${S.verComo==="aplicadora"?"selected":""}>Aplicadora</option></select>${conta}</div>`}
  else if(real!=="sem"&&S.userNs){const m=membroDe(S.me?.id);foot.innerHTML=`<div class="role-chip"><span><b>${esc(m?.nome||S.me?.nome||"")}</b></span><span>${esc(FUNCOES[real]||"")}</span>${conta}</div>`}
  else foot.innerHTML=S.me?`<div class="role-chip">${conta}</div>`:""}

function render(){
  renderNav();
  const main=$("#main");const ae=document.activeElement;const fid=ae&&main.contains(ae)?ae.id:null;const sel=fid&&ae.selectionStart!=null?[ae.selectionStart,ae.selectionEnd]:null;
  let html="";
  if(S.dbState==="error"||S.dbState==="revoked")html=`<div class="banner note bad">Não foi possível falar com o servidor. Confira se o sistema está aberto no computador e recarregue a página.</div>`;
  else if(S.offline)html=`<div class="banner note warn">Sem conexão com o servidor. Tentando reconectar… O que você salvar agora pode não ser gravado.</div>`;
  else if(S.slow)html=`<div class="banner note warn">O servidor ainda não respondeu. Os dados podem estar desatualizados.</div>`;
  if(S.readOnly)html+=`<div class="banner note info">Você está com acesso somente de leitura.</div>`;
  if(S.novaVersao)html+=`<div class="banner note info row" style="justify-content:space-between;gap:12px">O sistema foi atualizado. Termine o que está fazendo e clique em “Atualizar agora” (nada do que já foi salvo se perde).<button type="button" class="btn sm primary" data-act="atualizarVersao">Atualizar agora</button></div>`;
  if(S.verComo)html+=`<div class="banner note info view-banner"><span>Pré-visualização: você está vendo o sistema como <b>${esc(FUNCOES[S.verComo])}</b>.</span><button class="btn sm" data-act="verComo" data-r="">Voltar para administração</button></div>`;
  if(papel()==="sem")html+=V.acesso();
  else{if(!pode(VIEW_MOD[S.view]))S.view="painel";html+=(V[S.view]||V.painel)()}
  main.innerHTML=html;desenharJan();if(XAv)XAv.depoisDoRender();
  if(fid){const el=document.getElementById(fid);if(el){el.focus();if(sel)try{el.setSelectionRange(sel[0],sel[1])}catch(e){}}}
  if(S.view==="agenda"){const w=$(".ag-wrap");if(w&&!S._scrolled){S._scrolled=true;const n=new Date();const first=(grupo(S.ags,"data").get(S.agDate)||[]).filter(a=>a.status!=="cancelado").map(a=>toMin(a.hora)).sort((a,b)=>a-b)[0];let m=S.agDate===today()?n.getHours()*60+n.getMinutes()-60:8*60;if(first!=null&&S.agMode==="dia")m=Math.min(m,first-30);m=Math.max(DAY_START,Math.min(DAY_END,m));w.scrollTop=(m-DAY_START)*PX}}
}
const loading=k=>S.dbState==="loading"&&!S.loaded[k];
/* Janela larga por cima da tela (ficha da cliente, parcelas vencidas). Fica atrás das janelas de formulário:
   dá para registrar, editar ou receber e voltar para ela, já com os dados novos. */
const JAN={ficha:j=>{const c=cli(j.id);return c&&{t:"Ficha da cliente",b:ficha(c,(grupo(S.ags,"id").get(j.ag)||[])[0]),x:`<button type="button" class="btn sm ghost" data-act="janPagina">Abrir a página</button>`}},venc:j=>{const c=cli(j.id);return{t:c?.nome||"Cliente removida",b:vencidasDe(j.id,c)}}};
const abrirJan=(t,id,x={})=>{S.jan={t,id,...x};render()};
const fecharJan=()=>{S.jan=null;desenharJan()};
function desenharJan(){let raiz=$("#janRoot");if(!raiz){if(!S.jan)return;raiz=document.createElement("div");raiz.id="janRoot";document.body.insertBefore(raiz,$("#modalRoot"))}
  const w=S.jan&&JAN[S.jan.t](S.jan);if(!w){S.jan=null;raiz.innerHTML="";return}
  const chave=[S.jan.t,S.jan.id,S.cliTab].join("|");const antes=raiz.dataset.k===chave?raiz.querySelector(".modal-b")?.scrollTop||0:0;const novo=!$("#janOvl");const foco=raiz.contains(document.activeElement)?document.activeElement.id:"";raiz.dataset.k=chave;
  raiz.innerHTML=`<div class="ovl" id="janOvl"><div class="modal jan" role="dialog" aria-modal="true" aria-label="${esc(w.t)}"><div class="modal-h"><h2>${esc(w.t)}</h2><div class="row" style="flex-wrap:nowrap">${w.x||""}<button type="button" class="x" data-act="janFechar" aria-label="Fechar">×</button></div></div><div class="modal-b">${w.b}</div></div></div>`;
  raiz.querySelector(".modal-b").scrollTop=antes;if(novo)raiz.querySelector(".x").focus();else if(foco)document.getElementById(foco)?.focus()}

const V={avisos:()=>XAv?XAv.view():""};
/* ----- Painel ----- */
/* Vendas não vê os totais da clínica no painel: só as próprias vendas, a própria meta e o que há para cobrar. */
function kpisVendas(hoje,feitas,venc){const id=S.me?.membroId;const meta=+(S.config.profissionais.find(p=>p.id===id)?.metaVendas)||0;const vs=vendasDe("mes").filter(p=>id&&p.vendedorId===id),v=sumV(vs);const cs=new Set(venc.map(p=>p.clienteId)).size;
  return `<div class="kpis"><div class="kpi"><label>Sessões hoje</label><b>${hoje.length}</b><small>${feitas} realizada${feitas===1?"":"s"}</small></div>
    <div class="kpi"><label>Minhas vendas em ${esc(monthName(mesAtual()))}</label><b>${BRL(v)}</b><small>${vs.length} pacote${vs.length===1?"":"s"}</small></div>
    <div class="kpi"><label>Minha meta</label><b>${meta?`${Math.round(v/meta*100)}%`:"—"}</b><small>${meta?(v<meta?`faltam ${BRL(meta-v)} de ${BRL(meta)}`:`meta de ${BRL(meta)} batida`):"sem meta definida"}</small></div>
    ${pode("pagamentos")?`<div class="kpi ${cs?"alert":""}"><label>Cobranças a fazer</label><b>${cs}</b><small>${cs===1?"cliente":"clientes"} com parcela vencida</small></div>`:""}</div>`}
V.painel=function(){
  const t=today(),mes=t.slice(0,7);const vende=papel()==="vendas";
  const hoje=(grupo(S.ags,"data").get(t)||[]).filter(a=>a.status!=="cancelado").sort(byHora);
  const feitas=hoje.filter(a=>a.status==="realizado").length;
  const porSt=grupo(S.pags,"status");const pend=porSt.get("pendente")||[];const venc=pend.filter(p=>p.vencimento&&p.vencimento<t);
  const aval=porSt.get("pago")||[];
  const receb=aval.concat(porSt.get("validado")||[]).filter(p=>(p.pagoEm||"").startsWith(mes));
  const sum=a=>a.reduce((s,p)=>s+(Number(p.valor)||0),0);
  /* Pacotes na última sessão (ainda válidos) ou concluídos há pouco, sem outro pacote ativo. Os já encerrados
     no sistema antigo não entram: seriam milhares de avisos velhos. Mostra só os mais recentes. */
  const acabandoTodos=memo("acabando",[S.pacotes,S.ags,t],()=>S.pacotes.filter(p=>{if(p.status==="cancelado")return false;const sd=saldo(p);if(sd===1)return!p.validade||p.validade>=t;
    if(sd!==0)return false;const ult=(grupo(S.ags,"pacoteId").get(p.id)||[]).filter(a=>a.status==="realizado").map(a=>a.data).sort().pop();if(!ult||ult<addDays(t,-30))return false;
    return!(grupo(S.pacotes,"clienteId").get(p.clienteId)||[]).some(o=>o.id!==p.id&&pacoteAtivo(o))}).sort((x,y)=>String(y.criadoEm||"").localeCompare(String(x.criadoEm||""))));
  const acabando=acabandoTodos.slice(0,6);
  const amanha=addDays(t,1);const amanhaN=(grupo(S.ags,"data").get(amanha)||[]).filter(a=>a.status==="agendado");
  const aFazer=hoje.filter(a=>ABERTO(a.status));
  const lista=S.pnSes==="fazer"?aFazer:S.pnSes==="feitas"?hoje.filter(a=>a.status==="realizado"):hoje;const limSes=S.pnMais?lista.length:8;
  const pacTab=acabando.length?`<div class="card"><div class="card-head"><h2>Pacotes na última sessão</h2><span>ofereça a renovação</span></div><div class="list">${acabando.map(p=>`<div class="li"><div class="who"><b>${esc(cli(p.clienteId)?.nome||"Cliente")}: ${saldo(p)===0?"pacote concluído":"última sessão do pacote"}</b><small>${esc(p.nome)}</small></div><button class="btn sm" data-act="openCli" data-id="${esc(p.clienteId)}">Ficha</button></div>`).join("")}${acabandoTodos.length>acabando.length?`<div class="li"><div class="who"><small>e mais ${acabandoTodos.length-acabando.length} pacote(s) na última sessão</small></div><button class="btn sm ghost" data-act="vdTab" data-t="pacotes" data-go="1">Ver todos</button></div>`:""}</div></div>`:"";
  const metaTab=(pode("financeiro")?(()=>{const meta=+S.config.metaMensal||0;const fat=sumV(vendasDe("mes"));const pct=meta?Math.min(100,fat/meta*100):0;
        return meta?`<div class="card"><div class="card-head"><h2>Meta de ${esc(monthName(mesAtual()))}</h2><a href="#financeiro" class="btn sm ghost">Financeiro</a></div><p style="margin:0 0 8px"><b class="num">${BRL(fat)}</b> de ${BRL(meta)} vendidos</p><div class="meta-bar ${fat>=meta?"ok":""}"><i style="width:${pct}%"></i></div><small style="color:var(--muted)">${Math.round(fat/meta*100)}% da meta${fat<meta?` · faltam ${BRL(meta-fat)}`:""}</small></div>`:""})():"")+(pode("pacotes")&&!vende?(()=>{const vs=vendasDe("mes");const eq=S.config.profissionais.filter(p=>p.ativo!==false&&(+p.metaVendas>0||vs.some(v=>v.vendedorId===p.id)));if(!eq.length)return"";
        const lin=eq.map(p=>{const mv=vs.filter(v=>v.vendedorId===p.id);return{p,v:sumV(mv),n:mv.length,meta:+p.metaVendas||0}}).sort((a,b)=>b.v-a.v);const medal=["🥇","🥈","🥉"];
        return `<div class="card"><div class="card-head"><h2>Vendas da equipe em ${esc(monthName(mesAtual()))}</h2><a href="#relatorios" class="btn sm ghost" data-act="relVendas">Detalhes</a></div><div class="list rank">${lin.map((x,i)=>`<div class="li"><span class="rank-pos" aria-label="${i+1}º lugar">${x.v>0&&i<3?medal[i]:`${i+1}º`}</span><div class="who"><b>${esc(x.p.nome)}</b><small>${x.n} venda${x.n===1?"":"s"} · ${BRL(x.v)}${x.meta?` de ${BRL(x.meta)}`:""}</small>${x.meta?`<div class="meta-bar ${x.v>=x.meta?"ok":""}" style="height:6px;margin-top:5px"><i style="width:${Math.min(100,x.v/x.meta*100)}%"></i></div>`:""}</div>${x.meta?`<span class="num">${Math.round(x.v/x.meta*100)}%</span>`:""}</div>`).join("")}</div></div>`})():"");
  const anivTab=pode("clientes")?(()=>{const an=anivEntre(t,addDays(t,6));if(!an.length)return"";return `<div class="card"><div class="card-head"><h2>Aniversariantes</h2><span>próximos 7 dias</span></div><div class="list">${an.slice(0,6).map(({c,d,idade})=>{const wa=waTo(c.tel,msgAniv(c));return `<div class="li"><div class="who"><b>${esc(c.nome)}${d===t?` <span class="pill realizado">Hoje</span>`:""}</b><small>${esc(fmtShort(d))} · ${idade} anos</small></div>${wa?`<a class="btn sm" href="${esc(wa)}" target="_blank" rel="noopener">Parabéns</a>`:""}</div>`}).join("")}</div></div>`})():"";
  const estTab=pode("estoque")?(()=>{const b=prodBaixo();if(!b.length)return"";return `<div class="card"><div class="card-head"><h2>Estoque baixo</h2><a href="#estoque" class="btn sm ghost">Estoque</a></div><div class="list">${b.slice(0,6).map(p=>`<div class="li"><div class="who"><b>${esc(p.nome)}</b><small>Restam ${fmtQ(saldoProd(p.id))} ${esc(p.unidade||"un")} · mínimo ${fmtQ(+p.minimo)}</small></div></div>`).join("")}</div></div>`})():"";
  const painelAbas={pacotes:pacTab,meta:metaTab,aniv:anivTab,estoque:estTab};
  const abasResumo=[["pacotes","Pacotes"],["meta","Meta e equipe"],["aniv","Aniversários"],["estoque","Estoque"]].filter(([k])=>painelAbas[k]);
  const abaSel=painelAbas[S.pnTab]?S.pnTab:(abasResumo[0]||[])[0];
  return `<div class="page-head"><div><h1>${(h=>h<12?"Bom dia":h<18?"Boa tarde":"Boa noite")(new Date().getHours())}${S.me?.nome?`, ${esc(S.me.nome.split(" ")[0])}`:""}</h1><p>${esc(fmtDateLong(t))}</p></div>
    <div class="row"><button class="btn" data-act="newCli">Nova cliente</button><button class="btn primary" data-act="newAg">Novo agendamento</button></div></div>
  ${papelReal()==="admin"&&S.me&&!S.me.doisFatores?`<div class="note warn" style="margin-bottom:12px">Seu login de administração está sem a verificação em 2 etapas. <button type="button" class="btn sm" data-act="doisFatores">Ligar 2 etapas agora</button> mesmo que descubram sua senha, não conseguem entrar.</div>`:""}
  ${comunicadosCard()}
  ${vende?kpisVendas(hoje,feitas,venc):""}
  ${vende||pode("pagamentos")?"":`<div class="kpis"><div class="kpi"><label>Sessões hoje</label><b>${hoje.length}</b><small>${feitas} realizada${feitas===1?"":"s"}</small></div><div class="kpi"><label>Amanhã</label><b>${(grupo(S.ags,"data").get(amanha)||[]).filter(a=>a.status!=="cancelado").length}</b><small>${amanhaN.length} a confirmar</small></div></div>`}
  ${pode("pagamentos")&&!vende?`<div class="kpis">
    <div class="kpi"><label>Sessões hoje</label><b>${hoje.length}</b><small>${feitas} realizada${feitas===1?"":"s"}</small></div>
    <div class="kpi ${venc.length?"alert":""}"><label>A receber</label><b>${BRL(sum(pend))}</b><small>tudo em aberto · ${venc.length} vencida${venc.length===1?"":"s"}${venc.length?` (${BRL(sum(venc))})`:""}</small></div>
    <div class="kpi"><label>Aguardando validação</label><b>${BRL(sum(aval))}</b><small>${aval.length} pagamento${aval.length===1?"":"s"} para conferir</small></div>
    <div class="kpi"><label>Recebido em ${esc(monthName(mes))}</label><b>${BRL(sum(receb))}</b><small>${(n=>`${n} de ${receb.length} validado${n===1?"":"s"}`)(receb.filter(p=>p.status==="validado").length)} · ${dezena(t)}ª dezena ${BRL(sum(receb.filter(p=>mesmaDezena(p.pagoEm,t))))}</small></div>
  </div>`:""}
  ${agoraCard({sum,aval,venc,t,vende})}
  <div class="grid2">
    <div class="card"><div class="card-head"><h2>Sessões de hoje</h2>${hoje.length?`<div class="seg" role="group" aria-label="Filtrar sessões">${[["todas",`Todas ${hoje.length}`],["fazer",`A fazer ${aFazer.length}`],["feitas",`Feitas ${feitas}`]].map(([k,l])=>`<button type="button" class="${(S.pnSes||"todas")===k?"on":""}" data-act="pnSes" data-f="${k}">${l}</button>`).join("")}</div>`:`<a href="#agenda" class="btn sm ghost">Abrir agenda</a>`}</div>
      ${loading("ags")?`<div class="empty">Carregando…</div>`:hoje.length?(lista.length?`<div class="list">${lista.slice(0,limSes).map(liSessao).join("")}</div>`:`<div class="empty">Nenhuma sessão neste filtro.</div>`)+`<div class="more">${lista.length>limSes?`<button type="button" class="btn sm ghost" data-act="pnMais">Mostrar as ${lista.length} sessões</button> `:""}<a href="#agenda" class="btn sm ghost">Abrir a agenda →</a></div>`:`<div class="empty"><b>Nenhuma sessão hoje</b>Use “Novo agendamento” para marcar a primeira.</div>`}
    </div>
    <div class="stack">
      ${XT?XT.cardPainel()+XT.cardGoogle():""}
      ${XV?XV.cardOfertas():""}
      ${XR?XR.cardMinhaArea():""}
      ${abasResumo.length?`<div class="stack">${abasResumo.length>1?`<div class="seg wrap" role="tablist" aria-label="Resumo">${abasResumo.map(([k,l])=>`<button type="button" role="tab" aria-selected="${abaSel===k}" class="${abaSel===k?"on":""}" data-act="pnTab" data-t="${k}">${l}</button>`).join("")}</div>`:""}${painelAbas[abaSel]}</div>`:""}
    </div>
  </div>`};
function liSessao(a){const c=cli(a.clienteId);const al=alertas(c).filter(x=>x.s==="contra");
  const aberto=ABERTO(a.status);const id=esc(a.id);
  const prim=aberto?(a.tipo==="avaliacao"?`<button class="btn sm primary" data-act="compareceu" data-id="${id}">Compareceu</button>`:`<button class="btn sm primary" data-act="registro" data-id="${id}">Registrar</button>`):`<button class="btn sm ghost" data-act="openAg" data-id="${id}">Abrir</button>`;
  const mais=menuMais([a.status==="agendado"?`<button type="button" role="menuitem" data-act="confirmar" data-id="${id}">Confirmar presença</button>`:"",aberto?`<button type="button" role="menuitem" data-act="openAg" data-id="${id}">Abrir agendamento</button>`:""]);
  return `<div class="li"><span class="t">${esc(a.hora)}</span><div class="who"><b>${esc(c?.nome||"Cliente removida")}${waIcone(c)}${tagIcones(c,a)} ${c?.fototipo?`<span class="pill foto">Fototipo ${esc(c.fototipo)}</span>`:""} ${al.length?`<span class="pill contra" title="${esc(al.map(x=>x.l).join("; "))}">Contraindicação</span>`:""}</b>
    <small>${esc(agDesc(a))} · ${esc(prof(a.profissionalId)?.nome||"Sem profissional")}${sala(a.salaId)?" · "+esc(sala(a.salaId).nome):""}</small></div>
    <span class="pill ${esc(a.status)}">${esc(ST_AG[a.status]||a.status)}</span>${XV?XV.pillOferta(a):""}
    <div class="row acoes">${prim}${mais||'<span class="mm-vazio"></span>'}</div></div>`}

/* Menu "⋯": ações de uso eventual ficam a um clique, sem disputar espaço com a ação principal. */
function menuMais(itens,rotulo="⋯",aria="Mais ações"){const l=itens.filter(Boolean);if(!l.length)return"";
  return `<details class="menu-mais"><summary class="btn sm ghost" aria-label="${esc(aria)}">${rotulo}</summary><div class="menu-box" role="menu">${l.join("")}</div></details>`}
document.addEventListener("click",e=>{document.querySelectorAll("details.menu-mais[open]").forEach(d=>{if(!d.contains(e.target)||e.target.closest("[role=menuitem]"))d.open=false})});
/* O menu abre em posição fixa: tabelas com rolagem não o cortam e, perto do fim da tela, ele abre para cima. */
document.addEventListener("toggle",e=>{const d=e.target;if(!d.matches||!d.matches("details.menu-mais"))return;const box=d.querySelector(".menu-box");if(!box)return;
  if(!d.open){box.style.cssText="";return}
  const r=d.querySelector("summary").getBoundingClientRect();box.style.position="fixed";const h=box.offsetHeight,w=box.offsetWidth;
  box.style.top=(r.bottom+h+8>innerHeight&&r.top>h+8?r.top-h-4:r.bottom+4)+"px";box.style.left=Math.max(8,Math.min(innerWidth-w-8,r.right-w))+"px";box.style.right="auto"},true);
window.addEventListener("scroll",()=>document.querySelectorAll("details.menu-mais[open]").forEach(d=>{d.open=false}),true);
document.addEventListener("keydown",e=>{if(e.key==="Escape")document.querySelectorAll("details.menu-mais[open]").forEach(d=>{d.open=false;d.querySelector("summary")?.focus()})});

/* "Precisa de você agora": tudo que está pendente hoje, num bloco só, na ordem de urgência. */
function agoraCard({sum,aval,venc,t,vende}){const L=[];
  const item=(s,tit,det,btn)=>L.push(`<div class="li"><span class="dot ${s}" aria-hidden="true"></span><div class="who"><b>${tit}</b>${det?`<small>${det}</small>`:""}</div>${btn}</div>`);
  const pl=(n,u,m)=>`${n} ${n===1?u:m}`;
  if(pode("pagamentos")){
    const mp=S.monitor.find(m=>m.id==="mercadopago"&&m.falhando);
    if(mp)item("bad",`Mercado Pago sem conferência desde ${esc(acessoTxt(mp.desde))}`,`${esc(mp.texto)} Um pagamento pode não aparecer como pago: confira no Mercado Pago antes de cobrar.`,mp.motivo==="credencial"&&papelReal()==="admin"?`<button class="btn sm primary" data-act="cfgGo" data-t="integracoes" data-sub="pagamentos">Arrumar</button>`:"");
    for(const p of S.pedSite.filter(p=>p.semConferencia&&p.status==="expirado"))item("bad",`Pedido do site de ${esc(p.nome)} (${BRL(p.total)}) venceu sem conferência`,"A conferência falhou e o sistema não sabe se foi pago.",`<button class="btn sm primary" data-act="mpPedido" data-id="${esc(p.id)}">Conferir</button>`)}
  if(pode("agenda")){
    const l=agsEmAberto();if(l.length){const dias=new Set(l.map(a=>a.data)).size;item("bad",`${pl(l.length,"horário","horários")} de dias anteriores ainda em aberto`,`${pl(dias,"dia","dias")}. Marque Realizado ou Faltou para manter o saldo de sessões e as faltas corretos.`,`<button class="btn sm primary" data-act="agAbertos">Resolver</button>`)}
    const d=proxDiaAtend();const ls=paraConfirmar(d);const ok=ls.filter(a=>a.status==="confirmado").length;
    if(ls.length&&ok<ls.length)item("warn",`${d===addDays(t,1)?"Amanhã":esc(fmtDateLong(d))}: ${ok} de ${pl(ls.length,"agendamento confirmado","agendamentos confirmados")}`,"",`<button class="btn sm primary" data-act="confirmar" data-date="${esc(d)}">Confirmar agora</button>`);
    const esp=esperaAtivas().filter(e=>!jaAgendada(e)).length;if(esp)item("","Lista de espera",`${pl(esp,"cliente aguardando","clientes aguardando")} um horário`,`<button class="btn sm" data-act="espera">Ver</button>`)}
  if(pode("pagamentos")){
    if(aval.length)item("warn",`${pl(aval.length,"pagamento","pagamentos")} para validar`,`${vende?"":BRL(sum(aval))+" · "}PIX e cartão marcados como pagos`,`<button class="btn sm" data-act="pagIr" data-f="validar">Validar</button>`);
    if(venc.length){const mais=venc.reduce((m,p)=>p.vencimento<m?p.vencimento:m,venc[0].vencimento);item("bad",`${pl(venc.length,"cobrança vencida","cobranças vencidas")}`,`${vende?"":BRL(sum(venc))+" · "}a mais antiga venceu há ${diasAtraso(mais)} dia${diasAtraso(mais)===1?"":"s"}`,`<button class="btn sm" data-act="pagIr" data-f="vencidos">Ver</button>`)}}
  if(pode("comercial")){
    const cont=S.leads.filter(l=>l.proximoContato&&l.proximoContato<=t&&!["convertido","descartado"].includes(l.etapa));
    if(cont.length)item("",`${pl(cont.length,"contato de lead","contatos de leads")} para hoje ou atrasado${cont.length===1?"":"s"}`,cont.slice(0,4).map(l=>esc((l.nome||"").split(" ")[0])).join(", "),`<a class="btn sm" href="#comercial">Ver</a>`);
    const sc=semContrato().length;
    if(pode("pacotes")){const cp=agsSemPacote().length+avulsasAConferir().length+avulsasSemCobranca().length;if(cp)item("warn",`${pl(cp,"sessão","sessões")} para conferir`,"Horário sem pacote, cobrança avulsa de quem tem pacote ou sessão sem cobrança.",`<button class="btn sm" data-act="vdTab" data-t="pendencias" data-go="1">Conferir</button>`)}
    if(sc)item("",`${pl(sc,"venda","vendas")} sem contrato assinado`,"",`<button class="btn sm" data-act="vdTab" data-t="pendencias" data-go="1">Ver</button>`)}
  return `<div class="card agora"><div class="card-head"><h2>Precisa de você agora${L.length?` <span class="cnt">${L.length}</span>`:""}</h2><span>${L.length?"o que está pendente, em ordem de urgência":""}</span></div>${L.length?`<div class="list">${L.join("")}</div>`:`<div class="empty">Nada pendente agora.</div>`}</div>`}
/* ----- Agenda ----- */
// Sessões em sequência ficam uma exatamente abaixo da outra (a escala comporta um cartão de 5 min).
// Só quando duas sessões realmente se cruzam no horário é que ficam lado a lado, cada uma numa faixa.
function faixasAg(lista){const out={};const evs=lista.map(a=>{const s=toMin(a.hora);return{id:a.id,s,e:Math.max(s+(Number(a.duracao)||30),s+Math.ceil(EV_MIN/PX))}}).sort((x,y)=>x.s-y.s||y.e-x.e);
  let grupo=[],fim=-1,faixas=[];const fecha=()=>{grupo.forEach(g=>{out[g.id]={i:g.i,n:faixas.length}});grupo=[];faixas=[]};
  for(const ev of evs){if(ev.s>=fim&&grupo.length)fecha();let i=faixas.findIndex(f=>f<=ev.s);if(i<0){i=faixas.length;faixas.push(0)}faixas[i]=ev.e;ev.i=i;grupo.push(ev);fim=Math.max(fim,ev.e)}
  if(grupo.length)fecha();return out}
V.agenda=function(){
  const d=S.agDate,mode=S.agMode;
  const profs=profsAgenda(),salas=S.config.salas;
  let label;let cols;
  if(mode==="dia"){label=fmtDateLong(d);
    if(S.agGroup==="sala")cols=(salas.length?salas:[{id:"",nome:"Agenda"}]).map(s=>({key:s.id,name:s.nome,date:d,filter:a=>s.id?a.salaId===s.id:true}));
    else cols=(profs.length?profs.filter(p=>!S.agProf||p.id===S.agProf):[{id:"",nome:"Agenda"}]).map(p=>({key:p.id,name:p.nome,color:p.cor,date:d,filter:a=>p.id?a.profissionalId===p.id:true}));
    if(S.agGroup!=="sala"&&profs.length&&!S.agProf){cols.push({key:"_none",name:"Sem profissional",date:d,filter:a=>!prof(a.profissionalId),hideEmpty:true})}
  }else{const dt=parseYmd(d);const wd=(dt.getDay()+6)%7;const mon=addDays(d,-wd);
    label=`${parseYmd(mon).toLocaleDateString("pt-BR",{day:"numeric",month:"short"})} a ${parseYmd(addDays(mon,6)).toLocaleDateString("pt-BR",{day:"numeric",month:"short",year:"numeric"})}`;
    cols=[0,1,2,3,4,5,6].map(i=>{const dd=addDays(mon,i);return{key:dd,name:fmtShort(dd),date:dd,today:dd===today(),filter:a=>!S.agProf||a.profissionalId===S.agProf}})}
  const dayAgs=S.ags.filter(a=>cols.some(c=>c.date===a.data));
  cols=cols.filter(c=>!c.hideEmpty||dayAgs.some(a=>a.data===c.date&&a.status!=="cancelado"&&c.filter(a)));
  const H=(DAY_END-DAY_START)*PX;
  const times=[];for(let m=DAY_START;m<=DAY_END;m+=60)times.push(`<div style="top:${(m-DAY_START)*PX}px">${fromMin(m)}</div>`);
  const nowM=new Date().getHours()*60+new Date().getMinutes();
  const colHtml=cols.map(c=>{
    let slots="";for(let m=DAY_START;m<DAY_END;m+=PASSO_AG){slots+=`<div class="ag-slot ${m%60?(m%30?"q":"half"):""}" style="top:${(m-DAY_START)*PX}px;height:${PASSO_AG*PX}px" data-act="newAg" data-date="${c.date}" data-hora="${fromMin(m)}" ${mode==="dia"&&S.agGroup==="prof"&&c.key&&c.key!=="_none"?`data-prof="${esc(c.key)}"`:""} ${mode==="dia"&&S.agGroup==="sala"&&c.key?`data-sala="${esc(c.key)}"`:""} ${mode==="semana"&&S.agProf?`data-prof="${esc(S.agProf)}"`:""} title="Agendar às ${fromMin(m)}"></div>`}
    const doCol=dayAgs.filter(a=>a.data===c.date&&a.status!=="cancelado"&&c.filter(a));const fx=faixasAg(doCol);c.faixas=Math.max(1,...Object.values(fx).map(f=>f.n));
    const evs=doCol.map(a=>{const cl=cli(a.clienteId);const p=prof(a.profissionalId);const f=fx[a.id]||{i:0,n:1};const pos=f.n>1?`;left:calc(${(f.i/f.n*100).toFixed(3)}% + 2px);right:auto;width:calc(${(100/f.n).toFixed(3)}% - 4px)`:"";
      const top=(toMin(a.hora)-DAY_START)*PX,h=Math.max(EV_MIN,(Number(a.duracao)||30)*PX-2);const conf=conflitos(a).length>0;
      return `<div class="ev ${esc(a.status)} ${conf?"conflito":""} ${h<30?"curto":""}" style="--evc:${esc(p?.cor||"#0D7A72")};top:${top}px;height:${h}px${pos}" data-act="agFicha" data-id="${esc(a.id)}" title="${esc(a.hora+" "+(cl?.nome||"")+" · "+agDesc(a))}">
        <span class="st ${esc(a.status)}"></span><b>${esc(a.hora)} ${waIcone(cl)}${esc(cl?.nome||"Cliente removida")}${tagIcones(cl,a)}</b>${h>34?`<small>${esc(agDesc(a))}</small>`:""}${h>50?`<small>${esc(mode==="semana"?(p?.nome||""):(S.agGroup==="sala"?(p?.nome||""):(sala(a.salaId)?.nome||"")))}</small>`:""}</div>`}).join("");
    let off="";
    const offBox=(a,z)=>{a=Math.max(DAY_START,a);z=Math.min(DAY_END,z);return z>a?`<div class="ag-off" style="top:${(a-DAY_START)*PX}px;height:${(z-a)*PX}px"></div>`:""};
    {const pidH=mode==="dia"&&S.agGroup==="prof"?(c.key&&c.key!=="_none"?c.key:""):(mode==="semana"&&S.agProf?S.agProf:"");let cur=DAY_START;intervalos(c.date,pidH).forEach(([a,z])=>{off+=offBox(cur,a);cur=Math.max(cur,z)});off+=offBox(cur,DAY_END)}
    const blqProf=mode==="dia"&&S.agGroup==="prof"?(c.key&&c.key!=="_none"?c.key:undefined):(mode==="semana"&&S.agProf?S.agProf:undefined);
    const blks=blqDoDia(c.date,blqProf).map(b=>{const[a0,z0]=blqFaixa(b);const a=Math.max(DAY_START,a0),z=Math.min(DAY_END,z0);if(z<=a)return"";
      return `<div class="ag-blk" style="top:${(a-DAY_START)*PX}px;height:${Math.max(22,(z-a)*PX-2)}px" data-act="openBlk" data-id="${esc(b.id)}" title="${esc(b.motivo||"Bloqueio")}"><b>${esc(b.motivo||"Bloqueado")}</b><small>${b.diaInteiro?"Dia inteiro":esc(b.horaIni+" às "+b.horaFim)}${b.profissionalId?"":" · clínica toda"}</small></div>`}).join("");
    const now=c.date===today()&&nowM>=DAY_START&&nowM<=DAY_END?`<div class="ag-now" style="top:${(nowM-DAY_START)*PX}px"></div>`:"";
    return `<div class="ag-col" style="height:${H}px">${off}${slots}${blks}${evs}${now}</div>`}).join("");
  const canc=dayAgs.filter(a=>a.status==="cancelado").length;
  const colMin=mode==="dia"?170:120;
  return `<div class="page-head"><div><h1>Agenda</h1><p>Clique num horário livre para agendar. Áreas listradas estão fora do horário de atendimento.</p></div><div class="row"><button class="btn" data-act="confirmar">Confirmar agendamentos${(n=>n?` <span class="badge">${n}</span>`:"")(paraConfirmar(proxDiaAtend()).filter(a=>a.status==="agendado").length)}</button>${menuMais([`<button type="button" role="menuitem" data-act="espera">Lista de espera${(n=>n?` <span class="badge">${n}</span>`:"")(esperaAtivas().filter(e=>!jaAgendada(e)).length)}</button>`,`<button type="button" role="menuitem" data-act="buscaHor">Buscar horário livre</button>`,`<button type="button" role="menuitem" data-act="agCli">Agenda da cliente</button>`,`<button type="button" role="menuitem" data-act="newBlk" data-date="${esc(d)}">Bloquear horário</button>`],"Mais ▾","Mais ações da agenda").replace('btn sm ghost','btn')}<button class="btn primary" data-act="newAg">Novo agendamento</button></div></div>
  ${faixaAbertos()}
  <div class="ag-bar">
    <div class="row"><button class="btn sm" data-act="agNav" data-d="-1" aria-label="Anterior">‹</button><button class="btn sm" data-act="agToday">Hoje</button><button class="btn sm" data-act="agNav" data-d="1" aria-label="Próximo">›</button></div>
    <input type="date" id="agDatePick" value="${d}" style="width:auto" aria-label="Escolher data">
    <span class="ag-date grow">${esc(label)}</span>
    <div class="seg"><button class="${mode==="dia"?"on":""}" data-act="agMode" data-m="dia">Dia</button><button class="${mode==="semana"?"on":""}" data-act="agMode" data-m="semana">Semana</button></div>
    ${mode==="dia"?`<div class="seg"><button class="${S.agGroup==="prof"?"on":""}" data-act="agGroup" data-g="prof">Profissionais</button><button class="${S.agGroup==="sala"?"on":""}" data-act="agGroup" data-g="sala">Salas</button></div>`:""}
    <select id="agProfSel" style="width:auto" aria-label="Filtrar profissional"><option value="">Todas as profissionais</option>${profs.map(p=>`<option value="${esc(p.id)}" ${S.agProf===p.id?"selected":""}>${esc(p.nome)}</option>`).join("")}</select>
  </div>
  <div class="ag-wrap" style="max-height:72vh">
    <div class="ag-grid" style="grid-template-columns:56px ${cols.map(c=>{const n=Math.min(c.faixas||1,4);return `minmax(${colMin*(n>1?Math.min(n,3)*.75:1)}px,${n}fr)`}).join(" ")}">
      <div class="ag-head"><div></div>${cols.map(c=>`<div class="${c.today?"today":""}">${c.color?`<span class="dot" style="background:${esc(c.color)}"></span>`:""}<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-transform:capitalize">${esc(c.name)}</span></div>`).join("")}</div>
      <div class="ag-times" style="height:${H}px">${times.join("")}</div>${colHtml}
    </div>
  </div>
  <div class="legend"><span><i class="st agendado" style="width:8px;height:8px;border-radius:50%;display:inline-block"></i>Agendado</span><span><i class="st confirmado" style="width:8px;height:8px;border-radius:50%;display:inline-block"></i>Confirmado</span><span><i class="st compareceu" style="width:8px;height:8px;border-radius:50%;display:inline-block"></i>Compareceu</span><span><i class="st andamento" style="width:8px;height:8px;border-radius:50%;display:inline-block"></i>Em andamento</span><span><i class="st realizado" style="width:8px;height:8px;border-radius:50%;display:inline-block"></i>Realizado</span><span><i class="st faltou" style="width:8px;height:8px;border-radius:50%;display:inline-block"></i>Faltou</span><span>Borda vermelha: conflito de profissional ou sala</span><span>Tracejado: horário bloqueado</span>${canc?`<span>${canc} cancelado${canc===1?"":"s"} oculto${canc===1?"":"s"}</span>`:""}</div>`};

/* ----- Clientes ----- */
const SALDO_OPC=[["1","Última sessão"],["2","De 2 a 5 sessões"],["6","6 sessões ou mais"]];
const noSaldo=(k,n)=>k==="1"?n===1:k==="2"?n>=2&&n<=5:n>=6;
const VIS_OPC=[["30","Nos últimos 30 dias"],["60","Nos últimos 60 dias"],["m60","Há mais de 60 dias"],["m90","Há mais de 90 dias"],["m180","Há mais de 6 meses"],["m365","Há mais de 1 ano"],["nunca","Nunca veio"]];
const vencidasCli=()=>memo("vencCli",[S.pags,today()],()=>new Set(S.pags.filter(p=>pagStatus(p)==="vencido").map(p=>p.clienteId)));
// Pacote, saldo, última visita, parcela vencida e aplicadora. Os filtros valem juntos.
function filtroCli(){const{cfPac:fp,cfSaldo:fs,cfVis:fv,cfApl:fa}=S,fc=pode("pagamentos")?S.cfVenc:"";if(!fp&&!fs&&!fv&&!fc&&!fa)return()=>true;
  const t=today(),lim=fv&&fv!=="nunca"?addDays(t,-digits(fv)):"",venc=fc?vencidasCli():null;
  return c=>{if(fp||fs){const at=(grupo(S.pacotes,"clienteId").get(c.id)||[]).filter(pacoteAtivo);
      if(fp==="ativo"&&!at.length||fp==="sem"&&at.length||fp==="vit"&&!at.some(p=>p.vitalicio))return false;
      if(fs){const n=at.reduce((s,p)=>s+saldoN(p),0);if(!noSaldo(fs,n))return false}}
    if(fc&&venc.has(c.id)!==(fc==="sim"))return false;
    if(fv||fa){const fe=(grupo(S.ags,"clienteId").get(c.id)||[]).filter(a=>a.status==="realizado");
      if(fa&&!fe.some(a=>a.profissionalId===fa))return false;
      if(fv){const u=fe.reduce((m,a)=>a.data>m?a.data:m,"");if(fv==="nunca"?u:!u||(fv[0]==="m"?u>=lim:u<lim))return false}}
    return true}}
function cliFiltradas(){const q=S.cliSearch.trim().toLowerCase();const qd=digits(q);const fl=S.cliFil||"";const mes=today().slice(5,7);const passa=filtroCli();
  return S.clientes.filter(c=>(!q||(c.nome||"").toLowerCase().includes(q)||(c.nomeSocial||"").toLowerCase().includes(q)||(c.email||"").toLowerCase().includes(q)||(qd&&(digits(c.tel).includes(qd)||digits(c.cpf).includes(qd))))&&(!S.cliOri||c.origem===S.cliOri)&&passa(c)&&(
    !fl||(fl==="prospect"&&c.prospect)||(fl==="semanam"&&!c.anamneseData)||(fl==="aniv"&&c.nasc&&c.nasc.slice(5,7)===mes)||(fl==="menor"&&menor(c))||(fl.startsWith("tag_")&&c.tags?.[fl.slice(4)]))).sort((a,b)=>(a.nome||"").localeCompare(b.nome||"","pt-BR"))}
const selF=(k,nome,todas,l)=>`<select id="${k}" class="filtro" aria-label="${esc(nome)}" style="width:auto">${opt("",todas,!S[k])}${l.map(([v,x])=>opt(v,x,S[k]===v)).join("")}</select>`;
// Quem já atendeu alguém, inclusive quem saiu da equipe.
const aplicadorasFiltro=()=>memo("aplFil",[S.config.profissionais,S.ags],()=>{const com=new Set(S.ags.filter(a=>a.status==="realizado").map(a=>a.profissionalId));return S.config.profissionais.filter(p=>com.has(p.id)||funcaoOf(p)==="aplicadora"&&p.ativo!==false).map(p=>[p.id,`Atendida por ${p.nome}${p.ativo===false?" (inativa)":""}`])});
V.clientes=function(){
  if(S.selCli){const c=cli(S.selCli);if(c)return ficha(c);S.selCli=null}
  const list=ordenar(cliFiltradas(),"cli",{nome:c=>nomeExib(c),tel:c=>digits(c.tel),foto:c=>c.fototipo,ori:c=>c.origem,prox:c=>{const n=proxSessao(c.id);return n?n.data+" "+n.hora:""},
    pac:c=>(grupo(S.pacotes,"clienteId").get(c.id)||[]).filter(p=>pacoteAtivo(p)).reduce((s,p)=>s+(p.vitalicio?999:saldo(p)),0)||"",ult:c=>ultVenda(c.id),al:c=>{const a=alertas(c);return a.filter(x=>x.s==="contra").length*100+a.length}});const fl=S.cliFil||"";const pg=paginar(list,"cli");
  return `<div class="page-head"><div><h1>Clientes</h1><p>${S.clientes.length} cadastrada${S.clientes.length===1?"":"s"}${list.length!==S.clientes.length?` · ${list.length} no filtro`:""}</p></div><div class="row">${papel()==="admin"||papel()==="gerente"?`<button class="btn" data-act="impCli">Importar</button><button class="btn" data-act="cliCsv">Exportar CSV</button>`:""}<button class="btn primary" data-act="newCli">Nova cliente</button></div></div>
  <div class="row filtros-cli"><input type="search" id="cliSearch" placeholder="Buscar por nome, telefone, CPF ou e-mail" value="${esc(S.cliSearch)}">${selF("cfPac","Pacote","Qualquer pacote",[["ativo","Com pacote ativo"],["sem","Sem pacote ativo"],["vit","Vitalícias"]])}${selF("cfSaldo","Saldo de sessões","Qualquer saldo",SALDO_OPC)}${selF("cfVis","Última visita","Qualquer última visita",VIS_OPC)}${pode("pagamentos")?selF("cfVenc","Parcela vencida","Com ou sem parcela vencida",[["sim","Com parcela vencida"],["nao","Sem parcela vencida"]]):""}${selF("cfApl","Aplicadora","Qualquer aplicadora",aplicadorasFiltro())}<select id="cliFil" aria-label="Situação do cadastro" style="width:auto">${[["","Qualquer situação"],["prospect","Em avaliação"],["semanam","Sem anamnese"],["aniv","Aniversariantes do mês"],["menor","Menores de idade"],...TAGS_CLI.map(([k,l])=>["tag_"+k,"Tag: "+l])].map(([v,l])=>opt(v,l,v===fl)).join("")}</select><select id="cliOri" aria-label="Mídia" style="width:auto"><option value="">Todas as mídias</option>${[...new Set(S.clientes.map(c=>c.origem).filter(Boolean))].sort().map(o=>opt(o,o,o===S.cliOri)).join("")}</select>${S.cliSearch||S.cliFil||S.cliOri||S.cfPac||S.cfSaldo||S.cfVis||S.cfVenc||S.cfApl?`<button type="button" class="btn sm ghost" data-act="cliLimpa">Limpar filtros</button>`:""}</div>
  ${loading("clientes")?`<div class="empty">Carregando…</div>`:!S.clientes.length?`<div class="card empty"><b>Nenhuma cliente cadastrada</b>Cadastre a primeira com fototipo e anamnese para liberar os agendamentos.</div>`:
  `<div class="tbl-wrap"><table data-pag="1"><thead><tr>${thO("cli","nome","Nome",{c:"nome",d:1})}${thO("cli","tel","Telefone")}${thO("cli","foto","Fototipo")}${thO("cli","ori","Mídia")}${thO("cli","prox","Próxima sessão")}${thO("cli","pac","Pacote")}${thO("cli","ult","Última venda")}${thO("cli","al","Alertas")}</tr></thead><tbody>
  ${pg[0].map(c=>{const nx=proxSessao(c.id);const pk=(grupo(S.pacotes,"clienteId").get(c.id)||[]).filter(p=>pacoteAtivo(p));const al=alertas(c);const contra=al.filter(x=>x.s==="contra").length;
    return `<tr class="click" data-act="openCli" data-id="${esc(c.id)}"><td><b>${esc(nomeExib(c))}</b>${waIcone(c)} ${TAGS_CLI.filter(([k,,g])=>g==="fin"&&c.tags?.[k]).map(([,l])=>`<span class="pill vencido">${esc(l)}</span>`).join("")} ${c.prospect?`<span class="pill">Em avaliação</span>`:""}</td><td class="num">${esc(c.tel||"—")}</td><td>${c.fototipo?`<span class="pill foto">${esc(c.fototipo)}</span>`:"—"}</td><td>${esc(c.origem||"—")}</td>
    <td>${nx?`${fmtDate(nx.data)} ${esc(nx.hora)}`:"—"}</td><td>${pacotesResumo(pk)}</td><td>${fmtDate(ultVenda(c.id))}</td>
    <td>${contra?`<span class="pill contra">${contra} contraindicação${contra>1?"ões":""}</span>`:al.length?`<span class="pill atencao">${al.length} atenção</span>`:`<span class="pill realizado">Ok</span>`}</td></tr>`}).join("")}
  ${!list.length?`<tr><td colspan="8" class="empty">Nenhuma cliente encontrada com esses filtros.</td></tr>`:""}
  </tbody></table></div>${pg[1]}`}`};

// Uma linha só, mesmo com muitos pacotes (o sistema antigo abria um por área nas vitalícias).
// A sessão que abriu a ficha: os botões dela ficam no topo da janela.
function faixaSessao(a){const id=esc(a.id),ab=ABERTO(a.status);
  return `<div class="jan-ses"><div class="who"><b>${a.tipo==="avaliacao"?"Avaliação":"Sessão"} de ${fmtDate(a.data)} às ${esc(a.hora)}</b><small>${esc([agDesc(a),prof(a.profissionalId)?.nome,sala(a.salaId)?.nome].filter(Boolean).join(" · "))}</small></div><span class="pill ${esc(a.status)}">${esc(ST_AG[a.status]||a.status)}</span>
    <div class="row">${ab?(a.tipo==="avaliacao"?`<button class="btn sm primary" data-act="compareceu" data-id="${id}">Compareceu</button>`:`<button class="btn sm primary" data-act="registro" data-id="${id}">Registrar sessão</button>`):""}${a.status==="agendado"?`<button class="btn sm" data-act="confirmar" data-id="${id}">Confirmar presença</button>`:""}<button class="btn sm" data-act="openAg" data-id="${id}">Editar agendamento</button></div></div>`}
function pacotesResumo(pk){if(!pk.length)return"—";const vit=pk.filter(p=>p.vitalicio).length,cm=pk.filter(p=>!p.vitalicio);const s=cm.reduce((t,p)=>t+saldo(p),0);
  const out=[];if(vit)out.push(`<span class="pill vitalicio">Vitalício${vit>1?` · ${vit} pacotes`:""}</span>`);
  if(cm.length===1)out.push(`${saldo(cm[0])} de ${totalSes(cm[0])} restantes`);else if(cm.length)out.push(`${cm.length} pacotes · ${s} ${s===1?"sessão restante":"sessões restantes"}`);return out.join(" ")}
function ficha(c,ag){const jan=!!S.jan;
  const al=alertas(c);const a=age(c.nasc);const wa=waLink(c);
  const ags=(grupo(S.ags,"clienteId").get(c.id)||[]).filter(x=>true).sort((x,y)=>byHora(y,x));
  const pks=(grupo(S.pacotes,"clienteId").get(c.id)||[]).filter(p=>true);const pgs=(grupo(S.pags,"clienteId").get(c.id)||[]).filter(p=>true).sort((x,y)=>(y.vencimento||"").localeCompare(x.vencimento||""));
  const devido=pgs.filter(p=>p.status==="pendente").reduce((s,p)=>s+(+p.valor||0),0);
  const tab=S.cliTab;
  const tabs=[["resumo","Resumo"],["anamnese","Anamnese"],["sessoes",`Sessões (${ags.filter(x=>x.status==="realizado").length})`],["pacotes",`Pacotes (${pks.length})`],["fotos",`Fotos (${fotosDe(c.id).length})`],["documentos",`Documentos (${docsCli(c.id).length})`],["pagamentos",`Pagamentos (${pgs.length})`]].filter(([k])=>k==="resumo"||k==="sessoes"?true:k==="fotos"?pode("anamnese"):k==="documentos"?pode("clientes")||pode("anamnese"):pode(k));
  if(!tabs.some(([k])=>k===S.cliTab))S.cliTab="resumo";
  const faixaAl=`<div class="faixa-alertas">${!pode("anamnese")?(al.some(x=>x.s==="contra")?`<div class="note bad">Há contraindicação registrada. Consulte a aplicadora.</div>`:`<div class="note info">Detalhes da anamnese visíveis só para aplicadoras e administração.</div>`):al.length?`<div class="notes">${al.map(x=>`<div class="note ${x.s==="contra"?"bad":"warn"}">${esc(x.l)}</div>`).join("")}</div>`:`<div class="note ok">Anamnese sem restrições e termo assinado.</div>`}</div>`;
  let body="";
  if(tab==="resumo"){const nx=proxSessao(c.id);const ft=FOTOTIPOS.find(f=>f.v===c.fototipo);
    body=`<div class="grid2"><div class="card"><div class="card-head"><h2>Dados pessoais</h2><button class="btn sm" data-act="editCli" data-id="${esc(c.id)}">Editar</button></div>
      <dl class="dl"><div><dt>Telefone</dt><dd>${esc(c.tel||"—")}</dd></div><div><dt>E-mail</dt><dd>${esc(c.email||"—")}</dd></div><div><dt>CPF</dt><dd>${esc(c.cpf||"—")}</dd></div>
      <div><dt>Nascimento</dt><dd>${c.nasc?`${fmtDate(c.nasc)} (${a} anos)`:"—"}</dd></div><div><dt>Fototipo</dt><dd>${ft?`${esc(ft.v)}: ${esc(ft.d)}`:"Não avaliado"}</dd></div>
      <div><dt>Pelo</dt><dd>${esc([c.corPelo,c.espessura].filter(Boolean).join(", ")||"—")}</dd></div><div><dt>Mídia</dt><dd>${esc(c.origem||"—")}${c.campanha?" · "+esc(c.campanha):""}</dd></div><div><dt>Cliente desde</dt><dd>${fmtDate(c.criadoEm)}</dd></div>
      ${c.rg?`<div><dt>RG</dt><dd>${esc(c.rg)}</dd></div>`:""}${c.genero?`<div><dt>Gênero</dt><dd>${esc(c.genero)}</dd></div>`:""}${c.telFixo?`<div><dt>Telefone fixo</dt><dd>${esc(c.telFixo)}</dd></div>`:""}${c.instagram?`<div><dt>Instagram</dt><dd>${esc(c.instagram)}</dd></div>`:""}
      ${endTxt(c.end)?`<div style="grid-column:1/-1"><dt>Endereço</dt><dd>${esc(endTxt(c.end))}</dd></div>`:""}
      ${c.resp?.nome?`<div style="grid-column:1/-1"><dt>Representante legal</dt><dd>${esc(c.resp.nome)}${c.resp.parentesco?" ("+esc(c.resp.parentesco)+")":""}${c.resp.cpf?" · CPF "+esc(c.resp.cpf):""}${c.resp.tel?" · "+esc(c.resp.tel):""}</dd></div>`:menor(c)?`<div style="grid-column:1/-1"><dt>Representante legal</dt><dd class="neg">Falta cadastrar (cliente menor de idade)</dd></div>`:""}</dl>
      ${c.obs?`<p style="margin:14px 0 0"><span class="flabel">Observações</span><br>${esc(c.obs)}</p>`:""}</div>
      ${cardCreditos(c)}
      <div class="stack"><div class="card"><h3 style="margin-bottom:8px">Próxima sessão</h3>${nx?`<p style="margin:0"><b>${fmtDate(nx.data)} às ${esc(nx.hora)}</b><br><span style="color:var(--muted)">${esc(areasTxt(nx.areas))} · ${esc(prof(nx.profissionalId)?.nome||"")}</span></p>`:`<p style="margin:0;color:var(--muted)">Nenhuma sessão marcada.</p>`}</div>
      <div class="card" ${pode("pagamentos")?"":"hidden"}><h3 style="margin-bottom:8px">Financeiro</h3><p style="margin:0">Em aberto: <b class="num">${BRL(devido)}</b></p></div>
      ${c.anonimizadaEm?`<div class="card"><div class="note info">Cliente anonimizada em ${fmtDate(c.anonimizadaEm.slice(0,10))} a pedido da titular (LGPD).</div></div>`:""}
</div></div>`}
  else if(tab==="anamnese"){const an=c.anamnese||{};
    body=`<div class="card"><div class="card-head"><h2>Anamnese e consentimento</h2><button class="btn sm primary" data-act="editAnam" data-id="${esc(c.id)}">${c.anamneseData?"Atualizar anamnese":"Preencher anamnese"}</button></div>
      ${c.anamneseData?`<p style="margin:0 0 12px;color:var(--muted)">Preenchida em ${fmtDate(c.anamneseData)}. Revise a cada nova série de sessões.</p>`:`<div class="note warn" style="margin-bottom:12px">A anamnese ainda não foi preenchida.</div>`}
      <div class="checks">${ANAMNESE.map(x=>`<label style="cursor:default"><span class="pill ${an[x.k]?(x.s==="contra"?"contra":"atencao"):"realizado"}" style="min-width:42px;justify-content:center">${an[x.k]?"Sim":"Não"}</span>${esc(x.l)}</label>`).join("")}</div>
      <div class="fsec" style="margin-top:14px"><dl class="dl"><div><dt>Medicamentos em uso</dt><dd>${esc(c.medicamentos||"—")}</dd></div><div><dt>Observações clínicas</dt><dd>${esc(c.obsAnamnese||"—")}</dd></div>
      <div><dt>Termo de consentimento</dt><dd>${c.termoData?`<span class="pill realizado">Assinado em ${fmtDate(c.termoData)}</span>`:`<span class="pill pendente">Não assinado</span>`}</dd></div><div><dt>Uso de imagem (LGPD)</dt><dd>${c.lgpdImagem?"Autorizado":"Não autorizado"}</dd></div></dl></div></div>`}
  else if(tab==="sessoes"){
    body=ags.length?ags.map(x=>{const r=x.registro;return `<div class="sess"><div class="row"><b>${fmtDate(x.data)} às ${esc(x.hora)}</b><span class="pill ${esc(x.status)}">${esc(ST_AG[x.status])}</span><span class="grow" style="color:var(--muted)">${esc(areasTxt(x.areas))} · ${esc(quemAtendeu(x))}${x.pacoteId?" · pacote":""}</span><button class="btn sm ghost" data-act="openAg" data-id="${esc(x.id)}">Abrir</button></div>
      ${r?`<div style="overflow-x:auto"><table class="params"><thead><tr><th>Área</th><th class="num">Fluência J/cm²</th><th class="num">Pulso ms</th><th class="num">Spot mm</th><th class="num">Freq. Hz</th><th class="num">Disparos</th><th>Fototipo</th><th>Sensibilidade</th><th>Técnica</th><th>Aspecto</th></tr></thead><tbody>${(r.params||[]).map(p=>`<tr><td>${esc(area(p.areaId)?.nome||"Área")}</td><td class="num">${esc(p.fluencia||"—")}</td><td class="num">${esc(p.pulso||"—")}</td><td class="num">${esc(p.spot||"—")}</td><td class="num">${esc(p.freq||"—")}</td><td class="num">${esc(p.disparos||"—")}</td><td>${esc(p.fototipo||"—")}</td><td>${esc(p.sensib||"—")}</td><td>${esc(p.tecnica||"—")}</td><td class="${p.aspecto==="Alterada"?"neg":""}">${esc(p.aspecto||"—")}</td></tr>`).join("")}</tbody></table></div>
      <p style="margin:8px 0 0;font-size:.85rem;color:var(--muted)">${esc([r.equipamento&&"Equipamento: "+r.equipamento,r.resfriamento&&"Resfriamento: "+r.resfriamento,r.reacao&&"Reação: "+r.reacao,r.por&&"Aplicada por "+r.por].filter(Boolean).join(" · "))}${r.assinadaEm?` · <a href="/api/assinaturas/${encodeURIComponent(x.id)}" target="_blank" rel="noopener">assinada pela cliente</a>`:""}${r.obs?`<br>${esc(r.obs)}`:""}</p>`:x.status==="cancelado"&&x.cancelamento?`<p style="margin:6px 0 0;font-size:.85rem;color:var(--muted)">Cancelado por ${esc(x.cancelamento.quem==="clinica"?"clínica":"cliente")}: ${esc(x.cancelamento.motivo||"")}${x.cancelamento.obs?" · "+esc(x.cancelamento.obs):""}</p>`:""}</div>`}).join(""):`<div class="card empty"><b>Sem sessões</b>Agende a primeira sessão desta cliente.</div>`}
  else if(tab==="pacotes"){body=pks.length?`<div class="pkgs">${pks.map(pkgCard).join("")}</div>`:`<div class="card empty"><b>Sem pacotes</b>Venda um pacote para controlar o saldo de sessões.</div>`}
  else if(tab==="fotos"){body=fotosTab(c)}
  else if(tab==="documentos"){body=documentosTab(c)}
  else{body=pagTable(pgs,false)}
  return `${ag?faixaSessao(ag):""}${jan?"":`<div class="row" style="margin-bottom:14px"><button class="btn sm ghost" data-act="backCli">‹ Todas as clientes</button></div>`}
  <div class="ficha-head"><div class="row" style="gap:14px;flex-wrap:nowrap;min-width:0"><span class="avatar">${safeImg(c.foto)?`<img src="${safeImg(c.foto)}" alt="">`:esc(initials(c.nome))}</span><div style="min-width:0"><h1>${esc(c.nomeSocial||c.nome)}</h1>${c.nomeSocial?`<small style="color:var(--muted)">${esc(c.nome)}</small>`:""}
    <div class="row" style="margin-top:4px">${c.fototipo?`<span class="pill foto">Fototipo ${esc(c.fototipo)}</span>`:`<span class="pill atencao">Fototipo não avaliado</span>`}${a!=null?`<span style="color:var(--muted)">${a} anos</span>`:""}${al.some(x=>x.s==="contra")?`<span class="pill contra">Contraindicação</span>`:""}${menor(c)?`<span class="pill atencao">Menor de idade</span>`:""}${temVitalicio(c.id)?`<span class="pill vitalicio" title="Tem pacote vitalício: sessões ilimitadas, sem validade">Cliente vitalícia</span>`:""}${TAGS_CLI.filter(([k])=>c.tags?.[k]).map(([k,l,g])=>`<span class="pill ${g==="fin"?"vencido":"atencao"}">${esc(l)}</span>`).join("")}${saldoCredito(c.id)?`<span class="pill confirmado">Crédito ${BRL(saldoCredito(c.id))}</span>`:""}</div></div></div>
    <div class="row">${wa?`<a class="btn" href="${esc(wa)}" target="_blank" rel="noopener">WhatsApp</a>`:""}${pode("pacotes")?`<button class="btn" data-act="newPkg" data-cli="${esc(c.id)}">Nova venda</button>`:""}${menuMais([pode("pagamentos")?`<button type="button" role="menuitem" data-act="newPag" data-cli="${esc(c.id)}">Nova cobrança</button>`:"",pode("missoes")?`<button type="button" role="menuitem" data-act="missNovaCli" data-id="${esc(c.id)}">Nova missão</button>`:"",papelReal()==="admin"&&!c.anonimizadaEm?`<button type="button" role="menuitem" data-act="lgpdExportar" data-id="${esc(c.id)}">Exportar dados (LGPD)</button>`:"",papelReal()==="admin"&&!c.anonimizadaEm?`<button type="button" role="menuitem" data-act="lgpdAnonimizar" data-id="${esc(c.id)}">Anonimizar (LGPD)</button>`:""],"Mais ▾","Mais ações da cliente").replace("btn sm ghost","btn")}<button class="btn primary" data-act="newAg" data-cli="${esc(c.id)}">Agendar</button></div></div>
  ${faixaAl}
  <div class="tabs" role="tablist">${tabs.map(([k,l])=>`<button role="tab" class="${tab===k?"on":""}" data-act="cliTab" data-t="${k}">${esc(l)}</button>`).join("")}</div>${body}`}

/* ----- Pacotes ----- */
function pkgCard(p){const used=realizadas(p),tot=totalSes(p),res=reservadas(p);
  const pago=pagoPacote(p);const c=cli(p.clienteId);
  const st=p.status==="cancelado"?"cancelado":saldo(p)<=0?"realizado":"confirmado";const stl=p.status==="cancelado"?"Cancelado":saldo(p)<=0?"Concluído":"Ativo";
  const vencido=!p.vitalicio&&p.validade&&p.validade<today()&&saldo(p)>0;
  return `<div class="card pkg"><div class="row"><div class="grow" style="min-width:0"><b style="display:block">${esc(p.nome)}</b><small style="color:var(--muted)">${S.view==="pacotes"?`<a href="#clientes" data-act="openCli" data-id="${esc(p.clienteId)}">${esc(c?.nome||"Cliente removida")}</a> · `:""}${esc(areasCurto(p.areas))}</small></div><span class="pill ${st}">${stl}</span></div>
    ${p.vitalicio?(()=>{const ua=usoPorArea(p);const ids=[...new Set([...(p.areas||[]),...Object.keys(ua)])];const sem=+p.jaRealizadas||0;
      const feitas=ids.filter(id=>ua[id]);
      return `<div><span class="pill vitalicio">Vitalício · sessões ilimitadas</span><div class="meta" style="margin-top:6px"><span><b style="color:var(--fg)">${used}</b> ${used===1?"atendimento feito":"atendimentos feitos"}</span><span>${res?`${res} agendada${res===1?"":"s"}`:"sem validade"}</span></div>
      ${feitas.length||sem?`<div class="uso-area" title="Sessões feitas em cada área (um atendimento pode tratar mais de uma área)">${feitas.map(id=>`<span><b>${ua[id]||0}</b> ${esc(area(id)?.nome||"Área removida")}</span>`).join("")}${sem?`<span title="Sessões lançadas antes, sem a área informada"><b>${sem}</b> sem área informada</span>`:""}</div>`:""}${ids.length>AREAS_VER?`<details class="ver-areas"><summary>Ver as ${ids.length} áreas</summary><p>${esc(areasTxt(ids))}</p></details>`:""}</div>`})()
    :`<div><div class="meta"><span><b style="color:var(--fg)">${used}</b> de ${tot} sessões feitas</span><span>${Math.max(0,tot-used)} restantes${res?`, ${res} agendada${res===1?"":"s"}`:""}</span></div><div class="bar" style="margin-top:6px"><i style="width:${tot?Math.min(100,used/tot*100):0}%"></i></div></div>`}
    <div class="meta"><span>Pago ${BRL(pago)} de ${BRL(p.valor)}</span><span>${p.validade&&!p.vitalicio?`Validade ${fmtDate(p.validade)}`:""}</span></div>
    ${vencido?`<div class="note warn">Validade expirada com sessões restantes.</div>`:""}
    ${p.vendaId?`<div class="row"><button class="btn sm ghost" data-act="openVenda" data-id="${esc(p.vendaId)}">Ver venda${venda(p.vendaId)?.contrato?.status==="assinado"?" · contrato assinado":" · contrato pendente"}</button></div>`:p.contrato?(p.contrato.status==="assinado"?`<div class="row"><span class="pill realizado">Contrato assinado ${fmtDate((p.contrato.assinadoEm||"").slice(0,10))}</span><button class="btn sm ghost" data-act="verContrato" data-id="${esc(p.id)}">Ver contrato</button></div>`:`<div class="row"><span class="pill pendente">Contrato não assinado</span><button class="btn sm" data-act="assinar" data-id="${esc(p.id)}">Assinar</button></div>`):""}
    ${p.vendedorId?`<small style="color:var(--muted)">Venda: ${esc(prof(p.vendedorId)?.nome||"—")}</small>`:""}
    <div class="row"><button class="btn sm" data-act="editPkg" data-id="${esc(p.id)}">Editar</button>${saldo(p)>0&&p.status!=="cancelado"?`<button class="btn sm primary" data-act="newAg" data-cli="${esc(p.clienteId)}" data-pkg="${esc(p.id)}">Agendar sessão</button>`:""}</div></div>`}
/* Listas longas mostram as primeiras linhas e um botão para ver mais (desenhar milhares de linhas trava a tela). */
/* ---------- paginação e ordenação ----------
   Listas grandes (montadas a partir dos dados): ordenar() + paginar(), com cabeçalhos clicáveis (thO).
   As demais tabelas ganham as duas coisas direto na tela (tabelasDom, mais abaixo). */
let POR_PAG=50;try{POR_PAG=+localStorage.getItem("sl_porPag")||50}catch(e){}
const vazio=v=>v==null||v===""||Number.isNaN(v);
const COLADOR=new Intl.Collator("pt-BR",{numeric:true,sensitivity:"base"});
const cmpVal=(a,b)=>typeof a==="number"&&typeof b==="number"?a-b:COLADOR.compare(String(a),String(b));
// Valores vazios ficam sempre no fim, em qualquer direção.
function ordenarPor(list,f,d){const v=list.map(x=>[f(x),x]);v.sort((a,b)=>{const ea=vazio(a[0]),eb=vazio(b[0]);return ea||eb?ea-eb:cmpVal(a[0],b[0])*d});return v.map(x=>x[1])}
// Sem escolha da pessoa, a lista fica na ordem padrão (já vem ordenada).
function ordenar(list,k,defs){const o=S.ord[k];const f=o&&defs[o.c];return f?ordenarPor(list,f,o.d):list}
function thO(k,c,label,padrao,cls=""){const o=S.ord[k]||padrao||{};const on=o.c===c;
  return `<th class="ord ${cls}${on?" on":""}" data-act="ordenar" data-k="${k}" data-c="${c}" aria-sort="${on?(o.d>0?"ascending":"descending"):"none"}" title="Clique para ordenar">${esc(label)}<i aria-hidden="true">${on?(o.d>0?"▲":"▼"):"↕"}</i></th>`}
function pagNums(pg,pags){const out=[];const add=n=>{if(!out.includes(n))out.push(n)};add(0);for(let i=Math.max(1,pg-2);i<=Math.min(pags-2,pg+2);i++)add(i);if(pags>1)add(pags-1);
  const res=[];out.forEach((n,i)=>{if(i&&n-out[i-1]>1)res.push(-1);res.push(n)});return res}
function pagCtl(k,pg,pags,n,por,dom){if(n<=25)return "";const ini=pg*por+1,fim=Math.min(n,(pg+1)*por);const b=(p,l,on,dis,lab)=>`<button type="button" class="btn sm ${on?"primary":"ghost"}" ${dis?"disabled":""} data-pg="${p}" data-k="${esc(k)}" ${dom?'data-dom="1"':'data-act="irPag"'} aria-label="${lab||"Página "+(p+1)}">${l}</button>`;
  return `<div class="pager" data-k="${esc(k)}"><span>Mostrando <b>${ini.toLocaleString("pt-BR")}–${fim.toLocaleString("pt-BR")}</b> de <b>${n.toLocaleString("pt-BR")}</b></span>${pags>1?`<div class="pg-nums">${b(pg-1,"‹",false,pg===0,"Página anterior")}${pagNums(pg,pags).map(x=>x<0?`<span class="pg-gap">…</span>`:b(x,x+1,x===pg,false)).join("")}${b(pg+1,"›",false,pg>=pags-1,"Próxima página")}</div>`:""}<label class="pg-por">Por página <select data-k="${esc(k)}" ${dom?'data-dom="1"':""}>${[25,50,100,200].map(v=>`<option ${v===por?"selected":""}>${v}</option>`).join("")}</select></label></div>`}
// Volta para a página 1 quando o filtro muda (o total muda).
function paginar(list,k){const por=POR_PAG;const n=list.length;const pags=Math.max(1,Math.ceil(n/por));if(S.pgSig[k]!==n){S.pgSig[k]=n;S.pg[k]=0}const pg=Math.min(S.pg[k]||0,pags-1);
  return[list.slice(pg*por,(pg+1)*por),pagCtl(k,pg,pags,n,por)]}
const limitar=(list,k)=>paginar(list,k);
function filtroPk(){const{pkTipo:ft,pkVal:fv,pkSaldo:fs}=S,q=norm(S.pkQ).trim(),t=today(),ate=+fv?addDays(t,+fv):"";
  return p=>(!q||norm(cli(p.clienteId)?.nome||"").includes(q)||norm(p.nome||"").includes(q))&&(!ft||(ft==="vit")===!!p.vitalicio)&&(!fs||!p.vitalicio&&noSaldo(fs,saldo(p)))
    &&(!fv||(fv==="sem"?p.vitalicio||!p.validade:!p.vitalicio&&!!p.validade&&(fv==="venc"?p.validade<t:p.validade>=t&&p.validade<=ate)))}
const pacotesAtivos=()=>memo("pacAtivos",[S.pacotes,S.ags],()=>S.pacotes.filter(pacoteAtivo));
V.pacotes=function(){const tab=S.vdTab;const ativos=pacotesAtivos();const rest=ativos.reduce((s,p)=>s+saldoN(p),0);let body="";
  const tabs=[["vendas","Vendas"],["pacotes","Pacotes e saldos"],["pendencias",`Pendências (${semContrato().length})`],...(XV&&(pode("pacotes")||pode("pagamentos")||pode("financeiro"))?[["vales","Vales-presente"]]:[])];
  if(tab==="vendas"){const q=S.vdQ.trim().toLowerCase();const all=vendasLista();const l=all.filter(r=>(!S.vdOri||(S.vdOri==="imp")===!!r.imp)&&(!S.vdMes||r.data.startsWith(S.vdMes))&&(!S.vdSt||r.st===S.vdSt)&&(!S.vdVend||r.vends.includes(S.vdVend))&&(!q||(cli(r.clienteId)?.nome||"").toLowerCase().includes(q)||r.desc.toLowerCase().includes(q)));
    // Venda que saiu do filtro perde a marcação, para não ir junto no "Excluir selecionadas".
    {const no=new Set(l.map(r=>r.id));S.vdSel=S.vdSel.filter(id=>no.has(id))}
    const ok=l.filter(r=>r.st!=="cancelada");const tot=ok.reduce((s,r)=>s+r.total,0);
    const vpg=paginar(ordenar(l,"vd",{data:r=>r.data,cli:r=>cli(r.clienteId)?.nome,desc:r=>r.desc,tipo:r=>TIPO_VENDA[r.tipo],vend:r=>r.vends.map(i=>prof(i)?.nome).filter(Boolean).join(", "),total:r=>r.total,st:r=>VST[r.st],ct:r=>!r.contrato?"":r.contrato.status==="assinado"?"1":"2"}),"vd");
    body=`<div class="kpis"><div class="kpi"><label>Vendido ${S.vdMes?"em "+esc(monthName(S.vdMes)):"(tudo)"}</label><b>${BRL(tot)}</b><small>${ok.length} venda${ok.length===1?"":"s"}</small></div><div class="kpi"><label>Ticket médio</label><b>${BRL(ok.length?tot/ok.length:0)}</b><small>por venda</small></div>
      <div class="kpi"><label>Pendentes de pagamento</label><b>${l.filter(r=>r.st==="pendente").length}</b><small>sem nenhuma parcela recebida</small></div><div class="kpi"><label>Canceladas</label><b>${l.filter(r=>r.st==="cancelada").length}</b><small>${BRL(l.filter(r=>r.st==="cancelada").reduce((s,r)=>s+r.total,0))}</small></div></div>
    ${(()=>{const fl=[];if(S.vdSt)fl.push(VST[S.vdSt]);if(S.vdVend)fl.push(prof(S.vdVend)?.nome||"Vendedora");if(S.vdOri)fl.push(S.vdOri==="imp"?"importadas":"lançadas no sistema novo");const aberto=S.vdFiltAberto;
    return `<div class="row" style="margin-bottom:8px"><input type="search" id="vdQ" placeholder="Buscar cliente ou item" value="${esc(S.vdQ)}" style="max-width:300px"><input type="month" id="vdMes" value="${esc(S.vdMes)}" aria-label="Mês" style="width:auto"><button class="btn sm ${S.vdMes?"ghost":""}" data-act="vdTodos">${S.vdMes?"Ver todos os meses":"Todos os meses"}</button><button type="button" class="btn" data-act="vdFiltTog" aria-expanded="${!!aberto}">Filtros${fl.length?` <span class="cnt">${fl.length}</span>`:""} ${aberto?"▴":"▾"}</button>${!aberto?fl.map(f=>`<span class="pill">${esc(f)}</span>`).join(""):""}<span class="grow"></span>${S.dl?`<button class="btn sm ghost" data-act="vdCsv">Exportar CSV</button>`:""}</div>
    <div class="filtros-box row" style="margin-bottom:12px" ${aberto?"":"hidden"}><select id="vdSt" style="width:auto" aria-label="Status"><option value="">Todos os status</option>${Object.entries(VST).map(([k,v])=>opt(k,v,S.vdSt===k)).join("")}</select>
      <select id="vdVend" style="width:auto" aria-label="Vendedora"><option value="">Todas as vendedoras</option>${S.config.profissionais.filter(p=>funcaoOf(p)!=="agenda").map(p=>opt(p.id,p.nome,S.vdVend===p.id)).join("")}</select>
      <select id="vdOri" style="width:auto" aria-label="Origem">${opt("","Todas as origens",!S.vdOri)}${opt("novo","Lançadas no sistema novo",S.vdOri==="novo")}${opt("imp","Importadas do sistema antigo",S.vdOri==="imp")}</select></div>`})()}
    ${adminLote()&&S.vdSel.length?`<div class="sel-bar"><span><b>${S.vdSel.length}</b> venda${S.vdSel.length>1?"s":""} selecionada${S.vdSel.length>1?"s":""}</span><button class="btn sm danger" data-act="excluirLote" data-t="vendas">Excluir selecionadas</button><button class="btn sm ghost" data-act="vdSelLimpa">Limpar seleção</button></div>`:""}
    ${loading("vendas")||loading("pacotes")?`<div class="empty">Carregando…</div>`:l.length?`<div class="tbl-wrap"><table data-pag="1"><thead><tr>${adminLote()?`<th style="width:28px"><input type="checkbox" id="vdSelAll" aria-label="Selecionar todas as vendas do filtro" ${(()=>{const vs=l.filter(r=>r.k==="v");return vs.length&&vs.every(r=>S.vdSel.includes(r.id))?"checked":""})()}></th>`:""}${thO("vd","data","Data",{c:"data",d:-1})}${thO("vd","cli","Cliente")}${thO("vd","desc","Itens")}${thO("vd","tipo","Tipo")}${thO("vd","vend","Vendedora")}${thO("vd","total","Total",null,"num")}${thO("vd","st","Status")}${thO("vd","ct","Contrato")}</tr></thead><tbody>${vpg[0].map(r=>`<tr class="click" data-act="${r.k==="v"?"openVenda":"editPkg"}" data-id="${esc(r.id)}">${adminLote()?`<td data-act="semAcao">${r.k==="v"?`<input type="checkbox" class="vdSel" data-id="${esc(r.id)}" data-act="semAcao" aria-label="Selecionar venda" ${S.vdSel.includes(r.id)?"checked":""}>`:""}</td>`:""}<td class="num">${fmtDate(r.data)}</td><td>${esc(cli(r.clienteId)?.nome||"Cliente removida")}</td><td>${esc(r.desc)}${r.imp?` <small class="pill">antigo</small>`:""}</td><td>${esc(TIPO_VENDA[r.tipo]||"")}</td><td>${esc(r.vends.map(i=>prof(i)?.nome).filter(Boolean).join(", ")||"—")}</td><td class="num"><b>${BRL(r.total)}</b></td><td><span class="pill ${VST_PILL[r.st]}">${esc(VST[r.st])}</span></td><td>${!r.contrato?"—":r.contrato.status==="assinado"?`<span class="pill realizado">Assinado</span>`:`<span class="pill pendente">Pendente</span>`}</td></tr>`).join("")}</tbody></table></div>${vpg[1]}`:`<div class="card empty"><b>Nenhuma venda com esses filtros</b>Use Nova venda para lançar uma venda com um ou mais itens.</div>`}`}
  else if(tab==="pacotes"){const f=S.pkgFilter;const PKO={cli:[p=>cli(p.clienteId)?.nome,1],val:[p=>p.validade,1],saldo:[p=>saldo(p),-1],nome:[p=>p.nome,1]};const base=(f==="ativos"?ativos:S.pacotes.filter(p=>f==="todos"||!pacoteAtivo(p))).filter(filtroPk()).sort((a,b)=>(b.criadoEm||"").localeCompare(a.criadoEm||""));const list=PKO[S.pkOrd]?ordenarPor(base,...PKO[S.pkOrd]):base;
    body=`<div class="row" style="margin-bottom:10px"><input type="search" id="pkQ" placeholder="Buscar cliente ou pacote" value="${esc(S.pkQ)}" style="max-width:300px">${selF("pkTipo","Tipo de pacote","Vitalícios e com sessões",[["vit","Só vitalícios"],["cont","Só com sessões contadas"]])}${selF("pkVal","Validade","Qualquer validade",[["venc","Vencida"],["30","Vence em até 30 dias"],["90","Vence em até 90 dias"],["sem","Sem validade"]])}${selF("pkSaldo","Saldo de sessões","Qualquer saldo",SALDO_OPC)}${S.pkQ||S.pkTipo||S.pkVal||S.pkSaldo?`<button type="button" class="btn sm ghost" data-act="pkLimpa">Limpar filtros</button>`:""}<span style="color:var(--muted);font-size:.88rem">${list.length} pacote${list.length===1?"":"s"}</span></div>
    <div class="row" style="margin-bottom:14px"><div class="seg">${[["ativos","Ativos"],["concluidos","Concluídos e cancelados"],["todos","Todos"]].map(([k,l])=>`<button class="${f===k?"on":""}" data-act="pkgFilter" data-f="${k}">${l}</button>`).join("")}</div><select id="pkOrd" style="width:auto" aria-label="Ordenar por">${[["","Ordenar: mais recentes"],["cli","Ordenar: cliente (A–Z)"],["val","Ordenar: validade mais próxima"],["saldo","Ordenar: maior saldo de sessões"],["nome","Ordenar: nome do pacote"]].map(([v,l])=>opt(v,l,S.pkOrd===v)).join("")}</select></div>
    ${loading("pacotes")?`<div class="empty">Carregando…</div>`:list.length?`<div class="pkgs">${limitar(list,"pkLim",60)[0].map(pkgCard).join("")}</div>${limitar(list,"pkLim",60)[1]}`:`<div class="card empty"><b>Nenhum pacote aqui</b>${S.pkQ||S.pkTipo||S.pkVal||S.pkSaldo?"Nada com esses filtros.":"Cada item de uma venda vira um pacote com saldo de sessões."}</div>`}`}
  else if(tab==="vales"&&XV){body=XV.tabVales()}
  else{const sc=semContrato();
    body=`${conferirPacotes()}<div class="card"><div class="card-head"><h2>Vendas sem contrato assinado</h2><span>${sc.length}</span></div>${sc.length?`<div class="list">${limitar(sc,"scLim",50)[0].map(p=>`<div class="li"><div class="who"><b>${esc(cli(p.clienteId)?.nome||"Cliente removida")}</b><small>${esc(p.nome)} · ${fmtDate(p.criadoEm)}</small></div><button class="btn sm primary" data-act="${p.act}" data-id="${esc(p.id)}">Assinar</button></div>`).join("")}</div>${limitar(sc,"scLim",50)[1]}`:`<div class="empty">Todos os contratos assinados.</div>`}</div>${pode("relacionamento")?`<p style="color:var(--muted);margin:10px 2px">Para chamar quem tem pacote e não tem horário marcado, use <a href="#relacionamento">Relacionamento, Campanhas de WhatsApp</a>, no público “Com pacote ativo e sem agendamento”.</p>`:""}`}
  return `<div class="page-head"><div><h1>Vendas</h1><p>${ativos.length} pacote${ativos.length===1?"":"s"} ativo${ativos.length===1?"":"s"} com ${rest} sess${rest===1?"ão":"ões"} a realizar</p></div><button class="btn primary" data-act="newVenda">Nova venda</button></div>
  <div class="tabs" role="tablist" style="margin-top:0">${tabs.map(([k,l])=>`<button role="tab" class="${tab===k?"on":""}" data-act="vdTab" data-t="${k}">${esc(l)}</button>`).join("")}</div>${body}`};

/* Sessões que precisam de um olhar: sem pacote, cobradas à parte de quem tem pacote e feitas sem cobrança. */
function conferirPacotes(){const sp=agsSemPacote(),av=podeCobrar()?avulsasAConferir():[],sc=podeCobrar()?avulsasSemCobranca():[];if(!sp.length&&!av.length&&!sc.length)return"";
  const ag1=id=>(grupo(S.ags,"id").get(id)||[])[0]||{};const quem=(cid,a)=>`<div class="who"><b><a href="#clientes" data-act="openCli" data-id="${esc(cid)}">${esc(cli(cid)?.nome||"Cliente removida")}</a></b><small>${fmtDate(a.data)}${a.hora?` às ${esc(a.hora)}`:""} · ${esc(areasTxt(a.areas))}</small></div>`;
  const escolha=(id,cid,a)=>{const sv=pacotesQueServem(cid,a.areas||[]);const todos=(grupo(S.pacotes,"clienteId").get(cid)||[]).filter(pacoteAtivo);return `<select data-pkde="${esc(id)}" data-nobusca aria-label="Pacote" style="width:auto;max-width:260px">${sv.length===1?"":`<option value="">Escolha o pacote…</option>`}${todos.map(p=>opt(p.id,`${p.nome} · ${p.vitalicio?"vitalício":saldo(p)+" restantes"}`,sv.length===1&&sv[0].id===p.id)).join("")}</select>`};
  const um=sp.filter(a=>pacotesQueServem(a.clienteId,a.areas||[]).length===1).length;
  const bloco=(tit,n,txt,l,lim,linha,extra="")=>n?`<div class="card" style="margin-bottom:16px"><div class="card-head"><h2>${tit}</h2><span>${n}</span>${extra}</div><p style="margin:0 0 8px;color:var(--muted);max-width:80ch">${txt}</p><div class="list">${limitar(l,lim,30)[0].map(linha).join("")}</div>${limitar(l,lim,30)[1]}</div>`:"";
  return bloco("Horários marcados sem pacote",sp.length,"A cliente tem pacote ativo, mas a sessão não vai descontar dele. Ligue ao pacote, ou confirme que é avulsa.",sp,"spLim",a=>`<div class="li" data-semp="${esc(a.id)}">${quem(a.clienteId,a)}<div class="row">${escolha(a.id,a.clienteId,a)}<button class="btn sm primary" data-act="semPkgVincular" data-id="${esc(a.id)}">Ligar ao pacote</button><button class="btn sm ghost" data-act="semPkgAvulsa" data-id="${esc(a.id)}">É avulsa</button></div></div>`,um>1?`<button class="btn sm" data-act="semPkgTodos">Ligar os ${um} que têm um pacote só</button>`:"")
    +bloco("Cobranças avulsas de quem tem pacote",av.length,"A sessão já foi feita e gerou cobrança à parte. Se era do pacote, ela passa a descontar dele e a cobrança é cancelada.",av,"avLim",p=>{const a=ag1(p.agendamentoId);return `<div class="li" data-cobra="${esc(p.id)}">${quem(p.clienteId,a)}<b class="num">${BRL(p.valor)}</b><div class="row">${escolha(p.id,p.clienteId,a)}<button class="btn sm primary" data-act="avulsaPacote" data-id="${esc(p.id)}">Descontar do pacote</button><button class="btn sm ghost" data-act="avulsaCerta" data-id="${esc(p.id)}">Cobrança certa</button></div></div>`})
    +bloco("Sessões avulsas feitas sem cobrança",sc.length,"Foram registradas por quem não lança cobrança. Crie a cobrança, ou marque que não vai cobrar.",sc,"acLim",a=>`<div class="li" data-semc="${esc(a.id)}">${quem(a.clienteId,a)}<b class="num">${BRL(a.valor??priceOf(a.areas||[]))}</b><div class="row"><button class="btn sm primary" data-act="avulsaCobrar" data-id="${esc(a.id)}">Criar cobrança</button><button class="btn sm ghost" data-act="avulsaNaoCobrar" data-id="${esc(a.id)}">Não vou cobrar</button></div></div>`)}
const pkEscolhido=id=>{const v=document.querySelector(`[data-pkde="${CSS.escape(id)}"]`)?.value;if(!v)toast("Escolha o pacote");return v};

/* ----- Pagamentos ----- */
function pagTable(list,showCli=true){
  if(!list.length)return `<div class="card empty"><b>Nenhum pagamento</b>As parcelas de pacotes e as sessões avulsas aparecem aqui.</div>`;
  return `<div class="tbl-wrap"><table><thead><tr><th>Vencimento</th>${showCli?"<th>Cliente</th>":""}<th>Descrição</th><th>Forma</th><th class="num">Valor</th><th>Status</th><th></th></tr></thead><tbody>
  ${list.map(p=>{const st=pagStatus(p);return `<tr><td class="num">${fmtDate(p.vencimento)}</td>${showCli?`<td><a href="#clientes" data-act="openCli" data-id="${esc(p.clienteId)}">${esc(cli(p.clienteId)?.nome||"Cliente removida")}</a></td>`:""}
    <td>${esc(p.descricao||"")}${p.parcela?` <span style="color:var(--muted)">(${esc(p.parcela)})</span>`:""}${p.status==="validado"&&p.comprovante?`<br><small style="color:var(--muted)">Comprovante: ${esc(p.comprovante)}</small>`:""}</td>
    <td>${esc(FORMAS[p.forma]||"—")}${canalTag(p)}</td><td class="num"><b>${BRL(p.valor)}</b></td><td><span class="pill ${st}">${st==="vencido"?"Vencido":esc(ST_PG[p.status]||p.status)}</span>${p.pagoEm?`<br><small style="color:var(--muted)">pago ${fmtDate(p.pagoEm)}</small>`:""}</td>
    <td><div class="row acoes" style="flex-wrap:nowrap;justify-content:flex-end">${p.baixaAutomatica?`<span class="pill realizado" title="Baixa automática">${esc(p.baixaAutomatica.provedor==="mercadopago"?"Mercado Pago":p.baixaAutomatica.provedor)}</span>`:""}${p.status==="pendente"?`<button class="btn sm primary" data-act="pagar" data-id="${esc(p.id)}">Receber</button>`:p.status==="pago"?`<button class="btn sm primary" data-act="validar" data-id="${esc(p.id)}">Validar</button>`:""}${menuMais([p.status==="pendente"&&pode("pagamentos")&&mpOn()&&cobravelMP(p)?`<button type="button" role="menuitem" data-act="cobrarOnline" data-id="${esc(p.id)}">${p.cobranca?"Cobrança online enviada (ver)":"Cobrar online (Mercado Pago)"}</button>`:"",p.status!=="cancelado"?`<button type="button" role="menuitem" data-act="editPag" data-id="${esc(p.id)}">Editar cobrança</button>`:""])}</div></td></tr>`}).join("")}
  </tbody></table></div>`}
function pagsFiltradas(){return memo("pagsF",[S.pags,S.clientes,S.pagOri,S.pagQ,S.pagStatus,S.pagForma,S.pagDt,S.pagDe,S.pagAte,today()],pagsFiltradasCalc)}
function pagsFiltradasCalc(){const q=S.pagQ.trim().toLowerCase();
  const fs={abertos:p=>p.status==="pendente",vencidos:p=>pagStatus(p)==="vencido",validar:p=>p.status==="pago",validados:p=>p.status==="validado",cancelados:p=>p.status==="cancelado",todos:()=>true};
  const dt=p=>S.pagDt==="pago"?(p.pagoEm||""):(p.vencimento||"");
  return S.pags.filter(fs[S.pagStatus]||fs.abertos).filter(p=>!S.pagOri||(S.pagOri==="imp")===!!p.importado).filter(p=>!S.pagForma||p.forma===S.pagForma).filter(p=>(!S.pagDe||dt(p)>=S.pagDe)&&(!S.pagAte||(dt(p)&&dt(p)<=S.pagAte))).filter(p=>!q||(cli(p.clienteId)?.nome||"").toLowerCase().includes(q)||(p.descricao||"").toLowerCase().includes(q))
    .sort((a,b)=>S.pagStatus==="validados"||S.pagDt==="pago"?(b.pagoEm||"").localeCompare(a.pagoEm||""):(a.vencimento||"").localeCompare(b.vencimento||""))}
const vencidasPags=cid=>(grupo(S.pags,"clienteId").get(cid)||[]).filter(p=>pagStatus(p)==="vencido").sort((a,b)=>a.vencimento.localeCompare(b.vencimento));
const msgCobranca=(c,ps)=>`Olá, ${(c?.nome||"").split(" ")[0]}! Tudo bem? Aqui é da ${S.config.nome||"clínica"}. Identificamos ${ps.length>1?ps.length+" parcelas":"uma parcela"} em aberto no valor total de ${BRL(sumV(ps))}, com vencimento desde ${fmtDate(ps.map(p=>p.vencimento).sort()[0])}. Podemos te ajudar a regularizar? Se já pagou, por favor desconsidere e nos envie o comprovante.`;
// Janela com as parcelas vencidas de uma cliente.
function vencidasDe(cid,c){const ps=vencidasPags(cid);if(!ps.length)return `<div class="empty"><b>Tudo em dia</b>Nenhuma parcela vencida desta cliente.</div>`;const n=ps.length,wa=waTo(c?.tel,msgCobranca(c,ps));
  return `<div class="jan-ses"><div class="who"><b class="num" style="font-size:1.4rem">${BRL(sumV(ps))}</b><small>${n} parcela${n===1?"":"s"} vencida${n===1?"":"s"} · a mais antiga há ${diasAtraso(ps[0].vencimento)} dia${diasAtraso(ps[0].vencimento)===1?"":"s"}</small></div>
    <div class="row">${wa?`<a class="btn" data-cobrar href="${esc(wa)}" target="_blank" rel="noopener">Cobrar no WhatsApp</a>`:""}<button class="btn primary" data-act="vencTodas">${n===1?"Receber":`Receber as ${n}`}</button>${c&&pode("clientes")?`<a class="btn ghost" href="#clientes" data-act="openCli" data-id="${esc(cid)}">Ficha</a>`:""}</div></div>
  <div class="list">${ps.map(p=>`<div class="li" data-parc="${esc(p.id)}"><div class="who"><b>${fmtDate(p.vencimento)} · <span class="num">${BRL(p.valor)}</span></b><small>${esc([p.descricao,p.parcela&&`(${p.parcela})`,FORMAS[p.forma]].filter(Boolean).join(" · "))}</small></div><span class="pill vencido">${diasAtraso(p.vencimento)}d</span>
    <div class="row acoes">${mpOn()&&cobravelMP(p)?`<button class="btn sm" data-act="cobrarOnline" data-id="${esc(p.id)}">${p.cobranca?"Ver cobrança online":"Cobrar online"}</button>`:""}<button class="btn sm primary" data-act="pagar" data-id="${esc(p.id)}">Receber</button><button class="btn sm ghost" data-act="editPag" data-id="${esc(p.id)}">Editar</button></div></div>`).join("")}</div>`}
// 2+ cobranças vencidas da mesma cliente viram uma linha só (na posição da primeira), que abre em janela.
function juntarVencidas(list){const venc=grupo(list.filter(p=>p.clienteId&&pagStatus(p)==="vencido"),"clienteId");
  return list.flatMap(p=>{const g=pagStatus(p)==="vencido"&&venc.get(p.clienteId);if(!g||g.length<2)return[p];if(g[0]!==p)return[];
    const itens=ordenarPor(g,x=>x.vencimento,1);const formas=new Set(g.map(x=>x.forma));
    return[{itens,clienteId:p.clienteId,status:"pendente",vencimento:itens[0].vencimento,valor:sumV(itens),forma:formas.size===1?p.forma:"",descricao:`${itens.length} parcelas vencidas`}]})}
function pagTable(list,showCli=true,sel=false){
  if(!list.length)return `<div class="card empty"><b>Nenhuma cobrança</b>As parcelas das vendas e as sessões avulsas aparecem aqui.</div>`;
  const ss=new Set(S.pagSel);const pend=list.filter(p=>adminLote()||p.status==="pendente");
  if(sel&&!S.pagPlano)list=juntarVencidas(list);
  // Mostra no máximo algumas centenas de linhas por vez: com dezenas de milhares de parcelas a tela travaria.
  const k=showCli?"pag":"pagF";list=ordenar(list,k,{venc:p=>p.vencimento,cli:p=>cli(p.clienteId)?.nome,desc:p=>p.descricao,forma:p=>FORMAS[p.forma]||p.forma,valor:p=>+p.valor||0,st:p=>pagStatus(p)});const pgp=paginar(list,k);list=pgp[0];
  return `<div class="tbl-wrap"><table data-pag="1"><thead><tr>${sel?`<th style="width:28px"><input type="checkbox" id="pagSelAll" aria-label="Selecionar todas" ${pend.length&&pend.every(p=>ss.has(p.id))?"checked":""}></th>`:""}${thO(k,"venc","Vencimento")}${showCli?thO(k,"cli","Cliente"):""}${thO(k,"desc","Descrição")}${thO(k,"forma","Forma")}${thO(k,"valor","Valor",null,"num")}${thO(k,"st","Status")}<th></th></tr></thead><tbody>
  ${list.map(p=>p.itens?linhaGrupo(p):linha(p)).join("")}
  </tbody></table></div>${pgp[1]}`;
  function linhaGrupo(g){const n=g.itens.filter(p=>ss.has(p.id)).length;const nome=cli(g.clienteId)?.nome||"Cliente removida";
    return `<tr class="click" data-act="pagGrupo" data-id="${esc(g.clienteId)}"><td data-act="semAcao"><input type="checkbox" class="pagSelGrupo" data-id="${esc(g.clienteId)}" data-act="semAcao" aria-label="Selecionar as parcelas vencidas de ${esc(nome)}" ${n===g.itens.length?"checked":""}></td><td class="num">${fmtDate(g.vencimento)}</td><td><a href="#clientes" data-act="openCli" data-id="${esc(g.clienteId)}">${esc(nome)}</a></td>
    <td><button type="button" class="btn sm ghost" id="pg-${esc(g.clienteId)}" aria-haspopup="dialog">${esc(g.descricao)} ›</button>${n&&n<g.itens.length?` <small style="color:var(--muted)">${n} selecionada${n>1?"s":""}</small>`:""}</td>
    <td>${esc(g.forma?FORMAS[g.forma]||g.forma:"Várias")}</td><td class="num"><b>${BRL(g.valor)}</b></td><td><span class="pill vencido">Vencido · ${diasAtraso(g.vencimento)}d</span></td><td></td></tr>`}
  function linha(p){const st=pagStatus(p);return `<tr>${sel?`<td>${p.status==="pendente"||adminLote()?`<input type="checkbox" class="pagSel" data-id="${esc(p.id)}" aria-label="Selecionar" ${ss.has(p.id)?"checked":""}>`:""}</td>`:""}<td class="num">${fmtDate(p.vencimento)}</td>${showCli?`<td><a href="#clientes" data-act="openCli" data-id="${esc(p.clienteId)}">${esc(cli(p.clienteId)?.nome||"Cliente removida")}</a></td>`:""}
    <td>${p.vendaId&&venda(p.vendaId)?`<a href="#pacotes" data-act="openVenda" data-id="${esc(p.vendaId)}">${esc(p.descricao||"Venda")}</a>`:esc(p.descricao||"")}${p.parcela?` <span style="color:var(--muted)">(${esc(p.parcela)})</span>`:""}${p.status==="validado"&&p.comprovante?`<br><small style="color:var(--muted)">Comprovante: ${esc(p.comprovante)}</small>`:""}</td>
    <td>${esc(FORMAS[p.forma]||"—")}${p.formaPrevista&&p.formaPrevista!==p.forma&&recebido(p)?`<br><small style="color:var(--muted)">previsto ${esc(FORMAS[p.formaPrevista]||"")}</small>`:""}${canalTag(p)}</td><td class="num"><b>${BRL(p.valor)}</b></td><td><span class="pill ${st}">${st==="vencido"?`Vencido · ${diasAtraso(p.vencimento)}d`:esc(ST_PG[p.status]||p.status)}</span>${p.pagoEm?`<br><small style="color:var(--muted)">pago ${fmtDate(p.pagoEm)}</small>`:""}</td>
    <td><div class="row acoes" style="flex-wrap:nowrap;justify-content:flex-end">${p.baixaAutomatica?`<span class="pill realizado" title="Baixa automática">${esc(p.baixaAutomatica.provedor==="mercadopago"?"Mercado Pago":p.baixaAutomatica.provedor)}</span>`:""}${p.status==="pendente"?`<button class="btn sm primary" data-act="pagar" data-id="${esc(p.id)}">Receber</button>`:p.status==="pago"?`<button class="btn sm primary" data-act="validar" data-id="${esc(p.id)}">Validar</button>`:""}${menuMais([p.status==="pendente"&&pode("pagamentos")&&mpOn()&&cobravelMP(p)?`<button type="button" role="menuitem" data-act="cobrarOnline" data-id="${esc(p.id)}">${p.cobranca?"Cobrança online enviada (ver)":"Cobrar online (Mercado Pago)"}</button>`:"",p.status!=="cancelado"?`<button type="button" role="menuitem" data-act="editPag" data-id="${esc(p.id)}">Editar cobrança</button>`:""])}</div></td></tr>`}}
V.pagamentos=function(){const t=today();const list=pagsFiltradas();
  const sum=a=>a.reduce((s,p)=>s+(+p.valor||0),0);
  const porSt=grupo(S.pags,"status");const cnt={abertos:porSt.get("pendente")||[],vencidos:(porSt.get("pendente")||[]).filter(p=>pagStatus(p)==="vencido"),validar:porSt.get("pago")||[],validados:porSt.get("validado")||[]};
  {const noFiltro=new Set(list.filter(p=>adminLote()||p.status==="pendente").map(p=>p.id));S.pagSel=S.pagSel.filter(id=>noFiltro.has(id))}const selPend=S.pags.filter(p=>S.pagSel.includes(p.id)&&p.status==="pendente").length;const selV=sum(S.pags.filter(p=>S.pagSel.includes(p.id)));
  return `<div class="page-head"><div><h1>Contas a receber</h1><p>Fluxo: pendente → pago → validado (conferido no extrato ou na maquininha).</p></div><button class="btn primary" data-act="newPag">Nova cobrança</button></div>
  ${inadCard()}
  <div class="kpis">
    <div class="kpi"><label>Em aberto</label><b>${BRL(sum(cnt.abertos))}</b><small>${cnt.abertos.length} cobrança${cnt.abertos.length===1?"":"s"}</small></div>
    <div class="kpi ${cnt.vencidos.length?"alert":""}"><label>Vencido</label><b>${BRL(sum(cnt.vencidos))}</b><small>${cnt.vencidos.length} cobrança${cnt.vencidos.length===1?"":"s"}</small></div>
    <div class="kpi"><label>A validar</label><b>${BRL(sum(cnt.validar))}</b><small>${cnt.validar.length} pagamento${cnt.validar.length===1?"":"s"}</small></div>
    <div class="kpi"><label>Validado no mês</label><b>${BRL(sum(cnt.validados.filter(p=>(p.pagoEm||"").startsWith(t.slice(0,7)))))}</b><small>${esc(monthName(t.slice(0,7)))}</small></div>
  </div>
  <div class="row" style="margin-bottom:8px"><div class="seg" style="overflow-x:auto;max-width:100%">${[["abertos","Em aberto"],["vencidos","Vencidos"],["validar","A validar"],["validados","Validados"],["cancelados","Cancelados"],["todos","Todos"]].map(([k,l])=>`<button class="${S.pagStatus===k?"on":""}" data-act="pagStatus" data-f="${k}">${l}</button>`).join("")}</div></div>
  ${(()=>{const fl=[];if(S.pagForma)fl.push(FORMAS[S.pagForma]||S.pagForma);if(S.pagDt==="pago")fl.push("por data de pagamento");if(S.pagDe)fl.push("de "+fmtDate(S.pagDe));if(S.pagAte)fl.push("até "+fmtDate(S.pagAte));if(S.pagOri)fl.push(S.pagOri==="imp"?"importadas":"lançadas no sistema novo");const aberto=S.pagFiltAberto;
  return `<div class="row" style="margin-bottom:8px"><input type="search" id="pagQ" placeholder="Buscar cliente ou descrição" value="${esc(S.pagQ)}" style="max-width:300px"><button type="button" class="btn" data-act="pagFiltTog" aria-expanded="${!!aberto}">Filtros${fl.length?` <span class="cnt">${fl.length}</span>`:""} ${aberto?"▴":"▾"}</button>${!aberto?fl.map(f=>`<span class="pill">${esc(f)}</span>`).join(""):""}<span class="grow"></span>${cnt.vencidos.length&&["abertos","vencidos","todos"].includes(S.pagStatus)?`<button type="button" class="btn sm ghost" data-act="pagPlano">${S.pagPlano?"Juntar vencidas por cliente":"Ver parcela por parcela"}</button>`:""}${S.dl?`<button class="btn sm ghost" data-act="pagCsv">Exportar CSV</button>`:""}</div>
  <div class="filtros-box row" style="margin-bottom:12px" ${aberto?"":"hidden"}><select id="pagForma" style="width:auto" aria-label="Forma de pagamento"><option value="">Todas as formas</option>${Object.entries(FORMAS).map(([k,l])=>`<option value="${k}" ${S.pagForma===k?"selected":""}>${l}</option>`).join("")}</select>
    <select id="pagDt" style="width:auto" aria-label="Filtrar datas por">${opt("venc","Por vencimento",S.pagDt==="venc")}${opt("pago","Por data de pagamento",S.pagDt==="pago")}</select><input type="date" id="pagDe" value="${esc(S.pagDe)}" aria-label="De" style="width:auto"><input type="date" id="pagAte" value="${esc(S.pagAte)}" aria-label="Até" style="width:auto">${S.pagDe||S.pagAte?`<button class="btn sm ghost" data-act="pagLimpa">Limpar datas</button>`:""}
    <select id="pagOri" style="width:auto" aria-label="Origem">${opt("","Todas as origens",!S.pagOri)}${opt("novo","Lançadas no sistema novo",S.pagOri==="novo")}${opt("imp","Importadas do sistema antigo",S.pagOri==="imp")}</select></div>`})()}
  ${S.pagSel.length?`<div class="sel-bar"><span><b>${S.pagSel.length}</b> selecionada${S.pagSel.length>1?"s":""} · ${BRL(selV)}</span>${selPend?`<button class="btn sm primary" data-act="pagLote">Receber em lote${selPend<S.pagSel.length?` (${selPend} em aberto)`:""}</button>`:""}${adminLote()?`<button class="btn sm danger" data-act="excluirLote" data-t="pagamentos">Excluir selecionadas</button>`:""}<button class="btn sm ghost" data-act="pagSelLimpa">Limpar seleção</button></div>`:""}
  ${loading("pags")?`<div class="empty">Carregando…</div>`:pagTable(list,true,true)}${list.length?`<p style="margin:8px 0 0;color:var(--muted);font-size:.85rem">${list.length} cobrança${list.length===1?"":"s"} no filtro · total ${BRL(sum(list))}</p>`:""}`};
/* Exclusão em lote (limpar lançamentos de teste): só administração, fora do "Ver como". */
const adminLote=()=>papelReal()==="admin"&&!S.verComo;
function vendasFiltradasIds(){const q=S.vdQ.trim().toLowerCase();return vendasLista().filter(r=>r.k==="v"&&(!S.vdOri||(S.vdOri==="imp")===!!r.imp)&&(!S.vdMes||r.data.startsWith(S.vdMes))&&(!S.vdSt||r.st===S.vdSt)&&(!S.vdVend||r.vends.includes(S.vdVend))&&(!q||(cli(r.clienteId)?.nome||"").toLowerCase().includes(q)||r.desc.toLowerCase().includes(q))).map(r=>r.id)}
async function excluirLoteModal(tipo){if(!adminLote())return;const ids=tipo==="vendas"?S.vdSel:S.pagSel;if(!ids.length)return;
  let r;try{r=await SL.api("POST","/api/admin/excluir-lote",{tipo,ids,simular:true})}catch(e){toast(e.userMessage||"Não foi possível conferir a seleção");return}
  const linhas=tipo==="vendas"?[`<b>${r.vendas}</b> venda${r.vendas===1?"":"s"} · ${BRL(r.valorVendas)}`,`${r.pacotes} pacote${r.pacotes===1?"":"s"} dessas vendas`,`${r.parcelas} parcela${r.parcelas===1?"":"s"} de contas a receber · ${BRL(r.valorParcelas)}`,r.agendamentosApagados?`${r.agendamentosApagados} sessão(ões) marcada(s) desses pacotes saem da agenda`:"",r.agendamentosMantidos?`${r.agendamentosMantidos} sessão(ões) já feita(s) ficam no histórico, sem o pacote`:"",r.contratos?`${r.contratos} contrato(s) em PDF anexado(s)`:""]
    :[`<b>${r.parcelas}</b> conta${r.parcelas===1?"":"s"} a receber · ${BRL(r.valorParcelas)}`];
  const imp=(tipo==="vendas"?S.vendas.filter(v=>ids.includes(v.id)):S.pags.filter(p=>ids.includes(p.id))).filter(x=>x.importado).length;
  openModal({title:tipo==="vendas"?"Excluir vendas selecionadas":"Excluir contas a receber selecionadas",submit:"Excluir de vez",
    body:`<p style="margin:0 0 8px">Será apagado:</p><ul style="margin:0 0 10px;padding-left:18px">${linhas.filter(Boolean).map(x=>`<li>${x}</li>`).join("")}</ul>
      ${imp?`<div class="note bad">Atenção: ${imp} dos itens selecionados vieram do sistema antigo (dados reais). Confira se é isso mesmo.</div>`:""}
      <div class="note warn">Antes de apagar, o sistema guarda uma cópia de segurança completa (Configurações → Segurança). Se errar, dá para voltar por ela.</div>
      ${fld("xl_s","Sua senha de administrador, para confirmar",`<input type="password" id="xl_s" name="senha" autocomplete="current-password" required>`)}`,
    onSubmit:async fd=>{try{const x=await SL.api("POST","/api/admin/excluir-lote",{tipo,ids,senha:fd.get("senha")});
        if(tipo==="vendas")S.vdSel=[];else S.pagSel=[];toast(`Excluído. Cópia de segurança nº ${x.copia} guardada antes.`);render();return true}
      catch(e){toast(e.userMessage||"Não foi possível excluir");return false}}})}
function loteModal(ps=S.pags.filter(p=>S.pagSel.includes(p.id)&&p.status==="pendente")){const tot=sumV(ps);
  openModal({title:"Receber em lote",submit:"Marcar como pagas",
    body:`<p style="margin:0">${ps.length} cobrança${ps.length>1?"s":""} · <b>${BRL(tot)}</b> · ${esc([...new Set(ps.map(p=>cli(p.clienteId)?.nome).filter(Boolean))].slice(0,4).join(", "))}</p>
      <div class="fgrid">${fld("lt_d","Data do pagamento",`<input type="date" id="lt_d" name="pagoEm" value="${today()}">`)}${fld("lt_f","Forma",`<select id="lt_f" name="forma"><option value="">Manter a de cada cobrança</option>${Object.entries(FORMAS).map(([k,l])=>opt(k,l,false)).join("")}</select>`)}${contas().length?fld("lt_c","Entrou em",`<select id="lt_c" name="contaId"><option value="">Conta padrão da forma</option>${contas().map(c=>opt(c.id,c.nome,false)).join("")}</select>`):""}</div>
      <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="val"> Já conferi no extrato (marcar como validadas)</label>`,
    onSubmit:async fd=>{const v=fd.get("val")==="on";let k=0;for(const p of ps){const forma=fd.get("forma")||p.forma;if(await patch("pagamentos",p.id,{status:v?"validado":"pago",pagoEm:fd.get("pagoEm")||today(),forma,contaId:fd.get("contaId")||contaPadrao(forma),...(v?{validadoEm:today()}:{})}))k++}S.pagSel=[];toast(`${k} cobrança${k>1?"s":""} recebida${k>1?"s":""}`)}})}

/* ----- Configurações ----- */
V.config=function(){if(!S.cfgDraft){S.cfgDraft=clone(S.config);S.cfgDraft.pacotesModelo=S.cfgDraft.pacotesModelo||[];S.cfgDraft.contas=S.cfgDraft.contas||[];S.cfgDraft.categoriasTxt=categorias().join("\n");S.cfgDraft.centrosTxt=centrosCusto().join("\n");S.cfgDraft.motivosCancTxt=motivosCancAg().join("\n");S.cfgDraft.horarios=horarios();S.cfgDraft.permissoes=permissoes();S.cfgDraft.perfisComissao=(S.cfgDraft.perfisComissao||[]).map(x=>({...x,pctForma:{...(x.pctForma||{})}}));S.cfgDraft.origensTxt=origens().join("\n");S.cfgDraft.campanhasTxt=campanhasMkt().join("\n");S.cfgDraft.site={...SITE_PADRAO,...(S.cfgDraft.site||{})}}const d=S.cfgDraft;const tab=S.cfgTab;
  const tabs=[["clinica","Clínica e salas"],["equipe","Equipe e acesso"],["catalogo","Catálogo e preços"],["horarios","Horários e bloqueios"],["site","Site"],["midias","Mídias e campanhas"],["financeiro","Financeiro"],...(papelReal()==="admin"?[["migracao","Migração"],["integracoes","Integrações"],["agentes","Robô de IA"],["seguranca","Segurança"]]:[])];
  const pend=0;
  let body="";
  if(tab==="clinica"){
    const rowS=(s,i)=>`<div class="cfg-row"><div class="row" style="flex-wrap:nowrap"><input type="text" id="cs_n_${i}" data-cfg="salas.${i}.nome" value="${esc(s.nome||"")}" placeholder="Sala"><input type="text" id="cs_e_${i}" data-cfg="salas.${i}.equipamento" value="${esc(s.equipamento||"")}" placeholder="Equipamento (ex.: Diodo 808 nm)"></div><button class="btn sm danger" data-act="cfgDel" data-k="salas" data-i="${i}">Remover</button></div>`;
    body=`<div class="card"><h2 style="margin-bottom:12px">Clínica</h2><div class="field" style="max-width:360px"><label for="cfgNome">Nome exibido</label><input type="text" id="cfgNome" data-cfg="nome" value="${esc(d.nome||"")}"></div>
      <h3 style="margin:14px 0 6px">Dados impressos no receituário e nas declarações</h3><div class="fgrid">${fld("cfgDocCnpj","CNPJ",`<input type="text" id="cfgDocCnpj" data-cfg="docCnpj" value="${esc(d.docCnpj||d.nfse?.cnpj||"")}">`)}${fld("cfgDocTel","Telefone",`<input type="text" id="cfgDocTel" data-cfg="docTelefone" value="${esc(d.docTelefone||"")}">`)}${fld("cfgDocEnd","Endereço",`<input type="text" id="cfgDocEnd" data-cfg="docEndereco" value="${esc(d.docEndereco||"")}" placeholder="Rua, número, bairro, cidade">`)}</div></div>
    ${accAbrir("salas","Salas e máquinas",d.salas.length?`${d.salas.length} sala${d.salas.length>1?"s":""}: ${d.salas.map(x=>x.nome||"sem nome").join(", ")}`:"Nenhuma sala cadastrada")}<div class="row" style="justify-content:flex-end;margin-bottom:8px"><button class="btn sm" data-act="cfgAdd" data-k="salas">Adicionar sala</button></div>${d.salas.map(rowS).join("")||`<div class="empty">Nenhuma sala cadastrada.</div>`}${accFechar}
    ${accAbrir("contrato","Modelo de contrato",d.contratoModelo?"Texto personalizado":"Texto padrão")}<div class="row" style="justify-content:flex-end"><button class="btn sm ghost" data-act="ctReset" data-k="contratoModelo">Restaurar texto padrão</button></div>
      <p style="margin:0 0 8px;color:var(--muted)">Campos trocados automaticamente: {numero} {data} {dataExtenso} {cliente} {cpf} {nascimento} {sexo} {endereco} {celular} {telFixo} {email} {razaoSocial} {cnpj} {enderecoClinica} {telefoneClinica} {itens} {statusVenda} {numParcelas} {formaPrincipal} {parcelas} {valor} {pagamento} {validade} {sessoes} {areas}. Razão social, CNPJ e endereço vêm de Configurações &gt; Site e dos dados da clínica acima. Revise o texto com seu advogado.</p>
      <textarea id="cfgCt" data-cfg="contratoModelo" style="min-height:260px;font-size:.85rem">${esc(d.contratoModelo||CONTRATO_PADRAO)}</textarea>${accFechar}
    ${accAbrir("termo","Modelo do termo de ciência",d.termoModelo?"Texto personalizado":"Texto padrão")}<div class="row" style="justify-content:flex-end"><button class="btn sm ghost" data-act="ctReset" data-k="termoModelo">Restaurar texto padrão</button></div>
      <p style="margin:0 0 8px;color:var(--muted)">Assinado junto com o contrato, com a mesma assinatura. Aceita os mesmos campos do contrato.</p>
      <textarea id="cfgTm" data-cfg="termoModelo" style="min-height:200px;font-size:.85rem">${esc(d.termoModelo||TERMO_PADRAO)}</textarea>${accFechar}
    ${accAbrir("inad","Inadimplência no cartão recorrente",`Suspende com ${d.inadParcelas??4} parcelas · prazo ${d.inadPrazoDias??15} dias · multa ${d.inadMultaPct??10}%`)}<p style="margin:0 0 10px;color:var(--muted);max-width:75ch">Venda no recorrente com este número de parcelas vencidas fica <b>suspensa</b> (não agenda pela equipe, site nem robô) e entra na lista de Contas a receber. A rescisão é sempre manual: só depois de notificar a cliente e de passar o prazo. Use os mesmos números da cláusula 11 do contrato, revisada pelo advogado.</p>${d.contratoModelo&&!/RESCIS[ÃA]O POR INADIMPLEMENTO/i.test(d.contratoModelo)?`<div class="note warn" style="margin-bottom:10px">O modelo de contrato acima foi personalizado e não tem as cláusulas 11.1 a 11.9. Sem elas, os contratos novos não entram na suspensão nem na rescisão por inadimplência. Para usar o texto novo, clique em <b>Restaurar texto padrão</b> no modelo de contrato e salve.</div>`:""}
      <div class="fgrid">${fld("cfgInP","Parcelas vencidas para suspender",`<input type="number" id="cfgInP" data-cfg="inadParcelas" min="1" max="24" step="1" value="${esc(d.inadParcelas??4)}">`)}${fld("cfgInD","Prazo da notificação (dias)",`<input type="number" id="cfgInD" data-cfg="inadPrazoDias" min="1" max="90" step="1" value="${esc(d.inadPrazoDias??15)}">`)}${fld("cfgInM","Multa compensatória na rescisão (%)",`<input type="number" id="cfgInM" data-cfg="inadMultaPct" min="0" max="50" step="0.5" value="${esc(d.inadMultaPct??10)}">`)}</div>${accFechar}
    ${accAbrir("priv","Privacidade dos dados","Como o sistema protege as informações das clientes")}<p style="margin:0;color:var(--muted);max-width:70ch">Os dados das clientes (incluindo anamnese, que é dado de saúde pela LGPD) ficam no banco deste app. Cada pessoa entra com login e senha próprios, e o servidor só entrega a cada função o que ela pode ver (por exemplo, o perfil de vendas não recebe os dados de saúde). Toda alteração fica registrada na aba Segurança.</p>${accFechar}`}
  else if(tab==="equipe"){
    const livres=d.profissionais.filter(p=>!p.userId&&p.ativo!==false);
    const rowP=(p,i)=>`<div class="eq-row"><input type="color" id="cp_c_${i}" data-cfg="profissionais.${i}.cor" value="${esc(p.cor||"#0D7A72")}" aria-label="Cor na agenda">
      <input type="text" id="cp_n_${i}" data-cfg="profissionais.${i}.nome" value="${esc(p.nome||"")}" placeholder="Nome">
      <select id="cp_f_${i}" data-cfg="profissionais.${i}.funcao" aria-label="Função">${Object.entries(FUNCOES).map(([k,l])=>opt(k,l,funcaoOf(p)===k)).join("")}</select>
      <input type="number" id="cp_m_${i}" data-cfg="profissionais.${i}.comissao" value="${esc(p.comissao??"")}" placeholder="Com. %" min="0" max="100" step="0.5" aria-label="Comissão em %">
      <input type="text" id="cp_r_${i}" data-cfg="profissionais.${i}.registro" value="${esc(p.registro||"")}" placeholder="Registro (opcional)">
      <button class="btn sm danger" data-act="cfgDel" data-k="profissionais" data-i="${i}">Remover</button>
      <div class="eq-meta"><label style="display:flex;gap:6px;align-items:center"><input type="checkbox" data-cfgbool="profissionais.${i}.ativo" ${p.ativo!==false?"checked":""}> Ativa</label>
        <label style="display:flex;gap:6px;align-items:center">Meta de vendas no mês (R$)<input type="number" id="cp_mv_${i}" data-cfg="profissionais.${i}.metaVendas" value="${esc(p.metaVendas??"")}" min="0" step="100" style="width:120px" placeholder="Sem meta"></label>
        <span>${funcaoOf(p)==="aplicadora"?"Coluna na agenda":funcaoOf(p)==="agenda"?`<label style="display:flex;gap:6px;align-items:center"><input type="checkbox" data-cfgbool="profissionais.${i}.soAvaliacao" ${p.soAvaliacao?"checked":""}> Só para avaliações</label>`:"Não aparece na agenda"}</span>
        ${["aplicadora","agenda"].includes(funcaoOf(p))?`<button class="btn sm ghost" data-act="horProf" data-i="${i}">${p.horarioProprio?"Horário próprio":"Usa o horário da clínica"}</button>`:""}
        ${funcaoOf(p)!=="agenda"?`${pode("rh")&&p.id?`<button class="btn sm ghost" data-act="rhFichaDe" data-id="${esc(p.id)}">Ficha no RH</button>`:""}<select data-cfg="profissionais.${i}.perfilComissaoId" aria-label="Perfil de comissão" style="width:auto;font-size:.82rem;padding:4px 8px"><option value="">Comissão: % fixo</option>${(d.perfisComissao||[]).map(x=>opt(x.id,"Comissão: "+(x.nome||"perfil"),p.perfilComissaoId===x.id)).join("")}</select>`:""}
        <span class="row">${loginCelula(p)}</span></div></div>`;
    const perm=d.permissoes;const eqF=S.eqFiltro||"ativas";const nAt=d.profissionais.filter(p=>p.ativo!==false).length,nIn=d.profissionais.length-nAt;
    const eqVis=d.profissionais.map((p,i)=>[p,i]).filter(([p])=>eqF==="todas"||(eqF==="ativas")===(p.ativo!==false));
    body=`<div class="card"><div class="card-head"><h2>Equipe</h2><div class="row" style="flex-wrap:nowrap"><select id="eqFiltro" aria-label="Mostrar equipe" style="width:auto">${opt("ativas",`Somente ativas (${nAt})`,eqF==="ativas")}${opt("inativas",`Somente inativas (${nIn})`,eqF==="inativas")}${opt("todas",`Todas (${d.profissionais.length})`,eqF==="todas")}</select><button class="btn sm" data-act="cfgAdd" data-k="profissionais">Adicionar pessoa</button></div></div>
      <p style="margin:0 0 6px;color:var(--muted)">Função define o que a pessoa vê. Aplicadoras aparecem na agenda. A comissão (%) ou o perfil de comissão é usado em Financeiro, Comissões. "Agenda extra" cria colunas como Encaixe ou Avaliação, sem ser uma pessoa.</p>
      ${eqVis.map(([p,i])=>rowP(p,i)).join("")||`<div class="empty">${d.profissionais.length?(eqF==="ativas"?"Ninguém ativo. Troque o filtro para ver as inativas.":"Ninguém inativo."):"Ninguém cadastrado ainda."}</div>`}</div>
    ${loginsCard()}
    <div class="card"><div class="card-head"><h2>Perfis de comissão</h2><button class="btn sm" data-act="cfgAdd" data-k="perfisComissao">Adicionar perfil</button></div>
      <p style="margin:0 0 8px;color:var(--muted)">O perfil diz quanto a pessoa ganha em cada venda. <b>% por forma de pagamento</b>: preencha o percentual de cada forma (ex.: crédito 3, recorrente 4, débito 2). Venda paga em mais de uma forma é dividida na proporção de cada uma. <b>Faixas</b> (opcional): valem para as formas deixadas em branco, uma por linha, no formato <b>até 10000 = 2</b> e por último <b>acima = 3</b>, sobre o total do mês. Forma em branco e sem faixas usa o % fixo da pessoa. Sessões das aplicadoras não têm forma de pagamento e usam as faixas ou o % fixo.</p>
      ${(d.perfisComissao||[]).map((x,i)=>`<div class="cfg-row" style="display:block"><div class="row" style="justify-content:space-between"><input type="text" id="pc_n_${i}" data-cfg="perfisComissao.${i}.nome" value="${esc(x.nome||"")}" placeholder="Nome do perfil (ex.: Vendas)" aria-label="Nome do perfil" style="max-width:260px"><button class="btn sm danger" data-act="cfgDel" data-k="perfisComissao" data-i="${i}">Remover</button></div>
        <div style="margin:8px 0 4px;font-weight:600;font-size:.88rem">% por forma de pagamento</div>
        <div class="row" style="gap:10px">${FORMAS_COM.map(f=>`<label style="display:flex;flex-direction:column;gap:2px;font-size:.82rem">${esc(FORMAS[f])}<input type="number" id="pc_${f}_${i}" data-cfg="perfisComissao.${i}.pctForma.${f}" value="${esc(x.pctForma?.[f]??"")}" min="0" max="100" step="0.1" placeholder="%" style="width:96px"></label>`).join("")}</div>
        <label for="pc_f_${i}" style="display:block;margin:8px 0 4px;font-weight:600;font-size:.88rem">Faixas (opcional)</label><textarea id="pc_f_${i}" data-cfg="perfisComissao.${i}.faixasTxt" placeholder="até 10000 = 2&#10;acima = 3" style="min-height:60px;max-width:420px">${esc(x.faixasTxt||"")}</textarea></div>`).join("")||`<div class="empty">Nenhum perfil. Sem perfil, vale o % fixo de cada pessoa.</div>`}</div>
    <div class="card"><div class="card-head"><h2>Permissões por função</h2><span>Administração vê tudo</span></div>
      <div class="tbl-wrap"><table class="perm"><thead><tr><th>Tela</th><th>Gerência</th><th>Vendas</th><th>Aplicadora</th></tr></thead><tbody>
      <tr><td>Painel do dia</td><td>Sempre</td><td>Sempre</td><td>Sempre</td></tr>
      ${MODULOS.map(([k,l])=>`<tr><td>${esc(l)}</td>${["gerente","vendas","aplicadora"].map(r=>`<td><input type="checkbox" data-cfgbool="permissoes.${r}.${k}" ${perm[r][k]?"checked":""} aria-label="${esc(l)} para ${esc(FUNCOES[r])}"></td>`).join("")}</tr>`).join("")}
      </tbody></table></div>
      <p style="margin:10px 0 0;color:var(--muted)">Use “Ver como” na barra lateral para conferir o que cada função enxerga.</p></div>`}
  else if(tab==="catalogo"){
    /* Com o catálogo importado (centenas de áreas e pacotes) a tela mostra listas compactas com busca;
       as áreas de cada pacote só aparecem para escolher ao editar o pacote. */
    const nA=norm(S.catAq||""),nP=norm(S.catPq||""),LIM=20;
    const areasF=d.areas.map((a,i)=>[a,i]).filter(([a])=>!String(a.nome||"").trim()||!nA||norm(a.nome).includes(nA)).sort((x,y)=>(!!String(x[0].nome||"").trim())-(!!String(y[0].nome||"").trim()));
    const rowA=([a,i])=>`<tr><td><input type="text" id="ca_n_${i}" data-cfg="areas.${i}.nome" value="${esc(a.nome||"")}" placeholder="Nome da área" aria-label="Nome da área"></td><td><input type="number" id="ca_p_${i}" data-cfg="areas.${i}.preco" value="${esc(a.preco??"")}" step="0.01" min="0" aria-label="Preço da sessão avulsa"></td><td><input type="number" id="ca_p2_${i}" data-cfg="areas.${i}.preco2" value="${esc(a.preco2??"")}" step="0.01" min="0" placeholder="—" aria-label="Preço na tabela 2"></td><td><input type="number" id="ca_d_${i}" data-cfg="areas.${i}.duracao" value="${esc(a.duracao??"")}" step="5" min="5" aria-label="Duração em minutos"></td><td class="num"><button class="btn sm ghost danger" data-act="cfgDel" data-k="areas" data-i="${i}" aria-label="Remover ${esc(a.nome||"área")}">Remover</button></td></tr>`;
    const nomesAreas=m=>(m.areas||[]).map(id=>d.areas.find(a=>a.id===id)?.nome).filter(Boolean);
    const pkF=d.pacotesModelo.map((m,i)=>[m,i]).filter(([m])=>{const ar=m.areas||[];if(S.catPf==="unica"&&+m.sessoes>1)return false;if(S.catPf==="pacote"&&!(+m.sessoes>1))return false;if(S.catPf==="semarea"&&ar.length)return false;
      return!nP||norm(m.nome).includes(nP)||nomesAreas(m).some(n=>norm(n).includes(nP))});
    const rowM=([m,i])=>{const ns=nomesAreas(m);const resumo=ns.length?esc(ns.slice(0,2).join(", "))+(ns.length>2?` <span class="pill">+${ns.length-2}</span>`:""):`<span class="pill pendente">Sem área</span>`;
      return `<tr class="click" data-act="catPkg" data-i="${i}"><td><b>${esc(m.nome||"Pacote sem nome")}</b><small class="sub">${resumo}</small></td><td class="num">${m.vitalicio?"Vitalício":esc(m.sessoes||1)}</td><td class="num">${BRL(+m.precoVista||0)}</td><td class="num">${BRL(+m.precoPrazo||0)}${+m.maxParcelas>1?` <small>até ${esc(m.maxParcelas)}x</small>`:""}</td><td class="num"><button class="btn sm" data-act="catPkg" data-i="${i}">Editar</button></td></tr>`};
    const mais=(n,k)=>n>LIM&&!S[k]?`<div class="row" style="justify-content:center;margin-top:8px"><button class="btn sm" data-act="catMais" data-k="${k}">Mostrar todos (${n})</button></div>`:"";
    const sub=S.catSub==="areas"?"areas":"pacotes";
    const seg=`<div class="seg" role="tablist" style="margin-bottom:12px">${[["pacotes",`Pacotes de venda (${d.pacotesModelo.length})`],["areas",`Áreas e preço avulso (${d.areas.length})`]].map(([k,l])=>`<button type="button" role="tab" aria-selected="${sub===k}" class="${sub===k?"on":""}" data-act="catSub" data-k="${k}">${l}</button>`).join("")}</div>`;
    body=seg+(sub==="areas"?`<div class="card"><div class="card-head"><h2>Áreas e preço avulso</h2><span>${d.areas.length} área${d.areas.length===1?"":"s"}</span><button class="btn sm" data-act="cfgAdd" data-k="areas">Adicionar área</button></div>
      <div class="row" style="margin-bottom:10px"><input type="search" id="catAq" placeholder="Buscar área" value="${esc(S.catAq||"")}" style="max-width:280px" autocomplete="off"></div>
      ${areasF.length?`<div class="tbl-wrap"><table class="cat-tbl"><thead><tr><th>Área</th><th style="width:130px">Preço avulso (R$)</th><th style="width:120px" title="Segunda tabela de preço, opcional (ex.: promoção, parceria)">Tabela 2 (R$)</th><th style="width:100px">Minutos</th><th style="width:90px"></th></tr></thead><tbody>${(S.catAmais?areasF:areasF.slice(0,LIM)).map(rowA).join("")}</tbody></table></div>${mais(areasF.length,"catAmais")}`:`<div class="empty">${d.areas.length?"Nenhuma área com esse nome.":"Nenhuma área cadastrada."}</div>`}</div>`:`<div class="card"><div class="card-head"><h2>Pacotes de venda (tabela de preços)</h2><span>${d.pacotesModelo.length} pacote${d.pacotesModelo.length===1?"":"s"}</span><button class="btn sm" data-act="catPkg">Adicionar pacote</button></div>
      <p style="margin:0 0 10px;color:var(--muted)">Ao vender, escolha um destes pacotes e áreas, sessões e preço são preenchidos sozinhos. Clique num pacote para ver e mudar as áreas e os preços.</p>
      <div class="row" style="margin-bottom:10px"><input type="search" id="catPq" placeholder="Buscar pacote ou área" value="${esc(S.catPq||"")}" style="max-width:280px" autocomplete="off">
        <select id="catPf" style="width:auto" aria-label="Filtrar pacotes">${opt("","Todos os pacotes",!S.catPf)}${opt("pacote","Com 2 ou mais sessões",S.catPf==="pacote")}${opt("unica","Sessão única / manutenção",S.catPf==="unica")}${opt("semarea","Sem área escolhida",S.catPf==="semarea")}</select></div>
      ${pkF.length?`<div class="tbl-wrap"><table class="cat-tbl"><thead><tr><th>Pacote e áreas</th><th class="num">Sessões</th><th class="num">À vista</th><th class="num">Parcelado</th><th></th></tr></thead><tbody>${(S.catPmais?pkF:pkF.slice(0,LIM)).map(rowM).join("")}</tbody></table></div>${mais(pkF.length,"catPmais")}`:`<div class="empty">${d.pacotesModelo.length?"Nenhum pacote encontrado.":"Nenhum pacote de venda cadastrado."}</div>`}</div>`)}
  else if(tab==="site"){const st=d.site;const url=location.origin+"/";const inp=(k,l,tipo="text",extra="")=>fld("cfs_"+k,l,`<input type="${tipo}" id="cfs_${k}" data-cfg="site.${k}" value="${esc(st[k]??"")}" ${extra}>`);
    const vis=(lista,k)=>{const l=lista.filter(x=>String(x.nome||"").trim());if(!l.length)return"";const oc=new Set(st[k]||[]);return pickList(l,{attr:`data-siteoculta="${k}"`,sel:l.filter(x=>!oc.has(x.id)).map(x=>x.id),ph:k==="pacotesOcultos"?"Buscar pacote":"Buscar área",nome:"no site"})};
    const pend=pendenciasSite(st);const pedidos=[...(S.pedDir||[])].sort((a,b)=>String(b.criadoEm).localeCompare(String(a.criadoEm)));const abertos=pedidos.filter(x=>x.status!=="respondido").length;
    const sub=["geral","empresa","google","cookies","pedidos"].includes(S.siteSub)?S.siteSub:"geral";
    const seg=`<div class="seg" role="tablist" style="margin-bottom:12px">${[["geral","Vitrine e contato"],["empresa",`Empresa e políticas${pend.length?` (${pend.length} pendente${pend.length>1?"s":""})`:""}`],["google","Google e buscas"],["cookies","Cookies e medição"],["pedidos",`Pedidos das clientes${abertos?` (${abertos})`:""}`]].map(([k,l])=>`<button type="button" role="tab" aria-selected="${sub===k}" class="${sub===k?"on":""}" data-act="siteSub" data-k="${k}">${esc(l)}</button>`).join("")}</div>`;
    const geral=`<div class="card"><div class="card-head"><h2>Seu site</h2><a class="btn sm" href="${esc(url)}" target="_blank" rel="noopener">Abrir o site</a></div>
      <p style="margin:0 0 10px;color:var(--muted);max-width:75ch">Endereço: <b>${esc(url)}</b>. As clientes veem as áreas e pacotes do Catálogo, compram pelo Mercado Pago e escolhem o horário nos horários livres da Agenda. Compras pagas entram sozinhas em <b>Vendas</b> (com a sessão confirmada na Agenda). Quem começa a compra e não paga vira <b>lead</b> no Comercial, com origem “Site”, para a equipe ligar.</p>
      ${mpOn()?"":`<div class="note warn">O Mercado Pago ainda não está ligado (Integrações). Até lá, o carrinho do site envia o pedido pelo WhatsApp.</div>`}
      <div class="row" style="gap:18px;margin-top:8px"><label style="display:flex;gap:8px;align-items:center"><input type="checkbox" data-cfgbool="site.ativo" ${st.ativo!==false?"checked":""}> Vendas pelo site ligadas</label>
      <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" data-cfgbool="site.agendamentoOnline" ${st.agendamentoOnline===true?"checked":""}> Agendamento online pelo site (desligado: a cliente agenda pelo WhatsApp)</label>
      <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" data-cfgbool="site.vlibras" ${st.vlibras!==false?"checked":""}> Tradutor de Libras (VLibras) no botão Acessibilidade do site</label></div>
      ${st.whatsapp?"":`<div class="note warn" style="margin-top:10px">Preencha o WhatsApp em “Textos e contato”: é por ele que as clientes agendam e tiram dúvidas.</div>`}</div>
    <div class="card"><h2 style="margin-bottom:12px">Textos e contato</h2>
      <div class="field"><label for="cfs_frase">Frase de apresentação</label><input type="text" id="cfs_frase" data-cfg="site.frase" value="${esc(st.frase||"")}" maxlength="180"></div>
      <div class="field"><label for="cfs_apartir">Sessão avulsa “a partir de” (R$)</label><input type="number" id="cfs_apartir" data-cfg="site.avulsaAPartirDe" value="${esc(st.avulsaAPartirDe??39.9)}" min="0" step="0.01" style="max-width:160px"><small style="color:var(--muted)">Aparece no topo do site e na seção de sessões avulsas. Deixe 0 para usar o menor preço das áreas. Confira se existe área com esse preço.</small></div>
      <div class="field"><label for="cfs_sobre">Sobre a clínica (opcional)</label><textarea id="cfs_sobre" data-cfg="site.sobre" style="min-height:80px">${esc(st.sobre||"")}</textarea></div>
      <div class="fgrid">${inp("whatsapp","WhatsApp","tel",'placeholder="(61) 90000-0000"')}${inp("telefone","Telefone fixo (opcional)","tel")}${inp("email","E-mail","email")}${inp("instagram","Instagram","text",'placeholder="@softlaser"')}</div>
      <div class="fgrid">${inp("endereco","Endereço completo","text",'placeholder="Rua, número, bairro - Cidade/UF"')}${inp("mapa","Link do Google Maps (opcional)")}</div>
      <p style="margin:6px 0 0;color:var(--muted)">Endereço, WhatsApp e e-mail aparecem no rodapé, na página de contato e nas políticas. Razão social e CNPJ ficam na aba “Empresa e políticas”.</p></div>
    <div class="card"><h2 style="margin-bottom:8px">O que aparece no site</h2><p style="margin:0 0 8px;color:var(--muted)">Desmarque o que não quer vender pelo site. Preços e nomes vêm de Catálogo e preços; áreas sem preço não aparecem.</p>
      <p style="margin:0 0 8px;color:var(--muted)">Os pacotes e as áreas mais vendidos nos últimos 12 meses aparecem primeiro, sozinhos. O site mostra só a ordem, nunca as quantidades.</p>
      <label style="display:flex;gap:8px;align-items:flex-start;margin-bottom:10px"><input type="checkbox" data-cfgbool="site.umPrecoPorPacote" ${st.umPrecoPorPacote===true?"checked":""} style="margin-top:4px"><span>Um preço só por pacote<small style="display:block;color:var(--muted)">Quando o mesmo pacote existe com preço comum e com preço de promoção, o site mostra e cobra só o da promoção, em todas as listas. A tabela de preços da clínica não muda.</small></span></label>
      <h3 class="det-h">Pacotes</h3>${vis(d.pacotesModelo,"pacotesOcultos")||`<span style="color:var(--muted)">Nenhum pacote no catálogo.</span>`}
      <h3 class="det-h">Sessões avulsas por área</h3>${vis(d.areas,"areasOcultas")||`<span style="color:var(--muted)">Nenhuma área no catálogo.</span>`}</div>
    <div class="card"><h2 style="margin-bottom:4px">Regras do agendamento online</h2><p style="margin:0 0 12px;color:var(--muted)">Só valem se o agendamento online estiver ligado. Com ele desligado, o site leva a cliente ao WhatsApp.</p>
      <div class="fgrid">${inp("antecedenciaHoras","Antecedência mínima (horas)","number",'min="0" step="1"')}${inp("diasAgenda","Mostrar agenda dos próximos (dias)","number",'min="1" max="120" step="1"')}${inp("reservaMinutos","Reserva enquanto paga (minutos)","number",'min="10" max="240" step="5"')}${inp("intervaloMinDias","Intervalo mínimo entre sessões (dias)","number",'min="0" step="1"')}${inp("passoMinutos","Horários de quantos em quantos minutos","number",'min="10" step="5"')}</div>
      <p style="margin:6px 0 0;color:var(--muted)">O site usa os horários de atendimento, folgas e bloqueios da aba Horários e as aplicadoras ativas da Equipe. Sessões do site aparecem na Agenda com a observação “pelo site”.</p></div>`;
    const ta=(k,l,ph="")=>fld("cfs_"+k,l,`<input type="text" id="cfs_${k}" data-cfg="site.${k}" value="${esc(st[k]??"")}" ${ph?`placeholder="${esc(ph)}"`:""}>`);
    const empresa=`${pend.length?`<div class="note warn"><b>Falta preencher para o site ficar dentro das regras:</b><ul style="margin:6px 0 0 18px;padding:0">${pend.map(x=>`<li>${esc(x)}</li>`).join("")}</ul></div>`:`<div class="note ok">Dados da empresa completos. Eles aparecem no rodapé, nos termos e na política de privacidade.</div>`}
    <div class="card"><h2 style="margin-bottom:4px">Dados da empresa</h2><p style="margin:0 0 12px;color:var(--muted);max-width:75ch">A lei do comércio eletrônico (Decreto 7.962/2013) exige razão social, CNPJ, endereço e contato visíveis no site. Aparecem no rodapé de todas as páginas e nos termos.</p>
      <div class="fgrid">${inp("razaoSocial","Razão social (como está no CNPJ)")}${inp("cnpj","CNPJ","text",'placeholder="00.000.000/0000-00"')}</div>
      <div class="fgrid">${ta("responsavelTecnico","Responsável técnico (opcional)","Ex.: Fulana de Tal, Biomédica, CRBM-DF 0000")}${ta("creditoImagens","Origem das fotos do site","Ex.: Fotos próprias da clínica / banco de imagens licenciado")}</div>
      <div class="fgrid">${ta("aparelho","Aparelho de laser (opcional)","Nome e modelo do aparelho, como está na nota ou no registro")}</div>
      <div class="field"><label for="cfs_textoDor">Resposta para “Dói?” na página inicial (opcional)</label><textarea id="cfs_textoDor" data-cfg="site.textoDor" maxlength="800" style="min-height:70px">${esc(st.textoDor||"")}</textarea><small style="color:var(--muted)">Só use um texto aprovado pela responsável técnica. Em branco, a pergunta não aparece na página inicial.</small></div>
      <p style="margin:6px 0 0;color:var(--muted)">O nome da responsável técnica com o número do conselho e o aparelho aparecem na página inicial, em “Quem cuida de você”. Em branco, nada aparece.</p>
      <p style="margin:6px 0 0;color:var(--muted)">Endereço, WhatsApp e e-mail ficam na aba “Vitrine e contato”. Só use no site fotos próprias, compradas ou com licença de uso.</p></div>
    <div class="card"><h2 style="margin-bottom:4px">Privacidade (LGPD)</h2><p style="margin:0 0 12px;color:var(--muted);max-width:75ch">Quem responde pelos dados das clientes (encarregado). Clínica de pequeno porte pode não nomear uma pessoa, mas precisa de um canal: se ficar em branco, o site mostra o e-mail da clínica.</p>
      <div class="fgrid">${ta("encarregadoNome","Encarregado de dados (nome)","Ex.: Lucas (administração)")}${inp("encarregadoEmail","E-mail para assuntos de dados","email",'placeholder="privacidade@softlaserbsb.com.br"')}</div></div>
    <div class="card"><h2 style="margin-bottom:4px">Cancelamento e reembolso</h2><p style="margin:0 0 12px;color:var(--muted);max-width:75ch">Regras mostradas na página “Cancelamento e reembolso” e nos termos que a cliente aceita ao comprar. Os 7 dias de arrependimento (CDC, art. 49) valem sempre, com devolução integral.</p>
      <div class="fgrid">${inp("remarcarHoras","Remarcar sem perder a sessão até (horas antes)","number",'min="0" max="72" step="1"')}${inp("validadeMeses","Validade dos pacotes (meses, 0 = sem prazo)","number",'min="0" max="60" step="1"')}${inp("prazoReembolsoDias","Prazo para devolver o dinheiro (dias)","number",'min="1" max="30" step="1"')}${inp("multaCancelamentoPct","Multa ao cancelar depois dos 7 dias (% do saldo, 0 = sem multa)","number",'min="0" max="20" step="1"')}</div>
      ${fld("cfs_descontoSessoesFeitas","Ao cancelar um pacote já começado, as sessões feitas são descontadas",`<select id="cfs_descontoSessoesFeitas" data-cfg="site.descontoSessoesFeitas">${opt("proporcional","Pelo preço que a cliente pagou no pacote (recomendado)",st.descontoSessoesFeitas!=="avulso")}${opt("avulso","Pelo preço da sessão avulsa",st.descontoSessoesFeitas==="avulso")}</select>`)}
      <label style="display:flex;gap:8px;align-items:center;margin-top:6px"><input type="checkbox" data-cfgbool="site.faltaContaSessao" ${st.faltaContaSessao!==false?"checked":""}> Falta sem aviso conta como sessão feita</label>
      <p style="margin:8px 0 0;color:var(--muted)">Multa alta ou desconto pelo preço avulso podem ser considerados abusivos (CDC, art. 51). Na dúvida, confirme com o seu contador ou advogado.</p></div>
    <div class="card"><h2 style="margin-bottom:8px">Páginas legais do site</h2><div class="row" style="gap:8px;flex-wrap:wrap">${[["/termos","Termos de uso e compra"],["/privacidade","Política de privacidade"],["/cancelamento","Cancelamento e reembolso"],["/cookies","Política de cookies"]].map(([u,l])=>`<a class="btn sm" href="${esc(u)}" target="_blank" rel="noopener">${esc(l)}</a>`).join("")}</div><p style="margin:8px 0 0;color:var(--muted)">Os textos usam os dados desta aba. Versão atual das políticas: 05/12/2026.</p></div>`;
    const cookies=`<div class="card"><h2 style="margin-bottom:4px">Aviso de cookies</h2><p style="margin:0;color:var(--muted);max-width:75ch">Na primeira visita o site mostra um aviso com dois botões do mesmo tamanho: “Aceitar” e “Só os essenciais”. Nenhum script de medição ou anúncio é carregado antes de a visitante aceitar. Ela pode mudar a escolha a qualquer hora pelo link “Preferências de cookies” no rodapé.</p></div>
    <div class="card"><h2 style="margin-bottom:4px">Medição de visitas e anúncios (opcional)</h2><p style="margin:0 0 12px;color:var(--muted);max-width:75ch">Deixe em branco se não usa. Quando preenchidos, só carregam para quem clicou em “Aceitar” no aviso de cookies.</p>
      <div class="fgrid">${inp("metaPixelId","ID do Meta Pixel (Instagram/Facebook)","text",'inputmode="numeric" placeholder="Ex.: 123456789012345"')}${inp("googleAnalyticsId","ID do Google Analytics 4","text",'placeholder="Ex.: G-ABC123XYZ"')}${inp("gtmId","ID do Google Tag Manager","text",'placeholder="Ex.: GTM-ABC1234"')}</div>
      ${st.metaPixelId&&!/^\d{5,20}$/.test(String(st.metaPixelId).trim())?`<div class="note warn">O ID do Meta Pixel tem só números.</div>`:""}${st.googleAnalyticsId&&!/^G-[A-Z0-9]{4,15}$/i.test(String(st.googleAnalyticsId).trim())?`<div class="note warn">O ID do Google Analytics começa com G-.</div>`:""}${st.gtmId&&!/^GTM-[A-Z0-9]{4,12}$/i.test(String(st.gtmId).trim())?`<div class="note warn">O ID do Google Tag Manager começa com GTM-.</div>`:""}</div>`;
    const bairroAuto=(String(st.endereco||"").match(/,\s*([^,]+?)\s*-\s*Bras[ií]lia/i)||[])[1]||"";const bairro=String(st.bairro||"").trim()||bairroAuto;const loc=bairro?`${bairro}, Brasília-DF`:"Brasília-DF";
    const codOk=v=>{const t=String(v||"").trim();return !t||/^[A-Za-z0-9_-]{10,100}$/.test(t)||/content=["'][^"']+["']/i.test(t)};
    const ext=(u,l)=>`<a class="btn sm" href="${esc(u)}" target="_blank" rel="noopener">${esc(l)}</a>`;const enc=encodeURIComponent(url);
    const gChk=[[!!st.endereco&&!!(st.whatsapp||st.telefone),"Endereço e telefone preenchidos (Vitrine e contato)"],[!!bairro,`Bairro para o Google: ${bairro||"falta"}`],[!!String(st.googleVerificacao||"").trim(),"Código de verificação do Google Search Console colado"],[/^https:\/\//.test(st.perfilGoogle||""),"Link do Perfil da Empresa no Google"],[/^https:\/\//.test(S.config.google?.link||""),"Link de avaliação do Google (Integrações)"],[!!String(st.instagram||"").trim(),"Instagram ligado ao site"]];
    const google=`<div class="card"><h2 style="margin-bottom:4px">Como o site aparece no Google</h2><p style="margin:0 0 10px;color:var(--muted);max-width:78ch">O site já entrega ao Google: título e descrição com o bairro, mapa do site (sitemap), regras para robôs (o sistema da equipe não aparece nas buscas), dados da clínica no formato do Google (endereço, horário, preços, Instagram) e imagens leves. O que falta depende de contas suas no Google.</p>
      <ul class="stack" style="list-style:none;margin:0 0 12px;padding:0">${gChk.map(([ok,l])=>`<li>${ok?`<span class="pill realizado">OK</span>`:`<span class="pill pendente">Falta</span>`} ${esc(l)}</li>`).join("")}</ul>
      <div class="row" style="gap:8px;flex-wrap:wrap">${ext("https://search.google.com/search-console","Search Console")}${ext("https://business.google.com/","Perfil da Empresa")}${ext(`https://search.google.com/test/rich-results?url=${enc}`,"Teste de pesquisa aprimorada")}${ext(`https://pagespeed.web.dev/analysis?url=${enc}`,"PageSpeed Insights")}${ext(url+"sitemap.xml","Ver sitemap.xml")}${ext(url+"robots.txt","Ver robots.txt")}</div></div>
    <div class="card"><h2 style="margin-bottom:4px">Localização</h2><p style="margin:0 0 12px;color:var(--muted);max-width:75ch">Quem pesquisa “depilação a laser ${esc(bairro||"perto de mim")}” vê primeiro clínicas da região. O bairro entra no título, na descrição e nos dados enviados ao Google.</p>
      <div class="fgrid">${inp("bairro","Bairro ou cidade","text",`placeholder="${esc(bairroAuto||"Ex.: Sobradinho")}"`)}${inp("cep","CEP","text",'inputmode="numeric" placeholder="73000-000"')}</div>
      ${fld("cfs_areasAtendidas","Regiões atendidas (separe por vírgula, opcional)",`<input type="text" id="cfs_areasAtendidas" data-cfg="site.areasAtendidas" value="${esc(st.areasAtendidas||"")}" placeholder="Ex.: Sobradinho, Sobradinho II, Grande Colorado, Planaltina, Lago Norte">`)}
      ${inp("perfilGoogle","Link do Perfil da Empresa no Google (Maps)","text",'inputmode="url" placeholder="https://maps.app.goo.gl/..."')}
      <div class="fgrid">${inp("notaGoogle","Nota no Google (ex.: 4,9)","number",'min="0" max="5" step="0.1" inputmode="decimal"')}${inp("avaliacoesGoogle","Número de avaliações no Google","number",'min="0" step="1" inputmode="numeric"')}${inp("notaGoogleEm","Conferidas no Google em","date")}</div>
      <p style="margin:6px 0 0;color:var(--muted)">A nota e o número aparecem no topo do site, com o link para o perfil. Eles valem por 90 dias depois da data em que foram conferidos: passado esse prazo, o site mostra só o link para as avaliações, para nunca anunciar um número velho. Ao mudar a nota ou o número, a data vira a de hoje.</p>
      ${+st.notaGoogle>0&&st.notaGoogleEm&&addDays(st.notaGoogleEm,75)<today()?`<div class="note warn" style="margin-top:8px">Confira a nota no Google: ela foi conferida em ${fmtDate(st.notaGoogleEm)}${addDays(st.notaGoogleEm,90)<today()?" e já saiu do site":" e sai do site em "+fmtDate(addDays(st.notaGoogleEm,91))}.</div>`:""}
      <p style="margin:6px 0 0;color:var(--muted)">Use exatamente o mesmo nome, endereço e telefone no site, no Perfil da Empresa e no Instagram: o Google confere se batem.</p></div>
    <div class="card"><h2 style="margin-bottom:4px">Verificação das ferramentas</h2><p style="margin:0 0 12px;color:var(--muted);max-width:78ch">No Search Console, adicione a propriedade “Prefixo do URL” <b>${esc(url)}</b>, escolha a verificação por <b>Tag HTML</b> e cole aqui a tag inteira ou só o código. Salve e clique em Verificar no Google. Depois, em Sitemaps, envie <b>sitemap.xml</b>. O Bing Webmaster Tools pode importar do Search Console.</p>
      <div class="fgrid">${inp("googleVerificacao","Google Search Console (tag ou código)","text",'placeholder="<meta name=&quot;google-site-verification&quot; content=&quot;...&quot;>"')}${inp("bingVerificacao","Bing Webmaster Tools (opcional)","text",'placeholder="código msvalidate.01"')}</div>
      ${codOk(st.googleVerificacao)&&codOk(st.bingVerificacao)?"":`<div class="note warn">O código de verificação parece incompleto. Copie de novo a tag do Google ou do Bing.</div>`}</div>
    <div class="card"><h2 style="margin-bottom:4px">Título e descrição no Google (opcional)</h2><p style="margin:0 0 12px;color:var(--muted);max-width:75ch">Em branco, o site usa o texto padrão abaixo. Evite promessas de resultado (“definitiva”, “sem dor”, “100%”): além do risco jurídico, o Google pode trocar o texto.</p>
      ${fld("cfs_tituloGoogle",`Título (até 60 letras; padrão: “Depilação a Laser em ${esc(loc)} | ${esc(d.nome||"Soft Laser Clinic")}”)`,`<input type="text" id="cfs_tituloGoogle" data-cfg="site.tituloGoogle" value="${esc(st.tituloGoogle||"")}" maxlength="70">`)}
      ${fld("cfs_descricaoGoogle","Descrição (até 155 letras)",`<textarea id="cfs_descricaoGoogle" data-cfg="site.descricaoGoogle" maxlength="170" style="min-height:70px" placeholder="${esc(`Clínica de depilação a laser em ${loc}. Veja os preços das áreas e dos pacotes, pague com Pix ou cartão e agende sua sessão pelo WhatsApp.`)}">${esc(st.descricaoGoogle||"")}</textarea>`)}</div>`;
    const stPed={novo:"Novo",andamento:"Em andamento",respondido:"Respondido"};
    const pedidosH=`<div class="card"><div class="card-head"><h2>Pedidos das clientes</h2><span>${pedidos.length} no total</span></div>
      <p style="margin:0 0 10px;color:var(--muted);max-width:75ch">Desistências, cancelamentos e pedidos sobre dados pessoais (LGPD) feitos pelo site. Cada pedido também vira uma missão para a administração. Prazo: até 15 dias para os pedidos da LGPD; desistência em 7 dias deve ser atendida o quanto antes, com devolução integral.</p>
      ${pedidos.length?`<div class="tbl-wrap"><table><thead><tr><th>Protocolo</th><th>Pedido</th><th>Cliente</th><th>Prazo</th><th>Situação</th><th></th></tr></thead><tbody>${pedidos.map(x=>{const atras=x.status!=="respondido"&&x.prazo<today();return `<tr><td><b>${esc(x.protocolo)}</b><small class="sub">${esc(fmtDate(String(x.criadoEm).slice(0,10)))}</small></td><td>${esc(x.tipoNome||x.tipo)}</td><td>${esc(x.nome)}<small class="sub">${esc([x.email,x.tel].filter(Boolean).join(" · "))}</small></td><td>${atras?`<span class="pill pendente">Atrasado · ${esc(fmtDate(x.prazo))}</span>`:esc(fmtDate(x.prazo))}</td><td><select data-pedst="1" data-id="${esc(x.id)}" aria-label="Situação do pedido ${esc(x.protocolo)}">${Object.entries(stPed).map(([k,l])=>opt(k,l,(x.status||"novo")===k)).join("")}</select></td><td class="num"><button class="btn sm" data-act="pedDirVer" data-id="${esc(x.id)}">Ver</button></td></tr>`}).join("")}</tbody></table></div>`:`<div class="empty">Nenhum pedido recebido. Eles chegam pelos formulários das páginas “Cancelamento e reembolso” e “Política de privacidade” do site.</div>`}</div>`;
    body=seg+(sub==="empresa"?empresa:sub==="google"?google:sub==="cookies"?cookies:sub==="pedidos"?pedidosH:geral)}
  else if(tab==="midias"){body=`<div class="grid2"><div class="card"><h2 style="margin-bottom:8px">Mídias (como conheceu)</h2><p style="margin:0 0 8px;color:var(--muted)">Uma por linha. Usadas no cadastro de clientes e leads.</p><textarea id="cfgOri" data-cfg="origensTxt" style="min-height:220px">${esc(d.origensTxt||"")}</textarea></div>
      <div class="card"><h2 style="margin-bottom:8px">Campanhas</h2><p style="margin:0 0 8px;color:var(--muted)">Uma por linha (ex.: Campanha paga Instagram novembro). Permite saber qual ação trouxe cada cliente.</p><textarea id="cfgCamp" data-cfg="campanhasTxt" style="min-height:220px">${esc(d.campanhasTxt||"")}</textarea></div></div>`}
  else if(tab==="financeiro"){
    const rowC=(c,i)=>`<div class="cfg-row"><div class="row" style="flex-wrap:nowrap"><input type="text" id="cc_n_${i}" data-cfg="contas.${i}.nome" value="${esc(c.nome||"")}" placeholder="Nome (ex.: Banco, Caixa, PagoLivre)"><select id="cc_t_${i}" data-cfg="contas.${i}.tipo" style="max-width:200px" aria-label="Tipo">${Object.entries(TIPOS_CONTA).map(([k,l])=>opt(k,l,c.tipo===k)).join("")}</select><input type="number" id="cc_s_${i}" data-cfg="contas.${i}.saldoInicial" value="${esc(c.saldoInicial??"")}" placeholder="Saldo inicial" step="0.01" style="max-width:140px" aria-label="Saldo inicial"></div><button class="btn sm danger" data-act="cfgDel" data-k="contas" data-i="${i}">Remover</button></div>`;
    body=`<div class="card"><h2 style="margin-bottom:12px">Meta mensal de faturamento</h2><div class="field" style="max-width:240px"><label for="cfgMeta">Meta (R$)</label><input type="number" id="cfgMeta" data-cfg="metaMensal" value="${esc(d.metaMensal??"")}" min="0" step="100"></div><p style="margin:8px 0 0;color:var(--muted)">Comparada com as vendas e sessões avulsas do mês no painel e no Financeiro.</p><div class="fgrid" style="margin-top:12px;max-width:520px"><div class="field"><label for="cfgTroco">Troco inicial padrão do caixa (R$)</label><input type="number" id="cfgTroco" data-cfg="trocoInicial" value="${esc(d.trocoInicial??"")}" min="0" step="10"></div><div class="field"><label for="cfgIntv">Intervalo entre sessões (dias)</label><input type="number" id="cfgIntv" data-cfg="intervaloSessoes" value="${esc(d.intervaloSessoes??30)}" min="7" step="1"></div></div><p style="margin:8px 0 0;color:var(--muted)">O intervalo é usado no relatório Previsão de agendamento.</p></div>
    <div class="card"><div class="card-head"><h2>Contas</h2><button class="btn sm" data-act="cfgAdd" data-k="contas">Adicionar conta</button></div><p style="margin:0 0 8px;color:var(--muted)">Onde o dinheiro entra e sai: gaveta do caixa, conta do banco, maquininha ou gateway (ex.: PagoLivre). Cada recebimento e despesa pode indicar a conta.</p>${d.contas.map(rowC).join("")||`<div class="empty">Nenhuma conta cadastrada.</div>`}</div>
    <div class="card"><h2 style="margin-bottom:8px">Categorias de despesa</h2><p style="margin:0 0 8px;color:var(--muted)">Uma por linha.</p><textarea id="cfgCats" data-cfg="categoriasTxt" style="min-height:220px">${esc(d.categoriasTxt||"")}</textarea></div>
    <div class="card"><h2 style="margin-bottom:8px">Centros de custo</h2><p style="margin:0 0 8px;color:var(--muted)">Um por linha. Mostram para onde vai o dinheiro (administrativo, comercial, clínica). Usados nas contas a pagar.</p><textarea id="cfgCentros" data-cfg="centrosTxt" style="min-height:160px">${esc(d.centrosTxt||"")}</textarea></div>`}
  else if(tab==="horarios"){const h=d.horarios;
    const blqs=[...S.bloqueios].filter(b=>(b.semanal&&!b.dataFim)||(b.dataFim||b.data)>=today()).sort((x,y)=>x.data.localeCompare(y.data));
    body=`<div class="card"><h2 style="margin-bottom:10px">Horário de atendimento</h2>
      ${[1,2,3,4,5,6,0].map(i=>`<div class="hr-row"><b>${DIAS[i]}</b><label style="display:flex;gap:6px;align-items:center"><input type="checkbox" data-cfgbool="horarios.${i}.aberto" ${h[i].aberto?"checked":""}> Aberto</label>
        <input type="time" id="hr_i_${i}" data-cfg="horarios.${i}.ini" value="${esc(h[i].ini)}" step="300" aria-label="Abre às" ${h[i].aberto?"":"disabled"}><input type="time" id="hr_f_${i}" data-cfg="horarios.${i}.fim" value="${esc(h[i].fim)}" step="300" aria-label="Fecha às" ${h[i].aberto?"":"disabled"}><input type="time" id="hr_pi_${i}" data-cfg="horarios.${i}.pausaIni" value="${esc(h[i].pausaIni||"")}" step="300" aria-label="Pausa de" title="Início da pausa (opcional)" ${h[i].aberto?"":"disabled"}><input type="time" id="hr_pf_${i}" data-cfg="horarios.${i}.pausaFim" value="${esc(h[i].pausaFim||"")}" step="300" aria-label="Pausa até" title="Fim da pausa (opcional)" ${h[i].aberto?"":"disabled"}></div>`).join("")}
      <p style="margin:8px 0 0;color:var(--muted)">Colunas: abre, fecha e, se houver, início e fim da pausa (almoço). Fora desse horário a agenda fica listrada. Cada aplicadora pode ter horário próprio em Equipe.</p></div>
    <div class="card"><div class="card-head"><h2>Bloqueios e folgas</h2><button class="btn sm" data-act="newBlk">Novo bloqueio</button></div>
      <p style="margin:0 0 6px;color:var(--muted)">Feriados, manutenção da máquina, folga ou curso de uma aplicadora. Salvos na hora, não precisam do botão Salvar.</p>
      ${blqs.length?`<div class="list">${blqs.map(b=>`<div class="li"><div class="who"><b>${esc(b.motivo||"Bloqueio")}</b><small>${b.semanal?`Toda ${DIAS[parseYmd(b.data).getDay()].toLowerCase()}, desde ${fmtDate(b.data)}${b.dataFim?" até "+fmtDate(b.dataFim):""}`:`${fmtDate(b.data)}${b.dataFim&&b.dataFim!==b.data?" a "+fmtDate(b.dataFim):""}`} · ${b.diaInteiro?"dia inteiro":esc(b.horaIni+" às "+b.horaFim)} · ${b.profissionalId?esc(prof(b.profissionalId)?.nome||"profissional removida"):"clínica toda"}</small></div><button class="btn sm ghost" data-act="openBlk" data-id="${esc(b.id)}">Editar</button></div>`).join("")}</div>`:`<div class="empty">Nenhum bloqueio futuro.</div>`}</div>
    <div class="card"><h2 style="margin-bottom:8px">Motivos de cancelamento de horário</h2><p style="margin:0 0 8px;color:var(--muted)">Um por linha. Aparecem ao cancelar ou excluir um agendamento e no relatório de agendamentos.</p><textarea id="cfgMotCanc" data-cfg="motivosCancTxt" style="min-height:180px">${esc(d.motivosCancTxt||"")}</textarea></div>`}
  else if(tab==="integracoes")body=integracoesTab();
  else if(tab==="agentes")body=XA?XA.tabAgentes():"";
  else if(tab==="seguranca")body=segurancaTab();
  else if(tab==="migracao")body=MIG?MIG.tab():"";
  const semSalvar=tab==="integracoes"||tab==="seguranca"||tab==="migracao"||tab==="agentes";
  return `<div class="page-head"><div><h1>Configurações</h1><p>Clínica, equipe, catálogo e horários usados em todo o sistema.</p></div>${semSalvar?"":`<div class="row"><button class="btn" data-act="cfgReset">Descartar alterações</button><button class="btn primary" data-act="cfgSave">Salvar configurações</button></div>`}</div>
  <div class="cfg-lay">${(()=>{const nome=Object.fromEntries(tabs);const GR=[["Clínica",["clinica","horarios"]],["Pessoas",["equipe"]],["Venda",["catalogo","site","midias"]],["Dinheiro",["financeiro"]],["Sistema",["integracoes","agentes","seguranca","migracao"]]].map(([g,ids])=>[g,ids.filter(i=>nome[i])]).filter(g=>g[1].length);
    return `<nav class="cfg-nav" aria-label="Assuntos das configurações">${GR.map(([g,ids])=>`<div class="nav-g">${esc(g)}</div>${ids.map(k=>`<button type="button" class="${tab===k?"on":""}" ${tab===k?'aria-current="page"':""} data-act="cfgTab" data-t="${k}">${esc(nome[k])}${k==="equipe"&&pend?` <span class="badge">${pend}</span>`:""}</button>`).join("")}`).join("")}</nav>`})()}
  <div class="stack">${body}</div></div>`};
const accAbrir=(k,t,res)=>`<details class="card acc" data-acc="${k}" ${S.cfgAcc?.[k]?"open":""}><summary><b>${esc(t)}</b><span>${esc(res||"")}</span></summary><div class="acc-body">`;
const accFechar="</div></details>";
document.addEventListener("toggle",e=>{const d=e.target;if(d.matches&&d.matches("details.acc[data-acc]")){S.cfgAcc=S.cfgAcc||{};S.cfgAcc[d.dataset.acc]=d.open}},true);

/* ----- Financeiro ----- */
V.financeiro=function(){const t=today(),mes=S.finMes||mesAtual();const tab=S.finTab;
  const tabs=[["resumo","Resumo"],["caixa","Caixa do dia"],["pagar","Contas a pagar"],["inad","Inadimplência"],["comissoes","Comissões"],["dre","DRE"],["fornecedores","Fornecedores"],["notas","Notas fiscais"],["contas","Contas e extrato"],...(XK?[["margem","Margem"],["fluxo","Fluxo de caixa"],["fechamento","Fechamento do mês"]]:[])];
  let body="";
  if(XK&&tab==="margem")body=XK.tabMargem();else if(XK&&tab==="fluxo")body=XK.tabFluxo();else if(XK&&tab==="fechamento")body=XK.tabFechamento();
  if(tab==="resumo"){const vend=vendasDe(mes);const fat=sumV(vend);const fatDz=sumV(vend.filter(p=>mes===mesAtual()&&mesmaDezena(p.criadoEm,t)));
    const avul=S.pags.filter(p=>p.agendamentoId&&(p.criadoEm||"").startsWith(mes));const fatTot=fat+sumV(avul);
    const rec=S.pags.filter(p=>recebido(p)&&(p.pagoEm||"").startsWith(mes));const recDz=rec.filter(p=>mes===mesAtual()&&mesmaDezena(p.pagoEm,t));
    const pend=grupo(S.pags,"status").get("pendente")||[];const inad=pend.filter(p=>p.vencimento&&p.vencimento<t);
    const dsp=S.despesas.filter(d=>(d.vencimento||"").startsWith(mes));const dspPg=S.despesas.filter(d=>d.status==="pago"&&(d.pagoEm||"").startsWith(mes));
    const nv=vend.length;const vistaV=vend.filter(p=>(grupo(S.pags,"pacoteId").get(p.id)||[]).filter(x=>true).length<=1);
    const meta=+S.config.metaMensal||0;const pct=meta?Math.min(100,fatTot/meta*100):0;
    const porForma=grupo(S.pags,"forma");const formas=Object.keys(FORMAS).map(k=>{const all=porForma.get(k)||[];return[k,sumV(all.filter(p=>p.status==="pendente")),sumV(rec.filter(p=>p.forma===k)),sumV(inad.filter(p=>p.forma===k)),sumV(all.filter(p=>p.status==="pendente"&&(!p.vencimento||p.vencimento>=t)))]}).filter(r=>r.slice(1).some(Boolean));
    const ult=new Date(+mes.slice(0,4),+mes.slice(5,7),0).getDate();const dias=[...Array(ult)].map((_,i)=>`${mes}-${pad(i+1)}`);
    const recDia=grupo(rec,"pagoEm"),pendDia=grupo(pend,"vencimento");const porDia=dias.map(d=>[d,sumV(recDia.get(d)||[]),sumV(pendDia.get(d)||[])]);const mx=Math.max(1,...porDia.map(x=>Math.max(x[1],x[2])));
    body=`<div class="kpis">
      <div class="kpi"><label>Faturamento</label><b>${BRL(fatTot)}</b><small>Vendas ${BRL(fat)} · avulsas ${BRL(sumV(avul))}${mes===mesAtual()?` · dezena ${BRL(fatDz)}`:""}</small></div>
      <div class="kpi"><label>Recebido</label><b>${BRL(sumV(rec))}</b><small>${rec.length} pagamento${rec.length===1?"":"s"}${mes===mesAtual()?` · dezena ${BRL(sumV(recDz))}`:""}</small></div>
      <div class="kpi ${inad.length?"alert":""}"><label>Inadimplência</label><b>${BRL(sumV(inad))}</b><small>${inad.length} parcela${inad.length===1?"":"s"} vencida${inad.length===1?"":"s"}</small></div>
      <div class="kpi"><label>Despesas</label><b>${BRL(sumV(dsp))}</b><small>pagas ${BRL(sumV(dspPg))}</small></div>
      <div class="kpi"><label>Resultado de caixa</label><b class="${sumV(rec)-sumV(dspPg)<0?"neg":""}">${BRL(sumV(rec)-sumV(dspPg))}</b><small>recebido menos despesas pagas</small></div>
      <div class="kpi"><label>Ticket médio</label><b>${BRL(nv?fat/nv:0)}</b><small>${nv} venda${nv===1?"":"s"} · ${vistaV.length} à vista</small></div></div>
    <div class="grid2" style="margin-bottom:16px">
      <div class="card"><div class="card-head"><h2>Meta mensal</h2>${meta?`<span>${Math.round(fatTot/meta*100)}%</span>`:`<button class="btn sm" data-act="cfgGo" data-t="financeiro">Definir meta</button>`}</div>${meta?`<p style="margin:0 0 8px"><b class="num">${BRL(fatTot)}</b> de ${BRL(meta)}</p><div class="meta-bar ${fatTot>=meta?"ok":""}"><i style="width:${pct}%"></i></div>${fatTot<meta?`<small style="color:var(--muted)">Faltam ${BRL(meta-fatTot)}</small>`:""}`:`<div class="empty">Sem meta definida.</div>`}</div>
      <div class="card"><div class="card-head"><h2>Recebimentos por dia</h2><span>cheio: recebido · claro: previsto em aberto</span></div>
        <div class="chart-bars">${porDia.map(([d,r,e])=>`<div class="${r?"":"fut"}" style="height:${Math.max(r,e)/mx*100}%" title="${fmtDate(d)}: recebido ${BRL(r)}${e?`, previsto ${BRL(e)}`:""}"></div>`).join("")}</div><div class="chart-x"><span>1</span><span>${Math.round(ult/2)}</span><span>${ult}</span></div></div></div>
      <div class="card"><div class="card-head"><h2>Carteira por forma</h2><span>${esc(monthName(mes))}</span></div>
        ${formas.length?`<div style="overflow-x:auto"><table><thead><tr><th>Forma</th><th class="num">Carteira</th><th class="num">Recebido</th><th class="num">Inadimplente</th><th class="num">A receber</th></tr></thead><tbody>${formas.map(([k,c,r,i,a])=>`<tr><td>${esc(FORMAS[k])}</td><td class="num">${BRL(c)}</td><td class="num">${BRL(r)}</td><td class="num ${i?"neg":""}">${BRL(i)}</td><td class="num">${BRL(a)}</td></tr>`).join("")}</tbody></table></div><p style="margin:8px 0 0;color:var(--muted);font-size:.82rem">Carteira: tudo que está em aberto nessa forma. Recebido: neste mês.</p>`:`<div class="empty">Sem cobranças registradas.</div>`}</div>`}
  else if(tab==="caixa"){const d=S.finDate;const fech=S.fechamentos.find(f=>f.id===d);
    const ent=S.pags.filter(p=>recebido(p)&&p.pagoEm===d).concat((S.receitas||[]).filter(r=>r.data===d).map(r=>({...r,descricao:`${r.categoria||"Outra entrada"}: ${r.descricao||""}`,outra:true})));const sai=S.despesas.filter(x=>x.status==="pago"&&x.pagoEm===d);
    const porForma=Object.keys(FORMAS).map(k=>[k,sumV(ent.filter(p=>p.forma===k)),sumV(sai.filter(x=>x.forma===k))]).filter(r=>r[1]||r[2]);
    const troco=S.cxTroco??(+S.config.trocoInicial||0);const dinEsp=troco+sumV(ent.filter(p=>p.forma==="dinheiro"))-sumV(sai.filter(x=>x.forma==="dinheiro"));
    body=`<div class="row" style="margin-bottom:12px"><button class="btn sm" data-act="finDay" data-d="-1" aria-label="Dia anterior">‹</button><input type="date" id="finDate" value="${d}" style="width:auto"><button class="btn sm" data-act="finDay" data-d="1" aria-label="Próximo dia">›</button><span class="ag-date grow">${esc(fmtDateLong(d))}</span>${fech?`<span class="pill realizado">Caixa fechado</span>`:""}</div>
    <div class="kpis"><div class="kpi"><label>Entradas</label><b>${BRL(sumV(ent))}</b><small>${ent.length} recebimento${ent.length===1?"":"s"}</small></div><div class="kpi"><label>Saídas</label><b>${BRL(sumV(sai))}</b><small>${sai.length} despesa${sai.length===1?"":"s"}</small></div><div class="kpi"><label>Saldo do dia</label><b class="${sumV(ent)-sumV(sai)<0?"neg":""}">${BRL(sumV(ent)-sumV(sai))}</b></div><div class="kpi"><label>Dinheiro esperado na gaveta</label><b>${BRL(fech?fech.dinheiroEsperado:dinEsp)}</b><small>troco inicial + entradas − saídas em dinheiro</small></div></div>
    <div class="grid2"><div class="card"><div class="card-head"><h2>Movimentos</h2></div>${ent.length||sai.length?`<div class="list">${ent.map(p=>`<div class="li"><div class="who"><b>${esc(p.outra?"Entrada (não é venda)":cli(p.clienteId)?.nome||"Cliente")}</b><small>${esc(FORMAS[p.forma]||"—")} · ${esc(p.descricao||"")}${p.status==="pago"?" · a validar":""}</small></div><span class="num pos">+ ${BRL(p.valor)}</span></div>`).join("")}${sai.map(x=>`<div class="li"><div class="who"><b>${esc(x.descricao)}</b><small>${esc(FORMAS[x.forma]||"—")} · ${esc(x.categoria||"")}</small></div><span class="num neg">− ${BRL(x.valor)}</span></div>`).join("")}</div>`:`<div class="empty">Nenhum movimento neste dia.</div>`}</div>
      <div class="stack"><div class="card"><div class="card-head"><h2>Por forma</h2></div>${porForma.length?`<table><thead><tr><th>Forma</th><th class="num">Entradas</th><th class="num">Saídas</th></tr></thead><tbody>${porForma.map(([k,e,o])=>`<tr><td>${esc(FORMAS[k])}</td><td class="num">${BRL(e)}</td><td class="num">${BRL(o)}</td></tr>`).join("")}<tr class="tot"><td>Total</td><td class="num">${BRL(sumV(ent))}</td><td class="num">${BRL(sumV(sai))}</td></tr></tbody></table>`:`<div class="empty">—</div>`}</div>
      <div class="card"><div class="card-head"><h2>Fechamento</h2></div>${fech?`<dl class="dl"><div><dt>Fechado em</dt><dd>${esc(new Date(fech.fechadoEm).toLocaleString("pt-BR"))}</dd></div>${fech.troco!=null?`<div><dt>Troco inicial</dt><dd>${BRL(fech.troco)}</dd></div>`:""}<div><dt>Dinheiro contado</dt><dd>${BRL(fech.contado)}</dd></div><div><dt>Diferença</dt><dd class="${fech.diferenca?"neg":""}">${BRL(fech.diferenca)}</dd></div><div><dt>Total do dia</dt><dd>${BRL(fech.saldo)}</dd></div></dl>${fech.obs?`<p style="margin:10px 0 0">${esc(fech.obs)}</p>`:""}<div class="row" style="margin-top:12px"><button class="btn sm ghost" data-act="reabrirCaixa">Reabrir caixa</button></div>`:
        `<div class="field" style="margin-bottom:10px"><label for="cxTroco">Troco inicial (R$)</label><input type="number" id="cxTroco" step="0.01" min="0" value="${troco.toFixed(2)}"></div><div class="field" style="margin-bottom:10px"><label for="cxCont">Dinheiro contado na gaveta (R$)</label><input type="number" id="cxCont" step="0.01" min="0" value="${dinEsp.toFixed(2)}"></div><div class="field" style="margin-bottom:10px"><label for="cxObs">Observação</label><input type="text" id="cxObs" placeholder="Ex.: sangria de R$ 200 para o cofre"></div><button class="btn primary" data-act="fecharCaixa">Fechar caixa do dia</button>`}</div></div></div>`}
  else if(tab==="pagar"){const f=S.finDesp;const fs={abertas:x=>x.status==="pendente",vencidas:x=>despStatus(x)==="vencido",pagas:x=>x.status==="pago"&&(x.pagoEm||"").startsWith(mes),todas:()=>true};
    const list=S.despesas.filter(fs[f]).sort((a,b)=>f==="pagas"?(b.pagoEm||"").localeCompare(a.pagoEm||""):(a.vencimento||"").localeCompare(b.vencimento||""));
    const abMes=S.despesas.filter(x=>x.status==="pendente"&&(x.vencimento||"").startsWith(mes));const venc=S.despesas.filter(x=>despStatus(x)==="vencido");const prox7=S.despesas.filter(x=>x.status==="pendente"&&x.vencimento>=t&&x.vencimento<=addDays(t,7));
    const porCat={};S.despesas.filter(x=>(x.vencimento||"").startsWith(mes)).forEach(x=>{porCat[x.categoria||"Outros"]=(porCat[x.categoria||"Outros"]||0)+(+x.valor||0)});const mxc=Math.max(1,...Object.values(porCat));
    body=`<div class="kpis"><div class="kpi ${venc.length?"alert":""}"><label>Vencidas</label><b>${BRL(sumV(venc))}</b><small>${venc.length} conta${venc.length===1?"":"s"}</small></div><div class="kpi"><label>Próximos 7 dias</label><b>${BRL(sumV(prox7))}</b><small>${prox7.length} conta${prox7.length===1?"":"s"}</small></div><div class="kpi"><label>A pagar em ${esc(monthName(mes))}</label><b>${BRL(sumV(abMes))}</b></div><div class="kpi"><label>Pagas em ${esc(monthName(mes))}</label><b>${BRL(sumV(S.despesas.filter(fs.pagas)))}</b></div></div>
    <div class="row" style="margin-bottom:12px"><div class="seg">${[["abertas","A pagar"],["vencidas","Vencidas"],["pagas","Pagas no mês"],["todas","Todas"]].map(([k,l])=>`<button class="${f===k?"on":""}" data-act="finDesp" data-f="${k}">${l}</button>`).join("")}</div><span class="grow"></span><button class="btn primary" data-act="newDesp">Nova despesa</button></div>
    ${papelReal()==="admin"&&(S.despSel||[]).length?`<div class="row" style="margin-bottom:8px"><span class="grow">${S.despSel.length} selecionada${S.despSel.length>1?"s":""}</span><button class="btn sm ghost" data-act="despSelLimpar">Limpar seleção</button><button class="btn sm danger" data-act="despExcluirSel">Excluir selecionadas</button></div>`:""}
    <div class="grid2"><div>${list.length?`<div class="tbl-wrap"><table><thead><tr>${papelReal()==="admin"?`<th style="width:28px"><input type="checkbox" data-act="despSelTodas" aria-label="Selecionar todas" ${list.length&&list.every(x=>(S.despSel||[]).includes(x.id))?"checked":""}></th>`:""}<th>Vencimento</th><th>Descrição</th><th>Categoria</th><th class="num">Valor</th><th>Status</th><th></th></tr></thead><tbody>${list.map(x=>{const st=despStatus(x);return `<tr>${papelReal()==="admin"?`<td><input type="checkbox" data-act="despSel" data-id="${esc(x.id)}" ${(S.despSel||[]).includes(x.id)?"checked":""} aria-label="Selecionar ${esc(x.descricao)}"></td>`:""}<td class="num">${fmtDate(x.vencimento)}</td><td>${esc(x.descricao)}${x.fornecedor||x.numDoc||x.numNF?`<br><small style="color:var(--muted)">${esc([x.fornecedor,x.numDoc&&"doc "+x.numDoc,x.numNF&&"NF "+x.numNF].filter(Boolean).join(" · "))}</small>`:""}</td><td>${esc(x.categoria||"")}${x.centroCusto?`<br><small style="color:var(--muted)">${esc(x.centroCusto)}</small>`:""}</td><td class="num"><b>${BRL(x.valor)}</b></td>
      <td><span class="pill ${st==="pago"?"realizado":st==="vencido"?"vencido":"pendente"}">${st==="pago"?"Paga":st==="vencido"?"Vencida":"A pagar"}</span>${x.pagoEm?`<br><small style="color:var(--muted)">${fmtDate(x.pagoEm)}</small>`:""}</td><td><div class="row" style="flex-wrap:nowrap;justify-content:flex-end">${x.status==="pendente"?`<button class="btn sm primary" data-act="pagarDesp" data-id="${esc(x.id)}">Pagar</button>`:""}<button class="btn sm ghost" data-act="openDesp" data-id="${esc(x.id)}">Editar</button></div></td></tr>`}).join("")}</tbody></table></div>`:`<div class="card empty"><b>Nenhuma conta aqui</b>Lance aluguel, energia, insumos e salários para acompanhar o que sai.</div>`}</div>
      <div class="stack"><div class="card"><div class="card-head"><h2>Por categoria</h2><span>${esc(monthName(mes))}</span></div>${Object.keys(porCat).length?Object.entries(porCat).sort((a,b)=>b[1]-a[1]).map(([k,v])=>`<div class="hbar"><span>${esc(k)}</span><div class="bar"><i style="width:${v/mxc*100}%"></i></div><span>${BRL(v)}</span></div>`).join(""):`<div class="empty">Sem despesas no mês.</div>`}</div>
      ${(()=>{const pc={};S.despesas.filter(x=>(x.vencimento||"").startsWith(mes)).forEach(x=>{const k=x.centroCusto||"Sem centro de custo";pc[k]=(pc[k]||0)+(+x.valor||0)});const mx=Math.max(1,...Object.values(pc));return Object.keys(pc).length?`<div class="card"><div class="card-head"><h2>Por centro de custo</h2><span>${esc(monthName(mes))}</span></div>${Object.entries(pc).sort((a,b)=>b[1]-a[1]).map(([k,v])=>`<div class="hbar"><span>${esc(k)}</span><div class="bar"><i style="width:${v/mx*100}%"></i></div><span>${BRL(v)}</span></div>`).join("")}</div>`:""})()}</div></div>`}
  else if(tab==="inad"){const venc=S.pags.filter(p=>p.status==="pendente"&&p.vencimento&&p.vencimento<t);const grp={};venc.forEach(p=>{(grp[p.clienteId]=grp[p.clienteId]||[]).push(p)});
    const rows=Object.entries(grp).map(([cid,ps])=>({cid,ps,tot:sumV(ps),dias:Math.max(...ps.map(p=>diasAtraso(p.vencimento)))})).sort((a,b)=>b.dias-a.dias);const nq=norm(S.inadQ||"").trim();const rowsF=nq?rows.filter(r=>norm(cli(r.cid)?.nome||"").includes(nq)||digits(cli(r.cid)?.tel).includes(digits(nq)||"x")):rows;
    const ipg=paginar(ordenar(rowsF,"inad",{cli:r=>cli(r.cid)?.nome,n:r=>r.ps.length,tot:r=>r.tot,dias:r=>r.dias,formas:r=>[...new Set(r.ps.map(p=>FORMAS[p.forma]||"—"))].join(", ")}),"inad");
    const faixa=[["1 a 15 dias",1,15],["16 a 30 dias",16,30],["31 a 60 dias",31,60],["Mais de 60 dias",61,1e9]].map(([l,a,b])=>[l,sumV(venc.filter(p=>{const d=diasAtraso(p.vencimento);return d>=a&&d<=b}))]);
    body=`<div class="kpis"><div class="kpi alert"><label>Total vencido</label><b>${BRL(sumV(venc))}</b><small>${venc.length} parcela${venc.length===1?"":"s"}</small></div><div class="kpi"><label>Clientes</label><b>${rows.length}</b><small>com algo vencido</small></div>${faixa.map(([l,v])=>`<div class="kpi"><label>${l}</label><b>${BRL(v)}</b></div>`).join("")}</div>
    <div class="row" style="margin:12px 0 8px"><input type="search" id="inadQ" placeholder="Buscar cliente" value="${esc(S.inadQ||"")}" style="max-width:280px" autocomplete="off"></div>${rows.length?`<div class="tbl-wrap"><table data-pag="1"><thead><tr>${thO("inad","cli","Cliente")}${thO("inad","n","Parcelas",null,"num")}${thO("inad","tot","Valor",null,"num")}${thO("inad","dias","Maior atraso",{c:"dias",d:-1},"num")}${thO("inad","formas","Formas")}<th></th></tr></thead><tbody>${ipg[0].map(r=>{const c=cli(r.cid);const msg=msgCobranca(c,r.ps);const wa=waTo(c?.tel,msg);
      return `<tr><td><a href="#clientes" data-act="openCli" data-id="${esc(r.cid)}">${esc(c?.nome||"Cliente removida")}</a></td><td class="num">${r.ps.length}</td><td class="num"><b>${BRL(r.tot)}</b></td><td class="num ${r.dias>30?"neg":""}">${r.dias} dias</td><td>${esc([...new Set(r.ps.map(p=>FORMAS[p.forma]||"—"))].join(", "))}</td><td><div class="row" style="flex-wrap:nowrap;justify-content:flex-end">${wa?`<a class="btn sm" href="${esc(wa)}" target="_blank" rel="noopener">Cobrar no WhatsApp</a>`:""}${r.ps.length>1?`<button class="btn sm primary" data-act="pagGrupo" data-id="${esc(r.cid)}">Ver as ${r.ps.length} parcelas</button>`:`<button class="btn sm primary" data-act="pagar" data-id="${esc(r.ps[0].id)}">Receber</button>`}</div></td></tr>`}).join("")}</tbody></table></div>${ipg[1]}`:`<div class="card empty"><b>Nenhuma parcela vencida</b>Tudo em dia.</div>`}`}
  else if(tab==="comissoes"){const de=mes+"-01",ate=fimMes(mes);
    const rows=comissionados().map(m=>{const r=comissaoCalc(m,de,ate);const f=S.comissoes.find(c=>c.id===`${mes}_${m.id}`);return{m,r,f}});
    const tot=rows.reduce((s,x)=>s+(x.f?+x.f.valor:x.r.valor),0);const pago=rows.filter(x=>comStatus(x.f)==="paga").reduce((s,x)=>s+(+x.f.valor||0),0);const abertas=rows.filter(x=>!x.f&&x.r.valor>0).length;
    body=`<div class="kpis"><div class="kpi"><label>Comissões de ${esc(monthName(mes))}</label><b>${BRL(tot)}</b><small>${rows.length} pessoa${rows.length===1?"":"s"}</small></div><div class="kpi"><label>Pagas</label><b>${BRL(pago)}</b></div><div class="kpi"><label>A pagar</label><b>${BRL(tot-pago)}</b></div></div>${abertas?`<div class="row" style="margin-bottom:12px"><span class="grow" style="color:var(--muted)">${abertas} comissão${abertas>1?"ões":""} em aberto neste mês.</span><button class="btn" data-act="comFecharTodas">Fechar todas e lançar em contas a pagar</button></div>`:""}
    <div class="card" style="margin-bottom:16px"><div class="row"><label for="comBase" style="font-weight:600">Comissão de vendas calculada sobre</label><select id="comBase" style="width:auto">${opt("venda","o valor vendido no mês",baseComissao()==="venda")}${opt("recebido","o valor recebido no mês",baseComissao()==="recebido")}</select></div><p style="margin:8px 0 0;color:var(--muted)">Aplicadoras recebem sobre as sessões realizadas no mês: valor do pacote dividido pelo número de sessões, ou o valor da sessão avulsa. O percentual de cada pessoa fica em Configurações, Equipe.</p></div>
    ${rows.length?`<div class="tbl-wrap"><table><thead><tr><th>Pessoa</th><th>Base</th><th class="num">Valor base</th><th class="num">%</th><th class="num">Comissão</th><th>Status</th><th></th></tr></thead><tbody>${rows.map(({m,r,f})=>{const v=f?+f.valor:r.valor;const mudou=f&&f.status!=="pago"&&Math.abs(f.valor-r.valor)>.009;
      return `<tr><td><b>${esc(m.nome)}</b><br><small style="color:var(--muted)">${esc(FUNCOES[funcaoOf(m)])}</small></td><td>${esc(tipoBaseTxt(f?f.base:r.tipo,f?(f.itens||[]).length:r.itens.length))}</td><td class="num">${BRL(f?f.valorBase:r.base)}</td><td class="num">${esc(pctBR(f?f.pct:r.pct))}%${(f?f.porForma:r.porForma)?`<br><small style="color:var(--muted)">média, varia por forma</small>`:""}</td><td class="num"><b>${BRL(v)}</b>${mudou?`<br><small class="neg">hoje daria ${BRL(r.valor)}</small>`:""}</td>
      <td>${(()=>{const cs=comStatus(f);const dp=f?.despesaId&&S.despesas.find(x=>x.id===f.despesaId);return `<span class="pill ${cs==="paga"?"realizado":cs==="apagar"?"atencao":cs==="fechada"?"confirmado":"pendente"}">${{paga:"Paga",apagar:"Em contas a pagar",fechada:"Fechada",aberta:"Aberta"}[cs]}</span>${cs==="apagar"&&dp?`<br><small style="color:var(--muted)">vence ${fmtDate(dp.vencimento)}</small>`:f?.pagoEm||dp?.pagoEm?`<br><small style="color:var(--muted)">${fmtDate(f.pagoEm||dp.pagoEm)}</small>`:""}${+f?.bonus?`<br><small style="color:var(--muted)">inclui bônus ${BRL(f.bonus)}</small>`:""}`})()}</td>
      <td><div class="row" style="flex-wrap:nowrap;justify-content:flex-end"><button class="btn sm ghost" data-act="comDet" data-id="${esc(m.id)}">Detalhes</button>${!f?`<button class="btn sm" data-act="comFechar" data-id="${esc(m.id)}" ${r.valor>0?"":"disabled"}>Fechar</button>`:f.status!=="pago"?`${comStatus(f)!=="paga"?`<button class="btn sm ghost" data-act="comReabrir" data-id="${esc(f.id)}">Reabrir</button>${comStatus(f)==="fechada"?`<button class="btn sm" data-act="comConta" data-id="${esc(f.id)}">Lançar a pagar</button>`:""}<button class="btn sm primary" data-act="comPagar" data-id="${esc(f.id)}">Pagar</button>`:""}`:""}</div></td></tr>`}).join("")}</tbody></table></div>
      <p style="margin:8px 0 0;color:var(--muted);font-size:.82rem">Fechar congela o valor do mês (com bonificação, se houver) e pode lançar a conta em Contas a pagar. Pagar dá baixa nessa conta, ou lança a despesa já paga, e entra no caixa e no DRE.</p>`:`<div class="card empty"><b>Ninguém com comissão</b>Defina o percentual de cada pessoa em Configurações, Equipe.<div class="row" style="justify-content:center;margin-top:10px"><button class="btn primary" data-act="cfgGo" data-t="equipe">Abrir equipe</button></div></div>`}`}
  else if(tab==="dre"){const d=dreDados(mes);
    body=`<div class="row" style="margin-bottom:12px"><span class="grow" style="color:var(--muted)">Regime de caixa: entra o que foi recebido e sai o que foi pago em cada mês.</span>${S.dl?`<button class="btn sm" data-act="dreCsv">Exportar CSV</button>`:""}</div>
    <div class="tbl-wrap"><table class="dre"><thead><tr><th>Linha</th>${d.meses.map(m=>`<th class="num">${esc(monthName(m))}${m.slice(0,4)!==mes.slice(0,4)?" "+m.slice(0,4):""}</th>`).join("")}<th class="num">3 meses</th></tr></thead><tbody>${d.linhas.map(l=>`<tr class="${l.cls||""}"><td>${esc(l.nome)}</td>${l.v.map(x=>`<td class="num ${!l.pct&&x<0?"neg":""}">${l.pct?(x==null?"—":x.toFixed(1).replace(".",",")+"%"):BRL(x)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
    <p style="margin:8px 0 0;color:var(--muted);font-size:.82rem">Custos diretos: ${esc(CUSTOS().join(", "))}. Impostos: categoria “Impostos”. As demais categorias de despesa entram como operacionais. A última linha mostra o faturamento pela data da venda, para comparar.</p>`}
  else if(tab==="fornecedores"){const ano=mes.slice(0,4);const fs=[...S.fornecedores].sort((a,b)=>(a.nome||"").localeCompare(b.nome||"","pt-BR"));
    const low=v=>String(v||"").trim().toLowerCase();const pagoF=n=>sumV(S.despesas.filter(x=>x.status==="pago"&&low(x.fornecedor)===low(n)&&(x.pagoEm||"").startsWith(ano)));
    const soltos=[...new Set(S.despesas.map(x=>(x.fornecedor||"").trim()).filter(n=>n&&!S.fornecedores.some(f=>low(f.nome)===low(n))))];
    body=`<div class="row" style="margin-bottom:12px"><span class="grow" style="color:var(--muted)">Quem fornece insumos, manutenção e serviços. Aparece como sugestão ao lançar uma despesa.</span><button class="btn primary" data-act="newForn">Novo fornecedor</button></div>
    ${fs.length?`<div class="tbl-wrap"><table><thead><tr><th>Fornecedor</th><th>CNPJ / CPF</th><th>Contato</th><th>Categoria</th><th class="num">Pago em ${ano}</th><th></th></tr></thead><tbody>${fs.map(f=>{const wa=waTo(f.tel,"Olá!");return `<tr><td><b>${esc(f.nome)}</b>${f.obs?`<br><small style="color:var(--muted)">${esc(f.obs)}</small>`:""}</td><td>${esc(f.doc||"—")}</td><td>${esc(f.contato||"")}${f.tel?`<br><small>${esc(f.tel)}</small>`:""}${f.email?`<br><small>${esc(f.email)}</small>`:""}</td><td>${esc(f.categoria||"—")}</td><td class="num">${BRL(pagoF(f.nome))}</td><td><div class="row" style="flex-wrap:nowrap;justify-content:flex-end">${wa?`<a class="btn sm" href="${esc(wa)}" target="_blank" rel="noopener">WhatsApp</a>`:""}<button class="btn sm ghost" data-act="openForn" data-id="${esc(f.id)}">Editar</button></div></td></tr>`}).join("")}</tbody></table></div>`:`<div class="card empty"><b>Nenhum fornecedor cadastrado</b>Cadastre quem vende gel e descartáveis, faz a manutenção da máquina e outros serviços.</div>`}
    ${soltos.length?`<div class="card" style="margin-top:16px"><div class="card-head"><h2>Usados em despesas, sem cadastro</h2></div><div class="list">${soltos.map(n=>`<div class="li"><div class="who"><b>${esc(n)}</b></div><button class="btn sm" data-act="newForn" data-nome="${esc(n)}">Cadastrar</button></div>`).join("")}</div></div>`:""}`}
  else if(tab==="notas"){const ps=S.pags.filter(p=>recebido(p)&&(p.pagoEm||"").startsWith(mes)).sort((a,b)=>b.pagoEm.localeCompare(a.pagoEm));const temNf=p=>p.nf&&(!p.nf.automatica||p.nf.status==="emitida");const sem=ps.filter(p=>!temNf(p)),com=ps.filter(temNf);
    body=`<div class="kpis"><div class="kpi ${sem.length?"alert":""}"><label>A emitir</label><b>${BRL(sumV(sem))}</b><small>${sem.length} recebimento${sem.length===1?"":"s"}</small></div><div class="kpi"><label>Emitidas</label><b>${BRL(sumV(com))}</b><small>${com.length} nota${com.length===1?"":"s"}</small></div><div class="kpi"><label>Recebido no mês</label><b>${BRL(sumV(ps))}</b></div></div>
    ${nfOn()&&S.config.nfse?.cnpj?(nfAmb()==="producao"?"":`<div class="note warn" style="margin-bottom:12px">A emissão está no <b>modo de teste</b>: as notas emitidas aqui não valem. A administração muda para Produção em Configurações → Integrações.</div>`):`<div class="note info" style="margin-bottom:12px">Para emitir a nota direto pelo sistema, a administração configura o certificado digital em Configurações → Integrações → Nota fiscal. Enquanto isso, registre aqui o número das notas emitidas por fora.</div>`}
    <div class="row" style="margin-bottom:12px"><span class="grow">${(()=>{const on=nfOn()&&!!(S.config.nfse&&S.config.nfse.cnpj);const pend=sem.filter(p=>!(p[nfCampo()]?.status==="emitida"));return on&&pend.length?`<button class="btn primary" data-act="nfLote">Emitir notas em lote (${pend.length})</button>`:""})()}</span>${S.dl&&ps.length?`<button class="btn sm" data-act="nfCsv">Exportar CSV do mês</button>`:""}</div>
    ${ps.length?`<div class="tbl-wrap"><table><thead><tr><th>Recebido</th><th>Cliente</th><th>Descrição</th><th>Forma</th><th class="num">Valor</th><th>Nota</th><th></th></tr></thead><tbody>${ps.map(p=>{const c=cli(p.clienteId);return `<tr><td class="num">${fmtDate(p.pagoEm)}</td><td>${esc(c?.nome||"Cliente removida")}${c&&!c.cpf?`<br><small class="neg">sem CPF no cadastro</small>`:""}</td><td>${esc(p.descricao||"")}${p.parcela?` (${esc(p.parcela)})`:""}</td><td>${esc(FORMAS[p.forma]||"—")}${canalTag(p)}</td><td class="num">${BRL(p.valor)}</td>
      <td>${nfCelula(p)}</td><td><div class="row" style="flex-wrap:nowrap;justify-content:flex-end">${nfAcoes(p)}</div></td></tr>`}).join("")}</tbody></table></div>`:`<div class="card empty"><b>Nenhum recebimento no mês</b>As notas são controladas por recebimento.</div>`}`}
  else if(!["margem","fluxo","fechamento"].includes(tab)){const cs=contas();const sel=S.finConta||cs[0]?.id||"";const c=conta(sel);
    const semConta=movimentos("");const rcM=(S.receitas||[]).filter(r=>(r.data||"").startsWith(mes)).sort((a,b)=>(b.data||"").localeCompare(a.data||""));
    const outrasCard=`<div class="card" style="margin-top:16px"><div class="card-head"><h2>Entradas que não são venda</h2><span>${esc(monthName(mes))} · ${BRL(sumV(rcM))}</span><button class="btn sm primary" data-act="newRec">Nova entrada</button></div><p style="margin:0 0 8px;color:var(--muted);font-size:.86rem">Aporte de sócio, empréstimo, rendimento da conta. Entram no saldo e no caixa, mas não no faturamento nem nas comissões.</p>${rcM.length?`<div class="list">${rcM.map(r=>`<div class="li"><div class="who"><b>${esc(r.descricao||r.categoria)}</b><small>${fmtDate(r.data)} · ${esc(r.categoria||"")} · ${esc(FORMAS[r.forma]||"—")}${conta(r.contaId)?" · "+esc(conta(r.contaId).nome):""}</small></div><span class="num pos">+ ${BRL(r.valor)}</span><button class="btn sm ghost" data-act="openRec" data-id="${esc(r.id)}">Editar</button></div>`).join("")}</div>`:`<div class="empty">Nenhuma neste mês.</div>`}</div>`;
    body=(cs.length?`<div class="kpis">${cs.map(x=>`<div class="kpi" style="cursor:pointer;${x.id===sel?"border-color:var(--accent)":""}" data-act="finConta" data-id="${esc(x.id)}"><label>${esc(x.nome)}</label><b class="${saldoConta(x)<0?"neg":""}">${BRL(saldoConta(x))}</b><small>${esc(TIPOS_CONTA[x.tipo]||"")}</small></div>`).join("")}${semConta.length?`<div class="kpi" style="cursor:pointer;${sel==="_none"?"border-color:var(--accent)":""}" data-act="finConta" data-id="_none"><label>Sem conta definida</label><b>${BRL(semConta.reduce((s,m)=>s+m.valor,0))}</b><small>${semConta.length} movimentos</small></div>`:""}</div>
    ${(()=>{const id=sel==="_none"?"":sel;const ms=movimentos(id);let run=sel==="_none"?0:(+c?.saldoInicial||0);const rows=ms.map(m=>{run+=m.valor;return{...m,run}}).reverse();
      return `<div class="card"><div class="card-head"><h2>Extrato · ${esc(sel==="_none"?"sem conta":c?.nome||"")}</h2><span>saldo inicial ${BRL(sel==="_none"?0:c?.saldoInicial)}</span></div>${rows.length?`<div style="overflow-x:auto"><table><thead><tr><th>Data</th><th>Descrição</th><th>Forma</th><th class="num">Valor</th><th class="num">Saldo</th></tr></thead><tbody>${rows.slice(0,200).map(m=>`<tr><td class="num">${fmtDate(m.data)}</td><td>${esc(m.desc)}</td><td>${esc(FORMAS[m.forma]||"—")}</td><td class="num ${m.valor<0?"neg":"pos"}">${m.valor<0?"− ":"+ "}${BRL(Math.abs(m.valor))}</td><td class="num">${BRL(m.run)}</td></tr>`).join("")}</tbody></table></div>`:`<div class="empty">Nenhum movimento nesta conta.</div>`}</div>`})()}`
    :`<div class="card empty"><b>Nenhuma conta cadastrada</b>Cadastre o caixa, sua conta bancária e a maquininha em Configurações para ver saldo e extrato de cada uma.<div class="row" style="justify-content:center;margin-top:10px"><button class="btn primary" data-act="cfgGo" data-t="financeiro">Cadastrar contas</button></div></div>`)+outrasCard+(XT?XT.viewConciliacao():"")}
  const monthSel=["resumo","pagar","comissoes","dre","notas","contas"].includes(tab)?`<input type="month" id="finMes" value="${esc(mes)}" style="width:auto" aria-label="Mês">`:"";
  return `<div class="page-head"><div><h1>Financeiro</h1><p>Faturamento, caixa, contas a pagar e inadimplência.</p></div><div class="row">${monthSel}<button class="btn" data-act="newDesp">Nova despesa</button></div></div>
  ${(()=>{const nome=Object.fromEntries(tabs);const GR=[["geral","Visão geral",["resumo","caixa","fluxo"]],["receber","Receber",["inad","contas"]],["pagar","Pagar",["pagar","comissoes","fornecedores"]],["contab","Contabilidade",["dre","margem","notas","fechamento"]]].map(([k,l,ids])=>[k,l,ids.filter(i=>nome[i])]).filter(g=>g[2].length);
    const atual=(GR.find(g=>g[2].includes(tab))||GR[0]);const inadN=new Set(S.pags.filter(p=>pagStatus(p)==="vencido").map(p=>p.clienteId)).size;
    return `<div class="tabs" role="tablist" style="margin-top:0" aria-label="Grupos do financeiro">${GR.map(([k,l,ids])=>`<button role="tab" aria-selected="${atual[0]===k}" class="${atual[0]===k?"on":""}" data-act="finTab" data-t="${atual[0]===k?tab:(S.finUlt?.[k]&&ids.includes(S.finUlt[k])?S.finUlt[k]:ids[0])}">${esc(l)}${k==="receber"&&inadN?` <span class="badge" title="Clientes inadimplentes">${inadN}</span>`:""}</button>`).join("")}</div>
    ${atual[2].length>1?`<div class="subtabs" role="tablist" aria-label="${esc(atual[1])}">${atual[2].map(k=>`<button role="tab" aria-selected="${tab===k}" class="${tab===k?"on":""}" data-act="finTab" data-t="${k}">${esc(nome[k])}</button>`).join("")}</div>`:""}`})()}
  ${body}`};

/* ----- Comercial ----- */
function leadsFiltrados(){const q=S.comQ.trim().toLowerCase();const lim=S.ldPer==="7"?addDays(today(),-7):S.ldPer==="30"?addDays(today(),-30):S.ldPer==="mes"?mesAtual()+"-01":"";
  return S.leads.filter(l=>(!S.comResp||l.responsavelId===S.comResp)&&(!S.ldEt||(l.etapa||"novo")===S.ldEt)&&(!S.ldTemp||l.temperatura===S.ldTemp)&&(!S.ldOri||l.origem===S.ldOri)&&(!lim||(l.criadoEm||"")>=lim)&&(!q||(l.nome||"").toLowerCase().includes(q)||digits(l.tel).includes(digits(q)||"x"))).sort((a,b)=>(b.criadoEm||"").localeCompare(a.criadoEm||""))}
V.comercial=function(){const t=today();const per=S.comPer;const mes=mesAtual();
  const leadsMes=S.leads.filter(l=>(l.criadoEm||"").startsWith(mes));const convMes=S.leads.filter(l=>(l.convertidoEm||"").startsWith(mes));
  const vend=vendasDe("mes");const tot=vend.reduce((s,p)=>s+(+p.valor||0),0);
  if(S.comTab==="vendas")S.comTab="funil";const tabs=[["funil","Funil de leads"],["lista","Lista de leads"],["orcamentos","Orçamentos"],["indicadores","Indicadores"],...(XT&&XT.viewPromocoes?[["cupons","Promoções e cupons"]]:[]),...(XV&&(papelReal()==="admin"||pode("financeiro"))?[["anuncios","Anúncios x vendas"]]:[])];
  let body="";
  if(S.comTab==="cupons"&&XT&&XT.viewPromocoes){body=XT.viewPromocoes();}
  else if(S.comTab==="anuncios"&&XV){body=XV.tabAnuncios();}
  else if(S.comTab==="funil"){const q=S.comQ.trim().toLowerCase();
    const ls=S.leads.filter(l=>(!S.comResp||l.responsavelId===S.comResp)&&(!q||(l.nome||"").toLowerCase().includes(q)||digits(l.tel).includes(digits(q)||"x")));
    body=`<div class="row" style="margin-bottom:12px"><input type="search" id="comQ" placeholder="Buscar lead" value="${esc(S.comQ)}" style="max-width:260px"><select id="comResp" style="width:auto" aria-label="Responsável"><option value="">Todas as responsáveis</option>${equipeVendas().map(x=>opt(x.id,x.nome,S.comResp===x.id)).join("")}</select></div>
    ${loading("leads")?`<div class="empty">Carregando…</div>`:!S.leads.length?`<div class="card empty"><b>Nenhum lead ainda</b>Cadastre quem chamou no Instagram ou WhatsApp para acompanhar até a venda.</div>`:
    `<div class="board">${ETAPAS.map(([k,lab])=>{let col=ls.filter(l=>(l.etapa||"novo")===k);if(k==="convertido"||k==="descartado")col=col.filter(l=>(l.convertidoEm||l.criadoEm||"")>=addDays(t,-30));
      col.sort((a,b)=>(a.proximoContato||"9").localeCompare(b.proximoContato||"9"));
      const LIM=40;const resto=col.length-LIM;return `<div class="bcol"><h3><span>${esc(lab)}</span><span>${col.length}</span></h3>${col.slice(0,LIM).map(l=>{const late=l.proximoContato&&l.proximoContato<t&&!["convertido","descartado"].includes(k);
        return `<div class="lcard" data-act="openLead" data-id="${esc(l.id)}"><b>${esc(l.nome)}</b><small>${l.temperatura?`<span class="temp ${esc(l.temperatura)}">${esc(TEMPS[l.temperatura])}</span> `:""}${esc(l.origem||"")}${l.responsavelId?" · "+esc(prof(l.responsavelId)?.nome||""):""}</small>${cupomLead(l)?`<small>${esc(cupomLead(l).txt)}</small>`:""}${l.proximoContato&&!["convertido","descartado"].includes(k)?`<small class="${late?"late":""}">${late?"Atrasado: ":"Contato: "}${fmtDate(l.proximoContato)}</small>`:""}${k==="descartado"&&l.motivoDescarte?`<small>${esc(l.motivoDescarte)}</small>`:""}</div>`}).join("")}${resto>0?`<small class="bcol-mais">e mais ${resto}. Use a busca ou a Lista de leads.</small>`:""}</div>`}).join("")}</div>
    <p style="color:var(--muted);font-size:.82rem;margin:8px 0 0">Convertidos e descartados mostram os últimos 30 dias.</p>`}`}
  else if(S.comTab==="lista"){const ls=leadsFiltrados();
    body=`<div class="row" style="margin-bottom:12px"><input type="search" id="comQ" placeholder="Buscar lead" value="${esc(S.comQ)}" style="max-width:220px"><select id="ldEt" style="width:auto" aria-label="Etapa"><option value="">Todas as etapas</option>${ETAPAS.map(([k,v])=>opt(k,v,S.ldEt===k)).join("")}</select><select id="ldTemp" style="width:auto" aria-label="Temperatura"><option value="">Toda temperatura</option>${Object.entries(TEMPS).map(([k,v])=>opt(k,v,S.ldTemp===k)).join("")}</select>
      <select id="ldOri" style="width:auto" aria-label="Mídia"><option value="">Todas as mídias</option>${[...new Set(S.leads.map(l=>l.origem).filter(Boolean))].sort().map(o=>opt(o,o,S.ldOri===o)).join("")}</select><select id="comResp" style="width:auto" aria-label="Responsável"><option value="">Todas as responsáveis</option>${equipeVendas().map(x=>opt(x.id,x.nome,S.comResp===x.id)).join("")}</select>
      <select id="ldPer" style="width:auto" aria-label="Cadastro">${opt("","Cadastrados quando for",!S.ldPer)}${opt("7","Últimos 7 dias",S.ldPer==="7")}${opt("30","Últimos 30 dias",S.ldPer==="30")}${opt("mes","Este mês",S.ldPer==="mes")}</select>${S.dl?`<button class="btn sm" data-act="ldCsv">Exportar CSV</button>`:""}</div>
    ${ls.length?`<div class="tbl-wrap"><table><thead><tr><th>Cadastro</th><th>Nome</th><th>Telefone</th><th>Mídia</th><th>Temperatura</th><th>Etapa</th><th>Responsável</th><th>Próximo contato</th><th>Último contato</th></tr></thead><tbody>${ls.map(l=>`<tr class="click" data-act="openLead" data-id="${esc(l.id)}"><td class="num">${fmtDate(l.criadoEm)}</td><td><b>${esc(l.nome)}</b></td><td class="num">${esc(l.tel||"—")}</td><td>${esc(l.origem||"—")}${l.campanha?`<br><small style="color:var(--muted)">${esc(l.campanha)}</small>`:""}${cupomLead(l)?`<br><span class="pill ${cupomLead(l).cls}">${esc(cupomLead(l).txt)}</span>`:""}</td><td>${l.temperatura?`<span class="temp ${esc(l.temperatura)}">${esc(TEMPS[l.temperatura])}</span>`:"—"}</td><td>${esc(ETAPAS[ETAPA_IDX[l.etapa||"novo"]]?.[1]||"")}</td><td>${esc(prof(l.responsavelId)?.nome||"—")}</td><td class="num ${l.proximoContato&&l.proximoContato<today()&&!["convertido","descartado"].includes(l.etapa)?"neg":""}">${fmtDate(l.proximoContato)}</td><td class="num">${fmtDate(l.ultimoContato)}</td></tr>`).join("")}</tbody></table></div><p style="margin:8px 0 0;color:var(--muted);font-size:.85rem">${ls.length} lead${ls.length===1?"":"s"} no filtro.</p>`:`<div class="card empty"><b>Nenhum lead com esses filtros</b></div>`}`}
  else if(S.comTab==="orcamentos"){const os=[...S.orcs].sort((a,b)=>(b.criadoEm||"").localeCompare(a.criadoEm||""));
    const nomeP=v=>v?.startsWith("l:")?lead(v.slice(2))?.nome:cli(v?.slice(2))?.nome;
    body=os.length?`<div class="tbl-wrap"><table><thead><tr><th>Data</th><th>Para</th><th>Pacote</th><th class="num">À vista</th><th>Validade</th><th>Vendedora</th><th>Status</th></tr></thead><tbody>
      ${os.map(o=>{const st=o.status==="aberto"&&o.validade&&o.validade<t?"vencido":o.status;return `<tr class="click" data-act="openOrc" data-id="${esc(o.id)}"><td class="num">${fmtDate(o.criadoEm)}</td><td>${esc(o.nome||nomeP(o.pessoa)||"—")}</td><td>${esc(areasTxt(o.areas))} · ${esc(o.sessoes)}x</td><td class="num">${BRL(o.precoVista)}</td><td class="num">${fmtDate(o.validade)}</td><td>${esc(prof(o.vendedorId)?.nome||"—")}</td>
      <td><span class="pill ${st==="aceito"?"realizado":st==="recusado"?"cancelado":st==="vencido"?"vencido":"confirmado"}">${{aberto:"Aberto",aceito:"Aceito",recusado:"Recusado",vencido:"Vencido"}[st]}</span></td></tr>`}).join("")}</tbody></table></div>`:`<div class="card empty"><b>Nenhum orçamento</b>Crie um orçamento e envie por WhatsApp; ao ser aceito, ele vira venda.</div>`}
  else{const vs=vendasDe(per);const ls=per==="tudo"?S.leads:S.leads.filter(l=>(l.criadoEm||"").startsWith(mes));
    const bars=(rows,fmt)=>{const mx=Math.max(1,...rows.map(r=>r[1]));return rows.length?rows.map(([l,v,x])=>`<div class="hbar"><span>${esc(l)}</span><div class="bar"><i style="width:${v/mx*100}%"></i></div><span>${fmt(v,x)}</span></div>`).join(""):`<div class="empty">Sem dados no período.</div>`};
    const funil=ETAPAS.filter(([k])=>k!=="descartado").map(([k,l])=>[l,k==="novo"?ls.length:ls.filter(x=>x.etapa!=="descartado"&&ETAPA_IDX[x.etapa||"novo"]>=ETAPA_IDX[k]).length]);
    const rk={};vs.forEach(p=>{const k=prof(p.vendedorId)?.nome||"Sem vendedora";rk[k]=rk[k]||[0,0];rk[k][0]+=+p.valor||0;rk[k][1]++});
    const md={};vs.forEach(p=>{const k=cli(p.clienteId)?.origem||"Sem origem";md[k]=md[k]||[0,0];md[k][0]+=+p.valor||0;md[k][1]++});
    const og={};ls.forEach(l=>{og[l.origem||"Sem origem"]=(og[l.origem||"Sem origem"]||0)+1});
    const desc={};ls.filter(l=>l.etapa==="descartado").forEach(l=>{desc[l.motivoDescarte||"Sem motivo"]=(desc[l.motivoDescarte||"Sem motivo"]||0)+1});
    const totV=vs.reduce((s,p)=>s+(+p.valor||0),0);
    body=`<div class="row" style="margin-bottom:12px"><div class="seg">${[["mes","Este mês"],["tudo","Tudo"]].map(([k,l])=>`<button class="${per===k?"on":""}" data-act="comPer" data-p="${k}">${l}</button>`).join("")}</div></div>
    <div class="grid2"><div class="card"><div class="card-head"><h2>Funil de leads</h2><span>${ls.length} leads</span></div>${bars(funil,v=>`${v} · ${ls.length?Math.round(v/ls.length*100):0}%`)}<p style="margin:8px 0 0;color:var(--muted);font-size:.82rem">Cada barra conta quem chegou pelo menos até aquela etapa. Descartados: ${ls.filter(l=>l.etapa==="descartado").length}.</p></div>
      <div class="card"><div class="card-head"><h2>Ranking comercial</h2><span>${BRL(totV)}</span></div>${bars(Object.entries(rk).sort((a,b)=>b[1][0]-a[1][0]).map(([k,v])=>[k,v[0],v[1]]),(v,x)=>`${BRL(v)} · ${x}`)}</div>
      <div class="card"><div class="card-head"><h2>Vendas por origem</h2><span>de onde veio quem comprou</span></div>${bars(Object.entries(md).sort((a,b)=>b[1][0]-a[1][0]).map(([k,v])=>[k,v[0],v[1]]),(v,x)=>`${BRL(v)} · ${x}`)}</div>
      <div class="card"><div class="card-head"><h2>Leads por origem</h2></div>${bars(Object.entries(og).sort((a,b)=>b[1]-a[1]),v=>String(v))}
        <h3 style="margin:14px 0 6px">Motivos de descarte</h3>${bars(Object.entries(desc).sort((a,b)=>b[1]-a[1]),v=>String(v))}</div></div>`}
  return `<div class="page-head"><div><h1>Leads e orçamentos</h1><p>Do primeiro contato ao orçamento aceito. As vendas ficam em Vendas.</p></div><div class="row"><button class="btn" data-act="newOrc">Novo orçamento</button><button class="btn" data-act="newVenda">Nova venda</button><button class="btn primary" data-act="newLead">Novo lead</button></div></div>
  <div class="kpis">
    <div class="kpi"><label>Leads em ${esc(monthName(mes))}</label><b>${leadsMes.length}</b><small>${S.leads.filter(l=>l.proximoContato&&l.proximoContato<=t&&!["convertido","descartado"].includes(l.etapa)).length} contatos para hoje ou atrasados</small></div>
    <div class="kpi"><label>Convertidos no mês</label><b>${convMes.length}</b><small>${leadsMes.length?Math.round(convMes.length/leadsMes.length*100):0}% dos leads do mês</small></div>
    <div class="kpi"><label>Vendas no mês</label><b>${BRL(tot)}</b><small>${qtdVendas(vend)} venda${qtdVendas(vend)===1?"":"s"}</small></div>
    <div class="kpi"><label>Ticket médio</label><b>${BRL(qtdVendas(vend)?tot/qtdVendas(vend):0)}</b><small>${S.orcs.filter(o=>o.status==="aberto"&&(!o.validade||o.validade>=t)).length} orçamentos em aberto</small></div>
  </div>
  <div class="tabs" role="tablist" style="margin-top:0">${tabs.map(([k,l])=>`<button role="tab" class="${S.comTab===k?"on":""}" data-act="comTab" data-t="${k}">${esc(l)}</button>`).join("")}</div>${body}`};

/* ----- Estoque ----- */
V.estoque=function(){const q=S.estQ.trim().toLowerCase();const ps=[...S.produtos].filter(p=>!q||(p.nome||"").toLowerCase().includes(q)).sort((a,b)=>(a.ativo===false)-(b.ativo===false)||(a.nome||"").localeCompare(b.nome||"","pt-BR"));
  const baixo=prodBaixo();const valor=S.produtos.reduce((s,p)=>s+Math.max(0,saldoProd(p.id))*(+p.custo||0),0);const mes=mesAtual();
  const entMes=S.movs.filter(m=>m.tipo==="entrada"&&(m.data||"").startsWith(mes)).reduce((s,m)=>s+(+m.qtd||0)*(+m.custo||0),0);
  const ult=[...S.movs].sort((a,b)=>(b.data+(b.criadoEm||"")).localeCompare(a.data+(a.criadoEm||""))).slice(0,15);
  return `<div class="page-head"><div><h1>Estoque</h1><p>Gel, descartáveis e outros insumos: o que entra, o que sai e o que está acabando.</p></div><div class="row"><button class="btn primary" data-act="newProd">Novo produto</button></div></div>
  <div class="kpis"><div class="kpi"><label>Produtos</label><b>${S.produtos.filter(p=>p.ativo!==false).length}</b></div><div class="kpi ${baixo.length?"alert":""}"><label>Abaixo do mínimo</label><b>${baixo.length}</b><small>${esc(baixo.slice(0,3).map(p=>p.nome).join(", ")||"tudo certo")}</small></div><div class="kpi"><label>Valor em estoque</label><b>${BRL(valor)}</b><small>pelo custo cadastrado</small></div><div class="kpi"><label>Compras em ${esc(monthName(mes))}</label><b>${BRL(entMes)}</b></div></div>
  ${loading("produtos")?`<div class="empty">Carregando…</div>`:S.produtos.length?`<div class="row" style="margin-bottom:12px"><input type="search" id="estQ" placeholder="Buscar produto" value="${esc(S.estQ)}" style="max-width:260px"></div>
  <div class="tbl-wrap"><table><thead><tr><th>Produto</th><th>Categoria</th><th class="num">Saldo</th><th class="num">Mínimo</th><th class="num">Uso em 30 dias</th><th>Situação</th><th></th></tr></thead><tbody>${ps.map(p=>{const sd=saldoProd(p.id);const c30=consumo30(p.id);const low=p.ativo!==false&&p.minimo!==""&&p.minimo!=null&&sd<=+p.minimo;const dura=c30>0?Math.floor(sd/(c30/30)):null;
    return `<tr${p.ativo===false?' style="opacity:.6"':""}><td><b>${esc(p.nome)}</b>${p.fornecedor?`<br><small style="color:var(--muted)">${esc(p.fornecedor)}</small>`:""}</td><td>${esc(p.categoria||"—")}</td><td class="num"><b class="${sd<0?"neg":""}">${fmtQ(sd)}</b> ${esc(p.unidade||"un")}</td><td class="num">${p.minimo!==""&&p.minimo!=null?fmtQ(+p.minimo):"—"}</td><td class="num">${c30?fmtQ(c30):"—"}${dura!=null?`<br><small style="color:var(--muted)">dura ~${dura} dias</small>`:""}</td>
    <td>${p.ativo===false?`<span class="pill">Inativo</span>`:low?`<span class="pill vencido">Repor</span>`:`<span class="pill realizado">OK</span>`}</td><td><div class="row" style="flex-wrap:nowrap;justify-content:flex-end"><button class="btn sm" data-act="movProd" data-id="${esc(p.id)}" data-t="saida">Saída</button><button class="btn sm primary" data-act="movProd" data-id="${esc(p.id)}" data-t="entrada">Entrada</button><button class="btn sm ghost" data-act="editProd" data-id="${esc(p.id)}">Editar</button></div></td></tr>`}).join("")}</tbody></table></div>
  <div class="card" style="margin-top:16px"><div class="card-head"><h2>Últimas movimentações</h2></div>${ult.length?`<div class="list">${ult.map(m=>{const p=prodById(m.produtoId);return `<div class="li"><div class="who"><b>${esc(p?.nome||"Produto removido")}</b><small>${fmtDate(m.data)} · ${{entrada:"Entrada",saida:"Saída",ajuste:"Ajuste de contagem"}[m.tipo]||m.tipo}${m.obs?" · "+esc(m.obs):""}${m.por?" · "+esc(m.por):""}</small></div><span class="num ${m.qtd<0?"neg":"pos"}">${m.qtd>0?"+":""}${fmtQ(+m.qtd)} ${esc(p?.unidade||"")}</span><button class="btn sm ghost" data-act="delMov" data-id="${esc(m.id)}" aria-label="Apagar movimentação">Apagar</button></div>`}).join("")}</div>`:`<div class="empty">Nenhuma movimentação ainda.</div>`}</div>`
  :`<div class="card empty"><b>Nenhum produto cadastrado</b>Cadastre o gel, as lâminas, luvas, lençóis descartáveis e o que mais a clínica usa. Defina um mínimo para receber o alerta de reposição.</div>`}`};

/* ----- Relacionamento ----- */
V.relacionamento=function(){const tab=S.rcTab;const tabs=[["campanhas","Campanhas de WhatsApp"],["indicacoes","Indicações e créditos"],["nps","Satisfação (NPS)"]];let body="";
  if(tab==="campanhas"){const cs=[...S.campanhas].sort((a,b)=>(b.criadoEm||"").localeCompare(a.criadoEm||""));const sel=cs.find(c=>c.id===S.campSel)||cs[0];
    body=`<div class="row" style="margin-bottom:12px"><span class="grow" style="color:var(--muted)">Escolha um público, escreva a mensagem e envie uma a uma pelo WhatsApp. O sistema marca quem já recebeu.</span><button class="btn primary" data-act="newCamp">Nova campanha</button></div>
    ${cs.length?`<div class="camp-grid"><div class="stack">${cs.map(c=>{const env=Object.keys(c.enviados||{}).length,tot=(c.ids||[]).length;return `<div class="card camp-card ${c.id===sel.id?"on":""}" data-act="campSel" data-id="${esc(c.id)}"><b>${esc(c.nome)}</b><small>${esc((SEGMENTOS.find(x=>x[0]===c.segmento)||[,""])[1])}</small><div class="meta-bar ${env>=tot&&tot?"ok":""}"><i style="width:${tot?env/tot*100:0}%"></i></div><small>${env} de ${tot} enviadas · ${fmtDate(c.criadoEm)}</small></div>`}).join("")}</div>
      <div class="card"><div class="card-head"><h2>${esc(sel.nome)}</h2><button class="btn sm ghost" data-act="delCamp" data-id="${esc(sel.id)}" id="delCampB">Excluir campanha</button></div>
        <p style="margin:0 0 12px;padding:10px 12px;background:var(--surface-2);border-radius:8px;white-space:pre-wrap">${esc(sel.mensagem)}</p>
        ${(sel.ids||[]).length?`<div class="list">${sel.ids.map(id=>{const c=cli(id);if(!c)return"";const env=(sel.enviados||{})[id];const wa=waTo(c.tel,msgCamp(sel.mensagem,c));
          return `<div class="li"><div class="who"><b>${esc(c.nome)}</b><small>${esc(c.tel||"")}</small></div>${env?`<span class="pill realizado">Enviada ${esc(fmtDate(env))}</span>`:""}${wa?`<a class="btn sm ${env?"ghost":"primary"}" href="${esc(wa)}" target="_blank" rel="noopener" data-act="campEnv" data-c="${esc(sel.id)}" data-id="${esc(id)}">${env?"Reenviar":"Enviar"}</a>`:""}${env?`<button class="btn sm ghost" data-act="campDesm" data-c="${esc(sel.id)}" data-id="${esc(id)}">Desmarcar</button>`:""}</div>`}).join("")}</div>`:`<div class="empty">Ninguém neste público quando a campanha foi criada.</div>`}</div></div>`
    :`<div class="card empty"><b>Nenhuma campanha ainda</b>Comece pelas clientes inativas ou pelas que estão com o pacote acabando: são as que mais trazem retorno.</div>`}`}
  else if(tab==="indicacoes"){body=indicacoesTab()}
  else{const per=S.npsPer;const lim=addDays(today(),-per);const ns=S.nps.filter(n=>n.data>=lim).sort((a,b)=>b.data.localeCompare(a.data));const r=npsCalc(ns);
    const pend=S.ags.filter(a=>a.status==="realizado"&&a.tipo!=="avaliacao"&&a.data>=addDays(today(),-7)&&a.data<=today()&&!S.nps.some(n=>n.agendamentoId===a.id||(n.clienteId===a.clienteId&&n.data>=addDays(today(),-30)))).sort((a,b)=>byHora(b,a));
    const seen=new Set();const pendU=pend.filter(a=>!seen.has(a.clienteId)&&seen.add(a.clienteId));
    const porProf={};ns.forEach(n=>{const k=prof(n.profissionalId)?.nome||"Sem aplicadora";(porProf[k]=porProf[k]||[]).push(n)});
    body=`<div class="row" style="margin-bottom:12px"><div class="seg">${[[30,"30 dias"],[90,"90 dias"],[365,"12 meses"]].map(([k,l])=>`<button class="${per===k?"on":""}" data-act="npsPer" data-p="${k}">${l}</button>`).join("")}</div><span class="grow"></span><button class="btn primary" data-act="newNps">Registrar avaliação</button></div>
    <div class="kpis"><div class="kpi ${r.score!=null&&r.score<0?"alert":""}"><label>NPS</label><b>${r.score==null?"—":r.score}</b><small>${r.t} resposta${r.t===1?"":"s"}</small></div><div class="kpi"><label>Promotoras (9 e 10)</label><b>${r.pr}</b><small>${r.t?Math.round(r.pr/r.t*100):0}%</small></div><div class="kpi"><label>Neutras (7 e 8)</label><b>${r.ne}</b><small>${r.t?Math.round(r.ne/r.t*100):0}%</small></div><div class="kpi ${r.de?"alert":""}"><label>Detratoras (0 a 6)</label><b>${r.de}</b><small>${r.t?Math.round(r.de/r.t*100):0}%</small></div></div>
    <div class="grid2"><div class="card"><div class="card-head"><h2>Pedir avaliação</h2><span>sessões dos últimos 7 dias</span></div>${pendU.length?`<div class="list">${pendU.slice(0,15).map(a=>{const c=cli(a.clienteId);const wa=waTo(c?.tel,msgNps(c));return `<div class="li"><div class="who"><b>${esc(c?.nome||"Cliente")}</b><small>${fmtDate(a.data)} · ${esc(prof(a.profissionalId)?.nome||"")}</small></div>${wa?`<a class="btn sm" href="${esc(wa)}" target="_blank" rel="noopener">Pedir</a>`:""}<button class="btn sm primary" data-act="newNps" data-ag="${esc(a.id)}">Registrar nota</button></div>`}).join("")}</div>`:`<div class="empty">Nenhuma sessão recente sem avaliação.</div>`}
      <p style="margin:8px 0 0;color:var(--muted);font-size:.82rem">Envie a pergunta pelo WhatsApp e, quando a cliente responder, registre a nota aqui.</p></div>
      <div class="card"><div class="card-head"><h2>Por aplicadora</h2></div>${Object.keys(porProf).length?`<table><thead><tr><th>Aplicadora</th><th class="num">Respostas</th><th class="num">Média</th><th class="num">NPS</th></tr></thead><tbody>${Object.entries(porProf).sort((a,b)=>b[1].length-a[1].length).map(([k,l])=>{const x=npsCalc(l);return `<tr><td>${esc(k)}</td><td class="num">${x.t}</td><td class="num">${(l.reduce((s,n)=>s+n.nota,0)/l.length).toFixed(1).replace(".",",")}</td><td class="num">${x.score}</td></tr>`}).join("")}</tbody></table>`:`<div class="empty">Sem respostas no período.</div>`}</div></div>
    <div class="card" style="margin-top:16px"><div class="card-head"><h2>Respostas</h2></div>${ns.length?`<div class="list">${ns.slice(0,40).map(n=>{const c=cli(n.clienteId);const cl=npsClasse(n.nota);const wa=cl==="detrator"?waTo(c?.tel,`Olá, ${(c?.nome||"").split(" ")[0]}! Vimos sua avaliação e queremos entender melhor o que aconteceu para melhorar. Podemos conversar?`):null;
      return `<div class="li"><span class="nps-n ${cl}">${n.nota}</span><div class="who"><b>${esc(c?.nome||"Cliente removida")}</b><small>${fmtDate(n.data)}${n.profissionalId?" · "+esc(prof(n.profissionalId)?.nome||""):""}${n.comentario?" · “"+esc(n.comentario)+"”":""}</small></div>${wa?`<a class="btn sm" href="${esc(wa)}" target="_blank" rel="noopener">Retornar</a>`:""}<button class="btn sm ghost" data-act="editNps" data-id="${esc(n.id)}">Editar</button></div>`}).join("")}</div>`:`<div class="empty">Nenhuma avaliação no período.</div>`}</div>`}
  return `<div class="page-head"><div><h1>Relacionamento</h1><p>Campanhas para trazer clientes de volta e a satisfação de quem já atendemos.</p></div></div>
  <div class="tabs" role="tablist" style="margin-top:0">${tabs.map(([k,l])=>`<button role="tab" class="${tab===k?"on":""}" data-act="rcTab" data-t="${k}">${esc(l)}</button>`).join("")}</div>${body}`};

/* ----- Relatórios ----- */
const REL_CAT=[["Resumo",["indicadores","faturamento","composicao","mesano"]],["Vendas",["vendas","itens","vendaslista","tipovenda","canceladas","pendentes","semcontrato","sesvendidas","vendashora","itenscli"]],["Dinheiro",["comissoes","formas","receber","notas","fechamento"]],["Agenda e sessões",["agendamentos","ocupacao","sessoes","previsao","equipamento"]],["Clientes",["aniversariantes","inativos","tagscli","nps","avaliacoes"]],["Marketing e site",["leads","interesse","aovivo","site"]],["Controle",["estoque","exclusoes"]]];
function relGrupos(){const usados=new Set(REL_CAT.flatMap(c=>c[1]));const resto=REL.map(r=>r[0]).filter(x=>!usados.has(x));return(resto.length?REL_CAT.concat([["Outros",resto]]):REL_CAT).map(([n,ids])=>[n,ids.filter(i=>REL.some(r=>r[0]===i))]).filter(g=>g[1].length)}
/* Escolher por assunto: 7 grupos, e a lista de relatórios mostra só os do assunto aberto. */
function relSeletor(k){const G=relGrupos();const at=G.find(g=>g[1].includes(k))||G[0];
  return `<div class="field" style="grid-column:1/-1"><label>Assunto</label><div class="seg seg-wrap" role="group" aria-label="Assunto do relatório">${G.map(([n,ids])=>`<button type="button" class="${n===at[0]?"on":""}" data-act="relCat" data-id="${esc(ids[0])}">${esc(n)}</button>`).join("")}</div></div>`+fld("relSel","Relatório",`<select id="relSel">${at[1].map(i=>opt(i,REL.find(r=>r[0]===i)[1],i===k)).join("")}</select>`)}
V.relatorios=function(){const k=REL.some(r=>r[0]===S.relTab)?S.relTab:"indicadores";
  if(k==="aovivo"&&window.SLVivo)return `<div class="page-head"><div><h1>Relatórios</h1><p>Quem está no site agora e em que passo da compra está.</p></div></div>
  <div class="card" style="margin-bottom:16px"><div class="fgrid rel-grid">${relSeletor(k)}</div></div>${SLVivo.html()}`;let de=S.relDe,ate=S.relAte;if(de>ate)[de,ate]=[ate,de];const R=relDados(k,de,ate);
  const fmt=(v,ty)=>v==null||v===""?"—":ty==="x"?esc(v):ty==="$"?BRL(v):ty==="d"?fmtDate(v):ty==="%"?(+v).toFixed(1).replace(".",",")+"%":ty==="1"?(+v).toFixed(1).replace(".",","):esc(v);
  const t=today(),m1=t.slice(0,8)+"01";const pres=[["Este mês",m1,t],["Mês passado",addMonths(m1,-1),addDays(m1,-1)],["Últimos 90 dias",addDays(t,-89),t],["Este ano",t.slice(0,4)+"-01-01",t]];
  const hasWa=R.rows.some(r=>r.wa);const al=ty=>ty==="t"?"":"num";
  return `<div class="page-head"><div><h1>Relatórios</h1><p>Escolha o relatório e o período. Exporte em CSV para abrir no Excel ou no Google Planilhas.</p></div></div>
  <div class="card" style="margin-bottom:16px"><div class="fgrid rel-grid">${relSeletor(k)}${fld("relDe","De",`<input type="date" id="relDe" value="${esc(de)}">`)}${fld("relAte","Até",`<input type="date" id="relAte" value="${esc(ate)}">`)}</div>
    <div class="row" style="margin-top:10px"><div class="seg seg-wrap">${pres.map(([l,a,b])=>`<button class="${de===a&&ate===b?"on":""}" data-act="relPer" data-de="${a}" data-ate="${b}">${l}</button>`).join("")}</div></div></div>
  <div class="card"><div class="card-head"><h2>${esc(REL.find(r=>r[0]===k)[1])}</h2><span>${R.rows.length} linha${R.rows.length===1?"":"s"}</span>${S.dl&&R.rows.length?`<button class="btn sm" data-act="relCsv">Exportar CSV</button>`:""}</div>
  ${R.ind?(()=>{const{A}=R.ind;const t=(l,v,s)=>`<div class="kpi"><label>${l}</label><b>${v}</b><small>${s}</small></div>`;const pc=v=>v==null?"—":(+v).toFixed(1).replace(".",",")+"%";
    return `<div class="kpis kpis-ind">${t("Faturamento",BRL(A.fat),`${A.nVendas} venda${A.nVendas===1?"":"s"} · ticket ${A.ticket==null?"—":BRL(A.ticket)}`)}${t("Conversão de avaliações",pc(A.txConvAval),`${A.aval} avaliaç${A.aval===1?"ão":"ões"} realizada${A.aval===1?"":"s"}`)}${t("Taxa de faltas",pc(A.txFaltas),`${A.faltas} falta${A.faltas===1?"":"s"} em ${A.feitas+A.faltas} sessões`)}${t("NPS",A.nps==null?"—":A.nps,`${A.npsN} resposta${A.npsN===1?"":"s"}`)}</div>`})():""}
  ${R.nota?`<p style="margin:0 0 10px;color:var(--muted)">${esc(R.nota)}</p>`:""}
  ${R.rows.length?`<div class="tbl-wrap"><table><thead><tr>${R.cols.map(([l,ty])=>`<th class="${al(ty)}">${esc(l)}</th>`).join("")}${hasWa?"<th></th>":""}</tr></thead><tbody>${R.rows.slice(0,500).map(r=>`<tr>${r.map((v,i)=>`<td class="${al(R.cols[i][1])}${r.cls&&i===3?" var-"+r.cls:""}">${fmt(v,R.cols[i][1])}</td>`).join("")}${hasWa?`<td>${r.wa?`<a class="btn sm" href="${esc(r.wa)}" target="_blank" rel="noopener">WhatsApp</a>`:""}</td>`:""}</tr>`).join("")}${R.tot?`<tr class="tot">${R.tot.map((v,i)=>`<td class="${al(R.cols[i][1])}">${i===0?"Total":v==null?"":fmt(v,R.cols[i][1])}</td>`).join("")}${hasWa?"<td></td>":""}</tr>`:""}</tbody></table></div>${R.rows.length>500?`<p style="color:var(--muted)">Mostrando 500 de ${R.rows.length} linhas. O CSV traz todas.</p>`:""}`:`<div class="empty">Nada neste período.</div>`}</div>`};

/* ----- Acesso (login sem pessoa ativa na equipe) ----- */
V.acesso=function(){return `<div class="card" style="max-width:560px"><h2 style="margin-bottom:8px">Acesso não liberado</h2>
  <p style="color:var(--muted);margin:0 0 12px">Seu login não está ligado a uma pessoa ativa da equipe. Fale com a administração da clínica.</p>
  <button class="btn" data-act="sair">Sair</button></div>`};

/* ---------- modal ---------- */
/* Fechar pela pessoa (X, Cancelar, Esc ou clique fora): se algo foi preenchido, pergunta antes de jogar fora.
   consulta: true = janela que só procura coisas; fecha direto. */
let modalAntes=null;
const modalFoto=form=>[...form.querySelectorAll("input,select,textarea")].filter(i=>!i.matches(".sel-q,.apick-q,.tbl-q,[type=search]")).map(i=>i.type==="checkbox"||i.type==="radio"?i.checked:i.type==="file"?i.files.length:i.value).join("\u0001");
function pedirFechar(){const form=$("#mform");if(!form||modalAntes==null||modalFoto(form)===modalAntes)return closeModal();if(form.querySelector(".modal-conf"))return;
  form.querySelector(".modal-f").insertAdjacentHTML("beforebegin",`<div class="modal-conf" role="alertdialog" aria-label="Fechar sem salvar?"><span><b>Fechar sem salvar?</b> O que você preencheu será perdido.</span><div class="row"><button type="button" class="btn sm primary" data-modal="continuar">Continuar preenchendo</button><button type="button" class="btn sm danger" data-modal="descartar">Descartar</button></div></div>`);
  form.querySelector('[data-modal="continuar"]').onclick=()=>form.querySelector(".modal-conf")?.remove();form.querySelector('[data-modal="descartar"]').onclick=closeModal;form.querySelector('[data-modal="continuar"]').focus()}
function openModal({title,body,submit="Salvar",wide=false,left="",consulta=false,onSubmit,onOpen}){
  const root=$("#modalRoot");
  root.innerHTML=`<div class="ovl" id="ovl"><form class="modal ${wide?"wide":""}" id="mform" novalidate><div class="modal-h"><h2>${esc(title)}</h2><button type="button" class="x" data-close aria-label="Fechar">×</button></div>
    <div class="modal-b">${body}</div><div class="modal-f"><div class="left">${left}</div><button type="button" class="btn" data-close>Cancelar</button>${submit?`<button type="submit" class="btn primary">${esc(submit)}</button>`:""}</div></form></div>`;
  const form=$("#mform");
  root.querySelectorAll("[data-close]").forEach(b=>b.onclick=pedirFechar);
  $("#ovl").addEventListener("mousedown",e=>{if(e.target.id==="ovl"&&!(e.clientX>e.target.clientWidth))pedirFechar()});
  form.onsubmit=async e=>{e.preventDefault();const req=[...form.querySelectorAll("[required]")].find(i=>!String(i.value).trim());
    if(req){req.focus();toast("Preencha os campos obrigatórios");return}
    const btn=form.querySelector('button[type=submit]');if(btn)btn.disabled=true;
    const ok=await onSubmit(new FormData(form),form);if(ok!==false)closeModal();else if(btn)btn.disabled=false};
  if(onOpen)onOpen(form);buscaEmSelects(root);modalAntes=submit&&!consulta?modalFoto(form):null;
  const f=form.querySelector("input:not([type=hidden]):not([type=checkbox]):not([type=radio]),select,textarea");if(f)f.focus();
}
const modalSujo=()=>{const f=$("#mform");return !!(f&&modalAntes!=null&&modalFoto(f)!==modalAntes)};
function closeModal(){modalAntes=null;if(XAv)XAv.fecharFaixa("modal");$("#modalRoot").innerHTML="";if(S.novaVersao)setTimeout(tentarNovaVersao,300)}
/* Versão nova publicada: a página recarrega sozinha quando ninguém está no meio de algo
   (sem janela aberta, sem digitar, fora das configurações e da migração). Se estiver, mostra o aviso. */
function ocupado(){const ae=document.activeElement;const digitando=ae&&/^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)&&ae.type!=="search"&&ae.value;
  return !!($("#modalRoot").innerHTML.trim()||document.querySelector(".ovl")||digitando||S.view==="config"||S.view==="migracao")}
function tentarNovaVersao(){if(!S.novaVersao)return;if(!ocupado()||document.hidden&&!S.cfgDraft&&!$("#modalRoot").innerHTML.trim())location.reload();else render()}
/* Busca nas listas de escolha compridas das janelas (clientes, pacotes, colaboradoras…): com 8 mil clientes ninguém
   deve rolar a lista. A pessoa digita, vê os resultados e clica no certo. Nada é escolhido sozinho: antes, a primeira
   opção ficava marcada enquanto se digitava, e a venda ou a sessão podia sair para a cliente errada.
   O <select> continua valendo por baixo (fica escondido), então formulários e regras não mudam. */
const SEL_MIN=12,SEL_VER=50;
function buscaEmSelects(raiz){raiz.querySelectorAll("select:not([data-busca]):not([multiple])").forEach(sel=>{if(sel.options.length<=SEL_MIN||sel.dataset.nobusca!=null)return;sel.dataset.busca="1";selBusca(sel)})}
function selBusca(sel){const cx=document.createElement("div");cx.className="sel-b";const uid0=sel.id||"s"+Math.random().toString(36).slice(2);
  cx.innerHTML=`<input type="text" class="sel-q" id="${esc(uid0)}__q" role="combobox" aria-expanded="false" aria-autocomplete="list" aria-controls="${esc(uid0)}__l" autocomplete="off" spellcheck="false" placeholder="Digite para buscar"><div class="sel-l" id="${esc(uid0)}__l" role="listbox" hidden></div>`;
  const lab=sel.id&&document.querySelector(`label[for="${CSS.escape(sel.id)}"]`);if(lab)lab.htmlFor=uid0+"__q";
  sel.parentNode.insertBefore(cx,sel);cx.appendChild(sel);const q=cx.firstChild,l=q.nextSibling;if(!lab)q.setAttribute("aria-label",sel.getAttribute("aria-label")||"Buscar");
  const nat=Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,"value");let at=-1,ops=[],cache=null;
  const mostrar=()=>{const o=sel.selectedOptions[0];q.value=o&&o.value?o.textContent.trim():"";q.placeholder=o&&!o.value&&o.textContent.trim()!=="—"&&!/^(Selecione|Escolha)…$/.test(o.textContent.trim())?o.textContent.trim():"Digite para buscar";q.disabled=sel.disabled};
  // O resto do sistema muda a lista por código (sel.value = …): o texto acompanha.
  Object.defineProperty(sel,"value",{configurable:true,get(){return nat.get.call(sel)},set(v){nat.set.call(sel,v);mostrar()}});
  sel.focus=()=>q.focus();new MutationObserver(()=>{cache=null;mostrar()}).observe(sel,{childList:true,subtree:true,attributes:true,attributeFilter:["disabled"]});
  const fechar=()=>{l.hidden=true;l.innerHTML="";at=-1;q.setAttribute("aria-expanded","false");q.removeAttribute("aria-activedescendant")};
  const listar=txt=>{cache=cache||[...sel.options].map(o=>({o,n:norm(o.textContent),d:digits(o.textContent)}));const n=norm(txt.trim()),d=digits(txt);
    const r=cache.filter(x=>x.o.value||!n?(!n||x.n.includes(n)||(d.length>=4&&x.d.includes(d))):false);ops=r.slice(0,SEL_VER).map(x=>x.o);at=-1;
    l.innerHTML=ops.map((o,i)=>`<div role="option" class="sel-o ${o.selected?"on":""}" id="${esc(uid0)}__${i}" data-i="${i}" aria-selected="${o.selected}">${o.parentNode.label?`<small>${esc(o.parentNode.label)}</small> `:""}${esc(o.textContent.trim()||"—")}</div>`).join("")+(r.length>SEL_VER?`<div class="sel-m">Mais ${r.length-SEL_VER}. Continue digitando para achar.</div>`:!r.length?`<div class="sel-m">Nada encontrado.</div>`:"");
    l.hidden=false;q.setAttribute("aria-expanded","true")};
  const pegar=o=>{fechar();if(o.value!==nat.get.call(sel)){sel.value=o.value;sel.dispatchEvent(new Event("input",{bubbles:true}));sel.dispatchEvent(new Event("change",{bubbles:true}))}else mostrar()};
  const mover=k=>{if(l.hidden)return listar("");if(!ops.length)return;l.children[at]?.classList.remove("at");at=(at+k+ops.length)%ops.length;const e=l.children[at];e.classList.add("at");e.scrollIntoView({block:"nearest"});q.setAttribute("aria-activedescendant",e.id)};
  q.addEventListener("input",e=>{e.stopPropagation();listar(q.value)});q.addEventListener("change",e=>e.stopPropagation());
  q.addEventListener("click",()=>{if(l.hidden){q.select();listar("")}});
  q.addEventListener("keydown",e=>{if(e.key==="ArrowDown"||e.key==="ArrowUp"){e.preventDefault();mover(e.key==="ArrowDown"?1:-1)}else if(e.key==="Enter"){e.preventDefault();if(at>=0)pegar(ops[at]);else if(ops.length===1&&!l.hidden)pegar(ops[0])}else if(e.key==="Escape"&&!l.hidden){e.stopPropagation();fechar();mostrar()}});
  l.addEventListener("mousedown",e=>e.preventDefault());l.addEventListener("click",e=>{const o=e.target.closest("[data-i]");if(o)pegar(ops[+o.dataset.i])});
  q.addEventListener("blur",()=>setTimeout(()=>{if(document.activeElement!==q){fechar();mostrar()}},120));sel.addEventListener("change",mostrar);mostrar()}
/* Tabelas e listas compridas das telas que ainda não têm busca própria (financeiro, relatórios, estoque…)
   ganham um campo "Buscar nesta lista" que esconde as linhas que não combinam. */
const BUSCA_PROPRIA="#cliSearch,#pagQ,#vdQ,#comQ,#estQ,#catAq,#catPq,#inadQ,#promoQ";
function buscaEmTabelas(raiz){if(!raiz||raiz.querySelector(BUSCA_PROPRIA))return;
  raiz.querySelectorAll(".tbl-wrap:not([data-busca]), .list:not([data-busca])").forEach(w=>{const linhas=w.matches(".tbl-wrap")?[...w.querySelectorAll("tbody tr")]:[...w.children].filter(x=>x.matches(".li"));if(linhas.length<=12)return;w.dataset.busca="1";
    const q=document.createElement("input");q.type="search";q.className="tbl-q";q.placeholder=`Buscar nesta lista (${linhas.length})`;q.setAttribute("aria-label","Buscar nesta lista");q.autocomplete="off";
    w.parentNode.insertBefore(q,w);const txt=linhas.map(l=>norm(l.textContent));let tm;
    q.addEventListener("input",()=>{clearTimeout(tm);tm=setTimeout(()=>{const n=norm(q.value.trim());let vis=0;linhas.forEach((l,i)=>{const ok=!n||txt[i].includes(n);l.hidden=!ok;if(ok)vis++});q.classList.toggle("sem",!!n&&!vis);const tb=w.querySelector("table");if(tb&&tb._pag){domPg[(location.hash||"#")+"|"+[...tb.tHead.rows[0].cells].map(t=>t.textContent.replace(/[↕▲▼]$/,"").trim()).join("|")]=0;tb._pag()}},60)})})}
/* Tabelas menores (relatórios, catálogo, configurações, janelas): ordenar clicando no cabeçalho e
   paginar direto na tela. A escolha fica guardada enquanto o sistema está aberto. */
const domOrd={},domPg={};
function valCel(td){const inp=td&&td.querySelector("input:not([type=checkbox]),select,textarea");const t=(inp?(inp.tagName==="SELECT"?inp.selectedOptions[0]?.textContent||"":inp.value):td?.textContent||"").trim();if(!t||t==="—")return "";
  let m=t.match(/^(\d{2})\/(\d{2})\/(\d{4})/);if(m)return +(m[3]+m[2]+m[1]);
  m=t.replace(/\s/g,"").match(/^-?R\$-?[\d.]+(,\d+)?$|^-?[\d.]+(,\d+)?(%|dias?|sess(ão|ões))?$/);
  if(m){const n=parseFloat(t.replace(/[^\d,-]/g,"").replace(",","."));if(!Number.isNaN(n))return n}
  return norm(t)}
function tabelasDom(raiz){if(!raiz)return;
  raiz.querySelectorAll(".tbl-wrap table:not([data-pag]):not([data-dom])").forEach(tb=>{const tbody=tb.tBodies[0];const ths=[...(tb.tHead?.rows[0]?.cells||[])];if(!tbody||!ths.length)return;tb.dataset.dom="1";
    const chave=(location.hash||"#")+"|"+ths.map(t=>t.textContent.trim()).join("|");
    const linhasOk=()=>[...tbody.rows].filter(r=>r.cells.length===ths.length);
    if(linhasOk().length>2)ths.forEach((th,i)=>{const lab=th.textContent.trim();if(!lab||th.querySelector("input,button,select")||th.colSpan>1)return;
      th.classList.add("ord");th.title="Clique para ordenar";th.setAttribute("aria-sort","none");const ic=document.createElement("i");ic.setAttribute("aria-hidden","true");ic.textContent="↕";th.appendChild(ic);
      th.addEventListener("click",()=>{const o=domOrd[chave];domOrd[chave]={i,d:o&&o.i===i?-o.d:1};aplicarOrd()})});
    function aplicarOrd(){const o=domOrd[chave];if(!o)return;const rs=linhasOk();const resto=[...tbody.rows].filter(r=>r.cells.length!==ths.length);
      const ord=ordenarPor(rs,r=>valCel(r.cells[o.i]),o.d);ord.concat(resto).forEach(r=>tbody.appendChild(r));
      ths.forEach((th,j)=>{if(!th.classList.contains("ord"))return;const on=j===o.i;th.classList.toggle("on",on);th.setAttribute("aria-sort",on?(o.d>0?"ascending":"descending"):"none");th.querySelector("i").textContent=on?(o.d>0?"▲":"▼"):"↕"});domPg[chave]=0;tb._pag&&tb._pag()}
    // Paginação: conta só as linhas que a busca da lista deixou visíveis.
    tb._pag=function(){const w=tb.closest(".tbl-wrap");let ctl=w.nextElementSibling;if(!ctl||!ctl.classList.contains("pager-dom")){ctl=document.createElement("div");ctl.className="pager-dom";w.after(ctl)}
      const rs=[...tbody.rows].filter(r=>!r.hidden);const por=POR_PAG;const n=rs.length;const pags=Math.max(1,Math.ceil(n/por));const pg=Math.min(domPg[chave]||0,pags-1);
      rs.forEach((r,i)=>r.classList.toggle("pg-x",n>por&&(i<pg*por||i>=(pg+1)*por)));ctl.innerHTML=n>por?pagCtl(chave,pg,pags,n,por,true):"";ctl._ir=p=>{domPg[chave]=p;tb._pag()}};
    aplicarOrd();if(!domOrd[chave])tb._pag()})}
document.addEventListener("click",e=>{const b=e.target.closest("button[data-dom][data-pg]");if(!b)return;const c=b.closest(".pager-dom");if(c&&c._ir){c._ir(Math.max(0,+b.dataset.pg));const w=c.previousElementSibling;if(w&&w.getBoundingClientRect().top<0)w.scrollIntoView({block:"start"})}});
document.addEventListener("change",e=>{const t=e.target;
  if(t.closest?.(".pg-por")){POR_PAG=+t.value||50;try{localStorage.setItem("sl_porPag",POR_PAG)}catch(x){}S.pg={};Object.keys(domPg).forEach(k=>domPg[k]=0);render();document.querySelectorAll("#modalRoot table[data-dom]").forEach(tb=>tb._pag&&tb._pag());return}
  if(t.id==="pkOrd"){S.pkOrd=t.value;S.pg.pkLim=0;render()}});
new MutationObserver(()=>{if(buscaEmSelects._t)return;buscaEmSelects._t=requestAnimationFrame(()=>{buscaEmSelects._t=0;medirKpis();const jn=$("#modalRoot");if(jn)buscaEmSelects(jn);tabelasDom($("#main"));buscaEmTabelas($("#main"));const mr=$("#modalRoot .modal-b");if(mr){tabelasDom(mr);buscaEmTabelas(mr)}const jw=$("#janRoot .modal-b");if(jw)tabelasDom(jw)})}).observe(document.body,{childList:true,subtree:true});
document.addEventListener("keydown",e=>{if(e.key!=="Escape")return;if($("#ovl"))pedirFechar();else if($("#janOvl")&&!$("#lbOvl")&&!$("details.menu-mais[open]"))fecharJan()});
document.addEventListener("mousedown",e=>{if(e.target.id==="janOvl"&&!(e.clientX>e.target.clientWidth))fecharJan()});
/* Fototipo: clicar de novo na opção marcada desmarca (um botão de opção comum não deixa). */
document.addEventListener("click",e=>{const r=e.target;if(!r.matches?.(".foto-opt input[type=radio]"))return;const era=r.dataset.on!=null?r.dataset.on==="1":r.defaultChecked;
  r.form?.querySelectorAll(".foto-opt input[type=radio]").forEach(x=>{if(x.name===r.name)x.dataset.on="0"});if(era){r.checked=false;r.dispatchEvent(new Event("change",{bubbles:true}))}else r.dataset.on="1"});
/* O número do cartão diminui conforme o espaço: o CSS precisa saber quantos caracteres ele tem. */
function medirKpis(){document.querySelectorAll(".kpi b").forEach(b=>{const n=String(b.textContent.trim().length||1);if(b.style.getPropertyValue("--n")!==n)b.style.setProperty("--n",n)})}
let toastT;function toast(m){let t=$(".toast");if(!t){t=document.createElement("div");t.className="toast";t.setAttribute("role","status");document.body.appendChild(t)}t.textContent=m;clearTimeout(toastT);toastT=setTimeout(()=>t.remove(),2600)}
const opt=(v,l,sel)=>`<option value="${esc(v)}" ${sel?"selected":""}>${esc(l)}</option>`;
const fld=(id,label,inner)=>`<div class="field"><label for="${id}">${label}</label>${inner}</div>`;
const needSetup=()=>{if(!S.config.areas.length){toast("Cadastre as áreas em Configurações primeiro");location.hash="config";return true}return false};

/* ----- cliente ----- */
function cliModal(c,pre,aposSalvar){const n=!c;c=c||clone(pre)||{};const r=c.resp||{};const tg=c.tags||{};const en=c.end||{};
  const ori=[...new Set(["",...origens(),c.origem].filter(x=>x!==undefined))];const cps=[...new Set(["",...campanhasMkt(),c.campanha||""])];
  openModal({title:n?"Nova cliente":"Editar cliente",wide:true,
    body:`<div class="cli-top"><div class="foto-box"><span class="avatar lg" id="c_fprev">${safeImg(c.foto)?`<img src="${safeImg(c.foto)}" alt="Foto">`:esc(initials(c.nome||"?"))}</span><label class="btn sm">Foto<input type="file" id="c_foto" accept="image/*" hidden></label><button type="button" class="btn sm ghost" id="c_frm" ${c.foto?"":"hidden"}>Remover</button></div>
      <div style="flex:1;min-width:0"><div class="fgrid">${fld("c_nome","Nome completo *",`<input type="text" id="c_nome" name="nome" required value="${esc(c.nome||"")}">`)}${fld("c_ns","Nome social",`<input type="text" id="c_ns" name="nomeSocial" value="${esc(c.nomeSocial||"")}">`)}</div>
      <div class="fgrid">${fld("c_tel","Celular / WhatsApp",`<input type="tel" id="c_tel" name="tel" value="${esc(c.tel||"")}" placeholder="(61) 98888-7777">`)}${fld("c_tf","Telefone fixo",`<input type="tel" id="c_tf" name="telFixo" value="${esc(c.telFixo||"")}">`)}${fld("c_email","E-mail",`<input type="email" id="c_email" name="email" value="${esc(c.email||"")}">`)}</div></div></div>
      <div class="fgrid">${fld("c_cpf",`<span id="c_cpfl">${c.estrangeiro?"Documento (RNE ou passaporte)":"CPF"}</span>`,`<input type="text" id="c_cpf" name="cpf" value="${esc(c.cpf||"")}">`)}${fld("c_rg","RG",`<input type="text" id="c_rg" name="rg" value="${esc(c.rg||"")}">`)}${fld("c_nasc","Nascimento",`<input type="date" id="c_nasc" name="nasc" value="${esc(c.nasc||"")}">`)}${fld("c_gen","Gênero",`<select id="c_gen" name="genero">${["","Feminino","Masculino","Outro"].map(o=>opt(o,o||"—",(c.genero||"")===o)).join("")}</select>`)}</div>
      <label style="display:flex;gap:8px;align-items:center;margin-top:-4px"><input type="checkbox" name="estrangeiro" ${c.estrangeiro?"checked":""}> Estrangeira (sem CPF)</label>
      <div class="fgrid">${fld("c_origem","Mídia (como conheceu)",`<select id="c_origem" name="origem">${ori.map(o=>opt(o,o||"—",(c.origem||"")===o)).join("")}</select>`)}${fld("c_camp","Campanha",`<select id="c_camp" name="campanha">${cps.map(o=>opt(o,o||"—",(c.campanha||"")===o)).join("")}</select>`)}${fld("c_ind","Indicada por",`<select id="c_ind" name="indicadaPor">${opt("","Ninguém",!c.indicadaPor)}${[...S.clientes].filter(x=>x.id!==c.id&&!x.anonimizadaEm).sort((a,b)=>(a.nome||"").localeCompare(b.nome||"","pt-BR")).map(x=>opt(x.id,x.nome,c.indicadaPor===x.id)).join("")}</select>`)}${fld("c_ig","Instagram",`<input type="text" id="c_ig" name="instagram" value="${esc(c.instagram||"")}" placeholder="@usuario">`)}</div>
      <details class="fsec" ${en.logradouro||en.cep?"open":""}><summary class="sum-h">Endereço</summary><div class="fgrid" style="margin-top:10px">${fld("c_cep","CEP",`<input type="text" id="c_cep" name="end_cep" value="${esc(en.cep||"")}" inputmode="numeric">`)}${fld("c_log","Logradouro",`<input type="text" id="c_log" name="end_logradouro" value="${esc(en.logradouro||"")}">`)}${fld("c_num","Número",`<input type="text" id="c_num" name="end_numero" value="${esc(en.numero||"")}">`)}${fld("c_comp","Complemento",`<input type="text" id="c_comp" name="end_complemento" value="${esc(en.complemento||"")}">`)}</div>
        <div class="fgrid">${fld("c_bai","Bairro",`<input type="text" id="c_bai" name="end_bairro" value="${esc(en.bairro||"")}">`)}${fld("c_cid","Cidade",`<input type="text" id="c_cid" name="end_cidade" value="${esc(en.cidade||"")}">`)}${fld("c_uf","UF",`<input type="text" id="c_uf" name="end_uf" maxlength="2" value="${esc(en.uf||"")}">`)}</div></details>
      <div class="fsec" id="c_respsec"><h3>Representante legal <small style="font-weight:400;color:var(--muted)" id="c_respnote">obrigatório para menor de idade</small></h3>
        <div class="fgrid">${fld("c_rn","Nome",`<input type="text" id="c_rn" name="resp_nome" value="${esc(r.nome||"")}">`)}${fld("c_rc","CPF",`<input type="text" id="c_rc" name="resp_cpf" value="${esc(r.cpf||"")}">`)}${fld("c_rd","Nascimento",`<input type="date" id="c_rd" name="resp_nasc" value="${esc(r.nasc||"")}">`)}</div>
        <div class="fgrid">${fld("c_rt","Telefone",`<input type="tel" id="c_rt" name="resp_tel" value="${esc(r.tel||"")}">`)}${fld("c_re","E-mail",`<input type="email" id="c_re" name="resp_email" value="${esc(r.email||"")}">`)}${fld("c_rp","Parentesco",`<input type="text" id="c_rp" name="resp_parentesco" value="${esc(r.parentesco||"")}" placeholder="Mãe, pai…">`)}</div></div>
      <div class="fsec"><h3>Fototipo (Fitzpatrick) <small style="font-weight:400;color:var(--muted)">clique de novo para desmarcar</small></h3><div class="foto-opts">${FOTOTIPOS.map(f=>`<label class="foto-opt"><input type="radio" name="fototipo" value="${f.v}" ${c.fototipo===f.v?"checked":""}><span><i style="background:${f.c}"></i><span><b>Tipo ${f.v}</b>${esc(f.d)}</span></span></label>`).join("")}</div>
      <p style="margin:8px 0 0;font-size:.82rem;color:var(--muted)">Fototipos IV a VI pedem cautela na fluência e, em geral, equipamento Nd:YAG ou diodo com pulso longo.</p></div>
      <div class="fsec"><h3>Pelo</h3><div class="fgrid">${fld("c_cor","Cor do pelo",`<select id="c_cor" name="corPelo">${["","Preto","Castanho escuro","Castanho claro","Ruivo","Loiro","Branco/grisalho"].map(o=>opt(o,o||"—",c.corPelo===o)).join("")}</select>`)}${fld("c_esp","Espessura",`<select id="c_esp" name="espessura">${["","Grosso","Médio","Fino"].map(o=>opt(o,o||"—",c.espessura===o)).join("")}</select>`)}</div>
      ${["Loiro","Branco/grisalho","Ruivo"].includes(c.corPelo)?`<div class="note warn" style="margin-top:8px">Pelos claros respondem pouco ao laser. Alinhe a expectativa com a cliente.</div>`:""}</div>
      <div class="fsec"><h3>Tags</h3><div class="chips">${TAGS_CLI.map(([k,l,g])=>`<label class="chip"><input type="checkbox" name="tag_${k}" ${tg[k]?"checked":""}><span>${g==="fin"?"💲 ":""}${esc(l)}</span></label>`).join("")}</div></div>
      ${fld("c_obs","Observações",`<textarea id="c_obs" name="obs">${esc(c.obs||"")}</textarea>`)}`,
    onOpen:form=>{let foto=c.foto||"";form._foto=()=>foto;
      const prev=()=>{$("#c_fprev").innerHTML=safeImg(foto)?`<img src="${safeImg(foto)}" alt="Foto">`:esc(initials(form.nome.value||"?"));$("#c_frm").hidden=!foto};
      $("#c_foto").addEventListener("change",async e=>{const f=e.target.files[0];if(!f)return;try{foto=await lerFoto(f);prev()}catch(err){toast("Não foi possível ler a imagem")}});
      $("#c_frm").onclick=()=>{foto="";prev()};
      const upd=()=>{$("#c_cpfl").textContent=form.estrangeiro.checked?"Documento (RNE ou passaporte)":"CPF";const ag=age(form.nasc.value);const menor=ag!=null&&ag<18;$("#c_respsec").classList.toggle("req",menor);$("#c_respnote").textContent=menor?`cliente com ${ag} anos: preencha o representante`:"obrigatório para menor de idade"};
      form.addEventListener("change",upd);upd()},
    onSubmit:async(fd,form)=>{const d={...clone(c)};delete d.id;["nome","nomeSocial","tel","telFixo","cpf","rg","nasc","email","origem","campanha","instagram","genero","corPelo","espessura","obs","indicadaPor"].forEach(k=>d[k]=String(fd.get(k)||"").trim());d.fototipo=fd.get("fototipo")||"";d.estrangeiro=fd.get("estrangeiro")==="on";
      d.end={};["cep","logradouro","numero","complemento","bairro","cidade","uf"].forEach(k=>d.end[k]=String(fd.get("end_"+k)||"").trim());d.end.uf=d.end.uf.toUpperCase();
      d.resp={};["nome","cpf","nasc","tel","email","parentesco"].forEach(k=>d.resp[k]=String(fd.get("resp_"+k)||"").trim());
      d.tags={};TAGS_CLI.forEach(([k])=>{if(fd.get("tag_"+k)==="on")d.tags[k]=true});d.foto=form._foto();
      const ag=age(d.nasc);if(ag!=null&&ag<18&&!d.resp.nome){toast("Cliente menor de idade: preencha o representante legal");return false}
      if(d.cpf&&!d.estrangeiro&&digits(d.cpf).length!==11){toast("CPF deve ter 11 dígitos");return false}
      const dup=S.clientes.find(x=>x.id!==c.id&&((digits(d.cpf).length===11&&digits(x.cpf)===digits(d.cpf))));if(dup){toast(`Já existe cliente com este CPF: ${dup.nome}`);return false}
      if(n)d.criadoEm=today();const id=await save("clientes",n?null:c.id,d);if(!id)return false;toast(n?"Cliente cadastrada":"Cliente atualizada");
      if(n&&aposSalvar&&await aposSalvar(id))return;
      if(n){S.selCli=id;S.cliTab="anamnese";location.hash="clientes";render();setTimeout(()=>{const nc=cli(id)||{id,...d};anamModal(nc)},50)}}})}
function anamModal(c){const an=c.anamnese||{};
  openModal({title:`Anamnese de ${c.nome}`,wide:true,
    body:`<p style="margin:0;color:var(--muted)">Marque o que se aplica. Itens em vermelho impedem a sessão até liberação.</p>
    <div class="checks">${ANAMNESE.map(x=>`<label><input type="checkbox" name="an_${x.k}" ${an[x.k]?"checked":""}><span>${esc(x.l)} ${x.s==="contra"?`<span class="pill contra">contraindica</span>`:""}</span></label>`).join("")}</div>
    <div class="fgrid">${fld("a_med","Medicamentos em uso",`<textarea id="a_med" name="medicamentos">${esc(c.medicamentos||"")}</textarea>`)}${fld("a_obs","Observações clínicas",`<textarea id="a_obs" name="obsAnamnese">${esc(c.obsAnamnese||"")}</textarea>`)}</div>
    <div class="fsec"><h3>Consentimento</h3><div class="fgrid">${fld("a_termo","Termo de consentimento assinado em",`<input type="date" id="a_termo" name="termoData" value="${esc(c.termoData||"")}">`)}
    <div class="field"><span class="flabel">LGPD</span><label style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="lgpdImagem" ${c.lgpdImagem?"checked":""}> Autoriza uso de fotos antes/depois</label></div></div></div>`,
    onSubmit:async fd=>{const a={};ANAMNESE.forEach(x=>a[x.k]=fd.get("an_"+x.k)==="on");
      const ok=await patch("clientes",c.id,{anamnese:a,medicamentos:String(fd.get("medicamentos")||""),obsAnamnese:String(fd.get("obsAnamnese")||""),termoData:fd.get("termoData")||"",lgpdImagem:fd.get("lgpdImagem")==="on",anamneseData:today()});
      if(ok)toast("Anamnese salva");return ok}})}

/* ----- agendamento ----- */
function agModal(ag,preset={}){if(needSetup())return;const n=!ag;ag=ag?clone(ag):{data:preset.date||S.agDate||today(),hora:preset.hora||"09:00",duracao:30,profissionalId:preset.prof||S.agProf||profsAgenda()[0]?.id||"",salaId:preset.sala||S.config.salas[0]?.id||"",areas:[],clienteId:preset.cli||"",pacoteId:preset.pkg||"",status:"agendado",obs:"",tipo:preset.tipo||"sessao"};
  if(n&&preset.pkg){const p=(grupo(S.pacotes,"id").get(preset.pkg)||[]).find(x=>true);if(p){ag.areas=[...(p.areas||[])];ag.duracao=durOf(ag.areas)}}
  if(n&&!preset.pkg&&preset.areas){ag.areas=[...preset.areas];ag.duracao=durOf(ag.areas)}
  const clis=[...S.clientes].sort((a,b)=>(a.nome||"").localeCompare(b.nome||"","pt-BR"));
  const c=cli(ag.clienteId);const wa=!n&&waLink(c,ag);
  const proxD=[...new Set([+S.config.intervaloSessoes||30,45,60])].sort((a,b)=>a-b);
  const left=n?`<button type="button" class="btn" id="agMulti">Agendar vários pacotes</button>`:`<button type="button" class="btn danger" id="agDel">Excluir</button>${ABERTO(ag.status)?`<button type="button" class="btn" id="agCanc">Cancelar horário</button>`:""}${ag.tipo!=="avaliacao"?`<span class="ag-prox">Próxima sessão em ${proxD.map(dd=>`<button type="button" class="btn sm" data-prox="${dd}">${dd} dias</button>`).join("")}</span>`:""}${ag.status==="realizado"&&ag.registro&&ag.tipo!=="avaliacao"?`<button type="button" class="btn ghost" id="agDesf">Desfazer registro</button>`:""}${wa?`<a class="btn" href="${esc(wa)}" target="_blank" rel="noopener">Lembrete WhatsApp</a>`:""}${!n&&ag.tipo!=="avaliacao"&&(ag.status==="agendado"||ag.status==="confirmado")?`<button type="button" class="btn" id="agChegou">Chegou</button>`:""}${!n&&ag.tipo!=="avaliacao"&&ag.status==="compareceu"?`<button type="button" class="btn" id="agIni">Iniciar atendimento</button>`:""}${ag.status!=="realizado"&&ag.status!=="cancelado"?`<button type="button" class="btn" id="agReg">${ag.tipo==="avaliacao"?"Compareceu":"Registrar sessão"}</button>`:""}`;
  openModal({title:n?"Novo agendamento":"Agendamento",wide:true,left,
    body:`<div class="fgrid">${fld("g_cli","Cliente *",`<select id="g_cli" name="clienteId" required><option value="">Selecione…</option>${clis.map(x=>opt(x.id,x.nome+(x.tel?" · "+x.tel:""),x.id===ag.clienteId)).join("")}</select>`)}
      ${fld("g_tipo","Tipo",`<select id="g_tipo" name="tipo">${opt("sessao","Sessão",ag.tipo!=="avaliacao")}${opt("avaliacao","Avaliação gratuita",ag.tipo==="avaliacao")}</select>`)}
      <div class="field" id="g_pkgf"><label for="g_pkg">Pacote</label><select id="g_pkg" name="pacoteSel"></select><input type="hidden" name="pacoteId" value="${esc(ag.pacoteId||"")}"></div></div><div id="g_pkgn"></div>
      <div class="fgrid">${fld("g_data","Data *",`<input type="date" id="g_data" name="data" required value="${esc(ag.data)}">`)}${fld("g_hora","Horário *",`<input type="time" id="g_hora" name="hora" required step="300" value="${esc(ag.hora)}">`)}
      ${fld("g_dur","Duração (min)",`<input type="number" id="g_dur" name="duracao" min="5" step="5" value="${esc(ag.duracao)}">`)}${fld("g_st","Status",`<select id="g_st" name="status">${Object.entries(ST_AG).map(([k,l])=>opt(k,l,ag.status===k)).join("")}</select>`)}</div>
      <div class="fgrid">${fld("g_prof","Profissional",`<select id="g_prof" name="profissionalId"><option value="">—</option>${S.config.profissionais.filter(p=>profsAgenda().includes(p)||p.id===ag.profissionalId).map(p=>opt(p.id,p.nome,p.id===ag.profissionalId)).join("")}</select>`)}
      ${fld("g_sala","Sala / máquina",`<select id="g_sala" name="salaId"><option value="">—</option>${S.config.salas.map(p=>opt(p.id,p.nome+(p.equipamento?" · "+p.equipamento:""),p.id===ag.salaId)).join("")}</select>`)}
      ${fld("g_val","Valor da sessão (R$)",`<input type="number" id="g_val" name="valor" min="0" step="0.01" value="${esc(ag.valor??"")}">`)}</div>
      <div id="g_saldo"></div>${XV?XV.ofertaAg(ag):""}
      <div class="field"><span class="flabel" id="g_areasl">Áreas *</span><div id="g_areasInfo"></div>${areaPick('name="areas"',ag.areas,false,"g_areas")}</div>
      ${fld("g_obs","Observações",`<textarea id="g_obs" name="obs">${esc(ag.obs||"")}</textarea>`)}
      <div class="notes" id="g_warn"></div>`,
    onOpen:form=>{let durTouched=!n;let valTouched=!n&&ag.valor!=null;
      // Quem tem pacote: a sessão sai dele. Um só que serve já vem escolhido; com vários, a pessoa escolhe; avulsa, só de propósito.
      const marcarPkg=(id,comAreas)=>{form.pacoteSel.value=id;form.pacoteId.value=id==="avulsa"?"":id;const p=form.pacoteId.value&&pacote(id);
        if(p&&comAreas){if(!p.vitalicio||comAreas==="todas")form.querySelectorAll('input[name=areas]').forEach(i=>i.checked=(p.areas||[]).includes(i.value));valTouched=false}};
      const fillPkg=trocou=>{const cid=form.clienteId.value;const cur=trocou?"":ag.pacoteId||"";
        const pk=(grupo(S.pacotes,"clienteId").get(cid)||[]).filter(p=>(pacoteAtivo(p)||p.id===cur));
        form.pacoteSel.innerHTML=pk.length?`<option value="">Escolha o pacote…</option>`+pk.map(p=>opt(p.id,`${p.nome} · ${p.vitalicio?"vitalício":Math.max(0,saldo(p)-reservadas(p))+" disponíveis"}`,false)).join("")+`<option value="avulsa">Sessão avulsa (gera cobrança)</option>`:`<option value="avulsa">Sessão avulsa</option>`;
        const marc=new FormData(form).getAll("areas");const serve=pk.length?pacotesQueServem(cid,trocou?[]:marc):[];const aberta=n||ABERTO(ag.status);
        const auto=cur||(!pk.length||(!trocou&&(ag.avulsa||!aberta))?"avulsa":serve.length===1?serve[0].id:"");
        marcarPkg(auto,!cur&&(trocou||!marc.length));
        $("#g_pkgn").innerHTML=!n&&aberta&&!cur&&auto&&auto!=="avulsa"&&!trocou&&ag.tipo!=="avaliacao"?`<div class="note info">Este horário estava sem pacote. O pacote que serve já ficou escolhido: confira e salve.</div>`:""};
      // Sessões disponíveis de cada pacote ativo da cliente (restantes menos as já agendadas).
      const mostrarSaldo=()=>{const cid=form.clienteId.value;const aval=form.tipo.value==="avaliacao";const sel=form.pacoteId.value;
        const pk=(grupo(S.pacotes,"clienteId").get(cid)||[]).filter(p=>pacoteAtivo(p)||p.id===ag.pacoteId).filter(p=>!sel||p.id===sel);
        $("#g_saldo").innerHTML=!cid||aval||!pk.length?"":`<div class="saldo-ag">${pk.map(p=>{const res=reservadas(p)-(ag.id&&ag.pacoteId===p.id&&ABERTO(ag.status)?1:0);
          if(p.vitalicio)return `<div><b>${esc(p.nome)}</b><span>Vitalício · ${realizadas(p)} feitas${res?` · ${res} agendada${res===1?"":"s"}`:""}</span></div>`;
          const disp=Math.max(0,saldo(p)-res);return `<div class="${disp?"":"zero"}"><b>${esc(p.nome)}</b><span><b>${disp}</b> ${disp===1?"sessão disponível":"sessões disponíveis"} para agendar · ${realizadas(p)} de ${totalSes(p)} feitas${res?` · ${res} já agendada${res===1?"":"s"}`:""}</span></div>`}).join("")}</div>`};
      // Mostra só as áreas contratadas (vitalícia: todas do gênero dela). As já marcadas sempre aparecem.
      let todasAreas=false;
      const filtrarAreas=()=>{const aval=form.tipo.value==="avaliacao";const cid=form.clienteId.value;const c=cli(cid);const vit=c&&temVitalicio(cid);
        const lib=todasAreas?null:aval?(c?new Set(S.config.areas.filter(a=>areaDoGenero(a,c)).map(a=>a.id)):null):areasLiberadas(cid,form.pacoteId.value);
        let vis=0;form.querySelectorAll("#g_areas .apick-list label").forEach(l=>{const i=l.querySelector("input");const ok=!lib||lib.has(i.value)||i.checked;l.classList.toggle("fora",!ok);if(ok)vis++});
        const podeTodas=papelReal()==="admin"||papel()==="gerente";
        $("#g_areasInfo").innerHTML=!c||aval&&!todasAreas?"":todasAreas?`<div class="note warn">Mostrando todas as áreas do catálogo. <button type="button" class="btn sm ghost" id="g_soContr">Mostrar só as contratadas</button></div>`
          :vit?`<p class="muted" style="margin:0 0 6px;font-size:.85rem">Cliente vitalícia: todas as áreas${["Feminino","Masculino"].includes(c.genero)?` do gênero ${c.genero.toLowerCase()}`:""}.</p>`
          :!lib.size?`<div class="note warn">Esta cliente não tem pacote ativo com áreas contratadas. Faça a venda antes de agendar a sessão.${podeTodas?` <button type="button" class="btn sm ghost" id="g_todas">Mostrar todas</button>`:""}</div>`
          :`<p class="muted" style="margin:0 0 6px;font-size:.85rem">Só as áreas ${form.pacoteId.value?"deste pacote":"contratadas pela cliente"}.${podeTodas?` <button type="button" class="btn sm ghost" id="g_todas">Mostrar todas</button>`:""}</p>`;
        const bt=$("#g_todas");if(bt)bt.onclick=()=>{todasAreas=true;filtrarAreas()};const bs=$("#g_soContr");if(bs)bs.onclick=()=>{todasAreas=false;filtrarAreas()}};
      const recalc=()=>{filtrarAreas();mostrarSaldo();const fd=new FormData(form);const areas=fd.getAll("areas");const aval=fd.get("tipo")==="avaliacao";
        $("#g_pkgf").hidden=aval;$("#g_areasl").textContent=aval?"Áreas de interesse":"Áreas *";if(aval)form.pacoteId.value="";
        if(!durTouched&&areas.length&&!aval)form.duracao.value=durOf(areas);
        if(!valTouched)form.valor.value=aval||fd.get("pacoteId")?"":(areas.length?priceOf(areas):"");
        form.valor.disabled=aval||!!fd.get("pacoteId");
        const tmp={id:ag.id,data:fd.get("data"),hora:fd.get("hora"),duracao:+fd.get("duracao")||30,profissionalId:fd.get("profissionalId"),salaId:fd.get("salaId")};
        const w=[];const cf=fd.get("hora")&&fd.get("data")?conflitos(tmp):[];
        cf.forEach(o=>w.push(`<div class="note bad">Conflito às ${esc(o.hora)} com ${esc(cli(o.clienteId)?.nome||"outra cliente")} (${o.profissionalId===tmp.profissionalId?"mesma profissional":"mesma sala"}).</div>`));
        avisosHorario(fd.get("data"),fd.get("hora"),+fd.get("duracao")||30,fd.get("profissionalId")).forEach(t=>w.push(`<div class="note warn">${esc(t)}</div>`));
        {const pp=prof(fd.get("profissionalId"));if(pp?.soAvaliacao&&fd.get("tipo")!=="avaliacao")w.push(`<div class="note warn">A agenda ${esc(pp.nome)} é só para avaliações.</div>`)}
        const cc=cli(fd.get("clienteId"));if(cc?.tags?.bloqueada)w.push(`<div class="note bad">Cliente bloqueada no financeiro. Confira antes de agendar.</div>`);tagsAlerta(cc).filter(k=>k!=="bloqueada"&&!(k==="susp"&&pacoteSuspenso(fd.get("pacoteId")))).forEach(k=>w.push(`<div class="note ${TAG_ICONE[k][2]==="bad"?"bad":TAG_ICONE[k][2]==="warn"?"warn":"info"}">${esc(TAG_ICONE[k][1])}${k==="inad"?": há cobrança vencida":""}.</div>`));(pode("anamnese")?alertas(cc):alertas(cc).filter(x=>x.s==="contra").map(()=>({s:"contra",l:"Cliente com contraindicação registrada. Confirme com a aplicadora."})).slice(0,1)).forEach(x=>w.push(`<div class="note ${x.s==="contra"?"bad":"warn"}">${esc(x.l)}</div>`));
        {const su=pacoteSuspenso(fd.get("pacoteId"));if(su)w.unshift(`<div class="note bad">Contrato suspenso: ${su.qtd} parcelas do cartão recorrente vencidas (${BRL(su.valor)}). Sessões deste pacote só com exceção da administração ou da gerência.</div>`)}
        if(cc&&!cc.fototipo)w.push(`<div class="note warn">Fototipo não avaliado.</div>`);
        if(cc){const last=(grupo(S.ags,"clienteId").get(cc.id)||[]).filter(a=>a.status==="realizado"&&a.id!==ag.id&&a.data<fd.get("data")).sort(byHora).pop();
          if(last){const dias=Math.round((parseYmd(fd.get("data"))-parseYmd(last.data))/864e5);if(dias<28)w.push(`<div class="note warn">Última sessão foi há ${dias} dias (${fmtDate(last.data)}). O intervalo usual é de 30 a 45 dias.</div>`);else w.push(`<div class="note info">Última sessão: ${fmtDate(last.data)}, há ${dias} dias.</div>`)}}
        $("#g_warn").innerHTML=w.join("")};
      fillPkg();recalc();
      form.addEventListener("input",e=>{if(e.target.name==="duracao")durTouched=true;if(e.target.name==="valor")valTouched=true});
      form.addEventListener("change",e=>{if(e.target.name==="clienteId"){fillPkg(true);if(n){const lib=areasLiberadas(form.clienteId.value,"");if(lib)form.querySelectorAll('input[name=areas]').forEach(i=>{if(!lib.has(i.value))i.checked=false})}}
        if(e.target.name==="pacoteSel"){marcarPkg(form.pacoteSel.value,"todas");$("#g_pkgn").innerHTML=""}
        if(e.target.name==="tipo"&&form.tipo.value!=="avaliacao")fillPkg(true);
        if(e.target.name==="areas")durTouched=durTouched&&!n?durTouched:false;recalc()});
      const delB=$("#agDel");if(delB)delB.onclick=()=>{closeModal();cancAgModal(ag,"excluir")};
      const cnB=$("#agCanc");if(cnB)cnB.onclick=()=>{closeModal();cancAgModal(ag,"cancelar")};
      const dfB=$("#agDesf");if(dfB)dfB.onclick=async()=>{if(!dfB.dataset.sure){dfB.dataset.sure="1";dfB.textContent="Confirmar: apagar os parâmetros";return}
        if(await patch("agendamentos",ag.id,{status:"andamento",registro:null})){for(const m of S.movs.filter(m=>m.agendamentoId===ag.id))await del("movEstoque",m.id);toast("Registro desfeito. A sessão voltou para Em andamento.");closeModal()}};
      document.querySelectorAll("[data-prox]").forEach(b=>b.onclick=()=>{const dd=+b.dataset.prox;const pk=ag.pacoteId&&(grupo(S.pacotes,"id").get(ag.pacoteId)||[])[0];closeModal();agModal(null,{cli:ag.clienteId,date:addDays(ag.data,dd),hora:ag.hora,prof:ag.profissionalId,sala:ag.salaId,pkg:pk&&saldo(pk)-reservadas(pk)>0?pk.id:"",areas:ag.areas})});
      const chB=$("#agChegou");if(chB)chB.onclick=async()=>{if(await patch("agendamentos",ag.id,{status:"compareceu",chegouEm:new Date().toISOString()})){toast("Chegada registrada");closeModal()}};
      const inB=$("#agIni");if(inB)inB.onclick=async()=>{if(await patch("agendamentos",ag.id,{status:"andamento",inicioEm:new Date().toISOString()})){toast("Atendimento iniciado");closeModal()}};
      const mB=$("#agMulti");if(mB)mB.onclick=()=>{const fd=new FormData(form);closeModal();multiAgModal({cli:fd.get("clienteId"),date:fd.get("data"),hora:fd.get("hora"),prof:fd.get("profissionalId"),sala:fd.get("salaId")})};
      const regB=$("#agReg");if(regB)regB.onclick=()=>{const cur=(grupo(S.ags,"id").get(ag.id)||[]).find(x=>true);closeModal();if(!cur)return;if(cur.tipo==="avaliacao")A.compareceu({id:cur.id});else registroModal(cur)}},
    onSubmit:async fd=>{const areas=fd.getAll("areas");const tipo=fd.get("tipo")||"sessao";if(!areas.length&&tipo!=="avaliacao"){toast("Escolha pelo menos uma área");return false}
      const d={...ag};delete d.id;{const at=ag.id&&grupo(S.ags,"id").get(ag.id)?.[0];if(at?.oferta)d.oferta=at.oferta}Object.assign(d,{tipo,clienteId:fd.get("clienteId"),pacoteId:fd.get("pacoteId")||"",data:fd.get("data"),hora:fd.get("hora"),duracao:+fd.get("duracao")||30,status:fd.get("status"),profissionalId:fd.get("profissionalId")||"",salaId:fd.get("salaId")||"",areas,obs:String(fd.get("obs")||"")});
      if(tipo==="avaliacao")d.pacoteId="";
      delete d.avulsa;if(tipo!=="avaliacao"&&!d.pacoteId&&ABERTO(d.status)&&temPacoteAtivo(d.clienteId)){
        if(fd.get("pacoteSel")!=="avulsa"){$("#g_pkg").focus();toast("Escolha o pacote desta sessão, ou marque Sessão avulsa");return false}
        d.avulsa=true}else if(ag.avulsa&&!d.pacoteId&&tipo!=="avaliacao")d.avulsa=true;
      d.valor=tipo==="avaliacao"||d.pacoteId?null:(fd.get("valor")===null||fd.get("valor")===""?priceOf(areas):+fd.get("valor"));
      // Pacote sem sessão disponível (todas feitas ou já agendadas): não agenda. Administração e gerência liberam com um segundo clique.
      if(d.pacoteId&&tipo!=="avaliacao"&&(n||d.pacoteId!==ag.pacoteId)&&ABERTO(d.status)){const p=(grupo(S.pacotes,"id").get(d.pacoteId)||[]).find(x=>true);
        if(p&&!p.vitalicio&&saldo(p)-reservadas(p)<=0){const pode=papelReal()==="admin"||papel()==="gerente";
          if(!pode){$("#g_warn").insertAdjacentHTML("afterbegin",`<div class="note bad">Este pacote não tem mais sessões disponíveis: todas já foram feitas ou estão agendadas. Faça a renovação (Nova venda) ou peça à gerência.</div>`);toast("Pacote sem sessões disponíveis");return false}
          if(!S._liberaPkg||S._liberaPkg!==d.pacoteId){S._liberaPkg=d.pacoteId;$("#g_warn").insertAdjacentHTML("afterbegin",`<div class="note bad">Este pacote não tem mais sessões disponíveis. Clique em Salvar de novo para agendar mesmo assim (exceção da gerência).</div>`);return false}
          S._liberaPkg="";d.excecaoSaldo=euMembro()?.nome||(papelReal()==="admin"?"Administração":"Gerência")}}
      // Contrato suspenso por inadimplência no recorrente (cláusula 11.3): só administração e gerência liberam, com um segundo clique.
      if(d.pacoteId&&tipo!=="avaliacao"&&(n||d.pacoteId!==ag.pacoteId)&&ABERTO(d.status)){const su=pacoteSuspenso(d.pacoteId);
        if(su){const pode=papelReal()==="admin"||papel()==="gerente";
          if(!pode){$("#g_warn").insertAdjacentHTML("afterbegin",`<div class="note bad">Contrato suspenso por inadimplência (${su.qtd} parcelas do cartão recorrente vencidas). Para agendar, a cliente precisa regularizar ou a gerência liberar.</div>`);toast("Contrato suspenso por inadimplência");return false}
          if(S._liberaInad!==d.pacoteId){S._liberaInad=d.pacoteId;$("#g_warn").insertAdjacentHTML("afterbegin",`<div class="note bad">Contrato suspenso por inadimplência. Clique em Salvar de novo para agendar mesmo assim (a exceção fica registrada).</div>`);return false}
          S._liberaInad="";d.excecaoInad=euMembro()?.nome||(papelReal()==="admin"?"Administração":"Gerência")}}
      if(n){d.criadoEm=new Date().toISOString();d.agendadoPor=euMembro()?.id||"";d.agendadoPorNome=euMembro()?.nome||(papelReal()==="admin"?"Administração":"")}
      const vaiCancelar=!n&&d.status==="cancelado"&&ag.status!=="cancelado";if(vaiCancelar)d.status=ag.status;
      const id=await save("agendamentos",n?null:ag.id,d);if(id&&vaiCancelar){setTimeout(()=>cancAgModal({...d,id:ag.id},"cancelar"),60);return}if(!id)return false;toast(n?(tipo==="avaliacao"?"Avaliação agendada":"Sessão agendada"):"Agendamento salvo");
      if(!n&&(d.status==="cancelado"||d.status==="faltou")&&ABERTO(ag.status))avisarEspera(d);
      if(tipo==="avaliacao"){const et={agendado:"agendado",confirmado:"confirmado",compareceu:"compareceu",andamento:"compareceu",realizado:"compareceu"}[d.status];if(et)await syncLead(d.clienteId,et,`Avaliação ${ST_AG[d.status].toLowerCase()} para ${fmtDate(d.data)} ${d.hora}`);return}
      if(d.status==="realizado"&&ag.status!=="realizado"&&!d.registro){setTimeout(()=>{const cur=(grupo(S.ags,"id").get(id)||[]).find(x=>true)||{id,...d};registroModal(cur)},60)}}})}
const durOf=areas=>Math.max(15,areas.reduce((s,i)=>s+(Number(area(i)?.duracao)||15),0));
const priceOf=areas=>areas.reduce((s,i)=>s+(Number(area(i)?.preco)||0),0);

/* Área de assinatura com o dedo ou o mouse. Devolve drawn() para saber se a pessoa assinou. */
function sigPad(cvSel,clrSel){const cv=$(cvSel);if(!cv)return{drawn:()=>false};const ctx=cv.getContext("2d");ctx.lineWidth=2.4;ctx.lineCap="round";ctx.strokeStyle="#111";let drawing=false,drawn=false;
  const pos=e=>{const r=cv.getBoundingClientRect();return[(e.clientX-r.left)*cv.width/r.width,(e.clientY-r.top)*cv.height/r.height]};
  cv.addEventListener("pointerdown",e=>{drawing=true;drawn=true;cv.setPointerCapture(e.pointerId);const[x,y]=pos(e);ctx.beginPath();ctx.moveTo(x,y)});
  cv.addEventListener("pointermove",e=>{if(!drawing)return;const[x,y]=pos(e);ctx.lineTo(x,y);ctx.stroke()});
  ["pointerup","pointercancel","pointerleave"].forEach(ev=>cv.addEventListener(ev,()=>drawing=false));
  const b=$(clrSel);if(b)b.onclick=()=>{ctx.clearRect(0,0,cv.width,cv.height);drawn=false};return{drawn:()=>drawn}}
function registroModal(ag){const c=cli(ag.clienteId);const r=ag.registro||{};
  const lastFor=aid=>{const prev=(grupo(S.ags,"clienteId").get(ag.clienteId)||[]).filter(a=>a.id!==ag.id&&a.status==="realizado"&&a.registro).sort(byHora).reverse();for(const p of prev){const x=(p.registro.params||[]).find(y=>y.areaId===aid);if(x)return x}return null};
  const al=alertas(c).filter(x=>x.s==="contra");
  const rows=(ag.areas||[]).map(aid=>{const cur=(r.params||[]).find(p=>p.areaId===aid)||lastFor(aid)||{};
    const nomeA=esc(area(aid)?.nome||"Área");const sel=(k,arr,def,lab)=>`<label class="pf"><span>${lab}</span><select name="${k}_${esc(aid)}" aria-label="${lab} · ${nomeA}"><option value="">—</option>${arr.map(o=>opt(o,o,(cur[k]||def)===o)).join("")}</select></label>`;
    return `<tr><td><b>${nomeA}</b></td>${["fluencia","pulso","spot","freq","disparos"].map(k=>`<td><input type="text" inputmode="decimal" name="${k}_${esc(aid)}" value="${esc(cur[k]||"")}" style="width:78px" aria-label="${k} · ${nomeA}"></td>`).join("")}</tr>
      <tr class="params-sub"><td></td><td colspan="5"><div class="pf-row">${sel("fototipo",FOTOTIPOS.map(f=>f.v),c?.fototipo||"","Fototipo da área")}${sel("sensib",SENSIB,"","Sensibilidade")}${sel("tecnica",TECNICAS,"","Técnica")}${sel("aspecto",ASPECTOS,"Íntegra","Aspecto da região")}</div></td></tr>`}).join("");
  const eq=sala(ag.salaId)?.equipamento||"";
  // Sessão sem pacote de quem tem pacote: pergunta de qual descontar antes de concluir (não vira cobrança por engano).
  const temCob=(grupo(S.pags,"agendamentoId").get(ag.id)||[]).length>0;const perguntaPkg=ag.status!=="realizado"&&!temCob&&semPacoteAg(ag);
  const serveR=perguntaPkg?pacotesQueServem(ag.clienteId,ag.areas||[]):[];const vaiCobrar=!ag.pacoteId&&!temCob;const valAv=ag.valor??priceOf(ag.areas||[]);
  openModal({title:`Registrar sessão · ${c?.nome||""}`,wide:true,submit:"Concluir sessão",
    body:`${al.length?`<div class="note bad">Atenção: ${esc(al.map(x=>x.l).join("; "))}.</div>`:""}
    <p style="margin:0;color:var(--muted)">${fmtDate(ag.data)} às ${esc(ag.hora)} · ${esc(prof(ag.profissionalId)?.nome||"")} · Fototipo ${esc(c?.fototipo||"não avaliado")}. Parâmetros preenchidos com os da última sessão, quando houver.</p>
    <div style="overflow-x:auto"><table class="params"><thead><tr><th>Área</th><th>Fluência J/cm²</th><th>Pulso ms</th><th>Spot mm</th><th>Freq. Hz</th><th>Disparos</th></tr></thead><tbody>${rows}</tbody></table></div>
    <div class="fgrid">${fld("r_eq","Equipamento / ponteira",`<input type="text" id="r_eq" name="equipamento" value="${esc(r.equipamento||eq)}">`)}${fld("r_res","Resfriamento",`<select id="r_res" name="resfriamento">${["","Contato (safira)","Ar frio","Gel resfriado","Criogênio"].map(o=>opt(o,o||"—",r.resfriamento===o)).join("")}</select>`)}
    ${fld("r_rea","Reação imediata",`<select id="r_rea" name="reacao">${REACOES.map(o=>opt(o,o,(r.reacao||"Nenhuma")===o)).join("")}</select>`)}</div>
    ${ag.status!=="realizado"&&S.produtos.some(p=>p.ativo!==false)?(()=>{const ps=S.produtos.filter(p=>p.ativo!==false);const pad=ps.filter(p=>+p.consumoSessao>0),out=ps.filter(p=>!(+p.consumoSessao>0));const inp=p=>fld("ri_"+p.id,`${esc(p.nome)} (${esc(p.unidade||"un")})`,`<input type="number" id="ri_${esc(p.id)}" name="ins_${esc(p.id)}" min="0" step="0.5" value="${+p.consumoSessao>0?esc(p.consumoSessao):""}">`);
      return `<div class="fsec"><h3>Insumos usados</h3>${pad.length?`<div class="fgrid">${pad.map(inp).join("")}</div>`:""}${out.length?`<details style="margin-top:6px"><summary style="cursor:pointer;color:var(--muted)">Outros produtos</summary><div class="fgrid" style="margin-top:8px">${out.map(inp).join("")}</div></details>`:""}<p style="margin:6px 0 0;color:var(--muted);font-size:.82rem">As quantidades saem do estoque ao concluir a sessão.</p></div>`})():""}
    ${fld("r_obs","Observações da sessão (evolução)",`<textarea id="r_obs" name="obs" placeholder="Ex.: cliente relatou dor 4/10; reduzir fluência na virilha">${esc(r.obs||"")}</textarea>`)}
    <div class="field"><span class="flabel">Assinatura da cliente${r.assinadaEm?` <small style="color:var(--muted)">(já assinou em ${esc(new Date(r.assinadaEm).toLocaleString("pt-BR"))}; assinar de novo substitui)</small>`:" (opcional)"}</span><canvas class="sig sig-sm" id="r_sig" width="600" height="140" aria-label="Área de assinatura da cliente"></canvas><div class="row"><button type="button" class="btn sm ghost" id="r_sigClr">Limpar assinatura</button><small style="color:var(--muted)">A cliente confirma que a sessão foi feita com estes parâmetros.</small></div></div>
    ${perguntaPkg?`<div class="note warn">Esta sessão está sem pacote, e a cliente tem pacote ativo.</div>${fld("r_pkg","Descontar de qual pacote? *",`<select id="r_pkg" name="pacoteSel" required><option value="">Escolha…</option>${(grupo(S.pacotes,"clienteId").get(ag.clienteId)||[]).filter(pacoteAtivo).map(p=>opt(p.id,`${p.nome} · ${p.vitalicio?"vitalício":saldo(p)+" restantes"}`,serveR.length===1&&serveR[0].id===p.id)).join("")}<option value="avulsa">Nenhum: é sessão avulsa (gera cobrança${+valAv>0?" de "+BRL(valAv):""})</option></select>`)}`
      :vaiCobrar&&+valAv>0?`<div class="note info">Sessão avulsa: ${podeCobrar()?`uma cobrança de ${BRL(valAv)} será criada em Contas a receber.`:`a recepção lança a cobrança de ${BRL(valAv)}. Ela já aparece para a recepção em Vendas, Pendências.`}</div>`:""}
    ${ag.pacoteId?(()=>{const p=(grupo(S.pacotes,"id").get(ag.pacoteId)||[]).find(x=>true);return p?`<div class="note info">Esta sessão será descontada do pacote “${esc(p.nome)}” (${p.vitalicio?"vitalício, sessões ilimitadas":(saldo(p)-(ag.status==="realizado"?0:1))+" restantes"} depois).</div>`:""})():""}`,
    onOpen:form=>{form._sig=sigPad("#r_sig","#r_sigClr")},
    onSubmit:async(fd,form)=>{const params=(ag.areas||[]).map(aid=>{const g=k=>String(fd.get(k+"_"+aid)||"").trim();return{areaId:aid,fluencia:g("fluencia"),pulso:g("pulso"),spot:g("spot"),freq:g("freq"),disparos:g("disparos"),fototipo:g("fototipo"),sensib:g("sensib"),tecnica:g("tecnica"),aspecto:g("aspecto")}});
      const reg={params,equipamento:fd.get("equipamento")||"",resfriamento:fd.get("resfriamento")||"",reacao:fd.get("reacao")||"",obs:String(fd.get("obs")||""),em:new Date().toISOString(),por:euMembro()?.nome||S.me?.nome||""};
      if(r.assinadaEm)reg.assinadaEm=r.assinadaEm;
      if(form._sig.drawn()){try{await SL.api("POST","/api/assinaturas",{agendamentoId:ag.id,imagem:$("#r_sig").toDataURL("image/png")});reg.assinadaEm=new Date().toISOString()}catch(e){toast(e.userMessage||"A assinatura não foi salva. Tente de novo.");return false}}
      const esc0=perguntaPkg?fd.get("pacoteSel"):"";const pkR=esc0&&esc0!=="avulsa"?esc0:"";
      const ok=await patch("agendamentos",ag.id,{status:"realizado",registro:reg,...(pkR?{pacoteId:pkR,valor:null}:esc0==="avulsa"?{avulsa:true}:{})});if(!ok)return false;
      if(vaiCobrar&&!pkR&&+valAv>0&&podeCobrar())await save("pagamentos",null,cobrancaAvulsa(ag));
      if(ag.status!=="realizado")for(const p of S.produtos.filter(p=>p.ativo!==false)){const q=+fd.get("ins_"+p.id)||0;if(q>0)await save("movEstoque",null,{produtoId:p.id,tipo:"saida",qtd:-q,data:ag.data,obs:`Sessão de ${c?.nome||"cliente"}`,agendamentoId:ag.id,custo:0,por:euMembro()?.nome||"",criadoEm:new Date().toISOString()})}
      toast("Sessão registrada")}})}

/* ----- pacote ----- */
function vendaModal(preCli,pre={}){if(needSetup())return;const clis=[...S.clientes].sort((a,b)=>(a.nome||"").localeCompare(b.nome||"","pt-BR"));const eu=euMembro()?.id||"";
  const vends=equipeVendas();const mods=S.config.pacotesModelo||[];
  let items=[pre.areas?{mod:pre.modeloId?"m:"+pre.modeloId:"p",vit:!!mods.find(m=>m.id===pre.modeloId)?.vitalicio,areas:[...pre.areas],sessoes:pre.sessoes||1,valor:pre.valor??"",vend:pre.vendedorId||eu,touched:false,orc:pre.orcamentoId?{v:pre.valor,p:pre.valorPrazo}:null,ja:0}:{mod:mods[0]?"m:"+mods[0].id:"p",vit:!!mods[0]?.vitalicio,areas:[],sessoes:mods[0]?.sessoes||10,valor:"",vend:eu,touched:false,ja:0}];
  const modOf=it=>it.mod.startsWith("m:")?mods.find(m=>m.id===it.mod.slice(2)):null;
  let tab2=false;const temTab2=mods.some(m=>m.precoVista2!==""&&m.precoVista2!=null)||S.config.areas.some(a=>a.preco2!=null);
  const tabela=(it,pc)=>{if(it.orc)return+(pc>1&&it.orc.p?it.orc.p:it.orc.v)||0;const m=modOf(it);if(m){if(tab2&&m.precoVista2!==""&&m.precoVista2!=null)return+(pc>1&&m.precoPrazo2?m.precoPrazo2:m.precoVista2)||0;return+(pc>1&&m.precoPrazo?m.precoPrazo:m.precoVista)||0}
    return Math.round((tab2?it.areas.reduce((s,i)=>{const a=area(i);return s+(+(a?.preco2??a?.preco)||0)},0):priceOf(it.areas))*(+it.sessoes||0)*100)/100};
  const setMod=it=>{const m=modOf(it);it.vit=!!m?.vitalicio;if(m){it.areas=[...(m.areas||[])];it.sessoes=m.sessoes||1}else if(it.mod.startsWith("a:")){it.areas=[it.mod.slice(2)];it.sessoes=1}it.touched=false;it.orc=null};
  openModal({title:"Nova venda",wide:true,submit:"Registrar venda",
    body:`<div class="fgrid">${fld("v_cli","Cliente *",`<select id="v_cli" name="clienteId" required><option value="">Selecione…</option>${clis.map(x=>opt(x.id,x.nome,x.id===preCli)).join("")}</select>`)}${fld("v_tipo","Tipo de venda",`<select id="v_tipo" name="tipoVenda">${Object.entries(TIPO_VENDA).map(([k,l])=>opt(k,l,k==="nova")).join("")}</select>`)}${fld("v_data","Data da venda",`<input type="date" id="v_data" name="data" value="${esc(today())}">`)}</div>
      ${pre.orcamentoId?`<div class="note info">Venda a partir do orçamento aceito. Confira os itens e a cobrança.</div>`:""}<div id="v_hint"></div>
      ${temTab2?`<div class="row" style="gap:8px;margin:4px 0"><label for="v_tab" style="font-weight:600">Tabela de preço</label><select id="v_tab" name="tabelaPreco" style="max-width:220px">${opt("1","Tabela 1 (normal)",true)}${opt("2","Tabela 2",false)}</select></div>`:""}
      <div class="fsec"><h3>Itens da venda</h3><div id="vi_list"></div><button type="button" class="btn sm" id="vi_add">Adicionar item</button></div>
      <div class="fsec"><h3>Cobrança</h3><div class="fgrid">${fld("v_dg","Desconto geral (R$)",`<input type="number" id="v_dg" name="descGeral" min="0" step="0.01" value="0">`)}<div class="field" id="v_crw" hidden><label for="v_cr">Usar crédito (saldo <span id="v_crs"></span>)</label><input type="number" id="v_cr" name="credito" min="0" step="0.01" value="0"></div>${fld("k_canal","Canal de pagamento *",`<select id="k_canal" name="canal">${Object.entries(CANAIS).map(([k,l])=>opt(k,l,k===(mpOn()?"mercadopago":"clinica"))).join("")}</select>`)}${fld("k_forma","Forma",`<select id="k_forma" name="forma">${Object.entries(FORMAS).map(([k,l])=>opt(k,l,k==="pix")).join("")}</select>`)}${fld("k_parc","Parcelas",`<select id="k_parc" name="parcelas">${[1,2,3,4,5,6,8,10,12].map(i=>opt(i,i+"x",i===1)).join("")}</select>`)}${fld("k_v1","1º vencimento",`<input type="date" id="k_v1" name="primeiroVenc" value="${esc(today())}">`)}</div>
        <div class="fgrid">${fld("k_vld","Validade dos pacotes",`<input type="date" id="k_vld" name="validade" value="${esc(addMonths(today(),18))}">`)}</div><p id="k_sum" class="v-sum"></p><div id="k_canal_info"></div></div>
      ${fld("v_obs","Observações",`<textarea id="v_obs" name="obs" style="min-height:60px"></textarea>`)}`,
    onOpen:form=>{const pc=()=>+form.parcelas.value||1;const migr=()=>form.tipoVenda.value==="migracao";
      const row=(it,i)=>{const t=tabela(it,pc());if(!it.touched)it.valor=t;const dsc=Math.round((t-(+it.valor||0))*100)/100;
        return `<div class="vi-row" data-i="${i}"><div class="vi-main"><select data-f="mod" aria-label="Item">${mods.length?`<optgroup label="Pacotes da tabela">${mods.map(m=>opt("m:"+m.id,`${m.nome} · ${m.vitalicio?"vitalício":m.sessoes+"x"}`,it.mod==="m:"+m.id)).join("")}</optgroup>`:""}<optgroup label="Sessão avulsa">${S.config.areas.map(a=>opt("a:"+a.id,`${a.nome} (avulsa)`,it.mod==="a:"+a.id)).join("")}</optgroup><option value="p" ${it.mod==="p"?"selected":""}>Personalizado (escolher áreas)</option></select>
          <label class="vi-f"><span>Sessões</span><input type="number" data-f="sessoes" min="1" value="${esc(it.sessoes)}" ${it.mod.startsWith("m:")||it.vit?"readonly":""}></label><label class="vi-f"><span>Valor R$</span><input type="number" data-f="valor" min="0" step="0.01" value="${esc((+it.valor||0).toFixed(2))}"></label>
          <label class="vi-f"><span>Vendedora</span><select data-f="vend"><option value="">—</option>${vends.map(x=>opt(x.id,x.nome,x.id===it.vend)).join("")}</select></label>${migr()?`<label class="vi-f"><span>Já feitas</span><input type="number" data-f="ja" min="0" value="${esc(it.ja||0)}"></label>`:""}
          ${it.mod.startsWith("a:")?"":`<label class="vi-vit" title="Sessões ilimitadas nestas áreas, sem validade"><input type="checkbox" data-f="vit" ${it.vit?"checked":""}> Vitalício</label>`}
          <button type="button" class="btn sm ghost" data-rm="${i}" aria-label="Remover item" ${items.length<2?"disabled":""}>Remover</button></div>
          ${it.mod==="p"?`<div style="margin-top:6px">${areaPick('data-f="area"',it.areas,true)}</div>`:""}
          <small class="vi-meta">${it.vit?"<b>Vitalício: sessões ilimitadas, sem validade</b> · ":""}${it.areas.length?esc(areasTxt(it.areas)):"Escolha as áreas"} · tabela ${BRL(t)}${dsc>0.004?` · <b>desconto ${BRL(dsc)} (${Math.round(dsc/(t||1)*100)}%)</b>`:dsc<-0.004?` · acima da tabela`:""}</small></div>`};
      const draw=()=>{$("#vi_list").innerHTML=items.map(row).join("");sum()};
      const sum=()=>{const sub=items.reduce((s,it)=>s+(+it.valor||0),0);const dg0=Math.min(sub,+form.descGeral.value||0);const cr=Math.max(0,Math.min(saldoCredito(form.clienteId.value),sub-dg0,+form.credito.value||0));const dg=dg0+cr;const tot=Math.round((sub-dg)*100)/100;const n=pc();
        $("#k_sum").innerHTML=`Subtotal ${BRL(sub)}${dg0?` · desconto ${BRL(dg0)}`:""}${cr?` · crédito ${BRL(cr)}`:""} · <b>Total ${BRL(tot)}</b> · ${n}x de ${BRL(tot/n)} no ${esc(FORMAS[form.forma.value])}`;form._tot=tot;form._sub=sub};
      const hint=()=>{const id=form.clienteId.value;const sdc=saldoCredito(id);$("#v_crw").hidden=!sdc;$("#v_crs").textContent=BRL(sdc);if(!sdc)form.credito.value=0;sum();const ant=(grupo(S.pacotes,"clienteId").get(id)||[]).filter(p=>p.status!=="cancelado");$("#v_hint").innerHTML=ant.length?`<div class="note info">Esta cliente já comprou ${ant.length} pacote${ant.length>1?"s":""}. Se for continuidade, use o tipo Renovação.</div>`:"";if(ant.length&&form.tipoVenda.value==="nova"&&!form._tipoTouched)form.tipoVenda.value="renovacao";else if(!ant.length&&!form._tipoTouched)form.tipoVenda.value="nova"};
      $("#vi_list").addEventListener("input",e=>{const r=e.target.closest(".vi-row");if(!r)return;const it=items[+r.dataset.i];const f=e.target.dataset.f;
        if(f==="valor"){it.valor=e.target.value;it.touched=true;const t=tabela(it,pc());const dsc=t-(+it.valor||0);r.querySelector(".vi-meta").innerHTML=`${it.areas.length?esc(areasTxt(it.areas)):"Escolha as áreas"} · tabela ${BRL(t)}${dsc>0.004?` · <b>desconto ${BRL(dsc)} (${Math.round(dsc/(t||1)*100)}%)</b>`:""}`;sum()}
        else if(f==="sessoes"){it.sessoes=+e.target.value||1;if(!it.touched){it.valor=tabela(it,pc());r.querySelector('[data-f=valor]').value=(+it.valor).toFixed(2)}sum()}
        else if(f==="ja"){it.ja=+e.target.value||0}});
      $("#vi_list").addEventListener("change",e=>{const r=e.target.closest(".vi-row");if(!r)return;const it=items[+r.dataset.i];const f=e.target.dataset.f;
        if(f==="mod"){it.mod=e.target.value;setMod(it);draw()}else if(f==="vit"){it.vit=e.target.checked;draw()}else if(f==="vend")it.vend=e.target.value;else if(f==="area"){it.areas=[...r.querySelectorAll('[data-f=area]:checked')].map(x=>x.value);if(!it.touched)it.valor=tabela(it,pc());draw()}});
      $("#vi_list").addEventListener("click",e=>{const b=e.target.closest("[data-rm]");if(!b)return;items.splice(+b.dataset.rm,1);draw()});
      $("#vi_add").onclick=()=>{items.push({mod:"p",areas:[],sessoes:1,valor:0,vend:items[items.length-1]?.vend||eu,touched:false,ja:0});draw()};
      if(form.tabelaPreco)form.tabelaPreco.addEventListener("change",()=>{tab2=form.tabelaPreco.value==="2";items.forEach(it=>it.touched=false);draw()});
      form.parcelas.addEventListener("change",draw);form.tipoVenda.addEventListener("change",()=>{form._tipoTouched=true;draw()});form.clienteId.addEventListener("change",hint);
      form.descGeral.addEventListener("input",sum);form.credito.addEventListener("input",sum);form.forma.addEventListener("change",sum);
      const canalInfo=()=>{const c=form.canal.value;$("#k_canal_info").innerHTML=c==="mercadopago"?(mpOn()?`<div class="note info">As parcelas poderão ser cobradas pelo botão <b>Cobrar online</b> (link, Pix ou recorrente no cartão) e baixam sozinhas quando a cliente pagar.</div>`:`<div class="note warn">O Mercado Pago ainda não está ligado (Configurações → Integrações). Até lá, a baixa destas parcelas é manual.</div>`):c==="clinica"?"":`<div class="note info">Cobrança feita no painel da ${esc(CANAL_CURTO[c])}. Quando ela confirmar o pagamento, registre em <b>Contas a receber → Receber</b> (baixa manual).</div>`};
      form.canal.addEventListener("change",canalInfo);canalInfo();draw();if(preCli)hint()},
    onSubmit:async(fd,form)=>{const cid=fd.get("clienteId");if(!cid){toast("Escolha a cliente");return false}
      if(items.some(it=>!it.areas.length)){toast("Todo item precisa de pelo menos uma área");return false}
      {const pcx=+fd.get("parcelas")||1;const semD=items.filter(it=>modOf(it)?.semDesconto);
        if(papelReal()!=="admin"&&semD.some(it=>(+it.valor||0)<tabela(it,pcx)-0.004)){toast(`“${modOf(semD.find(it=>(+it.valor||0)<tabela(it,pcx)-0.004)).nome}” não permite desconto. Só a administração pode vender abaixo da tabela.`);return false}
        if(papelReal()!=="admin"&&semD.length&&(+fd.get("descGeral")||0)>0){toast("Há item sem desconto permitido: retire o desconto geral ou peça à administração.");return false}
        const semR=items.find(it=>modOf(it)?.semRecorrente);if(semR&&fd.get("forma")==="recorrente"){toast(`“${modOf(semR).nome}” não pode ser vendido no recorrente. Escolha outra forma.`);return false}}
      const sub=items.reduce((s,it)=>s+(+it.valor||0),0);const dg0=Math.min(sub,+fd.get("descGeral")||0);const credUsado=Math.round(Math.max(0,Math.min(saldoCredito(cid),sub-dg0,+fd.get("credito")||0))*100)/100;const dg=dg0+credUsado;const total=Math.round((sub-dg)*100)/100;const primeira=!(grupo(S.pacotes,"clienteId").get(cid)||[]).some(p=>p.status!=="cancelado");const pc=+fd.get("parcelas")||1;const forma=fd.get("forma");const canal=fd.get("canal")||"clinica";const dataV=fd.get("data")||today();const validade=fd.get("validade")||"";const tipo=fd.get("tipoVenda")||"nova";
      const fins=items.map(it=>sub?Math.floor((+it.valor||0)*(total/sub)*100)/100:0);if(fins.length)fins[fins.length-1]=Math.round((total-fins.slice(0,-1).reduce((a,b)=>a+b,0))*100)/100;
      const vdoc={clienteId:cid,tipoVenda:tipo,data:dataV,subtotal:Math.round(sub*100)/100,desconto:dg,total,forma,canal,parcelas:pc,primeiroVenc:fd.get("primeiroVenc")||today(),validade,...(tab2?{tabelaPreco:2}:{}),...(credUsado?{creditoUsado:credUsado}:{}),obs:String(fd.get("obs")||"").trim(),status:"ativa",contrato:{status:"pendente"},criadoEm:today(),criadoTs:new Date().toISOString(),criadoPor:euMembro()?.nome||(papelReal()==="admin"?"Administração":""),itens:[]};
      if(pre.orcamentoId)vdoc.orcamentoId=pre.orcamentoId;
      const vid=await save("vendas",null,vdoc);if(!vid)return false;const resumo=[];
      for(let i=0;i<items.length;i++){const it=items[i];const m=modOf(it);const vit=!!it.vit&&!it.mod.startsWith("a:");const nome=m?.nome||(it.mod.startsWith("a:")?`${areasTxt(it.areas)} · avulsa`:vit?`${areasTxt(it.areas)} · vitalício`:`${areasTxt(it.areas)} · ${it.sessoes} sess${it.sessoes>1?"ões":"ão"}`);
        const pk={clienteId:cid,vendaId:vid,areas:it.areas,sessoes:+it.sessoes||1,valor:fins[i],valorTabela:tabela(it,pc),vendedorId:it.vend||"",validade:vit?"":validade,nome,criadoEm:dataV,status:"ativo"};if(vit)pk.vitalicio=true;if(m)pk.modeloId=m.id;if(it.mod.startsWith("a:"))pk.avulso=true;if(tipo==="migracao"&&+it.ja>0)pk.jaRealizadas=Math.min(+it.ja,pk.sessoes);
        const pid=await save("pacotes",null,pk);if(pid)resumo.push({pacoteId:pid,nome,valor:fins[i],valorTabela:pk.valorTabela,vendedorId:pk.vendedorId,sessoes:pk.sessoes})}
      await patch("vendas",vid,{itens:resumo});
      const v1=vdoc.primeiroVenc;const base=Math.floor(total/pc*100)/100;const first=Math.round((total-base*(pc-1))*100)/100;const dsc=`Venda: ${resumo.map(r=>r.nome).join(" + ")}`;
      if(total>0)for(let i=0;i<pc;i++)await save("pagamentos",null,{clienteId:cid,vendaId:vid,pacoteId:"",agendamentoId:"",descricao:dsc,parcela:pc>1?`${i+1}/${pc}`:"",valor:i===0?first:base,vencimento:forma==="credito"&&pc>1?v1:addMonths(v1,i),forma,formaPrevista:forma,canal,status:"pendente",criadoEm:today()});
      toast(`Venda registrada${total>0?` com ${pc} cobrança${pc>1?"s":""}`:""}`);
      await creditosDaVenda(cid,vid,total,credUsado,primeira);
      if(pre.orcamentoId)await patch("orcamentos",pre.orcamentoId,{status:"aceito",vendaId:vid,pacoteId:resumo[0]?.pacoteId||"",aceitoEm:today()});
      const cc=cli(cid);if(cc?.prospect)await patch("clientes",cc.id,{prospect:false});
      await syncLead(cid,"convertido",`Comprou: ${resumo.map(r=>r.nome).join(" + ")} (${BRL(total)})`);
      setTimeout(()=>{const nv=venda(vid)||{id:vid,...vdoc,itens:resumo};contratoModal(nv)},150)}})}
function vendaDetModal(v){const c=cli(v.clienteId);const st=vendaStatus(v);const ps=pacsVenda(v);const pg=(grupo(S.pags,"vendaId").get(v.id)||[]).filter(p=>true).sort((a,b)=>(a.vencimento||"").localeCompare(b.vencimento||""));
  const rec=pg.filter(recebido).reduce((s,p)=>s+(+p.valor||0),0),abe=pg.filter(p=>p.status==="pendente").reduce((s,p)=>s+(+p.valor||0),0);const k=v.contrato||{};const podeFin=pode("pagamentos");
  openModal({title:`Venda · ${c?.nome||"Cliente removida"}`,wide:true,submit:"",
    left:`<button type="button" class="btn" data-act="resumoVenda" data-id="${esc(v.id)}">Resumo para a cliente</button><button type="button" class="btn ghost" data-act="imprResumo" data-id="${esc(v.id)}">Imprimir resumo</button>`+(v.status!=="cancelada"?`<button type="button" class="btn danger" data-act="cancVenda" data-id="${esc(v.id)}">Cancelar venda</button>${podeFin&&pg.some(p=>p.status==="pendente")?`<button type="button" class="btn" data-act="renegVenda" data-id="${esc(v.id)}">Renegociar parcelas</button>`:""}`:""),
    body:`<div class="row" style="gap:6px"><span class="pill ${VST_PILL[st]}">${esc(VST[st])}</span><span class="pill">${esc(TIPO_VENDA[v.tipoVenda]||"Nova")}</span>${v.canal?`<span class="pill">${esc(CANAL_CURTO[v.canal]||v.canal)}${v.canal!=="mercadopago"?" · baixa manual":""}</span>`:""}<span style="color:var(--muted);font-size:.86rem">${fmtDate(v.data||v.criadoEm)}${v.criadoPor?" · lançada por "+esc(v.criadoPor):""}</span></div>
      ${v.status==="cancelada"?`<div class="note bad">Cancelada em ${fmtDate(v.canceladaEm)}${v.motivoCancel?": "+esc(v.motivoCancel):""}</div>`:""}
      ${podeFin?inadBloco(v):""}
      <h3 class="det-h">Itens</h3><div class="tbl-wrap"><table><thead><tr><th>Item</th><th>Vendedora</th><th>Sessões</th><th class="num">Valor</th><th></th></tr></thead><tbody>${ps.map(p=>`<tr><td><b>${esc(p.nome)}</b><br><small style="color:var(--muted)">${esc(areasTxt(p.areas))}${p.status==="cancelado"?" · cancelado":""}</small></td><td>${esc(prof(p.vendedorId)?.nome||"—")}</td><td>${realizadas(p)} de ${totalSes(p)}${+p.extras?` <small style="color:var(--muted)">(+${p.extras} extra)</small>`:""}${+p.jaRealizadas?` <small style="color:var(--muted)">(${p.jaRealizadas} antes)</small>`:""}</td><td class="num">${BRL(p.valor)}${+p.valorTabela>(+p.valor||0)+.004?`<br><small style="color:var(--muted)">tabela ${BRL(p.valorTabela)}</small>`:""}</td>
        <td><div class="row" style="flex-wrap:nowrap;justify-content:flex-end">${p.status!=="cancelado"&&saldo(p)>0?`<button type="button" class="btn sm" data-act="newAg" data-cli="${esc(p.clienteId)}" data-pkg="${esc(p.id)}">Agendar</button>`:""}${p.status!=="cancelado"?`<button type="button" class="btn sm ghost" data-act="extraSes" data-id="${esc(p.id)}">Sessão extra</button>`:""}</div></td></tr>`).join("")}</tbody></table></div>
      <div class="v-tot"><span>Subtotal ${BRL(v.subtotal)}</span>${+v.desconto?`<span>Desconto ${BRL(v.desconto)}</span>`:""}<b>Total ${BRL(v.total)}</b></div>
      ${podeFin?`<h3 class="det-h">Financeiro <small style="font-weight:400;color:var(--muted)">recebido ${BRL(rec)} · em aberto ${BRL(abe)}</small></h3>${pg.length?`<div class="tbl-wrap"><table><thead><tr><th>Vencimento</th><th>Parcela</th><th>Forma</th><th class="num">Valor</th><th>Status</th><th>NF</th></tr></thead><tbody>${pg.map(p=>{const s2=pagStatus(p);return `<tr><td class="num">${fmtDate(p.vencimento)}</td><td>${esc(p.parcela||"única")}</td><td>${esc(FORMAS[p.forma]||"—")}${p.formaPrevista&&p.formaPrevista!==p.forma?`<br><small style="color:var(--muted)">previsto ${esc(FORMAS[p.formaPrevista]||"")}</small>`:""}${canalTag(p)}</td><td class="num">${BRL(p.valor)}</td><td><span class="pill ${s2}">${s2==="vencido"?"Vencido":esc(ST_PG[p.status]||p.status)}</span>${p.pagoEm?`<br><small style="color:var(--muted)">pago ${fmtDate(p.pagoEm)}</small>`:""}</td><td>${p.nf?.numero?esc(p.nf.numero):"—"}</td></tr>`}).join("")}</tbody></table></div>`:`<div class="empty">Sem cobranças.</div>`}`:""}
      ${podeFin&&mpOn()&&v.status!=="cancelada"&&(pg.some(p=>p.status==="pendente")||v.recorrente)?recorrenteBloco(v,pg):""}
      <h3 class="det-h">Contrato</h3>${(k.arquivos||[]).length?`<div class="row" style="margin-bottom:6px">${k.arquivos.map(a=>`<a class="btn sm ghost" href="/api/contratos-arquivos/${encodeURIComponent(a.id)}" target="_blank" rel="noopener">📄 ${esc(a.nome||"PDF")}</a>`).join("")}</div>`:""}${k.obs&&k.migrado&&k.status!=="assinado"?`<div class="note info" style="margin-bottom:6px">${esc(k.obs)}</div>`:""}${k.status==="assinado"?`<div class="row"><span class="pill realizado">Assinado ${fmtDate((k.assinadoEm||"").slice(0,10))} por ${esc(k.nomeAssinante||"")}</span><button type="button" class="btn sm ghost" data-act="verContratoVenda" data-id="${esc(v.id)}">Ver contrato</button></div>`:v.status==="cancelada"?`<div class="empty">Venda cancelada.</div>`:`<div class="row"><span class="pill pendente">Não assinado</span><button type="button" class="btn sm primary" data-act="assinarVenda" data-id="${esc(v.id)}">Assinar agora</button></div>`}
      ${v.obs?`<h3 class="det-h">Observações</h3><p style="margin:0;white-space:pre-wrap">${esc(v.obs)}</p>`:""}`})}
function cancVendaModal(v){openModal({title:"Cancelar venda",submit:"Confirmar cancelamento",
    body:`<p style="margin:0">${esc(cli(v.clienteId)?.nome||"")} · ${esc(vendaDesc(v))} · ${BRL(v.total)}</p>${fld("cv_m","Motivo *",`<textarea id="cv_m" name="motivo" required style="min-height:70px"></textarea>`)}
      <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="cobr" checked> Cancelar as cobranças ainda em aberto</label><label style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="ags" checked> Desmarcar as sessões futuras destes pacotes</label>
      ${(()=>{const usado=S.creditos.filter(x=>x.vendaId===v.id&&x.tipo==="uso").reduce((t,x)=>t-(+x.valor||0),0);const ganho=S.creditos.filter(x=>x.vendaId===v.id&&(x.tipo==="cashback"||x.tipo==="indicacao")).reduce((t,x)=>t+(+x.valor||0),0);return usado||ganho?`<label style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="cred" checked> ${usado?`Devolver ${BRL(usado)} de crédito à cliente`:""}${usado&&ganho?" e ":""}${ganho?`${usado?"retirar":"Retirar"} ${BRL(ganho)} de crédito gerado por esta venda`:""}</label>`:""})()}
      <p style="margin:0;color:var(--muted);font-size:.82rem">Pagamentos já recebidos continuam registrados. Estorno ou devolução deve ser lançado como despesa no Financeiro.</p>`,
    onSubmit:async fd=>{const mot=String(fd.get("motivo")||"").trim();if(!mot){toast("Informe o motivo");return false}
      await patch("vendas",v.id,{status:"cancelada",canceladaEm:today(),motivoCancel:mot,canceladaPor:euMembro()?.nome||""});
      for(const p of pacsVenda(v)){await patch("pacotes",p.id,{status:"cancelado"});if(fd.get("ags")==="on")for(const a of (grupo(S.ags,"pacoteId").get(p.id)||[]).filter(a=>a.data>=today()&&ABERTO(a.status)))await patch("agendamentos",a.id,{status:"cancelado",obs:((a.obs||"")+" [venda cancelada]").trim()})}
      if(fd.get("cobr")==="on")for(const p of (grupo(S.pags,"vendaId").get(v.id)||[]).filter(p=>p.status==="pendente"))await patch("pagamentos",p.id,{status:"cancelado",canceladoEm:today()});
      if(fd.get("cred")==="on")for(const x of S.creditos.filter(x=>x.vendaId===v.id&&x.tipo!=="estorno"))await lancarCredito({clienteId:x.clienteId,valor:-(+x.valor||0),tipo:"estorno",vendaId:v.id,motivo:"Venda cancelada"});
      toast("Venda cancelada")}})}
function renegModal(v){const pend=(grupo(S.pags,"vendaId").get(v.id)||[]).filter(p=>p.status==="pendente");const tot=Math.round(pend.reduce((s,p)=>s+(+p.valor||0),0)*100)/100;
  openModal({title:"Renegociar parcelas",submit:"Gerar novas parcelas",
    body:`<p style="margin:0">Em aberto: <b>${BRL(tot)}</b> em ${pend.length} parcela${pend.length>1?"s":""}. As parcelas atuais ficam como canceladas (renegociadas) e novas são geradas.</p>
      <div class="fgrid">${fld("rn_v","Novo valor total (R$)",`<input type="number" id="rn_v" name="valor" min="0" step="0.01" value="${tot.toFixed(2)}">`)}${fld("rn_f","Forma",`<select id="rn_f" name="forma">${Object.entries(FORMAS).map(([k,l])=>opt(k,l,k===(pend[0]?.forma||"pix"))).join("")}</select>`)}${fld("rn_p","Parcelas",`<select id="rn_p" name="parcelas">${[1,2,3,4,5,6,8,10,12].map(i=>opt(i,i+"x",i===pend.length)).join("")}</select>`)}${fld("rn_d","1º vencimento",`<input type="date" id="rn_d" name="v1" value="${esc(today())}">`)}</div>`,
    onSubmit:async fd=>{const val=+fd.get("valor")||0,pc=+fd.get("parcelas")||1,forma=fd.get("forma"),v1=fd.get("v1")||today();if(val<=0){toast("Informe o valor");return false}
      for(const p of pend)await patch("pagamentos",p.id,{status:"cancelado",canceladoEm:today(),obs:"Renegociada"});
      const base=Math.floor(val/pc*100)/100,first=Math.round((val-base*(pc-1))*100)/100;
      for(let i=0;i<pc;i++)await save("pagamentos",null,{clienteId:v.clienteId,vendaId:v.id,pacoteId:"",agendamentoId:"",descricao:`Renegociação: ${vendaDesc(v)}`,parcela:pc>1?`R${i+1}/${pc}`:"R",valor:i===0?first:base,vencimento:addMonths(v1,i),forma,formaPrevista:forma,status:"pendente",renegociado:true,criadoEm:today()});
      await patch("vendas",v.id,{renegociadaEm:today()});toast("Parcelas renegociadas")}})}
function extraSesModal(p){openModal({title:"Sessão extra (cortesia ou reposição)",submit:"Adicionar",
    body:`<p style="margin:0">${esc(cli(p.clienteId)?.nome||"")} · ${esc(p.nome)} · hoje com ${totalSes(p)} sessões.</p><div class="fgrid">${fld("xs_q","Quantidade",`<input type="number" id="xs_q" name="q" min="1" value="1">`)}${fld("xs_m","Motivo *",`<input type="text" id="xs_m" name="motivo" required placeholder="Ex.: reposição por falta de resultado">`)}</div>`,
    onSubmit:async fd=>{const q=+fd.get("q")||0;const m=String(fd.get("motivo")||"").trim();if(q<1||!m){toast("Informe quantidade e motivo");return false}
      if(await patch("pacotes",p.id,{extras:(+p.extras||0)+q,extrasHist:[...(p.extrasHist||[]),{q,motivo:m,data:today(),por:euMembro()?.nome||""}]}))toast(`${q} sessão${q>1?"ões":""} extra adicionada${q>1?"s":""}`)}})}
function pkgModal(p,preCli,pre={}){if(needSetup())return;if(!p)return vendaModal(preCli,pre);const n=!p;p=p?clone(p):{clienteId:preCli||"",areas:pre.areas||[],sessoes:pre.sessoes||10,desconto:0,forma:"pix",parcelas:1,primeiroVenc:today(),validadeMeses:18,valor:pre.valor,nome:pre.nome||"",modeloId:pre.modeloId||"",vendedorId:pre.vendedorId||euMembro()?.id||""};
  const clis=[...S.clientes].sort((a,b)=>(a.nome||"").localeCompare(b.nome||"","pt-BR"));
  const left=n?"":`<button type="button" class="btn danger" id="pkDel">${p.status==="cancelado"?"Reativar pacote":"Cancelar pacote"}</button>`;
  openModal({title:n?"Novo pacote":"Editar pacote",wide:true,left,
    body:`${n&&(S.config.pacotesModelo||[]).length?`<div class="field"><label for="k_mod">Pacote da tabela</label><select id="k_mod" name="modeloId"><option value="">Personalizado</option>${S.config.pacotesModelo.map(m=>opt(m.id,`${m.nome} · ${BRL(m.precoVista)} à vista`,p.modeloId===m.id)).join("")}</select></div>`:""}
    <div class="fgrid">${fld("k_cli","Cliente *",`<select id="k_cli" name="clienteId" required ${n?"":"disabled"}><option value="">Selecione…</option>${clis.map(x=>opt(x.id,x.nome,x.id===p.clienteId)).join("")}</select>`)}${fld("k_nome","Nome do pacote",`<input type="text" id="k_nome" name="nome" value="${esc(p.nome||"")}" placeholder="Gerado pelas áreas">`)}</div>
    ${pre.orcamentoId?`<div class="note info">Venda a partir do orçamento aceito. Confira forma e parcelas.</div>`:""}
    <div class="field"><span class="flabel">Áreas *</span>${areaPick('name="areas"',p.areas,true)}</div>
    <div class="fgrid">${fld("k_vend","Venda feita por",`<select id="k_vend" name="vendedorId"><option value="">—</option>${equipeVendas().concat(S.config.profissionais.filter(x=>x.id===p.vendedorId&&!equipeVendas().includes(x))).map(x=>opt(x.id,x.nome,x.id===p.vendedorId)).join("")}</select>`)}</div>
    <div class="fgrid">${fld("k_ses","Nº de sessões",`<input type="number" id="k_ses" name="sessoes" min="1" value="${esc(p.sessoes)}">`)}${n?fld("k_desc","Desconto (%)",`<input type="number" id="k_desc" name="desconto" min="0" max="90" value="${esc(p.desconto||0)}">`):""}
    ${fld("k_val","Valor total (R$) *",`<input type="number" id="k_val" name="valor" min="0" step="0.01" required value="${esc(p.valor??"")}">`)}${fld("k_vld","Validade",`<input type="date" id="k_vld" name="validade" value="${esc(p.validade||addMonths(today(),p.validadeMeses||18))}">`)}</div>
    ${!n&&p.vitalicio?`<div class="fsec"><h3>Sessões feitas antes do sistema, por área</h3><p style="margin:0 0 6px;color:var(--muted);font-size:.85rem">As sessões registradas na agenda já contam sozinhas. Use aqui só para as que foram feitas antes (ex.: no sistema antigo).</p><div class="fgrid">${(p.areas||[]).map(id=>fld("k_ja_"+id,area(id)?.nome||"Área",`<input type="number" id="k_ja_${esc(id)}" name="ja_${esc(id)}" min="0" step="1" value="${esc(p.jaRealizadasArea?.[id]||0)}">`)).join("")}</div></div>`:""}
    <label class="chk-vit"><input type="checkbox" name="vitalicio" ${p.vitalicio?"checked":""}> <span><b>Pacote vitalício</b>: sessões ilimitadas nestas áreas, sem validade. Aparece com a marca <i class="tg tg-info">V</i> na agenda e na ficha.</span></label>
    ${n?`<div class="fsec"><h3>Cobrança</h3><div class="fgrid">${fld("k_forma","Forma",`<select id="k_forma" name="forma">${Object.entries(FORMAS).map(([k,l])=>opt(k,l,p.forma===k)).join("")}</select>`)}${fld("k_parc","Parcelas",`<select id="k_parc" name="parcelas">${[1,2,3,4,5,6,8,10,12].map(i=>opt(i,i+"x",+p.parcelas===i)).join("")}</select>`)}
      ${fld("k_v1","1º vencimento",`<input type="date" id="k_v1" name="primeiroVenc" value="${esc(p.primeiroVenc)}">`)}</div><p id="k_sum" style="margin:8px 0 0;color:var(--muted)"></p></div>`:`<p style="margin:0;color:var(--muted)">As parcelas deste pacote são editadas em Pagamentos.</p>`}`,
    onOpen:form=>{let valTouched=!n;
      const modelo=()=>(S.config.pacotesModelo||[]).find(m=>m.id===form.modeloId?.value);
      const recalc=()=>{const fd=new FormData(form);const areas=fd.getAll("areas");const ses=+fd.get("sessoes")||0;const m=modelo();
        if(pre.orcamentoId&&!valTouched){const pc=+fd.get("parcelas")||1;form.valor.value=(+(pc>1&&pre.valorPrazo?pre.valorPrazo:pre.valor)||0).toFixed(2)}
        else if(m&&!valTouched){const pc=+fd.get("parcelas")||1;form.valor.value=(+(pc>1&&m.precoPrazo?m.precoPrazo:m.precoVista)||0).toFixed(2)}
        else if(!valTouched&&areas.length){const base=priceOf(areas)*ses;const desc=+fd.get("desconto")||0;form.valor.value=(Math.round(base*(1-desc/100)*100)/100).toFixed(2)}
        form.nome.placeholder=areas.length?`${areasTxt(areas)} · ${ses} sessões`:"Gerado pelas áreas";
        const s=$("#k_sum");if(s){const v=+form.valor.value||0;const pc=+fd.get("parcelas")||1;s.textContent=v?`${pc}x de ${BRL(v/pc)} no ${FORMAS[fd.get("forma")]}. Avulso sairia ${BRL(priceOf(areas)*ses)}.`:""}};
      form.addEventListener("input",e=>{if(e.target.name==="valor")valTouched=true;recalc()});
      form.addEventListener("change",e=>{if(e.target.name==="modeloId"){const m=modelo();valTouched=false;if(m){form.querySelectorAll('input[name=areas]').forEach(i=>i.checked=(m.areas||[]).includes(i.value));form.sessoes.value=m.sessoes||1;form.nome.value=m.nome||"";if(form.desconto)form.desconto.value=0;
          if(form.parcelas&&m.maxParcelas){[...form.parcelas.options].forEach(o=>o.disabled=+o.value>+m.maxParcelas)}}else if(form.parcelas)[...form.parcelas.options].forEach(o=>o.disabled=false)}
        recalc()});recalc();
      const d=$("#pkDel");if(d)d.onclick=async()=>{if(!d.dataset.sure){d.dataset.sure="1";d.textContent="Clique para confirmar";return}
        if(await patch("pacotes",p.id,{status:p.status==="cancelado"?"ativo":"cancelado"})){toast("Pacote atualizado");closeModal()}}},
    onSubmit:async fd=>{const areas=fd.getAll("areas");if(!areas.length){toast("Escolha pelo menos uma área");return false}
      const ses=+fd.get("sessoes")||1;const valor=+fd.get("valor")||0;
      const d={...p};delete d.id;delete d.primeiroVenc;delete d.validadeMeses;delete d.parcelas;delete d.forma;delete d.desconto;
      const vit=!!fd.get("vitalicio");if(vit)d.vitalicio=true;else delete d.vitalicio;
      if(vit&&!n){const ja={};areas.forEach(id=>{const q=Math.max(0,Math.floor(+fd.get("ja_"+id)||0));if(q)ja[id]=q});if(Object.keys(ja).length)d.jaRealizadasArea=ja;else delete d.jaRealizadasArea}
      Object.assign(d,{areas,sessoes:ses,valor,vendedorId:fd.get("vendedorId")||"",validade:vit?"":(fd.get("validade")||""),nome:String(fd.get("nome")||"").trim()||`${areasTxt(areas)} · ${ses} sessões`});
      if(n){d.clienteId=fd.get("clienteId");d.criadoEm=today();d.status="ativo";if(fd.get("modeloId"))d.modeloId=fd.get("modeloId");else delete d.modeloId;d.contrato={status:"pendente"};if(pre.orcamentoId)d.orcamentoId=pre.orcamentoId}
      const id=await save("pacotes",n?null:p.id,d);if(!id)return false;
      if(n){const pc=+fd.get("parcelas")||1;const forma=fd.get("forma");const v1=fd.get("primeiroVenc")||today();const base=Math.floor(valor/pc*100)/100;const first=Math.round((valor-base*(pc-1))*100)/100;
        for(let i=0;i<pc;i++){await save("pagamentos",null,{clienteId:d.clienteId,pacoteId:id,agendamentoId:"",descricao:d.nome,parcela:pc>1?`${i+1}/${pc}`:"",valor:i===0?first:base,vencimento:forma==="credito"&&pc>1?v1:addMonths(v1,i),forma,status:"pendente",criadoEm:today()})}
        toast(`Venda registrada com ${pc} cobrança${pc>1?"s":""}`);
        if(pre.orcamentoId)await patch("orcamentos",pre.orcamentoId,{status:"aceito",pacoteId:id,aceitoEm:today()});
        const cc=cli(d.clienteId);if(cc?.prospect)await patch("clientes",cc.id,{prospect:false});
        await syncLead(d.clienteId,"convertido",`Comprou: ${d.nome} (${BRL(valor)})`);
        setTimeout(()=>{const np=(grupo(S.pacotes,"id").get(id)||[]).find(x=>true);if(np)contratoModal(np)},120)}else toast("Pacote atualizado")}})}

/* ----- contrato ----- */
function contratoModal(p){const c=cli(p.clienteId)||{};const isV=!!p.itens;const texto=contratoTexto(p);const termo=termoTexto(p);
  openModal({title:"Assinatura do contrato e do termo de ciência",wide:true,submit:"Assinar",left:`<button type="button" class="btn" id="ct_link">Enviar link para o celular</button><button type="button" class="btn ghost" id="ct_print">Imprimir</button>`,
    body:`<p style="margin:0;color:var(--muted)">Entregue o aparelho para a cliente ler os dois documentos e assinar com o dedo ou o mouse. A mesma assinatura vale para o contrato e para o termo.</p>
    <h3 class="det-h" style="margin:0">Contrato de prestação de serviços</h3><div class="contrato">${esc(texto)}</div>
    <h3 class="det-h" style="margin:0">Termo de ciência</h3><div class="contrato">${esc(termo)}</div>
    <div class="fgrid">${menor(c)?`<div class="note warn" style="grid-column:1/-1">Cliente menor de idade: quem assina é o representante legal.</div>`:""}${fld("ct_nome","Nome de quem assina *",`<input type="text" id="ct_nome" name="nome" required value="${esc(menor(c)&&c.resp?.nome?c.resp.nome:(c.nome||""))}">`)}${fld("ct_cpf","CPF/RNE",`<input type="text" id="ct_cpf" name="cpf" value="${esc(menor(c)&&c.resp?.nome?(c.resp.cpf||""):(c.cpf||""))}" inputmode="numeric">`)}</div>
    <div class="field"><span class="flabel">Assinatura *</span><canvas class="sig" id="ct_sig" width="700" height="170" aria-label="Área de assinatura"></canvas><div class="row"><button type="button" class="btn sm ghost" id="ct_clear">Limpar assinatura</button></div></div>
    <div class="field"><span class="flabel">Selfie de quem assina *</span><div id="ct_selfie"></div></div>
    <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="aceite"> Li e concordo com o contrato de prestação de serviços</label>
    <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="aceiteTermo"> Li e estou ciente do termo de ciência</label>`,
    onOpen:form=>{const cv=$("#ct_sig");const ctx=cv.getContext("2d");ctx.lineWidth=2.4;ctx.lineCap="round";ctx.strokeStyle="#111";let drawing=false,drawn=false;
      const pos=e=>{const r=cv.getBoundingClientRect();return[(e.clientX-r.left)*cv.width/r.width,(e.clientY-r.top)*cv.height/r.height]};
      cv.addEventListener("pointerdown",e=>{drawing=true;drawn=true;cv.setPointerCapture(e.pointerId);const[x,y]=pos(e);ctx.beginPath();ctx.moveTo(x,y)});
      cv.addEventListener("pointermove",e=>{if(!drawing)return;const[x,y]=pos(e);ctx.lineTo(x,y);ctx.stroke()});
      ["pointerup","pointercancel","pointerleave"].forEach(ev=>cv.addEventListener(ev,()=>drawing=false));
      $("#ct_clear").onclick=()=>{ctx.clearRect(0,0,cv.width,cv.height);drawn=false};
      form._drawn=()=>drawn;form._selfie=window.SLSelfie.criar($("#ct_selfie"));
      $("#ct_print").onclick=()=>imprimirContrato(p,{texto,termo});
      $("#ct_link").onclick=()=>linkContrato(isV?"vendas":"pacotes",p,texto,termo)},
    onSubmit:async(fd,form)=>{if(fd.get("aceite")!=="on"){toast("A cliente precisa marcar que leu e concorda com o contrato");return false}
      if(fd.get("aceiteTermo")!=="on"){toast("A cliente precisa marcar que está ciente do termo");return false}
      if(!form._drawn()){toast("Falta a assinatura");return false}
      if(!form._selfie.foto()){toast("Falta a selfie de quem assina");return false}
      try{await SL.api("POST","/api/contratos/selfie",{col:isV?"vendas":"pacotes",id:p.id,imagem:form._selfie.foto()})}catch(e){toast(e.userMessage||"Não foi possível salvar a selfie");return false}
      const img=$("#ct_sig").toDataURL("image/png");
      const ok=await patch(isV?"vendas":"pacotes",p.id,{contrato:{status:"assinado",assinadoEm:new Date().toISOString(),nomeAssinante:String(fd.get("nome")).trim(),cpfAssinante:String(fd.get("cpf")||"").trim(),assinatura:img,selfie:true,texto,termo,via:"clinica"}});
      if(ok&&c.id){const up={};if(fd.get("cpf")&&!c.cpf&&!menor(c))up.cpf=String(fd.get("cpf")).trim();if(!c.termoData)up.termoData=today();if(Object.keys(up).length)await patch("clientes",c.id,up)}
      if(ok)toast("Contrato e termo assinados");return ok}})}
function verContratoModal(p){const k=p.contrato||{};const quando=k.assinadoEm?new Date(k.assinadoEm).toLocaleString("pt-BR"):"";
  openModal({title:"Contrato assinado",wide:true,submit:"",
    body:`<h3 class="det-h" style="margin:0">Contrato de prestação de serviços</h3><div class="contrato" style="max-height:300px">${esc(k.texto||contratoTexto(p))}</div>
    ${k.termo?`<h3 class="det-h" style="margin:0">Termo de ciência</h3><div class="contrato" style="max-height:220px">${esc(k.termo)}</div>`:""}
    <div><div class="row" style="align-items:flex-end;gap:16px"><img class="sig-img" src="${String(k.assinatura||"").startsWith("data:image/png")?k.assinatura:""}" alt="Assinatura">${k.selfie?`<img src="${selfieUrl(p)}" alt="Selfie de quem assinou" style="width:120px;height:90px;object-fit:cover;border-radius:8px;border:1px solid var(--line)">`:""}</div><p style="margin:6px 0 0;color:var(--muted)">Assinado por ${esc(k.nomeAssinante||"")}${k.cpfAssinante?", CPF "+esc(k.cpfAssinante):""}, em ${esc(quando)}${k.via==="link"?", pelo link no celular":""}.</p></div>`,
    left:`<button type="button" class="btn" id="ctPrint">Imprimir / salvar PDF</button>`,
    onOpen:()=>{$("#ctPrint").onclick=()=>imprimirContrato(p,k)}})}
const selfieUrl=p=>`/api/contratos/selfie/${p.itens?"vendas":"pacotes"}/${encodeURIComponent(p.id)}`;
/* Impressão no formato do sistema antigo: contrato (contratante, contratada, 2 testemunhas) e, em outra página,
   o termo de ciência (contratante, contratada, aplicadora). Montado com textContent: nada do texto vira HTML. */
function imprimirContrato(p,k){k=k||{};const f=camposContrato(p);const c=cli(p.clienteId)||{};const rp=menor(c)&&c.resp?.nome?c.resp:null;
  const nomeC=k.nomeAssinante||(rp?rp.nome:c.nome)||"";const cpfC=k.cpfAssinante||(rp?rp.cpf:c.cpf)||"";const img=String(k.assinatura||"").startsWith("data:image/png")?k.assinatura:"";
  const quando=k.assinadoEm?new Date(k.assinadoEm).toLocaleString("pt-BR"):"";
  const el=(t,cls,txt)=>{const e=document.createElement(t);if(cls)e.className=cls;if(txt!=null)e.textContent=txt;return e};
  const bloco=(nome,doc,assin)=>{const b=el("div","p-ass");if(assin){const i=el("img");i.src=assin;i.alt="";b.append(i)}b.append(el("div","p-linha"),el("b",null,nome),el("div",null,doc));return b};
  const docs=[[k.texto||contratoTexto(p),true]];const tm=k.assinadoEm?k.termo:(k.termo||termoTexto(p));if(tm)docs.push([tm,false]);
  const pa=$("#printArea");pa.innerHTML="";const selfie=k.selfie&&k.assinadoEm?selfieUrl(p):"";
  for(const[txt,eContrato]of docs){const s=el("section","p-doc");const nl=txt.indexOf("\n");s.append(el("div","p-cab",`${f.clinica} · Contrato nº ${f.numero}`),el("div","p-tit",nl>0?txt.slice(0,nl):""),el("div","p-txt",nl>0?txt.slice(nl+1):txt),el("h4",null,"Contratante"),bloco(nomeC,"CPF/RNE: "+(cpfC||"não informado"),img),el("h4",null,"Contratada"),bloco(f.clinica,"CNPJ: "+f.cnpj));
    if(eContrato)s.append(el("h4",null,"Testemunhas"),bloco("Nome:","RG nº:"),bloco("Nome:","RG nº:"));else s.append(el("h4",null,"Aplicadora"),bloco("Nome:","RG nº:"));
    if(quando&&selfie){const f2=el("div","p-selfie");const im=el("img");im.src=selfie;im.alt="";f2.append(im,el("span",null,"Selfie de quem assinou"));s.append(f2)}
    if(quando)s.append(el("p","p-reg",`Assinado eletronicamente por ${nomeC}${cpfC?", CPF "+cpfC:""}, em ${quando}${k.via==="link"?", pelo link enviado ao celular":", na clínica"}${k.ip?" (IP "+k.ip+")":""}.${k.textoSha256?" Código de conferência do texto: "+k.textoSha256:""}`));
    pa.append(s)}
  Promise.all([...pa.querySelectorAll("img")].map(i=>i.complete?0:new Promise(r=>{i.onload=i.onerror=r}))).then(()=>window.print())}
/* Resumo da venda para imprimir ou salvar em PDF, no formato do sistema antigo. */
function imprimirResumoVenda(v){const c=cli(v.clienteId)||{};const st=S.config.site||{};const pgs=pagsVenda(v);const hoje=today();
  const pago=pgs.filter(recebido).reduce((s,x)=>s+(+x.valor||0),0);const aReceber=Math.max(0,Math.round(((+v.total||0)-pago)*100)/100);
  const atraso=v.status!=="cancelada"&&pgs.some(x=>x.status==="pendente"&&x.vencimento&&x.vencimento<hoje);
  const ps=pacsVenda(v).filter(x=>x.status!=="cancelado");const itens=(v.itens&&v.itens.length?v.itens:ps.map(x=>({nome:x.nome,valor:x.valor,vendedorId:x.vendedorId})));
  const vends=[...new Set(itens.map(i=>prof(i.vendedorId)?.nome).filter(Boolean))].join(", ")||v.criadoPor||"—";
  const hora=v.criadoTs?new Date(v.criadoTs).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"}):"";
  const lin=(k,val)=>`<div><b>${esc(k)}:</b> ${esc(val)}</div>`;
  imprimirHtml(`<div class="p-resumo"><div style="text-align:center;margin-bottom:14px"><img src="/marca/apple-touch-icon.png" alt="" style="width:56px;height:56px;border-radius:50%"></div>
    ${lin("Venda Cód",numeroVenda(v)||"—")}${lin("Unidade",st.razaoSocial||S.config.nome||"Soft Laser Clinic")}${lin("CNPJ",st.cnpj||S.config.docCnpj||S.config.nfse?.cnpj||"—")}<br>
    ${lin("Vendedor",vends)}${lin("Status",v.status==="cancelada"?"Cancelada":atraso?"Em atraso":"Em dia")}${lin("Cliente",c.nome||"")}${lin("CPF/RNE",c.cpf||"não informado")}${lin("Data",`${fmtDate(v.data||v.criadoEm)}${hora?" "+hora:""}`)}${lin("Parcelamento",`${pgs.length||(+v.parcelas||1)} x`)}
    <table style="width:100%;border-collapse:collapse;margin:16px 0;font-size:10pt"><thead><tr>${["Nome","Qtde.","Valor","Total"].map(h=>`<th style="border:1px solid #bbb;padding:6px;background:#f2f2f2">${h}</th>`).join("")}</tr></thead><tbody>
    ${itens.map(i=>`<tr><td style="border:1px solid #bbb;padding:6px;text-align:center">${esc(i.nome)}</td><td style="border:1px solid #bbb;padding:6px;text-align:center">1</td><td style="border:1px solid #bbb;padding:6px;text-align:center">${BRL(i.valor)}</td><td style="border:1px solid #bbb;padding:6px;text-align:center">${BRL(i.valor)}</td></tr>`).join("")}</tbody></table>
    ${+v.desconto?lin("Subtotal",BRL(v.subtotal))+lin("Desconto",BRL(v.desconto)):""}${lin("Total",BRL(v.total))}${lin("Status da Venda",VST[vendaStatus(v)]||"")}${lin("Total Pago",BRL(pago))}${lin("Valor a Receber",BRL(aReceber))}
    <p style="font-size:13pt;font-weight:bold;margin-top:28px">Obrigado por comprar conosco.</p></div>`)}

/* ----- lead ----- */
// Mensagem pronta para a equipe retomar a compra que a pessoa começou no site (a equipe revisa e envia; nada é automático).
function msgRetomarCompra(l,car){const nome=(l.nome||"").split(" ")[0];const itens=car.itens.map(x=>x.nome.replace(/ · (Feminino|Masculino)/,"").replace(/ · sessão avulsa$/," (sessão avulsa)").replace(/ · (\d+ sess)/," ($1").replace(/(\d+ sessões)(?!\))/,"$1)")).join(", ");const pz=+car.maxParcelas>1?{total:car.total,maxParcelas:+car.maxParcelas}:car.parcelado&&+car.parcelado.maxParcelas>1?car.parcelado:null;const px=pz?(pz.total===car.total?`, ou em até ${pz.maxParcelas}x de ${BRL(pz.total/pz.maxParcelas)} no cartão`:` à vista, ou em até ${pz.maxParcelas}x de ${BRL(pz.total/pz.maxParcelas)} no cartão (total ${BRL(pz.total)})`):"";
  return`Oi, ${nome}! Tudo bem? Aqui é da ${S.config.nome||"clínica"} 😊\nVi que você começou a compra de ${itens} no nosso site e não chegou a finalizar. Ficou alguma dúvida ou deu algum problema no pagamento?\nO valor ficou em ${BRL(car.total)}${px}. Se quiser, eu finalizo com você por aqui e já deixo sua primeira sessão agendada.`}
// Cupom individual do cadastro do site: usado, vencido ou ainda não usado.
function cupomLead(l){const c=l&&l.cupomSite;if(!c||!c.codigo)return null;const pct=String(c.valor).replace(".",",")+"%";
  if(c.usadoEm)return{txt:"Cupom usado",cls:"realizado",det:`usado em ${new Date(c.usadoEm).toLocaleDateString("pt-BR")}`,c,pct};
  if(c.fim&&c.fim<today())return{txt:"Cupom vencido",cls:"vencido",det:`venceu em ${fmtDate(c.fim)} sem uso`,c,pct};
  return{txt:"Cupom não usado",cls:"pendente",det:`vale até ${fmtDate(c.fim)}`,c,pct}}
const semMensagens=l=>l?.consentimentos?.marketing?.aceito===false;
function msgCupom(l,k){const n=(l.nome||"").split(" ")[0];return`Oi, ${n}! Tudo bem? Aqui é da ${S.config.nome||"clínica"} 😊\nVi que você se cadastrou no nosso site e ganhou ${k.pct} de desconto. Seu cupom é ${k.c.codigo} e vale até ${fmtDate(k.c.fim)}${+k.c.minimo>0?`, em compras a partir de ${BRL(k.c.minimo)} no site`:""}.\nQual área você quer tratar? Eu te ajudo a escolher o pacote.`}
function leadModal(l){const n=!l;l=l?clone(l):{nome:"",tel:"",email:"",origem:"Instagram",etapa:"novo",responsavelId:euMembro()?.id||"",proximoContato:today(),interesse:[],obs:"",historico:[]};
  const resp=equipeVendas();const wa=!n&&waTo(l.tel,`Olá, ${(l.nome||"").split(" ")[0]}! Aqui é da ${S.config.nome||"clínica"}.`);
  const car=!n&&l.carrinho&&Array.isArray(l.carrinho.itens)&&l.carrinho.itens.length?l.carrinho:null;const waCar=car&&waTo(l.tel,msgRetomarCompra(l,car));
  const ck=!n&&cupomLead(l);const waCup=ck&&!waCar&&!semMensagens(l)&&ck.cls==="pendente"&&waTo(l.tel,msgCupom(l,ck));
  const left=n?"":`<button type="button" class="btn danger" id="ldDel">Excluir</button>${waCup?`<a class="btn primary" href="${esc(waCup)}" target="_blank" rel="noopener" title="Abre o WhatsApp com a mensagem pronta; nada é enviado sem você">Chamar com o cupom</a>`:""}${waCar?`<a class="btn primary" href="${esc(waCar)}" target="_blank" rel="noopener" title="Abre o WhatsApp com a mensagem pronta; nada é enviado sem você">Retomar compra no WhatsApp</a>`:""}${wa?`<a class="btn" href="${esc(wa)}" target="_blank" rel="noopener">WhatsApp</a>`:""}<button type="button" class="btn" id="ldAval">Agendar avaliação</button><button type="button" class="btn" id="ldOrc">Fazer orçamento</button>`;
  openModal({title:n?"Novo lead":l.nome,wide:true,left,
    body:`${semMensagens(l)?`<div class="note warn"><b>Não quer receber mensagens.</b> Esta pessoa pediu pelo site para não ser mais chamada.</div>`:""}${ck?`<div class="note"><b>Cadastro do site</b>${l.cadastroSiteEm?` em ${esc(new Date(l.cadastroSiteEm).toLocaleString("pt-BR",{day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit"}))}`:""}. Cupom <b>${esc(ck.c.codigo)}</b> de ${esc(ck.pct)}: <span class="pill ${ck.cls}">${esc(ck.txt)}</span> ${esc(ck.det)}.${l.consentimentos?.marketing?.aceito?" Aceitou receber mensagens pelo WhatsApp.":""}</div>`:""}${car?`<div class="note warn"><b>Compra não concluída no site</b> (${esc(car.etapa||"não pagou")}, ${esc(new Date(car.em).toLocaleString("pt-BR",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"}))}): ${car.itens.length>1?car.itens.map(x=>esc(x.nome)+" "+BRL(x.valor)).join(" + ")+". Total":esc(car.itens[0].nome)+":"} ${BRL(car.total)}${car.forma==="parcelado"&&+car.maxParcelas>1?` (cartão em até ${+car.maxParcelas}x de ${BRL(car.total/car.maxParcelas)})`:car.parcelado&&+car.parcelado.maxParcelas>1?` à vista ou ${+car.parcelado.maxParcelas}x de ${BRL(car.parcelado.total/car.parcelado.maxParcelas)} no cartão`:""}.</div>`:""}<div class="fgrid">${fld("l_nome","Nome *",`<input type="text" id="l_nome" name="nome" required value="${esc(l.nome)}">`)}${fld("l_tel","WhatsApp",`<input type="tel" id="l_tel" name="tel" value="${esc(l.tel)}">`)}${fld("l_email","E-mail",`<input type="email" id="l_email" name="email" value="${esc(l.email||"")}">`)}</div>
    <div class="fgrid">${fld("l_org","Mídia (origem)",`<select id="l_org" name="origem">${[...new Set([...origens(),l.origem].filter(Boolean))].map(o=>opt(o,o,l.origem===o)).join("")}</select>`)}${fld("l_et","Etapa",`<select id="l_et" name="etapa">${ETAPAS.map(([k,v])=>opt(k,v,l.etapa===k)).join("")}</select>`)}
      ${fld("l_resp","Responsável",`<select id="l_resp" name="responsavelId"><option value="">—</option>${resp.map(x=>opt(x.id,x.nome,x.id===l.responsavelId)).join("")}</select>`)}${fld("l_px","Próximo contato",`<input type="date" id="l_px" name="proximoContato" value="${esc(l.proximoContato||"")}">`)}</div>
    <div class="fgrid">${fld("l_tp","Temperatura",`<select id="l_tp" name="temperatura"><option value="">—</option>${Object.entries(TEMPS).map(([k,v])=>opt(k,v,l.temperatura===k)).join("")}</select>`)}${fld("l_cp","Campanha",`<select id="l_cp" name="campanha">${[...new Set(["",...campanhasMkt(),l.campanha||""])].map(o=>opt(o,o||"—",(l.campanha||"")===o)).join("")}</select>`)}${!n&&l.cadastradoPor?`<div class="field"><label>Cadastrado por</label><input type="text" value="${esc(l.cadastradoPor)}" disabled></div>`:""}</div>
    <div class="field" id="l_motf" ${l.etapa==="descartado"?"":"hidden"}><label for="l_mot">Motivo do descarte</label><select id="l_mot" name="motivoDescarte">${MOTIVOS_DESCARTE.map(o=>opt(o,o,l.motivoDescarte===o)).join("")}</select></div>
    <div class="field"><span class="flabel">Áreas de interesse</span>${areaPick('name="interesse"',l.interesse,false)}</div>
    ${fld("l_obs","Observações",`<textarea id="l_obs" name="obs">${esc(l.obs||"")}</textarea>`)}
    ${n?"":`<div class="fsec"><h3>Histórico</h3><div class="row" style="margin-bottom:8px"><select name="canal" aria-label="Canal" style="width:auto">${["WhatsApp","Ligação","Instagram","Presencial","E-mail"].map(c=>opt(c,c,c==="WhatsApp")).join("")}</select><input type="text" id="l_nota" name="nota" placeholder="Registrar contato (ex.: mandou preço, pediu para ligar sábado)" class="grow"></div>
      ${(l.historico||[]).length?`<div class="list">${[...l.historico].reverse().map(h=>`<div class="li"><div class="who"><small>${esc(new Date(h.em).toLocaleString("pt-BR",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"}))}</small><span>${esc(h.texto)}</span></div></div>`).join("")}</div>`:`<div class="empty">Sem registros ainda.</div>`}</div>`}`,
    onOpen:form=>{form.addEventListener("change",e=>{if(e.target.name==="etapa")$("#l_motf").hidden=e.target.value!=="descartado"});
      const d=$("#ldDel");if(d)d.onclick=async()=>{if(!d.dataset.sure){d.dataset.sure="1";d.textContent="Confirmar exclusão";return}if(await del("leads",l.id)){toast("Lead excluído");closeModal()}};
      const av=$("#ldAval");if(av)av.onclick=async()=>{const cur=lead(l.id);if(!cur)return;const cid=await clienteDoLead(cur);if(!cid)return;closeModal();setTimeout(()=>agModal(null,{cli:cid,tipo:"avaliacao"}),80)};
      const oc=$("#ldOrc");if(oc)oc.onclick=()=>{closeModal();orcModal(null,{pessoa:"l:"+l.id})}},
    onSubmit:async fd=>{const d={...l};delete d.id;Object.assign(d,{nome:String(fd.get("nome")).trim(),tel:String(fd.get("tel")||"").trim(),email:String(fd.get("email")||"").trim(),origem:fd.get("origem"),etapa:fd.get("etapa"),responsavelId:fd.get("responsavelId")||"",proximoContato:fd.get("proximoContato")||"",interesse:fd.getAll("interesse"),obs:String(fd.get("obs")||""),temperatura:fd.get("temperatura")||"",campanha:fd.get("campanha")||""});
      d.motivoDescarte=d.etapa==="descartado"?fd.get("motivoDescarte"):"";
      const hist=[...(l.historico||[])];const nota=String(fd.get("nota")||"").trim();if(nota){hist.push({em:new Date().toISOString(),texto:`${fd.get("canal")||""}: ${nota}`,canal:fd.get("canal")||"",por:euMembro()?.nome||""});d.ultimoContato=today()}
      if(!n&&l.etapa!==d.etapa)hist.push({em:new Date().toISOString(),texto:`Etapa: ${ETAPAS[ETAPA_IDX[d.etapa]][1]}${d.motivoDescarte?" ("+d.motivoDescarte+")":""}`});
      if(n){d.criadoEm=today();d.cadastradoPor=euMembro()?.nome||(papelReal()==="admin"?"Administração":"");hist.push({em:new Date().toISOString(),texto:`Lead criado (${d.origem})`})}d.historico=hist;
      if(d.clienteId&&cli(d.clienteId)){const cc=cli(d.clienteId);if(cc.origem!==d.origem&&cc.prospect)await patch("clientes",cc.id,{origem:d.origem})}
      const id=await save("leads",n?null:l.id,d);if(id)toast(n?"Lead cadastrado":"Lead salvo");return!!id}})}

/* ----- orçamento ----- */
function orcModal(o,pre={}){if(needSetup())return;const n=!o;o=o?clone(o):{pessoa:pre.pessoa||"",modeloId:"",areas:[],sessoes:10,precoVista:"",precoPrazo:"",maxParcelas:10,validade:addDays(today(),7),obs:"",status:"aberto",vendedorId:euMembro()?.id||""};
  if(n&&o.pessoa.startsWith("l:")){const l=lead(o.pessoa.slice(2));if(l){o.areas=[...(l.interesse||[])];if(l.clienteId&&cli(l.clienteId))o.pessoa="c:"+l.clienteId}}
  const vinc=v=>!v?null:v.startsWith("l:")?lead(v.slice(2)):cli(v.slice(2));
  if(!o.nome&&vinc(o.pessoa))o.nome=vinc(o.pessoa).nome||"";if(!o.tel&&vinc(o.pessoa))o.tel=vinc(o.pessoa).tel||"";
  const ehCliente=String(o.pessoa||"").startsWith("c:")&&!!cli(o.pessoa.slice(2));
  const left=n?"":`<button type="button" class="btn danger" id="orDel">Excluir</button><a class="btn" id="orWa" target="_blank" rel="noopener" href="#">Enviar por WhatsApp</a>${o.status==="aberto"?`<button type="button" class="btn" id="orRec">Recusado</button><button type="button" class="btn primary" id="orOk">Aceito: registrar venda</button>`:""}${!ehCliente?`<button type="button" class="btn" id="orConv">Converter em cliente</button>`:""}`;
  openModal({title:n?"Novo orçamento":"Orçamento",wide:true,left,
    body:`${o.status!=="aberto"?`<div class="note ${o.status==="aceito"?"ok":"warn"}">Orçamento ${o.status}.</div>`:""}
    <div class="fgrid">${fld("o_nome","Nome *",`<input type="text" id="o_nome" name="nome" required value="${esc(o.nome||"")}">`)}${fld("o_tel","WhatsApp",`<input type="tel" id="o_tel" name="tel" value="${esc(o.tel||"")}" placeholder="(61) 98888-7777">`)}</div>
    ${ehCliente?`<p style="margin:-4px 0 0;font-size:.85rem;color:var(--muted)">Cliente cadastrada: <a href="#clientes" data-act="orcCli" data-id="${esc(o.pessoa.slice(2))}">${esc(cli(o.pessoa.slice(2))?.nome||"")}</a></p>`:""}
    <div class="fgrid">
      ${(S.config.pacotesModelo||[]).length?fld("o_m","Pacote da tabela",`<select id="o_m" name="modeloId"><option value="">Personalizado</option>${S.config.pacotesModelo.map(m=>opt(m.id,m.nome,o.modeloId===m.id)).join("")}</select>`):""}</div>
    <div class="field"><span class="flabel">Áreas *</span>${areaPick('name="areas"',o.areas,false)}</div>
    <div class="fgrid">${fld("o_s","Sessões",`<input type="number" id="o_s" name="sessoes" min="1" value="${esc(o.sessoes)}">`)}${fld("o_v","À vista (R$) *",`<input type="number" id="o_v" name="precoVista" min="0" step="0.01" required value="${esc(o.precoVista)}">`)}
      ${fld("o_pz","Parcelado (R$)",`<input type="number" id="o_pz" name="precoPrazo" min="0" step="0.01" value="${esc(o.precoPrazo)}">`)}${fld("o_x","Em até (x)",`<input type="number" id="o_x" name="maxParcelas" min="1" max="24" value="${esc(o.maxParcelas)}">`)}${fld("o_val","Válido até",`<input type="date" id="o_val" name="validade" value="${esc(o.validade)}">`)}</div>
    ${fld("o_vd","Vendedora",`<select id="o_vd" name="vendedorId"><option value="">—</option>${equipeVendas().map(x=>opt(x.id,x.nome,x.id===o.vendedorId)).join("")}</select>`)}
    ${fld("o_obs","Observações (vão na mensagem)",`<textarea id="o_obs" name="obs">${esc(o.obs||"")}</textarea>`)}
    <div class="note info" id="o_prev" style="white-space:pre-wrap"></div>`,
    onOpen:form=>{const modelo=()=>(S.config.pacotesModelo||[]).find(m=>m.id===form.modeloId?.value);
      const msg=()=>{const fd=new FormData(form);const nm=String(fd.get("nome")||"").trim().split(" ")[0];const ar=fd.getAll("areas");const v=+fd.get("precoVista")||0,pz=+fd.get("precoPrazo")||0,x=+fd.get("maxParcelas")||1;
        return `Olá${nm?", "+nm:""}! Segue seu orçamento de depilação a laser na ${S.config.nome||"clínica"}:\n\n${areasTxt(ar)}, ${fd.get("sessoes")} sessões\nÀ vista: ${BRL(v)}${pz?`\nParcelado: ${x}x de ${BRL(pz/x)} (total ${BRL(pz)})`:""}\nVálido até ${fmtDate(fd.get("validade"))}.${fd.get("obs")?`\n\n${fd.get("obs")}`:""}`};
      const upd=()=>{const t=msg();$("#o_prev").textContent=t;const w=$("#orWa");if(w){const u=waTo(new FormData(form).get("tel")||"",t);w.href=u||"#";w.toggleAttribute("hidden",!u)}};
      form.addEventListener("change",e=>{if(e.target.name==="modeloId"){const m=modelo();if(m){form.querySelectorAll('input[name=areas]').forEach(i=>i.checked=(m.areas||[]).includes(i.value));form.sessoes.value=m.sessoes;form.precoVista.value=m.precoVista;form.precoPrazo.value=m.precoPrazo||"";form.maxParcelas.value=m.maxParcelas||1}}
        if(e.target.name==="areas"&&!form.modeloId?.value){const ar=new FormData(form).getAll("areas");const base=priceOf(ar)*(+form.sessoes.value||1);if(!o.id&&base){form.precoVista.value=(base*.75).toFixed(2);form.precoPrazo.value=(base*.85).toFixed(2)}}upd()});
      form.addEventListener("input",upd);upd();
      const d=$("#orDel");if(d)d.onclick=async()=>{if(!d.dataset.sure){d.dataset.sure="1";d.textContent="Confirmar exclusão";return}if(await del("orcamentos",o.id)){toast("Orçamento excluído");closeModal()}};
      const r=$("#orRec");if(r)r.onclick=async()=>{if(await patch("orcamentos",o.id,{status:"recusado"})){toast("Marcado como recusado");closeModal()}};
      const venda=(cur,cid)=>pkgModal(null,cid,{areas:cur.areas,sessoes:cur.sessoes,valor:cur.precoVista,valorPrazo:cur.precoPrazo,nome:(S.config.pacotesModelo||[]).find(m=>m.id===cur.modeloId)?.nome||"",modeloId:cur.modeloId,vendedorId:cur.vendedorId,orcamentoId:o.id});
      const conv=$("#orConv");if(conv)conv.onclick=()=>{const cur=S.orcs.find(x=>x.id===o.id)||o;closeModal();setTimeout(()=>converterOrc(cur),60)};
      const ok=$("#orOk");if(ok)ok.onclick=()=>{const cur=S.orcs.find(x=>x.id===o.id)||o;const cid=String(cur.pessoa||"").startsWith("c:")&&cli(cur.pessoa.slice(2))?cur.pessoa.slice(2):null;closeModal();
        if(cid)setTimeout(()=>venda(cur,cid),100);else{toast("Antes da venda, complete o cadastro da cliente");setTimeout(()=>converterOrc(cur,id=>{setTimeout(()=>venda({...cur,pessoa:"c:"+id},id),100);return true}),60)}}},
    onSubmit:async fd=>{const areas=fd.getAll("areas");if(!areas.length){toast("Escolha pelo menos uma área");return false}
      const nome=String(fd.get("nome")||"").trim();if(!nome){toast("Informe o nome");return false}
      const d={...o};delete d.id;Object.assign(d,{nome,tel:String(fd.get("tel")||"").trim(),pessoa:o.pessoa||"",modeloId:fd.get("modeloId")||"",areas,sessoes:+fd.get("sessoes")||1,precoVista:+fd.get("precoVista")||0,precoPrazo:+fd.get("precoPrazo")||0,maxParcelas:+fd.get("maxParcelas")||1,validade:fd.get("validade")||"",vendedorId:fd.get("vendedorId")||"",obs:String(fd.get("obs")||"")});
      if(n)d.criadoEm=today();const id=await save("orcamentos",n?null:o.id,d);if(!id)return false;toast(n?"Orçamento criado":"Orçamento salvo");
      if(n&&String(d.pessoa||"").startsWith("l:")){const l=lead(d.pessoa.slice(2));if(l&&ETAPA_IDX[l.etapa||"novo"]<1)await patch("leads",l.id,{etapa:"andamento",historico:[...(l.historico||[]),{em:new Date().toISOString(),texto:`Orçamento enviado: ${BRL(d.precoVista)} à vista`}]})}
      if(n)setTimeout(()=>{const no=S.orcs.find(x=>x.id===id);if(no)orcModal(no)},120)}})}

/* converte o orçamento em cliente: abre o cadastro já preenchido e liga o orçamento (e o lead) à cliente */
function converterOrc(o,depois){const l=String(o.pessoa||"").startsWith("l:")?lead(o.pessoa.slice(2)):null;
  const dup=S.clientes.find(c=>digits(o.tel).length>=10&&digits(c.tel)===digits(o.tel));
  if(dup&&!l){toast(`Já existe cliente com este WhatsApp: ${dup.nome}. O orçamento foi ligado a ela.`);patch("orcamentos",o.id,{pessoa:"c:"+dup.id});if(depois)depois(dup.id);return}
  const pre={nome:o.nome||l?.nome||"",tel:o.tel||l?.tel||"",email:l?.email||"",origem:l?.origem||"",campanha:l?.campanha||"",obs:l?.obs||""};
  cliModal(null,pre,async id=>{await patch("orcamentos",o.id,{pessoa:"c:"+id});if(l){await patch("leads",l.id,{clienteId:id});await patch("clientes",id,{leadId:l.id})}
    return depois?depois(id):false})}

/* ----- pagamentos ----- */
function pagModal(p,preCli){const n=!p;p=p?clone(p):{clienteId:preCli||"",descricao:"",valor:"",vencimento:today(),forma:"pix",status:"pendente"};
  const clis=[...S.clientes].sort((a,b)=>(a.nome||"").localeCompare(b.nome||"","pt-BR"));
  openModal({title:n?"Nova cobrança":"Editar pagamento",left:n?"":`<button type="button" class="btn danger" id="pgDel">Excluir</button>`,
    body:`<div class="fgrid">${fld("p_cli","Cliente *",`<select id="p_cli" name="clienteId" required><option value="">Selecione…</option>${clis.map(x=>opt(x.id,x.nome,x.id===p.clienteId)).join("")}</select>`)}${fld("p_desc","Descrição *",`<input type="text" id="p_desc" name="descricao" required value="${esc(p.descricao||"")}" placeholder="Ex.: sessão avulsa de buço">`)}</div>
    <div class="fgrid">${fld("p_val","Valor (R$) *",`<input type="number" id="p_val" name="valor" min="0" step="0.01" required value="${esc(p.valor)}">`)}${fld("p_venc","Vencimento",`<input type="date" id="p_venc" name="vencimento" value="${esc(p.vencimento||"")}">`)}
    ${fld("p_canal","Canal",`<select id="p_canal" name="canal">${Object.entries(CANAIS).map(([k,l])=>opt(k,CANAL_CURTO[k]+(k==="mercadopago"?" (automática)":" (manual)"),(p.canal||(n&&mpOn()?"mercadopago":"clinica"))===k)).join("")}</select>`)}${fld("p_forma","Forma",`<select id="p_forma" name="forma"><option value="">—</option>${Object.entries(FORMAS).map(([k,l])=>opt(k,l,p.forma===k)).join("")}</select>`)}${fld("p_st","Status",`<select id="p_st" name="status">${Object.entries(ST_PG).map(([k,l])=>opt(k,l,p.status===k)).join("")}</select>`)}</div>
    <div class="fgrid">${fld("p_pago","Pago em",`<input type="date" id="p_pago" name="pagoEm" value="${esc(p.pagoEm||"")}">`)}${fld("p_comp","Comprovante / ID da transação",`<input type="text" id="p_comp" name="comprovante" value="${esc(p.comprovante||"")}">`)}
    ${contas().length?fld("p_conta","Conta",`<select id="p_conta" name="contaId"><option value="">—</option>${contas().map(c=>opt(c.id,c.nome,c.id===p.contaId)).join("")}</select>`):""}</div>`,
    onOpen:()=>{const d=$("#pgDel");if(d)d.onclick=async()=>{if(!d.dataset.sure){d.dataset.sure="1";d.textContent="Confirmar exclusão";return}await logExclusao("pagamento",`${cli(p.clienteId)?.nome||"Cliente"} · ${p.descricao||""}${p.parcela?" ("+p.parcela+")":""} · ${BRL(p.valor)} · ${ST_PG[p.status]||p.status}`,{clienteId:p.clienteId||""});if(await del("pagamentos",p.id)){toast("Pagamento excluído");closeModal()}}},
    onSubmit:async fd=>{const d={...p};delete d.id;Object.assign(d,{clienteId:fd.get("clienteId"),descricao:String(fd.get("descricao")).trim(),valor:+fd.get("valor")||0,vencimento:fd.get("vencimento")||"",forma:fd.get("forma")||"",canal:fd.get("canal")||"clinica",status:fd.get("status"),pagoEm:fd.get("pagoEm")||"",comprovante:String(fd.get("comprovante")||"")});
      if(fd.has("contaId"))d.contaId=fd.get("contaId")||"";if(d.status!=="pendente"&&!d.contaId)d.contaId=contaPadrao(d.forma);
      if(d.status!=="pendente"&&!d.pagoEm)d.pagoEm=today();if(d.status==="validado"&&!d.validadoEm)d.validadoEm=today();if(n)d.criadoEm=today();
      const id=await save("pagamentos",n?null:p.id,d);if(id)toast("Pagamento salvo");return!!id}})}
function receberModal(p){const c=cli(p.clienteId);
  openModal({title:"Registrar recebimento",submit:"Marcar como pago",left:XT?XT.botaoMaquininha(p):"",
    body:`<p style="margin:0"><b>${esc(c?.nome||"")}</b> · ${esc(p.descricao||"")}${p.parcela?` (${esc(p.parcela)})`:""}</p>
    <div class="fgrid">${fld("rc_val","Valor recebido (R$)",`<input type="number" id="rc_val" name="valor" step="0.01" min="0" value="${esc(p.valor)}">`)}${fld("rc_data","Data",`<input type="date" id="rc_data" name="pagoEm" value="${today()}">`)}
    ${fld("rc_forma","Forma",`<select id="rc_forma" name="forma">${Object.entries(FORMAS).map(([k,l])=>opt(k,l,(p.forma||"pix")===k)).join("")}</select>`)}
    ${contas().length?fld("rc_conta","Entrou em",`<select id="rc_conta" name="contaId"><option value="">—</option>${contas().map(c=>opt(c.id,c.nome,c.id===(p.contaId||contaPadrao(p.forma||"pix")))).join("")}</select>`):""}</div>
    ${p.canal==="afinz"||p.canal==="pagolivre"?`<div class="note info">Cobrança pela ${esc(CANAL_CURTO[p.canal])}: confira no painel dela que o pagamento entrou e anote abaixo o código da transação.</div>`:""}${p.canal==="mercadopago"&&mpOn()?`<div class="note info">Esta parcela é do Mercado Pago e baixa sozinha quando a cliente paga. Registre à mão só se ela pagou por fora.</div>`:""}
    <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="jaValidado"> Já conferi no extrato / maquininha (marcar como validado)</label>
    ${fld("rc_comp","Comprovante / ID da transação (opcional)",`<input type="text" id="rc_comp" name="comprovante" placeholder="ID E2E do PIX, NSU ou autorização do cartão">`)}`,
    onOpen:form=>{form.addEventListener("change",e=>{if(e.target.name==="forma"&&form.contaId)form.contaId.value=contaPadrao(e.target.value)})},
    onSubmit:async fd=>{const v=fd.get("jaValidado")==="on";const ok=await patch("pagamentos",p.id,{formaPrevista:p.formaPrevista||p.forma||"",contaId:fd.get("contaId")||"",valor:+fd.get("valor")||p.valor,pagoEm:fd.get("pagoEm")||today(),forma:fd.get("forma"),comprovante:String(fd.get("comprovante")||""),status:v?"validado":"pago",...(v?{validadoEm:today()}:{})});
      if(ok)toast(v?"Pagamento validado":"Marcado como pago. Falta validar.");return ok}})}
function validarModal(p){const c=cli(p.clienteId);
  openModal({title:"Validar pagamento",submit:"Validar",
    body:`<div class="note info">Confira se o valor de <b>${BRL(p.valor)}</b> via <b>${esc(FORMAS[p.forma]||"—")}</b> em ${fmtDate(p.pagoEm)} caiu no extrato ou consta na maquininha.</div>
    <p style="margin:0"><b>${esc(c?.nome||"")}</b> · ${esc(p.descricao||"")}${p.parcela?` (${esc(p.parcela)})`:""}</p>
    ${fld("vl_comp",p.forma==="pix"?"ID da transação PIX (E2E)":p.forma==="dinheiro"?"Nº do recibo":"NSU / código de autorização",`<input type="text" id="vl_comp" name="comprovante" value="${esc(p.comprovante||"")}">`)}
    ${fld("vl_obs","Observação",`<input type="text" id="vl_obs" name="obsValidacao" value="${esc(p.obsValidacao||"")}">`)}`,
    left:`<button type="button" class="btn" id="vlBack">Voltar para pendente</button>`,
    onOpen:()=>{$("#vlBack").onclick=async()=>{if(await patch("pagamentos",p.id,{status:"pendente",pagoEm:""})){toast("Voltou para pendente");closeModal()}}},
    onSubmit:async fd=>{const ok=await patch("pagamentos",p.id,{status:"validado",validadoEm:today(),comprovante:String(fd.get("comprovante")||""),obsValidacao:String(fd.get("obsValidacao")||"")});if(ok)toast("Pagamento validado");return ok}})}

/* ----- despesas ----- */
function prodModal(p){const n=!p;p=p?clone(p):{nome:"",unidade:"un",categoria:CAT_PROD[0],minimo:"",custo:"",fornecedor:"",ativo:true,obs:""};
  const forn=[...new Set(S.fornecedores.map(f=>f.nome).filter(Boolean))].sort();
  openModal({title:n?"Novo produto":"Produto",left:n?"":`<button type="button" class="btn danger" id="prDel">Excluir</button>`,
    body:`<div class="fgrid">${fld("pr_n","Nome *",`<input type="text" id="pr_n" name="nome" required value="${esc(p.nome)}" placeholder="Ex.: Gel condutor 1 kg">`)}${fld("pr_c","Categoria",`<select id="pr_c" name="categoria">${[...new Set([...CAT_PROD,p.categoria].filter(Boolean))].map(c=>opt(c,c,p.categoria===c)).join("")}</select>`)}</div>
    <div class="fgrid">${fld("pr_u","Unidade",`<select id="pr_u" name="unidade">${[...new Set([...UNIDADES,p.unidade].filter(Boolean))].map(u=>opt(u,u,p.unidade===u)).join("")}</select>`)}${fld("pr_m","Estoque mínimo",`<input type="number" id="pr_m" name="minimo" min="0" step="0.5" value="${esc(p.minimo??"")}">`)}${fld("pr_v","Custo por unidade (R$)",`<input type="number" id="pr_v" name="custo" min="0" step="0.01" value="${esc(p.custo??"")}">`)}</div>
    <div class="fgrid">${fld("pr_cs","Consumo padrão por sessão",`<input type="number" id="pr_cs" name="consumoSessao" min="0" step="0.1" value="${esc(p.consumoSessao??"")}" placeholder="Ex.: 0,1">`)}${fld("pr_f","Fornecedor",`<input type="text" id="pr_f" name="fornecedor" list="dl_pf" value="${esc(p.fornecedor||"")}"><datalist id="dl_pf">${forn.map(f=>`<option value="${esc(f)}">`).join("")}</datalist>`)}<div class="field"><span class="flabel">Situação</span><label style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="ativo" ${p.ativo!==false?"checked":""}> Em uso</label></div></div>
    ${n?fld("pr_s","Quantidade que tem hoje",`<input type="number" id="pr_s" name="inicial" min="0" step="0.5" placeholder="0">`):""}
    ${fld("pr_o","Observações",`<textarea id="pr_o" name="obs">${esc(p.obs||"")}</textarea>`)}`,
    onOpen:()=>{const d=$("#prDel");if(d)d.onclick=async()=>{if(!d.dataset.sure){d.dataset.sure="1";d.textContent=S.movs.some(m=>m.produtoId===p.id)?"Apagar com o histórico?":"Confirmar exclusão";return}
      for(const m of S.movs.filter(m=>m.produtoId===p.id))await del("movEstoque",m.id);if(await del("produtos",p.id)){toast("Produto excluído");closeModal()}}},
    onSubmit:async fd=>{const d={...p};delete d.id;["nome","unidade","categoria","fornecedor","obs"].forEach(k=>d[k]=String(fd.get(k)||"").trim());d.minimo=fd.get("minimo")===""?"":+fd.get("minimo");d.custo=fd.get("custo")===""?"":+fd.get("custo");d.consumoSessao=fd.get("consumoSessao")===""?"":+fd.get("consumoSessao");d.ativo=fd.get("ativo")==="on";
      if(n)d.criadoEm=today();const id=await save("produtos",n?null:p.id,d);if(!id)return false;
      const ini=+fd.get("inicial")||0;if(n&&ini)await save("movEstoque",null,{produtoId:id,tipo:"ajuste",qtd:ini,data:today(),obs:"Estoque inicial",custo:d.custo||0,por:euMembro()?.nome||"",criadoEm:new Date().toISOString()});
      toast(n?"Produto cadastrado":"Produto salvo")}})}
function movModal(p,tipo){const sd=saldoProd(p.id);
  openModal({title:`${p.nome}`,submit:"Registrar",
    body:`<p style="margin:0;color:var(--muted)">Saldo atual: <b>${fmtQ(sd)} ${esc(p.unidade||"un")}</b></p>
    <div class="fgrid">${fld("mv_t","Movimento",`<select id="mv_t" name="tipo">${opt("entrada","Entrada (compra)",tipo==="entrada")}${opt("saida","Saída (uso)",tipo==="saida")}${opt("ajuste","Ajuste pela contagem",tipo==="ajuste")}</select>`)}${fld("mv_q",`<span id="mv_ql">Quantidade *</span>`,`<input type="number" id="mv_q" name="qtd" min="0" step="0.5" required>`)}${fld("mv_d","Data",`<input type="date" id="mv_d" name="data" value="${today()}">`)}</div>
    <div id="mv_ent"><div class="fgrid">${fld("mv_c","Custo por unidade (R$)",`<input type="number" id="mv_c" name="custo" min="0" step="0.01" value="${esc(p.custo??"")}">`)}${fld("mv_f","Fornecedor",`<input type="text" id="mv_f" name="fornecedor" value="${esc(p.fornecedor||"")}">`)}</div>
      <label style="display:flex;gap:8px;align-items:center;margin-top:4px"><input type="checkbox" name="lancar"> Lançar a compra como despesa paga (categoria Insumos)</label></div>
    ${fld("mv_o","Observação",`<input type="text" id="mv_o" name="obs" placeholder="Ex.: nota 123, uso da semana">`)}`,
    onOpen:form=>{const up=()=>{const t=form.tipo.value;$("#mv_ent").hidden=t!=="entrada";$("#mv_ql").textContent=t==="ajuste"?"Quantidade contada *":"Quantidade *"};up();form.tipo.addEventListener("change",up)},
    onSubmit:async fd=>{const t=fd.get("tipo");const q=+fd.get("qtd");if(!(q>=0)||(t!=="ajuste"&&!q)){toast("Informe a quantidade");return false}
      const qtd=t==="entrada"?q:t==="saida"?-q:Math.round((q-sd)*100)/100;if(t==="ajuste"&&!qtd){toast("A contagem bate com o saldo");return}
      const m={produtoId:p.id,tipo:t,qtd,data:fd.get("data")||today(),obs:String(fd.get("obs")||"").trim(),custo:t==="entrada"?(+fd.get("custo")||0):0,fornecedor:t==="entrada"?String(fd.get("fornecedor")||"").trim():"",por:euMembro()?.nome||(papelReal()==="admin"?"Administração":""),criadoEm:new Date().toISOString()};
      if(!await save("movEstoque",null,m))return false;
      if(t==="entrada"&&fd.get("lancar")==="on"&&m.custo){const cat=categorias().find(c=>c.toLowerCase().startsWith("insumo"))||"Insumos (gel, descartáveis)";
        await save("despesas",null,{descricao:`Compra: ${p.nome} (${fmtQ(q)} ${p.unidade||"un"})`,categoria:cat,fornecedor:m.fornecedor,valor:Math.round(q*m.custo*100)/100,vencimento:m.data,status:"pago",pagoEm:m.data,forma:"pix",contaId:contaPadrao("pix"),obs:m.obs,criadoEm:today()})}
      if(t==="entrada"&&m.custo&&m.custo!==+p.custo)await patch("produtos",p.id,{custo:m.custo});
      toast(t==="entrada"?"Entrada registrada":t==="saida"?"Saída registrada":"Estoque ajustado")}})}
function npsModal(x,ag){const n=!x;x=x?clone(x):{clienteId:ag?.clienteId||"",nota:null,comentario:"",data:today(),agendamentoId:ag?.id||"",profissionalId:ag?.profissionalId||""};
  const clis=[...S.clientes].sort((a,b)=>(a.nome||"").localeCompare(b.nome||"","pt-BR"));
  openModal({title:n?"Registrar avaliação":"Avaliação",left:n?"":`<button type="button" class="btn danger" id="npDel">Excluir</button>`,
    body:`<div class="fgrid">${fld("np_c","Cliente *",`<select id="np_c" name="clienteId" required><option value="">Selecione…</option>${clis.map(c=>opt(c.id,c.nome,c.id===x.clienteId)).join("")}</select>`)}${fld("np_d","Data",`<input type="date" id="np_d" name="data" value="${esc(x.data)}">`)}</div>
    <div class="field"><span class="flabel">De 0 a 10, quanto recomendaria a clínica? *</span><div class="nps-opts">${[...Array(11)].map((_,i)=>`<label class="nps-o ${npsClasse(i)}"><input type="radio" name="nota" value="${i}" ${x.nota===i?"checked":""}><span>${i}</span></label>`).join("")}</div></div>
    ${fld("np_p","Aplicadora",`<select id="np_p" name="profissionalId"><option value="">—</option>${S.config.profissionais.filter(p=>funcaoOf(p)==="aplicadora"||p.id===x.profissionalId).map(p=>opt(p.id,p.nome,p.id===x.profissionalId)).join("")}</select>`)}
    ${fld("np_o","Comentário da cliente",`<textarea id="np_o" name="comentario">${esc(x.comentario||"")}</textarea>`)}`,
    onOpen:form=>{form.clienteId.addEventListener("change",()=>{if(form.profissionalId.value)return;const l=(grupo(S.ags,"clienteId").get(form.clienteId.value)||[]).filter(a=>a.status==="realizado").sort(byHora).pop();if(l?.profissionalId)form.profissionalId.value=l.profissionalId});
      const d=$("#npDel");if(d)d.onclick=async()=>{if(!d.dataset.sure){d.dataset.sure="1";d.textContent="Confirmar exclusão";return}if(await del("nps",x.id)){toast("Avaliação excluída");closeModal()}}},
    onSubmit:async fd=>{if(fd.get("nota")===null){toast("Escolha a nota");return false}const d={...x};delete d.id;Object.assign(d,{clienteId:fd.get("clienteId"),nota:+fd.get("nota"),data:fd.get("data")||today(),profissionalId:fd.get("profissionalId")||"",comentario:String(fd.get("comentario")||"").trim()});
      if(n)d.registradoPor=euMembro()?.nome||"";const id=await save("nps",n?null:x.id,d);if(id)toast("Avaliação registrada");return!!id}})}
function campModal(){const seg0="inativas";
  openModal({title:"Nova campanha",submit:"Criar campanha",wide:true,
    body:`<div class="fgrid">${fld("cp_nome","Nome *",`<input type="text" id="cp_nome" name="nome" required value="Reativação ${esc(monthName(mesAtual()))}">`)}${fld("cp_seg","Público",`<select id="cp_seg" name="segmento">${SEGMENTOS.map(([k,l])=>opt(k,l,k===seg0)).join("")}</select>`)}</div>
    <div class="note info" id="cp_cnt"></div>
    ${fld("cp_msg","Mensagem *",`<textarea id="cp_msg" name="mensagem" required style="min-height:120px">${esc(MSG_SEG[seg0])}</textarea>`)}
    <p style="margin:0;color:var(--muted);font-size:.82rem">Use {nome} para o primeiro nome da cliente e {clinica} para o nome da clínica. O público é congelado ao criar: quem entrar depois fica para a próxima campanha.</p>`,
    onOpen:form=>{let touched=false;const nomes={inativas:"Reativação",aniversario:"Aniversariantes",acabando:"Renovação de pacote",semagenda:"Agendar sessões",prospects:"Avaliações sem venda",promotoras:"Indicações",todas:"Comunicado"};let nameTouched=false;
      const up=()=>{const k=form.segmento.value;const l=segClientes(k);$("#cp_cnt").innerHTML=`<b>${l.length}</b> cliente${l.length===1?"":"s"} com telefone neste público${l.length?": "+esc(l.slice(0,5).map(c=>(c.nome||"").split(" ")[0]).join(", "))+(l.length>5?"…":""):""}`;
        if(!touched)form.mensagem.value=MSG_SEG[k];if(!nameTouched)form.nome.value=`${nomes[k]} ${monthName(mesAtual())}`};up();
      form.segmento.addEventListener("change",up);form.mensagem.addEventListener("input",()=>touched=true);form.nome.addEventListener("input",()=>nameTouched=true)},
    onSubmit:async fd=>{const k=fd.get("segmento");const ids=segClientes(k).map(c=>c.id);if(!ids.length){toast("Ninguém neste público agora");return false}
      const id=await save("campanhas",null,{nome:String(fd.get("nome")).trim(),segmento:k,mensagem:String(fd.get("mensagem")).trim(),ids,enviados:{},criadoEm:today(),criadoPor:euMembro()?.nome||""});if(!id)return false;S.campSel=id;toast("Campanha criada")}})}

/* ---------- Nota fiscal (NFS-e Padrão Nacional, API do governo) ---------- */
const nfOn=()=>{mpOn();return !!S._ativas.nfse};
const nfAmb=()=>(S.config.nfse||{}).ambiente||"homologacao";
const nfCampo=()=>nfAmb()==="producao"?"nf":"nfTeste";
function nfseCard(){if(!S.nfse&&!S._carregNfse){S._carregNfse=true;SL.api("GET","/api/admin/nfse").then(r=>{S.nfse=r;render()}).catch(()=>{S.nfse={config:{}}})}
  const n=S.nfse;if(!n)return`<div class="card"><div class="empty">Carregando…</div></div>`;const c=n.config||{};const ct=n.certificado;const prod=c.ambiente==="producao";
  const sel=(id,nome,v,ops)=>`<select id="${id}" name="${nome}">${ops.map(([k,l])=>opt(k,l,String(v)===k)).join("")}</select>`;
  return`<div class="card"><div class="card-head"><h2>Nota fiscal de serviço (NFS-e)</h2>${!ct?`<span class="pill pendente">Falta o certificado</span>`:!ct.ok?`<span class="pill vencido">Certificado com problema</span>`:prod?`<span class="pill realizado">Emitindo notas de verdade</span>`:`<span class="pill pendente">Modo de teste</span>`}</div>
    <p style="margin:0 0 10px;color:var(--muted);max-width:75ch">A nota é emitida direto no Emissor Nacional do governo (gratuito), no padrão que o DF exige desde outubro de 2026. Em <b>Financeiro → Notas</b>, cada recebimento ganha o botão <b>Emitir nota</b>. Comece no <b>modo de teste</b>: as notas de teste não valem e não se misturam com as de verdade.</p>
    <h3 class="det-h">1. Certificado digital A1</h3>
    ${ct?ct.ok?`<div class="note ok">Certificado de <b>${esc(ct.titular)}</b>, válido até ${esc(new Date(ct.validoAte).toLocaleDateString("pt-BR"))}.${(new Date(ct.validoAte)-Date.now())/864e5<30?" <b>Vence em menos de 30 dias: renove.</b>":""}</div>`:`<div class="note bad">${esc(ct.erro)}</div>`:""}
    <div class="fgrid">${fld("nf_pfx","Arquivo do certificado (.pfx ou .p12)",`<input type="file" id="nf_pfx" accept=".pfx,.p12,application/x-pkcs12">`)}${fld("nf_sen","Senha do certificado",`<input type="password" id="nf_sen" autocomplete="off">`)}</div>
    <div class="row"><button class="btn primary" data-act="nfCert">${ct?"Trocar certificado":"Enviar certificado"}</button>${ct?`<button class="btn ghost" data-act="nfCertDel">Remover</button>`:""}<small style="color:var(--muted)">O arquivo e a senha ficam guardados cifrados no servidor e nunca aparecem na tela.</small></div>
    <h3 class="det-h">2. Dados da clínica para a nota</h3>
    <div id="nfCfgForm" class="fgrid">
      ${fld("nf_amb","Ambiente",sel("nf_amb","ambiente",c.ambiente,[["homologacao","Teste (as notas não valem)"],["producao","Produção (notas de verdade)"]]))}
      ${fld("nf_cnpj","CNPJ",`<input type="text" id="nf_cnpj" name="cnpj" inputmode="numeric" value="${esc(c.cnpj||"")}">`)}
      ${fld("nf_im","Inscrição municipal / CF-DF (se houver)",`<input type="text" id="nf_im" name="im" inputmode="numeric" value="${esc(c.im||"")}">`)}
      ${fld("nf_mun","Município (código IBGE)",`<input type="text" id="nf_mun" name="municipio" inputmode="numeric" value="${esc(c.municipio||"5300108")}"><small style="color:var(--muted)">Brasília: 5300108</small>`)}
      ${fld("nf_sn","Regime",sel("nf_sn","opSimpNac",c.opSimpNac,[["3","Simples Nacional (ME/EPP)"],["2","MEI"],["1","Não optante do Simples"]]))}
      ${fld("nf_ap","Apuração no Simples",sel("nf_ap","regApTribSN",c.regApTribSN,[["1","Tributos federais e municipal pelo Simples"],["2","Federais pelo Simples, ISS por fora"],["3","Federais e municipal por fora"]]))}
      ${fld("nf_al","Alíquota efetiva do Simples (%)",`<input type="number" step="0.01" min="0" max="40" id="nf_al" name="pTotTribSN" value="${esc(c.pTotTribSN??6)}"><small style="color:var(--muted)">Peça à contabilidade (aparece na nota como tributos aproximados)</small>`)}
      ${fld("nf_ct","Código de tributação nacional",`<input type="text" id="nf_ct" name="cTribNac" inputmode="numeric" value="${esc(c.cTribNac||"060201")}"><small style="color:var(--muted)">06.02.01: esteticistas, tratamento de pele, depilação. Confirme com a contabilidade.</small>`)}
      ${fld("nf_nbs","Código NBS (opcional)",`<input type="text" id="nf_nbs" name="cNBS" inputmode="numeric" value="${esc(c.cNBS||"")}">`)}
      ${fld("nf_se","Série da DPS",`<input type="text" id="nf_se" name="serie" inputmode="numeric" value="${esc(c.serie||"900")}">`)}
      <div style="grid-column:1/-1">${fld("nf_ds","Descrição do serviço na nota",`<input type="text" id="nf_ds" name="descricao" value="${esc(c.descricao||"")}">`)}</div>
    </div>
    <div class="row"><button class="btn primary" data-act="nfCfgSalvar">Salvar dados da nota</button></div>
    ${prod?"":`<div class="note info" style="margin-top:10px">Quando as notas de teste saírem certas, mude o ambiente para <b>Produção</b>. Antes disso, confira com a contabilidade o código de tributação e a alíquota.</div>`}</div>`}
function nfCelula(p){const f=nfCampo(),x=p[f],m=p.nf&&!p.nf.automatica?p.nf:null;
  if(m&&f==="nf")return`<span class="pill realizado">Nº ${esc(m.numero)}</span><br><small style="color:var(--muted)">${fmtDate(m.data)} · registrada à mão</small>`;
  if(!x)return`<span class="pill pendente">A emitir</span>`;
  if(x.status==="emitida")return`<span class="pill realizado">Nº ${esc(x.numero||"")}${f==="nfTeste"?" (teste)":""}</span><br><small style="color:var(--muted)">${fmtDate(x.data)}</small>`;
  if(x.status==="cancelada")return`<span class="pill cancelado">Cancelada${f==="nfTeste"?" (teste)":""}</span>`;
  if(x.status==="enviando")return`<span class="pill pendente">Envio interrompido</span>`;
  return`<span class="pill vencido" title="${esc(x.erro||"")}">Recusada</span><br><small class="neg">${esc((x.erro||"").slice(0,90))}</small>`}
function nfAcoes(p){const f=nfCampo(),x=p[f],m=p.nf&&!p.nf.automatica&&f==="nf";const on=nfOn()&&!!(S.config.nfse&&S.config.nfse.cnpj);
  if(x?.status==="emitida")return`<a class="btn sm" href="/api/pagamentos/${encodeURIComponent(p.id)}/nfse/pdf${f==="nfTeste"?"?teste=1":""}" target="_blank" rel="noopener" title="DANFSe no leiaute oficial (NT 008/2026)">PDF</a><button class="btn sm ghost" data-act="nfPortal" data-id="${esc(p.id)}" title="Abre o portal do governo para baixar o PDF de lá">Portal do governo</button><button class="btn sm ghost" data-act="nfCancelar" data-id="${esc(p.id)}">Cancelar nota</button>`;
  if(m)return`<button class="btn sm ghost" data-act="nfReg" data-id="${esc(p.id)}">Editar</button>`;
  return`${on?`<button class="btn sm primary" data-act="nfEmitir" data-id="${esc(p.id)}">${x?.status==="erro"||x?.status==="enviando"?"Tentar de novo":"Emitir nota"}</button>`:""}<button class="btn sm ${on?"ghost":"primary"}" data-act="nfReg" data-id="${esc(p.id)}">Registrar à mão</button>`}
function nfModal(p){const nf=p.nf||{};const c=cli(p.clienteId);
  openModal({title:"Nota fiscal",left:p.nf?`<button type="button" class="btn danger" id="nfDel">Remover registro</button>`:"",
    body:`<p style="margin:0"><b>${esc(c?.nome||"Cliente")}</b> · ${esc(p.descricao||"")} · ${BRL(p.valor)} · recebido em ${fmtDate(p.pagoEm)}</p>${c&&!c.cpf?`<div class="note warn">Cliente sem CPF no cadastro.</div>`:""}
    <div class="fgrid">${fld("nf_n","Número da nota *",`<input type="text" id="nf_n" name="numero" required value="${esc(nf.numero||"")}">`)}${fld("nf_d","Data de emissão",`<input type="date" id="nf_d" name="data" value="${esc(nf.data||today())}">`)}</div>`,
    onOpen:()=>{const d=$("#nfDel");if(d)d.onclick=async()=>{if(await patch("pagamentos",p.id,{nf:null})){toast("Registro removido");closeModal()}}},
    onSubmit:async fd=>{const ok=await patch("pagamentos",p.id,{nf:{numero:String(fd.get("numero")).trim(),data:fd.get("data")||today()}});if(ok)toast("Nota registrada");return ok}})}
function fornModal(f,pre={}){const n=!f;f=f?clone(f):{nome:pre.nome||"",doc:"",contato:"",tel:"",email:"",categoria:"",obs:""};
  openModal({title:n?"Novo fornecedor":"Fornecedor",left:n?"":`<button type="button" class="btn danger" id="fnDel">Excluir</button>`,
    body:`<div class="fgrid">${fld("f_nome","Nome *",`<input type="text" id="f_nome" name="nome" required value="${esc(f.nome)}">`)}${fld("f_doc","CNPJ / CPF",`<div class="row" style="flex-wrap:nowrap"><input type="text" id="f_doc" name="doc" value="${esc(f.doc||"")}" inputmode="numeric"><button type="button" class="btn sm" data-act="cnpjBuscar" title="Preencher com os dados da Receita">Buscar CNPJ</button></div>`)}</div>
    <div class="fgrid">${fld("f_cont","Pessoa de contato",`<input type="text" id="f_cont" name="contato" value="${esc(f.contato||"")}">`)}${fld("f_tel","Telefone / WhatsApp",`<input type="tel" id="f_tel" name="tel" value="${esc(f.tel||"")}">`)}${fld("f_email","E-mail",`<input type="email" id="f_email" name="email" value="${esc(f.email||"")}">`)}</div>
    ${fld("f_cat","Categoria de despesa padrão",`<select id="f_cat" name="categoria"><option value="">—</option>${[...new Set([...categorias(),f.categoria].filter(Boolean))].map(c=>opt(c,c,f.categoria===c)).join("")}</select>`)}
    ${fld("f_obs","Observações",`<textarea id="f_obs" name="obs" placeholder="Ex.: prazo de entrega, condições de pagamento">${esc(f.obs||"")}</textarea>`)}`,
    onOpen:()=>{const d=$("#fnDel");if(d)d.onclick=async()=>{if(!d.dataset.sure){d.dataset.sure="1";d.textContent="Confirmar exclusão";return}if(await del("fornecedores",f.id)){toast("Fornecedor excluído");closeModal()}}},
    onSubmit:async fd=>{const d={...f};delete d.id;["nome","doc","contato","tel","email","categoria","obs"].forEach(k=>d[k]=String(fd.get(k)||"").trim());
      if(S.fornecedores.some(x=>x.id!==f.id&&(x.nome||"").trim().toLowerCase()===d.nome.toLowerCase())){toast("Já existe um fornecedor com esse nome");return false}
      const id=await save("fornecedores",n?null:f.id,d);if(id)toast(n?"Fornecedor cadastrado":"Fornecedor salvo");return!!id}})}
function comDetModal(m,mes){const f=S.comissoes.find(c=>c.id===`${mes}_${m.id}`);const r=f?{itens:f.itens||[],base:f.valorBase,pct:f.pct,valor:f.valor,porForma:f.porForma}:comissaoCalc(m,mes+"-01",fimMes(mes));const cp=r.itens.some(i=>i.com!=null);
  openModal({title:`Comissão de ${m.nome} · ${monthName(mes)}`,submit:"",wide:true,
    body:`${f?`<div class="note info">Valores congelados no fechamento de ${fmtDate(f.fechadoEm)}.</div>`:`<div class="note info">Mês em aberto: o valor muda conforme novas vendas, recebimentos ou sessões.</div>`}${r.itens.length?`<div class="tbl-wrap"><table><thead><tr><th>Data</th><th>Item</th>${cp?`<th>Forma</th>`:""}<th class="num">Valor</th>${cp?`<th class="num">%</th><th class="num">Comissão</th>`:""}</tr></thead><tbody>${r.itens.map(i=>`<tr><td class="num">${fmtDate(i.data)}</td><td>${esc(i.desc)}</td>${cp?`<td>${esc(i.formaTxt||"—")}</td>`:""}<td class="num">${BRL(i.valor)}</td>${cp?`<td class="num">${esc(i.pct??"")}%</td><td class="num">${i.com!=null?BRL(i.com):""}</td>`:""}</tr>`).join("")}<tr class="tot"><td></td><td>Base</td>${cp?"<td></td>":""}<td class="num">${BRL(r.base)}</td>${cp?"<td></td><td></td>":""}</tr><tr class="tot"><td></td><td>Comissão (${r.porForma?"média de ":""}${esc(pctBR(r.pct))}%)</td>${cp?"<td></td><td></td><td></td>":""}<td class="num">${BRL(r.valor)}</td></tr></tbody></table></div>`:`<div class="empty">Nada no período.</div>`}`})}
const vencComissao=mes=>addMonths(mes+"-05",1);
const comStatus=f=>{if(!f)return"aberta";if(f.status==="pago")return"paga";const dp=f.despesaId&&S.despesas.find(x=>x.id===f.despesaId);if(dp)return dp.status==="pago"?"paga":"apagar";return"fechada"};
async function contaComissao(f,venc){const cat=categorias().find(c=>c.toLowerCase().startsWith("comiss"))||"Comissões";return save("despesas",null,{descricao:`Comissão de ${monthName(f.periodo)}/${f.periodo.slice(0,4)} · ${f.membroNome||""}`,categoria:cat,fornecedor:f.membroNome||"",valor:+f.valor||0,vencimento:venc,status:"pendente",forma:"pix",contaId:"",obs:f.bonus?`Inclui bonificação de ${BRL(f.bonus)}${f.bonusObs?" ("+f.bonusObs+")":""}`:"",criadoEm:today(),comissaoId:f.id})}
async function fecharComissao(m,mes,r,bonus,bobs,venc){const id=`${mes}_${m.id}`;const f={periodo:mes,membroId:m.id,membroNome:m.nome,funcao:funcaoOf(m),base:r.tipo,valorBase:r.base,pct:r.pct,porForma:!!r.porForma,valorCalc:r.valor,bonus:+bonus||0,bonusObs:bobs||"",valor:Math.round((r.valor+(+bonus||0))*100)/100,itens:r.itens.slice(0,300),status:"fechado",fechadoEm:today(),fechadoPor:euMembro()?.id||""};
  if(!await save("comissoes",id,f))return false;if(venc){const did=await contaComissao({...f,id},venc);if(did)await patch("comissoes",id,{despesaId:did})}return true}
function comFecharModal(m,mes){const r=comissaoCalc(m,mes+"-01",fimMes(mes));
  openModal({title:`Fechar comissão · ${m.nome}`,submit:"Fechar comissão",
    body:`<p style="margin:0">${esc(monthName(mes))}: ${esc(tipoBaseTxt(r.tipo,r.itens.length))}, base ${BRL(r.base)} × ${r.porForma?"média de ":""}${esc(pctBR(r.pct))}% = <b>${BRL(r.valor)}</b>${r.porForma?" (% por forma de pagamento, veja em Detalhes)":""}${r.perfil?` (perfil ${esc(r.perfil)})`:""}</p>
      <div class="fgrid">${fld("cf_b","Bonificação (R$)",`<input type="number" id="cf_b" name="bonus" step="0.01" value="0">`)}${fld("cf_o","Motivo da bonificação",`<input type="text" id="cf_o" name="bobs" placeholder="Ex.: bateu a meta">`)}</div>
      <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="conta" checked> Lançar em contas a pagar com vencimento em</label><input type="date" name="venc" value="${esc(vencComissao(mes))}" style="max-width:200px">
      <p id="cf_t" style="margin:0"></p>`,
    onOpen:form=>{const u=()=>{$("#cf_t").innerHTML=`Total a pagar: <b>${BRL(r.valor+(+form.bonus.value||0))}</b>`};form.addEventListener("input",u);u()},
    onSubmit:async fd=>{const ok=await fecharComissao(m,mes,r,+fd.get("bonus")||0,String(fd.get("bobs")||"").trim(),fd.get("conta")==="on"?(fd.get("venc")||vencComissao(mes)):"");if(ok)toast("Comissão fechada");return ok}})}
function pagarComModal(f){openModal({title:"Pagar comissão",submit:"Marcar como paga",
  body:`<p style="margin:0"><b>${esc(f.membroNome||prof(f.membroId)?.nome||"")}</b> · ${esc(monthName(f.periodo))} · ${BRL(f.valor)}</p>
  <div class="fgrid">${fld("pc_d","Pago em",`<input type="date" id="pc_d" name="pagoEm" value="${today()}">`)}${fld("pc_f","Forma",`<select id="pc_f" name="forma">${["pix","dinheiro","boleto","debito"].map(k=>opt(k,FORMAS[k],k==="pix")).join("")}</select>`)}${contas().length?fld("pc_c","Saiu de",`<select id="pc_c" name="contaId"><option value="">—</option>${contas().map(c=>opt(c.id,c.nome,c.id===contaPadrao("pix"))).join("")}</select>`):""}</div>
  <p style="margin:0;color:var(--muted)">Uma despesa paga na categoria Comissões será lançada no Financeiro.</p>`,
  onSubmit:async fd=>{const pg=fd.get("pagoEm")||today();const forma=fd.get("forma");const cat=categorias().find(c=>c.toLowerCase().startsWith("comiss"))||"Comissões";
    const ex=f.despesaId&&S.despesas.find(x=>x.id===f.despesaId);let did;if(ex){did=ex.id;if(!await patch("despesas",ex.id,{status:"pago",pagoEm:pg,forma,contaId:fd.get("contaId")||contaPadrao(forma)}))return false}
    else{did=await save("despesas",null,{descricao:`Comissão de ${monthName(f.periodo)}/${f.periodo.slice(0,4)}`,categoria:cat,fornecedor:f.membroNome||"",valor:+f.valor||0,vencimento:pg,status:"pago",pagoEm:pg,forma,contaId:fd.get("contaId")||contaPadrao(forma),obs:"",criadoEm:today(),comissaoId:f.id});if(!did)return false}
    const ok=await patch("comissoes",f.id,{status:"pago",pagoEm:pg,despesaId:did});if(ok)toast("Comissão paga");return ok}})}
const CENTROS_PADRAO=["Administrativo","Comercial e marketing","Atendimento (clínica)","Pessoal","Estrutura (aluguel, contas)"];
const centrosCusto=()=>S.config.centrosCusto&&S.config.centrosCusto.length?S.config.centrosCusto:CENTROS_PADRAO;
function despModal(x){const n=!x;x=x?clone(x):{descricao:"",categoria:categorias()[0],fornecedor:"",valor:"",vencimento:today(),status:"pendente",forma:"pix",contaId:"",obs:"",centroCusto:"",numDoc:"",numNF:""};
  const forn=[...new Set([...S.fornecedores.map(f=>f.nome),...S.despesas.map(d=>d.fornecedor)].filter(Boolean))].sort((a,b)=>a.localeCompare(b,"pt-BR"));
  openModal({title:n?"Nova despesa":"Despesa",left:n?"":`<button type="button" class="btn danger" id="dsDel">Excluir</button>`,
    body:`<div class="fgrid">${fld("d_desc","Descrição *",`<input type="text" id="d_desc" name="descricao" required value="${esc(x.descricao)}" placeholder="Ex.: aluguel de dezembro">`)}${fld("d_cat","Categoria",`<select id="d_cat" name="categoria">${[...new Set([...categorias(),x.categoria].filter(Boolean))].map(c=>opt(c,c,x.categoria===c)).join("")}</select>`)}</div>
    <div class="fgrid">${fld("d_forn","Fornecedor",`<input type="text" id="d_forn" name="fornecedor" list="dl_forn" value="${esc(x.fornecedor||"")}"><datalist id="dl_forn">${forn.map(f=>`<option value="${esc(f)}">`).join("")}</datalist>`)}${fld("d_val","Valor (R$) *",`<input type="number" id="d_val" name="valor" min="0" step="0.01" required value="${esc(x.valor)}">`)}${fld("d_venc","Vencimento *",`<input type="date" id="d_venc" name="vencimento" required value="${esc(x.vencimento)}">`)}</div>
    <div class="fgrid">${fld("d_cc","Centro de custo",`<select id="d_cc" name="centroCusto"><option value="">—</option>${[...new Set([...centrosCusto(),x.centroCusto].filter(Boolean))].map(c=>opt(c,c,x.centroCusto===c)).join("")}</select>`)}${fld("d_doc","Nº do documento",`<input type="text" id="d_doc" name="numDoc" maxlength="40" value="${esc(x.numDoc||"")}" placeholder="Boleto, recibo…">`)}${fld("d_nf","Nº da nota fiscal",`<input type="text" id="d_nf" name="numNF" maxlength="40" value="${esc(x.numNF||"")}">`)}</div>
    ${n?`<div class="fgrid">${fld("d_rep","Repetir",`<select id="d_rep" name="repetir">${[1,2,3,6,12].map(i=>opt(i,i===1?"Não repetir":`Todo mês, ${i} vezes`,false)).join("")}</select>`)}</div>`:""}
    <div class="fsec"><h3>Pagamento</h3><div class="fgrid">${fld("d_st","Status",`<select id="d_st" name="status">${opt("pendente","A pagar",x.status!=="pago")}${opt("pago","Pago",x.status==="pago")}</select>`)}${fld("d_pg","Pago em",`<input type="date" id="d_pg" name="pagoEm" value="${esc(x.pagoEm||"")}">`)}
      ${fld("d_fm","Forma prevista",`<select id="d_fm" name="forma">${Object.entries(FORMAS).filter(([k])=>k!=="recorrente").map(([k,l])=>opt(k,l,(x.formaPrevista||x.forma)===k)).join("")}</select>`)}${x.status==="pago"&&x.formaPrevista&&x.formaPrevista!==x.forma?`<div class="field"><label>Forma realizada</label><input type="text" value="${esc(FORMAS[x.forma]||"")}" disabled></div>`:""}${contas().length?fld("d_ct","Saiu de",`<select id="d_ct" name="contaId"><option value="">—</option>${contas().map(c=>opt(c.id,c.nome,c.id===x.contaId)).join("")}</select>`):""}</div></div>
    ${fld("d_obs","Observações",`<textarea id="d_obs" name="obs">${esc(x.obs||"")}</textarea>`)}${XK?XK.blocoComprovante(x):""}`,
    onOpen:form=>{form.fornecedor.addEventListener("change",()=>{const f=S.fornecedores.find(y=>(y.nome||"").trim().toLowerCase()===form.fornecedor.value.trim().toLowerCase());if(f?.categoria&&n)form.categoria.value=f.categoria});const d=$("#dsDel");if(d)d.onclick=async()=>{if(!d.dataset.sure){d.dataset.sure="1";d.textContent="Confirmar exclusão";return}await logExclusao("despesa",`${x.descricao} · ${BRL(x.valor)} · vencimento ${fmtDate(x.vencimento)}${x.status==="pago"?" · paga":""}`);if(await del("despesas",x.id)){if(x.comissaoId&&S.comissoes.some(c=>c.id===x.comissaoId))await patch("comissoes",x.comissaoId,{status:"fechado",pagoEm:"",despesaId:""});toast("Despesa excluída");closeModal()}}},
    onSubmit:async fd=>{const d={...x};delete d.id;Object.assign(d,{descricao:String(fd.get("descricao")).trim(),categoria:fd.get("categoria"),fornecedor:String(fd.get("fornecedor")||"").trim(),valor:+fd.get("valor")||0,vencimento:fd.get("vencimento"),status:fd.get("status"),pagoEm:fd.get("status")==="pago"?(fd.get("pagoEm")||today()):"",forma:fd.get("forma"),contaId:fd.get("contaId")||"",obs:String(fd.get("obs")||""),centroCusto:fd.get("centroCusto")||"",numDoc:String(fd.get("numDoc")||"").trim(),numNF:String(fd.get("numNF")||"").trim()});
      if(x.status!=="pago")d.formaPrevista=d.forma;else if(!d.formaPrevista)d.formaPrevista=d.forma;
      if(d.status==="pago"&&!d.contaId)d.contaId=contaPadrao(d.forma);
      if(!n){const id=await save("despesas",x.id,d);if(id)toast("Despesa salva");return!!id}
      const rp=+fd.get("repetir")||1;d.criadoEm=today();const gid=rp>1?uid():"";
      for(let i=0;i<rp;i++){const y={...d,vencimento:addMonths(d.vencimento,i)};if(rp>1){y.grupo=gid;y.descricao=`${d.descricao} (${i+1}/${rp})`}if(i>0){y.status="pendente";y.pagoEm=""}if(!await save("despesas",null,y))return false}
      toast(rp>1?`${rp} despesas lançadas`:"Despesa lançada")}})}
function pagarDespModal(x){openModal({title:"Pagar despesa",submit:"Marcar como paga",
    body:`<p style="margin:0"><b>${esc(x.descricao)}</b> · ${BRL(x.valor)} · vence ${fmtDate(x.vencimento)}</p>
    <div class="fgrid">${fld("pd_v","Valor pago (R$)",`<input type="number" id="pd_v" name="valor" step="0.01" min="0" value="${esc(x.valor)}">`)}${fld("pd_d","Data",`<input type="date" id="pd_d" name="pagoEm" value="${today()}">`)}
    ${fld("pd_f","Forma",`<select id="pd_f" name="forma">${Object.entries(FORMAS).filter(([k])=>k!=="recorrente").map(([k,l])=>opt(k,l,(x.forma||"pix")===k)).join("")}</select>`)}${contas().length?fld("pd_c","Saiu de",`<select id="pd_c" name="contaId"><option value="">—</option>${contas().map(c=>opt(c.id,c.nome,c.id===(x.contaId||contaPadrao(x.forma||"pix")))).join("")}</select>`):""}</div>`,
    onSubmit:async fd=>{const ok=await patch("despesas",x.id,{status:"pago",valor:+fd.get("valor")||x.valor,pagoEm:fd.get("pagoEm")||today(),forma:fd.get("forma"),formaPrevista:x.formaPrevista||x.forma||fd.get("forma"),contaId:fd.get("contaId")||contaPadrao(fd.get("forma"))});if(ok)toast("Despesa paga");return ok}})}

/* ----- bloqueio ----- */
function blqModal(b,preset={}){const n=!b;b=b?clone(b):{data:preset.date||S.agDate||today(),dataFim:"",diaInteiro:false,horaIni:"12:00",horaFim:"13:00",profissionalId:"",motivo:""};
  openModal({title:n?"Bloquear horário":"Editar bloqueio",left:n?"":`<button type="button" class="btn danger" id="blDel">Excluir</button>`,
    body:`<div class="fgrid">${fld("b_mot","Motivo *",`<input type="text" id="b_mot" name="motivo" required value="${esc(b.motivo)}" placeholder="Ex.: feriado, folga, manutenção do laser">`)}
      ${fld("b_prof","Quem fica bloqueado",`<select id="b_prof" name="profissionalId"><option value="">Clínica toda</option>${profsAgenda().map(p=>opt(p.id,p.nome,p.id===b.profissionalId)).join("")}</select>`)}</div>
    <div class="fgrid">${fld("b_d","Data *",`<input type="date" id="b_d" name="data" required value="${esc(b.data)}">`)}${fld("b_df","Até (opcional)",`<input type="date" id="b_df" name="dataFim" value="${esc(b.dataFim||"")}">`)}
      ${fld("b_hi","Das",`<input type="time" id="b_hi" name="horaIni" step="300" value="${esc(b.horaIni)}">`)}${fld("b_hf","Até as",`<input type="time" id="b_hf" name="horaFim" step="300" value="${esc(b.horaFim)}">`)}</div>
    <div class="row"><label style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="diaInteiro" id="b_di" ${b.diaInteiro?"checked":""}> Dia inteiro</label><label style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="semanal" ${b.semanal?"checked":""}> Repetir toda semana neste dia</label></div>
    <p style="margin:0;color:var(--muted);font-size:.82rem">Com "repetir toda semana", o campo "Até" vira a data final da repetição (vazio = sem fim).</p>
    <div class="notes" id="b_warn"></div>`,
    onOpen:form=>{const upd=()=>{const di=form.diaInteiro.checked;form.horaIni.disabled=di;form.horaFim.disabled=di;
        const fd=new FormData(form);const ini=fd.get("data"),fim=fd.get("dataFim")||ini;
        const hit=S.ags.filter(a=>a.data>=ini&&a.data<=fim&&a.status!=="cancelado"&&a.status!=="faltou"&&(!fd.get("profissionalId")||a.profissionalId===fd.get("profissionalId"))&&(di||(toMin(a.hora)<toMin(fd.get("horaFim"))&&toMin(a.hora)+(+a.duracao||30)>toMin(fd.get("horaIni")))));
        $("#b_warn").innerHTML=hit.length?`<div class="note warn">${hit.length} agendamento${hit.length===1?"":"s"} já marcado${hit.length===1?"":"s"} nesse período. O bloqueio não os cancela; remarque se precisar.</div>`:""};
      form.addEventListener("change",upd);upd();
      const d=$("#blDel");if(d)d.onclick=async()=>{if(!d.dataset.sure){d.dataset.sure="1";d.textContent="Confirmar exclusão";return}if(await del("bloqueios",b.id)){toast("Bloqueio excluído");closeModal()}}},
    onSubmit:async fd=>{const di=fd.get("diaInteiro")==="on";const x={motivo:String(fd.get("motivo")||"").trim(),profissionalId:fd.get("profissionalId")||"",data:fd.get("data"),dataFim:fd.get("dataFim")&&fd.get("dataFim")>fd.get("data")?fd.get("dataFim"):"",semanal:fd.get("semanal")==="on",diaInteiro:di,horaIni:di?"":fd.get("horaIni")||"",horaFim:di?"":fd.get("horaFim")||""};
      if(!di&&(!x.horaIni||!x.horaFim||toMin(x.horaFim)<=toMin(x.horaIni))){toast("Confira o horário do bloqueio");return false}
      if(n)x.criadoEm=today();const id=await save("bloqueios",n?null:b.id,x);if(id)toast(n?"Horário bloqueado":"Bloqueio salvo");return!!id}})}

/* ---------- ações ---------- */
const A={
  newAg:d=>agModal(null,{date:d.date,hora:d.hora,prof:d.prof,sala:d.sala,cli:d.cli,pkg:d.pkg}),
  openAg:d=>{const a=(grupo(S.ags,"id").get(d.id)||[]).find(x=>true);if(a)agModal(a)},
  semPkgVincular:async d=>{const pk=pkEscolhido(d.id);if(pk&&await patch("agendamentos",d.id,{pacoteId:pk,valor:null}))toast("Horário ligado ao pacote")},
  semPkgAvulsa:async d=>{if(await patch("agendamentos",d.id,{avulsa:true}))toast("Marcada como sessão avulsa")},
  semPkgTodos:()=>{const l=agsSemPacote().filter(a=>pacotesQueServem(a.clienteId,a.areas||[]).length===1).slice(0,100);if(!l.length)return;
    openModal({title:"Ligar horários aos pacotes",submit:"Ligar",body:`<p style="margin:0">${l.length} horário${l.length>1?"s":""} de clientes com <b>um pacote só</b> que serve para a sessão. Cada um passa a descontar do pacote. Quem tem mais de um pacote continua na lista, para você escolher.</p>`,
      onSubmit:async()=>{let k=0;for(const a of l){const sv=pacotesQueServem(a.clienteId,a.areas||[]);if(sv.length!==1)continue;if(!await patch("agendamentos",a.id,{pacoteId:sv[0].id,valor:null}))break;k++}toast(`${k} horário${k===1?"":"s"} ligado${k===1?"":"s"} ao pacote`)}})},
  avulsaPacote:async d=>{const p=(grupo(S.pags,"id").get(d.id)||[])[0];const pk=p&&pkEscolhido(d.id);if(!pk)return;
    if(await patch("agendamentos",p.agendamentoId,{pacoteId:pk,valor:null})&&await patch("pagamentos",p.id,{status:"cancelado",canceladoEm:today(),motivoCancel:"Sessão descontada do pacote"}))toast("Sessão descontada do pacote e cobrança cancelada")},
  avulsaCerta:async d=>{const p=(grupo(S.pags,"id").get(d.id)||[])[0];if(p&&await patch("agendamentos",p.agendamentoId,{avulsa:true}))toast("Cobrança mantida")},
  avulsaCobrar:async d=>{const a=(grupo(S.ags,"id").get(d.id)||[])[0];if(a&&!grupo(S.pags,"agendamentoId").has(a.id)&&await save("pagamentos",null,cobrancaAvulsa(a)))toast("Cobrança criada em Contas a receber")},
  avulsaNaoCobrar:async d=>{if(await patch("agendamentos",d.id,{semCobranca:true}))toast("Marcada como sem cobrança")},
  registro:d=>{const a=(grupo(S.ags,"id").get(d.id)||[]).find(x=>true);if(a)registroModal(a)},
  confirmar:async d=>{if(await patch("agendamentos",d.id,{status:"confirmado"})){toast("Confirmado");const a=(grupo(S.ags,"id").get(d.id)||[]).find(x=>true);if(a?.tipo==="avaliacao")await syncLead(a.clienteId,"confirmado","Avaliação confirmada")}},
  goDay:d=>{S.agDate=d.date;S.agMode="dia";location.hash="agenda"},
  agNav:d=>{S.agDate=addDays(S.agDate,(S.agMode==="dia"?1:7)*Number(d.d));S._scrolled=false;render()},
  agToday:()=>{S.agDate=today();S._scrolled=false;render()},
  agMode:d=>{S.agMode=d.m;render()},agGroup:d=>{S.agGroup=d.g;render()},
  newCli:()=>cliModal(null),editCli:d=>cliModal(cli(d.id)),editAnam:d=>anamModal(cli(d.id)),
  // Fora da página Clientes, a ficha abre em janela, para a pessoa não perder a tela em que estava.
  openCli:(d,e)=>{e.preventDefault();if($("#ovl"))closeModal();S.cliTab="resumo";if(S.view!=="clientes")return abrirJan("ficha",d.id);S.jan=null;S.selCli=d.id;render();window.scrollTo(0,0)},
  agFicha:d=>{const a=(grupo(S.ags,"id").get(d.id)||[])[0];if(!a)return;if(!cli(a.clienteId)||!pode("clientes"))return agModal(a);S.cliTab="resumo";abrirJan("ficha",a.clienteId,{ag:a.id})},
  janFechar:fecharJan,janPagina:()=>{S.selCli=S.jan.id;S.jan=null;if(location.hash!=="#clientes")location.hash="clientes";else render();window.scrollTo(0,0)},
  vencTodas:()=>loteModal(vencidasPags(S.jan.id)),comNovo:()=>comModal(null),
  cliLimpa:()=>{Object.assign(S,{cliSearch:"",cliFil:"",cliOri:"",cfPac:"",cfSaldo:"",cfVis:"",cfVenc:"",cfApl:""});render()},pkLimpa:()=>{Object.assign(S,{pkQ:"",pkTipo:"",pkVal:"",pkSaldo:""});render()},
  backCli:()=>{S.selCli=null;render()},cliTab:d=>{S.cliTab=d.t;render()},
  newPkg:d=>pkgModal(null,d.cli),editPkg:d=>pkgModal((grupo(S.pacotes,"id").get(d.id)||[]).find(x=>true)),pkgFilter:d=>{S.pkgFilter=d.f;render()},
  newPag:d=>pagModal(null,d.cli),editPag:d=>pagModal((grupo(S.pags,"id").get(d.id)||[]).find(x=>true)),
  pagar:d=>receberModal((grupo(S.pags,"id").get(d.id)||[]).find(x=>true)),validar:d=>validarModal((grupo(S.pags,"id").get(d.id)||[]).find(x=>true)),
  pnSes:d=>{S.pnSes=d.f;S.pnMais=false;render()},pnMais:()=>{S.pnMais=true;render()},pnTab:d=>{S.pnTab=d.t;render()},pagIr:d=>{S.pagStatus=d.f;S.pagSel=[];S.pagLim=100;if(location.hash!=="#pagamentos")location.hash="pagamentos";else render()},pagFiltTog:()=>{S.pagFiltAberto=!S.pagFiltAberto;render()},vdFiltTog:()=>{S.vdFiltAberto=!S.vdFiltAberto;render()},pagPlano:()=>{S.pagPlano=!S.pagPlano;render()},pagGrupo:d=>abrirJan("venc",d.id),pagStatus:d=>{S.pagLim=100;S.pagStatus=d.f;S.pagSel=[];render()},pagLimpa:()=>{S.pagDe="";S.pagAte="";render()},pagSelLimpa:()=>{S.pagSel=[];render()},pagLote:()=>loteModal(),
  ldCsv:()=>{const l=leadsFiltrados();baixarCSV(`Leads ${today()}`,[["Cadastro","d"],["Nome","t"],["Telefone","t"],["E-mail","t"],["Mídia","t"],["Campanha","t"],["Temperatura","t"],["Etapa","t"],["Responsável","t"],["Cadastrado por","t"],["Próximo contato","d"],["Último contato","d"],["Motivo do descarte","t"],["Cupom do site","t"],["Situação do cupom","t"]],l.map(x=>[x.criadoEm,x.nome,x.tel||"",x.email||"",x.origem||"",x.campanha||"",TEMPS[x.temperatura]||"",ETAPAS[ETAPA_IDX[x.etapa||"novo"]]?.[1]||"",prof(x.responsavelId)?.nome||"",x.cadastradoPor||"",x.proximoContato||"",x.ultimoContato||"",x.motivoDescarte||"",x.cupomSite?.codigo||"",cupomLead(x)?.txt||""]))},
  pagCsv:()=>{const l=pagsFiltradas();baixarCSV(`Contas a receber ${today()}`,[["Vencimento","d"],["Cliente","t"],["CPF","t"],["Descrição","t"],["Parcela","t"],["Forma prevista","t"],["Forma","t"],["Valor","$"],["Status","t"],["Pago em","d"],["Dias de atraso","n"],["Comprovante","t"]],l.map(p=>[p.vencimento,cli(p.clienteId)?.nome||"",cli(p.clienteId)?.cpf||"",p.descricao||"",p.parcela||"",FORMAS[p.formaPrevista]||"",FORMAS[p.forma]||"",+p.valor||0,pagStatus(p)==="vencido"?"Vencido":ST_PG[p.status]||p.status,p.pagoEm||"",pagStatus(p)==="vencido"?diasAtraso(p.vencimento):"",p.comprovante||""]))},
  cfgTab:d=>{S.cfgTab=d.t;render()},
  cfgGo:d=>{S.cfgTab=d.t;if(d.sub)S.intSub=d.sub;location.hash="config"},
  intSub:d=>{S.intSub=d.t;render()},
  finTab:d=>{S.finTab=d.t;{const g={resumo:"geral",caixa:"geral",fluxo:"geral",inad:"receber",contas:"receber",pagar:"pagar",comissoes:"pagar",fornecedores:"pagar",dre:"contab",margem:"contab",notas:"contab",fechamento:"contab"}[d.t];if(g){S.finUlt=S.finUlt||{};S.finUlt[g]=d.t}}render()},finDesp:d=>{S.finDesp=d.f;render()},finConta:d=>{S.finConta=d.id;render()},
  finDay:d=>{S.finDate=addDays(S.finDate,+d.d);render()},
  newDesp:()=>despModal(null),openDesp:d=>{const x=S.despesas.find(y=>y.id===d.id);if(x)despModal(x)},pagarDesp:d=>{const x=S.despesas.find(y=>y.id===d.id);if(x)pagarDespModal(x)},
  fecharCaixa:async()=>{const d=S.finDate;const ent=S.pags.filter(p=>recebido(p)&&p.pagoEm===d);const sai=S.despesas.filter(x=>x.status==="pago"&&x.pagoEm===d);
    const troco=+($("#cxTroco")?.value||0);const esp=Math.round((troco+sumV(ent.filter(p=>p.forma==="dinheiro"))-sumV(sai.filter(x=>x.forma==="dinheiro")))*100)/100;const cont=+($("#cxCont")?.value||0);
    const porForma={};Object.keys(FORMAS).forEach(k=>{const v=sumV(ent.filter(p=>p.forma===k));if(v)porForma[k]=v});
    if(await save("fechamentos",d,{data:d,entradas:sumV(ent),saidas:sumV(sai),saldo:sumV(ent)-sumV(sai),porForma,troco,dinheiroEsperado:esp,contado:cont,diferenca:Math.round((cont-esp)*100)/100,obs:String($("#cxObs")?.value||""),fechadoEm:new Date().toISOString(),fechadoPor:euMembro()?.id||""}))toast(Math.abs(cont-esp)>.009?`Caixa fechado com diferença de ${BRL(cont-esp)}`:"Caixa fechado")},
  reabrirCaixa:async()=>{if(await del("fechamentos",S.finDate))toast("Caixa reaberto")},
  comDet:d=>{const m=prof(d.id);if(m)comDetModal(m,S.finMes||mesAtual())},
  comFechar:d=>{const m=prof(d.id);if(m)comFecharModal(m,S.finMes||mesAtual())},
  comFecharTodas:async()=>{const mes=S.finMes||mesAtual();let k=0;for(const m of comissionados()){if(S.comissoes.some(c=>c.id===`${mes}_${m.id}`))continue;const r=comissaoCalc(m,mes+"-01",fimMes(mes));if(!(r.valor>0))continue;if(await fecharComissao(m,mes,r,0,"",vencComissao(mes)))k++}toast(k?`${k} comissõe${k>1?"s":""} fechada${k>1?"s":""} e lançada${k>1?"s":""} em contas a pagar`.replace("comissõe fechada e lançada","comissão fechada e lançada"):"Nada para fechar")},
  comConta:async d=>{const f=S.comissoes.find(c=>c.id===d.id);if(!f)return;const did=await contaComissao(f,vencComissao(f.periodo));if(did&&await patch("comissoes",f.id,{despesaId:did}))toast("Lançada em contas a pagar")},
  comReabrir:async d=>{const f=S.comissoes.find(c=>c.id===d.id);const dp=f?.despesaId&&S.despesas.find(x=>x.id===f.despesaId);if(dp&&dp.status==="pago"){toast("A conta desta comissão já foi paga. Estorne a despesa antes de reabrir.");return}if(dp)await del("despesas",dp.id);if(await del("comissoes",d.id))toast("Comissão reaberta")},
  comPagar:d=>{const f=S.comissoes.find(c=>c.id===d.id);if(f)pagarComModal(f)},
  newForn:d=>fornModal(null,{nome:d.nome||""}),openForn:d=>{const f=S.fornecedores.find(x=>x.id===d.id);if(f)fornModal(f)},
  newProd:()=>prodModal(null),editProd:d=>{const p=prodById(d.id);if(p)prodModal(p)},movProd:d=>{const p=prodById(d.id);if(p)movModal(p,d.t)},
  delMov:async d=>{const b=document.querySelector(`[data-act=delMov][data-id="${CSS.escape(d.id)}"]`);if(b&&!b.dataset.sure){b.dataset.sure="1";b.textContent="Confirmar";return}if(await del("movEstoque",d.id))toast("Movimentação apagada")},
  rcTab:d=>{S.rcTab=d.t;render()},npsPer:d=>{S.npsPer=+d.p;render()},
  newNps:d=>npsModal(null,d.ag?(grupo(S.ags,"id").get(d.ag)||[]).find(a=>true):null),editNps:d=>{const x=S.nps.find(n=>n.id===d.id);if(x)npsModal(x)},
  newCamp:()=>campModal(),campSel:d=>{S.campSel=d.id;render()},
  campEnv:d=>{const c=S.campanhas.find(x=>x.id===d.c);if(c)patch("campanhas",c.id,{enviados:{...(c.enviados||{}),[d.id]:today()}})},
  campDesm:d=>{const c=S.campanhas.find(x=>x.id===d.c);if(!c)return;const e={...(c.enviados||{})};delete e[d.id];patch("campanhas",c.id,{enviados:e})},
  delCamp:async d=>{const b=$("#delCampB");if(b&&!b.dataset.sure){b.dataset.sure="1";b.textContent="Confirmar exclusão";return}if(await del("campanhas",d.id)){S.campSel="";toast("Campanha excluída")}},
  nfReg:d=>{const p=(grupo(S.pags,"id").get(d.id)||[]).find(x=>true);if(p)nfModal(p)},
  nfCsv:()=>{const mes=S.finMes||mesAtual();const R=relDados("notas",mes+"-01",fimMes(mes));baixarCSV(`Notas fiscais ${mes}`,R.cols,R.rows,R.tot)},
  relCat:d=>{S.relTab=d.id;render()},relPer:d=>{S.relDe=d.de;S.relAte=d.ate;render()},relVendas:()=>{S.relTab="vendas";S.relDe=today().slice(0,8)+"01";S.relAte=today()},
  relCsv:()=>{let de=S.relDe,ate=S.relAte;if(de>ate)[de,ate]=[ate,de];const k=REL.some(r=>r[0]===S.relTab)?S.relTab:"indicadores";const R=relDados(k,de,ate);baixarCSV(`${REL.find(r=>r[0]===k)[1]} ${de} a ${ate}`,R.cols,R.rows,R.tot)},
  dreCsv:()=>{const mes=S.finMes||mesAtual();const d=dreDados(mes);baixarCSV(`DRE ${d.meses[0]} a ${mes}`,[["Linha","t"],...d.meses.map(m=>[`${monthName(m)}/${m.slice(0,4)}`,"$"]),["3 meses","$"]],d.linhas.map(l=>[(l.cls==="sub"?"   ":"")+l.nome+(l.pct?" (%)":""),...l.v]),null)},
  comTab:d=>{S.comTab=d.t;if(d.go)location.hash="comercial";render()},comPer:d=>{S.comPer=d.p;render()},
  newLead:()=>leadModal(null),openLead:d=>{const l=lead(d.id);if(l)leadModal(l)},
  newOrc:()=>orcModal(null),openOrc:d=>{const o=S.orcs.find(x=>x.id===d.id);if(o)orcModal(o)},
  newVenda:()=>vendaModal(),
  vdTab:d=>{S.vdTab=d.t;if(d.go&&location.hash!=="#pacotes")location.hash="pacotes";else render()},vdTodos:()=>{S.vdMes=S.vdMes?"":today().slice(0,7);render()},
  openVenda:d=>{const v=venda(d.id);if(v)vendaDetModal(v);else toast("Venda não encontrada")},
  assinarVenda:d=>{const v=venda(d.id);if(v){closeModal();contratoModal(v)}},verContratoVenda:d=>{const v=venda(d.id);if(v){closeModal();verContratoModal(v)}},
  cancVenda:d=>{const v=venda(d.id);if(v){closeModal();cancVendaModal(v)}},renegVenda:d=>{const v=venda(d.id);if(v){closeModal();renegModal(v)}},
  extraSes:d=>{const p=(grupo(S.pacotes,"id").get(d.id)||[]).find(x=>true);if(p){closeModal();extraSesModal(p)}},
  vdCsv:()=>{const q=S.vdQ.trim().toLowerCase();const l=vendasLista().filter(r=>(!S.vdOri||(S.vdOri==="imp")===!!r.imp)&&(!S.vdMes||r.data.startsWith(S.vdMes))&&(!S.vdSt||r.st===S.vdSt)&&(!S.vdVend||r.vends.includes(S.vdVend))&&(!q||(cli(r.clienteId)?.nome||"").toLowerCase().includes(q)||r.desc.toLowerCase().includes(q)));
    baixarCSV(`Vendas ${S.vdMes||"todas"}`,[["Data","t"],["Cliente","t"],["Itens","t"],["Tipo","t"],["Vendedora","t"],["Total","$"],["Status","t"],["Contrato","t"]],l.map(r=>[fmtDate(r.data),cli(r.clienteId)?.nome||"",r.desc,TIPO_VENDA[r.tipo]||"",r.vends.map(i=>prof(i)?.nome).filter(Boolean).join(", "),r.total,VST[r.st],!r.contrato?"":r.contrato.status==="assinado"?"Assinado":"Pendente"]))},
  assinar:d=>{const p=(grupo(S.pacotes,"id").get(d.id)||[]).find(x=>true);if(p)contratoModal(p)},verContrato:d=>{const p=(grupo(S.pacotes,"id").get(d.id)||[]).find(x=>true);if(p)verContratoModal(p)},
  compareceu:async d=>{const a=(grupo(S.ags,"id").get(d.id)||[]).find(x=>true);if(!a)return;if(await patch("agendamentos",a.id,{status:"realizado"})){toast("Comparecimento registrado");await syncLead(a.clienteId,"compareceu","Compareceu à avaliação")}},
  ctReset:d=>{if(S.cfgDraft){if(d.k==="termoModelo")S.cfgDraft.termoModelo=TERMO_PADRAO;else S.cfgDraft.contratoModelo=CONTRATO_PADRAO;render()}},
  verComo:d=>{S.verComo=d.r||"";render()},
  buscaHor:()=>buscaHorModal(),agCli:()=>agCliModal(),multiAg:d=>{closeModal();multiAgModal({cli:d.cli})},
  pickHor:d=>{closeModal();agModal(null,{date:d.date,hora:d.hora,prof:d.prof,cli:d.cli,pkg:d.cli?((grupo(S.pacotes,"clienteId").get(d.cli)||[]).find(p=>pacoteAtivo(p))?.id||""):""})},
  horProf:d=>horProfModal(+d.i),dadosProf:d=>dadosProfModal(+d.i),
  cliCsv:()=>{const l=cliFiltradas();baixarCSV(`Clientes ${today()}`,CLI_CSV_COLS,cliCsvRows(l))},impCli:()=>importCliModal(),
  newBlk:d=>blqModal(null,{date:d.date}),openBlk:d=>{const b=S.bloqueios.find(x=>x.id===d.id);if(b)blqModal(b)},
  ...ACOES_EXTRAS,
  sendReq:async()=>{const nome=($("#reqNome")?.value||"").trim();if(!nome){toast("Informe seu nome");return}if(!S.me?.id)return;
    if(await save("solicitacoes",S.me.id,{nome,criadoEm:today()}))toast("Pedido enviado")},
  cancelReq:async()=>{if(S.me?.id&&await del("solicitacoes",S.me.id))toast("Pedido cancelado")},
  linkReq:async d=>{const sel=document.getElementById("lk_"+d.id);const pid=sel?.value;if(!pid)return;
    const list=clone(S.config.profissionais).map(p=>p.userId===d.id?{...p,userId:""}:p).map(p=>p.id===pid?{...p,userId:d.id}:p);
    if(await patch("config","clinica",{profissionais:list})){if(S.cfgDraft)S.cfgDraft.profissionais.forEach(p=>{if(p.userId===d.id)p.userId="";if(p.id===pid)p.userId=d.id});await del("solicitacoes",d.id);toast("Acesso liberado");render()}},
  rejectReq:async d=>{if(await del("solicitacoes",d.id))toast("Pedido recusado")},
  unlink:async d=>{const list=clone(S.config.profissionais).map(p=>p.id===d.id?{...p,userId:""}:p);
    if(await patch("config","clinica",{profissionais:list})){if(S.cfgDraft){const m=S.cfgDraft.profissionais.find(p=>p.id===d.id);if(m)m.userId=""}toast("Conta desvinculada");render()}},
  cfgAdd:d=>{const x={id:uid()};if(d.k==="contas"){x.tipo="banco";x.saldoInicial=0;S.cfgDraft.contas=S.cfgDraft.contas||[]}if(d.k==="profissionais"){if(S.eqFiltro==="inativas")S.eqFiltro="ativas";x.cor=["#0D7A72","#C23E69","#2A64A8","#A86B12","#6B4FB8"][S.cfgDraft.profissionais.length%5];x.funcao="aplicadora";x.ativo=true}if(d.k==="areas"){x.preco=0;x.duracao=15;S.catSub="areas";S.catAq=""}
    if(d.k==="pacotesModelo")Object.assign(x,{nome:"",areas:[],sessoes:10,precoVista:"",precoPrazo:"",maxParcelas:10});if(d.k==="perfisComissao"){x.nome="";x.faixasTxt="";x.pctForma={};S.cfgDraft.perfisComissao=S.cfgDraft.perfisComissao||[]}S.cfgDraft[d.k].push(x);render()},
  cfgDel:d=>{const k=d.k,i=+d.i;const it=S.cfgDraft[k][i];const used=k==="profissionais"?S.ags.some(a=>a.profissionalId===it.id):k==="salas"?S.ags.some(a=>a.salaId===it.id):k==="pacotesModelo"||k==="perfisComissao"?false:k==="contas"?(S.pags.some(p=>p.contaId===it.id)||S.despesas.some(x=>x.contaId===it.id)):S.ags.some(a=>(a.areas||[]).includes(it.id))||S.pacotes.some(p=>(p.areas||[]).includes(it.id));
    if(used)toast(k==="contas"?"Conta com movimentos. Eles passam para “sem conta”.":"Item usado em agendamentos. O histórico mostrará “removido”.");S.cfgDraft[k].splice(i,1);render()},
  cfgReset:()=>{S.cfgDraft=null;render()},
  atualizarVersao:()=>location.reload(),
  catMais:d=>{S[d.k]=true;render()},
  excluirLote:d=>excluirLoteModal(d.t),vdSelLimpa:()=>{S.vdSel=[];render()},
  ordenar:d=>{const cur=S.ord[d.k];S.ord[d.k]={c:d.c,d:cur&&cur.c===d.c?-cur.d:1};S.pg[d.k]=0;render()},
  irPag:d=>{S.pg[d.k]=Math.max(0,+d.pg||0);render();const m=$("#main");const pg=m&&m.querySelector(`.pager[data-k="${d.k}"]`);const alvo=pg&&pg.parentNode.querySelector(".tbl-wrap,.pkgs,.list");if(alvo&&alvo.getBoundingClientRect().top<0)alvo.scrollIntoView({block:"start"})},
  verMais:d=>{if(/^[a-zA-Z]+Lim$/.test(d.k)){S[d.k]=(S[d.k]||+d.b||100)+200;render()}},
  catSub:d=>{S.catSub=d.k;render()},
  siteSub:d=>{S.siteSub=d.k;render()},
  pedDirVer:d=>{const x=(S.pedDir||[]).find(p=>p.id===d.id);if(!x)return;openModal({title:`Pedido ${x.protocolo}`,submit:"Fechar",body:`<dl style="display:grid;grid-template-columns:max-content 1fr;gap:6px 14px;margin:0">${[["Pedido",x.tipoNome||x.tipo],["Recebido em",new Date(x.criadoEm).toLocaleString("pt-BR")],["Prazo para responder",fmtDate(x.prazo)],["Nome",x.nome],["E-mail",x.email],["WhatsApp",x.tel],["CPF",x.cpf],["Compra/pedido",x.pedido],["Mensagem",x.mensagem],["Ficha da cliente",x.clienteId?(S.clientes.find(c=>c.id===x.clienteId)?.nome||"encontrada"):"não encontrada pelo CPF/telefone"]].filter(([,v])=>v).map(([k,v])=>`<dt style="color:var(--muted)">${esc(k)}</dt><dd style="margin:0;white-space:pre-wrap">${esc(v)}</dd>`).join("")}</dl>`,onSubmit:()=>true})},
  catPkg:d=>{const novo=d.i==null||d.i==="";const m=novo?{nome:"",areas:[],sessoes:10,precoVista:"",precoPrazo:"",maxParcelas:10}:S.cfgDraft.pacotesModelo[+d.i];if(!m)return;
    const precoA=id=>+(S.cfgDraft.areas.find(a=>a.id===id)?.preco)||0;
    openModal({title:novo?"Novo pacote de venda":"Pacote de venda",wide:true,submit:"Salvar pacote",left:novo?"":`<button type="button" class="btn danger" id="catPkgDel">Remover pacote</button>`,
      body:`${fld("pm_n","Nome do pacote *",`<input type="text" id="pm_n" name="nome" value="${esc(m.nome||"")}" placeholder="Ex.: Axilas 10 sessões" required>`)}
      <div class="fgrid">${fld("pm_s","Sessões",`<input type="number" id="pm_s" name="sessoes" value="${esc(m.sessoes??"")}" min="1">`)}${fld("pm_v","À vista (R$)",`<input type="number" id="pm_v" name="precoVista" value="${esc(m.precoVista??"")}" min="0" step="0.01">`)}${fld("pm_p","Parcelado (R$)",`<input type="number" id="pm_p" name="precoPrazo" value="${esc(m.precoPrazo??"")}" min="0" step="0.01">`)}${fld("pm_x","Parcelas (até)",`<input type="number" id="pm_x" name="maxParcelas" value="${esc(m.maxParcelas??"")}" min="1" max="24">`)}</div>
      <div class="fgrid">${fld("pm_v2","Tabela 2: à vista (R$)",`<input type="number" id="pm_v2" name="precoVista2" value="${esc(m.precoVista2??"")}" min="0" step="0.01" placeholder="opcional">`)}${fld("pm_p2","Tabela 2: parcelado (R$)",`<input type="number" id="pm_p2" name="precoPrazo2" value="${esc(m.precoPrazo2??"")}" min="0" step="0.01" placeholder="opcional">`)}</div>
      <div class="row" style="gap:18px;margin:2px 0 8px"><label style="display:flex;gap:6px;align-items:center"><input type="checkbox" name="permiteDesconto" ${m.semDesconto?"":"checked"}> Permite desconto</label><label style="display:flex;gap:6px;align-items:center"><input type="checkbox" name="permiteRecorrente" ${m.semRecorrente?"":"checked"}> Permite recorrente no cartão</label><label style="display:flex;gap:6px;align-items:center" title="Sessões ilimitadas, sem validade. Não aparece no site (venda só na clínica)."><input type="checkbox" name="vitalicio" ${m.vitalicio?"checked":""}> Vitalício (sessões ilimitadas)</label><label style="display:flex;gap:6px;align-items:center" title="Aparece na seção Promoções do site, separado dos pacotes normais."><input type="checkbox" name="promocional" ${m.promocional||/promocional/i.test(m.nome||"")?"checked":""}> Pacote promocional (seção Promoções do site)</label><label style="display:flex;gap:6px;align-items:center" title="O selo vai sozinho para o pacote mais vendido de cada lista. Esta marca só vale enquanto a lista ainda não tem vendas suficientes."><input type="checkbox" name="maisEscolhido" ${m.maisEscolhido?"checked":""}> Selo “Mais escolhido” no site (enquanto não há vendas para comparar)</label></div>
      <p style="margin:0 0 10px;color:var(--muted);font-size:.85rem">O preço parcelado vale para cartão, recorrente ou boleto em mais de 1x. A tabela 2 é escolhida na venda (ex.: promoção ou parceria). Sem desconto, só a administração pode vender abaixo da tabela.</p>
      <div class="field"><span class="flabel">Áreas do pacote</span>${pickList(S.cfgDraft.areas,{attr:'name="areas"',sel:m.areas,label:a=>`${a.nome} · ${BRL(a.preco)}`})}</div>
      <small id="pm_desc" style="color:var(--muted)"></small>`,
      onOpen:form=>{const upd=()=>{const fd=new FormData(form);const av=fd.getAll("areas").reduce((s,id)=>s+precoA(id),0)*(+fd.get("sessoes")||0);const v=+fd.get("precoVista")||0;$("#pm_desc").textContent=av&&v?`Avulso sairia ${BRL(av)}; à vista dá ${Math.round((1-v/av)*100)}% de desconto.`:""};form.addEventListener("input",upd);form.addEventListener("change",upd);upd();
        const del=$("#catPkgDel");if(del)del.onclick=async()=>{if(!confirm(`Remover o pacote "${m.nome||"sem nome"}" da tabela de preços? As vendas já feitas não mudam.`))return;S.cfgDraft.pacotesModelo.splice(+d.i,1);closeModal();if(!await A.cfgSave())render()}},
      onSubmit:async fd=>{const x={...m,nome:String(fd.get("nome")||"").trim(),sessoes:fd.get("sessoes"),precoVista:fd.get("precoVista"),precoPrazo:fd.get("precoPrazo"),maxParcelas:fd.get("maxParcelas"),areas:fd.getAll("areas"),precoVista2:fd.get("precoVista2")===""?"":+fd.get("precoVista2"),precoPrazo2:fd.get("precoPrazo2")===""?"":+fd.get("precoPrazo2"),semDesconto:!fd.get("permiteDesconto"),semRecorrente:!fd.get("permiteRecorrente"),vitalicio:!!fd.get("vitalicio"),promocional:!!fd.get("promocional"),maisEscolhido:!!fd.get("maisEscolhido")};
        if(!x.areas.length&&!confirm("Este pacote está sem área. Salvar assim mesmo?"))return false;
        if(novo){x.id=uid();S.cfgDraft.pacotesModelo.unshift(x)}else S.cfgDraft.pacotesModelo[+d.i]=x;
        if(await A.cfgSave())return true;render();return true}})},
  cfgSave:async()=>{const d=clone(S.cfgDraft);["profissionais","salas","areas","pacotesModelo","contas","perfisComissao"].forEach(k=>d[k]=(d[k]||[]).filter(x=>String(x.nome||"").trim()));
    if(typeof d.origensTxt==="string"){d.origens=d.origensTxt.split("\n").map(x=>x.trim()).filter(Boolean)}delete d.origensTxt;if(typeof d.campanhasTxt==="string"){d.campanhasMkt=d.campanhasTxt.split("\n").map(x=>x.trim()).filter(Boolean)}delete d.campanhasTxt;
    d.contas.forEach(c=>{c.saldoInicial=+c.saldoInicial||0;c.tipo=c.tipo||"banco"});d.metaMensal=+d.metaMensal||0;d.trocoInicial=+d.trocoInicial||0;d.intervaloSessoes=+d.intervaloSessoes||30;
    if(typeof d.categoriasTxt==="string"){d.categoriasDespesa=d.categoriasTxt.split("\n").map(x=>x.trim()).filter(Boolean)}delete d.categoriasTxt;if(typeof d.centrosTxt==="string"){d.centrosCusto=d.centrosTxt.split("\n").map(x=>x.trim()).filter(Boolean)}delete d.centrosTxt;if(typeof d.motivosCancTxt==="string"){d.motivosCancAg=d.motivosCancTxt.split("\n").map(x=>x.trim()).filter(Boolean)}delete d.motivosCancTxt;d.areas.forEach(a=>{a.preco=+a.preco||0;a.duracao=+a.duracao||15;if(a.preco2===""||a.preco2==null)delete a.preco2;else a.preco2=+a.preco2||0});
    d.profissionais.forEach(p=>{p.funcao=funcaoOf(p);p.comissao=p.comissao===""||p.comissao==null?null:+p.comissao;p.metaVendas=p.metaVendas===""||p.metaVendas==null?null:Math.max(0,+p.metaVendas||0);p.ativo=p.ativo!==false;p.userId=S.config.profissionais.find(o=>o.id===p.id)?.userId||p.userId||""});
    d.pacotesModelo.forEach(m=>{m.sessoes=+m.sessoes||1;m.precoVista=+m.precoVista||0;m.precoPrazo=+m.precoPrazo||0;m.maxParcelas=+m.maxParcelas||1});
    if(d.site){const sA=S.config.site||{};if((+d.site.notaGoogle||0)!==(+sA.notaGoogle||0)||(+d.site.avaliacoesGoogle||0)!==(+sA.avaliacoesGoogle||0)){if((d.site.notaGoogleEm||"")===(sA.notaGoogleEm||""))d.site.notaGoogleEm=today()}
    d.site.umPrecoPorPacote=d.site.umPrecoPorPacote===true;["aparelho","textoDor"].forEach(k=>{d.site[k]=String(d.site[k]||"").trim()});["remarcarHoras","validadeMeses","multaCancelamentoPct","prazoReembolsoDias","avulsaAPartirDe","notaGoogle","avaliacoesGoogle"].forEach(k=>{const v=Number(d.site[k]);d.site[k]=d.site[k]!==""&&Number.isFinite(v)?Math.max(0,v):SITE_PADRAO[k]});d.site.multaCancelamentoPct=Math.min(20,d.site.multaCancelamentoPct);d.site.prazoReembolsoDias=Math.max(1,Math.min(30,d.site.prazoReembolsoDias));["metaPixelId","googleAnalyticsId","gtmId","encarregadoEmail","bairro","cep","areasAtendidas","perfilGoogle","googleVerificacao","bingVerificacao","tituloGoogle","descricaoGoogle"].forEach(k=>{d.site[k]=String(d.site[k]||"").trim()});
    ["antecedenciaHoras","diasAgenda","reservaMinutos","intervaloMinDias","passoMinutos"].forEach(k=>{const v=Number(d.site[k]);d.site[k]=d.site[k]!==""&&Number.isFinite(v)?Math.max(0,v):SITE_PADRAO[k]});d.site.diasAgenda=Math.min(120,d.site.diasAgenda);d.site.reservaMinutos=Math.max(10,d.site.reservaMinutos);d.site.passoMinutos=Math.max(10,d.site.passoMinutos)}
    for(let i=0;i<7;i++){const h=d.horarios[i];if(h.aberto&&toMin(h.fim)<=toMin(h.ini)){toast(`Confira o horário de ${DIAS[i]}`);return false}}
    if(S.verComo){toast("Volte para a visão de administração para salvar");return false}
    if(await save("config","clinica",d)){S.cfgDraft=null;toast("Configurações salvas");render();return true}return false}
};
/* Missões, notificações, conciliação, maquininha e integrações novas (public/js/extras.js). */
const XT=window.SLExtras?window.SLExtras({S,A,abrirJan:(t,id)=>abrirJan(t,id),fecharJan:()=>fecharJan(),lembrar:h=>{if(XAv)XAv.lembrar(h)},esc,opt,fld,toast,render,openModal,closeModal,today,addDays,fmtDate,BRL,pode,papel,papelReal,euMembro,cli,lead,patch,save,del,initials,digits,waTo}):null;
V.missoes=()=>XT?XT.viewMissoes():"";
const XC=window.SLConversas?window.SLConversas({S,A,esc,opt,fld,toast,render,pode,papelReal,cli}):null;
const XA=window.SLAgentes?window.SLAgentes({S,A,esc,opt,fld,toast,render,openModal,papelReal,cardRobo:()=>XC?XC.cardRobo():""}):null;
V.conversas=()=>XC?XC.viewConversas():"";
/* Equipe (RH) e Contabilidade (public/js/rh.js e public/js/contab.js). */
const XR=window.SLRH?window.SLRH({S,A,esc,opt,fld,toast,render,openModal,closeModal,today,addDays,fmtDate,BRL,pode,papelReal,euMembro,save,patch,del,prof,funcaoOf,FUNCOES,comissaoCalc,tipoBaseTxt,monthName,mesAtual,intervalos,blqDoDia,toMin,vendasDe,sumV,valorSessao,durOf}):null;
const XK=window.SLContab?window.SLContab({S,A,esc,opt,fld,toast,render,openModal,closeModal,today,addDays,fmtDate,BRL,papelReal,save,monthName,mesAtual,sumV,saldoConta,contas,recebido,area,FORMAS,folhaDoMes:XR?XR.folhaDoMes:null}):null;
const XV=window.SLCrescer?window.SLCrescer({S,A,esc,opt,fld,toast,render,openModal,closeModal,today,addDays,fmtDate,BRL,pode,papelReal,euMembro,save,patch,del,cli,area,saldo,pacoteAtivo,grupo,areaDoGenero,waTo,origens,monthName,mesAtual,contas,FORMAS,ABERTO}):null;
const XAv=window.SLAvisos?window.SLAvisos({S,A,esc,toast,render,pode,papelReal,closeModal:()=>closeModal(),modalSujo:()=>modalSujo(),nomeTela:k=>(VIEWS.find(v=>v[0]===k)||[])[1],moduloDaTela:k=>VIEW_MOD[k]}):null;
V.equipe=()=>XR?XR.viewEquipe():"";
/* ---------- confirmações, lista de espera e busca rápida ---------- */
const PERIODOS=[["m","Manhã"],["t","Tarde"],["n","Noite"]];
const periodoDe=h=>{const m=toMin(h);return m<12*60?"m":m<18*60?"t":"n"};
const waNum=c=>{let d=digits(c?.tel);if(!d)return null;if(d.length<=11)d="55"+d;return d};
const waMsg=(c,msg)=>{const d=waNum(c);return d?`https://wa.me/${d}?text=${encodeURIComponent(msg)}`:null};
const MSG_CONFIRMACAO="Olá, {nome}! Aqui é da {clinica}. Passando para confirmar {servico} {quando}, às {hora}{com}. Lembre de depilar a área 1 dia antes (sem cera ou pinça) e de evitar bronzeamento e cremes no dia. Podemos confirmar? Se precisar remarcar, é só nos avisar por aqui.";
function quandoTxt(data){if(data===today())return"hoje";if(data===addDays(today(),1))return`amanhã (${fmtDateLong(data)})`;return`em ${fmtDateLong(data)}`}
function msgConfirmacao(ag){const c=cli(ag.clienteId);const p=prof(ag.profissionalId);
  return String(S.config.msgConfirmacao||MSG_CONFIRMACAO).replace(/\{nome\}/g,(c?.nomeSocial||c?.nome||"").split(" ")[0]).replace(/\{clinica\}/g,S.config.nome||"clínica")
    .replace(/\{servico\}/g,ag.tipo==="avaliacao"?"sua avaliação":`sua sessão de depilação a laser (${areasTxt(ag.areas)})`).replace(/\{quando\}/g,quandoTxt(ag.data)).replace(/\{hora\}/g,ag.hora||"")
    .replace(/\{com\}/g,p?.nome&&!/exemplo/i.test(p.nome)?` com ${p.nome.split(" ")[0]}`:"")}
// Próximo dia com atendimento (pula domingo e dias fechados).
function proxDiaAtend(){let d=addDays(today(),1);for(let i=0;i<8;i++){if(intervalos(d,"").length)return d;d=addDays(d,1)}return addDays(today(),1)}
const paraConfirmar=data=>(grupo(S.ags,"data").get(data)||[]).filter(a=>(a.status==="agendado"||a.status==="confirmado")).sort(byHora);

function confirmModal(data){data=data||proxDiaAtend();
  openModal({title:"Confirmar agendamentos",wide:true,submit:"",
    body:`<div class="row" style="align-items:flex-end;margin-bottom:6px">${fld("cf_d","Dia",`<input type="date" id="cf_d" value="${esc(data)}">`)}<div class="grow" id="cf_res" style="color:var(--muted);padding-bottom:10px"></div></div>
      <p style="margin:0 0 10px;color:var(--muted)">Envie a mensagem pelo WhatsApp e marque “Confirmou” quando a cliente responder. Quem não responder até a véspera merece uma ligação.</p>
      <div class="list" id="cf_list"></div>
      ${pode("config")?`<details class="cf-msg"><summary>Editar a mensagem de confirmação</summary><textarea id="cf_tpl" style="min-height:96px;margin-top:8px">${esc(S.config.msgConfirmacao||MSG_CONFIRMACAO)}</textarea><p style="margin:6px 0;color:var(--muted)">Use {nome}, {clinica}, {servico}, {quando}, {hora} e {com}.</p><div class="row"><button type="button" class="btn sm" id="cf_tplPad">Voltar ao texto padrão</button><button type="button" class="btn sm primary" id="cf_tplOk">Salvar mensagem</button></div></details>`:""}`,
    onOpen:()=>{const desenhar=()=>{const d=$("#cf_d").value||data;const ls=paraConfirmar(d);const ok=ls.filter(a=>a.status==="confirmado").length;const env=ls.filter(a=>a.status!=="confirmado"&&a.confirmacaoEnviada).length;
        $("#cf_res").innerHTML=ls.length?`<b style="color:var(--fg)">${ok} de ${ls.length}</b> confirmados · ${env} aguardando resposta · ${ls.length-ok-env} sem mensagem`:"";
        $("#cf_list").innerHTML=ls.length?ls.map(a=>{const c=cli(a.clienteId);const w=waMsg(c,msgConfirmacao(a));const enviado=a.confirmacaoEnviada?new Date(a.confirmacaoEnviada):null;
          return `<div class="li cf-li"><span class="t">${esc(a.hora)}</span><div class="who"><b>${esc(c?.nome||"Cliente removida")}</b><small>${a.tipo==="avaliacao"?"Avaliação":esc(areasTxt(a.areas))}${prof(a.profissionalId)?` · ${esc(prof(a.profissionalId).nome)}`:""}${c?.tel?` · ${esc(c.tel)}`:" · sem telefone"}</small></div>
            <span class="pill ${a.status==="confirmado"?"confirmado":enviado?"pendente":"agendado"}">${a.status==="confirmado"?"Confirmado":enviado?`Mensagem às ${enviado.toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit"})}`:"Sem mensagem"}</span>
            <div class="row cf-acts">${w&&a.status!=="confirmado"?`<a class="btn sm" href="${esc(w)}" target="_blank" rel="noopener" data-act="cfEnviou" data-id="${esc(a.id)}">WhatsApp</a>`:""}${a.status!=="confirmado"?`<button type="button" class="btn sm primary" data-act="cfOk" data-id="${esc(a.id)}">Confirmou</button>`:`<button type="button" class="btn sm ghost" data-act="cfDesf" data-id="${esc(a.id)}">Desfazer</button>`}<button type="button" class="btn sm ghost" data-act="cfAbrir" data-id="${esc(a.id)}">Abrir</button></div></div>`}).join(""):`<div class="empty">Nenhum agendamento para confirmar neste dia.</div>`};
      S._cfDesenhar=desenhar;desenhar();$("#cf_d").onchange=desenhar;
      const tOk=$("#cf_tplOk");if(tOk)tOk.onclick=async()=>{if(await patch("config","clinica",{msgConfirmacao:$("#cf_tpl").value.trim()}))toast("Mensagem salva");S.config.msgConfirmacao=$("#cf_tpl").value.trim();desenhar()};
      const tPad=$("#cf_tplPad");if(tPad)tPad.onclick=()=>{$("#cf_tpl").value=MSG_CONFIRMACAO}}})}

/* Lista de espera: clientes que querem um horário antes do que havia livre. */
const esperaAtivas=()=>S.espera.filter(e=>e.status!=="resolvido").sort((a,b)=>(a.desde||"").localeCompare(b.desde||""));
const jaAgendada=e=>(grupo(S.ags,"clienteId").get(e.clienteId)||[]).filter(a=>ABERTO(a.status)&&a.data>=today()&&(a.criadoEm||"")>=(e.criadoEm||"")).sort(byHora)[0];
function combina(e,data,hora){const dw=parseYmd(data).getDay();if((e.dias||[]).length&&!e.dias.includes(dw))return false;if((e.periodos||[]).length&&!e.periodos.includes(periodoDe(hora)))return false;if(e.ate&&data>e.ate)return false;return!jaAgendada(e)}
const prefTxt=e=>[(e.dias||[]).length?e.dias.map(d=>DIAS[d].slice(0,3)).join(", "):"Qualquer dia",(e.periodos||[]).length?e.periodos.map(p=>PERIODOS.find(x=>x[0]===p)[1].toLowerCase()).join(", "):"qualquer horário",e.profissionalId&&prof(e.profissionalId)?`com ${prof(e.profissionalId).nome}`:""].filter(Boolean).join(" · ");
function esperaModal(livre){
  const clis=[...S.clientes].sort((a,b)=>(a.nome||"").localeCompare(b.nome||"","pt-BR"));
  openModal({title:"Lista de espera",wide:true,submit:"Adicionar à lista",
    body:`${livre?`<div class="note info" style="margin-bottom:10px">Horário liberado: <b>${esc(fmtDateLong(livre.data))}, às ${esc(livre.hora)}</b>. As clientes destacadas combinam com ele. Mande uma mensagem e ofereça o horário.</div>`:""}
      <div class="list" id="es_list"></div>
      <div class="fsec" style="margin-top:14px"><h3>Adicionar cliente à lista</h3>
      <div class="fgrid">${fld("es_c","Cliente *",`<select id="es_c" name="clienteId" required><option value="">Escolha…</option>${clis.map(c=>opt(c.id,c.nome,false)).join("")}</select>`)}${fld("es_p","Profissional",`<select id="es_p" name="profissionalId">${opt("","Qualquer uma",true)}${profsAgenda().map(p=>opt(p.id,p.nome,false)).join("")}</select>`)}${fld("es_a","Aceita até",`<input type="date" id="es_a" name="ate">`)}</div>
      <div class="field"><span class="flabel">Dias que pode vir</span><div class="chips">${[1,2,3,4,5,6].map(d=>`<label class="chip"><input type="checkbox" name="dias" value="${d}"><span>${DIAS[d].slice(0,3)}</span></label>`).join("")}</div></div>
      <div class="field"><span class="flabel">Períodos</span><div class="chips">${PERIODOS.map(([k,l])=>`<label class="chip"><input type="checkbox" name="periodos" value="${k}"><span>${l}</span></label>`).join("")}</div></div>
      ${fld("es_o","Observação",`<input type="text" id="es_o" name="obs" placeholder="Ex.: quer adiantar a sessão de axilas">`)}</div>`,
    onOpen:()=>{const desenhar=()=>{const ls=esperaAtivas();
        $("#es_list").innerHTML=ls.length?ls.map(e=>{const c=cli(e.clienteId);const ag=jaAgendada(e);const hit=livre&&combina(e,livre.data,livre.hora);const dias=Math.max(0,Math.round((parseYmd(today())-parseYmd(e.desde||today()))/864e5));
          const w=waMsg(c,`Olá, ${(c?.nome||"").split(" ")[0]}! Aqui é da ${S.config.nome||"clínica"}. Abriu um horário${livre?` ${quandoTxt(livre.data)}, às ${livre.hora}`:""} e lembramos de você. Quer que eu reserve?`);
          return `<div class="li ${hit?"es-hit":""}"><div class="who"><b>${esc(c?.nome||"Cliente removida")}</b><small>${esc(prefTxt(e))}${e.ate?` · até ${esc(fmtDate(e.ate))}`:""} · ${dias?`na lista há ${dias} dia${dias===1?"":"s"}`:"entrou hoje"}${e.obs?` · ${esc(e.obs)}`:""}</small>${ag?`<small style="color:var(--ok)">Já agendada para ${esc(fmtDate(ag.data))} às ${esc(ag.hora)}</small>`:""}</div>
            <div class="row cf-acts">${w&&!ag?`<a class="btn sm" href="${esc(w)}" target="_blank" rel="noopener">WhatsApp</a>`:""}${!ag?`<button type="button" class="btn sm primary" data-act="esAgendar" data-id="${esc(e.id)}"${livre?` data-date="${esc(livre.data)}" data-hora="${esc(livre.hora)}"`:""}>Agendar</button>`:""}<button type="button" class="btn sm ghost" data-act="esTirar" data-id="${esc(e.id)}">Tirar da lista</button></div></div>`}).join(""):`<div class="empty">Ninguém na lista de espera.</div>`};
      S._esDesenhar=desenhar;desenhar()},
    onSubmit:async(fd,form)=>{const id=await save("espera",null,{clienteId:fd.get("clienteId"),profissionalId:fd.get("profissionalId")||"",ate:fd.get("ate")||"",dias:fd.getAll("dias").map(Number),periodos:fd.getAll("periodos"),obs:String(fd.get("obs")||"").trim(),status:"aguardando",desde:today(),criadoEm:new Date().toISOString(),criadoPor:S.me?.nome||""});
      if(!id)return false;toast("Cliente na lista de espera");form.reset();S.espera.push({id,clienteId:fd.get("clienteId"),dias:fd.getAll("dias").map(Number),periodos:fd.getAll("periodos"),desde:today(),criadoEm:new Date().toISOString(),status:"aguardando"});S._esDesenhar&&S._esDesenhar();return false}})}
// Quando um horário é liberado (cancelamento, falta ou exclusão), mostra quem da lista de espera combina.
function avisarEspera(ag){if(!ag||ag.data<today())return;const hits=esperaAtivas().filter(e=>combina(e,ag.data,ag.hora)&&(!e.profissionalId||e.profissionalId===ag.profissionalId));if(hits.length)setTimeout(()=>esperaModal({data:ag.data,hora:ag.hora}),80)}

/* Busca rápida (tecla / ou Ctrl+K): encontra cliente ou lead por nome, telefone ou CPF. */
function buscaRapida(){const ov=document.createElement("div");ov.className="ovl";ov.id="brOvl";
  ov.innerHTML=`<div class="modal br-box" role="dialog" aria-modal="true" aria-label="Busca rápida"><div class="br-in"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input type="search" id="brQ" placeholder="Buscar cliente ou lead por nome, telefone ou CPF" autocomplete="off" aria-label="Buscar"><kbd>Esc</kbd></div><div class="br-res" id="brRes"></div></div>`;
  document.body.appendChild(ov);const q=$("#brQ");let sel=0,res=[];
  const fechar=()=>ov.remove();ov.addEventListener("mousedown",e=>{if(e.target===ov)fechar()});
  const norm=s=>String(s||"").normalize("NFD").replace(/[̀-ͯ]/g,"").toLowerCase();
  const abrir=r=>{fechar();if(r.tipo==="cli"){S.view="clientes";S.selCli=r.id;S.cliTab="resumo";location.hash="clientes";render()}else{S.view="comercial";location.hash="comercial";render();const l=S.leads.find(x=>x.id===r.id);if(l&&typeof leadModal==="function")leadModal(l)}};
  const desenhar=()=>{const t=norm(q.value.trim());const dg=digits(q.value);
    if(!t){res=[];$("#brRes").innerHTML=`<div class="br-dica">Digite pelo menos 2 letras. Atalhos: <kbd>/</kbd> ou <kbd>Ctrl</kbd>+<kbd>K</kbd> abrem esta busca de qualquer tela.</div>`;return}
    const ok=x=>norm(x.nome).includes(t)||norm(x.nomeSocial).includes(t)||(dg.length>=4&&(digits(x.tel).includes(dg)||digits(x.cpf).includes(dg)));
    res=[...(pode("clientes")||pode("agenda")?S.clientes.filter(ok).map(c=>({tipo:"cli",id:c.id,nome:c.nome,ic:tagIcones(c),sub:[c.tel,proxSessao(c.id)?`próxima sessão ${fmtDate(proxSessao(c.id).data)}`:""].filter(Boolean).join(" · ")})):[]),
      ...(pode("comercial")?S.leads.filter(l=>(!l.clienteId||!["convertido","descartado"].includes(l.etapa))&&ok(l)).map(l=>({tipo:"lead",id:l.id,nome:l.nome,sub:["Lead",l.tel,(ETAPAS.find(x=>x[0]===l.etapa)||[,""])[1]].filter(Boolean).join(" · ")})):[])].slice(0,12);
    sel=Math.min(sel,Math.max(0,res.length-1));
    $("#brRes").innerHTML=res.length?res.map((r,i)=>`<button type="button" class="br-item ${i===sel?"on":""}" data-i="${i}"><span class="avatar">${esc(initials(r.nome||"?"))}</span><span><b>${esc(r.nome)}${r.ic||""}</b><small>${esc(r.sub)}</small></span>${r.tipo==="lead"?`<span class="pill">Lead</span>`:""}</button>`).join(""):`<div class="br-dica">Nada encontrado para “${esc(q.value)}”.</div>`;
    $("#brRes").querySelectorAll("[data-i]").forEach(b=>b.onclick=()=>abrir(res[+b.dataset.i]))};
  q.oninput=()=>{sel=0;desenhar()};
  q.onkeydown=e=>{if(e.key==="Escape"){fechar();return}if(e.key==="ArrowDown"){sel=Math.min(res.length-1,sel+1);desenhar();e.preventDefault()}if(e.key==="ArrowUp"){sel=Math.max(0,sel-1);desenhar();e.preventDefault()}if(e.key==="Enter"&&res[sel]){abrir(res[sel]);e.preventDefault()}};
  desenhar();q.focus()}
document.addEventListener("keydown",e=>{if(!S.me||$("#brOvl")||$("#ovl"))return;const t=e.target;const digitando=t&&(t.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
  if((e.key==="k"||e.key==="K")&&(e.ctrlKey||e.metaKey)||(e.key==="/"&&!digitando)){e.preventDefault();buscaRapida()}});

Object.assign(A,{
  confirmar:d=>confirmModal(d.date),
  espera:()=>esperaModal(),
  buscaRapida:()=>buscaRapida(),
  cfEnviou:async d=>{const a=(grupo(S.ags,"id").get(d.id)||[]).find(x=>true);if(!a)return;a.confirmacaoEnviada=new Date().toISOString();S._cfDesenhar&&S._cfDesenhar();await patch("agendamentos",a.id,{confirmacaoEnviada:a.confirmacaoEnviada})},
  cfOk:async d=>{const a=(grupo(S.ags,"id").get(d.id)||[]).find(x=>true);if(!a)return;if(await patch("agendamentos",a.id,{status:"confirmado",confirmadoEm:new Date().toISOString()})){a.status="confirmado";S._cfDesenhar&&S._cfDesenhar();if(a.tipo==="avaliacao")await syncLead(a.clienteId,"confirmado",`Avaliação confirmada para ${fmtDate(a.data)} ${a.hora}`)}},
  cfDesf:async d=>{const a=(grupo(S.ags,"id").get(d.id)||[]).find(x=>true);if(!a)return;if(await patch("agendamentos",a.id,{status:"agendado"})){a.status="agendado";S._cfDesenhar&&S._cfDesenhar()}},
  cfAbrir:d=>{const a=(grupo(S.ags,"id").get(d.id)||[]).find(x=>true);if(a){closeModal();agModal(a)}},
  esAgendar:d=>{const e=S.espera.find(x=>x.id===d.id);if(!e)return;closeModal();agModal(null,{cli:e.clienteId,prof:e.profissionalId||"",date:d.date||"",hora:d.hora||""})},
  esTirar:async d=>{const e=S.espera.find(x=>x.id===d.id);if(!e)return;if(await patch("espera",e.id,{status:"resolvido",resolvidoEm:new Date().toISOString()})){e.status="resolvido";S._esDesenhar&&S._esDesenhar();toast("Tirada da lista de espera")}},
});

/* ---------- fotos de antes e depois (prontuário da cliente) ---------- */
const MOMENTOS=[["antes","Antes"],["durante","Durante o tratamento"],["depois","Depois"]];
const AUT_IMG=[["","Não informada"],["prontuario","Só para o prontuário"],["divulgacao","Prontuário e divulgação (redes sociais, site)"]];
const fotosDe=cid=>S.fotos.filter(f=>f.clienteId===cid).sort((a,b)=>(a.data||"").localeCompare(b.data||"")||(a.criadoEm||"").localeCompare(b.criadoEm||""));
const fotoUrl=f=>`/api/fotos/${encodeURIComponent(f.id)}`;
const fotoTit=f=>[fmtDate(f.data),f.areaId?area(f.areaId)?.nome:"",(MOMENTOS.find(m=>m[0]===f.momento)||[,""])[1],f.sessao?`${f.sessao}ª sessão`:""].filter(Boolean).join(" · ");
// Reduz a foto no navegador antes de enviar (até 1600 px, JPEG): fica leve e nítida.
function reduzirImagem(file,max=1600){return new Promise((ok,falha)=>{const url=URL.createObjectURL(file);const img=new Image();
  img.onload=()=>{const k=Math.min(1,max/Math.max(img.naturalWidth,img.naturalHeight));const w=Math.round(img.naturalWidth*k),h=Math.round(img.naturalHeight*k);
    const cv=document.createElement("canvas");cv.width=w;cv.height=h;const g=cv.getContext("2d");g.fillStyle="#fff";g.fillRect(0,0,w,h);g.drawImage(img,0,0,w,h);URL.revokeObjectURL(url);
    let q=.85,d=cv.toDataURL("image/jpeg",q);while(d.length>2.6e6&&q>.5){q-=.1;d=cv.toDataURL("image/jpeg",q)}ok({dados:d,largura:w,altura:h})};
  img.onerror=()=>{URL.revokeObjectURL(url);falha(new Error("Não foi possível ler esta imagem."))};img.src=url})}
function fotosTab(c){const todas=fotosDe(c.id);const pastas=[...new Set(todas.map(f=>f.pasta||""))].filter(Boolean).sort((a,b)=>a.localeCompare(b,"pt-BR"));if(S.fotoPasta&&S.fotoPasta!=="_sem"&&!pastas.includes(S.fotoPasta))S.fotoPasta="";
  const fs=!S.fotoPasta?todas:todas.filter(f=>S.fotoPasta==="_sem"?!f.pasta:f.pasta===S.fotoPasta);const sel=(S.fotoSel||[]).filter(id=>fs.some(f=>f.id===id));S.fotoSel=sel;
  const porArea={};fs.forEach(f=>{const k=f.areaId||"";(porArea[k]||=[]).push(f)});
  const aut=c.autorizacaoImagem||"";
  return `<div class="card fotos-topo"><div class="grow"><b>Autorização de uso de imagem</b><div class="row" style="margin-top:6px"><select id="fAut" data-cli="${esc(c.id)}" aria-label="Autorização de uso de imagem" style="max-width:360px">${AUT_IMG.map(([k,l])=>opt(k,l,aut===k)).join("")}</select>${aut?"":`<span class="pill atencao">Peça a autorização antes de usar fotos fora do prontuário</span>`}</div></div>
    <div class="row">${sel.length===2?`<button class="btn" data-act="fotoComparar">Comparar as 2 fotos</button>`:fs.length>1?`<span style="color:var(--muted);font-size:.86rem">Marque 2 fotos para comparar</span>`:""}${pastas.length?`<select id="fPasta" aria-label="Pasta de fotos" style="width:auto">${opt("","Todas as pastas",!S.fotoPasta)}${pastas.map(p=>opt(p,p,S.fotoPasta===p)).join("")}${opt("_sem","Sem pasta",S.fotoPasta==="_sem")}</select>`:""}<label class="btn primary">Adicionar fotos<input type="file" id="fArq" accept="image/*" multiple hidden data-cli="${esc(c.id)}"></label></div></div>
  ${fs.length?Object.entries(porArea).map(([k,l])=>`<div class="card"><div class="card-head"><h2>${esc(k?area(k)?.nome||"Área removida":"Sem área definida")}</h2><span>${l.length} foto${l.length===1?"":"s"}</span></div>
    <div class="fotos-grade">${l.map(f=>`<figure class="foto-card ${sel.includes(f.id)?"on":""}"><button type="button" class="foto-img" data-act="fotoVer" data-id="${esc(f.id)}" aria-label="Ampliar foto de ${esc(fotoTit(f))}"><img src="${fotoUrl(f)}" alt="${esc(fotoTit(f))}" loading="lazy"></button>
      <figcaption><label class="foto-chk"><input type="checkbox" data-act="fotoSel" data-id="${esc(f.id)}" ${sel.includes(f.id)?"checked":""} aria-label="Marcar para comparar"></label><span><b>${esc(fmtDate(f.data))}</b><small>${esc([(MOMENTOS.find(m=>m[0]===f.momento)||[,""])[1],f.sessao?`${f.sessao}ª sessão`:"",f.pasta?"📁 "+f.pasta:""].filter(Boolean).join(" · "))}</small>${f.legenda?`<small>${esc(f.legenda)}</small>`:""}</span></figcaption></figure>`).join("")}</div></div>`).join("")
    :`<div class="card empty"><b>Nenhuma foto ainda</b>Registre a área antes da 1ª sessão e acompanhe a evolução a cada retorno. As fotos ficam no prontuário, visíveis só para quem tem acesso à anamnese.</div>`}`}
function fotoUploadModal(cid,files){const c=cli(cid);const areasCli=[...new Set((grupo(S.pacotes,"clienteId").get(cid)||[]).filter(p=>true).flatMap(p=>p.areas||[]))];const areas=[...areasCli.map(area).filter(Boolean),...S.config.areas.filter(a=>!areasCli.includes(a.id))];
  const feitas=(grupo(S.ags,"clienteId").get(cid)||[]).filter(a=>a.status==="realizado").length;const ult=fotosDe(cid).slice(-1)[0];
  const prev=[...files].map((f,i)=>`<div class="foto-prev"><img id="fp_${i}" alt="Prévia ${i+1}"><small>${esc(f.name)}</small></div>`).join("");
  openModal({title:`Fotos de ${c?.nome||"cliente"}`,wide:true,submit:files.length>1?`Enviar ${files.length} fotos`:"Enviar foto",
    body:`<div class="fotos-prevs">${prev}</div>
      <div class="fgrid">${fld("fu_d","Data",`<input type="date" id="fu_d" name="data" value="${esc(today())}" required>`)}${fld("fu_a","Área",`<select id="fu_a" name="areaId">${opt("","Sem área",false)}${areas.map(a=>opt(a.id,a.nome,ult?ult.areaId===a.id:areasCli[0]===a.id)).join("")}</select>`)}${fld("fu_m","Momento",`<select id="fu_m" name="momento">${MOMENTOS.map(([k,l])=>opt(k,l,k===(feitas?"durante":"antes"))).join("")}</select>`)}${fld("fu_s","Sessão nº",`<input type="number" id="fu_s" name="sessao" min="1" max="99" value="${feitas?feitas:""}" placeholder="Opcional">`)}</div>
      <div class="fgrid">${fld("fu_l","Legenda",`<input type="text" id="fu_l" name="legenda" maxlength="200" placeholder="Ex.: mesma luz e ângulo da foto anterior">`)}${fld("fu_p","Pasta",`<input type="text" id="fu_p" name="pasta" maxlength="60" list="fu_pl" value="${esc(S.fotoPasta&&S.fotoPasta!=="_sem"?S.fotoPasta:"")}" placeholder="Opcional"><datalist id="fu_pl">${[...new Set(fotosDe(cid).map(f=>f.pasta).filter(Boolean))].map(p=>`<option value="${esc(p)}">`).join("")}</datalist>`)}</div>
      <p style="margin:6px 0 0;color:var(--muted)">Dica: fotografe sempre com a mesma luz, distância e ângulo. Assim a comparação mostra a evolução real.</p>`,
    onOpen:()=>{[...files].forEach((f,i)=>{const u=URL.createObjectURL(f);const el=$("#fp_"+i);if(el){el.onload=()=>URL.revokeObjectURL(u);el.src=u}})},
    onSubmit:async fd=>{let n=0;for(const f of files){try{const r=await reduzirImagem(f);await SL.api("POST","/api/fotos",{clienteId:cid,data:fd.get("data"),areaId:fd.get("areaId")||"",momento:fd.get("momento"),sessao:fd.get("sessao")?+fd.get("sessao"):null,legenda:String(fd.get("legenda")||""),pasta:String(fd.get("pasta")||""),imagem:r.dados,largura:r.largura,altura:r.altura});n++}catch(e){toast(`${f.name}: ${e.userMessage||e.message||"não foi possível enviar"}`)}}
      if(n)toast(n===1?"Foto salva no prontuário":`${n} fotos salvas no prontuário`);return n?true:false}})}
function fotoVer(id){const f0=S.fotos.find(x=>x.id===id);if(!f0)return;const lista=fotosDe(f0.clienteId);let i=lista.findIndex(x=>x.id===id);
  const ov=document.createElement("div");ov.className="ovl lb";ov.id="lbOvl";document.body.appendChild(ov);
  const fechar=()=>{ov.remove();document.removeEventListener("keydown",tecla)};
  const desenhar=()=>{const f=lista[i];ov.innerHTML=`<div class="lb-box" role="dialog" aria-modal="true" aria-label="Foto"><div class="lb-top"><div><b>${esc(fotoTit(f))}</b>${f.legenda?`<small>${esc(f.legenda)}</small>`:""}</div><div class="row"><span class="lb-n">${i+1} de ${lista.length}</span><a class="btn sm" href="${fotoUrl(f)}" download="foto-${esc(f.data)}.jpg">Baixar</a><button type="button" class="btn sm" id="lbEd">Editar</button><button type="button" class="btn sm danger" id="lbDel">Apagar</button><button type="button" class="x" id="lbX" aria-label="Fechar">×</button></div></div>
    <div class="lb-img">${i>0?`<button type="button" class="lb-nav l" id="lbP" aria-label="Foto anterior">‹</button>`:""}<img src="${fotoUrl(f)}" alt="${esc(fotoTit(f))}">${i<lista.length-1?`<button type="button" class="lb-nav r" id="lbN" aria-label="Próxima foto">›</button>`:""}</div></div>`;
    $("#lbX").onclick=fechar;const p=$("#lbP");if(p)p.onclick=()=>{i--;desenhar()};const nx=$("#lbN");if(nx)nx.onclick=()=>{i++;desenhar()};
    $("#lbEd").onclick=()=>{fechar();fotoEditModal(f)};
    const d=$("#lbDel");d.onclick=async()=>{if(!d.dataset.sure){d.dataset.sure="1";d.textContent="Confirmar exclusão";return}try{await logExclusao("foto",`${cli(f.clienteId)?.nome||"Cliente"} · ${fotoTit(f)}`,{clienteId:f.clienteId,data:f.data});await SL.api("DELETE",`/api/fotos/${encodeURIComponent(f.id)}`);toast("Foto apagada");S.fotoSel=(S.fotoSel||[]).filter(x=>x!==f.id);fechar()}catch(e){toast(e.userMessage||"Não foi possível apagar.")}}};
  const tecla=e=>{if(e.key==="Escape")fechar();if(e.key==="ArrowLeft"&&i>0){i--;desenhar()}if(e.key==="ArrowRight"&&i<lista.length-1){i++;desenhar()}};
  document.addEventListener("keydown",tecla);ov.addEventListener("mousedown",e=>{if(e.target===ov)fechar()});desenhar()}
function fotoEditModal(f){openModal({title:"Dados da foto",
  body:`<div class="fgrid">${fld("fe_d","Data",`<input type="date" id="fe_d" name="data" value="${esc(f.data)}" required>`)}${fld("fe_a","Área",`<select id="fe_a" name="areaId">${opt("","Sem área",!f.areaId)}${S.config.areas.map(a=>opt(a.id,a.nome,f.areaId===a.id)).join("")}</select>`)}</div>
    <div class="fgrid">${fld("fe_m","Momento",`<select id="fe_m" name="momento">${MOMENTOS.map(([k,l])=>opt(k,l,f.momento===k)).join("")}</select>`)}${fld("fe_s","Sessão nº",`<input type="number" id="fe_s" name="sessao" min="1" max="99" value="${esc(f.sessao??"")}">`)}</div>
    <div class="fgrid">${fld("fe_l","Legenda",`<input type="text" id="fe_l" name="legenda" maxlength="200" value="${esc(f.legenda||"")}">`)}${fld("fe_p","Pasta",`<input type="text" id="fe_p" name="pasta" maxlength="60" value="${esc(f.pasta||"")}">`)}</div>`,
  onSubmit:async fd=>{try{await SL.api("PATCH",`/api/fotos/${encodeURIComponent(f.id)}`,{data:fd.get("data"),areaId:fd.get("areaId")||"",momento:fd.get("momento"),sessao:fd.get("sessao")?+fd.get("sessao"):null,legenda:String(fd.get("legenda")||""),pasta:String(fd.get("pasta")||"")});toast("Foto atualizada")}catch(e){toast(e.userMessage||"Não foi possível salvar.");return false}}})}
function fotoComparar(){const [a,b]=(S.fotoSel||[]).map(id=>S.fotos.find(f=>f.id===id)).filter(Boolean).sort((x,y)=>(x.data||"").localeCompare(y.data||""));if(!a||!b)return;
  const dias=Math.round((parseYmd(b.data)-parseYmd(a.data))/864e5);
  openModal({title:"Comparar fotos",wide:true,submit:"",
    body:`<div class="comparar"><figure><img src="${fotoUrl(a)}" alt="${esc(fotoTit(a))}"><figcaption><b>${esc(fotoTit(a))}</b></figcaption></figure><figure><img src="${fotoUrl(b)}" alt="${esc(fotoTit(b))}"><figcaption><b>${esc(fotoTit(b))}</b></figcaption></figure></div>
    <p style="margin:10px 0 0;color:var(--muted);text-align:center">${dias>0?`${dias} dias entre as duas fotos`:"Fotos do mesmo dia"}</p>`})}
document.addEventListener("change",async e=>{const t=e.target;
  if(t.id==="fArq"&&t.files?.length){const fs=[...t.files].filter(f=>/^image\//.test(f.type));if(fs.length>12){toast("Envie até 12 fotos por vez");t.value="";return}if(fs.length)fotoUploadModal(t.dataset.cli,fs);t.value=""}
  if(t.id==="fPasta"){S.fotoPasta=t.value;S.fotoSel=[];render()}
  if(t.id==="fAut"){if(await patch("clientes",t.dataset.cli,{autorizacaoImagem:t.value,autorizacaoImagemEm:today()}))toast("Autorização registrada")}});
Object.assign(A,{
  fotoVer:d=>fotoVer(d.id),
  fotoSel:d=>{let s=S.fotoSel||[];s=s.includes(d.id)?s.filter(x=>x!==d.id):[...s,d.id].slice(-2);S.fotoSel=s;render()},
  fotoComparar:()=>fotoComparar(),
});

/* ---------- indicações e créditos da cliente ---------- */
const PROG_PADRAO={bonusIndicacao:50,cashbackPct:0,validadeDias:180};
const prog=()=>({...PROG_PADRAO,...(S.config.programa||{})});
const credValido=x=>(+x.valor||0)<0||!x.validade||x.validade>=today();
const saldoCredito=cid=>Math.max(0,Math.round(S.creditos.filter(x=>x.clienteId===cid&&credValido(x)).reduce((s,x)=>s+(+x.valor||0),0)*100)/100);
const creditosDe=cid=>S.creditos.filter(x=>x.clienteId===cid).sort((a,b)=>(b.criadoEm||"").localeCompare(a.criadoEm||""));
const indicadasPor=cid=>S.clientes.filter(c=>c.indicadaPor===cid);
const TIPO_CRED={indicacao:"Bônus por indicação",cashback:"Cashback",manual:"Crédito lançado",vale:"Vale-presente",uso:"Usado em compra",estorno:"Estorno"};
const comprou=cid=>(grupo(S.pacotes,"clienteId").get(cid)||[]).some(p=>p.status!=="cancelado");
const bonusPendentes=()=>S.clientes.filter(c=>c.indicadaPor&&cli(c.indicadaPor)&&comprou(c.id)&&!S.creditos.some(x=>x.tipo==="indicacao"&&x.indicadaId===c.id));
async function lancarCredito(d){return save("creditos",null,{data:today(),criadoEm:new Date().toISOString(),criadoPor:euMembro()?.nome||(papelReal()==="admin"?"Administração":""),...d})}
async function creditarIndicacao(c){const pr=prog();if(!(+pr.bonusIndicacao>0)||!c?.indicadaPor||!cli(c.indicadaPor))return false;if(S.creditos.some(x=>x.tipo==="indicacao"&&x.indicadaId===c.id))return false;
  const id=await lancarCredito({clienteId:c.indicadaPor,valor:+pr.bonusIndicacao,tipo:"indicacao",indicadaId:c.id,validade:pr.validadeDias?addDays(today(),+pr.validadeDias):""});
  if(id)S.creditos.push({id,clienteId:c.indicadaPor,valor:+pr.bonusIndicacao,tipo:"indicacao",indicadaId:c.id,criadoEm:new Date().toISOString()});return!!id}
// Depois de uma venda: lança o crédito usado, o cashback e o bônus de quem indicou (na primeira compra).
async function creditosDaVenda(cid,vid,total,usado,primeira){const pr=prog();
  if(usado>0)await lancarCredito({clienteId:cid,valor:-usado,tipo:"uso",vendaId:vid,motivo:"Usado como desconto na venda"});
  if(+pr.cashbackPct>0&&total>0){const v=Math.round(total*pr.cashbackPct)/100;if(v>0)await lancarCredito({clienteId:cid,valor:v,tipo:"cashback",vendaId:vid,motivo:`${pr.cashbackPct}% da compra de ${BRL(total)}`,validade:pr.validadeDias?addDays(today(),+pr.validadeDias):""})}
  if(primeira){const c=cli(cid);if(c?.indicadaPor&&await creditarIndicacao(c))toast(`Bônus de ${BRL(pr.bonusIndicacao)} lançado para ${cli(c.indicadaPor)?.nome||"quem indicou"}`)}}
function creditoModal(cid){const c=cli(cid);openModal({title:`Lançar crédito · ${c?.nome||""}`,
  body:`<p style="margin:0 0 10px;color:var(--muted)">Saldo atual: <b>${BRL(saldoCredito(cid))}</b>. Use valor negativo para retirar crédito (por exemplo, estorno).</p>
    <div class="fgrid">${fld("cr_v","Valor (R$) *",`<input type="number" id="cr_v" name="valor" step="0.01" required>`)}${fld("cr_val","Válido até",`<input type="date" id="cr_val" name="validade" value="${esc(prog().validadeDias?addDays(today(),+prog().validadeDias):"")}">`)}</div>
    ${fld("cr_m","Motivo *",`<input type="text" id="cr_m" name="motivo" required maxlength="140" placeholder="Ex.: cortesia pela remarcação">`)}`,
  onSubmit:async fd=>{const v=Math.round((+fd.get("valor")||0)*100)/100;if(!v){toast("Informe o valor");return false}const id=await lancarCredito({clienteId:cid,valor:v,tipo:v<0?"estorno":"manual",motivo:String(fd.get("motivo")||"").trim(),validade:v>0?fd.get("validade")||"":""});if(!id)return false;toast("Crédito lançado")}})}
function cardCreditos(c){const sd=saldoCredito(c.id);const hs=creditosDe(c.id);const ind=indicadasPor(c.id);const quem=cli(c.indicadaPor);
  if(!sd&&!hs.length&&!ind.length&&!quem&&!pode("pacotes"))return"";
  return `<div class="card"><div class="card-head"><h2>Créditos e indicações</h2>${pode("pacotes")?`<button class="btn sm" data-act="credLancar" data-cli="${esc(c.id)}">Lançar crédito</button>`:""}</div>
    <div class="row" style="gap:22px;margin-bottom:8px"><div><small style="color:var(--muted)">Saldo para usar</small><div class="num" style="font-size:1.35rem;font-weight:600">${BRL(sd)}</div></div><div><small style="color:var(--muted)">Indicou</small><div style="font-size:1.35rem;font-weight:600">${ind.length}</div></div>${quem?`<div><small style="color:var(--muted)">Indicada por</small><div><a href="#clientes" data-act="openCli" data-id="${esc(quem.id)}">${esc(quem.nome)}</a></div></div>`:""}</div>
    ${hs.length?`<div class="list">${hs.slice(0,6).map(x=>`<div class="li"><div class="who"><b>${esc(TIPO_CRED[x.tipo]||"Crédito")}</b><small>${esc(fmtDate(x.data))}${x.indicadaId?` · indicou ${esc(cli(x.indicadaId)?.nome||"cliente")}`:""}${x.motivo?` · ${esc(x.motivo)}`:""}${+x.valor>0&&x.validade?` · ${credValido(x)?"válido até":"venceu em"} ${esc(fmtDate(x.validade))}`:""}</small></div><span class="num ${+x.valor<0?"neg":""}">${+x.valor<0?"−":"+"} ${BRL(Math.abs(+x.valor||0))}</span></div>`).join("")}</div>`:`<div class="empty" style="padding:8px 0;text-align:left">Sem movimentos de crédito.${ind.length?"":" Indique o programa: cada amiga que comprar rende crédito para ela."}</div>`}
    ${ind.length?`<p style="margin:10px 0 0;color:var(--muted)">Indicadas: ${ind.map(x=>`${esc(x.nome)}${comprou(x.id)?" (comprou)":""}`).join(", ")}</p>`:""}</div>`}
function indicacoesTab(){const pr=prog();const pend=bonusPendentes();const rk={};S.clientes.filter(c=>c.indicadaPor).forEach(c=>{(rk[c.indicadaPor]||=[]).push(c)});
  const lin=Object.entries(rk).map(([id,l])=>({c:cli(id),l,comp:l.filter(x=>comprou(x.id)).length,ganho:S.creditos.filter(x=>x.clienteId===id&&x.tipo==="indicacao").reduce((s,x)=>s+(+x.valor||0),0)})).filter(x=>x.c).sort((a,b)=>b.comp-a.comp||b.l.length-a.l.length);
  const ed=pode("config");
  return `<div class="grid2"><div class="card"><div class="card-head"><h2>Regras do programa</h2></div>
      <div class="fgrid">${fld("pg_b","Bônus por indicação que comprou (R$)",`<input type="number" id="pg_b" min="0" step="5" value="${esc(pr.bonusIndicacao)}" ${ed?"":"disabled"}>`)}${fld("pg_c","Cashback em cada compra (%)",`<input type="number" id="pg_c" min="0" max="30" step="0.5" value="${esc(pr.cashbackPct)}" ${ed?"":"disabled"}>`)}${fld("pg_v","Validade dos créditos (dias)",`<input type="number" id="pg_v" min="0" step="30" value="${esc(pr.validadeDias)}" ${ed?"":"disabled"}>`)}</div>
      <p style="margin:8px 0;color:var(--muted)">A cliente que indicou ganha o bônus quando a amiga faz a primeira compra. Cashback é opcional (0% desliga). O crédito é usado como desconto em “Nova venda”. Validade 0 = sem prazo.</p>
      ${ed?`<button class="btn primary" data-act="progSalvar">Salvar regras</button>`:`<small style="color:var(--muted)">Só a administração muda as regras.</small>`}</div>
    <div class="card"><div class="card-head"><h2>Bônus a lançar</h2><span>${pend.length}</span></div>${pend.length?`<div class="list">${pend.map(c=>`<div class="li"><div class="who"><b>${esc(cli(c.indicadaPor).nome)}</b><small>indicou ${esc(c.nome)}, que já comprou</small></div><button class="btn sm primary" data-act="credBonus" data-id="${esc(c.id)}">Lançar ${BRL(pr.bonusIndicacao)}</button></div>`).join("")}</div>`:`<div class="empty">Nenhum bônus pendente. Vendas feitas no sistema já lançam o bônus sozinhas.</div>`}</div></div>
  <div class="card"><div class="card-head"><h2>Quem mais indica</h2><span>${lin.length} cliente${lin.length===1?"":"s"}</span></div>
    ${lin.length?`<div class="tbl-wrap"><table><thead><tr><th>Cliente</th><th class="num">Indicações</th><th class="num">Compraram</th><th class="num">Bônus recebido</th><th class="num">Saldo</th><th></th></tr></thead><tbody>${lin.map(x=>{const w=waMsg(x.c,`Olá, ${(x.c.nome||"").split(" ")[0]}! Obrigada por indicar a ${S.config.nome||"clínica"}. Você tem ${BRL(saldoCredito(x.c.id))} de crédito para usar na sua próxima compra.`);return `<tr><td><a href="#clientes" data-act="openCli" data-id="${esc(x.c.id)}">${esc(x.c.nome)}</a></td><td class="num">${x.l.length}</td><td class="num">${x.comp}</td><td class="num">${BRL(x.ganho)}</td><td class="num">${BRL(saldoCredito(x.c.id))}</td><td>${w?`<a class="btn sm" href="${esc(w)}" target="_blank" rel="noopener">WhatsApp</a>`:""}</td></tr>`}).join("")}</tbody></table></div>`
    :`<div class="empty">Ninguém indicou ainda. Na ficha da cliente, preencha “Indicada por” para começar a contar. Use a campanha “Promotoras no NPS” para pedir indicações.</div>`}</div>`}
Object.assign(A,{
  credLancar:d=>creditoModal(d.cli),
  credBonus:async d=>{const c=cli(d.id);if(c&&await creditarIndicacao(c)){toast("Bônus lançado");render()}},
  progSalvar:async()=>{const v={bonusIndicacao:Math.max(0,+$("#pg_b").value||0),cashbackPct:Math.min(30,Math.max(0,+$("#pg_c").value||0)),validadeDias:Math.max(0,Math.round(+$("#pg_v").value||0))};if(await patch("config","clinica",{programa:v})){S.config.programa=v;toast("Regras salvas");render()}},
});

document.addEventListener("click",e=>{const b=e.target.closest("[data-act]");if(!b||b.closest("#modalRoot form")&&!b.dataset.act)return;const f=A[b.dataset.act];if(f){f({...b.dataset},e)}});
document.addEventListener("input",e=>{const t=e.target;
  if(t.id==="cliSearch"){S.cliSearch=t.value;render()}
  else if(t.id==="pkQ"){S.pkQ=t.value;S.pg.pkLim=0;render()}
  else if(t.id==="pagQ"){S.pagQ=t.value;render()}
  else if(t.id==="comQ"){S.comQ=t.value;render()}
  else if(t.id==="estQ"){S.estQ=t.value;render()}
  else if(t.id==="vdQ"){S.vdQ=t.value;render()}
  else if(t.id==="catAq"){S.catAq=t.value;render()}
  else if(t.id==="inadQ"){S.inadQ=t.value;S.inadLim=100;render()}
  else if(t.id==="catPq"){S.catPq=t.value;render()}
  else if(t.id==="promoQ"){S.promoQ=t.value;render()}
  else if(t.dataset.cfg&&S.cfgDraft&&t.type!=="checkbox"){const path=t.dataset.cfg.split(".");let o=S.cfgDraft;for(let i=0;i<path.length-1;i++)o=o[path[i]];o[path[path.length-1]]=t.value}});
document.addEventListener("change",e=>{const t=e.target;
  if(t.id==="agDatePick"&&t.value){S.agDate=t.value;render()}
  else if(t.id==="agProfSel"){S.agProf=t.value;render()}
  else if(t.id==="pagForma"){S.pagForma=t.value;render()}
  else if(t.id==="verComoSel"){S.verComo=t.value;render()}
  else if(t.id==="comResp"){S.comResp=t.value;render()}
  else if(t.id==="finDate"&&t.value){S.finDate=t.value;S.cxTroco=null;render()}
  else if(t.id==="cxTroco"){S.cxTroco=+t.value||0;render()}
  else if(t.id==="finMes"&&t.value){S.finMes=t.value;render()}
  else if(t.id==="relSel"){S.relTab=t.value;render()}
  else if(t.id==="cliFil"){S.cliFil=t.value;render()}
  else if(t.classList.contains("filtro")){S[t.id]=t.value;render()}
  else if(t.id==="vdMes"){S.vdMes=t.value;render()}
  else if(t.id==="pagDt"){S.pagDt=t.value;render()}else if(t.id==="pagDe"){S.pagDe=t.value;render()}else if(t.id==="pagAte"){S.pagAte=t.value;render()}
  else if(t.classList.contains("pagSel")){const id=t.dataset.id;S.pagSel=t.checked?[...new Set([...S.pagSel,id])]:S.pagSel.filter(x=>x!==id);render()}
  else if(t.classList.contains("pagSelGrupo")){const ids=pagsFiltradas().filter(p=>p.clienteId===t.dataset.id&&pagStatus(p)==="vencido").map(p=>p.id);S.pagSel=t.checked?[...new Set([...S.pagSel,...ids])]:S.pagSel.filter(x=>!ids.includes(x));render()}
  else if(t.id==="pagSelAll"){S.pagSel=t.checked?pagsFiltradas().filter(p=>adminLote()||p.status==="pendente").map(p=>p.id):[];render()}
  else if(t.classList.contains("vdSel")){const id=t.dataset.id;S.vdSel=t.checked?[...new Set([...S.vdSel,id])]:S.vdSel.filter(x=>x!==id);render()}
  else if(t.id==="vdSelAll"){S.vdSel=t.checked?vendasFiltradasIds():[];render()}
  else if(t.id==="vdOri"){S.vdOri=t.value;S.vdSel=[];render()}
  else if(t.id==="pagOri"){S.pagOri=t.value;S.pagSel=[];render()}
  else if(t.id==="ldEt"){S.ldEt=t.value;render()}else if(t.id==="ldTemp"){S.ldTemp=t.value;render()}else if(t.id==="ldOri"){S.ldOri=t.value;render()}else if(t.id==="ldPer"){S.ldPer=t.value;render()}
  else if(t.id==="vdSt"){S.vdSt=t.value;render()}
  else if(t.id==="eqFiltro"){S.eqFiltro=t.value;render()}
  else if(t.id==="catPf"){S.catPf=t.value;render()}
  else if(t.id==="vdVend"){S.vdVend=t.value;render()}
  else if(t.id==="cliOri"){S.cliOri=t.value;render()}
  else if(t.id==="relDe"&&t.value){S.relDe=t.value;render()}
  else if(t.id==="relAte"&&t.value){S.relAte=t.value;render()}
  else if(t.id==="comBase"){if(S.verComo){toast("Volte para a visão de administração para alterar");render();return}patch("config","clinica",{comissaoBase:t.value}).then(ok=>{if(ok){if(S.cfgDraft)S.cfgDraft.comissaoBase=t.value;toast("Base da comissão salva")}})}
  else if(t.dataset.cfgbool&&S.cfgDraft){const path=t.dataset.cfgbool.split(".");let o=S.cfgDraft;for(let i=0;i<path.length-1;i++){o[path[i]]=o[path[i]]||{};o=o[path[i]]}o[path[path.length-1]]=t.checked;if(path[0]==="profissionais"&&path[2]==="ativo"&&(S.eqFiltro||"ativas")!=="todas")toast(t.checked?"Pessoa ativada. Ela aparece em Somente ativas.":"Pessoa marcada como inativa. Ela aparece em Somente inativas.");if(path[0]==="horarios"||path[0]==="profissionais")render()}
  else if(t.dataset.siteoculta&&S.cfgDraft){const k=t.dataset.siteoculta;const arr=new Set(S.cfgDraft.site[k]||[]);t.checked?arr.delete(t.value):arr.add(t.value);S.cfgDraft.site[k]=[...arr]}
  else if(t.dataset.cfgarr&&S.cfgDraft){const path=t.dataset.cfgarr.split(".");let o=S.cfgDraft;for(let i=0;i<path.length-1;i++)o=o[path[i]];const k=path[path.length-1];const arr=new Set(o[k]||[]);t.checked?arr.add(t.value):arr.delete(t.value);o[k]=[...arr];render()}
  else if(t.dataset.cfg&&S.cfgDraft&&t.tagName==="SELECT"){render()}});
/* ---------- comunicados para a equipe ---------- */
const FUNCOES_COM=[["todos","Toda a equipe"],["gerente","Gerência"],["vendas","Vendas e recepção"],["aplicadora","Aplicadoras"]];
const podeComunicar=()=>papelReal()==="admin"||pode("config")||pode("financeiro");
const comLido=(c,uid)=>S.comLidos.some(l=>l.comunicadoId===c.id&&l.userId===uid);
function comunicadosAtivos(){const t=today();const f=papelReal();return S.comunicados.filter(c=>(!c.inicio||c.inicio<=t)&&(!c.fim||c.fim>=t)&&(f==="admin"||!(c.para||[]).length||(c.para||[]).includes("todos")||(c.para||[]).includes(f))).sort((a,b)=>(b.criadoEm||"").localeCompare(a.criadoEm||""))}
function comunicadosCard(){if(loading("comunicados"))return"";const l=comunicadosAtivos();const uid=S.me?.id;const nl=l.filter(c=>!comLido(c,uid));
  if(!l.length)return podeComunicar()?`<div class="card com-topo com-vazio"><div class="who"><b>Nenhum comunicado para a equipe agora</b><small>O que você escrever aparece aqui, no topo do painel de todo mundo.</small></div><div class="row"><button class="btn sm ghost" data-act="comunicados">Ver anteriores</button><button class="btn sm primary" data-act="comNovo">Escrever comunicado</button></div></div>`:"";
  return `<div class="card com-topo"><div class="card-head"><h2>Comunicados</h2><span>${nl.length?`${nl.length} não lido${nl.length>1?"s":""}`:"Todos lidos"}</span><button class="btn sm ghost" data-act="comunicados">${podeComunicar()?"Gerenciar":"Ver todos"}</button></div>
    ${(nl.length?nl:l.slice(0,2)).slice(0,3).map(c=>`<div class="com-card ${comLido(c,uid)?"":"novo"}"><b>${esc(c.titulo)}</b><p style="margin:4px 0;white-space:pre-wrap">${esc(c.texto||"")}</p><small style="color:var(--muted)">${esc(c.autor||"")} · ${fmtDate((c.criadoEm||"").slice(0,10))}${c.fim?` · até ${fmtDate(c.fim)}`:""}</small>${comLido(c,uid)?"":`<div class="row" style="justify-content:flex-end"><button class="btn sm primary" data-act="comLer" data-id="${esc(c.id)}">Li e entendi</button></div>`}</div>`).join("")}</div>`}
function comModal(x){const n=!x;x=x?clone(x):{titulo:"",texto:"",inicio:today(),fim:addDays(today(),7),para:["todos"]};
  openModal({title:n?"Novo comunicado":"Comunicado",wide:true,left:n?"":`<button type="button" class="btn danger" id="comDel">Excluir</button>`,
    body:`${fld("cm_t","Título *",`<input type="text" id="cm_t" name="titulo" required maxlength="100" value="${esc(x.titulo)}">`)}${fld("cm_x","Mensagem *",`<textarea id="cm_x" name="texto" required maxlength="2000" style="min-height:120px">${esc(x.texto)}</textarea>`)}
      <div class="fgrid">${fld("cm_i","Mostrar de",`<input type="date" id="cm_i" name="inicio" value="${esc(x.inicio||"")}">`)}${fld("cm_f","até",`<input type="date" id="cm_f" name="fim" value="${esc(x.fim||"")}">`)}</div>
      <div class="field"><span class="flabel">Para quem</span><div class="row" style="gap:14px">${FUNCOES_COM.map(([k,l])=>`<label style="display:flex;gap:6px;align-items:center"><input type="checkbox" name="para" value="${k}" ${(x.para||[]).includes(k)?"checked":""}> ${esc(l)}</label>`).join("")}</div></div>
      ${n?"":`<h3 class="det-h">Quem já leu</h3>${(()=>{const ls=S.comLidos.filter(l=>l.comunicadoId===x.id);return ls.length?`<div class="list">${ls.map(l=>`<div class="li"><div class="who"><b>${esc(l.nome||"—")}</b></div><small>${esc(new Date(l.em).toLocaleString("pt-BR"))}</small></div>`).join("")}</div>`:`<div class="empty">Ninguém leu ainda.</div>`})()}`}`,
    onOpen:()=>{const d=$("#comDel");if(d)d.onclick=async()=>{if(!d.dataset.sure){d.dataset.sure="1";d.textContent="Confirmar exclusão";return}if(await del("comunicados",x.id)){toast("Comunicado excluído");closeModal()}}},
    onSubmit:async fd=>{const para=fd.getAll("para");if(!para.length){toast("Escolha para quem");return false}const ini=fd.get("inicio"),fim=fd.get("fim");if(ini&&fim&&fim<ini){toast("A data final é antes da inicial");return false}
      const d={...x};delete d.id;Object.assign(d,{titulo:String(fd.get("titulo")).trim(),texto:String(fd.get("texto")).trim(),inicio:ini||"",fim:fim||"",para});if(n){d.criadoEm=new Date().toISOString();d.autor=euMembro()?.nome||S.me?.nome||"Administração"}
      const id=await save("comunicados",n?null:x.id,d);if(id)toast("Comunicado salvo");return!!id}})}
function comListaModal(){const pc=podeComunicar();const t=today();const uid=S.me?.id;const l=(pc?[...S.comunicados]:comunicadosAtivos()).sort((a,b)=>(b.criadoEm||"").localeCompare(a.criadoEm||""));
  const equipe=S.config.profissionais.filter(p=>p.ativo!==false&&p.userId).length;
  openModal({title:"Comunicados para a equipe",wide:true,submit:"",left:pc?`<button type="button" class="btn primary" id="comNovo">Novo comunicado</button>`:"",
    body:l.length?`<div class="list">${l.map(c=>{const lid=S.comLidos.filter(x=>x.comunicadoId===c.id).length;const ativo=(!c.inicio||c.inicio<=t)&&(!c.fim||c.fim>=t);return `<div class="li"><div class="who"><b>${esc(c.titulo)}</b><small>${esc((c.para||[]).map(k=>(FUNCOES_COM.find(f=>f[0]===k)||[,k])[1]).join(", "))} · ${c.inicio?fmtDate(c.inicio):"—"} a ${c.fim?fmtDate(c.fim):"sem fim"}${ativo?"":" · fora do período"}${pc?` · lido por ${lid}${equipe?" de "+equipe:""}`:""}</small></div>${comLido(c,uid)?`<span class="pill realizado">Lido</span>`:`<button class="btn sm" data-cl="${esc(c.id)}">Li e entendi</button>`}${pc?`<button class="btn sm ghost" data-ce="${esc(c.id)}">Abrir</button>`:""}</div>`}).join("")}</div>`:`<div class="empty">Nenhum comunicado.</div>`,
    onOpen:()=>{const nb=$("#comNovo");if(nb)nb.onclick=()=>{closeModal();comModal(null)};document.querySelectorAll("[data-ce]").forEach(b=>b.onclick=()=>{const c=S.comunicados.find(x=>x.id===b.dataset.ce);closeModal();if(c)comModal(c)});document.querySelectorAll("[data-cl]").forEach(b=>b.onclick=async()=>{await A.comLer({id:b.dataset.cl});closeModal()})}})}
Object.assign(A,{comunicados:()=>comListaModal(),
  comLer:async d=>{const uid=S.me?.id;if(!uid||S.comLidos.some(l=>l.comunicadoId===d.id&&l.userId===uid))return;const id=await save("comunicadosLidos",`${d.id}-${uid}`.replace(/[^A-Za-z0-9_-]/g,"").slice(0,80),{comunicadoId:d.id,userId:uid,nome:euMembro()?.nome||S.me?.nome||"",em:new Date().toISOString()});if(id)toast("Leitura registrada")}});
/* ---------- financeiro: outras entradas, exclusão em lote, notas em lote; venda: resumo para a cliente ---------- */
const CAT_RECEITA=["Aporte de sócio","Empréstimo","Rendimento da conta","Reembolso","Outra entrada"];
function recModal(x){const n=!x;x=x?clone(x):{descricao:"",categoria:CAT_RECEITA[0],valor:"",data:today(),forma:"pix",contaId:"",obs:""};
  openModal({title:n?"Nova entrada (não é venda)":"Entrada",left:n?"":`<button type="button" class="btn danger" id="rcDel">Excluir</button>`,
    body:`<div class="fgrid">${fld("rc_d","Descrição *",`<input type="text" id="rc_d" name="descricao" required maxlength="120" value="${esc(x.descricao)}" placeholder="Ex.: aporte para compra do laser">`)}${fld("rc_c","Tipo",`<select id="rc_c" name="categoria">${[...new Set([...CAT_RECEITA,x.categoria].filter(Boolean))].map(c=>opt(c,c,x.categoria===c)).join("")}</select>`)}</div>
      <div class="fgrid">${fld("rc_v","Valor (R$) *",`<input type="number" id="rc_v" name="valor" required min="0.01" step="0.01" value="${esc(x.valor)}">`)}${fld("rc_dt","Data *",`<input type="date" id="rc_dt" name="data" required value="${esc(x.data)}">`)}${fld("rc_f","Forma",`<select id="rc_f" name="forma">${Object.entries(FORMAS).filter(([k])=>k!=="recorrente").map(([k,l])=>opt(k,l,x.forma===k)).join("")}</select>`)}${contas().length?fld("rc_ct","Entrou em",`<select id="rc_ct" name="contaId"><option value="">—</option>${contas().map(c=>opt(c.id,c.nome,c.id===x.contaId)).join("")}</select>`):""}</div>
      ${fld("rc_o","Observações",`<textarea id="rc_o" name="obs" style="min-height:60px">${esc(x.obs||"")}</textarea>`)}`,
    onOpen:()=>{const d=$("#rcDel");if(d)d.onclick=async()=>{if(!d.dataset.sure){d.dataset.sure="1";d.textContent="Confirmar exclusão";return}await logExclusao("receita",`${x.descricao} · ${BRL(x.valor)} · ${fmtDate(x.data)}`);if(await del("receitas",x.id)){toast("Entrada excluída");closeModal()}}},
    onSubmit:async fd=>{const v=+fd.get("valor")||0;if(v<=0){toast("Informe o valor");return false}const d={...x};delete d.id;Object.assign(d,{descricao:String(fd.get("descricao")||"").trim(),categoria:fd.get("categoria"),valor:v,data:fd.get("data"),forma:fd.get("forma"),contaId:fd.get("contaId")||contaPadrao(fd.get("forma")),obs:String(fd.get("obs")||"")});if(n){d.criadoEm=new Date().toISOString();d.criadoPor=euMembro()?.nome||""}
      const id=await save("receitas",n?null:x.id,d);if(id)toast("Entrada salva");return!!id}})}
function nfLoteModal(){const mes=S.finMes||mesAtual();const f=nfCampo();const ps=S.pags.filter(p=>recebido(p)&&(p.pagoEm||"").startsWith(mes)&&!(p.nf&&!p.nf.automatica)&&p[f]?.status!=="emitida").sort((a,b)=>a.pagoEm.localeCompare(b.pagoEm));
  if(!ps.length){toast("Nada a emitir neste mês");return}const cf=S.config.nfse||{};
  openModal({title:nfAmb()==="producao"?"Emitir notas em lote":"Emitir notas de TESTE em lote",wide:true,submit:"Emitir as marcadas",
    body:`<p style="margin:0">Recebimentos de ${esc(monthName(mes))} sem nota. Cada nota sai com o valor recebido e a descrição padrão. Clientes sem CPF ficam desmarcadas.</p>${nfAmb()==="producao"?"":`<div class="note warn">Modo de teste: as notas não têm valor fiscal.</div>`}
      <div class="row" style="margin:6px 0"><label style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="nlTodas" checked> Marcar todas</label></div>
      <div class="tbl-wrap" style="max-height:50vh"><table><thead><tr><th></th><th>Recebido</th><th>Cliente</th><th>Descrição</th><th class="num">Valor</th><th>Situação</th></tr></thead><tbody>${ps.map(p=>{const c=cli(p.clienteId);const ok=!!c?.cpf;return `<tr><td><input type="checkbox" name="nl" value="${esc(p.id)}" ${ok?"checked":""} aria-label="Emitir nota de ${esc(c?.nome||"")}"></td><td class="num">${fmtDate(p.pagoEm)}</td><td>${esc(c?.nome||"Cliente removida")}${ok?"":`<br><small class="neg">sem CPF</small>`}</td><td>${esc(p.descricao||"")}${p.parcela?` (${esc(p.parcela)})`:""}</td><td class="num">${BRL(p.valorRecebidoGateway||p.valor)}</td><td id="nl_${esc(p.id)}">${p[f]?.status==="erro"?`<small class="neg">recusada antes</small>`:"—"}</td></tr>`}).join("")}</tbody></table></div><p id="nlRes" style="margin:6px 0 0"></p>`,
    onOpen:()=>{$("#nlTodas").onchange=e=>document.querySelectorAll("input[name=nl]").forEach(i=>i.checked=e.target.checked)},
    onSubmit:async(fd,form)=>{const ids=fd.getAll("nl");if(!ids.length){toast("Marque pelo menos uma");return false}let ok=0,er=0;const btn=form.querySelector("[type=submit]");if(btn)btn.disabled=true;
      for(const id of ids){const p=(grupo(S.pags,"id").get(id)||[])[0];if(!p)continue;const cel=$("#nl_"+CSS.escape(id));if(cel)cel.textContent="Enviando…";
        try{const r=await SL.api("POST",`/api/pagamentos/${encodeURIComponent(id)}/nfse`,{valor:+(p.valorRecebidoGateway||p.valor),descricao:`${cf.descricao||"Serviço de depilação a laser"}${p.descricao?` - ${p.descricao}`:""}${p.parcela?` (parcela ${p.parcela})`:""}`});ok++;if(cel)cel.innerHTML=`<span class="pill realizado">Nº ${esc(r.nf?.numero||"")}</span>`}
        catch(e){er++;if(cel)cel.innerHTML=`<small class="neg">${esc(e.userMessage||"recusada")}</small>`}
        $("#nlRes").textContent=`${ok} emitida${ok===1?"":"s"}${er?`, ${er} com erro`:""} de ${ids.length}.`}
      if(btn)btn.disabled=false;toast(`${ok} nota${ok===1?"":"s"} emitida${ok===1?"":"s"}${er?`, ${er} com erro`:""}`);return er?false:true}})}
Object.assign(A,{
  newRec:()=>recModal(null),openRec:d=>{const x=(S.receitas||[]).find(y=>y.id===d.id);if(x)recModal(x)},
  nfLote:()=>nfLoteModal(),
  despSel:d=>{const s=new Set(S.despSel||[]);s.has(d.id)?s.delete(d.id):s.add(d.id);S.despSel=[...s];render()},
  despSelTodas:()=>{const f=S.finDesp;const mes=S.finMes||mesAtual();const fs={abertas:x=>x.status==="pendente",vencidas:x=>despStatus(x)==="vencido",pagas:x=>x.status==="pago"&&(x.pagoEm||"").startsWith(mes),todas:()=>true};const ids=S.despesas.filter(fs[f]).map(x=>x.id);S.despSel=ids.every(i=>(S.despSel||[]).includes(i))?[]:ids;render()},
  despSelLimpar:()=>{S.despSel=[];render()},
  despExcluirSel:()=>{const xs=S.despesas.filter(x=>(S.despSel||[]).includes(x.id));if(!xs.length)return;
    openModal({title:"Excluir despesas",submit:`Excluir ${xs.length}`,body:`<p style="margin:0">Vai excluir ${xs.length} despesa${xs.length>1?"s":""} somando <b>${BRL(sumV(xs))}</b>. Cada uma fica no Histórico de exclusões.</p>${xs.some(x=>x.status==="pago")?`<div class="note warn">${xs.filter(x=>x.status==="pago").length} já estão pagas: o caixa e o DRE desses dias vão mudar.</div>`:""}`,
      onSubmit:async()=>{let n=0;for(const x of xs){await logExclusao("despesa",`${x.descricao} · ${BRL(x.valor)} · vencimento ${fmtDate(x.vencimento)}${x.status==="pago"?" · paga":""}`);if(await del("despesas",x.id)){n++;if(x.comissaoId&&S.comissoes.some(c=>c.id===x.comissaoId))await patch("comissoes",x.comissaoId,{status:"fechado",pagoEm:"",despesaId:""})}}S.despSel=[];toast(`${n} despesa${n===1?"":"s"} excluída${n===1?"":"s"}`)}})},
  imprResumo:d=>{const v=venda(d.id);if(v)imprimirResumoVenda(v)},
  resumoVenda:async d=>{const v=venda(d.id);if(!v)return;try{const r=await SL.api("POST",`/api/vendas/${encodeURIComponent(v.id)}/resumo-link`);const c=cli(v.clienteId)||{};const tel=menor(c)&&c.resp?.tel?c.resp.tel:c.tel;
    const wa=waTo(tel,`Olá, ${(c.nomeSocial||c.nome||"").split(" ")[0]}! Aqui está o resumo da sua compra na ${S.config.nome||"clínica"}, com as sessões e os pagamentos: ${r.url}`);
    closeModal();openModal({title:"Resumo da venda para a cliente",submit:"",body:`<p style="margin:0">A cliente vê os itens, as sessões feitas e as parcelas. Sem CPF nem dados de saúde. O link vale 60 dias; gerar outro desativa este.</p><input type="text" readonly value="${esc(r.url)}" id="rsUrl"><div class="row">${wa?`<a class="btn primary" href="${esc(wa)}" target="_blank" rel="noopener">Enviar pelo WhatsApp</a>`:""}<button type="button" class="btn" id="rsCopy">Copiar link</button><a class="btn ghost" href="${esc(r.url)}" target="_blank" rel="noopener">Ver como a cliente</a></div>`,
      onOpen:()=>{$("#rsUrl").onfocus=e=>e.target.select();$("#rsCopy").onclick=()=>navigator.clipboard?.writeText(r.url).then(()=>toast("Link copiado"),()=>toast("Copie manualmente"))}})}catch(e){toast(e.userMessage||"Não foi possível gerar o link")}}});
/* ---------- documentos da cliente: receituário, declaração de comparecimento e arquivos ---------- */
const docsCli=cid=>[...(grupo(S.prontuario,"clienteId").get(cid)||[]),...(grupo(S.arquivos,"clienteId").get(cid)||[])];
const fmtBytes=n=>n>=1048576?(n/1048576).toFixed(1).replace(".",",")+" MB":Math.max(1,Math.round(n/1024))+" KB";
function cabecalhoDoc(){const cf=S.config;const l=[cf.docCnpj||cf.nfse?.cnpj?"CNPJ "+(cf.docCnpj||cf.nfse.cnpj):"",cf.docTelefone||"",cf.docEndereco||""].filter(Boolean);
  return `<div style="text-align:center;border-bottom:1px solid #000;padding-bottom:8px;margin-bottom:18px"><b style="font-size:15pt">${esc(cf.nome||"Clínica")}</b>${l.length?`<br><small>${esc(l.join(" · "))}</small>`:""}</div>`}
function imprimirHtml(html){const pa=$("#printArea");pa.innerHTML=`<div style="white-space:normal">${html}</div>`;window.print()}
function assinaturaLinha(nome,reg){return `<div style="margin-top:60px;text-align:center"><div style="border-top:1px solid #000;width:60%;margin:0 auto 4px"></div>${esc(nome||"")}${reg?`<br><small>${esc(reg)}</small>`:""}</div>`}
function documentosTab(c){const pr=(grupo(S.prontuario,"clienteId").get(c.id)||[]).slice().sort((a,b)=>(b.data||"").localeCompare(a.data||""));const rx=pr.filter(x=>x.tipo==="receita"),dc=pr.filter(x=>x.tipo==="declaracao");
  const arqs=(grupo(S.arquivos,"clienteId").get(c.id)||[]).slice().sort((a,b)=>(b.criadoEm||"").localeCompare(a.criadoEm||""));const pastas=[...new Set(arqs.map(a=>a.pasta||""))].sort((a,b)=>a.localeCompare(b,"pt-BR"));
  const saude=pode("anamnese");
  return `${saude?`<div class="grid2"><div class="card"><div class="card-head"><h2>Receituário</h2><button class="btn sm primary" data-act="newRx" data-cli="${esc(c.id)}">Nova receita</button></div>
    ${rx.length?`<div class="list">${rx.map(x=>`<div class="li"><div class="who"><b>${fmtDate(x.data)} · ${esc((x.itens||[]).map(i=>i.remedio).filter(Boolean).join(", ")||"Receita")}</b><small>Assina: ${esc(x.assinante||"—")}${(x.impressoes||[]).length?` · impressa ${x.impressoes.length}x, última em ${esc(new Date(x.impressoes[x.impressoes.length-1].em).toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short"}))} por ${esc(x.impressoes[x.impressoes.length-1].por||"—")}`:" · ainda não impressa"}</small></div><div class="row" style="flex-wrap:nowrap"><button class="btn sm" data-act="printRx" data-id="${esc(x.id)}">Imprimir</button><button class="btn sm ghost" data-act="openRx" data-id="${esc(x.id)}">Editar</button></div></div>`).join("")}</div>`:`<div class="empty">Nenhuma receita. Use para pomadas, cuidados pós-sessão ou outras orientações com remédio.</div>`}</div>
    <div class="card"><div class="card-head"><h2>Declaração de comparecimento</h2><button class="btn sm primary" data-act="newDc" data-cli="${esc(c.id)}">Nova declaração</button></div>
    ${dc.length?`<div class="list">${dc.map(x=>`<div class="li"><div class="who"><b>${fmtDate(x.data)} · das ${esc(x.inicio||"")} às ${esc(x.fim||"")}</b><small>${esc(x.finalidade||"Para fins de comprovação")}${(x.impressoes||[]).length?` · impressa ${x.impressoes.length}x`:""}</small></div><div class="row" style="flex-wrap:nowrap"><button class="btn sm" data-act="printDc" data-id="${esc(x.id)}">Imprimir</button><button class="btn sm ghost" data-act="openDc" data-id="${esc(x.id)}">Editar</button></div></div>`).join("")}</div>`:`<div class="empty">Nenhuma declaração. A cliente apresenta no trabalho ou na escola.</div>`}</div></div>`:""}
  ${pode("clientes")?`<div class="card" style="margin-top:16px"><div class="card-head"><h2>Arquivos da cliente</h2><span>${arqs.length} arquivo${arqs.length===1?"":"s"}</span><label class="btn sm primary" style="cursor:pointer">Enviar arquivo<input type="file" id="arqIn" data-cli="${esc(c.id)}" accept="application/pdf,image/jpeg,image/png,image/webp" multiple hidden></label></div>
    <p style="margin:0 0 10px;color:var(--muted);font-size:.86rem">Exames, laudos, termos em papel escaneados. PDF ou imagem, até 5 MB cada.</p>
    ${arqs.length?pastas.map(p=>`<h3 class="det-h">${esc(p||"Sem pasta")}</h3><div class="list">${arqs.filter(a=>(a.pasta||"")===p).map(a=>`<div class="li"><div class="who"><b>${a.tipo==="application/pdf"?"📄":"🖼"} ${esc(a.nome)}</b><small>${esc(fmtDate((a.criadoEm||"").slice(0,10)))} · ${esc(fmtBytes(+a.bytes||0))}${a.criadoPor?" · "+esc(a.criadoPor):""}${a.descricao?" · "+esc(a.descricao):""}</small></div><div class="row" style="flex-wrap:nowrap"><a class="btn sm" href="/api/arquivos/${encodeURIComponent(a.id)}" target="_blank" rel="noopener">Abrir</a><button class="btn sm ghost" data-act="editArq" data-id="${esc(a.id)}">Editar</button></div></div>`).join("")}</div>`).join(""):`<div class="empty">Nenhum arquivo enviado.</div>`}</div>`:""}`}
function lerArquivo(f){return new Promise((ok,erro)=>{const r=new FileReader();r.onload=()=>ok(r.result);r.onerror=erro;r.readAsDataURL(f)})}
function arqUploadModal(cid,files){const pastas=[...new Set((grupo(S.arquivos,"clienteId").get(cid)||[]).map(a=>a.pasta).filter(Boolean))];
  openModal({title:files.length>1?`Enviar ${files.length} arquivos`:"Enviar arquivo",submit:"Enviar",
    body:`<p style="margin:0">${files.map(f=>`<b>${esc(f.name)}</b> (${esc(fmtBytes(f.size))})`).join("<br>")}</p>${files.some(f=>f.size>5*1048576)?`<div class="note bad">Arquivos acima de 5 MB não serão enviados.</div>`:""}
      <div class="fgrid">${fld("au_p","Pasta",`<input type="text" id="au_p" name="pasta" list="au_pl" placeholder="Ex.: Exames, Termos"><datalist id="au_pl">${["Exames","Termos e autorizações","Documentos pessoais",...pastas].filter((x,i,a)=>a.indexOf(x)===i).map(p=>`<option value="${esc(p)}">`).join("")}</datalist>`)}${fld("au_d","Descrição",`<input type="text" id="au_d" name="descricao" maxlength="200">`)}</div>`,
    onSubmit:async fd=>{let n=0;for(const f of files){if(f.size>5*1048576)continue;if(!/^(application\/pdf|image\/(jpeg|png|webp))$/.test(f.type)){toast(`${f.name}: tipo não aceito`);continue}
      try{await SL.api("POST","/api/arquivos",{clienteId:cid,nome:f.name,pasta:String(fd.get("pasta")||""),descricao:String(fd.get("descricao")||""),arquivo:await lerArquivo(f)});n++}catch(e){toast(`${f.name}: ${e.userMessage||"não foi enviado"}`);return false}}
      if(n)toast(n>1?`${n} arquivos enviados`:"Arquivo enviado")}})}
function arqEditModal(a){openModal({title:"Arquivo",left:`<button type="button" class="btn danger" id="arqDel">Excluir</button>`,
    body:`<div class="fgrid">${fld("ae_n","Nome *",`<input type="text" id="ae_n" name="nome" required maxlength="120" value="${esc(a.nome||"")}">`)}${fld("ae_p","Pasta",`<input type="text" id="ae_p" name="pasta" maxlength="60" value="${esc(a.pasta||"")}">`)}</div>${fld("ae_d","Descrição",`<input type="text" id="ae_d" name="descricao" maxlength="200" value="${esc(a.descricao||"")}">`)}`,
    onOpen:()=>{const d=$("#arqDel");d.onclick=async()=>{if(!d.dataset.sure){d.dataset.sure="1";d.textContent="Confirmar exclusão";return}try{await SL.api("DELETE",`/api/arquivos/${encodeURIComponent(a.id)}`);toast("Arquivo excluído");closeModal()}catch(e){toast(e.userMessage||"Não foi possível excluir")}}},
    onSubmit:async fd=>{try{await SL.api("PATCH",`/api/arquivos/${encodeURIComponent(a.id)}`,{nome:String(fd.get("nome")||""),pasta:String(fd.get("pasta")||""),descricao:String(fd.get("descricao")||"")});toast("Arquivo salvo");return true}catch(e){toast(e.userMessage||"Não foi possível salvar");return false}}})}
function assinantes(){return S.config.profissionais.filter(p=>p.ativo!==false&&(funcaoOf(p)==="aplicadora"||funcaoOf(p)==="admin"||p.registro))}
function rxModal(x,cid){const n=!x;const c=cli(n?cid:x.clienteId);const ult=(grupo(S.prontuario,"clienteId").get(c?.id)||[]).filter(r=>r.tipo==="receita").sort((a,b)=>(b.data||"").localeCompare(a.data||""))[0];
  x=x?clone(x):{tipo:"receita",clienteId:cid,data:today(),assinante:euMembro()?.nome||"",registro:euMembro()?.registro||"",itens:[{remedio:"",dosagem:"",posologia:"",dias:""}],orientacoes:""};
  let itens=(x.itens||[]).length?x.itens.map(i=>({...i})):[{remedio:"",dosagem:"",posologia:"",dias:""}];
  const linha=(i,k)=>`<div class="rx-row" data-k="${k}"><input type="text" data-f="remedio" placeholder="Remédio" value="${esc(i.remedio||"")}" aria-label="Remédio"><input type="text" data-f="dosagem" placeholder="Dosagem" value="${esc(i.dosagem||"")}" aria-label="Dosagem"><input type="text" data-f="posologia" placeholder="Posologia (como usar)" value="${esc(i.posologia||"")}" aria-label="Posologia"><input type="number" data-f="dias" min="0" placeholder="Dias" value="${esc(i.dias||"")}" aria-label="Tempo de uso em dias"><button type="button" class="btn sm ghost" data-rxrm="${k}" aria-label="Remover remédio">×</button></div>`;
  openModal({title:n?`Nova receita · ${c?.nome||""}`:`Receita · ${c?.nome||""}`,wide:true,submit:"Salvar receita",left:n?(ult?`<button type="button" class="btn" id="rxCopia">Copiar da última receita</button>`:""):`<button type="button" class="btn danger" id="rxDel">Excluir</button>`,
    body:`<div class="fgrid">${fld("rx_d","Data *",`<input type="date" id="rx_d" name="data" required value="${esc(x.data)}">`)}${fld("rx_a","Quem assina *",`<input type="text" id="rx_a" name="assinante" required list="rx_al" value="${esc(x.assinante||"")}"><datalist id="rx_al">${assinantes().map(p=>`<option value="${esc(p.nome)}">`).join("")}</datalist>`)}${fld("rx_r","Registro profissional",`<input type="text" id="rx_r" name="registro" value="${esc(x.registro||"")}" placeholder="Ex.: CRBM 1234">`)}</div>
      <div class="fsec"><h3>Remédios</h3><div class="rx-head"><span>Remédio</span><span>Dosagem</span><span>Posologia</span><span>Dias</span><span></span></div><div id="rx_l"></div><button type="button" class="btn sm" id="rx_add">Adicionar remédio</button></div>
      ${fld("rx_o","Orientações",`<textarea id="rx_o" name="orientacoes" placeholder="Ex.: evitar sol por 7 dias; usar protetor FPS 50">${esc(x.orientacoes||"")}</textarea>`)}`,
    onOpen:form=>{const draw=()=>{$("#rx_l").innerHTML=itens.map(linha).join("")};draw();
      $("#rx_l").addEventListener("input",e=>{const r=e.target.closest(".rx-row");if(r)itens[+r.dataset.k][e.target.dataset.f]=e.target.value});
      $("#rx_l").addEventListener("click",e=>{const b=e.target.closest("[data-rxrm]");if(!b)return;itens.splice(+b.dataset.rxrm,1);if(!itens.length)itens.push({remedio:"",dosagem:"",posologia:"",dias:""});draw()});
      $("#rx_add").onclick=()=>{itens.push({remedio:"",dosagem:"",posologia:"",dias:""});draw()};
      const cp=$("#rxCopia");if(cp)cp.onclick=()=>{itens=(ult.itens||[]).map(i=>({...i}));form.orientacoes.value=ult.orientacoes||"";draw();toast("Copiado da receita de "+fmtDate(ult.data))};
      const dl=$("#rxDel");if(dl)dl.onclick=async()=>{if(!dl.dataset.sure){dl.dataset.sure="1";dl.textContent="Confirmar exclusão";return}if(await del("prontuario",x.id)){toast("Receita excluída");closeModal()}}},
    onSubmit:async fd=>{const its=itens.map(i=>({remedio:String(i.remedio||"").trim(),dosagem:String(i.dosagem||"").trim(),posologia:String(i.posologia||"").trim(),dias:i.dias===""?"":+i.dias||""})).filter(i=>i.remedio);
      if(!its.length&&!String(fd.get("orientacoes")||"").trim()){toast("Informe pelo menos um remédio ou orientação");return false}
      const d={...x};delete d.id;Object.assign(d,{data:fd.get("data"),assinante:String(fd.get("assinante")||"").trim(),registro:String(fd.get("registro")||"").trim(),itens:its,orientacoes:String(fd.get("orientacoes")||"").trim()});if(n){d.criadoEm=new Date().toISOString();d.criadoPor=euMembro()?.nome||""}
      const id=await save("prontuario",n?null:x.id,d);if(!id)return false;toast("Receita salva");if(n)setTimeout(()=>A.printRx({id}),80)}})}
function dcModal(x,cid){const n=!x;const c=cli(n?cid:x.clienteId);const hj=(grupo(S.ags,"clienteId").get(c?.id)||[]).filter(a=>a.data===today()&&a.status!=="cancelado").sort(byHora);
  const ini=hj[0]?.chegouEm?new Date(hj[0].chegouEm).toTimeString().slice(0,5):hj[0]?.hora||"";const ultA=hj[hj.length-1];const fim=ultA?fromMin(toMin(ultA.hora)+(+ultA.duracao||30)):"";
  x=x?clone(x):{tipo:"declaracao",clienteId:cid,data:today(),inicio:ini,fim,finalidade:"",assinante:euMembro()?.nome||""};
  openModal({title:n?`Declaração de comparecimento · ${c?.nome||""}`:"Declaração de comparecimento",submit:"Salvar",left:n?"":`<button type="button" class="btn danger" id="dcDel">Excluir</button>`,
    body:`<div class="fgrid">${fld("dc_d","Data *",`<input type="date" id="dc_d" name="data" required value="${esc(x.data)}">`)}${fld("dc_i","Chegada *",`<input type="time" id="dc_i" name="inicio" required value="${esc(x.inicio||"")}">`)}${fld("dc_f","Saída *",`<input type="time" id="dc_f" name="fim" required value="${esc(x.fim||"")}">`)}</div>
      <div class="fgrid">${fld("dc_p","Finalidade",`<input type="text" id="dc_p" name="finalidade" value="${esc(x.finalidade||"")}" placeholder="Ex.: apresentar no trabalho">`)}${fld("dc_a","Quem assina",`<input type="text" id="dc_a" name="assinante" list="dc_al" value="${esc(x.assinante||"")}"><datalist id="dc_al">${assinantes().map(p=>`<option value="${esc(p.nome)}">`).join("")}</datalist>`)}</div>${n&&hj.length?`<div class="note info">Horários preenchidos pelo agendamento de hoje.</div>`:""}`,
    onOpen:()=>{const dl=$("#dcDel");if(dl)dl.onclick=async()=>{if(!dl.dataset.sure){dl.dataset.sure="1";dl.textContent="Confirmar exclusão";return}if(await del("prontuario",x.id)){toast("Declaração excluída");closeModal()}}},
    onSubmit:async fd=>{if(toMin(fd.get("fim"))<=toMin(fd.get("inicio"))){toast("A saída precisa ser depois da chegada");return false}
      const d={...x};delete d.id;Object.assign(d,{data:fd.get("data"),inicio:fd.get("inicio"),fim:fd.get("fim"),finalidade:String(fd.get("finalidade")||"").trim(),assinante:String(fd.get("assinante")||"").trim()});if(n){d.criadoEm=new Date().toISOString();d.criadoPor=euMembro()?.nome||""}
      const id=await save("prontuario",n?null:x.id,d);if(!id)return false;toast("Declaração salva");if(n)setTimeout(()=>A.printDc({id}),80)}})}
async function marcarImpressao(x){await patch("prontuario",x.id,{impressoes:[...(x.impressoes||[]),{em:new Date().toISOString(),por:euMembro()?.nome||(papelReal()==="admin"?"Administração":"")}]})}
Object.assign(A,{
  newRx:d=>rxModal(null,d.cli),openRx:d=>{const x=S.prontuario.find(y=>y.id===d.id);if(x)rxModal(x)},
  newDc:d=>dcModal(null,d.cli),openDc:d=>{const x=S.prontuario.find(y=>y.id===d.id);if(x)dcModal(x)},
  printRx:async d=>{const x=S.prontuario.find(y=>y.id===d.id);if(!x)return;const c=cli(x.clienteId)||{};
    imprimirHtml(`${cabecalhoDoc()}<h2 style="text-align:center;margin:0 0 16px">Receituário</h2><p><b>Paciente:</b> ${esc(c.nome||"")}${c.cpf?` · CPF ${esc(c.cpf)}`:""}</p>
      <ol style="padding-left:20px">${(x.itens||[]).map(i=>`<li style="margin-bottom:10px"><b>${esc(i.remedio)}</b>${i.dosagem?` · ${esc(i.dosagem)}`:""}<br>${esc(i.posologia||"")}${i.dias?` · por ${esc(i.dias)} dia${+i.dias===1?"":"s"}`:""}</li>`).join("")}</ol>
      ${x.orientacoes?`<p><b>Orientações:</b><br>${esc(x.orientacoes).replace(/\n/g,"<br>")}</p>`:""}<p style="margin-top:24px">${esc(fmtDateLong(x.data))}</p>${assinaturaLinha(x.assinante,x.registro)}`);await marcarImpressao(x)},
  printDc:async d=>{const x=S.prontuario.find(y=>y.id===d.id);if(!x)return;const c=cli(x.clienteId)||{};
    imprimirHtml(`${cabecalhoDoc()}<h2 style="text-align:center;margin:0 0 24px">Declaração de comparecimento</h2><p style="text-align:justify;line-height:1.8">Declaramos, para ${esc(x.finalidade||"os devidos fins")}, que <b>${esc(c.nome||"")}</b>${c.cpf?`, CPF ${esc(c.cpf)},`:""} esteve nesta clínica no dia <b>${esc(fmtDate(x.data))}</b>, das <b>${esc(x.inicio)}</b> às <b>${esc(x.fim)}</b>, para atendimento.</p><p style="margin-top:24px">${esc(fmtDateLong(x.data))}</p>${assinaturaLinha(x.assinante||S.config.nome)}`);await marcarImpressao(x)},
  editArq:d=>{const a=S.arquivos.find(y=>y.id===d.id);if(a)arqEditModal(a)}});
document.addEventListener("change",e=>{const t=e.target;if(t&&t.id==="arqIn"){const fs=[...t.files];if(fs.length>10){toast("Envie até 10 arquivos por vez");t.value="";return}if(fs.length)arqUploadModal(t.dataset.cli,fs);t.value=""}});
/* ---------- agenda: cancelar com motivo e horários antigos em aberto ---------- */
const motivosCancAg=()=>S.config.motivosCancAg&&S.config.motivosCancAg.length?S.config.motivosCancAg:MOTIVOS_CANC_AG;
function cancAgModal(ag,modo){const exc=modo==="excluir";const c=cli(ag.clienteId);
  const outros=(grupo(S.ags,"clienteId").get(ag.clienteId)||[]).filter(a=>a.id!==ag.id&&a.data===ag.data&&a.status!=="realizado"&&a.status!=="cancelado");
  openModal({title:exc?"Excluir agendamento":"Cancelar horário",submit:exc?"Excluir":"Cancelar horário",
    body:`<p style="margin:0"><b>${esc(c?.nome||"Cliente")}</b> · ${fmtDate(ag.data)} às ${esc(ag.hora)} · ${esc(agDesc(ag))}</p>
      ${exc?`<div class="note warn">Excluir apaga o horário da agenda e do histórico da cliente. Para manter o registro, prefira <b>Cancelar horário</b>. Toda exclusão fica no relatório Histórico de exclusões.</div>`:""}
      <div class="fgrid">${fld("ca_q","Quem pediu *",`<select id="ca_q" name="quem" required><option value="">Selecione…</option>${opt("cliente","A cliente",false)}${opt("clinica","A clínica",false)}</select>`)}${fld("ca_m","Motivo *",`<select id="ca_m" name="motivo" required><option value="">Selecione…</option>${motivosCancAg().map(m=>opt(m,m,false)).join("")}</select>`)}</div>
      ${fld("ca_o","Observação",`<textarea id="ca_o" name="obs" style="min-height:60px" placeholder="Opcional"></textarea>`)}
      ${outros.length?`<label style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="todos"> Fazer o mesmo com os outros ${outros.length} horário${outros.length>1?"s":""} desta cliente no dia (${outros.map(a=>esc(a.hora)).join(", ")})</label>`:""}`,
    onSubmit:async fd=>{const quem=fd.get("quem"),motivo=fd.get("motivo"),obs=String(fd.get("obs")||"").trim();if(!quem||!motivo){toast("Diga quem pediu e o motivo");return false}
      const alvo=[ag,...(fd.get("todos")==="on"?outros:[])];const info={quem,motivo,obs,em:new Date().toISOString(),por:euMembro()?.nome||(papelReal()==="admin"?"Administração":"")};
      for(const a of alvo){if(exc){await logExclusao("agendamento",`${cli(a.clienteId)?.nome||"Cliente"} · ${fmtDate(a.data)} ${a.hora} · ${agDesc(a)} · ${prof(a.profissionalId)?.nome||"sem profissional"} · ${ST_AG[a.status]||a.status}`,{clienteId:a.clienteId||"",data:a.data||"",quem,motivo,obs});if(!await del("agendamentos",a.id))return false}
        else if(!await patch("agendamentos",a.id,{status:"cancelado",cancelamento:info}))return false}
      toast(exc?(alvo.length>1?`${alvo.length} agendamentos excluídos`:"Agendamento excluído"):(alvo.length>1?`${alvo.length} horários cancelados`:"Horário cancelado"));
      if(alvo.some(a=>ABERTO(a.status)))avisarEspera(ag)}})}
/* Horários dos últimos 30 dias que ficaram sem "Realizado" ou "Faltou": deixam o saldo e as faltas errados. */
const agsEmAberto=()=>memo("agsAbertos",[S.ags,today()],()=>{const t=today(),lim=addDays(t,-30);return S.ags.filter(a=>a.data<t&&a.data>=lim&&ABERTO(a.status)).sort(byHora)});
function faixaAbertos(){const l=pode("agenda")?agsEmAberto():[];if(!l.length)return"";const dias=new Set(l.map(a=>a.data)).size;
  return `<div class="chip-aviso" role="status"><span class="dot bad" aria-hidden="true"></span><span><b>${l.length} horário${l.length>1?"s":""} de dias anteriores em aberto</b> (${dias} dia${dias>1?"s":""})</span><button class="btn sm" data-act="agAbertos">Resolver agora</button></div>`}
function agAbertosModal(){const l=agsEmAberto();if(!l.length){toast("Nenhum horário antigo em aberto");return}
  const porDia=[...grupo(l,"data").entries()];
  openModal({title:"Horários anteriores em aberto",wide:true,submit:"",
    body:`<p style="margin:0;color:var(--muted)">Últimos 30 dias. Cada linha some quando o status é resolvido.</p>${porDia.map(([d,as])=>`<h3 class="det-h">${esc(fmtDateLong(d))}</h3><div class="list">${as.map(a=>`<div class="li"><span class="t">${esc(a.hora)}</span><div class="who"><b>${esc(cli(a.clienteId)?.nome||"Cliente removida")}</b><small>${esc(agDesc(a))} · ${esc(prof(a.profissionalId)?.nome||"Sem profissional")} · ${esc(ST_AG[a.status])}</small></div><div class="row" style="flex-wrap:nowrap"><button type="button" class="btn sm primary" data-ab="ok" data-id="${esc(a.id)}">${a.tipo==="avaliacao"?"Compareceu":"Realizado"}</button><button type="button" class="btn sm" data-ab="falta" data-id="${esc(a.id)}">Faltou</button><button type="button" class="btn sm ghost" data-ab="abrir" data-id="${esc(a.id)}">Abrir</button></div></div>`).join("")}</div>`).join("")}`,
    onOpen:()=>{document.querySelectorAll("[data-ab]").forEach(b=>b.onclick=async()=>{const a=(grupo(S.ags,"id").get(b.dataset.id)||[])[0];if(!a)return;const k=b.dataset.ab;
      if(k==="falta"){if(await patch("agendamentos",a.id,{status:"faltou"})){toast("Falta registrada");b.closest(".li").remove();if(!document.querySelector("[data-ab]"))closeModal()}}
      else{closeModal();if(k==="abrir")agModal(a);else if(a.tipo==="avaliacao")A.compareceu({id:a.id});else registroModal(a)}})}})}

/* ---------- Inadimplência no cartão recorrente: lista, bloco da venda, notificar e rescindir ---------- */
const podeRescindir=()=>papelReal()==="admin"||papel()==="gerente";
function inadEstado(x){if(!x.notificacao)return["Notificar","warn","Ainda não notificada"];if(!x.prazoVencido)return["Aguardando prazo","info",`Notificada em ${fmtDate(String(x.notificacao.em).slice(0,10))}, prazo até ${fmtDate(x.notificacao.prazoAte)}`];return["Prazo vencido","bad",`Prazo terminou em ${fmtDate(x.notificacao.prazoAte)}: pode rescindir`]}
function inadCard(){if(!pode("pagamentos"))return"";const l=[...inadVendas().values()].sort((a,b)=>b.qtd-a.qtd||a.parcelas[0].vencimento.localeCompare(b.parcelas[0].vencimento));if(!l.length)return"";const r=inadRegras();
  return`<div class="card" style="margin-bottom:14px"><div class="card-head"><h2>Inadimplência no recorrente <small style="font-weight:400;color:var(--muted)">${l.length} contrato${l.length>1?"s":""} com ${r.parcelas}+ parcelas vencidas · atendimento suspenso</small></h2></div>
    <div class="tbl-wrap"><table><thead><tr><th>Cliente</th><th>Venda</th><th class="num">Parcelas vencidas</th><th class="num">Valor</th><th>Situação</th><th></th></tr></thead><tbody>${l.map(x=>{const v=venda(x.vendaId);const [st,cls,txt]=inadEstado(x);
      return`<tr><td><b>${esc(cli(x.clienteId)?.nome||"—")}</b></td><td>${esc(numeroVenda(v)||vendaDesc(v))}</td><td class="num">${x.qtd}</td><td class="num">${BRL(x.valor)}</td><td><span class="pill ${cls==="bad"?"vencido":cls==="warn"?"pendente":"pago"}" title="${esc(txt)}">${esc(st)}</span><br><small style="color:var(--muted)">${esc(txt)}</small></td><td><button type="button" class="btn sm" data-act="openVenda" data-id="${esc(x.vendaId)}">Abrir venda</button></td></tr>`}).join("")}</tbody></table></div>
    <p style="margin:8px 0 0;color:var(--muted);font-size:.85rem">O contrato sai desta lista sozinho quando as parcelas são pagas ou renegociadas. Notifique pela venda; a rescisão só fica disponível depois do prazo de ${r.prazoDias} dias.</p></div>`}
function inadBloco(v){const k=v.inadimplencia||{};const ns=k.notificacoes||[];const hist=ns.length?`<details style="margin-top:6px"><summary style="cursor:pointer;color:var(--muted);font-size:.86rem">Notificações enviadas (${ns.length})</summary><ul style="margin:6px 0 0;padding-left:18px;font-size:.86rem">${ns.slice().reverse().map(n=>`<li>${fmtDate(String(n.em).slice(0,10))} por ${esc(n.por||"—")} · ${esc((n.canais||[]).map(c=>c==="email"?"e-mail":"WhatsApp").join(" e "))} · ${n.qtd} parcelas (${BRL(n.valor)}) · prazo até ${fmtDate(n.prazoAte)}</li>`).join("")}</ul></details>`:"";
  if(k.rescisao){const a=k.rescisao.acerto||{};return`<h3 class="det-h">Rescisão por inadimplência</h3><div class="note bad">Rescindida em ${fmtDate(String(k.rescisao.em).slice(0,10))} por ${esc(k.rescisao.por||"")}. ${a.manual?esc(a.motivo||"Acerto calculado à mão."):`Pago ${BRL(a.pago)} · sessões feitas ${BRL(a.usado)} · multa ${BRL(a.multa)} (${a.multaPct}%) · ${a.devolver?`<b>devolver ${BRL(a.devolver)}</b> (lance a devolução como despesa no Financeiro)`:a.cobrar?`<b>cliente deve ${BRL(a.cobrar)}</b> (cobrança criada em Contas a receber)`:"sem saldo"}`}</div>${hist}`}
  const x=vendaSuspensa(v.id);if(!x)return ns.length?`<h3 class="det-h">Inadimplência</h3>${hist}`:"";const [st,cls,txt]=inadEstado(x);
  return`<h3 class="det-h">Inadimplência no recorrente</h3><div class="note bad">Atendimento suspenso: ${x.qtd} parcelas do cartão recorrente vencidas (${BRL(x.valor)}). ${esc(txt)}.</div>
    <div class="row" style="margin-top:6px"><button type="button" class="btn sm" data-act="inadNotificar" data-id="${esc(v.id)}">${x.notificacao?"Notificar de novo":"Notificar cliente"}</button>${x.prazoVencido&&podeRescindir()?`<button type="button" class="btn sm danger" data-act="inadRescindir" data-id="${esc(v.id)}">Rescindir por inadimplência</button>`:""}${x.prazoVencido&&!podeRescindir()?`<span style="color:var(--muted);font-size:.86rem">A rescisão é feita pela administração ou gerência.</span>`:""}</div>${hist}`}
Object.assign(A,{
  inadNotificar:d=>{const v=venda(d.id);const x=vendaSuspensa(d.id);if(!v||!x)return;const c=cli(v.clienteId)||{};const tel=menor(c)&&c.resp?.tel?c.resp.tel:c.tel;const em=c.email||c.resp?.email||"";const r=inadRegras();
    openModal({title:"Notificar cliente (cláusula 11.4)",submit:"Registrar notificação",body:`<p style="margin:0">${esc(c.nome||"")} · ${x.qtd} parcelas do recorrente vencidas · ${BRL(x.valor)}.</p>
      <p style="margin:0;color:var(--muted)">A mensagem lista as parcelas, o valor atualizado (2% + 1% ao mês) e dá <b>${r.prazoDias} dias</b> para pagar ou renegociar. A data, o canal e quem enviou ficam gravados na venda: é a prova da notificação.</p>
      ${x.notificacao?`<div class="note warn">Já notificada em ${fmtDate(String(x.notificacao.em).slice(0,10))}. Notificar de novo começa um prazo novo de ${r.prazoDias} dias.</div>`:""}
      <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="wa" ${tel?"checked":"disabled"}> WhatsApp ${tel?`(${esc(tel)}): abre o WhatsApp com o texto pronto`:"(cliente sem celular cadastrado)"}</label>
      <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="em" ${em?"checked":"disabled"}> E-mail ${em?`(${esc(em)}), se o e-mail automático estiver ligado`:"(cliente sem e-mail cadastrado)"}</label>`,
      onSubmit:async fd=>{const wa=fd.get("wa")==="on",ml=fd.get("em")==="on";if(!wa&&!ml){toast("Escolha WhatsApp ou e-mail");return false}
        try{const res=await SL.api("POST",`/api/vendas/${encodeURIComponent(d.id)}/inadimplencia/notificar`,{whatsapp:wa,email:ml});
          const n=res.notificacao;const okEm=(n.canais||[]).includes("email");
          setTimeout(()=>{const link=wa?waTo(tel,res.texto):null;openModal({title:"Notificação registrada",submit:"",body:`<div class="note info">Prazo até <b>${fmtDate(n.prazoAte)}</b>.${okEm?` E-mail enviado para ${esc(n.email)}.`:""}${res.emailErro?` O e-mail não saiu: ${esc(res.emailErro)}`:""}${ml&&!okEm&&!res.emailErro?" O e-mail automático está desligado (Configurações > Integrações).":""}</div>
            ${link?`<p style="margin:0">Envie agora pelo WhatsApp. Se a cliente responder, guarde a conversa.</p><div class="row"><a class="btn primary" href="${esc(link)}" target="_blank" rel="noopener">Abrir WhatsApp com a mensagem</a><button type="button" class="btn" id="inCopy">Copiar texto</button></div>`:`<div class="row"><button type="button" class="btn" id="inCopy">Copiar texto</button></div>`}
            <textarea readonly style="min-height:220px;font-size:.85rem">${esc(res.texto)}</textarea>`,onOpen:()=>{$("#inCopy").onclick=()=>navigator.clipboard?.writeText(res.texto).then(()=>toast("Copiado"),()=>toast("Copie manualmente"))}})},0);return true}
        catch(e){toast(e.userMessage||"Não foi possível registrar a notificação");return false}}})},
  inadRescindir:async d=>{const v=venda(d.id);if(!v)return;let pv;try{pv=await SL.api("GET",`/api/vendas/${encodeURIComponent(d.id)}/inadimplencia`)}catch(e){toast(e.userMessage||"Não foi possível calcular o acerto");return}
    if(!pv.podeRescindir){toast(pv.notificacao?"O prazo da notificação ainda não terminou":"Notifique a cliente antes de rescindir");return}const a=pv.acerto||{};const c=cli(v.clienteId)||{};
    openModal({title:"Rescindir contrato por inadimplência",submit:"Rescindir contrato",body:`<p style="margin:0">${esc(c.nome||"")} · ${esc(vendaDesc(v))} · ${pv.qtd} parcelas vencidas (${BRL(pv.valor)}). Notificada em ${fmtDate(String(pv.notificacao.em).slice(0,10))}; prazo terminou em ${fmtDate(pv.notificacao.prazoAte)}.</p>
      <h3 class="det-h" style="margin-top:4px">Acerto de contas (cláusula 11.6)</h3>${a.manual?`<div class="note warn">${esc(a.motivo)}</div>`:`<div class="tbl-wrap"><table><tbody>${(a.itens||[]).map(i=>`<tr><td>${esc(i.nome)}: ${i.feitas} de ${i.contratadas} sessões feitas × ${BRL(i.porSessao)}</td><td class="num">${BRL(i.usado)}</td></tr>`).join("")}
        <tr><td>Multa compensatória: ${a.multaPct}% sobre ${BRL(a.naoFeito)} não usados</td><td class="num">${BRL(a.multa)}</td></tr><tr><td>Total pago pela cliente</td><td class="num">${BRL(a.pago)}</td></tr>
        <tr><td><b>${a.devolver?"A clínica devolve":a.cobrar?"A cliente deve":"Saldo"}</b></td><td class="num"><b>${BRL(a.devolver||a.cobrar||0)}</b></td></tr></tbody></table></div>`}
      <div class="note bad">Ao confirmar: a cobrança recorrente no Mercado Pago é cancelada, as parcelas em aberto saem, o pacote é cancelado e as sessões futuras são desmarcadas.${!a.manual&&a.cobrar?` Uma cobrança de ${BRL(a.cobrar)} é criada em Contas a receber.`:""}${!a.manual&&a.devolver?" A devolução você lança no Financeiro e paga em até 30 dias.":""} Envie à cliente a comunicação escrita da rescisão (cláusula 11.5).</div>
      ${fld("rs_o","Observação",`<textarea id="rs_o" name="obs" style="min-height:60px" placeholder="Ex.: sem resposta à notificação por WhatsApp e e-mail"></textarea>`)}`,
      onSubmit:async fd=>{try{await SL.api("POST",`/api/vendas/${encodeURIComponent(d.id)}/inadimplencia/rescindir`,{obs:String(fd.get("obs")||"").trim()});toast("Contrato rescindido");return true}
        catch(e){toast(e.userMessage||"Não foi possível rescindir");return false}}})},
});
Object.assign(A,{agAbertos:()=>agAbertosModal()});
function route(){const h=location.hash.slice(1);const av=/^avisos(?:\/(\d+))?$/.exec(h);const v=av?"avisos":VIEWS.some(x=>x[0]===h)?h:"painel";if(v!==S.view){if(v!=="config")S.cfgDraft=null;if(v==="agenda")S._scrolled=false}S.view=v;S.jan=null;if(XAv){XAv.sairDe(v);if(av&&av[1])XAv.tocar(av[1])}render()}
window.addEventListener("hashchange",route);

/* ---------- início ---------- */
route();
(async()=>{
  let me;try{me=await SL.eu()}catch(e){S.dbState="error";render();return}
  if(!me)return;
  if(me.trocarSenha){location.href="/entrar?trocar=1";return}
  S.userNs={};S.me=me;S.db=SL.db;S.dl=SL.downloads;S.dbState="ok";
  SL.aoMudarConexao(on=>{S.offline=!on;render()});
  SL.aoNovaVersao(()=>{S.novaVersao=true;tentarNovaVersao()});
  setInterval(tentarNovaVersao,30000);
  subscribe();
  if(XAv)XAv.carregar();
})();
/* Migração do sistema antigo (public/js/migracao.js, carregado antes deste arquivo). */
const MIG=window.SLMigracao?window.SLMigracao({S,A,esc,opt,toast,render,openModal,baixarCSV,today}):null;
setInterval(()=>{if(S.view==="agenda"||S.view==="painel")render()},5*60*1000);
})();
