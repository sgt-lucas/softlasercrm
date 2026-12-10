// Site ao vivo: quem está navegando agora e em que passo da compra está.
// Privacidade (LGPD) por construção:
//  - fica SÓ na memória do servidor (nada vai ao banco) e some 30 min depois da última ação;
//  - sem IP, sem cookie, sem nome: a visita é um código aleatório criado na aba (sessionStorage "sl_vivo"),
//    diferente do código do carrinho, para não dar para ligar a navegação ao contato de ninguém;
//  - o servidor só aceita passos, seções, origens e aparelhos de listas fixas, e itens que existem no catálogo
//    (o nome mostrado vem do catálogo, nunca do texto mandado pelo navegador);
//  - só quem tem Relatórios ou Comercial (e a administração) recebe e vê.
import { papelDoUsuario, pode } from './permissions.js';

export const PASSOS = ['entrou', 'secao', 'add', 'rm', 'carrinho', 'dados', 'horario', 'revisao', 'confirmar', 'ajuda', 'whatsapp', 'pagamento', 'pedido', 'saiu'];
export const SECOES = ['pacotes', 'promocoes', 'areas', 'como', 'duvidas', 'contato', 'cliente'];
export const PAGINAS = ['inicio', 'conteudo', 'legal', 'pedido', 'outra'];
export const STATUS_PEDIDO = ['pago', 'aguardando', 'expirado'];
export const APARELHOS = ['celular', 'tablet', 'computador'];
const ORIGENS = ['instagram', 'facebook', 'google', 'google_ads', 'direto', 'outros'];

export const MAX_VISITAS = 200;
export const MAX_PASSOS = 40;
export const PARADO_MS = 30 * 60e3; // some da memória
const ID_OK = /^[a-f0-9]{24,40}$/;

export function podeVer(usuario, config) {
  const papel = papelDoUsuario(usuario, config);
  return papel === 'admin' || ['relatorios', 'comercial'].some((m) => pode(papel, m, config));
}

export function criarSiteAoVivo({ store, combos = async () => [], agora = () => Date.now() }) {
  const visitas = new Map(); // código da aba -> visita
  let seq = 0;

  // O código da aba nunca sai daqui: o CRM recebe um número curto da visita (só desta execução do servidor).
  const publica = (v) => ({ n: v.n, inicio: v.inicio, ultimo: v.ultimo, origem: v.origem, aparelho: v.aparelho, saiu: v.saiu, passos: v.passos });

  async function nomeItem(item) {
    const m = /^(area|pacote|combo):([\w-]{1,60})$/.exec(String(item || ''));
    if (!m) return null;
    if (m[1] === 'combo') {
      const cb = (await combos().catch(() => [])).find((x) => String(x.id) === m[2]);
      return cb ? String(cb.nome || 'Pacote promocional').slice(0, 120) : null;
    }
    const cfg = store.config();
    const lista = m[1] === 'area' ? cfg.areas : cfg.pacotesModelo;
    const achado = (lista || []).find((x) => String(x.id) === m[2]);
    return achado ? String(achado.nome || '').slice(0, 120) : null;
  }

  // Confere e monta o passo; devolve null se algo não está nas listas.
  async function montarPasso(b) {
    const p = b.passo;
    if (!PASSOS.includes(p)) return null;
    const passo = { p, em: agora() };
    if (p === 'entrou') { if (!PAGINAS.includes(b.item)) return null; passo.item = b.item; }
    else if (p === 'secao') { if (!SECOES.includes(b.item)) return null; passo.item = b.item; }
    else if (p === 'add' || p === 'rm') { const nome = await nomeItem(b.item); if (!nome) return null; passo.item = nome; }
    else if (p === 'pedido') { if (!STATUS_PEDIDO.includes(b.item)) return null; passo.item = b.item; }
    return passo;
  }

  function enviar(evento, dados) {
    for (const a of store.assinantes) {
      try { if (podeVer(a.usuario, store.config())) a.enviar(evento, dados); } catch { /* ligação fechada */ }
    }
  }

  function limpar() {
    const t = agora();
    for (const [k, v] of visitas) {
      if (t - v.ultimo > PARADO_MS) { visitas.delete(k); enviar('siteVivo', { tipo: 'fim', n: v.n }); }
    }
  }

  async function registrar(b) {
    if (!b || typeof b !== 'object' || !ID_OK.test(String(b.v || ''))) return false;
    const passo = await montarPasso(b);
    if (!passo) return false;
    let v = visitas.get(b.v);
    if (!v) {
      if (passo.p === 'saiu') return true; // saída de visita que já sumiu: nada a mostrar
      if (visitas.size >= MAX_VISITAS) {
        let velha = null;
        for (const x of visitas.values()) if (!velha || x.ultimo < velha.ultimo) velha = x;
        for (const [k, x] of visitas) if (x === velha) { visitas.delete(k); enviar('siteVivo', { tipo: 'fim', n: x.n }); break; }
      }
      seq += 1;
      v = {
        n: seq, inicio: passo.em, ultimo: passo.em, passos: [],
        origem: ORIGENS.includes(b.origem) ? b.origem : 'outros',
        aparelho: APARELHOS.includes(b.aparelho) ? b.aparelho : 'computador',
        saiu: false,
      };
      visitas.set(b.v, v);
    }
    v.ultimo = passo.em;
    v.saiu = passo.p === 'saiu';
    const ant = v.passos[v.passos.length - 1];
    // Mesma seção vista de novo em seguida não repete.
    if (!(ant && ant.p === passo.p && ant.item === passo.item && ['secao', 'carrinho', 'saiu', 'entrou'].includes(passo.p))) {
      v.passos.push(passo);
      if (v.passos.length > MAX_PASSOS) v.passos.splice(0, v.passos.length - MAX_PASSOS);
    }
    enviar('siteVivo', { tipo: 'visita', visita: publica(v) });
    return true;
  }

  const t = setInterval(limpar, 60e3);
  t.unref?.();

  return {
    registrar,
    limpar,
    lista: () => { limpar(); return [...visitas.values()].sort((a, b) => b.ultimo - a.ultimo).map(publica); },
    tamanho: () => visitas.size,
    parar: () => clearInterval(t),
  };
}
