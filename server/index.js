// Ponto de partida: `npm start` (ou iniciar.bat no Windows).
import { lerConfig } from './config.js';
import { criarApp } from './app.js';

const cfg = lerConfig();
const app = await criarApp(cfg);
try {
  await app.listen({ port: cfg.port, host: cfg.host });
  const banco = cfg.databaseUrl ? 'PostgreSQL' : `banco embutido em ${cfg.dataDir}`;
  console.log(`\n  Soft Laser CRM rodando.\n  Sistema da equipe: http://localhost:${cfg.port}/sistema\n  Site da clínica:   http://localhost:${cfg.port}\n  Banco: ${banco}\n  Para parar: feche esta janela (ou Ctrl+C).\n`);
} catch (e) {
  if (e.code === 'EADDRINUSE') console.error(`\n  A porta ${cfg.port} já está em uso. O sistema talvez já esteja aberto em outra janela.\n`);
  else console.error(e);
  process.exit(1);
}
for (const sinal of ['SIGINT', 'SIGTERM']) process.on(sinal, async () => { await app.close(); process.exit(0); });
