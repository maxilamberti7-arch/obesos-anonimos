// Reglas del reto. Lo usan la app (navegador) y los scripts de avisos (Node).
export const TZ = 'America/Argentina/Buenos_Aires';

export function todayAR(d = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d); // YYYY-MM-DD
}
export function hourAR(d = new Date()) {
  return Number(new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', hour12: false }).format(d)) % 24;
}
export function addDays(iso, n) {
  const d = new Date(iso + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export function monthOf(iso) { return iso.slice(0, 7); }
export function daysInMonth(ym) {
  const [y, m] = ym.split('-').map(Number);
  const n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: n }, (_, i) => `${ym}-${String(i + 1).padStart(2, '0')}`);
}
export function addMonths(ym, n) {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
export function monthName(ym) { const [y, m] = ym.split('-').map(Number); return `${MESES[m - 1]} ${y}`; }
export function money(n) { return '$' + Math.round(n).toLocaleString('es-AR'); }

// Primer día en que a un miembro le corre la obligación: el día siguiente a sumarse,
// o la fecha de inicio del reto si es posterior.
export function firstDay(settings, member) {
  const afterJoin = addDays(member.joined_on, 1);
  return afterJoin > settings.start_date ? afterJoin : settings.start_date;
}

/**
 * Calcula el estado de cada miembro.
 * Estados por día: ok (cumplió) · leave (licencia aprobada) · miss (castigo) · pending (hoy, todavía a tiempo)
 */
export function buildStatus(data, today = todayAR()) {
  const { settings, members, checkins, leaves, payments } = data;
  const fine = settings.fine_amount;
  const ckByMember = new Map();
  for (const c of checkins) {
    if (!ckByMember.has(c.member_id)) ckByMember.set(c.member_id, new Map());
    ckByMember.get(c.member_id).set(c.day, c);
  }
  const result = [];
  for (const m of members) {
    const cks = ckByMember.get(m.id) || new Map();
    const myLeaves = leaves.filter(l => l.member_id === m.id && l.status === 'approved');
    const onLeave = day => myLeaves.some(l => l.from_day <= day && day <= l.to_day);
    // Si se sumó con el reto ya empezado y cumplió ese mismo día, ese día le cuenta (sin obligación si no lo hizo).
    const start = m.joined_on >= settings.start_date && cks.has(m.joined_on) ? m.joined_on : firstDay(settings, m);
    const end = m.left_on && m.left_on <= today ? addDays(m.left_on, -1) : today;
    const days = {}; const byMonth = {};
    let ok = 0, miss = 0, leave = 0, streak = 0, best = 0;
    for (let d = start; d <= end; d = addDays(d, 1)) {
      let st;
      if (cks.has(d)) st = 'ok';
      else if (onLeave(d)) st = 'leave';
      else if (d === today) st = 'pending';
      else st = 'miss';
      days[d] = st;
      const mo = (byMonth[monthOf(d)] ||= { ok: 0, miss: 0, leave: 0, fines: 0, paid: 0 });
      if (st === 'ok') { ok++; mo.ok++; streak++; best = Math.max(best, streak); }
      else if (st === 'leave') { leave++; mo.leave++; }           // no corta ni suma racha
      else if (st === 'miss') { miss++; mo.miss++; mo.fines += fine; streak = 0; }
    }
    // Cumplimientos anteriores al inicio (calentamiento) se muestran pero no cuentan.
    for (const [d] of cks) if (!(d in days)) days[d] = 'ok';
    let paid = 0;
    for (const p of payments) if (p.member_id === m.id) {
      paid += p.amount;
      (byMonth[monthOf(p.month)] ||= { ok: 0, miss: 0, leave: 0, fines: 0, paid: 0 }).paid += p.amount;
    }
    const fines = miss * fine;
    const total = ok + miss;
    result.push({
      member: m, days, byMonth, ok, miss, leave, streak, best, fines, paid,
      debt: fines - paid, pct: total ? Math.round((ok / total) * 100) : null,
      today: days[today] || (today < start ? 'notyet' : 'out'), start,
    });
  }
  return result;
}

export function leaveTally(leave, data) {
  const voters = data.members.filter(m => m.active && m.id !== leave.member_id);
  const votes = data.leave_votes.filter(v => v.leave_id === leave.id && voters.some(m => m.id === v.member_id));
  const yes = votes.filter(v => v.approve).length;
  const no = votes.length - yes;
  return { voters: voters.length, yes, no, needed: Math.floor(voters.length / 2) + 1, votes };
}

export function monthSummaryText(data, ym, today = todayAR()) {
  const st = buildStatus(data, today).filter(s => s.member.active || s.byMonth[ym]);
  const s = data.settings;
  const lines = [`💪 *${s.group_name}* · resumen de ${monthName(ym)}`, ''];
  let pot = 0;
  for (const r of st.sort((a, b) => (b.byMonth[ym]?.fines || 0) - (a.byMonth[ym]?.fines || 0))) {
    const mo = r.byMonth[ym] || { ok: 0, miss: 0, leave: 0, fines: 0, paid: 0 };
    const due = mo.fines - mo.paid; pot += mo.fines;
    const tag = mo.fines === 0 ? '✅ sin faltas' : `❌ ${mo.miss} falta${mo.miss === 1 ? '' : 's'}, castigo ${money(mo.fines)}` + (mo.paid ? (due <= 0 ? ' (pagado)' : ` (debe ${money(due)})`) : '');
    lines.push(`• ${r.member.name}: ${mo.ok} días cumplidos · ${tag}`);
  }
  lines.push('', `Pozo del mes: ${money(pot)}`);
  if (s.pay_alias || s.pay_cbu) {
    lines.push('', 'Transferir a:');
    if (s.pay_holder) lines.push(`Titular: ${s.pay_holder}`);
    if (s.pay_alias) lines.push(`Alias: ${s.pay_alias}`);
    if (s.pay_cbu) lines.push(`CBU/CVU: ${s.pay_cbu}`);
    if (s.pay_bank) lines.push(`Banco: ${s.pay_bank}`);
  }
  return lines.join('\n');
}

// ---------------------------------------------------------------- "Las flexiones del mes"
export function minutesAR(ts) {
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date(ts));
  return (Number(p.find(x => x.type === 'hour').value) % 24) * 60 + Number(p.find(x => x.type === 'minute').value);
}
export function hhmm(mins) {
  const m = Math.floor(mins);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}
/** Premios y números de un mes. Cada premio es { winner, podium } o null si nadie califica. */
export function monthAwards(data, ym, today = todayAR()) {
  const days = daysInMonth(ym);
  const rows = buildStatus(data, today).map(s => {
    const mo = s.byMonth[ym] || { ok: 0, miss: 0, leave: 0, fines: 0, paid: 0 };
    let streak = 0, best = 0;
    for (const d of days) { const x = s.days[d]; if (x === 'ok') best = Math.max(best, ++streak); else if (x === 'miss') streak = 0; }
    const mins = data.checkins.filter(c => c.member_id === s.member.id && monthOf(c.day) === ym && !c.manual && c.created_at).map(c => minutesAR(c.created_at));
    const total = mo.ok + mo.miss;
    return { member: s.member, ...mo, best, pct: total ? Math.round((mo.ok / total) * 100) : null, n: mins.length,
      avg: mins.length ? mins.reduce((a, b) => a + b, 0) / mins.length : null, late: mins.filter(m => m >= 23 * 60).length,
      given: data.stars.filter(x => x.member_id === s.member.id && monthOf(data.checkins.find(c => c.id === x.checkin_id)?.day || '') === ym).length };
  }).filter(r => r.ok + r.miss + r.leave > 0);
  const rank = (list, cmp) => { const l = [...list].sort(cmp); return l.length ? { winner: l[0], podium: l.slice(1, 3) } : null; };
  const minN = Math.min(3, Math.max(0, ...rows.map(r => r.n)));
  const starCount = id => data.stars.filter(s => s.checkin_id === id).length;
  const videos = data.checkins.filter(c => monthOf(c.day) === ym && starCount(c.id) > 0)
    .map(c => ({ checkin: c, member: data.members.find(m => m.id === c.member_id), stars: starCount(c.id) }))
    .sort((a, b) => b.stars - a.stars || (a.checkin.day < b.checkin.day ? -1 : 1)).slice(0, 3);
  const ok = rows.reduce((a, r) => a + r.ok, 0), miss = rows.reduce((a, r) => a + r.miss, 0);
  return {
    ym, rows, partial: ym === monthOf(today), videos,
    totals: { reps: ok * data.settings.daily_reps, days: ok, miss, pot: rows.reduce((a, r) => a + r.fines, 0), pct: ok + miss ? Math.round((ok / (ok + miss)) * 100) : null },
    giga: rank(rows.filter(r => r.pct != null), (a, b) => b.pct - a.pct || b.best - a.best || (a.avg ?? 9999) - (b.avg ?? 9999)),
    moroso: rank(rows.filter(r => r.miss > 0), (a, b) => b.miss - a.miss),
    early: rank(rows.filter(r => r.n >= Math.max(1, minN)), (a, b) => a.avg - b.avg),
    late: rank(rows.filter(r => r.late > 0), (a, b) => b.late - a.late || b.avg - a.avg),
    leave: rank(rows.filter(r => r.leave > 0), (a, b) => b.leave - a.leave),
    zorro: rank(rows.filter(r => r.given > 0), (a, b) => b.given - a.given),
  };
}
