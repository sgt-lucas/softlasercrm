/* Configurações → Migração: trazer clientes, vendas, contas a receber e leads do sistema antigo.
   Passos: escolher o tipo e o arquivo → conferir as colunas → testar (não grava) → importar.
   O arquivo fica só na memória desta tela; o servidor também não guarda o arquivo. */
"use strict";
window.SLMigracao=function({S,A,esc,opt,toast,render,openModal,baixarCSV,today}){
const MIG_TIPOS=[["equipe","1. Equipe","Colaboradores, inclusive os inativos. Importe primeiro, para as vendas e a agenda já saírem com a vendedora e a aplicadora certas."],
  ["catalogo","2. Catálogo","Áreas (com preço e duração) e pacotes da tabela de preços. Importe antes das vendas e da agenda, para elas já entrarem com as áreas certas."],
  ["clientes","3. Clientes","Cadastro das clientes. As outras planilhas procuram a cliente por código, CPF, celular ou nome."],
  ["vendas","4. Vendas e pacotes","Pacotes vendidos, quantas sessões a cliente já fez e se o contrato foi assinado. Vendas sem contrato assinado vão para Vendas → Pendências."],
  ["receber","5. Contas a receber","Parcelas pagas e em aberto, ligadas à venda pelo código da venda."],
  ["agenda","6. Agenda","Agendamentos passados e futuros. Os futuros ficam ligados ao pacote da venda; os já feitos aparecem no histórico sem descontar sessão de novo."],
  ["leads","7. Leads","Contatos que ainda não compraram."]];
const MIG_ACAO={novo:["Novo","realizado"],juntar:["Completa cadastro","pendente"],atualizar:["Atualiza","pendente"],igual:["Já existe","cancelado"]};
function migEstado(){return S.mig||(S.mig={tipo:"clientes",criarClientes:false})}
function migCarregarLotes(forcar){const m=migEstado();if(m._lotes&&!forcar)return;m._lotes=true;
  SL.api("GET","/api/admin/migracao/lotes").then(l=>{m.lotes=l;render()}).catch(()=>{m.lotes=[]})}
async function migEnviar(extra={}){const m=migEstado();if(!m.arquivos?.length){toast("Escolha o arquivo");return null}
  if(m.partes&&m.tipo!=="vendas"&&m.leitura&&m.leitura.linhaCabecalho===0&&!m.faltam)return migEnviarPartes(extra);
  m.carregando=true;render();
  try{const r=await SL.api("POST","/api/admin/migracao",{arquivos:m.arquivos,tipo:m.tipo,planilha:m.planilha||"",linhaCabecalho:m.linhaCabecalho,mapa:m.mapa||null,criarClientes:!!m.criarClientes,...extra});
    m.leitura=r;m.tipo=r.tipo;m.planilha=r.planilha;m.linhaCabecalho=r.linhaCabecalho;m.mapa={...r.mapa};m.faltam=r.faltam||null;
    if(m.partes&&m.tipo!=="vendas"&&r.linhaCabecalho===0&&!m.faltam&&!extra.aplicar){m.carregando=false;return migEnviarPartes(extra)}
    return r}
  catch(e){toast(e.userMessage||"Não foi possível ler o arquivo");return null}
  finally{m.carregando=false;render()}}
// Arquivo grande (ex.: agenda com 140 mil linhas): vai ao servidor em partes de 5 mil linhas, uma de cada vez,
// para não estourar a memória da hospedagem. Corta só onde a 1ª coluna muda (mesmo horário fica junto).
const MIG_PARTE=5000;
function migDividir(txt){const recs=[];let ini=0,q=false;for(let i=0;i<txt.length;i++){const c=txt.charCodeAt(i);if(c===34)q=!q;else if(c===10&&!q){recs.push(txt.slice(ini,i).replace(/\r$/,""));ini=i+1}}
  if(ini<txt.length)recs.push(txt.slice(ini).replace(/\r$/,""));
  const dadosR=recs.slice(1).filter(r=>r.trim());if(dadosR.length<=MIG_PARTE*1.2)return null;
  const prim=r=>{let q2=false;for(let i=0;i<r.length;i++){const c=r[i];if(c==='"')q2=!q2;else if((c===";"||c===","||c==="\t")&&!q2)return r.slice(0,i)}return r};
  const partes=[];let cur=[],off=0,ant=null;
  for(const r of dadosR){const k=prim(r);if(cur.length>=MIG_PARTE&&k!==ant){partes.push({off,linhas:cur});off+=cur.length;cur=[]}cur.push(r);ant=k}
  if(cur.length)partes.push({off,linhas:cur});
  const te=new TextEncoder();return partes.map(p=>({off:p.off,n:p.linhas.length,arquivo:migB64(te.encode("﻿"+recs[0]+"\r\n"+p.linhas.join("\r\n")))}))}
async function migEnviarPartes(extra={}){const m=migEstado();const P=m.partes;const aplicar=!!extra.aplicar;const ini=aplicar?(m.retomar||0):0;
  m.carregando=true;m.progresso=`${ini}/${P.length}`;render();
  const ag={total:0,novos:0,juntados:0,atualizados:0,ignorados:0,erros:[],avisos:[],amostra:[]};const cols={};let ult=null,lotes=[];
  const fix=(l,off)=>l.map(e=>({...e,linha:typeof e.linha==="number"?e.linha+off:e.linha}));
  try{for(let i=ini;i<P.length;i++){const p=P[i];
      const r=await SL.api("POST","/api/admin/migracao",{arquivos:[{arquivo:p.arquivo,nome:`parte ${i+1} de ${P.length} - ${m.nomeBase}`}],tipo:m.tipo,planilha:"",linhaCabecalho:0,mapa:m.mapa||null,criarClientes:!!m.criarClientes,...extra});
      ult=r;if(r.faltam?.length){m.leitura=r;m.faltam=r.faltam;return r}
      const R=r.relatorio||{};for(const k of ["total","novos","juntados","atualizados","ignorados"])ag[k]+=R[k]||0;
      if(ag.erros.length<5000)ag.erros.push(...fix(R.erros||[],p.off));if(ag.avisos.length<5000)ag.avisos.push(...fix(R.avisos||[],p.off));
      if(ag.amostra.length<200)ag.amostra.push(...fix(R.amostra||[],p.off).slice(0,200-ag.amostra.length));
      for(const [c,n] of Object.entries(r.gravou||r.gravaria||{}))cols[c]=(cols[c]||0)+n;if(r.lote)lotes.push(r.lote);
      if(aplicar)m.retomar=i+1;m.progresso=`${i+1}/${P.length}`;render()}
    m.retomar=0;
    m.leitura={...ult,arquivo:m.nome,relatorio:ag,[aplicar?"gravou":"gravaria"]:cols,lote:aplicar?(lotes[lotes.length-1]||null):undefined};return m.leitura}
  catch(e){toast((e.userMessage||"A conexão caiu")+(aplicar?`. Parou na parte ${(m.retomar||0)+1} de ${P.length}: clique em Importar de novo para continuar de onde parou.`:""));return null}
  finally{m.carregando=false;m.progresso="";render()}}
function migracaoTab(){const m=migEstado();migCarregarLotes();const L=m.leitura;
  const tipoInfo=MIG_TIPOS.find(t=>t[0]===m.tipo);
  let h=`<div class="card"><div class="card-head"><h2>Trazer dados do sistema antigo</h2></div>
    <p style="margin:0 0 10px;color:var(--muted);max-width:78ch">No sistema antigo, abra cada lista e use o botão de exportar para Excel. Depois importe aqui <b>nesta ordem</b>. Antes de gravar, o sistema faz um <b>teste</b> e mostra o que vai entrar, o que já existe e o que tem erro. Cada importação pode ser <b>desfeita</b>.</p>
    <div class="tabs" role="tablist" style="margin:6px 0 10px">${MIG_TIPOS.map(([k,l])=>`<button role="tab" class="${m.tipo===k?"on":""}" data-act="migTipo" data-t="${k}">${esc(l)}</button>`).join("")}</div>
    <p style="margin:0 0 10px">${esc(tipoInfo[2])}</p><p style="margin:0 0 10px;color:var(--muted);font-size:.85rem">Se a lista foi exportada em partes (várias páginas), selecione todos os arquivos de uma vez: eles são juntados num só.</p>
    <div class="row"><label class="btn primary">${m.nome?"Trocar arquivos":"Escolher arquivo(s) (.xlsx, .xls ou .csv)"}<input type="file" id="migArq" multiple accept=".xlsx,.xls,.csv,.txt,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv" hidden></label>
      ${m.nome?`<span><b>${esc(m.nome)}</b></span><button class="btn ghost sm" data-act="migLimpar">Limpar</button>`:""}${m.carregando?`<span class="pill">${m.progresso?"Parte "+esc(m.progresso):"Lendo…"}</span>`:""}${m.partes&&!m.carregando?`<span style="color:var(--muted);font-size:.85rem">Arquivo grande: vai em ${m.partes.length} partes${m.retomar?`, parou na parte ${m.retomar+1}`:""}</span>`:""}</div>
    ${m.tipo==="vendas"||m.tipo==="receber"||m.tipo==="agenda"?`<label style="display:flex;gap:8px;align-items:center;margin-top:10px"><input type="checkbox" id="migCriar" ${m.criarClientes?"checked":""} style="width:auto"> Cadastrar as clientes que não forem encontradas (só com nome, CPF e celular da linha)</label>`:""}
  </div>`;
  if(L&&L.tipo===m.tipo){const campos=L.tipos[m.tipo].campos;
    h+=`<div class="card"><div class="card-head"><h2>Confira de onde vem cada informação</h2><span>${esc(L.arquivo)}</span></div>
      <p style="margin:0 0 10px;color:var(--muted);max-width:78ch">O sistema tentou adivinhar as colunas pelo nome. Confira os exemplos ao lado e corrija se algo estiver trocado. Campos com * são obrigatórios. Deixe em "não usar" o que a planilha não tem.</p>
      <div class="row" style="margin-bottom:10px">${L.planilhas.length>1?`<label>Aba da planilha <select id="migPlan" style="width:auto">${L.planilhas.map(p=>opt(p,p,p===L.planilha)).join("")}</select></label>`:""}
        <label>Linha dos títulos das colunas <input type="number" id="migCab" min="1" value="${L.linhaCabecalho+1}" style="width:80px"></label></div>
      <div class="tbl-wrap"><table><thead><tr><th>Informação no sistema novo</th><th>Coluna da planilha</th><th>Exemplos</th></tr></thead><tbody>
      ${campos.map(f=>{const ci=m.mapa[f.k];return`<tr><td>${esc(f.rotulo)}${f.obrig?" *":""}</td><td><select data-mig-campo="${esc(f.k)}" style="min-width:180px"><option value="">— não usar —</option>${L.cabecalhos.map((c,i)=>opt(String(i),c,ci===i)).join("")}</select></td><td><small style="color:var(--muted)">${ci!=null?esc((L.exemplos[ci]||[]).join(" · ")||"(vazia)"):""}</small></td></tr>`}).join("")}
      </tbody></table></div>
      ${m.faltam?.length?`<div class="note bad" style="margin-top:10px">Falta escolher: ${esc(m.faltam.join(", "))}.</div>`:""}
      <div class="row" style="margin-top:12px"><button class="btn primary" data-act="migTestar" ${m.carregando?"disabled":""}>Testar (não grava nada)</button></div></div>`;
    const R=L.relatorio;
    if(R){const gr=L.gravou||L.gravaria||{};const nomesCol={config:"configurações",agendamentos:"agendamentos",clientes:"clientes",vendas:"vendas",pacotes:"pacotes",pagamentos:"parcelas",leads:"leads"};
      h+=`<div class="card"><div class="card-head"><h2>${L.lote?"Importação concluída":L.gravou?"Nada para gravar":"Resultado do teste"}</h2><span>${R.total} linha${R.total===1?"":"s"} lidas</span></div>
        <div class="kpis" style="margin-bottom:12px"><div class="kpi"><label>Novos</label><b>${R.novos}</b></div><div class="kpi"><label>Já existiam (completados ou atualizados)</label><b>${R.juntados+R.atualizados}</b></div><div class="kpi"><label>Sem nada novo</label><b>${R.ignorados}</b></div><div class="kpi"><label>Com erro (não entram)</label><b class="${R.erros.length?"neg":""}">${R.erros.length}</b></div><div class="kpi"><label>Avisos</label><b>${R.avisos.length}</b></div></div>
        ${Object.keys(gr).length?`<p style="margin:0 0 10px">${L.lote?"Gravado":"Vai gravar"}: ${Object.entries(gr).map(([c,n])=>`${n} ${nomesCol[c]||c}`).join(", ")}.</p>`:""}
        ${L.lote?`<div class="note ok">Pronto. Se algo ficou errado, use <b>Desfazer</b> em "Importações feitas" abaixo e importe de novo.</div>`:
          `<div class="note info">Nada foi gravado ainda. ${R.erros.length?"As linhas com erro ficam de fora; você pode corrigir a planilha e importar só elas depois (repetir a importação não duplica). ":""}Clientes que já existem nunca têm dados apagados: só os campos vazios são preenchidos.</div>
           <div class="row" style="margin-top:10px"><button class="btn primary" data-act="migAplicar" ${m.carregando||!(R.novos+R.juntados+R.atualizados)?"disabled":""}>Importar de verdade</button></div>`}
        <div class="row" style="margin-top:10px">${S.dl&&(R.erros.length||R.avisos.length)?`<button class="btn sm" data-act="migCsv">Baixar lista de erros e avisos</button>`:""}</div>
        ${R.erros.length?`<h3 class="det-h">Erros (${R.erros.length})</h3>${migTabela(R.erros)}`:""}
        ${R.avisos.length?`<h3 class="det-h">Avisos (${R.avisos.length})</h3><p style="margin:0 0 6px;color:var(--muted);font-size:.85rem">Estas linhas entram, mas vale conferir depois.</p>${migTabela(R.avisos)}`:""}
        ${R.amostra.length?`<h3 class="det-h">O que ${L.lote?"entrou":"vai entrar"}${R.amostra.length>=200?" (primeiras 200 linhas)":""}</h3><div class="tbl-wrap" style="max-height:320px;overflow:auto"><table><thead><tr><th>Linha</th><th></th><th>Registro</th></tr></thead><tbody>${R.amostra.map(a=>`<tr><td class="num">${a.linha}</td><td><span class="pill ${MIG_ACAO[a.acao]?.[1]||""}">${esc(MIG_ACAO[a.acao]?.[0]||a.acao)}</span></td><td>${esc(a.resumo)}</td></tr>`).join("")}</tbody></table></div>`:""}
      </div>`}}
  const ct=S.migCt||{};
  h+=`<div class="card"><div class="card-head"><h2>8. Contratos assinados (PDF)</h2></div>
    <p style="margin:0 0 10px;color:var(--muted);max-width:78ch">Contratos e termos de ciência baixados do sistema antigo. Escolha os PDFs ou o arquivo .zip com eles. Cada um é ligado à venda pelo número que está no nome do arquivo (ex.: <b>venda-16400-contrato.pdf</b>) e aparece no detalhe da venda. Importe as vendas antes. Enviar de novo não duplica.</p>
    <div class="row"><label class="btn primary">Escolher PDFs ou .zip<input type="file" id="migCtArq" multiple accept=".pdf,.zip,application/pdf,application/zip" hidden></label>
      ${ct.total?`<span>${ct.feitos||0} de ${ct.total} enviados${ct.rodando?"…":""}</span>`:""}</div>
    ${ct.total&&!ct.rodando?`<div class="note ${ct.semVenda?.length||ct.invalidos?.length?"info":"ok"}" style="margin-top:10px">${ct.ok} PDF(s) ligados às vendas.${ct.semVenda?.length?` ${ct.semVenda.length} sem venda correspondente (importe as vendas antes e envie de novo).`:""}${ct.invalidos?.length?` ${ct.invalidos.length} com problema: ${esc(ct.invalidos.slice(0,5).map(x=>x.nome+" ("+x.motivo+")").join("; "))}${ct.invalidos.length>5?"…":""}`:""}</div>`:""}
  </div>`;
  h+=nomesCard();
  const lotes=m.lotes||[];const nomeT=Object.fromEntries(MIG_TIPOS.map(([k,l])=>[k,l.replace(/^\d\.\s*/,"")]));
  h+=`<div class="card"><div class="card-head"><h2>Importações feitas</h2></div>
    ${lotes.length?`<div class="list">${lotes.map(l=>`<div class="li"><div class="who"><b>${esc(nomeT[l.tipo]||l.tipo)} · ${esc(l.arquivo||"")}</b><small>${new Date(l.em).toLocaleString("pt-BR")} · ${esc(l.usuario_nome||"")} · ${l.resumo?`${l.resumo.novos} novos, ${(l.resumo.juntados||0)+(l.resumo.atualizados||0)} atualizados, ${l.resumo.erros} com erro`:""}${l.desfeito_em?` · <b>desfeita em ${new Date(l.desfeito_em).toLocaleString("pt-BR")}</b>`:""}</small></div>${l.desfeito_em?"":`<button class="btn sm ghost" data-act="migDesfazer" data-id="${esc(l.id)}">Desfazer</button>`}</div>`).join("")}</div>`:`<div class="empty">Nenhuma importação ainda.</div>`}
    <p style="margin:10px 0 0;font-size:.82rem;color:var(--muted)">Desfazer apaga o que a importação criou e devolve ao estado anterior os cadastros que ela completou. Se alguém editou esses registros depois, essas edições também se perdem.</p></div>`;
  return h}
/* Nomes do sistema antigo que não batem com ninguém da equipe: a administração decide uma vez por nome. */
function carregarNomes(forcar){const m=migEstado();if(m._nomes&&!forcar)return;m._nomes=true;SL.api("GET","/api/admin/migracao/nomes").then(r=>{m.nomes=r;render()}).catch(()=>{m.nomes={corrigidas:0,pendentes:[]}})}
const NOMES_VER=40;
function nomesCard(){const m=migEstado();carregarNomes();const N=m.nomes;if(!N||(!N.corrigidas&&!(N.pendentes||[]).length))return"";const P=N.pendentes||[];const eq=(S.config.profissionais||[]).filter(p=>p.funcao!=="agenda"&&String(p.nome||"").trim()).sort((a,b)=>a.nome.localeCompare(b.nome,"pt-BR"));
  const nome=id=>(S.config.profissionais||[]).find(p=>p.id===id)?.nome||"ninguém";const pl=(n,u,v)=>`${n.toLocaleString("pt-BR")} ${n===1?u:v}`;
  return `<div class="card" id="nomesAntigos"><div class="card-head"><h2>Nomes do sistema antigo</h2>${P.length?`<span>${P.length} para decidir</span>`:""}</div>
    <p style="margin:0 0 10px;color:var(--muted);max-width:78ch">Quem atendeu cada sessão e quem fez cada venda antes deste sistema. Vale o nome completo de quem realizou. Os nomes abaixo não batem com ninguém da equipe: diga de quem são, uma vez só.</p>
    ${N.corrigidas?`<div class="note ok" style="margin-bottom:10px">${pl(N.corrigidas,"registro corrigido","registros corrigidos")} com o nome certo. <button type="button" class="btn sm ghost" data-act="nomesDesfazer">Desfazer</button></div>`:""}
    ${P.length?`<div class="list">${P.slice(0,NOMES_VER).map((x,i)=>`<div class="li" data-nome="${esc(x.nome)}"><div class="who"><b>${esc(x.nome)}</b><small>${[x.sessoes?pl(x.sessoes,"sessão","sessões"):"",x.vendas?pl(x.vendas,"venda","vendas"):""].filter(Boolean).join(" · ")} · hoje aparece: ${esc(Object.entries(x.hoje).sort((a,b)=>b[1]-a[1]).slice(0,3).map(([id])=>nome(id)).join(", "))}</small></div>
      <div class="row"><select data-nobusca id="nomeDe_${i}" aria-label="De quem é o nome" style="width:auto;max-width:260px"><option value="">Escolha a pessoa…</option><option value="fora">Não está na equipe (mostrar o nome antigo)</option>${eq.map(p=>opt(p.id,p.nome+(p.ativo===false?" (inativa)":"")+(p.id===x.sugestao?" · sugestão":""),false)).join("")}</select><button type="button" class="btn sm primary" data-act="nomeAplicar" data-i="${i}">Aplicar</button></div></div>`).join("")}</div>${P.length>NOMES_VER?`<p style="margin:8px 0 0;color:var(--muted)">Mais ${P.length-NOMES_VER} aparecem conforme você decide estes.</p>`:""}`:""}</div>`}
function migTabela(l){return`<div class="tbl-wrap" style="max-height:240px;overflow:auto"><table><thead><tr><th>Linha</th><th>Nome</th><th>O que houve</th></tr></thead><tbody>${l.slice(0,500).map(e=>`<tr><td class="num">${e.linha}</td><td>${esc(e.nome||"—")}</td><td>${esc(e.motivo)}</td></tr>`).join("")}</tbody></table></div>${l.length>500?`<p style="margin:6px 0 0;color:var(--muted);font-size:.85rem">Mostrando 500 de ${l.length}. Baixe a lista para ver todos.</p>`:""}`}

Object.assign(A,{
  migTipo:d=>{const m=migEstado();if(m.tipo===d.t)return;m.tipo=d.t;m.mapa=null;m.leitura=null;m.faltam=null;m.linhaCabecalho=undefined;if(m.arquivos?.length)migEnviar();else render()},
  migLimpar:()=>{const m=migEstado();Object.assign(m,{partes:null,retomar:0,arquivos:null,nome:"",leitura:null,mapa:null,faltam:null,planilha:"",linhaCabecalho:undefined});render()},
  migTestar:()=>migEnviar(),
  migAplicar:()=>{const m=migEstado();const R=m.leitura?.relatorio;if(!R)return;
    openModal({title:"Importar de verdade?",submit:"Importar",body:`<p style="margin:0">Vão entrar <b>${R.novos}</b> registro(s) novo(s) e <b>${R.juntados+R.atualizados}</b> existente(s) serão completados ou atualizados.${R.erros.length?` ${R.erros.length} linha(s) com erro ficam de fora.`:""}</p><p style="margin:10px 0 0;color:var(--muted)">Se precisar, dá para desfazer depois em "Importações feitas".</p>`,
      onSubmit:async()=>{const r=await migEnviar({aplicar:true});if(r?.lote){toast("Importação concluída");migCarregarLotes(true)}return true}})},
  migDesfazer:d=>{const m=migEstado();const l=(m.lotes||[]).find(x=>x.id===d.id);if(!l)return;
    openModal({title:"Desfazer importação",submit:"Desfazer",body:`<p style="margin:0">Desfazer a importação <b>${esc(l.arquivo||"")}</b> de ${new Date(l.em).toLocaleString("pt-BR")}? O que ela criou será apagado e os cadastros que ela completou voltam a ser como eram antes.</p>`,
      onSubmit:async()=>{try{const r=await SL.api("POST",`/api/admin/migracao/lotes/${encodeURIComponent(l.id)}/desfazer`,{});toast(`Desfeita: ${r.apagados} apagado(s), ${r.restaurados} restaurado(s)`);migCarregarLotes(true);return true}catch(e){toast(e.userMessage||"Não foi possível desfazer");return false}}})},
  nomeAplicar:async d=>{const m=migEstado();const x=m.nomes?.pendentes?.[+d.i];const v=document.getElementById(`nomeDe_${d.i}`)?.value;if(!x)return;if(!v){toast("Escolha de quem é o nome");return}
    try{const r=await SL.api("POST","/api/admin/migracao/nomes",{nome:x.nome,pessoa:v});toast(`${r.alterados} registro(s) atualizados`);carregarNomes(true)}catch(e){toast(e.userMessage||"Não foi possível aplicar")}},
  nomesDesfazer:()=>openModal({title:"Desfazer a correção de nomes",submit:"Desfazer",body:`<p style="margin:0">Todas as sessões e vendas corrigidas voltam a mostrar a pessoa que estava antes. Os nomes que você já ligou à equipe continuam ligados, e valem para as próximas importações.</p>`,
    onSubmit:async()=>{try{const r=await SL.api("POST","/api/admin/migracao/nomes/desfazer",{});toast(`${r.desfeitos} registro(s) voltaram`);carregarNomes(true);return true}catch(e){toast(e.userMessage||"Não foi possível desfazer");return false}}}),
  migCsv:()=>{const R=migEstado().leitura?.relatorio;if(!R)return;
    baixarCSV(`Migracao ${migEstado().tipo} erros e avisos ${today()}`,[["Linha da planilha","t"],["Tipo","t"],["Nome","t"],["O que houve","t"]],[...R.erros.map(e=>[e.linha,"Erro (não entrou)",e.nome,e.motivo]),...R.avisos.map(e=>[e.linha,"Aviso",e.nome,e.motivo])])},
});
// Lê um .zip no navegador (com ou sem compressão) e devolve os PDFs de dentro.
async function migLerZip(buf){const u=new Uint8Array(buf),dv=new DataView(buf);let e=-1;
  for(let i=u.length-22;i>=Math.max(0,u.length-70000);i--)if(dv.getUint32(i,true)===0x06054b50){e=i;break}
  if(e<0)throw new Error("zip");const n=dv.getUint16(e+10,true);let p=dv.getUint32(e+16,true);const out=[];const td=new TextDecoder();
  for(let k=0;k<n;k++){if(dv.getUint32(p,true)!==0x02014b50)break;const met=dv.getUint16(p+10,true),cs=dv.getUint32(p+20,true),nl=dv.getUint16(p+28,true),xl=dv.getUint16(p+30,true),cl=dv.getUint16(p+32,true),lo=dv.getUint32(p+42,true);
    const nome=td.decode(u.subarray(p+46,p+46+nl));p+=46+nl+xl+cl;if(!/\.pdf$/i.test(nome))continue;
    const ini=lo+30+dv.getUint16(lo+26,true)+dv.getUint16(lo+28,true);const dados=u.subarray(ini,ini+cs);
    let bytes;if(met===0)bytes=dados;else if(met===8){bytes=new Uint8Array(await new Response(new Blob([dados]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer())}else continue;
    out.push({nome,bytes})}
  return out}
function migB64(b){let s="";for(let i=0;i<b.length;i+=0x8000)s+=String.fromCharCode.apply(null,b.subarray(i,i+0x8000));return btoa(s)}
async function migEnviarContratos(fs){const ct=S.migCt={rodando:true,feitos:0,total:0,ok:0,semVenda:[],invalidos:[]};render();
  try{const pdfs=[];for(const f of fs){const buf=await f.arrayBuffer();if(/\.zip$/i.test(f.name)){try{pdfs.push(...await migLerZip(buf))}catch{ct.invalidos.push({nome:f.name,motivo:"não consegui abrir o .zip"})}}else pdfs.push({nome:f.name,bytes:new Uint8Array(buf)})}
    ct.total=pdfs.length;render();
    for(let i=0;i<pdfs.length;i+=30){const lote=pdfs.slice(i,i+30).map(x=>({nome:x.nome,arquivo:migB64(x.bytes)}));
      const r=await SL.api("POST","/api/admin/migracao/contratos",{arquivos:lote,aplicar:true});ct.ok+=r.ok;ct.semVenda.push(...r.semVenda);ct.invalidos.push(...r.invalidos);ct.feitos=Math.min(pdfs.length,i+30);render()}
    toast(`${ct.ok} contrato(s) anexados`)}
  catch(e){toast(e.userMessage||"Falhou no meio. Envie de novo: o que já foi não duplica")}
  finally{ct.rodando=false;render()}}
document.addEventListener("change",e=>{const m=migEstado();
  if(e.target.id==="migCtArq"){const fs=[...e.target.files];e.target.value="";if(fs.length&&!S.migCt?.rodando)migEnviarContratos(fs);return}
  if(e.target.id==="migArq"){const fs=[...e.target.files];e.target.value="";if(!fs.length)return;
    if(fs.reduce((t,f)=>t+f.size,0)>45*1024*1024){toast("Os arquivos somam mais de 45 MB");return}
    fs.sort((a,b)=>a.name.localeCompare(b.name,"pt-BR",{numeric:true}));
    Promise.all(fs.map(f=>new Promise((ok,erro)=>{const fr=new FileReader();fr.onload=()=>ok({arquivo:String(fr.result).split(",")[1]||"",nome:f.name});fr.onerror=erro;fr.readAsDataURL(f)})))
      .then(async arqs=>{m.partes=null;m.retomar=0;
        if(fs.length===1&&/\.(csv|txt)$/i.test(fs[0].name)){const buf=await fs[0].arrayBuffer();let txt=new TextDecoder("utf-8").decode(buf);if((txt.match(/\uFFFD/g)||[]).length>20)txt=new TextDecoder("windows-1252").decode(buf);
          const P=migDividir(txt.replace(/^\uFEFF/,""));if(P){m.partes=P;m.nomeBase=fs[0].name;arqs=[{arquivo:P[0].arquivo,nome:fs[0].name}]}}
        m.arquivos=arqs;m.nome=m.partes?`${fs[0].name} (${m.partes.reduce((t,p)=>t+p.n,0)} linhas)`:arqs.length>1?`${arqs.length} arquivos (${arqs[0].nome} … ${arqs[arqs.length-1].nome})`:arqs[0].nome;m.mapa=null;m.leitura=null;m.planilha="";m.linhaCabecalho=undefined;migEnviar()})
      .catch(()=>toast("Não consegui ler um dos arquivos"));return}
  if(e.target.id==="migCriar"){m.criarClientes=e.target.checked;if(m.leitura?.relatorio){m.leitura.relatorio=null;render()}return}
  if(e.target.id==="migPlan"){m.planilha=e.target.value;m.mapa=null;m.linhaCabecalho=undefined;migEnviar();return}
  if(e.target.id==="migCab"){const n=parseInt(e.target.value,10);if(n>=1){m.linhaCabecalho=n-1;m.mapa=null;migEnviar()}return}
  const k=e.target.dataset?.migCampo;if(k){m.mapa=m.mapa||{};if(e.target.value==="")delete m.mapa[k];else m.mapa[k]=+e.target.value;if(m.leitura){m.leitura.relatorio=null;m.leitura.mapa={...m.mapa}}render()}});
return{tab:migracaoTab};
};
