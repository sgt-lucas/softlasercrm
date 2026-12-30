// "Versão" em Configurações > Segurança: mostra quando a versão que está no ar chegou ao servidor.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { quandoPublicou } from '../server/versao.js';
import { abrirSistema } from './ajuda/tela.js';

test('vale o arquivo mais novo, e arquivo que falta não atrapalha', () => {
  const p = mkdtempSync(join(tmpdir(), 'versao-'));
  const arq = (n, em) => { const f = join(p, n); writeFileSync(f, 'x'); utimesSync(f, new Date(em), new Date(em)); return f; };
  const a = arq('a', '2026-12-20T10:00:00Z'); const b = arq('b', '2026-12-24T05:05:00Z');
  assert.equal(quandoPublicou([a, b, join(p, 'naoexiste')]), '2026-12-24T05:05:00.000Z');
  assert.equal(quandoPublicou([join(p, 'naoexiste')]), null);
  assert.ok(quandoPublicou(), 'sem lista, olha os arquivos do próprio sistema');
});

test('a tela mostra o dia e a hora da publicação', async () => {
  const t = await abrirSistema({ tela: 'config', api: { 'GET /api/admin/copias': { copias: [] }, 'GET /api/admin/status': { versao: 'abc1234', publicadaEm: '2026-12-24T05:05:00.000Z' } } });
  await t.clicar('[data-act="cfgTab"][data-t="seguranca"]');
  await t.espera(60);
  assert.match(t.texto('#main'), /Versão\s*abc1234 · publicada em 24\/12\/2026,? (às )?02:05/);
});
