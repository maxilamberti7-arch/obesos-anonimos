// Libera espacio: borra videos de más de 7 días, salvo los destacados con estrella
// y el primer video de cada persona en cada mes (para que el resumen anual siempre tenga material).
import { sb, all } from './db.mjs';
import { todayAR, addDays, monthOf } from '../logic.js';

const KEEP_DAYS = 7;
const limit = addDays(todayAR(), -KEEP_DAYS);
const [checkins, stars] = await Promise.all([all('checkins'), all('stars')]);
const starred = new Set(stars.map(s => s.checkin_id));
const withVideo = checkins.filter(c => c.video_path).sort((a, b) => (a.day < b.day ? -1 : 1));

const keeper = new Set(); const seen = new Set();
for (const c of withVideo) { const k = c.member_id + monthOf(c.day); if (!seen.has(k)) { seen.add(k); keeper.add(c.id); } }

const drop = withVideo.filter(c => c.day < limit && !starred.has(c.id) && !keeper.has(c.id));
for (let i = 0; i < drop.length; i += 100) {
  const batch = drop.slice(i, i + 100);
  const { error } = await sb.storage.from('videos').remove(batch.map(c => c.video_path));
  if (error) throw new Error(error.message);
  const { error: e2 } = await sb.from('checkins').update({ video_path: null }).in('id', batch.map(c => c.id));
  if (e2) throw new Error(e2.message);
}

// Archivos huérfanos (videos regrabados o subidas que no terminaron en un cumplimiento).
const used = new Set(checkins.map(c => c.video_path).filter(Boolean));
let orphans = 0;
const { data: folders } = await sb.storage.from('videos').list('', { limit: 1000 });
for (const f of folders || []) {
  const { data: files } = await sb.storage.from('videos').list(f.name, { limit: 1000 });
  const old = (files || []).filter(x => !used.has(`${f.name}/${x.name}`) && x.created_at && Date.now() - new Date(x.created_at) > 864e5);
  if (old.length) { await sb.storage.from('videos').remove(old.map(x => `${f.name}/${x.name}`)); orphans += old.length; }
}

await sb.from('pin_fails').delete().lt('at', new Date(Date.now() - 864e5).toISOString());
await sb.from('join_fails').delete().lt('at', new Date(Date.now() - 864e5).toISOString());
console.log(`Videos borrados: ${drop.length}. Huérfanos: ${orphans}. Conservados: ${withVideo.length - drop.length} (${starred.size} destacados).`);
