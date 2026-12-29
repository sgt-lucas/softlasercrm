# Soft Laser CRM

Sistema da clínica Soft Laser (depilação a laser): agenda, clientes e anamnese, leads e orçamentos, vendas com contrato assinado, contas a receber, financeiro, comissões, estoque, relacionamento e relatórios.

Cada pessoa da equipe entra com usuário e senha próprios, e vê só o que a função dela permite (Administração, Gerência, Vendas, Aplicadora).

**Em produção (10/12/2026):** `https://www.softlaserbsb.com.br`, num servidor próprio da Hostinger (VPS no Brasil) publicado pelo **Coolify** com o arquivo `docker-compose.vps.yml`. Cada atualização da `main` é publicada sozinha. E-mails automáticos pela Hostinger. Nota fiscal pausada até 24/12/2026. O Render não é mais usado (o `render.yaml` foi removido em 20/12/2026). Detalhes em [CONFIGURAR.md](CONFIGURAR.md), seção 9.

---

## Testar no seu computador (Windows) — o jeito mais simples

Você só precisa instalar **uma coisa** (o Node.js) uma única vez.

1. **Instale o Node.js**: entre em <https://nodejs.org/pt>, baixe a versão **LTS** e instale clicando em *Avançar* até o fim.
2. **Baixe o sistema**: nesta página do GitHub, clique no botão verde **Code** → **Download ZIP**. Clique com o botão direito no arquivo baixado → **Extrair tudo…** e escolha uma pasta (por exemplo, *Documentos\softlasercrm*).
3. **Abra o sistema**: dentro da pasta extraída, dê dois cliques em **`iniciar.bat`**.
   - Na primeira vez ele baixa os componentes (1 a 2 minutos, precisa de internet).
   - Se o Windows perguntar sobre o Firewall, clique em **Permitir acesso** (isso deixa celulares do mesmo Wi-Fi abrirem o sistema e assinarem contratos).
   - O navegador abre sozinho em **http://localhost:3000/sistema** (o site da clínica fica em http://localhost:3000).
4. **Primeiro acesso**: crie o login da administração (seu nome, usuário e senha). Esse login vê e configura tudo.
5. Para **fechar** o sistema, feche a janela preta. Para abrir de novo, dois cliques em `iniciar.bat`.

Os dados ficam na pasta **`dados`**, dentro da pasta do sistema. Não apague essa pasta.

> No Mac ou Linux, use `iniciar.command` (Mac) ou `iniciar.sh` no lugar do `iniciar.bat`.

### Trazer os dados do protótipo

Em **Configurações → Segurança → Importar cópia ou dados do protótipo**, escolha o arquivo `dados-do-prototipo.json` (está na pasta do projeto, em *crm-codigo*). Ele traz áreas, preços, pacotes, equipe e os registros de exemplo.

### Colocar a equipe para usar

1. **Configurações → Equipe e acesso**: cadastre cada pessoa com a função certa e clique em **Salvar configurações**.
2. Na linha da pessoa, clique em **Criar login**. O sistema mostra o usuário e uma **senha temporária**: passe para ela.
3. No primeiro acesso, a pessoa cria a senha dela.
4. Para cortar um acesso: **Desativar login** (ou desmarque *Ativa* na pessoa). Vale na hora.

Esqueceu a senha? A administração clica em **Nova senha** na linha da pessoa.

### Usar pelo celular ou outro computador da clínica

Com o sistema aberto no PC, outros aparelhos **no mesmo Wi-Fi** acessam pelo endereço do PC na rede, por exemplo `http://192.168.0.15:3000`. O link de assinatura de contrato já sai com esse endereço.

---

## Trazer os dados do sistema antigo

Em **Configurações → Migração** (só a administração vê):

