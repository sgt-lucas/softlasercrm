// Configuração lida das variáveis de ambiente (ou do arquivo .env, se existir).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function carregarEnv() {
  const f = path.join(ROOT, '.env');
  if (!fs.existsSync(f)) return;
  for (const linha of fs.readFileSync(f, 'utf8').split(/\r?\n/)) {
    const m = linha.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m || linha.trim().startsWith('#')) continue;
    if (process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

export function lerConfig(over = {}) {
  carregarEnv();
  const e = process.env;
  // No Render, RENDER_EXTERNAL_URL já vem preenchida com o endereço https do serviço.
  const publicUrl = (over.publicUrl ?? (e.PUBLIC_URL || e.RENDER_EXTERNAL_URL || '')).replace(/\/+$/, '');
  const producao = over.producao ?? e.NODE_ENV === 'production';
  return {
    producao,
    port: Number(over.port ?? e.PORT ?? 3000),
    host: over.host ?? e.HOST ?? '0.0.0.0',
    // Com DATABASE_URL usa PostgreSQL de verdade (Docker/servidor). Sem ela, usa o banco embutido em ./dados.
    databaseUrl: over.databaseUrl ?? e.DATABASE_URL ?? '',
    dataDir: over.dataDir ?? e.DATA_DIR ?? path.join(ROOT, 'dados'),
    publicUrl,
    cookieSecure: over.cookieSecure ?? (e.COOKIE_SECURE ? e.COOKIE_SECURE === 'true' : publicUrl.startsWith('https://')),
    sessaoHoras: Number(over.sessaoHoras ?? e.SESSAO_HORAS ?? 12),
    sessaoMaxDias: Number(over.sessaoMaxDias ?? e.SESSAO_MAX_DIAS ?? 7),
    // Emergência: desliga a verificação em 2 etapas desse login ao iniciar (celular perdido do dono).
    resetar2fa: over.resetar2fa ?? e.RESETAR_2FA ?? '',
    webhookSecrets: {
      pagolivre: over.webhookPagolivre ?? e.WEBHOOK_SECRET_PAGOLIVRE ?? '',
      afinz: over.webhookAfinz ?? e.WEBHOOK_SECRET_AFINZ ?? '',
    },
    logger: over.logger ?? (e.LOG === 'debug' ? { level: 'debug' } : { level: 'warn' }),
    // Ao receber SIGTERM (atualização), segue atendendo por este tempo antes de fechar (ms). Precisa ser maior que
    // o tempo para o Docker marcar a cópia como "unhealthy" (saúde a cada 2 s, 3 falhas) e menor que os 25 s de saída forçada.
    esperaDesligarMs: Number(over.esperaDesligarMs ?? e.ESPERA_DESLIGAR_MS ?? 15000),
    trustProxy: over.trustProxy ?? (e.TRUST_PROXY ? e.TRUST_PROXY === 'true' : !!e.RENDER),
    // Código exigido para criar a primeira conta de administração num servidor na internet
    // (sem ele, qualquer pessoa que achasse o endereço antes de você poderia virar administradora).
    codigoInstalacao: over.codigoInstalacao ?? e.CODIGO_INSTALACAO ?? '',
    databaseSsl: over.databaseSsl ?? e.DATABASE_SSL === 'true',
    // Cópias automáticas: hora do dia (horário de Brasília) e quantas manter.
    copiaHora: Number(over.copiaHora ?? e.COPIA_HORA ?? 3),
    copiaManter: Number(over.copiaManter ?? e.COPIA_MANTER ?? 30),
    copiaAutomatica: over.copiaAutomatica ?? e.COPIA_AUTOMATICA !== 'false',
    // Cópia externa opcional em armazenamento compatível com S3 (Cloudflare R2, Backblaze B2, AWS S3…).
    s3: {
      endpoint: over.s3Endpoint ?? e.COPIA_S3_ENDPOINT ?? '',
      regiao: over.s3Regiao ?? e.COPIA_S3_REGIAO ?? 'auto',
      bucket: over.s3Bucket ?? e.COPIA_S3_BUCKET ?? '',
      chave: over.s3Chave ?? e.COPIA_S3_CHAVE ?? '',
      segredo: over.s3Segredo ?? e.COPIA_S3_SEGREDO ?? '',
    },
    chaveSegredos: over.chaveSegredos ?? e.CHAVE_SEGREDOS ?? '',
    // Credenciais por variável de ambiente (opcional; se vazias, valem as salvas na tela Integrações).
    env: {
      mp_token: e.MERCADOPAGO_ACCESS_TOKEN || '',
      mp_webhook_segredo: e.MERCADOPAGO_WEBHOOK_SECRET || '',
      stone_conc_chave: e.STONE_CONCILIACAO_CHAVE || '',
      nfse_token: e.NFSE_TOKEN || '',
      ANTHROPIC_API_KEY: e.ANTHROPIC_API_KEY || '',
      WHATSAPP_TOKEN: e.WHATSAPP_TOKEN || '',
      WHATSAPP_APP_SECRET: e.WHATSAPP_APP_SECRET || '',
    },
    anthropicBase: over.anthropicBase ?? null, // só para testes automáticos
    nfseBase: over.nfseBase ?? null, // só para testes automáticos
    mpBase: over.mpBase ?? e.MERCADOPAGO_API ?? 'https://api.mercadopago.com',
    stoneConcBase: over.stoneConcBase ?? e.STONE_CONCILIACAO_API ?? 'https://conciliation.stone.com.br',
    graphBase: over.graphBase ?? 'https://graph.facebook.com', // só os testes mudam (servidor falso da Meta)
    versao: (e.RENDER_GIT_COMMIT || e.VERSAO || e.SOURCE_COMMIT || 'local').slice(0, 7),
  };
}
