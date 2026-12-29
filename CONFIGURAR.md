# Como ligar o site, pagamentos, nota fiscal e cópias de segurança

Guia para a administração da clínica. Tudo é feito na tela do sistema, em **Configurações**. Nenhuma senha ou credencial precisa ser mandada por WhatsApp ou e-mail: cole direto no sistema, que guarda tudo cifrado.

> **Situação atual (10/12/2026):** site e sistema rodam no servidor próprio da Hostinger (VPS KVM 2 no Brasil, painel **Coolify** em `https://painel.softlaserbsb.com.br`), em `https://www.softlaserbsb.com.br`. Cada atualização da `main` no GitHub é publicada sozinha. O Render não é mais usado (serviço suspenso; o `render.yaml` foi removido em 20/12/2026). E-mails automáticos saem pela **Hostinger** (sem Brevo). A **nota fiscal está pausada** a pedido da administração até 24/12/2026 (a Receita ainda recusa com o erro E1235).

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
2. **Hospedar**: hoje o sistema roda no servidor próprio da Hostinger com o Coolify (veja a seção 9). O domínio da clínica é `softlaserbsb.com.br`.
3. **Ligar o domínio**: no Registro.br, abra o domínio → **DNS → Editar zona** e aponte o `www` e o domínio sem www para o IP do servidor. No Coolify, ligue o domínio `https://www.softlaserbsb.com.br` ao serviço `app` (porta 3000); o Coolify emite o cadeado (HTTPS) sozinho.
4. O endereço público (`PUBLIC_URL`) vem do domínio ligado no Coolify; não precisa digitar.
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

Em **Configurações → Integrações → Pagamentos → Avisos de pagamento recebidos**, cada linha diz o que houve. Embaixo do nome aparece o formato em que o aviso chegou (**formato novo** ou **formato antigo**), inclusive nas linhas gravadas antes desta mudança:

| Resultado | O que fazer |
|---|---|
| "baixa na parcela…", "já estava paga", "ignorado (situação…)" com Válido **Sim** | Nada, está funcionando |
| Válido **Ignorado**: "formato antigo do Mercado Pago" | Nada. É o aviso antigo (IPN), que o Mercado Pago não deixa conferir. As cobranças novas já pedem só os avisos assinados, então deve sumir conforme as antigas vencem |
| Válido **Não**: "a assinatura secreta salva aqui está diferente" | Copiar de novo a assinatura secreta em *Suas integrações → sua aplicação → Webhooks* e colar no campo do sistema |

**Quando a conferência automática falha**

O sistema consulta o Mercado Pago sozinho (pedidos do site a cada 3 minutos, cobranças a cada 10). Se a consulta falhar duas vezes seguidas, a administração e a gerência recebem uma notificação e o aviso fica no topo de **Painel → Precisa de você agora** até voltar ao normal. Se a falha continuar, a notificação se repete a cada 6 horas. Pedido do site que vencer nesse meio-tempo aparece no mesmo lugar com o botão **Conferir**, que diz na hora se foi pago.

A notificação chega no celular de quem tocou em **Missões → Ativar notificações** naquele aparelho.

---

## 2. Nota fiscal de serviço (NFS-e)

A nota é emitida direto no **Emissor Nacional** do governo, sem mensalidade. O DF só aceita o Padrão Nacional desde 1º de outubro de 2026.

