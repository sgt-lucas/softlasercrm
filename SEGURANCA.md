# Segurança do sistema Soft Laser

Auditoria feita em 02/12/2026 contra os três checklists de segurança enviados pelo Lucas, no código (repositório) e no site em produção (www.softlaserbsb.com.br, só testes que não alteram nada).

> **Atualizado em 10/12/2026.** Desde a auditoria o sistema saiu do Render e roda no servidor próprio da Hostinger (VPS no Brasil, painel Coolify), sem Cloudflare na frente; os e-mails saem pela Hostinger. As linhas abaixo que citavam o Render foram trocadas pelo equivalente atual. Correção feita nesta data: o limite de tentativas deixou de aceitar o cabeçalho `CF-Connecting-IP` (ver item 1).

Legenda: **OK** = já estava protegido · **CORRIGIDO** = falha encontrada e corrigida nesta rodada · **AÇÃO DO LUCAS** = depende de algo no painel da hospedagem ou de uma decisão.

## O que foi corrigido nesta rodada

1. **Limite de tentativas podia ser burlado.** O servidor confiava em qualquer valor do cabeçalho `X-Forwarded-For`: quem mandasse um IP inventado a cada tentativa escapava do limite de 10 tentativas de login por minuto (confirmado em teste). Agora vale só o IP que o proxy da hospedagem (Traefik do Coolify) acrescenta no fim do `X-Forwarded-For`, que é o IP real da conexão. O mesmo IP correto aparece no Histórico. **10/12/2026:** o sistema também aceitava o cabeçalho `CF-Connecting-IP`, pensado para a Cloudflare; como não há Cloudflare na frente do servidor novo, qualquer pessoa podia mandar esse cabeçalho com um IP inventado e escapar do limite (confirmado em produção). Ele deixou de ser usado; o bloqueio por conta (5 senhas erradas = 15 minutos) continua. Se um dia a Cloudflare for ligada como proxy, este ponto precisa ser revisto.
2. **Verificação em 2 etapas (MFA).** Cada pessoa pode ligar em *Minha conta > Ligar 2 etapas*: lê um QR code com um aplicativo autenticador (Google Authenticator, Microsoft Authenticator, Authy) e, dali em diante, o login pede a senha **e** o código de 6 números. O mesmo código não vale duas vezes; códigos errados contam no bloqueio de 15 minutos. Se alguém da equipe perder o celular, a administração clica em *Nova senha* e as 2 etapas são desligadas. Se o **dono** perder o celular: no Coolify (aplicação → Environment Variables), crie a variável `RESETAR_2FA` com o seu usuário, publique de novo (Redeploy), entre, apague a variável e publique de novo.
   **28/12/2026, Face ID (chave de acesso).** O login principal da administração pode cadastrar o próprio aparelho em *Minha conta > Entrar com Face ID* e, dali em diante, entrar com o rosto, a digital ou o Windows Hello, sem senha nem código. Só esse login tem a opção (o servidor confere). Cadastrar exige a senha e um código novo das 2 etapas; o servidor guarda só a chave pública do aparelho; cada entrada assina um desafio que vale uma vez, por 5 minutos, e só no endereço oficial do sistema (uma página falsa não consegue usar). A senha com o código continua como reserva. **Atenção:** quem souber o código de desbloqueio do celular também consegue entrar; no iPhone a chave acompanha as Chaves do iCloud. Celular perdido: entrar por outro aparelho e remover em *Minha conta* (encerra as outras sessões) ou, sem outro aparelho, usar a variável `RESETAR_2FA`, que também apaga os aparelhos cadastrados.
