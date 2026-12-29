// Conexión de los scripts (GitHub Actions) con Supabase usando la clave de servicio.
import { createClient } from '@supabase/supabase-js';

const { SUPABASE_URL, SUPABASE_SERVICE_KEY } = process.env;
if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY) { console.log('Todavía faltan los secrets SUPABASE_URL / SUPABASE_SERVICE_KEY: no se hace nada.'); process.exit(0); }
export const sb = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY, { auth: { persistSession: false } });

export async function all(table) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from(table).select('*').range(from, from + 999);
    if (error) throw new Error(`${table}: ${error.message}`);
    rows.push(...data);
    if (data.length < 1000) return rows;
  }
}
export async function loadData() {
  const [settings, members, checkins, stars, leaves, leave_votes, payments] = await Promise.all(
    ['settings', 'members', 'checkins', 'stars', 'leaves', 'leave_votes', 'payments'].map(all));
  return { settings: settings[0], members, checkins, stars, leaves, leave_votes, payments };
}