> **Pausada desde 07/12/2026**, a pedido da administração: a Receita ainda recusa as notas com o erro E1235 (campo `versao`). Retomar a partir de 24/12/2026. Até lá, não emita notas pelo sistema.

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
- **E-mails (Hostinger)**: plano de e-mail da Hostinger (até 1.000 envios/dia por conta). Com o domínio configurado no Registro.br (MX, SPF e DKIM da Hostinger), crie no hPanel uma conta só para o sistema (ex.: naoresponda@) e informe o endereço e a senha dela no cartão "E-mails automáticos"; em "Respostas vão para" use contato@. Envio por smtp.hostinger.com:465 com SSL. Liga recibo, contrato assinado, nota fiscal e "Esqueci minha senha" (precisa do e-mail da pessoa em Equipe).
- **Avaliações no Google**: cole o link de "Pedir avaliações" do Perfil da Empresa. O Painel mostra as clientes atendidas hoje e ontem com o botão de WhatsApp.
- **Instagram/Facebook (Meta)**: em developers.facebook.com crie um app, em Webhooks assine o campo `leadgen` da Página com o endereço e o token mostrados no cartão, e cole a chave secreta do app e o token da Página (permissão `leads_retrieval`). Opcional: ID e token do conjunto de dados de CRM para avisar a Meta das compras.
- **Maquininha Point**: com o Mercado Pago ligado, toque em "Procurar maquininhas" e escolha. Nos Webhooks do painel do Mercado Pago, marque também o evento **Order (Mercado Pago)** no mesmo endereço dos pagamentos.
- **Conciliação**: Financeiro → Contas e extrato, no fim da página: escolha o extrato OFX do banco e confirme cada lançamento.
- **Stone (Conciliação)**: em **Configurações → Integrações → Pagamentos → Stone**, cada StoneCode da clínica tem a sua linha, com a chave dele (use **Adicionar StoneCode** para mais linhas, até 5). A chave se cria no Portal Stone, em **Perfil → Chaves de Autenticação**: escolha o StoneCode no filtro e toque em **Criar chave** (só o titular vê esse menu; não precisa de parceria). Pela documentação da Stone, uma chave vale para todos os StoneCodes do mesmo CNPJ, então pode repetir a mesma chave; uma linha sem chave tenta as das outras linhas. Toque em **Salvar** e depois em **Testar**: o resultado aparece ao lado de cada StoneCode. Pelo StoneCode a Stone manda só as vendas no **cartão**; para o **Pix** e o boleto entrarem, peça ao atendimento da Stone o **PaymentProfileId** e o **PoiType** e preencha o bloco Pix. A Stone libera as vendas de cada dia no dia seguinte, a partir das 5h: depois das 6h o sistema avisa a administração e a gerência quantas vendas de ontem há para conferir, e em **Financeiro → Contas e extrato → Vendas da Stone** cada venda aparece com a parcela de mesmo valor e data próxima para confirmar. Uma venda que aparece em dois StoneCodes conta uma vez só. A baixa não é na hora: para isso seria preciso a API da Conta Stone (ClientID pedido ao time comercial da Stone), ainda não ligada. Parcelas vendidas pela Stone podem usar o canal **Stone** na venda.
- **Pix Automático**: o Mercado Pago não oferece pela API; seria preciso outro intermediador (ex.: Asaas).

## 7. Robô do WhatsApp (atendimento automático)

O robô atende no WhatsApp oficial da clínica (API da Meta) com IA da Anthropic (modelo Claude Haiku 5.5, o econômico). Ele tira dúvidas pela base de conhecimento, passa preços da tabela, mostra horários livres, agenda avaliação ou sessão de pacote, remarca, reenvia o link de pagamento do Mercado Pago e chama a equipe quando precisa. A equipe acompanha e responde em **Dia a dia → Conversas**.

**Travas de segurança:** o robô só usa funções do servidor que conferem quem é a pessoa pelo número do WhatsApp (nunca pelo que ela digita). Ele não vê dados de outra cliente, não cria desconto e não muda preço. Questão de saúde, reclamação, reembolso e negociação vão sempre para a equipe. Há teto de gasto por mês (padrão R$ 50) e limite de mensagens por pessoa por dia.

### Passo 1: conta na Anthropic (a IA)

1. Crie a conta em **console.anthropic.com** com o e-mail da clínica.
2. Em **Billing**, coloque crédito pré-pago (US$ 5 a 10 dão para começar) e, em **Limits**, um limite mensal de gasto (ex.: US$ 15). É uma segunda trava, além do teto do sistema.
3. Em **Settings → Workspaces**, crie um espaço por agente (whatsapp, cerebro, social, financeiro, estrategia), cada um com limite mensal de gasto. Em cada espaço, **API Keys → Create Key**, e cole em **Configurações → Agentes de IA → Visão geral → Chaves da Anthropic** (a chave geral serve de reserva para quem não tiver chave própria).
4. Já dá para testar: **Dia a dia → Conversas → Testar o robô**. Nada é gravado no teste.

### Passo 2: WhatsApp na Meta

