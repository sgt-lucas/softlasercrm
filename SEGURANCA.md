# Segurança do sistema Soft Laser

Auditoria feita em 02/12/2026 contra os três checklists de segurança enviados pelo Lucas, no código (repositório) e no site em produção (www.softlaserbsb.com.br, só testes que não alteram nada).

Legenda: **OK** = já estava protegido · **CORRIGIDO** = falha encontrada e corrigida nesta rodada · **AÇÃO DO LUCAS** = depende de algo no painel da hospedagem ou de uma decisão.

## O que foi corrigido nesta rodada

1. **Limite de tentativas podia ser burlado.** O servidor confiava em qualquer valor do cabeçalho `X-Forwarded-For`: quem mandasse um IP inventado a cada tentativa escapava do limite de 10 tentativas de login por minuto (confirmado em teste). Agora o IP vem do `CF-Connecting-IP` (gravado pela Cloudflare, que fica na frente do Render) ou do último salto do proxy. O mesmo IP correto passa a aparecer no Histórico.
2. **Verificação em 2 etapas (MFA).** Cada pessoa pode ligar em *Minha conta > Ligar 2 etapas*: lê um QR code com um aplicativo autenticador (Google Authenticator, Microsoft Authenticator, Authy) e, dali em diante, o login pede a senha **e** o código de 6 números. O mesmo código não vale duas vezes; códigos errados contam no bloqueio de 15 minutos. Se alguém da equipe perder o celular, a administração clica em *Nova senha* e as 2 etapas são desligadas. Se o **dono** perder o celular: no Render, crie a variável `RESETAR_2FA` com o seu usuário, reinicie, entre e apague a variável.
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
| 7 | Cupom 100 vezes | OK | O site não tem cupom. Créditos de indicação são lançados pela equipe dentro do sistema. |
| 8 | Premium sem pagar | OK | O pedido do site só vira venda/pacote depois que o Mercado Pago confirma o pagamento aprovado. |
| 9 | Admin no cadastro | OK | Criar a administração só funciona com o sistema vazio e com o código de instalação. Logins da equipe só são criados pela administração; quem não é admin não consegue mudar a própria função nem as permissões. |
| 10 | Adivinhar o código | OK + CORRIGIDO | Senhas temporárias aleatórias, bloqueio de 15 min após 5 erros, limite por IP (agora sem brecha), trava por CPF na área da cliente. |
| 11 | Mandar a IA ignorar (prompt injection) | Não se aplica hoje | O sistema ainda não tem IA. Para o futuro robô do WhatsApp: ele só poderá consultar dados por funções com permissão fixa no servidor (nunca acesso livre ao banco), e nada que a cliente escrever poderá mudar essas regras. |
| 12 | Script no usuário (XSS) | OK | Tudo o que é digitado é "escapado" antes de aparecer na tela, e a política de conteúdo (CSP) bloqueia scripts que não sejam do próprio site. Testado no navegador com códigos maliciosos no nome, telefone, observações e parcelas: nada executou. |
| 13 | Senhas no GitHub | OK | Histórico inteiro do repositório verificado: só valores falsos de teste. `.env`, pasta `dados` e planilhas estão no `.gitignore`. |
| 14 | Abrir teu banco de dados | OK + AÇÃO DO LUCAS | O banco não é acessado pelo navegador (só pelo servidor). O `render.yaml` cria o banco fechado para a internet (`ipAllowList: []`). Confira no Render: *softlaser-banco > Info > Access Control* deve estar sem nenhum IP liberado. |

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
| 9 | Rollback | OK | Render: *Events > Rollback* volta para a versão anterior em 1 clique. Dados: cópias automáticas diárias + restauração em Configurações > Segurança; exclusões em lote e importações fazem cópia antes e podem ser desfeitas. |
| 10 | Controle de acesso | OK | Perfis (admin, gerente, vendas, aplicadora) com permissões por módulo conferidas no servidor; dados de saúde (anamnese, fotos) só para quem tem o módulo. |
| 11 | Expiração de sessão | OK + CORRIGIDO | 12 h sem uso e, agora, máximo de 7 dias. Cookie `HttpOnly`, `Secure`, `SameSite=Strict`. Trocar a senha encerra as outras sessões. |
| 12 | Secrets | OK | Variáveis de ambiente no Render (`CHAVE_SEGREDOS`, `CODIGO_INSTALACAO`, `DATABASE_URL`); credenciais das integrações cifradas no banco. |
| 13 | CORS | OK | Nenhum outro site pode chamar a API (sem cabeçalhos CORS = só o próprio domínio). Pedidos que alteram dados exigem um cabeçalho próprio (proteção CSRF). |
| 14 | Logs | OK | Histórico de quem fez o quê, quando e de qual IP (inclui logins e senhas erradas); registro de todos os avisos do Mercado Pago; erros vão para o registro do Render. |
| 15 | Backups | OK + AÇÃO DO LUCAS | Cópia automática diária (30 guardadas) dentro do banco. **Recomendado:** ligar a cópia externa (Cloudflare R2 ou Backblaze B2, variáveis `COPIA_S3_*`), para ter cópia fora do Render, e baixar uma cópia por semana em Configurações > Segurança. |
| 16 | Criptografia | OK | Em trânsito: HTTPS. Senhas: scrypt. Credenciais e segredos de 2 etapas: AES-256-GCM. Banco do Render cifrado em disco. |
| 17 | Dependências | OK | `npm audit`: 0 vulnerabilidades. Versões travadas no `package-lock.json`. |
| 18 | PMP (privilégio mínimo) | OK | Cada perfil vê só os módulos dele; o servidor roda como usuário sem privilégios no contêiner; o banco não é público. |
| 19 | Monitoramento | OK + AÇÃO DO LUCAS | `/api/saude` confere servidor e banco (usado pelo Render). **Recomendado:** cadastrar `https://www.softlaserbsb.com.br/api/saude` no UptimeRobot (grátis) para receber alerta por e-mail/WhatsApp se cair. |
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
| 8 | Banco travado | OK + conferir Access Control no Render |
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
| Atualização quebrou o sistema | Render > softlaser-crm > Events > escolher a versão anterior > **Rollback**. |
| Dado apagado ou alterado por engano | Configurações > Segurança > Cópias: restaurar a cópia do dia anterior (ou desfazer a importação/exclusão em lote). O Histórico mostra quem mudou o quê. |
| Banco perdido | Criar banco novo no Render, apontar `DATABASE_URL`, entrar com o código de instalação e restaurar a última cópia baixada/externa. Refazer logins da equipe, token do MP e certificado. |
| Senha de alguém vazou | Administração > Equipe > *Nova senha* (encerra as sessões dela). Se foi a do dono: trocar a senha em Minha conta (encerra as outras sessões) e ligar 2 etapas. |
| Celular com as 2 etapas perdido | Equipe: administração clica em *Nova senha*. Dono: variável `RESETAR_2FA` no Render (ver acima). |
| Token do Mercado Pago vazou | Gerar novo token no painel do MP, colar em Configurações > Integrações (o antigo para de valer). |
| Site fora do ar | Ver Render > Logs e Events; `/api/saude` mostra se o banco responde. |

## Ações que dependem do Lucas

1. Ligar a verificação em 2 etapas no seu login (Minha conta > Ligar 2 etapas) e pedir à gerência que ligue também.
2. Conferir no Render que o banco está sem IP liberado (Access Control vazio).
3. Cadastrar o monitor gratuito (UptimeRobot) em `/api/saude`.
4. Ligar a cópia externa (R2/B2) ou baixar uma cópia por semana.
5. Conferir no painel do Mercado Pago que a "assinatura secreta" do webhook está salva no sistema (Configurações > Integrações).
