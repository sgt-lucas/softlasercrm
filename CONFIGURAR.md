# Como ligar o site, pagamentos, nota fiscal e cópias de segurança

Guia para a administração da clínica. Tudo é feito na tela do sistema, em **Configurações**. Nenhuma senha ou credencial precisa ser mandada por WhatsApp ou e-mail: cole direto no sistema, que guarda tudo cifrado.

---

## 0. Site da clínica (vendas e agendamento online)

**O que é**

O mesmo sistema agora tem duas portas:

| Endereço | Para quem | O que tem |
|---|---|---|
| `https://www.seudominio.com.br` | Clientes | Site: pacotes e áreas com preço, carrinho, pagamento pelo Mercado Pago, escolha do horário e "Já sou cliente" para marcar as próximas sessões |
| `https://www.seudominio.com.br/sistema` | Equipe | O CRM (entra com login e senha, como antes) |

No computador da clínica: site em <http://localhost:3000> e sistema em <http://localhost:3000/sistema> (o `iniciar.bat` já abre o sistema).

**Tudo vem do CRM, nada é cadastrado duas vezes**

- Preços, áreas e pacotes: **Configurações → Catálogo e preços**.
- Horários livres: **Configurações → Horários e bloqueios**, folgas e as sessões da Agenda. Só aparecem horários de aplicadoras ativas.
- Textos, contato, CNPJ e o que aparece ou não no site: **Configurações → Site**.

**O que acontece em cada compra**

1. A cliente escolhe pacote ou áreas, preenche nome, WhatsApp, e-mail, CPF e nascimento e escolhe um horário (ou "marcar depois").
2. O horário fica **reservado na Agenda** (status Agendado, observação "aguardando pagamento") enquanto ela paga. Padrão: 30 minutos.
3. Pagou: entram sozinhos a **venda** (Vendas), o **pacote**, a **conta recebida** (com a taxa do Mercado Pago) e a sessão vira **Confirmada**. Se a cliente já tinha ficha (mesmo CPF ou WhatsApp), a compra entra na ficha dela.
4. Não pagou no prazo: a reserva é apagada e ela vira um **lead quente** no Comercial (origem "Site"), com o que tentou comprar, para a equipe ligar.

O contrato da venda fica como "pendente": envie pelo botão de assinatura, como nas vendas da clínica.

**Já sou cliente**

A cliente entra com CPF e data de nascimento (os da ficha), vê as sessões marcadas e marca a próxima do pacote. O site respeita o intervalo mínimo entre sessões (padrão 25 dias) e não deixa marcar mais sessões do que o saldo. Remarcar e cancelar continua pelo WhatsApp.

**Enquanto o Mercado Pago não está em produção**

O site funciona assim mesmo: o carrinho mostra **Enviar pedido pelo WhatsApp**, com a lista e o total prontos. Assim que o Access Token de produção for colado, o botão vira **Continuar** para pagamento online.

### Colocar o site no ar com o domínio .com.br

1. **Comprar o domínio** em <https://registro.br> (cerca de R$ 40 por ano), no CNPJ da clínica. Veja se `softlaser.com.br` está livre; se não, tente `softlaserbsb.com.br` ou `softlaserdf.com.br`.
2. **Hospedar no Render** (o arquivo `render.yaml` já está pronto): no Render, *New → Blueprint* e escolha este repositório. Ele cria o sistema e o banco (cerca de US$ 7 + US$ 7 por mês).
3. **Ligar o domínio**: no Render, abra o serviço *softlaser-crm → Settings → Custom Domains → Add* e digite `www.seudominio.com.br` e depois `seudominio.com.br`. O Render mostra os apontamentos (DNS). No Registro.br, abra o domínio → **DNS → Editar zona** e crie exatamente o que o Render mostrou (um registro `CNAME` para o `www` e um `A` para o domínio sem www). Em até algumas horas o Render emite o cadeado (HTTPS) sozinho.
4. No Render, em *Environment*, crie `PUBLIC_URL` com `https://www.seudominio.com.br` e salve (o sistema reinicia).
5. Abra o sistema em `https://www.seudominio.com.br/sistema`, entre e preencha **Configurações → Site** (WhatsApp, endereço, razão social, CNPJ).

### Credenciais de produção do Mercado Pago

No painel do Mercado Pago (*Suas integrações → sua aplicação → Credenciais de produção*), quando pedir o **site da empresa**, informe `https://www.seudominio.com.br`. O Mercado Pago confere se o site mostra o nome, CNPJ, contato e políticas: o rodapé e as páginas **Termos de compra** (`/termos`) e **Privacidade** (`/privacidade`) já estão prontos, preenchidos com os dados de **Configurações → Site**. Peça a um advogado para revisar esses textos.

