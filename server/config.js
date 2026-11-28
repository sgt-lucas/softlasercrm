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
  const publicUrl = (over.publicUrl ?? e.PUBLIC_URL ?? '').replace(/\/+$/, '');
  return {
    port: Number(over.port ?? e.PORT ?? 3000),
    host: over.host ?? e.HOST ?? '0.0.0.0',
    // Com DATABASE_URL usa PostgreSQL de verdade (Docker/servidor). Sem ela, usa o banco embutido em ./dados.
    databaseUrl: over.databaseUrl ?? e.DATABASE_URL ?? '',
    dataDir: over.dataDir ?? e.DATA_DIR ?? path.join(ROOT, 'dados'),
    publicUrl,
    cookieSecure: over.cookieSecure ?? (e.COOKIE_SECURE ? e.COOKIE_SECURE === 'true' : publicUrl.startsWith('https://')),
    sessaoHoras: Number(over.sessaoHoras ?? e.SESSAO_HORAS ?? 12),
    webhookSecrets: {
      pagolivre: over.webhookPagolivre ?? e.WEBHOOK_SECRET_PAGOLIVRE ?? '',
      afinz: over.webhookAfinz ?? e.WEBHOOK_SECRET_AFINZ ?? '',
    },
    logger: over.logger ?? (e.LOG === 'debug' ? { level: 'debug' } : { level: 'warn' }),
    trustProxy: over.trustProxy ?? e.TRUST_PROXY === 'true',
  };
}
