// Avisos para a equipe: aparecem na hora no sistema aberto e, para quem ativou, como notificação no celular
// (Web Push). As inscrições ficam na coleção interna "_push" (não vai para as telas).
import crypto from 'node:crypto';
import * as webpushNs from 'web-push';
const webpush = webpushNs.default || webpushNs;
import { papelDoUsuario } from './permissions.js';

const sha = (t) => crypto.createHash('sha256').update(String(t)).digest('hex').slice(0, 40);

// Só os serviços de aviso dos navegadores: Chrome/Android/Edge novo (Google), Firefox (Mozilla), Safari e iPhone
// (Apple) e Edge antigo/Windows (Microsoft). Sem esta lista, qualquer login cadastrava um endereço qualquer
// (rede interna, IP da nuvem, servidor de fora) e o servidor da clínica se conectava a ele a cada aviso.
const SERVICOS_PUSH = [/^fcm\.googleapis\.com$/, /^android\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /^[a-z0-9-]+(\.[a-z0-9-]+)*\.push\.apple\.com$/, /^[a-z0-9-]+(\.[a-z0-9-]+)*\.notify\.windows\.com$/];
export function endpointPushValido(endpoint) {
  try {
    const u = new URL(String(endpoint));
    if (u.protocol !== 'https:' || u.username || u.password || (u.port && u.port !== '443')) return false;
    return SERVICOS_PUSH.some((re) => re.test(u.hostname.toLowerCase()));
  } catch { return false; }
}

export function criarAvisos({ db, cfg, store, segredos }) {
  let chaves = null;

  async function vapid() {
    if (chaves) return chaves;
    let pub = await segredos.ler('VAPID_PUBLICA');
    let priv = await segredos.ler('VAPID_PRIVADA');
    if (!pub || !priv) {
      const k = webpush.generateVAPIDKeys();
      pub = k.publicKey; priv = k.privateKey;
      await segredos.gravar('VAPID_PUBLICA', pub);
      await segredos.gravar('VAPID_PRIVADA', priv);
    }
    const assunto = String(cfg.publicUrl || '').startsWith('https://') ? cfg.publicUrl : 'https://www.softlaserbsb.com.br';
    chaves = { pub, priv, assunto };
    return chaves;
  }

  // Quem recebe: lista de ids de membro da equipe, ids de login e/ou perfis (ex.: ['admin','gerente']).
  async function usuariosAlvo({ membros = [], usuarios = [], papeis = [] }) {
    const { rows } = await db.query('select id, membro_id, is_owner, ativo, nome from usuarios where ativo = true');
    const config = store.config();
    return rows.filter((u) => usuarios.includes(u.id)
      || (u.membro_id && membros.includes(u.membro_id))
      || (papeis.length && papeis.includes(papelDoUsuario(u, config))));
  }

  async function enviarPush(userIds, msg) {
    if (!userIds.length) return 0;
    let { rows } = await db.query("select id, data from docs where col = '_push' and data->>'userId' = any($1::text[])", [userIds]);
    // Inscrição com endereço fora da lista (cadastrada antes desta conferência): apaga e não envia.
    for (const r of rows.filter((x) => !endpointPushValido(x.data?.sub?.endpoint))) await db.query("delete from docs where col = '_push' and id = $1", [r.id]);
    rows = rows.filter((x) => endpointPushValido(x.data?.sub?.endpoint));
    if (!rows.length) return 0;
    const k = await vapid();
    let n = 0;
    const corpo = JSON.stringify({ titulo: msg.titulo, corpo: msg.corpo || '', url: msg.url || '/sistema', tag: msg.tag || '' });
    await Promise.all(rows.map(async (r) => {
      try {
        await webpush.sendNotification(r.data.sub, corpo, { vapidDetails: { subject: k.assunto, publicKey: k.pub, privateKey: k.priv }, TTL: 3600 * 12, timeout: 8000 });
        n++;
      } catch (e) {
        // Inscrição vencida ou cancelada no aparelho: apaga.
        if (e.statusCode === 404 || e.statusCode === 410) await db.query("delete from docs where col = '_push' and id = $1", [r.id]);
      }
    }));
    return n;
  }

  return {
    vapid,
    async inscrever(usuario, sub, ua) {
      if (!sub || typeof sub.endpoint !== 'string' || !endpointPushValido(sub.endpoint) || !sub.keys?.p256dh || !sub.keys?.auth) throw Object.assign(new Error('inscrição inválida'), { status: 400 });
      const limpa = { endpoint: sub.endpoint.slice(0, 1000), keys: { p256dh: String(sub.keys.p256dh).slice(0, 200), auth: String(sub.keys.auth).slice(0, 100) } };
      await db.query(
        `insert into docs (col, id, data) values ('_push', $1, $2::jsonb)
         on conflict (col, id) do update set data = excluded.data, atualizado_em = now()`,
        [sha(limpa.endpoint), JSON.stringify({ userId: usuario.id, sub: limpa, ua: String(ua || '').slice(0, 200), em: new Date().toISOString() })],
      );
    },
    async sair(usuario, endpoint) {
      await db.query("delete from docs where col = '_push' and id = $1 and data->>'userId' = $2", [sha(endpoint), usuario.id]);
    },
    async inscricoes(usuario) {
      const { rows } = await db.query("select count(*)::int as n from docs where col = '_push' and data->>'userId' = $1", [usuario.id]);
      return rows[0].n;
    },
    // msg: { titulo, corpo, url, tag }. Nunca lança erro: aviso que falha não pode atrapalhar o trabalho.
    async notificar(alvo, msg, { excetoUsuario } = {}) {
      try {
        const us = (await usuariosAlvo(alvo)).filter((u) => u.id !== excetoUsuario);
        const ids = new Set(us.map((u) => u.id));
        for (const a of store.assinantes) {
          if (a.usuario && ids.has(a.usuario.id)) { try { a.enviar('aviso', { titulo: msg.titulo, corpo: msg.corpo || '', url: msg.url || '' }); } catch { /* fechada */ } }
        }
        return await enviarPush([...ids], msg);
      } catch (e) {
        console.error('aviso', e?.message || e);
        return 0;
      }
    },
  };
}