> **Sobre o número:** pela API oficial direta, o número **não pode estar em uso** no app WhatsApp (nem no Business). As opções: (a) usar um número novo só para a API; (b) apagar a conta do app no número atual e cadastrar na API (o histórico do app fica só no celular); (c) manter o app e a API no mesmo número ("coexistência"), o que hoje só é feito por um parceiro oficial da Meta (360dialog, Zenvia etc.), com mensalidade dele.

1. Em **business.facebook.com**, use (ou crie) o portfólio empresarial da Soft Laser e faça a **verificação da empresa** com o CNPJ (Central de Segurança).
2. Em **developers.facebook.com → Meus apps**, crie um app do tipo **Empresa** (ou use o mesmo app dos leads da Meta) e adicione o produto **WhatsApp**.
3. Em **WhatsApp → Configuração da API**, adicione o número de telefone da clínica e confirme pelo código SMS. Copie o **ID do número de telefone** e cole no cartão do robô.
4. **Token permanente:** em business.facebook.com → Configurações do negócio → **Usuários do sistema** → Adicionar (administrador) → atribua o app e a conta do WhatsApp → **Gerar token** com as permissões `whatsapp_business_messaging` e `whatsapp_business_management`, validade **Nunca**. Cole no cartão do robô.
5. **Chave secreta do app:** no app, Configurações do app → Básico → Chave secreta. Cole no cartão (se for o mesmo app dos leads e a chave já estiver salva lá, pode deixar vazio).
6. **Webhook:** em WhatsApp → Configuração → Webhook, cadastre o endereço e o token de verificação mostrados no cartão do robô e assine o campo **messages**.
7. **Forma de pagamento:** no WhatsApp Manager → Configurações de pagamento. Desde 01/10/2026 a Meta dá 1.000 respostas grátis por mês por número; acima disso e para mensagens iniciadas pela clínica (como o lembrete), ela cobra por mensagem.

### Passo 3: ligar

1. No cartão do robô, revise o **nome**, o **tom**, o que ele faz sozinho e a **base de dúvidas** (o robô só responde o que estiver nela).
2. Teste de novo em **Testar o robô**. Use "Simular como" com o celular de uma cliente de verdade para ver como ele responde sobre agenda e parcelas (sem gravar nada).
3. Marque **Ligar o robô no WhatsApp** e salve. Mande uma mensagem do seu celular para o número da clínica para conferir.

### Lembrete da véspera (opcional)

Crie no WhatsApp Manager → **Modelos de mensagem** um modelo da categoria **Utilidade**, idioma Português (BR), por exemplo `lembrete_sessao` com o texto *"Olá, {{1}}! Lembrete da sua sessão na Soft Laser amanhã, {{2}}, às {{3}}. Podemos confirmar?"* e dois botões de resposta rápida: **Confirmar** e **Remarcar**. Depois de aprovado, coloque o nome no cartão do robô e marque o lembrete. Quem tocar em Confirmar fica confirmada na agenda; quem tocar em Remarcar conversa com o robô.

### No dia a dia

- **Conversas → Esperando a equipe** mostra quem o robô passou para vocês (também chega aviso no celular de quem ativou as notificações). Ao responder, a pessoa da equipe assume a conversa e o robô fica calado. Quando terminar, toque em **Devolver ao robô**.
- Depois de 24 horas sem mensagem da cliente, o WhatsApp não deixa a clínica mandar texto livre: fale pelo celular ou espere ela escrever.
- O gasto de IA do mês aparece no cartão do robô. Ao chegar no teto, o robô para e as conversas vão para a equipe.
- Áudios e fotos ainda não são entendidos pelo robô: ele pede para a pessoa escrever ou chama a equipe.

## 8. Agentes de IA (Configurações → Agentes de IA)

Tudo que é de inteligência artificial fica nesta aba, só para a administração:

