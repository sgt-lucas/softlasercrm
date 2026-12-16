// E-mails automáticos pela conta de e-mail da clínica na Hostinger (SMTP com SSL, smtp.hostinger.com:465):
// recibo de pagamento, contrato assinado, nota fiscal e recuperação de senha da equipe.
// A senha da conta de envio fica cifrada (segredo SMTP_SENHA); remetente, servidor e quais e-mails enviar
// ficam em config.email. O certificado do servidor é sempre conferido (padrão do nodemailer).
import nodemailer from 'nodemailer';
import { token, sha256, gerarHash, senhaFraca } from './seguranca.js';
import { papelDoUsuario } from './permissions.js';
import { urlBase } from './routes/integracoes.js';
import { htmlDanfse } from './danfse.js';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const brl = (n) => Number(n || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const dataBR = (s) => (s ? String(s).slice(0, 10).split('-').reverse().join('/') : '');
const emailOk = (e) => /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(String(e || '')) && String(e).length <= 200;
const hostOk = (h) => /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/i.test(String(h || '')) && String(h).length <= 120;
export const SMTP_PADRAO = 'smtp.hostinger.com';
const FORMAS = { pix: 'Pix', credito: 'Cartão de crédito', recorrente: 'Cartão recorrente', boleto: 'Boleto', debito: 'Cartão de débito', dinheiro: 'Dinheiro' };

function moldura(config, titulo, corpo) {
  const nome = esc(config.nome || 'Soft Laser');
  return `<!doctype html><html lang="pt-BR"><body style="margin:0;background:#f4f2ee;font-family:Arial,Helvetica,sans-serif;color:#101B39">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:10px;overflow:hidden">
<tr><td style="background:#101B39;color:#E7D3A0;padding:18px 24px;font-size:18px;font-weight:bold">${nome}</td></tr>
<tr><td style="padding:24px"><h1 style="font-size:20px;margin:0 0 14px">${esc(titulo)}</h1>${corpo}</td></tr>
<tr><td style="padding:14px 24px;background:#faf8f4;color:#6b6b6b;font-size:12px">${nome}${config.tel ? ` · ${esc(config.tel)}` : ''}<br>${emailOk(config.email?.responderPara) ? 'Dúvidas? É só responder este e-mail.' : 'E-mail automático, não precisa responder.'}</td></tr>
</table></td></tr></table></body></html>`;
}

export function criarEmail({ db, cfg, store, segredos }) {
  const conf = () => store.config().email || {};

  // cfg.emailTransporte (objeto com sendMail) só é usado nos testes.
  const transporte = (c, senha) => cfg.emailTransporte || nodemailer.createTransport({
    host: c.servidor || SMTP_PADRAO, port: 465, secure: true,
    auth: { user: c.remetente, pass: senha },
    connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 30000,
  });

  async function enviar({ para, nomePara, assunto, html, anexos }) {
    const senha = await segredos.ler('SMTP_SENHA');
    const c = conf();
    if (!senha || !emailOk(c.remetente)) throw Object.assign(new Error('E-mail não configurado: informe a conta de envio e a senha dela.'), { status: 409 });
    if (!emailOk(para)) throw Object.assign(new Error('E-mail do destinatário inválido.'), { status: 400 });
    const nome = String(c.nomeRemetente || store.config().nome || 'Soft Laser').replace(/["\r\n]/g, '').slice(0, 100);
    try {
      await transporte(c, senha).sendMail({
        from: { name: nome, address: c.remetente },
        to: nomePara ? { name: String(nomePara).replace(/["\r\n]/g, '').slice(0, 100), address: para } : para,
        subject: String(assunto).replace(/[\r\n]/g, ' ').slice(0, 200),
        html,
        ...(c.responderPara && emailOk(c.responderPara) ? { replyTo: c.responderPara } : {}),
        ...(anexos?.length ? { attachments: anexos.map((a) => ({ filename: a.nome, content: Buffer.from(a.conteudo) })) } : {}),
      });
    } catch (e) {
      const auth = e.code === 'EAUTH' || e.responseCode === 535;
      throw Object.assign(new Error(auth ? 'O servidor de e-mail recusou a conta ou a senha de envio.' : `Falha ao enviar o e-mail (${String(e.code || e.responseCode || e.message).slice(0, 80)}).`), { status: 502 });
    }
    return true;
  }

  async function registrar(acao, col, id, depois) {
    try { await store.registrar({ usuario: { id: null, nome: 'E-mail automático' }, acao, col, id, depois }); } catch { /* segue */ }
  }

  // ---------- e-mails automáticos ----------
  async function recibo(id, p) {
    const config = store.config();
    const c = p.clienteId ? await store.obter('clientes', p.clienteId) : null;
    const para = c?.email || (c?.resp?.email);
    if (!emailOk(para)) return;
    const corpo = `<p>Olá, ${esc((c.nome || '').split(' ')[0])}! Confirmamos o recebimento do seu pagamento.</p>
<table style="border-collapse:collapse;width:100%;font-size:14px">
<tr><td style="padding:6px 0;color:#6b6b6b">Referente a</td><td style="padding:6px 0;text-align:right">${esc(p.descricao || 'Pagamento')}${p.parcela ? ` (${esc(p.parcela)})` : ''}</td></tr>
<tr><td style="padding:6px 0;color:#6b6b6b">Valor</td><td style="padding:6px 0;text-align:right"><b>${brl(p.valor)}</b></td></tr>
<tr><td style="padding:6px 0;color:#6b6b6b">Data</td><td style="padding:6px 0;text-align:right">${dataBR(p.pagoEm) || dataBR(new Date().toISOString())}</td></tr>
${p.forma ? `<tr><td style="padding:6px 0;color:#6b6b6b">Forma</td><td style="padding:6px 0;text-align:right">${esc(FORMAS[p.forma] || p.forma)}</td></tr>` : ''}
</table><p style="margin-top:18px">Obrigada pela confiança!</p>`;
    await enviar({ para, nomePara: c.nome, assunto: `Recibo de pagamento · ${config.nome || 'Soft Laser'}`, html: moldura(config, 'Pagamento recebido', corpo) });
    await registrar('enviou recibo por e-mail', 'pagamentos', id, { para });
  }

  async function contrato(col, id, v) {
    const config = store.config();
    const c = v.clienteId ? await store.obter('clientes', v.clienteId) : null;
    const para = c?.email || c?.resp?.email;
    if (!emailOk(para)) return;
    const k = v.contrato || {};
    const texto = esc(k.texto || '').replace(/\n/g, '<br>');
    const corpo = `<p>Olá, ${esc((c.nome || '').split(' ')[0])}! Segue a cópia do contrato${k.termo ? ' e do termo de ciência' : ''} que você assinou em ${dataBR(k.assinadoEm)}.</p>
<div style="border:1px solid #e5e1d8;border-radius:8px;padding:14px;font-size:13px;line-height:1.5;max-height:none">${texto}</div>${k.termo ? `<h3 style="font-size:15px;margin:18px 0 6px">Termo de ciência</h3><div style="border:1px solid #e5e1d8;border-radius:8px;padding:14px;font-size:13px;line-height:1.5">${esc(k.termo).replace(/\n/g, '<br>')}</div>` : ''}
<p style="font-size:12px;color:#6b6b6b;margin-top:14px">Assinado por ${esc(k.nomeAssinante || c.nome || '')}${k.cpfAssinante ? `, CPF ${esc(k.cpfAssinante)}` : ''}. Código de conferência do texto (SHA-256): ${esc(k.textoSha256 || '')}</p>`;
    await enviar({ para, nomePara: c.nome, assunto: `Seu contrato · ${config.nome || 'Soft Laser'}`, html: moldura(config, 'Contrato assinado', corpo) });
    await registrar('enviou contrato por e-mail', col, id, { para });
  }

  async function nota(id, p, nf) {
    const config = store.config();
    const c = p.clienteId ? await store.obter('clientes', p.clienteId) : null;
    const para = c?.email || c?.resp?.email;
    if (!emailOk(para)) return;
    const { rows } = await db.query("select depois from historico where acao = 'xml da nota fiscal' and doc_id = $1 order by id desc", [id]);
    const xml = rows.map((r) => r.depois).find((d) => d?.chave === nf.chave)?.xml || null;
    const anexos = [];
    if (xml) {
      anexos.push({ nome: `NFS-e-${nf.numero || nf.chave}.xml`, conteudo: xml });
      try { anexos.push({ nome: `DANFSe-${nf.numero || nf.chave}.html`, conteudo: await htmlDanfse(xml) }); } catch { /* só o XML */ }
    }
    const corpo = `<p>Olá, ${esc((c.nome || '').split(' ')[0])}! Sua nota fiscal de serviço foi emitida.</p>
<p>Número: <b>${esc(nf.numero || '')}</b><br>Valor: <b>${brl(nf.valor || p.valor)}</b><br>Chave de acesso: <span style="font-size:12px">${esc(nf.chave || '')}</span></p>
<p>${anexos.length ? 'O documento vai anexo a este e-mail.' : ''} Você também pode consultar no portal nacional da NFS-e: <a href="https://www.nfse.gov.br/consultapublica">nfse.gov.br/consultapublica</a>.</p>`;
    await enviar({ para, nomePara: c.nome, assunto: `Nota fiscal nº ${nf.numero || ''} · ${config.nome || 'Soft Laser'}`, html: moldura(config, 'Nota fiscal emitida', corpo), anexos });
    await registrar('enviou nota fiscal por e-mail', 'pagamentos', id, { para, numero: nf.numero });
  }

  // Compra pelo site aprovada (pedido "pago"): resumo do que comprou, quanto pagou e como agendar.
  async function compraSite(id, p) {
    const config = store.config();
    const site = config.site || {};
    const para = p.email;
    if (!emailOk(para)) return;
    if (p.tipo === 'vale') return valeSite(id, p);
    const primeiro = esc(String(p.nome || '').split(' ')[0]);
    const linhas = (p.itens || []).map((it) => `<tr><td style="padding:6px 0">${esc(it.nome || 'Pacote')}${+it.sessoes ? ` <span style="color:#6b6b6b">(${+it.sessoes} ${+it.sessoes === 1 ? 'sessão' : 'sessões'})</span>` : ''}</td><td style="padding:6px 0;text-align:right">${brl(it.valor)}</td></tr>`).join('');
    const parc = +p.parcelas || 1;
    const forma = p.formaPaga === 'credito' && parc > 1 ? `Cartão de crédito em ${parc}x` : (FORMAS[p.formaPaga] || 'Mercado Pago');
    const base = String(cfg.publicUrl || '').replace(/\/+$/, '');
    const zap = String(site.whatsapp || '').replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '');
    const linkZap = zap.length >= 10 ? `https://wa.me/55${zap}?text=${encodeURIComponent('Olá! Acabei de comprar pelo site e quero agendar minha primeira sessão.')}` : '';
    const botao = (href, txt) => `<p style="margin:18px 0"><a href="${esc(href)}" style="display:inline-block;background:#101B39;color:#E7D3A0;padding:12px 18px;border-radius:6px;text-decoration:none">${esc(txt)}</a></p>`;
    let agenda;
    if (p.reserva?.data) agenda = `<p style="background:#eef6ee;border-radius:8px;padding:12px">Sua sessão está <b>confirmada</b> para <b>${dataBR(p.reserva.data)}, às ${esc(p.reserva.hora)}</b>.</p>`;
    else if (p.semHorario) agenda = `<p>O horário que você escolheu foi liberado porque o pagamento demorou a ser aprovado. Nossa equipe vai falar com você pelo WhatsApp para marcar outro.</p>${linkZap ? botao(linkZap, 'Falar com a clínica no WhatsApp') : ''}`;
    else if (site.agendamentoOnline === true && base) agenda = `<p>Agora é só marcar sua primeira sessão: entre em <b>Já sou cliente</b> no site com seu CPF e data de nascimento.</p>${botao(`${base}/#cliente`, 'Agendar minha sessão')}`;
    else agenda = `<p>Agora é só agendar sua primeira sessão com a nossa equipe pelo WhatsApp.</p>${linkZap ? botao(linkZap, 'Agendar pelo WhatsApp') : ''}`;
    const corpo = `<p>Olá, ${primeiro}! Seu pagamento foi aprovado e a sua compra está confirmada. Obrigada pela confiança!</p>
<table style="border-collapse:collapse;width:100%;font-size:14px">${linhas}
${+p.desconto > 0 ? `<tr><td style="padding:6px 0;color:#6b6b6b">Desconto${p.cupom?.codigo ? ` (cupom ${esc(p.cupom.codigo)})` : ''}</td><td style="padding:6px 0;text-align:right;color:#6b6b6b">− ${brl(p.desconto)}</td></tr>` : ''}
<tr><td style="padding:8px 0;border-top:1px solid #e5e1d8"><b>Total pago</b></td><td style="padding:8px 0;border-top:1px solid #e5e1d8;text-align:right"><b>${brl(p.total)}</b></td></tr>
<tr><td style="padding:6px 0;color:#6b6b6b">Forma de pagamento</td><td style="padding:6px 0;text-align:right">${esc(forma)}</td></tr>
</table>
<h2 style="font-size:16px;margin:20px 0 6px">Próximo passo</h2>${agenda}
<p style="font-size:12px;color:#6b6b6b;margin-top:18px">Você pode desistir da compra em até 7 dias corridos, com devolução integral (Código de Defesa do Consumidor, art. 49). Regras completas${base ? `: <a href="${esc(base)}/cancelamento">${esc(base.replace(/^https?:\/\//, ''))}/cancelamento</a>` : ' na página de cancelamento do site'}. O comprovante do pagamento é enviado também pelo Mercado Pago.</p>`;
    await enviar({ para, nomePara: p.nome, assunto: `Compra confirmada · ${config.nome || 'Soft Laser'}`, html: moldura(config, 'Compra confirmada', corpo) });
    await registrar('enviou confirmação de compra por e-mail', 'pedidosSite', id, { para });
  }

  // Vale-presente pago pelo site: o e-mail leva o código e o link do vale (para imprimir ou mandar pelo WhatsApp).
  async function valeSite(id, p) {
    const config = store.config();
    const v = p.valeId ? await store.obter('valesPresente', p.valeId) : null;
    if (!v || !emailOk(p.email)) return;
    const base = String(cfg.publicUrl || '').replace(/\/+$/, '');
    const cod = v.codigo.length === 8 ? `${v.codigo.slice(0, 4)}-${v.codigo.slice(4)}` : v.codigo;
    const corpo = `<p>Olá, ${esc(String(p.nome || '').split(' ')[0])}! Seu pagamento foi aprovado e o vale-presente está pronto.</p>
<table style="border-collapse:collapse;width:100%;font-size:14px">
<tr><td style="padding:6px 0;color:#6b6b6b">Para</td><td style="padding:6px 0;text-align:right"><b>${esc(v.para?.nome || '')}</b></td></tr>
<tr><td style="padding:6px 0;color:#6b6b6b">Valor</td><td style="padding:6px 0;text-align:right"><b>${brl(v.valor)}</b></td></tr>
<tr><td style="padding:6px 0;color:#6b6b6b">Código</td><td style="padding:6px 0;text-align:right;font-family:monospace;font-size:18px"><b>${esc(cod)}</b></td></tr>
<tr><td style="padding:6px 0;color:#6b6b6b">Validade</td><td style="padding:6px 0;text-align:right">${v.validade ? dataBR(v.validade) : 'sem prazo'}</td></tr>
</table>
${base ? `<p style="margin:18px 0"><a href="${esc(base)}/vale/${esc(v.token)}" style="display:inline-block;background:#101B39;color:#E7D3A0;padding:12px 18px;border-radius:6px;text-decoration:none">Ver e imprimir o vale</a></p>` : ''}
<p>Você pode imprimir o vale ou mandar o link para quem vai ganhar. Para usar, a pessoa fala com a clínica, informa o código e agenda: o valor vira crédito no cadastro dela.</p>
<p style="font-size:12px;color:#6b6b6b;margin-top:18px">Guarde o código: quem tiver o código pode usar o vale. Você pode desistir da compra em até 7 dias corridos, com devolução integral, se o vale ainda não tiver sido usado (Código de Defesa do Consumidor, art. 49).</p>`;
    await enviar({ para: p.email, nomePara: p.nome, assunto: `Seu vale-presente · ${config.nome || 'Soft Laser'}`, html: moldura(config, 'Vale-presente pronto', corpo) });
    await registrar('enviou o vale-presente por e-mail', 'pedidosSite', id, { para: p.email });
  }

  const recebido = (s) => s === 'pago' || s === 'validado';
  store.aoGravar(async ({ col, id, antigo, novo }) => {
    if (!novo || !antigo) return;
    const c = conf();
    if (!c.ativo) return;
    try {
      if (col === 'pedidosSite' && c.compra && novo.status === 'pago' && antigo.status !== 'pago') await compraSite(id, novo);
      if (col === 'pagamentos' && c.recibo && recebido(novo.status) && !recebido(antigo.status)) await recibo(id, novo);
      if ((col === 'vendas' || col === 'pacotes') && c.contrato && novo.contrato?.status === 'assinado' && antigo.contrato?.status !== 'assinado' && novo.contrato?.texto) await contrato(col, id, novo);
      if (col === 'pagamentos' && c.nota && novo.nf?.status === 'emitida' && antigo.nf?.status !== 'emitida') {
        await new Promise((r) => setTimeout(r, 3000)); // o XML entra no histórico logo depois
        await nota(id, novo, novo.nf);
      }
    } catch (e) {
      await registrar(`falhou ao enviar e-mail: ${String(e.message).slice(0, 200)}`, col, id, null);
    }
  });

  return { enviar, moldura, conf, emailOk };
}

export default async function rotasEmail(app, ctx) {
  const { db, cfg, store, segredos, email } = ctx;
  const soAdmin = async (req, reply) => {
    if (papelDoUsuario(req.usuario, store.config()) !== 'admin') return reply.code(403).send({ erro: 'Só a administração.', codigo: 'permissao' });
  };

  app.get('/api/admin/email', { preHandler: soAdmin }, async () => ({ ...email.conf(), senhaSmtp: await segredos.resumo('SMTP_SENHA'), servidor: email.conf().servidor || SMTP_PADRAO }));
  app.post('/api/admin/email', { preHandler: soAdmin }, async (req, reply) => {
    const b = req.body || {};
    if (b.senhaSmtp !== undefined) {
      const k = String(b.senhaSmtp || '');
      if (k.length > 200 || /[\r\n]/.test(k)) return reply.code(400).send({ erro: 'Senha da conta de envio inválida.' });
      await segredos.gravar('SMTP_SENHA', k, req.usuario);
    }
    for (const k of ['remetente', 'responderPara']) if (b[k] && !email.emailOk(b[k])) return reply.code(400).send({ erro: 'E-mail inválido.' });
    const servidor = String(b.servidor || '').trim().toLowerCase();
    if (servidor && !hostOk(servidor)) return reply.code(400).send({ erro: 'Servidor de e-mail inválido.' });
    const novo = {
      ativo: !!b.ativo, remetente: String(b.remetente || '').trim(), servidor: servidor && servidor !== SMTP_PADRAO ? servidor : '', nomeRemetente: String(b.nomeRemetente || '').trim().slice(0, 100),
      responderPara: String(b.responderPara || '').trim(), compra: !!b.compra, recibo: !!b.recibo, contrato: !!b.contrato, nota: !!b.nota, senha: !!b.senha,
    };
    await store.gravar('config', 'clinica', (a) => ({ ...(a || {}), email: novo }), { usuario: req.usuario, ip: req.ip, acao: 'configurou os e-mails' });
    return { ok: true };
  });
  app.post('/api/admin/email/teste', { preHandler: soAdmin, config: { rateLimit: { max: 5, timeWindow: '1 minute' } } }, async (req, reply) => {
    const para = String(req.body?.para || '').trim();
    try {
      await email.enviar({ para, assunto: 'Teste de e-mail do sistema', html: email.moldura(store.config(), 'Tudo certo!', '<p>Se você recebeu esta mensagem, os e-mails automáticos estão funcionando.</p>') });
      return { ok: true };
    } catch (e) { return reply.code(e.status || 502).send({ erro: e.message }); }
  });

  // ---------- esqueci minha senha (equipe) ----------
  // Resposta sempre igual, exista ou não o login (não revela quem tem acesso). O link vale 30 minutos e uma vez.
  const limite = { config: { rateLimit: { max: 5, timeWindow: '15 minutes' } } };
  app.get('/api/publico/senha/disponivel', async () => ({ ok: !!(email.conf().ativo && email.conf().senha && await segredos.ler('SMTP_SENHA')) }));
  app.post('/api/publico/senha/esqueci', limite, async (req) => {
    const resposta = { ok: true, msg: 'Se o login existir e tiver e-mail cadastrado na equipe, enviamos um link para criar uma senha nova. Ele vale 30 minutos.' };
    const c = email.conf();
    if (!c.ativo || !c.senha) return resposta;
    const login = String(req.body?.login || '').trim().toLowerCase().slice(0, 80);
    if (!login) return resposta;
    const { rows } = await db.query('select id, nome, membro_id, ativo from usuarios where lower(login) = $1', [login]);
    const u = rows[0];
    if (!u || !u.ativo) return resposta;
    const m = (store.config().profissionais || []).find((p) => p.id === u.membro_id && p.ativo !== false);
    if (!m || !email.emailOk(m.email)) return resposta;
    const tk = token(32);
    await db.query("delete from docs where col = '_senha' and data->>'userId' = $1", [u.id]);
    await db.query("insert into docs (col, id, data) values ('_senha', $1, $2::jsonb)", [sha256(tk).slice(0, 64), JSON.stringify({ userId: u.id, expira: Date.now() + 30 * 60e3 })]);
    const link = `${urlBase(req, cfg)}/entrar?redefinir=${tk}`;
    try {
      await email.enviar({ para: m.email, nomePara: u.nome, assunto: 'Criar uma senha nova', html: email.moldura(store.config(), 'Criar uma senha nova', `<p>Olá, ${esc(u.nome.split(' ')[0])}! Recebemos um pedido para criar uma senha nova no sistema da clínica.</p><p><a href="${esc(link)}" style="display:inline-block;background:#101B39;color:#E7D3A0;padding:12px 18px;border-radius:6px;text-decoration:none">Criar senha nova</a></p><p style="font-size:12px;color:#6b6b6b">O link vale 30 minutos. Se não foi você, ignore este e-mail: sua senha atual continua valendo.</p>`) });
      await store.registrar({ usuario: { id: u.id, nome: u.nome }, acao: 'pediu link para criar senha nova', ip: req.ip });
    } catch (e) { req.log.error(e); }
    return resposta;
  });
  app.post('/api/publico/senha/redefinir', limite, async (req, reply) => {
    const tk = String(req.body?.token || '');
    const nova = String(req.body?.nova || '');
    if (!/^[A-Za-z0-9_-]{30,80}$/.test(tk)) return reply.code(400).send({ erro: 'Link inválido ou vencido. Peça outro.' });
    const id = sha256(tk).slice(0, 64);
    const { rows } = await db.query("select data from docs where col = '_senha' and id = $1", [id]);
    const d = rows[0]?.data;
    if (!d || d.expira < Date.now()) return reply.code(400).send({ erro: 'Link inválido ou vencido. Peça outro.' });
    const fraca = senhaFraca(nova);
    if (fraca) return reply.code(400).send({ erro: fraca });
    const apagou = await db.query("delete from docs where col = '_senha' and id = $1 returning id", [id]);
    if (!apagou.rows.length) return reply.code(400).send({ erro: 'Link inválido ou vencido. Peça outro.' });
    await db.query('update usuarios set senha_hash = $1, trocar_senha = false, falhas = 0, bloqueado_ate = null where id = $2', [await gerarHash(nova), d.userId]);
    await db.query('delete from sessoes where usuario_id = $1', [d.userId]); // sai de todos os aparelhos
    await store.registrar({ usuario: { id: d.userId, nome: 'Equipe' }, acao: 'criou senha nova pelo link do e-mail', ip: req.ip });
    return { ok: true };
  });
}
