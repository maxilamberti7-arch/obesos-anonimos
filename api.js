import { CONFIG } from './config.js';
import { todayAR, addDays } from './logic.js';

export const DEMO = !CONFIG.SUPABASE_URL || !CONFIG.SUPABASE_ANON_KEY;

// ------------------------------------------------------------------ Supabase
async function realApi() {
  const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
  const sb = createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY, { auth: { persistSession: false } });

  async function all(table, order) {
    const rows = [];
    for (let from = 0; ; from += 1000) {
      let q = sb.from(table).select('*').range(from, from + 999);
      if (order) q = q.order(order);
      const { data, error } = await q;
      if (error) throw new Error(error.message);
      rows.push(...data);
      if (data.length < 1000) return rows;
    }
  }
  async function rpc(fn, args) {
    const { data, error } = await sb.rpc(fn, args);
    if (error) throw new Error(error.message);
    if (data && data.error) throw new Error(data.error);
    return data;
  }
  const cred = s => ({ p_member: s.id, p_pin: s.pin });

  return {
    async load() {
      const [settings, members, checkins, stars, leaves, leave_votes, payments] = await Promise.all([
        all('settings'), all('members', 'created_at'), all('checkins', 'day'), all('stars'),
        all('leaves', 'created_at'), all('leave_votes'), all('payments', 'created_at'),
      ]);
      return { settings: settings[0], members, checkins, stars, leaves, leave_votes, payments };
    },
    join: (name, pin, code) => rpc('join_group', { p_name: name, p_pin: pin, p_code: code }),
    login: (name, pin) => rpc('login', { p_name: name, p_pin: pin }),
    changePin: (s, pin) => rpc('change_pin', { ...cred(s), p_new: pin }),
    async checkin(s, blob) {
      const ext = blob.type.includes('mp4') ? 'mp4' : blob.type.includes('quicktime') ? 'mov' : 'webm';
      const path = `${s.id}/${todayAR()}-${Math.random().toString(36).slice(2, 10)}.${ext}`;
      const { error } = await sb.storage.from('videos').upload(path, blob, { contentType: blob.type.split(';')[0], cacheControl: '31536000' });
      if (error) throw new Error('No se pudo subir el video: ' + error.message);
      return rpc('checkin', { ...cred(s), p_path: path });
    },
    videoUrl: path => sb.storage.from('videos').getPublicUrl(path).data.publicUrl,
    downloadUrl: (path, name) => sb.storage.from('videos').getPublicUrl(path, { download: `${name}.${path.split('.').pop()}` }).data.publicUrl,
    toggleStar: (s, id) => rpc('toggle_star', { ...cred(s), p_checkin: id }),
    requestLeave: (s, from, to, reason) => rpc('request_leave', { ...cred(s), p_from: from, p_to: to, p_reason: reason }),
    voteLeave: (s, id, approve) => rpc('vote_leave', { ...cred(s), p_leave: id, p_approve: approve }),
    cancelLeave: (s, id) => rpc('cancel_leave', { ...cred(s), p_leave: id }),
    saveSettings: (s, p) => rpc('save_settings', { ...cred(s), p }),
    addPayment: (s, target, month, amount, note) => rpc('admin_payment', { ...cred(s), p_target: target, p_month: month + '-01', p_amount: amount, p_note: note }),
    delPayment: (s, id) => rpc('admin_delete_payment', { ...cred(s), p_payment: id }),
    adminMember: (s, target, action, value) => rpc('admin_member', { ...cred(s), p_target: target, p_action: action, p_value: value || '' }),
    adminSetDay: (s, target, day, ok) => rpc('admin_set_day', { ...cred(s), p_target: target, p_day: day, p_ok: ok }),
    savePush: (s, sub) => rpc('save_push', { ...cred(s), p_endpoint: sub.endpoint, p_p256dh: sub.keys.p256dh, p_auth: sub.keys.auth }),
    removePush: (s, endpoint) => rpc('remove_push', { ...cred(s), p_endpoint: endpoint }),
  };
}