3. **Limite geral na API:** 600 pedidos por minuto por IP (o uso normal fica muito abaixo); as rotas sensíveis continuam com limites menores (login 10/min, compra no site 10/min).
4. **Valor pago conferido.** Uma compra do site ou uma parcela só recebe baixa automática se o valor pago no Mercado Pago cobrir o valor devido (em reais). Se vier menor, nada é confirmado e o registro fica marcado com a divergência para a equipe conferir.
5. **Área "Já sou cliente" (CPF + nascimento):** além do limite por IP, 5 tentativas erradas para o mesmo CPF travam aquele CPF por 15 minutos (impede adivinhar a data de nascimento). Essa área continua desligada por padrão.
6. **Sessão com prazo máximo:** além de terminar após 12 horas sem uso, toda sessão termina 7 dias depois do login, mesmo em uso (variável `SESSAO_MAX_DIAS`).
7. **Migrações do banco em transação:** se uma atualização da estrutura do banco falhar no meio, nada fica pela metade.

## Checklist 1 (14 itens: "o que um invasor tenta")

| # | Item | Situação | Como está |
|---|------|----------|-----------|
| 1 | Digitar /admin | OK | `/admin` dá 404. O sistema fica em `/sistema` e toda a API exige login (testado: 401 sem login). Telas de administração só respondem ao perfil admin, conferido no servidor. |
| 2 | Trocar o ID na URL | OK | Cada rota confere o perfil antes de entregar o dado. Links públicos (pedido do site, assinatura de contrato) usam códigos aleatórios de 18 a 24 bytes, impossíveis de adivinhar. |
| 3 | Chave de API no navegador | OK | Token do Mercado Pago e certificado da nota ficam só no servidor, cifrados (AES-256-GCM). A tela mostra só os 4 últimos caracteres. Nada de chave nos arquivos do site. |
| 4 | Mudar o preço | OK | O site manda só o código da área/pacote; o servidor busca o preço na tabela do CRM. |
| 5 | Comprar -1 item | OK | Não existe quantidade no carrinho (cada item vale 1); preços zero ou negativos não aparecem à venda; total mínimo R$ 1. |
| 6 | Fingir o Pix pago | OK + CORRIGIDO | O aviso (webhook) só diz "o pagamento X mudou": o sistema sempre consulta o Mercado Pago para saber a situação real, e confere a assinatura secreta. Agora também confere o valor pago. |
| 7 | Cupom 100 vezes | OK | Desde 07/12 o site tem cupons (Comercial > Promoções e cupons). O desconto é calculado no servidor sobre os preços do CRM; cada cupom tem limite total e por CPF, os pedidos aguardando pagamento já ocupam a vaga, e código errado repetido bloqueia o IP por 15 minutos. |
| 8 | Premium sem pagar | OK | O pedido do site só vira venda/pacote depois que o Mercado Pago confirma o pagamento aprovado. |
| 9 | Admin no cadastro | OK | Criar a administração só funciona com o sistema vazio e com o código de instalação. Logins da equipe só são criados pela administração; quem não é admin não consegue mudar a própria função nem as permissões. |
| 10 | Adivinhar o código | OK + CORRIGIDO | Senhas temporárias aleatórias, bloqueio de 15 min após 5 erros, limite por IP (agora sem brecha), trava por CPF na área da cliente. |
| 11 | Mandar a IA ignorar (prompt injection) | OK | O robô do WhatsApp (IA da Anthropic) só age por funções fixas no servidor (preços, situação da própria pessoa, horários, agendar, remarcar, cancelar, 2ª via, chamar a equipe), nunca com acesso livre ao banco, e só enxerga os dados ligados ao número que está conversando. O que a cliente escreve não muda essas regras. |
| 12 | Script no usuário (XSS) | OK | Tudo o que é digitado é "escapado" antes de aparecer na tela, e a política de conteúdo (CSP) bloqueia scripts que não sejam do próprio site. Testado no navegador com códigos maliciosos no nome, telefone, observações e parcelas: nada executou. |
| 13 | Senhas no GitHub | OK | Histórico inteiro do repositório verificado: só valores falsos de teste. `.env`, pasta `dados` e planilhas estão no `.gitignore`. |
| 14 | Abrir teu banco de dados | OK + AÇÃO DO LUCAS | O banco não é acessado pelo navegador (só pelo servidor). No servidor da Hostinger o banco não tem porta aberta (`docker-compose.vps.yml` sem `ports`) e o firewall só libera 22, 80 e 443. O banco antigo do Render deve ser apagado depois de confirmado que não é mais necessário. |

