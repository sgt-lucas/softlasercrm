# Como ligar pagamentos, nota fiscal e cópias de segurança

Guia para a administração da clínica. Tudo é feito na tela do sistema, em **Configurações**. Nenhuma senha ou credencial precisa ser mandada por WhatsApp ou e-mail: cole direto no sistema, que guarda tudo cifrado.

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
