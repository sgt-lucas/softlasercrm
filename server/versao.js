// Quando a versão que está rodando chegou ao servidor: a data do arquivo mais novo do sistema.
// A cada publicação o servidor baixa o código de novo, e os arquivos ficam com a hora em que isso aconteceu.
import { statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const doSistema = () => ['app.js', 'versao.js', '../public/js/app.js', '../public/index.html', '../package.json'].map((f) => fileURLToPath(new URL(f, import.meta.url)));

export function quandoPublicou(arquivos = doSistema()) {
  let maior = 0;
  for (const f of arquivos) { try { maior = Math.max(maior, statSync(f).mtimeMs); } catch { /* arquivo não existe nesta instalação */ } }
  return maior ? new Date(maior).toISOString() : null;
}