## Checklist 2 (20 requisitos mínimos)

| # | Item | Situação | Como está |
|---|------|----------|-----------|
| 1 | HTTPS | OK | Certificado ativo, `http://` redireciona para `https://` e HSTS de 1 ano (o navegador nunca mais usa http). |
| 2 | Senhas com hash | OK | scrypt com sal aleatório; comparação em tempo constante. |
| 3 | MFA | CORRIGIDO | Verificação em 2 etapas por aplicativo autenticador (ver acima). **Recomendado: ligar já no seu login de administração.** |
| 4 | Rate limit | CORRIGIDO | Limites por rota e geral, agora com o IP real. |
| 5 | Validação de inputs | OK | Servidor valida CPF, datas, e-mail, tamanho dos textos, identificadores, tipo e tamanho de arquivos; corpo máximo de 5 MB. |
| 6 | Sanitização de dados | OK | Textos públicos têm caracteres de controle e `<>` removidos; tudo é escapado na tela. |
| 7 | SQL Injection | OK | Todas as consultas usam parâmetros; o único campo variável é conferido por regra (só letras). Teste em produção bloqueado. |
| 8 | Migrations | OK + CORRIGIDO | Numeradas, aplicadas uma vez, agora cada uma em transação. |
| 9 | Rollback | OK | Código: no GitHub, **Revert** no PR que entrou; ao juntar a reversão, o Coolify publica a versão anterior sozinho. Dados: cópias automáticas diárias + restauração em Configurações > Segurança; exclusões em lote e importações fazem cópia antes e podem ser desfeitas. |
| 10 | Controle de acesso | OK | Perfis (admin, gerente, vendas, aplicadora) com permissões por módulo conferidas no servidor; dados de saúde (anamnese, fotos) só para quem tem o módulo. |
| 11 | Expiração de sessão | OK + CORRIGIDO | 12 h sem uso e, agora, máximo de 7 dias. Cookie `HttpOnly`, `Secure`, `SameSite=Strict`. Trocar a senha encerra as outras sessões. |
| 12 | Secrets | OK | Variáveis de ambiente no Coolify (`CHAVE_SEGREDOS`, `CODIGO_INSTALACAO`, `DATABASE_URL`); credenciais das integrações cifradas no banco. |
| 13 | CORS | OK | Nenhum outro site pode chamar a API (sem cabeçalhos CORS = só o próprio domínio). Pedidos que alteram dados exigem um cabeçalho próprio (proteção CSRF). |
| 14 | Logs | OK | Histórico de quem fez o quê, quando e de qual IP (inclui logins e senhas erradas); registro de todos os avisos do Mercado Pago; erros vão para o registro (Logs) da aplicação no Coolify. |
| 15 | Backups | OK + AÇÃO DO LUCAS | Cópia automática diária (30 guardadas) dentro do banco. **Recomendado:** ligar a cópia externa (Cloudflare R2 ou Backblaze B2, variáveis `COPIA_S3_*`), para ter cópia fora do servidor (ainda não ligada em 10/12/2026), e baixar uma cópia por semana em Configurações > Segurança. |
| 16 | Criptografia | OK | Em trânsito: HTTPS. Senhas: scrypt. Credenciais e segredos de 2 etapas: AES-256-GCM. Cifragem do disco do VPS não confirmada (o banco do Render era cifrado em disco). |
| 17 | Dependências | OK | `npm audit`: 0 vulnerabilidades. Versões travadas no `package-lock.json`. |
| 18 | PMP (privilégio mínimo) | OK | Cada perfil vê só os módulos dele; o servidor roda como usuário sem privilégios no contêiner; o banco não é público. |
| 19 | Monitoramento | OK + AÇÃO DO LUCAS | `/api/saude` confere servidor e banco (usado pela hospedagem para saber se o sistema subiu). **Recomendado:** cadastrar `https://www.softlaserbsb.com.br/api/saude` no UptimeRobot (grátis) para receber alerta por e-mail/WhatsApp se cair. |
| 20 | Plano de recuperação | CORRIGIDO | Ver seção abaixo. |

