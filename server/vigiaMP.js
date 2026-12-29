// Vigia a conferência automática do Mercado Pago (parcelas e pedidos do site). Quando ela falha em duas rodadas
// seguidas, guarda a situação (o Painel mostra) e avisa a administração e a gerência; quando volta, avisa também.
import { ErroMP } from './mercadopago.js';

const REAVISAR_MS = 6 * 3600e3;
const QUEM = { papeis: ['admin', 'gerente'] };
const SISTEMA = { id: null, nome: 'Mercado Pago' };
const TEXTOS = {
  credencial: 'O Mercado Pago recusou a credencial (Access Token). A administração precisa conferir em Configurações → Integrações (o aviso some até 10 minutos depois de arrumar).',
  fora: 'O Mercado Pago não está respondendo. O sistema continua tentando sozinho.',
  registro: 'O Mercado Pago respondeu, mas o sistema não conseguiu registrar um pagamento.',
};
const motivoDe = (e) => (!(e instanceof ErroMP) ? 'registro' : [401, 403].includes(e.status) ? 'credencial' : 'fora');

export function criarVigiaMP({ db, store, segredos, avisos }) {
  const rodadas = {}; // rodada -> Map(item que falhou -> desde quando falha sem parar)

  async function falhou(motivo, desde) {
    const agora = new Date().toISOString();
    let avisar = false;
    await store.gravar('monitor', 'mercadopago', (a) => {
      avisar = !a?.falhando || Date.now() - new Date(a.avisadoEm) > REAVISAR_MS;
      return { falhando: true, desde: a?.falhando ? a.desde : desde, motivo, texto: TEXTOS[motivo], avisadoEm: avisar ? agora : a.avisadoEm };
    }, { usuario: SISTEMA, semHistorico: true });
    if (!avisar) return;
    await store.registrar({ usuario: SISTEMA, acao: `conferência automática falhando: ${TEXTOS[motivo]}` });
    await avisos.notificar(QUEM, { titulo: 'Mercado Pago: pagamentos sem conferência', corpo: `${TEXTOS[motivo]} Um pagamento pode não aparecer como pago: confira no Mercado Pago antes de cobrar.`, url: '/sistema#painel', tag: 'mp_conferencia' });
  }

  async function normalizou() {
    if (!(await store.obter('monitor', 'mercadopago'))?.falhando) return;
    let mudou = false;
    await store.gravar('monitor', 'mercadopago', (a) => { mudou = !!a?.falhando; return { ...a, falhando: false, ate: new Date().toISOString() }; }, { usuario: SISTEMA, semHistorico: true });
    if (!mudou || !(await segredos.ler('mp_token'))) return; // desligado pela administração: não "voltou"
    await store.registrar({ usuario: SISTEMA, acao: 'conferência automática voltou ao normal' });
    const { rows } = await db.query("select count(*)::int as n from docs where col = 'pedidosSite' and data->>'status' = 'expirado' and data->>'semConferencia' = 'true'");
    const n = rows[0].n;
    await avisos.notificar(QUEM, n
      ? { titulo: `Confira ${n} ${n === 1 ? 'pedido' : 'pedidos'} do site`, corpo: `A conferência do Mercado Pago falhou e ${n === 1 ? 'um pedido venceu' : `${n} pedidos venceram`} sem o sistema saber se foi pago. Veja no Painel.`, url: '/sistema#painel', tag: 'mp_conferencia' }
      : { titulo: 'Mercado Pago voltou ao normal', corpo: 'A conferência automática dos pagamentos voltou a funcionar.', url: '/sistema#painel', tag: 'mp_conferencia' });
  }

  return {
    // Chamado no fim de cada rodada ('parcelas' ou 'site') com o que falhou nela: Map(item -> erro). Nunca lança erro.
    async fimDaRodada(rodada, falhas) {
      const antes = rodadas[rodada];
      const agora = new Date().toISOString();
      const atual = rodadas[rodada] = new Map([...falhas.keys()].map((id) => [id, antes?.get(id) || agora]));
      if (falhas.size) console.error(`conferência do Mercado Pago (${rodada}): ${falhas.size} com falha:`, [...falhas.values()][0]?.message);
      try {
        // Só conta o que falhou duas vezes seguidas: um tropeço da internet se resolve na rodada seguinte.
        const item = [...falhas.keys()].find((id) => antes?.has(id));
        if (item !== undefined) await falhou(motivoDe(falhas.get(item)), atual.get(item));
        // A rodada das parcelas sempre consulta o Mercado Pago; a do site pode não ter pedido nenhum e não prova que voltou.
        else if (rodadas.parcelas?.size === 0 && !rodadas.site?.size) await normalizou();
      } catch (e) { console.error('vigia do Mercado Pago', e?.message || e); }
    },
  };
}