Depois cole o Access Token de produção em **Configurações → Integrações** e cadastre o webhook (passo abaixo). Para parcelar sem juros para a cliente, ajuste em *Seu negócio → Custos → Parcelamento* no Mercado Pago; senão os juros do parcelamento ficam com a cliente.

---

## 1. Mercado Pago (cobrança online e baixa automática)

**O que passa a funcionar**

- Em **Contas a receber**, cada parcela em aberto ganha o botão **Cobrar online**:
  - **Link de pagamento**: a cliente escolhe Pix, boleto ou cartão (pode parcelar no cartão).
  - **Pix copia e cola**: código para colar no app do banco (precisa do e-mail da cliente na ficha).
  - O sistema já monta a mensagem e abre o WhatsApp da cliente.
- Na **venda**, o botão **Gerar cobrança recorrente** cria uma assinatura mensal no cartão: a cliente cadastra o cartão uma vez e as parcelas são cobradas todo mês.
- Quando a cliente paga, a parcela muda sozinha para **Pago, a validar**, com a data, a forma e a taxa do Mercado Pago anotadas. A conferência final continua com a administração (botão **Validar**).

**Canal de pagamento da venda**

Ao fechar a venda, escolha o **Canal de pagamento**:

| Canal | Como baixa |
|---|---|
| Mercado Pago | Sozinha, quando a cliente paga pelo link, Pix ou recorrente |
| Afinz | À mão: confira no painel da Afinz e use **Receber** em Contas a receber, anotando o código da transação |
| PagoLivre | À mão, igual à Afinz |
| Na clínica (dinheiro, maquininha, Pix na conta) | À mão, pelo **Receber** |

As parcelas da venda herdam o canal. O botão **Cobrar online** só aparece nas parcelas do Mercado Pago. Dá para trocar o canal de uma parcela em **Editar**.

**Como ligar (uns 10 minutos)**