## Checklist 3 (21 itens "antes de publicar")

| # | Item | Situação |
|---|------|----------|
| 1 | Chave de API protegida | OK (só no servidor, cifrada) |
| 2 | .env nunca exposto | OK (`/.env` dá 404; fora do Git) |
| 3 | Nada de senha no código | OK |
| 4 | Login de verdade | OK (servidor, sessão segura) + 2 etapas |
| 5 | Permissão no servidor | OK |
| 6 | Não confia no ID da tela | OK (o servidor confere o perfil a cada pedido; quem é a pessoa vem da sessão, nunca da tela) |
| 7 | Cada um só vê o seu | OK (por perfil; a cliente no site só vê o próprio pedido pelo código secreto) |
| 8 | Banco travado | OK (sem porta aberta no servidor; firewall só 22/80/443) |
| 9 | Firebase, Supabase e storage | Não usados; arquivos (fotos, contratos) ficam no banco e só saem com login e permissão |
| 10 | Admin protegido | OK |
| 11 | Debug desligado | OK (`NODE_ENV=production`, registro só de alertas) |
| 12 | Erro sem detalhe | OK (mensagem genérica; detalhe só no registro interno) |
| 13 | Valida tudo no servidor | OK |
| 14 | Limpa o que o usuário manda | OK |
| 15 | Upload protegido | OK (só JPG/PNG/WEBP até 2 MB com conferência do conteúdo; PDFs só pela administração) |
| 16 | Sem injeção de SQL | OK |
| 17 | Limite de tentativas | CORRIGIDO |
| 18 | Git sem senha vazada | OK |
| 19 | Headers e CORS certos | OK (CSP, HSTS, X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy) |
| 20 | Testa como um estranho | Feito (ver abaixo) |
| 21 | Auditoria completa com IA | Feita (este documento) |

### Testes feitos "como um estranho" no site em produção

Sem login, sem alterar nada: `/admin`, `/.env`, `/.git/config`, `/package.json`, `/dados/` → 404; `/api/dados`, `/api/admin/*`, `/api/fotos/*` → 401; pedido sem o cabeçalho anti-CSRF → bloqueado; JSON quebrado → "Requisição inválida" sem detalhes; tentativa de SQL injection no login → recusada; pedido no site com preço/quantidade negativos → recusado; `http://` e domínio sem www → redirecionam para https://www; outro site tentando usar a API (CORS) → sem permissão.

## Plano de recuperação

| Problema | O que fazer |
|----------|-------------|
| Atualização quebrou o sistema | No GitHub, abrir o PR que entrou e clicar em **Revert**, depois juntar a reversão: o Coolify publica a versão anterior sozinho. |
| Dado apagado ou alterado por engano | Configurações > Segurança > Cópias: restaurar a cópia do dia anterior (ou desfazer a importação/exclusão em lote). O Histórico mostra quem mudou o quê. |
| Banco perdido | Subir de novo o `docker-compose.vps.yml` no Coolify (banco novo e vazio), entrar com o código de instalação e restaurar a última cópia baixada/externa. Refazer logins da equipe, token do MP e certificado. |
| Senha de alguém vazou | Administração > Equipe > *Nova senha* (encerra as sessões dela). Se foi a do dono: trocar a senha em Minha conta (encerra as outras sessões) e ligar 2 etapas. |
| Celular com as 2 etapas perdido | Equipe: administração clica em *Nova senha*. Dono: variável `RESETAR_2FA` no Coolify (ver acima). |
| Celular com Face ID cadastrado perdido | Entrar por outro aparelho com a senha e o código, *Minha conta* > *Remover*. Se o código também estava no celular perdido: `RESETAR_2FA` no Coolify, que apaga os dois. |
| Token do Mercado Pago vazou | Gerar novo token no painel do MP, colar em Configurações > Integrações (o antigo para de valer). |
| Site fora do ar | Ver no Coolify os Logs e os Deployments da aplicação; `/api/saude` mostra se o banco responde. Se o servidor travar, reiniciar pelo painel da Hostinger. |

