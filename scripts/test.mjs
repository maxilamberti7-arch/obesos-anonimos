// Pruebas de las reglas de multas. Correr con: npm test
import assert from 'node:assert/strict';
import { buildStatus, leaveTally, firstDay, addDays, daysInMonth, addMonths, monthSummaryText, monthAwards, minutesAR, hhmm } from '../logic.js';

const settings = { group_name: 'Test', daily_reps: 20, fine_amount: 2000, start_date: '2027-01-01', pay_alias: 'a.b.c', pay_holder: '', pay_cbu: '', pay_bank: '' };
const M = (id, joined, extra = {}) => ({ id, name: id, active: true, joined_on: joined, left_on: null, ...extra });
const ck = (m, day) => ({ id: m + day, member_id: m, day, video_path: 'x' });
const base = { settings, members: [M('a', '2026-12-29'), M('b', '2026-12-29'), M('c', '2027-01-05')], checkins: [], stars: [], leaves: [], leave_votes: [], payments: [] };

assert.equal(addDays('2027-02-28', 1), '2027-03-01');
assert.equal(daysInMonth('2027-02').length, 28);
assert.equal(addMonths('2027-01', -1), '2026-12');
assert.equal(firstDay(settings, base.members[0]), '2027-01-01');
assert.equal(firstDay(settings, base.members[2]), '2027-01-06'); // el que se suma tarde arranca al día siguiente

// Antes del inicio no hay multas
let st = buildStatus(base, '2026-12-30');
assert.equal(st[0].miss, 0); assert.equal(st[0].today, 'notyet');

// Día 5: a cumplió 1,2,4 · faltó el 3 · hoy (5) pendiente no es multa todavía
let d = { ...base, checkins: [ck('a', '2027-01-01'), ck('a', '2027-01-02'), ck('a', '2027-01-04')] };
st = buildStatus(d, '2027-01-05');
assert.deepEqual([st[0].ok, st[0].miss, st[0].fines, st[0].today, st[0].streak], [3, 1, 2000, 'pending', 1]);
assert.deepEqual([st[1].miss, st[1].fines], [4, 8000]);
assert.equal(st[2].miss, 0);

// El que se suma con el reto empezado: si cumple el mismo día le cuenta; si no, no hay castigo por ese día
st = buildStatus({ ...base, checkins: [ck('c', '2027-01-05')] }, '2027-01-05');
assert.deepEqual([st[2].ok, st[2].streak, st[2].miss, st[2].today], [1, 1, 0, 'ok']);
st = buildStatus(base, '2027-01-06');
assert.deepEqual([st[2].ok, st[2].miss, st[2].today], [0, 0, 'pending']);

// Al día siguiente el pendiente se convierte en multa y corta la racha
st = buildStatus(d, '2027-01-06');
assert.deepEqual([st[0].miss, st[0].streak, st[0].best], [2, 0, 2]);

// Licencia aprobada: no multa y no corta racha. Pendiente o rechazada: multa.
d = { ...base, checkins: [ck('a', '2027-01-01'), ck('a', '2027-01-04')],
  leaves: [{ id: 'l', member_id: 'a', from_day: '2027-01-02', to_day: '2027-01-03', status: 'approved' },
           { id: 'l2', member_id: 'b', from_day: '2027-01-01', to_day: '2027-01-03', status: 'pending' }] };
st = buildStatus(d, '2027-01-05');
assert.deepEqual([st[0].ok, st[0].leave, st[0].miss, st[0].streak], [2, 2, 0, 2]);
assert.equal(st[1].miss, 4);

// Pagos y deuda por mes
d = { ...base, payments: [{ member_id: 'b', month: '2027-01-01', amount: 6000 }] };
st = buildStatus(d, '2027-02-02');
assert.deepEqual([st[1].byMonth['2027-01'].fines, st[1].byMonth['2027-01'].paid, st[1].byMonth['2027-02'].fines, st[1].debt], [62000, 6000, 2000, 58000]);

// Baja: deja de sumar desde el día de la baja
d = { ...base, members: [M('a', '2026-12-29', { active: false, left_on: '2027-01-04' })] };
st = buildStatus(d, '2027-01-10');
assert.equal(st[0].miss, 3);

// Mayoría del resto: con 5 miembros (4 votantes) hacen falta 3
const five = { members: ['a', 'b', 'c', 'd', 'e'].map(x => M(x, '2026-12-29')), leave_votes: [{ leave_id: 'l', member_id: 'b', approve: true }, { leave_id: 'l', member_id: 'c', approve: false }] };
assert.deepEqual((({ voters, yes, no, needed }) => [voters, yes, no, needed])(leaveTally({ id: 'l', member_id: 'a' }, five)), [4, 1, 1, 3]);

assert.match(monthSummaryText({ ...base, checkins: [ck('a', '2027-01-01')] }, '2027-01', '2027-01-03'), /Alias: a\.b\.c/);
// Las flexiones del mes
assert.equal(minutesAR('2027-01-02T02:30:00Z'), 23 * 60 + 30); assert.equal(hhmm(7 * 60 + 5.7), '07:05');
const at = (m, day, hh) => ({ id: m + day, member_id: m, day, video_path: 'x', manual: false, created_at: `${day}T${hh}:00-03:00` });
const jan = { ...base, members: [M('a', '2026-12-29'), M('b', '2026-12-29')],
  checkins: [at('a', '2027-01-01', '07:00'), at('a', '2027-01-02', '07:30'), at('a', '2027-01-03', '06:30'), at('b', '2027-01-01', '23:40'), at('b', '2027-01-03', '23:10')],
  stars: [{ checkin_id: 'b2027-01-03', member_id: 'a' }] };
const aw = monthAwards(jan, '2027-01', '2027-01-04');
assert.deepEqual([aw.giga.winner.member.id, aw.giga.winner.pct, aw.giga.winner.best], ['a', 100, 3]);
assert.deepEqual([aw.moroso.winner.member.id, aw.moroso.winner.miss], ['b', 1]);
assert.equal(aw.early.winner.member.id, 'a'); assert.equal(hhmm(aw.early.winner.avg), '07:00');
assert.deepEqual([aw.late.winner.member.id, aw.late.winner.late], ['b', 2]);
assert.equal(aw.leave, null); assert.deepEqual([aw.zorro.winner.member.id, aw.zorro.winner.given], ['a', 1]); assert.equal(aw.videos[0].member.id, 'b');
assert.deepEqual([aw.totals.reps, aw.totals.pot, aw.totals.pct, aw.partial], [100, 2000, 83, true]);
const { FRASES, fraseDelDia } = await import('./frases.mjs');
assert.equal(FRASES.length, 30); assert.equal(new Set(FRASES).size, 30); assert.notEqual(fraseDelDia('2027-01-01'), fraseDelDia('2027-01-02'));
console.log('✓ Todas las pruebas de reglas pasaron');
