// Credenciais das integrações guardadas no banco, cifradas com AES-256-GCM.
// A chave vem de CHAVE_SEGREDOS (servidor) ou de um arquivo gerado na pasta de dados (PC).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

function chaveMestra(cfg) {
  if (cfg.chaveSegredos) return crypto.createHash('sha256').update(cfg.chaveSegredos).digest();
  if (cfg.dataDir === 'memory://') return (cfg._chaveMemoria ||= crypto.randomBytes(32));
  if (cfg.databaseUrl && cfg.producao) console.warn('  AVISO: defina CHAVE_SEGREDOS no servidor; sem ela a chave das credenciais fica num arquivo local e pode se perder.');
  const f = path.join(cfg.dataDir, '.chave-segredos');
  if (!fs.existsSync(f)) {
    fs.mkdirSync(cfg.dataDir, { recursive: true });
    fs.writeFileSync(f, crypto.randomBytes(32).toString('base64'), { mode: 0o600 });
  }
  return crypto.createHash('sha256').update(fs.readFileSync(f, 'utf8').trim()).digest();
}

export function criarSegredos(db, cfg) {
  const chave = chaveMestra(cfg);
  const cache = new Map();
  const cifrar = (txt) => {
    const iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv('aes-256-gcm', chave, iv);
    const dados = Buffer.concat([c.update(String(txt), 'utf8'), c.final()]);
    return `v1.${iv.toString('base64')}.${c.getAuthTag().toString('base64')}.${dados.toString('base64')}`;
  };
  const decifrar = (v) => {
    try {
      const [, iv, tag, dados] = String(v).split('.');
      const d = crypto.createDecipheriv('aes-256-gcm', chave, Buffer.from(iv, 'base64'));
      d.setAuthTag(Buffer.from(tag, 'base64'));
      return Buffer.concat([d.update(Buffer.from(dados, 'base64')), d.final()]).toString('utf8');
    } catch {
      return ''; // chave trocada: trata como não configurado
    }
  };
  return {
    cifrar,
    decifrar,
    async ler(nome) {
      if (cfg.env?.[nome]) return cfg.env[nome];
      if (cache.has(nome)) return cache.get(nome);
      const { rows } = await db.query('select valor from segredos where chave = $1', [nome]);
      const v = rows[0] ? decifrar(rows[0].valor) : '';
      cache.set(nome, v);
      return v;
    },
    async gravar(nome, valor, usuario) {
      cache.delete(nome);
      if (!valor) return db.query('delete from segredos where chave = $1', [nome]);
      return db.query(
        `insert into segredos (chave, valor, atualizado_por) values ($1,$2,$3)
         on conflict (chave) do update set valor = excluded.valor, atualizado_em = now(), atualizado_por = excluded.atualizado_por`,
        [nome, cifrar(valor), usuario?.nome || null],
      );
    },
    // Para a tela: só diz se existe e mostra o final (••••1234).
    async resumo(nome) {
      const v = await this.ler(nome);
      return v ? { configurado: true, final: v.slice(-4), porAmbiente: !!cfg.env?.[nome] } : { configurado: false };
    },
  };
}