// ------------------------------------------------------------------ Demo (datos de mentira, en memoria)
function demoApi() {
  const today = todayAR();
  const id = n => `demo-${n}`;
  const names = ['Maxi', 'Nico', 'Fede', 'Juli', 'Tomi'];
  const start = addDays(today, -24);
  const d = {
    settings: { group_name: 'Obesos Anónimos', daily_reps: 20, fine_amount: 2000, start_date: start,
      pay_holder: 'Nombre del titular', pay_alias: 'reto.flexiones.mp', pay_cbu: '', pay_bank: 'Mercado Pago', pay_note: 'Pagar antes del día 5' },
    members: names.map((name, i) => ({ id: id(i), name, is_admin: i === 0, active: true, joined_on: addDays(start, -2), left_on: null })),
    checkins: [], stars: [], leaves: [], leave_votes: [], payments: [],
  };
  const skip = { 0: [9], 1: [3, 4, 15], 2: [], 3: [6, 20, 21], 4: [11, 12, 13, 14, 18] };
  let n = 0;
  for (let i = 0; i < 5; i++) for (let k = 0; k < 24; k++) {
    if (skip[i].includes(k)) continue;
    const hh = [7, 13, 21, 19, 23][i] - (k % 3 === 0 && i === 2 ? -2 : 0), mm = (k * 17 + i * 11) % 60;
    d.checkins.push({ id: id('c' + n++), member_id: id(i), day: addDays(start, k), video_path: k > 16 ? 'demo' : null, manual: false,
      created_at: new Date(`${addDays(start, k)}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00-03:00`).toISOString() });
  }
  for (const i of [1, 2]) d.checkins.push({ id: id('c' + n++), member_id: id(i), day: today, video_path: 'demo', manual: false, created_at: new Date().toISOString() });
  d.leaves.push({ id: id('l1'), member_id: id(4), from_day: addDays(start, 11), to_day: addDays(start, 14), reason: 'Viaje de trabajo', status: 'approved', created_at: new Date().toISOString() });
  d.leaves.push({ id: id('l2'), member_id: id(3), from_day: addDays(today, 3), to_day: addDays(today, 6), reason: 'Me operan la muñeca', status: 'pending', created_at: new Date().toISOString() });
  d.leave_votes.push({ leave_id: id('l2'), member_id: id(1), approve: true });
  const vids = m => d.checkins.filter(c => c.member_id === id(m) && c.video_path);
  for (const [m, k, who] of [[2, 0, [1, 3, 4]], [1, 2, [0, 2]], [4, 1, [3]]]) for (const w of who) d.stars.push({ checkin_id: vids(m)[k].id, member_id: id(w) });
  d.payments.push({ id: id('p1'), member_id: id(1), month: start.slice(0, 7) + '-01', amount: 2000, note: '', created_at: new Date().toISOString() });

  const ok = async v => v;
  const fail = msg => { throw new Error(msg); };
  return {
    load: () => ok(structuredClone(d)),
    join: () => ok({ id: id(0), name: 'Maxi', is_admin: true }),
    login: () => ok({ id: id(0), name: 'Maxi', is_admin: true }),
    changePin: () => ok({}),
    async checkin(s, blob) {
      d.checkins = d.checkins.filter(c => !(c.member_id === s.id && c.day === today));
      d.checkins.push({ id: id('c' + Date.now()), member_id: s.id, day: today, video_path: URL.createObjectURL(blob), manual: false, created_at: new Date().toISOString() });
    },
    videoUrl: p => (p === 'demo' ? '' : p),
    downloadUrl: p => (p === 'demo' ? '' : p),
    async toggleStar(s, cid) {
      const i = d.stars.findIndex(x => x.checkin_id === cid && x.member_id === s.id);
      if (i >= 0) d.stars.splice(i, 1);
      else if (d.checkins.find(c => c.id === cid).member_id === s.id) fail('No podés destacar tu propio video');
      else d.stars.push({ checkin_id: cid, member_id: s.id });
    },
    async requestLeave(s, from, to, reason) {
      d.leaves.push({ id: id('l' + Date.now()), member_id: s.id, from_day: from, to_day: to, reason, status: 'pending', created_at: new Date().toISOString() });
    },
    async voteLeave(s, lid, approve) {
      d.leave_votes = d.leave_votes.filter(v => !(v.leave_id === lid && v.member_id === s.id));
      d.leave_votes.push({ leave_id: lid, member_id: s.id, approve });
      const l = d.leaves.find(x => x.id === lid), v = d.leave_votes.filter(x => x.leave_id === lid);
      const y = v.filter(x => x.approve).length, n2 = d.members.length - 1;
      if (y * 2 > n2) l.status = 'approved'; else if ((v.length - y) * 2 >= n2) l.status = 'rejected';
    },
    async cancelLeave(s, lid) { d.leaves = d.leaves.filter(l => l.id !== lid); },
    async saveSettings(s, p) { Object.assign(d.settings, Object.fromEntries(Object.entries(p).filter(([k]) => k in d.settings))); },
    async addPayment(s, target, month, amount, note) { d.payments.push({ id: id('p' + Date.now()), member_id: target, month: month + '-01', amount, note, created_at: new Date().toISOString() }); },
    async delPayment(s, pid) { d.payments = d.payments.filter(p => p.id !== pid); },
    async adminMember(s, target, action) {
      const m = d.members.find(x => x.id === target);
      if (action === 'deactivate') { m.active = false; m.left_on = today; }
      if (action === 'activate') { m.active = true; m.left_on = null; }
      if (action === 'make_admin') m.is_admin = true;
    },
    async adminSetDay(s, target, day, isOk) {
      d.checkins = d.checkins.filter(c => !(c.member_id === target && c.day === day));
      if (isOk) d.checkins.push({ id: id('c' + Date.now()), member_id: target, day, video_path: null, manual: true, created_at: new Date().toISOString() });
    },
    savePush: () => ok({}), removePush: () => ok({}),
  };
}

export const apiReady = DEMO ? Promise.resolve(demoApi()) : realApi();