- **Visão geral:** gasto do mês de cada agente contra o teto (WhatsApp R$ 50, cérebro R$ 10, social media R$ 15 + R$ 25 de fotos, financeiro R$ 10, estratégia R$ 30) e o teto dos lembretes pagos à Meta (R$ 40). Aviso no celular em 80%; no teto, o agente para até o mês virar. O botão **Pausar todos os agentes agora** vale na hora.
- **Base da clínica:** os textos que os agentes podem usar, por seção, marcando quais agentes usam cada uma. A antiga "base de dúvidas" do robô virou a seção Dúvidas frequentes.
- **WhatsApp:** o cartão do robô (antes ficava em Integrações).
- **Aprovações:** o que os agentes pedem para fazer. O pedido também chega como missão para a administração, com os botões Aprovar e Recusar.
- **Registro:** cada resposta ou ação dos agentes por 90 dias (o que usou, para quem, quanto custou), sem o texto das conversas.

Os agentes cérebro, social media, financeiro e estratégia aparecem como "chega na etapa N" até as próximas etapas do plano.

---

## 9. Servidor próprio na Hostinger (VPS KVM 2, no Brasil)

**Feito em 07/12/2026** (é onde o sistema roda hoje). Saímos do Render para: **KVM 2** (2 vCPU, 8 GB de RAM, 100 GB NVMe), datacenter **Brasil**, sistema operacional com **Coolify**. Sistema e banco ficam no mesmo servidor, pelo arquivo `docker-compose.vps.yml`.

### Como está hoje

- Painel do Coolify: `https://painel.softlaserbsb.com.br` (só com HTTPS; a porta 8000 foi fechada).
- Firewall da Hostinger: só as portas 22, 80 e 443 abertas. O banco não tem porta aberta para a internet.
- Deploy automático: o GitHub avisa o Coolify (webhook por HTTPS) a cada atualização da `main`.
- Variáveis e segredos: no Coolify, aplicação → **Environment Variables**.
- Registros (logs): no Coolify, aplicação → **Logs**.
- Voltar uma atualização que deu problema: no GitHub, abra o PR que entrou e clique em **Revert**; ao juntar a reversão, o Coolify publica a versão anterior sozinho.
- **Pendências:** a renovação automática do VPS está desligada (vence 07/01/2027, renove antes); a cópia fora do servidor (Cloudflare R2) ainda não foi ligada; a lista de backups do VPS na Hostinger estava vazia em 10/12/2026.

Os passos abaixo ficam como registro de como a troca foi feita.

### O que a administração fez

1. Contrata o KVM 2 (24 meses), local Brasil, modelo Coolify. Guarda a senha do servidor só com você.
2. Cria a conta do painel Coolify no endereço que a Hostinger mostrar (`http://IP-DO-SERVIDOR:8000`) logo após a compra (o primeiro a abrir vira dono, então faça isso primeiro).
3. Cria um armazenamento gratuito na Cloudflare R2 (10 GB) para as cópias fora do servidor.

### Instalação (Claude faz, com o acesso do painel)

1. No Coolify: **Servers → localhost**: ativar atualizações automáticas; na Hostinger, ativar o **firewall** liberando só 22, 80, 443 e 8000 (a 8000 já foi fechada depois de ligar o domínio `painel.softlaserbsb.com.br` ao painel).
2. **Sources**: ligar o GitHub (app do Coolify) com acesso só ao repositório `softlasercrm`.
3. **New Resource → Docker Compose**, branch `main`, arquivo `docker-compose.vps.yml`. Deploy automático a cada atualização da main.
4. Variáveis em **Environment Variables**:
   - Senha do banco: o Coolify gera sozinho (`SERVICE_PASSWORD_POSTGRES`).
   - `CHAVE_SEGREDOS`: **copiar a mesma do Render** (Environment do softlaser-crm). É ela que abre o token do Mercado Pago e o certificado A1 guardados no banco.
   - `CODIGO_INSTALACAO`: copiar do Render.
   - Endereço público: vem do domínio ligado ao serviço `app` (`SERVICE_URL_APP`).
   - `COPIA_S3_ENDPOINT` (`https://<conta>.r2.cloudflarestorage.com`), `COPIA_S3_BUCKET`, `COPIA_S3_CHAVE`, `COPIA_S3_SEGREDO`.
5. Primeiro teste num endereço provisório (o `sslip.io` que o Coolify oferece), antes de mexer no DNS.

### Noite da troca (30 a 60 minutos fora do ar)

