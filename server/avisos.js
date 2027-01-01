// Avisos para a equipe: ficam guardados por pessoa (central de avisos, 90 dias), aparecem na hora no sistema
// aberto e, para quem ativou, como notificação no celular (Web Push). As inscrições ficam na coleção
// interna "_push" (não vai para as telas).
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

  // Uma linha por pessoa. Devolve usuário → id do aviso. Se falhar, o toque e o balão saem do mesmo jeito.
  async function guardar(userIds, msg) {
    try {
      await db.query("delete from avisos where em < now() - interval '90 days'");
      const { rows } = await db.query(
        `insert into avisos (usuario_id, titulo, corpo, url, item_tipo, item_id)
         select u, $2, $3, $4, $5, $6 from unnest($1::text[]) u returning id, usuario_id`,
        [userIds, msg.titulo, msg.corpo || '', msg.url || '/sistema', msg.item?.tipo || null, msg.item?.id || null],
      );
      return new Map(rows.map((r) => [r.usuario_id, String(r.id)]));
    } catch (e) {
      console.error('aviso não guardado', e?.message || e);
      return new Map();
    }
  }

  // O que vai para o aparelho e para a tela aberta: o toque leva ao aviso daquela pessoa.
  const carga = (msg, avisoId) => ({ titulo: msg.titulo, corpo: msg.corpo || '', url: avisoId ? `/sistema#avisos/${avisoId}` : msg.url || '/sistema' });

  async function enviarPush(userIds, msg, guardados) {
    if (!userIds.length) return 0;
    let { rows } = await db.query("select id, data from docs where col = '_push' and data->>'userId' = any($1::text[])", [userIds]);
    // Inscrição com endereço fora da lista (cadastrada antes desta conferência): apaga e não envia.
    for (const r of rows.filter((x) => !endpointPushValido(x.data?.sub?.endpoint))) await db.query("delete from docs where col = '_push' and id = $1", [r.id]);
    rows = rows.filter((x) => endpointPushValido(x.data?.sub?.endpoint));
    if (!rows.length) return 0;
    const k = await vapid();
    let n = 0;
    // Um item diferente não apaga o aviso anterior da tela do celular.
    const tag = msg.item ? `${msg.tag || msg.item.tipo}_${msg.item.id}` : msg.tag || '';
    await Promise.all(rows.map(async (r) => {
      try {
        const corpo = JSON.stringify({ ...carga(msg, guardados.get(r.data.userId)), tag });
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
    async listar(usuario) {
      const { rows } = await db.query(
        `select id, em, titulo, corpo, url, item_tipo, item_id, lido_em, resolvido_em from avisos
         where usuario_id = $1 and em >= now() - interval '90 days' order by (resolvido_em is null) desc, em desc, id desc limit 500`,
        [usuario.id],
      );
      return {
        avisos: rows.map((r) => ({
          id: String(r.id), em: new Date(r.em).toISOString(), titulo: r.titulo, corpo: r.corpo, url: r.url,
          item: r.item_tipo ? { tipo: r.item_tipo, id: r.item_id } : null, lido: !!r.lido_em, resolvido: !!r.resolvido_em,
        })),
        naoLidos: rows.filter((r) => !r.lido_em).length,
      };
    },
    // Só o dono muda o próprio aviso. lido/resolvido: true marca, false desmarca, null não mexe.
    async marcar(usuario, id, { lido = null, resolvido = null } = {}) {
      if (!/^\d{1,18}$/.test(String(id))) return false;
      const { rows } = await db.query(
        `update avisos set
           lido_em = case when $3::boolean is null then lido_em when $3 then coalesce(lido_em, now()) end,
           resolvido_em = case when $4::boolean is null then resolvido_em when $4 then coalesce(resolvido_em, now()) end
         where id = $1 and usuario_id = $2 returning id`,
        [id, usuario.id, resolvido === true ? true : lido, resolvido],
      );
      return rows.length > 0;
    },
    // msg: { titulo, corpo, url, tag, item: { tipo, id }, semHistorico }. Nunca lança erro: aviso que falha não pode atrapalhar o trabalho.
    async notificar(alvo, msg, { excetoUsuario } = {}) {
      try {
        const us = (await usuariosAlvo(alvo)).filter((u) => u.id !== excetoUsuario);
        const ids = new Set(us.map((u) => u.id));
        const guardados = msg.semHistorico || !ids.size ? new Map() : await guardar([...ids], msg);
        for (const a of store.assinantes) {
          if (a.usuario && ids.has(a.usuario.id)) { try { a.enviar('aviso', carga(msg, guardados.get(a.usuario.id))); } catch { /* fechada */ } }
        }
        return await enviarPush([...ids], msg, guardados);
      } catch (e) {
        console.error('aviso', e?.message || e);
        return 0;
      }
    },
  };
}
