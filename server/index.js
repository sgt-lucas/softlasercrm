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
// Desligar com calma (atualização sem parada): a hospedagem manda SIGTERM depois que a versão nova
// já está atendendo. Esta cópia avisa que está saindo (saúde = 503), continua atendendo por alguns
// segundos quem ainda chegar por ela, termina o que está em andamento e só então fecha.
// SIGINT (Ctrl+C no computador) fecha na hora. Se algo travar, sai à força depois de 25 s.
let desligando = false;
for (const sinal of ['SIGINT', 'SIGTERM']) {
  process.on(sinal, async () => {
    if (desligando) return;
    desligando = true;
    app.encerrando = true;
    setTimeout(() => process.exit(0), 25000).unref();
    if (sinal === 'SIGTERM' && cfg.esperaDesligarMs > 0) await new Promise((r) => setTimeout(r, cfg.esperaDesligarMs));
    try { await app.close(); } catch (e) { console.error('ao desligar', e?.message || e); }
    process.exit(0);
  });
}