1. Avisar a equipe; no Render, fazer **Fazer cópia agora** e baixar (garantia extra).
2. No Render, banco `softlaser-banco` → **Access Control**: liberar temporariamente só o IP do servidor novo.
3. No servidor novo, parar o `app` e copiar o banco inteiro (inclui logins, senhas, token MP e certificado):
   `pg_dump --no-owner --no-acl "<External URL do Render>" | psql "postgres://softlaser:<senha>@banco:5432/softlaser"`
   (rodar num contêiner `postgres:16-alpine` na mesma rede do compose, com o banco novo vazio).
4. Ligar o `app`, entrar no sistema provisório e conferir clientes, agenda e contas a receber.
5. No **Registro.br**, trocar o registro do `www` (e do domínio sem www) para o IP do servidor novo; no Coolify, ligar o domínio `https://www.softlaserbsb.com.br` ao serviço `app` (HTTPS automático).
6. Conferir: login da equipe, uma venda de teste com Mercado Pago (o webhook usa o mesmo endereço, não muda), uma NFS-e, **Configurações → Segurança → Fazer cópia agora** e ver que ela chegou ao R2.
7. No Render: suspender (não apagar) o serviço e o banco por 1 semana; se algo der errado, basta voltar o DNS. Depois, apagar e conferir que a cobrança parou.

### Manutenção

- Atualizações do sistema operacional: automáticas (Coolify/Ubuntu). Reinício pelo painel da Hostinger se travar.
- Cópias: diária às 3h dentro do banco (30 guardadas). A cópia fora do servidor (R2, `COPIA_S3_*`) e o backup semanal da máquina pela Hostinger ainda precisam ser confirmados/ligados (veja "Pendências" acima). Até lá, baixe uma cópia por semana em Configurações → Segurança.
- Memória: o banco usa até 2,5 GB e o sistema até 4 GB (Node com 3 GB). Para mudar, ajuste `mem_limit` no `docker-compose.vps.yml`.

## 10. Atualizar sem tirar o site do ar (rolling update)

Hoje o sistema roda no Coolify como Docker Compose (banco + app juntos). O Coolify não faz troca sem parada
em Docker Compose: a cada PR juntado ele desliga a versão antiga antes de ligar a nova (~30-40 s fora do ar).

Formato novo (depois da troca):
- **Banco**: continua no recurso Docker Compose de hoje, mas lendo `docker-compose.banco.yml` (só o Postgres,
  mesmo volume, nenhum dado copiado). "Connect To Predefined Network" ligado; deploy automático desligado.
- **Sistema**: recurso novo "Dockerfile" do mesmo repositório (branch `main`), porta 3000, domínio
  `https://www.softlaserbsb.com.br`, health check HTTP `GET` em host **`127.0.0.1`** (com "localhost" falha: o
  wget do Alpine tenta IPv6), porta 3000, caminho `/api/saude`, intervalo 2 s, tempo limite 2 s, 3 tentativas,
  início 10 s; limite de memória 3 GB,
  as mesmas variáveis do compose (`DATABASE_URL` com o host `banco`; NÃO use `banco-<id>`: o nome do contêiner muda a cada deploy do banco e o sistema não acha o banco).
  Nada de porta publicada no servidor, nem nome fixo de contêiner (isso desliga a troca sem parada).

Como fica cada atualização: o Coolify liga a versão nova ao lado da antiga, espera `/api/saude` responder,
passa os visitantes para ela e só então manda a antiga desligar. A antiga responde 503 na saúde, continua
atendendo por 15 s (`ESPERA_DESLIGAR_MS`), termina o que estava em andamento e fecha. Nesse tempo o
Docker a marca como "unhealthy" e o proxy (Traefik) para de mandar visitantes para ela **enquanto ela ainda está
ligada** (se ela saísse antes, o proxy ainda mandaria alguns pedidos para um contêiner que já não existe). O site e o sistema
tentam de novo sozinhos se pegarem o proxy no meio da troca (só quando o pedido nem chegou ao sistema).

**Regra para mudanças no banco (obrigatória):** por alguns segundos as duas versões rodam juntas no mesmo
banco. Então uma migração só pode **acrescentar** (tabela, coluna com valor padrão, índice). Apagar ou
renomear coluna/tabela é feito em duas etapas: primeiro uma versão que para de usar, numa publicação
seguinte a que apaga.