1. Entre em <https://www.mercadopago.com.br/developers/panel/app> com a conta Mercado Pago da clínica.
2. Clique em **Criar aplicação**. Nome: *Soft Laser CRM*. Tipo de pagamento: **Pagamentos online**. Produto: **Checkout Pro**. Confirme.
3. Dentro da aplicação, abra **Credenciais de teste** e copie o **Access Token** (começa com `TEST-` ou `APP_USR-`).
4. No sistema: **Configurações → Integrações → Mercado Pago**, cole o Access Token e clique em **Salvar credenciais**. Depois clique em **Testar conexão**.
5. Gere um link de teste em uma parcela qualquer e pague com um dos cartões de teste do Mercado Pago (<https://www.mercadopago.com.br/developers/pt/docs/checkout-pro/additional-content/your-integrations/test/cards>). Em até 10 minutos a parcela baixa sozinha (ou clique em **Conferir pagamento**).
6. Tudo certo? Volte em **Credenciais de produção**, copie o Access Token de produção e troque no sistema.

**Aviso imediato (quando o sistema estiver na internet)**

Enquanto o sistema roda no computador da clínica, ele confere as cobranças a cada 10 minutos. Quando estiver hospedado com HTTPS, cadastre em *Suas integrações → Webhooks* o endereço que aparece na tela de Integrações, marque os eventos **Pagamentos** e **Planos e assinaturas**, e cole a **assinatura secreta** no campo do sistema. A baixa passa a ser na hora.

---

## 2. Nota fiscal de serviço (NFS-e)

A nota é emitida direto no **Emissor Nacional** do governo, sem mensalidade. O DF só aceita o Padrão Nacional desde 1º de outubro de 2026.

**O que você precisa**

- Certificado digital **A1** da clínica (arquivo `.pfx` ou `.p12`) e a senha dele.
- Com a contabilidade, confirmar: a **alíquota efetiva do Simples** e o **código de tributação nacional** (o sistema já sugere `06.02.01`, depilação).

**Como ligar**

1. **Configurações → Integrações → Nota fiscal**.
2. Em *Certificado digital A1*, escolha o arquivo, digite a senha e clique em **Enviar certificado**. O sistema confere a senha, a validade e preenche o CNPJ.
3. Em *Dados da clínica para a nota*, confira regime (Simples Nacional), alíquota, código de tributação e a descrição do serviço. Deixe o ambiente em **Teste** e clique em **Salvar dados da nota**.
4. Em **Financeiro → Notas**, clique em **Emitir nota** em um recebimento. A nota de teste vai para o ambiente oficial de testes do governo e não tem valor fiscal.
5. Se a Receita recusar, o motivo aparece na linha (código e explicação). Ajuste com a contabilidade e clique em **Tentar de novo**.
6. Quando as notas de teste saírem certas, mude o ambiente para **Produção**. A partir daí as notas valem de verdade.

Cada nota emitida tem **PDF** (DANFSe) e pode ser **cancelada** com motivo. A cliente precisa ter CPF na ficha (ou o responsável, se for menor).

---

## 3. Cópias de segurança

- O sistema faz **uma cópia automática por dia** (às 3h) e guarda as últimas 30.
- Em **Configurações → Segurança** você pode **Fazer cópia agora**, **Baixar** qualquer cópia ou **Voltar para esta** (restaurar). Antes de restaurar, o sistema guarda o estado atual, então dá para desfazer.
- Guarde uma cópia baixada fora do computador (Google Drive) pelo menos uma vez por semana.

---

## 4. LGPD (privacidade das clientes)

Na ficha da cliente (aba Resumo), a administração tem o quadro **Privacidade (LGPD)**:

- **Exportar dados**: gera um arquivo com tudo o que a clínica tem sobre a cliente, para atender um pedido dela.
- **Anonimizar**: quando a cliente pedir a exclusão. Apaga nome, contatos, documentos, endereço, foto, anamnese, assinaturas e observações. Ficam só valores, datas e sessões, sem identificar a pessoa. Não dá para desfazer.

---

## 5. Segurança no dia a dia

- Cada pessoa tem login próprio. Ao sair alguém da equipe, clique em **Desativar login** em *Equipe e acesso*.
- Senhas fáceis (só números, "senha123", nome da clínica…) são recusadas.
- Depois de 5 senhas erradas, o login fica bloqueado por 15 minutos.
- Tudo o que é feito fica no **Histórico de alterações** (Configurações → Segurança).

## 6. Missões, avisos no celular e integrações novas (dezembro/2026)

Tudo fica em **Configurações → Integrações** (só a administração vê) e em **Dia a dia → Missões**.

- **Missões**: a gerência (e quem tiver o módulo "Missões" em Equipe e acesso) cria missões para uma pessoa, várias ou uma função inteira. Cada pessoa vê só as dela e registra o despacho: resolvido, em parte, fica para amanhã, preciso de ajuda ou não se aplica. Na aba **Rotinas e automáticas** ficam as missões que se repetem (ex.: checklist de abertura) e as automáticas (parcela atrasada, pacote sem 1ª sessão, lead sem contato, NPS baixo, estoque mínimo). As automáticas só olham o que acontecer depois de ligadas.
- **Notificações no celular**: cada pessoa ativa em **Minha conta → Notificações neste aparelho**. No iPhone, primeiro Compartilhar → Adicionar à Tela de Início, depois abra pelo ícone e ative.
- **Agenda no celular**: em Minha conta, **Gerar link** e adicionar no Google Agenda (Outras agendas → Do URL) ou no calendário do iPhone. Mostra só as iniciais da cliente.
- **E-mails (Brevo)**: conta grátis em brevo.com (300 e-mails/dia). Cadastre o remetente, coloque no Registro.br os registros DNS (DKIM) que o Brevo mostrar, gere a chave da API e cole no cartão "E-mails automáticos". Liga recibo, contrato assinado, nota fiscal e "Esqueci minha senha" (precisa do e-mail da pessoa em Equipe).
- **Avaliações no Google**: cole o link de "Pedir avaliações" do Perfil da Empresa. O Painel mostra as clientes atendidas hoje e ontem com o botão de WhatsApp.
- **Instagram/Facebook (Meta)**: em developers.facebook.com crie um app, em Webhooks assine o campo `leadgen` da Página com o endereço e o token mostrados no cartão, e cole a chave secreta do app e o token da Página (permissão `leads_retrieval`). Opcional: ID e token do conjunto de dados de CRM para avisar a Meta das compras.
- **Maquininha Point**: com o Mercado Pago ligado, toque em "Procurar maquininhas" e escolha. Nos Webhooks do painel do Mercado Pago, marque também o evento **Order (Mercado Pago)** no mesmo endereço dos pagamentos.
- **Conciliação**: Financeiro → Contas e extrato, no fim da página: escolha o extrato OFX do banco e confirme cada lançamento.
- **Pix Automático**: o Mercado Pago não oferece pela API; seria preciso outro intermediador (ex.: Asaas).
