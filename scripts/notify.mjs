// Manda los avisos push. Uso: node scripts/notify.mjs [manana|tarde|ultima|mensual|test]
import webpush from 'web-push';
import { sb, all, loadData } from './db.mjs';
import { fraseDelDia } from './frases.mjs';
import { buildStatus, todayAR, hourAR, addDays, addMonths, monthOf, monthName, money } from '../logic.js';

const BY_CRON = { '0 12 * * *': 'manana', '0 23 * * *': 'tarde', '0 2 * * *': 'ultima', '0 13 1 * *': 'mensual' };
const mode = process.argv[2] || BY_CRON[process.env.SCHEDULE] || 'test';

const { VAPID_PUBLIC, VAPID_PRIVATE, VAPID_SUBJECT } = process.env;
if (!VAPID_PUBLIC || !VAPID_PRIVATE) { console.log('Todavía faltan los secrets VAPID_PUBLIC / VAPID_PRIVATE: no se manda nada.'); process.exit(0); }
webpush.setVapidDetails(VAPID_SUBJECT || 'mailto:reto@example.com', VAPID_PUBLIC, VAPID_PRIVATE);

const data = await loadData();
const subs = await all('push_subs');
const today = todayAR(), hour = hourAR();
const status = buildStatus(data, today).filter(s => s.member.active);
const s = data.settings;
const messages = new Map(); // member_id -> {title, body}

// Si GitHub demora la corrida y ya no tiene sentido, no se manda nada.
const late = (mode === 'ultima' && hour < 21) || (mode === 'tarde' && (hour < 18 || hour > 22)) || (mode === 'manana' && hour > 15);

if (mode === 'test') {
  for (const st of status) messages.set(st.member.id, { title: '🔔 Obesos Anónimos · prueba', body: `Hola ${st.member.name}, los avisos del reto funcionan.` });
} else if (mode === 'mensual') {
  const ym = addMonths(monthOf(today), -1);
  for (const st of status) {
    const mo = st.byMonth[ym] || { miss: 0, fines: 0, paid: 0 };
    const due = mo.fines - mo.paid;
    const where = s.pay_alias ? ` Transferí al alias ${s.pay_alias}.` : ' Mirá los datos de la cuenta en la app.';
    messages.set(st.member.id, {
      title: `💸 Cierre de ${monthName(ym)}`,
      body: '🎬 Salieron Las flexiones del mes. ' + (due > 0 ? `Tuviste ${mo.miss} falta${mo.miss === 1 ? '' : 's'}: debés ${money(due)}.${where}` : `¡Mes perfecto! No debés nada de ${monthName(ym)}.`),
    });
  }
} else if (!late) {
  const yday = addDays(today, -1);
  const missed = status.filter(x => x.days[yday] === 'miss').map(x => x.member.name);
  const did = status.filter(x => x.days[yday] === 'ok').length;
  for (const st of status) {
    if (st.today !== 'pending') continue;
    const toVote = data.leaves.filter(l => l.status === 'pending' && l.member_id !== st.member.id
      && !data.leave_votes.some(v => v.leave_id === l.id && v.member_id === st.member.id)).length;
    const vote = toVote ? ` Tenés ${toVote} licencia${toVote > 1 ? 's' : ''} para votar.` : '';
    if (mode === 'manana') {
      const recap = did + missed.length === 0 ? '' : missed.length ? ` Castigo para ${missed.join(', ')}: +${money(s.fine_amount)}${missed.length > 1 ? ' c/u' : ''}.` : ' Ayer cumplieron todos.';
      messages.set(st.member.id, { title: `💪 Gordito, hoy tocan ${s.daily_reps}`, body: `"${fraseDelDia(today)}" — El Zorro. ${st.streak ? `Llevás ${st.streak} días seguidos.` : 'Arrancá la racha hoy.'}${recap}${vote}` });
    } else if (mode === 'tarde') {
      messages.set(st.member.id, { title: 'Che, máster, ¿seguís sin hacer las flexiones?', body: `Te quedan unas horas, gordito. Si no, castigo: ${money(s.fine_amount)}.${vote}` });
    } else {
      messages.set(st.member.id, { title: '🚨 Última hora', body: `A medianoche se cierra el día y te cae el castigo: ${money(s.fine_amount)}.` });
    }
  }
}

let sent = 0, gone = 0;
for (const sub of subs) {
  const msg = messages.get(sub.member_id);
  if (!msg) continue;
  try {
    await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, JSON.stringify({ ...msg, tag: mode }), { TTL: 3600 });
    sent++;
  } catch (e) {
    if (e.statusCode === 404 || e.statusCode === 410) { await sb.from('push_subs').delete().eq('endpoint', sub.endpoint); gone++; }
    else console.error('Error enviando aviso:', e.statusCode || e.message);
  }
}
console.log(`Modo ${mode}${late ? ' (corrida demorada, omitida)' : ''}: ${sent} avisos enviados, ${gone} suscripciones vencidas borradas, ${subs.length} dispositivos.`);