1. No sistema antigo, exporte para Excel as listas de **Clientes**, **Vendas**, **Contas a receber** e **Leads**.
2. Importe nesta ordem: clientes primeiro, depois vendas e pacotes, depois contas a receber, por último leads.
3. Escolha o arquivo (.xlsx, .xls ou .csv). O sistema adivinha de qual coluna vem cada informação; confira os exemplos e corrija se precisar.
4. Clique em **Testar**: nada é gravado. Aparece o que é novo, o que já existe (mesmo CPF, celular ou código) e o que tem erro.
5. Clique em **Importar de verdade**. Se algo ficar errado, use **Desfazer** em "Importações feitas".

Repetir a mesma planilha não duplica nada. Cliente que já existe nunca perde dados: só os campos vazios são preenchidos.
Os arquivos com dados das clientes não ficam guardados no sistema e **nunca devem ser colocados no GitHub**.

## Cópia de segurança

Em **Configurações → Segurança → Baixar cópia de segurança**. Faça pelo menos uma vez por semana e guarde fora do computador (Google Drive, por exemplo). Para restaurar, use **Importar** na mesma tela.

---

## O que mudou em relação ao protótipo

| Antes (protótipo) | Agora |
|---|---|
| Acesso pela conta do claude.ai | Login próprio com usuário e senha, senha temporária no primeiro acesso, bloqueio após 5 tentativas erradas |
| Permissões só escondiam telas | O **servidor** só entrega e só aceita o que cada função pode: a aplicadora não recebe valores financeiros; vendas não recebe dados de saúde (LGPD) |
| Sem registro de alterações | **Histórico**: quem fez o quê e quando (Configurações → Segurança) |
| Contrato assinado só no aparelho da clínica | Também por **link no celular da cliente** (WhatsApp), com data, hora, IP, aparelho e código do texto assinado |
| Endereço digitado à mão | **CEP** preenche o endereço |
| Baixa manual dos pagamentos | **Baixa automática** pelo Mercado Pago (site e cobranças do sistema); Afinz, PagoLivre e pagamentos na clínica seguem com baixa manual |

### Pagamentos, nota fiscal, cópias e LGPD

Veja o passo a passo em **[CONFIGURAR.md](CONFIGURAR.md)**:

- **Mercado Pago**: link de pagamento (Pix, boleto, cartão), Pix copia e cola, cobrança recorrente no cartão e baixa automática.
- **Stone (Conciliação)**: vendas de cartão, Pix e link de pagamento do dia anterior para conferir as parcelas, com aviso toda manhã.
- **Nota fiscal (NFS-e)**: emissão direto no Emissor Nacional do governo (gratuito), com o certificado A1 da clínica e modo de teste. **Pausada até 24/12/2026** (a Receita ainda recusa com o erro E1235).
- **Cópias de segurança** automáticas todo dia, com botão para restaurar.
- **LGPD**: exportar ou anonimizar os dados de uma cliente.

### Ainda falta

- Robô do WhatsApp no número novo: pronto no sistema, falta ligar a conta da Meta (os botões de WhatsApp da equipe abrem o WhatsApp com a mensagem pronta).
- Nota fiscal: retomar a partir de 24/12/2026.
- Cópia de segurança fora do servidor (Cloudflare R2, variáveis `COPIA_S3_*`).

---

## Parte técnica

**Estrutura**

```
server/            servidor (Node.js + Fastify)
  app.js           segurança (CSP, cookies, anti-CSRF), login obrigatório, rotas
  permissions.js   o que cada função pode ler e gravar (regras no servidor)
  store.js         gravação dos dados, histórico e aviso ao vivo para as telas
  db.js            PostgreSQL (DATABASE_URL) ou PostgreSQL embutido (PGlite) na pasta ./dados
  routes/          auth (login), dados, admin (logins, histórico, cópias, LGPD), integracoes (contrato, CEP),
                   mercadopago (cobranças e avisos), notas (NFS-e)
  copias.js        cópias automáticas, restauração e envio opcional para S3/R2
  lgpd.js          exportar e anonimizar dados de uma cliente
  mercadopago.js   cliente da API do Mercado Pago e validação dos avisos
  vigiaMP.js       avisa quando a conferência automática do Mercado Pago falha (Painel e notificação)
  stone.js         Conciliação da Stone: baixa e lê o arquivo de vendas do dia anterior
  nfse.js          DPS (leiaute nacional), assinatura XML e envio com certificado A1 (mTLS)
  segredos.js      credenciais cifradas no banco
public/            telas (HTML/CSS/JS sem etapa de build)
  js/app.js        telas do CRM (vindas do protótipo)
  js/dados.js      ligação das telas com a API + atualização ao vivo (Server-Sent Events)
  entrar.html      login, primeiro acesso e troca de senha
  assinar.html     página pública de assinatura do contrato
test/              testes da API e das telas (npm test); em test/navegador, a compra no site em navegador de verdade
```

