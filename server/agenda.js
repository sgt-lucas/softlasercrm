// Cálculo de horários livres da agenda, igual ao da tela Agenda do CRM:
// horário da clínica (ou próprio da profissional), pausas, bloqueios e sessões já marcadas.

export const HORARIO_PADRAO = {
  0: { aberto: false, ini: '08:00', fim: '12:00' },
  1: { aberto: true, ini: '08:00', fim: '20:00' },
  2: { aberto: true, ini: '08:00', fim: '20:00' },
  3: { aberto: true, ini: '08:00', fim: '20:00' },
  4: { aberto: true, ini: '08:00', fim: '20:00' },
  5: { aberto: true, ini: '08:00', fim: '20:00' },
  6: { aberto: true, ini: '08:00', fim: '14:00' },
};
const HORARIO_VAZIO = { pausaIni: '', pausaFim: '' };
// Situações que ocupam o horário (cancelado e faltou liberam).
export const OCUPA = (s) => s !== 'cancelado' && s !== 'faltou';
export const ABERTO = (s) => ['agendado', 'confirmado', 'compareceu', 'andamento'].includes(s);

export const toMin = (h) => { const [a, b] = String(h || '0:0').split(':').map(Number); return (a || 0) * 60 + (b || 0); };
export const fromMin = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
export const diaSemana = (ymd) => new Date(`${ymd}T12:00:00Z`).getUTCDay();
export const somarDias = (ymd, n) => { const d = new Date(`${ymd}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

// Data e minuto de agora em Brasília.
export function agoraLocal() {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date()).map((x) => [x.type, x.value]));
  return { data: `${p.year}-${p.month}-${p.day}`, min: Number(p.hour) * 60 + Number(p.minute) };
}

export function horariosClinica(config) {
  const h = config.horarios || {};
  const o = {};
  for (let i = 0; i < 7; i++) o[i] = { ...HORARIO_PADRAO[i], ...(h[i] || {}) };
  return o;
}

export const profsAgenda = (config) => (config.profissionais || [])
  .filter((p) => ['aplicadora', 'agenda'].includes(p.funcao || 'aplicadora') && p.ativo !== false);

export function intervalos(config, data, profId) {
  const dw = diaSemana(data);
  const m = profId ? (config.profissionais || []).find((p) => p.id === profId) : null;
  const src = m?.horarioProprio && m.horarios ? m.horarios : horariosClinica(config);
  const h = { ...HORARIO_PADRAO[dw], ...HORARIO_VAZIO, ...(src[dw] || {}) };
  if (!h.aberto) return [];
  const a = toMin(h.ini); const z = toMin(h.fim);
  if (z <= a) return [];
  const pa = h.pausaIni ? toMin(h.pausaIni) : 0; const pz = h.pausaFim ? toMin(h.pausaFim) : 0;
  return pa > a && pz < z && pz > pa ? [[a, pa], [pz, z]] : [[a, z]];
}

export function bloqueiosDoDia(bloqueios, data, profId) {
  return bloqueios.filter((b) => (b.semanal
    ? (b.data <= data && (!b.dataFim || b.dataFim >= data) && diaSemana(b.data) === diaSemana(data))
    : (b.data <= data && (b.dataFim || b.data) >= data))
    && (!b.profissionalId || b.profissionalId === profId));
}
const faixaBloqueio = (b) => (b.diaInteiro ? [0, 24 * 60] : [toMin(b.horaIni), toMin(b.horaFim)]);

// Horários livres de um dia para uma sessão de `dur` minutos.
// Devolve [{hora, profissionalId, salaId}], um por horário (a primeira profissional e sala livres).
export function livresNoDia({ config, agendamentos, bloqueios, data, dur, passo = 30, minimo = null }) {
  const profs = profsAgenda(config);
  const salas = config.salas || [];
  const doDia = agendamentos.filter((a) => a.data === data && OCUPA(a.status));
  const faixa = (a) => [toMin(a.hora), toMin(a.hora) + (Number(a.duracao) || 30)];
  const cruza = ([x, y], s, e) => x < e && y > s;
  const porHora = new Map();
  for (const p of profs) {
    const ocupado = doDia.filter((a) => a.profissionalId === p.id).map(faixa);
    bloqueiosDoDia(bloqueios, data, p.id).forEach((b) => ocupado.push(faixaBloqueio(b)));
    for (const [a, z] of intervalos(config, data, p.id)) {
      for (let m = Math.ceil(a / passo) * passo; m + dur <= z; m += passo) {
        if (minimo != null && m < minimo) continue;
        if (porHora.has(m)) continue;
        if (ocupado.some((f) => cruza(f, m, m + dur))) continue;
        let salaId = '';
        if (salas.length) {
          const s = salas.find((sl) => !doDia.some((o) => o.salaId === sl.id && cruza(faixa(o), m, m + dur)));
          if (!s) continue;
          salaId = s.id;
        }
        porHora.set(m, { hora: fromMin(m), profissionalId: p.id, salaId });
      }
    }
  }
  return [...porHora.entries()].sort((x, y) => x[0] - y[0]).map(([, v]) => v);
}