## Ações que dependem do Lucas

1. Ligar a verificação em 2 etapas no seu login (Minha conta > Ligar 2 etapas) e pedir à gerência que ligue também.
2. Renovar o VPS da Hostinger antes de 07/01/2027 (a renovação automática está desligada) e, quando não precisar mais, apagar o banco antigo do Render.
3. Cadastrar o monitor gratuito (UptimeRobot) em `/api/saude`.
4. Ligar a cópia externa (R2/B2) ou baixar uma cópia por semana.
5. Conferir no painel do Mercado Pago que a "assinatura secreta" do webhook está salva no sistema (Configurações > Integrações).

## Auditoria de conformidade de 05/12/2026 (40 requisitos)

Revisão do site e do sistema contra a lista de 40 requisitos (segurança, LGPD, Código de Defesa do Consumidor e Marco Civil). Legenda igual à de cima.

| # | Requisito | Situação | Como está |
|---|-----------|----------|-----------|
| 1 | Autenticação segura | OK | Login no servidor, scrypt, bloqueio após 5 erros, 2 etapas (TOTP). Novo: aviso no Painel para a administração que ainda não ligou as 2 etapas. |
| 2 | Controle de acesso | OK | Perfis com permissão por módulo conferida no servidor; dados de saúde só com o módulo anamnese; pedidos das clientes só para quem tem Configurações. |
| 3 | Criptografia de dados | OK | HTTPS e AES-256-GCM nas credenciais. Cifragem do disco do VPS não confirmada. |
| 4 | HTTPS / TLS | OK | HSTS de 1 ano, http redireciona para https. |
| 5 | Hashing de senhas | OK | scrypt com sal, comparação em tempo constante. |
| 6 | SQL injection | OK | Consultas com parâmetros. |
| 7 | XSS / CSRF | OK | Tudo escapado, CSP sem scripts de fora (exceto Meta/Google só após consentimento), cabeçalho anti-CSRF, cookie SameSite=Strict. |
| 8 | Rate limiting | OK | Geral 600/min e por rota (login 10/min, compra 10/min, pedidos das clientes 5/min). |
| 9 | Proteção de APIs | OK | Login obrigatório na API, webhooks com assinatura e reconsulta ao Mercado Pago. |
| 10 | Auditoria de dependências | CORRIGIDO | `npm audit` achou 3 vulnerabilidades (2 moderadas, 1 baixa) em bibliotecas indiretas; corrigidas. O teste automático agora roda `npm audit` e falha com vulnerabilidade alta. |
| 11 | Política de privacidade | CORRIGIDO | Reescrita (ver PR #29). |
| 12 | Bases legais | CORRIGIDO | Tabela finalidade × base legal na política. |
| 13 | Minimização de dados | OK | Compra pede só o necessário; formulário apagado do navegador após o pedido. |
| 14 | Finalidades documentadas | CORRIGIDO | Na política de privacidade e no registro abaixo. |
| 15 | Gestão de consentimento | CORRIGIDO | Aceite dos termos e promoções gravados com data e versão; "não quero promoções" pelo site marca a etiqueta *Não quer promoções* e tira a cliente das campanhas. |
| 16 | Política de cookies | CORRIGIDO | Página /cookies e aviso com aceitar/recusar. |
| 17 | Direitos dos titulares | CORRIGIDO | Formulário com protocolo, prazo de 15 dias, missão e aba Pedidos das clientes; exportar dados na ficha. |
| 18 | Exclusão de dados | OK + CORRIGIDO | Anonimizar na ficha; agora também limpa os pedidos do site. |
| 19 | Retenção de dados | CORRIGIDO | Configurações > Segurança > Retenção: lista quem passou de 5 anos sem atendimento e anonimiza em lote (com cópia antes). |
| 20 | Contratos com operadores | AÇÃO DO LUCAS | Hostinger, Mercado Pago, Meta e Anthropic têm termos de tratamento de dados (DPA) próprios; confirme que as contas da clínica aceitaram esses termos e guarde uma cópia. |
| 21 | Termos de uso | CORRIGIDO + AÇÃO DO LUCAS | Site: termos de uso e compra. Equipe: incluir cláusula de confidencialidade e LGPD no contrato de trabalho de quem usa o sistema. |
| 22 | Transparência de preços | CORRIGIDO | Preço à vista e total a prazo visíveis antes do pagamento. |
| 23 | Cobranças transparentes | OK | Resumo antes de pagar, recibo por e-mail, nota fiscal. |
| 24 | Cancelamento de assinaturas | OK | Cartão recorrente é cancelado pelo sistema (Vendas); a cliente pede pelo formulário de cancelamento ou WhatsApp. |
| 25 | Política de reembolso | CORRIGIDO | Página /cancelamento, regras editáveis. |
| 26 | Identificação do fornecedor | OK | Razão social, CNPJ e endereço no rodapé. |
| 27 | Publicidade transparente | CORRIGIDO | Sem promessa de resultado; fotos ilustrativas. |
| 28 | Depoimentos autênticos | OK | Site sem depoimentos; pedido de avaliação no Google vai para todas, sem filtro nem brinde. |
| 29 | Licenças de uso | OK + AÇÃO DO LUCAS | Bibliotecas com licenças livres (MIT, ISC, BSD, Apache, MPL usada sem alteração); fontes SIL OFL. Falta confirmar a licença das fotos do site. |
| 30 | Transparência sobre IA | CORRIGIDO | O robô do WhatsApp agora se apresenta como atendimento automático e oferece falar com a equipe; a política de privacidade cita o uso de IA. |
| 31 | Backups automatizados | OK + AÇÃO DO LUCAS | Cópia diária; falta ligar a cópia externa (R2/B2). |
| 32 | Logs seguros | OK | Histórico só para a administração, sem senhas nem tokens; IP real. |
| 33 | Monitoramento de ameaças | CORRIGIDO + AÇÃO DO LUCAS | Novo: login bloqueado por tentativas avisa a administração no celular. Falta o UptimeRobot em /api/saude. |
| 34 | Resposta a incidentes | CORRIGIDO | Plano abaixo. |
| 35 | Notificação de incidentes | CORRIGIDO | Plano abaixo (ANPD e titulares em até 3 dias úteis). |
| 36 | Testes de segurança | OK | 101 testes automáticos a cada atualização (permissões, CSRF, limites, valores, XSS) + testes "como um estranho" em produção (02/12). |
| 37 | Revisão de código | OK | Toda mudança entra por PR com testes automáticos antes de ir para a main. |
| 38 | Privilégios administrativos | OK + AÇÃO DO LUCAS | Só a administração cria logins e muda permissões; ações registradas. Ligar as 2 etapas no login de administração. |
| 39 | Gestão de vulnerabilidades | CORRIGIDO | Dependabot ligado (`.github/dependabot.yml`): o GitHub abre PR sozinho com as correções de segurança. |
| 40 | Auditoria de conformidade | Feita | Este documento e o PR #29. Repetir a cada 6 meses ou quando entrar uma função nova que use dados pessoais. |

### Registro das operações de tratamento (LGPD, art. 37)

| Dados | Finalidade | Base legal | Guarda | Quem recebe |
|-------|-----------|-----------|--------|-------------|
| Cadastro (nome, CPF, nascimento, contatos, endereço) | Atendimento, agenda, cobrança | Execução de contrato | 5 anos após o último atendimento | Mercado Pago, Hostinger (e-mail), Meta (WhatsApp) |
| Vendas, pagamentos, notas | Contabilidade e fiscal | Obrigação legal | 5 anos | Receita / Sefin Nacional, contador |
| Anamnese, prontuário, sessões | Atender com segurança | Tutela da saúde, obrigação legal | Até 20 anos | Ninguém de fora |
| Fotos de antes e depois | Acompanhar o resultado | Consentimento por escrito | Até a cliente pedir a exclusão | Ninguém de fora |
| Conversas do WhatsApp | Atendimento | Execução de contrato | Enquanto for cliente | Meta, Anthropic (se o robô estiver ligado) |
| Cadastro do site com cupom (nome, WhatsApp, aceite com data, IP e navegador) | Gerar o cupom e chamar no WhatsApp | Consentimento | 180 dias, se não virar cliente | Hostinger, Meta (WhatsApp) |
| Promoções | Marketing | Consentimento | Até retirar | Meta (WhatsApp), Hostinger (e-mail) |
| IP e registros de acesso | Segurança e Marco Civil | Obrigação legal / legítimo interesse | 6 meses ou mais | Ninguém de fora |
| Medição (Pixel, Analytics, UTM) | Anúncios e visitas | Consentimento (cookies) | Até retirar | Meta, Google (se configurados) |

### Plano de resposta a incidentes de segurança

1. **Conter (na hora):** trocar a senha afetada (Equipe > Nova senha), gerar novo token do Mercado Pago, desligar a integração atingida. Se o sistema foi alterado, reverter a atualização (Revert no GitHub; o Coolify publica a anterior).
2. **Apurar (no mesmo dia):** ver Configurações > Segurança > Histórico (quem, quando, de qual IP) e os registros (Logs) da aplicação no Coolify. Anotar o que vazou, de quantas clientes e desde quando.
3. **Avisar (até 3 dias úteis):** se o incidente puder causar risco ou dano relevante às clientes (ex.: dados de saúde, CPF, contatos de muitas pessoas), comunicar a ANPD pelo formulário em gov.br/anpd e avisar as clientes atingidas, em linguagem simples, dizendo o que aconteceu, quais dados e o que fazer (Resolução CD/ANPD nº 15/2024).
4. **Registrar:** guardar por 5 anos um relatório do incidente (o que houve, medidas tomadas), mesmo quando não precisar comunicar.
5. **Corrigir:** abrir PR com a correção e repetir esta auditoria no ponto afetado.

## Teste de intrusão de 20/12/2026

Feito numa cópia do sistema com dados falsos (mesma versão do ar, 379f4b0) e, no site em produção, só com pedidos que o sistema deve recusar.

| Ataque | Resultado |
|--------|-----------|
| Chave `__proto__` no PATCH de `/api/dados` (poluição de protótipo) | **CORRIGIDO.** Qualquer login da equipe mudava o "molde" dos objetos do servidor até reiniciar; numa instalação sem permissões salvas, a aplicadora ganhava o financeiro. `mesclar` agora ignora `__proto__`, `constructor` e `prototype`, com teste automático. |
| 213 rotas da API sem login | OK: todas recusam (401/403/404). |
| Pedido sem o cabeçalho anti-CSRF | OK: recusado em todas as rotas que alteram dados. |
| SQL injection no login e nos links com código | OK: recusado. |
| Caminhos para arquivos do servidor (`..%2f`, `.env`, `package.json`) | OK: 404 (também no ar). |
| Sessão depois de sair ou de trocar a senha | OK: deixa de valer. |
| Upload de arquivo disfarçado de imagem, SVG e arquivo grande | OK: SVG e grande recusados; o disfarçado sai como imagem com `nosniff`. |
| Pedido do site com item ou preço forjado | OK: recusado (também no ar). |
| Avisos (webhooks) sem assinatura | OK: WhatsApp e Meta recusam; Mercado Pago reconsulta o pagamento. PagoLivre/Afinz: tentativa inválida agora guarda só o resumo. |

Observações sem correção no código: a política de conteúdo das páginas públicas libera todo o `cdn.jsdelivr.net` (por causa do VLibras); o limite de cupom por CPF aceita outro CPF válido (o limite total continua valendo); o link "Área da equipe" saiu do rodapé do site, mas `/entrar` e `/sistema` continuam no mesmo domínio.