**Comandos**

```bash
npm install        # instala dependências
npm start          # sobe em http://localhost:3000 (banco embutido em ./dados)
npm run dev        # reinicia sozinho ao editar o servidor
npm test           # testes (banco em memória); com TEST_DATABASE_URL=postgres://... testa no PostgreSQL
npm run test:navegador  # a compra no site em Chrome e no motor do Safari (antes, uma vez: npx playwright install chromium webkit)
```

**Docker (com PostgreSQL)**

```bash
cp .env.exemplo .env      # ajuste POSTGRES_PASSWORD, PUBLIC_URL e segredos
docker compose up -d
```

**Configuração** (variáveis de ambiente ou arquivo `.env`, veja `.env.exemplo`): `PORT`, `DATABASE_URL`, `PUBLIC_URL`, `SESSAO_HORAS`, `SESSAO_MAX_DIAS` (padrão 7), `RESETAR_2FA` (emergência, veja SEGURANCA.md), `TRUST_PROXY`, `NODE_ENV`, `CODIGO_INSTALACAO`, `CHAVE_SEGREDOS`, `COPIA_*`, `MERCADOPAGO_ACCESS_TOKEN`, `MERCADOPAGO_WEBHOOK_SECRET`, `ANTHROPIC_API_KEY`, `WHATSAPP_TOKEN`, `WHATSAPP_APP_SECRET`. Atrás do proxy (Coolify/Traefik), `TRUST_PROXY=true` faz o sistema usar o IP real, que o proxy acrescenta no fim do `X-Forwarded-For` (o `CF-Connecting-IP` não é aceito). A senha do e-mail (Hostinger) é cadastrada na tela, em Configurações. Credenciais do Mercado Pago e o certificado da NFS-e normalmente são cadastrados na tela (Configurações → Integrações) e ficam cifrados (AES-256-GCM) na tabela `segredos`; a chave fica em `CHAVE_SEGREDOS` ou no arquivo `dados/.chave-segredos`.

**Segurança, em resumo**

- Senhas com scrypt; sessão em cookie `HttpOnly` + `SameSite=Strict` (e `Secure` com HTTPS); sessões encerradas ao trocar/redefinir senha ou desativar o login.
- Toda requisição que altera dados exige o cabeçalho `X-SL` (bloqueia requisições forjadas de outros sites).
- Content-Security-Policy: scripts de fora só o Meta Pixel e o Google Analytics, e só se configurados e se a visitante aceitar os cookies de medição; o VLibras (acessibilidade) é liberado à parte; limite de tentativas no login e nas páginas públicas.
- Permissões por coleção e por campo aplicadas no servidor; o perfil de cada login vem da função da pessoa em *Equipe e acesso*. Quem não é administração não altera permissões nem funções.
- Avisos do Mercado Pago conferidos pela assinatura `x-signature` (quando configurada) e sempre confirmados consultando a API do Mercado Pago antes de dar baixa; todos ficam registrados.
- Primeiro acesso num servidor de produção exige o código de instalação (`CODIGO_INSTALACAO`).
- Credenciais e certificado digital cifrados no banco; nunca voltam para as telas.
- Link de assinatura: token aleatório guardado só como hash, vale 7 dias e uma única vez.
