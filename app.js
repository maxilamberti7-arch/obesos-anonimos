import { DEMO, apiReady } from './api.js';
import { CONFIG } from './config.js';
import * as L from './logic.js';
import { openWrapped } from './wrapped.js';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ls = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  del(k) { try { localStorage.removeItem(k); } catch {} },
};
const COLORS = ['#ff1e1e', '#ffffff', '#4d7cff', '#ffd60a', '#ff8fa3', '#9be7ff', '#c7f464', '#d0b3ff'];
const fmtDay = iso => new Date(iso + 'T12:00:00Z').toLocaleDateString('es-AR', { timeZone: 'UTC', day: 'numeric', month: 'short' });
const fmtLong = iso => new Date(iso + 'T12:00:00Z').toLocaleDateString('es-AR', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' });
const fmtTime = ts => new Date(ts).toLocaleTimeString('es-AR', { timeZone: L.TZ, hour: '2-digit', minute: '2-digit', hour12: false });

let api, data, status, session, today;
let tab = 'hoy', month, vfilter = 'all', pushOn = false, loginMode = 'join', loginName = '';

// ------------------------------------------------------------------ utilidades de UI
let toastT;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 3200);
}
function busy(msg) {
  const el = document.createElement('div'); el.className = 'busy';
  el.innerHTML = `<div><div class="busy-e">💪</div>${esc(msg)}<div class="busy-bar"><i></i></div></div>`;
  document.body.append(el); return () => el.remove();
}
// Festejo a pantalla completa: sello + lluvia de emojis.
function celebrate(text, sub = '', bad = false) {
  const el = document.createElement('div'); el.className = 'party' + (bad ? ' bad' : '');
  const rain = Array.from({ length: 36 }, (_, i) => `<span style="left:${Math.random() * 100}%;animation-delay:${(Math.random() * 0.7).toFixed(2)}s;animation-duration:${(1.4 + Math.random()).toFixed(2)}s;font-size:${22 + Math.random() * 30}px">${(bad ? ['💸', '🤡', '🍔', '🍕', '💸', '😬'] : ['💪', '🔥', '💸', '🏆', '⭐', '🗿'])[i % 6]}</span>`).join('');
  el.innerHTML = `${rain}<div class="stamp"><b>${esc(text)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</div>`;
  document.body.append(el); el.addEventListener('click', () => el.remove()); setTimeout(() => el.remove(), 2600);
}
// Stickers flotando de fondo. Si config.js trae STICKERS (imágenes propias), se usan esas.
function backdrop() {
  const own = CONFIG.STICKERS || [], em = ['💪', '🔥', '💸', '🍕', '🏋️', '🗿', '⏰', '🍔', '🏆', '😤', '🥵', '📈'];
  const el = document.createElement('div'); el.className = 'bgfx'; el.setAttribute('aria-hidden', 'true');
  el.innerHTML = Array.from({ length: own.length ? 10 : 14 }, (_, i) => {
    const pos = own.length ? `left:${[72, 2, 40, 78, 6, 52, 70, 18, 44, 80][i]}%;top:${[1, 16, 30, 42, 52, 62, 76, 86, 94, 96][i]}%;--rot:${(i * 47) % 30 - 15}deg;animation-delay:-${i * 1.3}s`
      : `left:${(i * 37 + 5) % 92}%;top:${(i * 23 + 4) % 94}%;--rot:${(i * 47) % 50 - 25}deg;animation-delay:-${i * 1.3}s`;
    return own.length ? `<img src="${esc(own[i % own.length])}" style="${pos}" alt="">` : `<span style="${pos}">${em[i % em.length]}</span>`;
  }).join('');
  document.body.prepend(el);
  // En la pantalla de entrada, las fotos del grupo van como polaroids alrededor del logo.
  if (own.length) $('#splash')?.insertAdjacentHTML('beforeend', [0, 1, 2, 3].map(i =>
    `<img class="splash-pic p${i}" src="${esc(own[i % own.length])}" alt="">`).join(''));
}
async function run(fn, okMsg) {
  try { await fn(); if (okMsg) toast(okMsg); await refresh(); }
  catch (e) { toast(e.message || 'Algo falló'); }
}
function sheet(html) {
  const m = document.createElement('div'); m.className = 'modal';
  m.innerHTML = `<div class="sheet">${html}</div>`;
  m.addEventListener('click', e => { if (e.target === m) m.remove(); });
  $('#layer').append(m); return m;
}
// Formulario genérico en una hoja inferior. Devuelve los valores o null.
function form(title, sub, fields, okLabel = 'Guardar') {
  return new Promise(resolve => {
    const m = sheet(`<h3>${esc(title)}</h3>${sub ? `<p class="mut sm">${esc(sub)}</p>` : ''}
      <form>${fields.map(f => `<label>${esc(f.label)}</label>${
        f.type === 'textarea' ? `<textarea name="${f.name}" rows="2" ${f.required ? 'required' : ''}>${esc(f.value || '')}</textarea>`
        : `<input name="${f.name}" type="${f.type || 'text'}" value="${esc(f.value ?? '')}" ${f.required ? 'required' : ''}
            ${f.min != null ? `min="${f.min}"` : ''} ${f.pattern ? `pattern="${f.pattern}" inputmode="numeric"` : ''} placeholder="${esc(f.placeholder || '')}" autocomplete="off">`}`).join('')}
      <div class="actions"><button type="button" class="btn ghost" data-x>Cancelar</button><button class="btn">${esc(okLabel)}</button></div></form>`);
    const done = v => { m.remove(); resolve(v); };
    m.addEventListener('click', e => { if (e.target === m || e.target.closest('[data-x]')) done(null); });
    m.querySelector('form').addEventListener('submit', e => {
      e.preventDefault(); done(Object.fromEntries(new FormData(e.target)));
    });
  });
}
function confirmSheet(title, sub, okLabel, cls = '') {
  return new Promise(resolve => {
    const m = sheet(`<h3>${esc(title)}</h3><p class="mut sm">${esc(sub)}</p>
      <div class="actions"><button class="btn ghost" data-x>Cancelar</button><button class="btn ${cls}" data-ok>${esc(okLabel)}</button></div>`);
    m.addEventListener('click', e => {
      if (e.target.closest('[data-ok]')) { m.remove(); resolve(true); }
      else if (e.target === m || e.target.closest('[data-x]')) { m.remove(); resolve(false); }
    });
  });
}
async function copy(text, msg = 'Copiado') {
  try { await navigator.clipboard.writeText(text); toast(msg); }
  catch { sheet(`<h3>Copiá el texto</h3><textarea rows="10" readonly>${esc(text)}</textarea>`); }
}
const memberById = id => data.members.find(m => m.id === id);
const colorOf = id => COLORS[Math.max(0, data.members.findIndex(m => m.id === id)) % COLORS.length];
const avatar = m => `<div class="av" style="background:${colorOf(m.id)}">${esc(m.name[0].toUpperCase())}</div>`;
const dl = c => { const m = memberById(c.member_id), name = `${m.name}-${c.day}`.replace(/[^\p{L}\p{N}-]+/gu, '_'), url = c.video_path ? api.downloadUrl(c.video_path, name) : '';
  return url ? `<a class="mini" href="${esc(url)}" download="${esc(name)}" aria-label="Descargar video" title="Descargar">⬇</a>` : (c.video_path ? '<button class="mini" data-a="nodl" aria-label="Descargar video">⬇</button>' : ''); };
const starsOf = id => data.stars.filter(s => s.checkin_id === id);

// ------------------------------------------------------------------ arranque y datos
async function boot() {
  backdrop();
  const t0 = Date.now(), splash = $('#splash');
  const hideSplash = () => setTimeout(() => { splash?.classList.add('out'); setTimeout(() => splash?.remove(), 450); }, Math.max(0, 1300 - (Date.now() - t0)));
  try {
    api = await apiReady;
    session = DEMO ? { ...(await api.login()), pin: '0000' } : ls.get('reto.session');
    if (!DEMO && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').then(async reg => {
        pushOn = !!(await reg.pushManager?.getSubscription());
        if (data) render();
      }).catch(() => {});
    }
    await refresh(true);
    hideSplash();
    setTimeout(showCastigo, 1900);
  } catch (e) {
    hideSplash();
    $('#app').innerHTML = `<div class="boot">No pude conectar con la base de datos.<br><span class="sm">${esc(e.message)}</span></div>`;
  }
}
async function refresh(animate = false) {
  data = await api.load();
  today = L.todayAR();
  month ||= L.monthOf(today);
  if (session) {
    const me = memberById(session.id);
    if (!me || !me.active) { session = null; ls.del('reto.session'); }
    else session.is_admin = me.is_admin;
  }
  status = L.buildStatus(data, today);
  render(animate);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && data && !$('.rec') && !$('.modal')) refresh().catch(() => {}); });

// Sello rojo la primera vez que entrás después de haber faltado.
function showCastigo() {
  if (!session || !status) return;
  const me = status.find(x => x.member.id === session.id), yday = L.addDays(today, -1);
  if (!me || me.days[yday] !== 'miss' || ls.get('reto.castigo') === yday) return;
  ls.set('reto.castigo', yday);
  celebrate('Castigo', `Ayer faltaste: +${L.money(data.settings.fine_amount)} al pozo`, true);
}

// ------------------------------------------------------------------ pantallas
function render(animate = false) {
  const app = $('#app');
  app.classList.remove('enter');
  if (animate) { void app.offsetWidth; app.classList.add('enter'); }
  if (!session) { $('#nav').hidden = true; return renderLogin(); }
  const s = data.settings;
  const pendingVotes = myPendingVotes().length;
  const body = { hoy: viewHoy, tabla: viewTabla, videos: viewVideos, deudas: viewDeudas, mas: viewMas }[tab]();
  $('#app').innerHTML = `
    ${DEMO ? '<div class="demo">MODO DEMO · datos de ejemplo, nada se guarda</div>' : ''}
    <div class="top"><h1>${esc(s.group_name)}<small>${esc(fmtLong(today))}</small></h1>
      <button class="icon-btn" data-a="reload" aria-label="Actualizar">↻</button></div>
    ${body}
`;
  $('#nav').hidden = false;
  $('#nav').innerHTML = `<div>
      ${[['hoy', '💪', 'Hoy'], ['tabla', '📊', 'Tabla'], ['videos', '🎬', 'Videos'], ['deudas', '💸', 'Deudas'], ['mas', '⚙️', 'Más']].map(([k, i, t]) =>
        `<button class="${tab === k ? 'on' : ''}" data-a="tab" data-v="${k}"><i>${i}</i>${t}${k === 'mas' && pendingVotes ? '<span class="dot"></span>' : ''}</button>`).join('')}
    </div>`;
}

function myPendingVotes() {
  return data.leaves.filter(l => l.status === 'pending' && l.member_id !== session.id
    && !data.leave_votes.some(v => v.leave_id === l.id && v.member_id === session.id));
}
function timeLeft() {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: L.TZ, hour: '2-digit', minute: '2-digit', hour12: false })
    .formatToParts(new Date()).map(x => [x.type, x.value]));
  const mins = 24 * 60 - ((Number(p.hour) % 24) * 60 + Number(p.minute));
  return mins >= 60 ? `${Math.floor(mins / 60)} h ${mins % 60} min` : `${mins} min`;
}

function viewHoy() {
  const s = data.settings, me = status.find(x => x.member.id === session.id);
  const act = status.filter(x => x.member.active);
  const done = act.filter(x => x.today === 'ok').length;
  const pot = status.reduce((a, x) => a + x.fines, 0);
  const votes = myPendingVotes().length;
  let hero;
  if (me.today === 'ok') hero = `<div class="hero ok"><h2>Gigachad. Listo por hoy</h2><p>${me.streak > 1 ? `Llevás ${me.streak} días seguidos.` : 'Cumpliste. Mañana otra vez.'}</p>
      <button class="link" data-a="record">Volver a grabar</button></div>`;
  else if (me.today === 'leave') hero = `<div class="hero leave"><h2>Hoy zafás: licencia</h2><p>No hay castigo. Si querés hacerlas igual, suman.</p>
      <button class="btn dark" data-a="record">Grabar igual</button></div>`;
  else if (me.today === 'notyet') hero = `<div class="hero idle"><h2>El reto arranca el ${esc(fmtDay(me.start))}</h2><p class="mut">Hasta entonces no hay castigo. Andá calentando, gordito.</p>
      <button class="btn" data-a="record">Grabar de práctica</button></div>`;
  else hero = `<div class="hero"><h2>Dale gordito, faltan las ${s.daily_reps}</h2><p>Quedan ${timeLeft()} · si no, castigo: ${L.money(s.fine_amount)}</p>
      <button class="btn dark" data-a="record">🎥 Grabar mis ${s.daily_reps} flexiones</button>
      <button class="link" data-a="upload">Subir un video ya grabado</button></div>`;

  const people = act.map(x => {
    const c = data.checkins.find(k => k.member_id === x.member.id && k.day === today);
    const chip = { ok: `<span class="chip ok">✓${c && !c.manual ? ' ' + fmtTime(c.created_at) : ' Cumplió'}</span>`, leave: '<span class="chip leave">Licencia</span>',
      pending: '<span class="chip pending">Pendiente</span>', notyet: '<span class="chip idle">Aún no arranca</span>' }[x.today] || '';
    const st = c ? starsOf(c.id) : [];
    return `<div class="row person">${avatar(x.member)}<div class="grow"><div class="b">${esc(x.member.name)}${x.member.id === session.id ? ' <span class="mut sm">(vos)</span>' : ''}</div>
      <div class="mut sm nw">${x.streak ? `🔥 ${x.streak} día${x.streak === 1 ? '' : 's'}` : 'Sin racha'}</div></div>${chip}
      ${c && c.video_path ? `<button class="mini" data-a="play" data-v="${c.id}" aria-label="Ver video">▶</button>
        <button class="mini ${st.length ? 'on' : ''}" data-a="star" data-v="${c.id}" aria-label="Destacar" ${c.member_id === session.id ? 'disabled' : ''}>★${st.length || ''}</button>` : ''}</div>`;
  }).join('');

  const dom = Number(today.slice(8)), prev = L.addMonths(L.monthOf(today), -1);
  const wm = dom <= 7 && status.some(x => x.byMonth[prev]) ? prev : DEMO ? L.monthOf(today) : null;
  return `${hero}
    ${wm ? `<button class="banner blue" data-a="wrapped" data-v="${wm}"><span style="font-size:26px">🎬</span><span class="grow"><b>Las flexiones del mes</b><br><span class="sm">Salió el resumen de ${esc(L.monthName(wm))}. Tocá para verlo.</span></span>›</button>` : ''}
    ${votes ? `<button class="banner" data-a="tab" data-v="mas"><span style="font-size:22px">🗳️</span><span class="grow"><b>Tenés ${votes} licencia${votes > 1 ? 's' : ''} para votar</b><br><span class="mut sm">Tocá para ver</span></span>›</button>` : ''}
    <div class="tiles">
      <div class="tile"><b>🔥 ${me.streak}</b><span>Racha</span></div>
      <div class="tile"><b>${me.pct == null ? '–' : me.pct + '%'}</b><span>Cumplim.</span></div>
      <div class="tile"><b style="color:${me.debt > 0 ? 'var(--bad)' : '#0b8f31'}">${L.money(Math.max(me.debt, 0))}</b><span>Mi deuda</span></div>
      <div class="tile"><b>${L.money(pot)}</b><span>Pozo</span></div>
    </div>
    <div class="card"><div class="row sp"><h2>Los vagos hoy</h2><span class="mut sm b">${done} de ${act.length}</span></div>${people}</div>`;
}

function monthNav() {
  return `<div class="monthnav"><button class="icon-btn" data-a="month" data-v="-1">‹</button><b>${esc(L.monthName(month))}</b>
    <button class="icon-btn" data-a="month" data-v="1" ${month >= L.monthOf(today) ? 'disabled style="opacity:.3"' : ''}>›</button></div>`;
}

function viewTabla() {
  const rows = [...status].filter(x => x.member.active || x.ok + x.miss).sort((a, b) => (b.pct ?? -1) - (a.pct ?? -1) || b.streak - a.streak);
  const days = L.daysInMonth(month);
  const heat = rows.map(x => `<div class="heat-row"><div class="heat-name">${esc(x.member.name)}</div>${days.map(d => {
    const st = x.days[d] || '';
    return `<button class="cell ${st}" ${session.is_admin && d <= today ? `data-a="cell" data-m="${x.member.id}" data-d="${d}"` : 'disabled'} aria-label="${d} ${st}"></button>`;
  }).join('')}</div>`).join('');
  return `<div class="card"><h2>Ranking general</h2><table>
      <tr><th>Miembro</th><th>✓</th><th>✗</th><th>Lic.</th><th>Racha</th><th>%</th><th>Deuda</th></tr>
      ${rows.map((x, i) => `<tr><td><b>${i + 1}.</b> ${esc(x.member.name)}${x.member.active ? '' : ' <span class="mut sm">(baja)</span>'}</td>
        <td>${x.ok}</td><td>${x.miss}</td><td>${x.leave}</td><td>🔥${x.streak}</td><td>${x.pct == null ? '–' : x.pct + '%'}</td>
        <td class="${x.debt > 0 ? 'neg' : 'pos'}">${L.money(Math.max(x.debt, 0))}</td></tr>`).join('')}
    </table></div>
    ${monthNav()}
    <button class="btn" style="margin-bottom:16px" data-a="wrapped" data-v="${month}">🎬 Las flexiones de ${esc(L.monthName(month).split(' ')[0])}</button>
    <div class="card"><h2>Día por día</h2><div class="heat">
      <div class="heat-row"><div class="heat-name"></div>${days.map((d, i) => `<div class="cell head">${(i + 1) % 5 === 0 || i === 0 ? i + 1 : ''}</div>`).join('')}</div>
      ${heat}</div>
      <div class="legend"><span><i style="background:var(--ok)"></i>Cumplió</span><span><i style="background:var(--bad)"></i>Castigo</span>
        <span><i style="background:var(--warn)"></i>Licencia</span><span><i style="border:2px dashed #000"></i>Hoy, pendiente</span></div>
      ${session.is_admin ? '<p class="mut sm" style="margin-top:10px">Admin: tocá un día para corregirlo.</p>' : ''}</div>`;
}

function viewVideos() {
  let list = data.checkins.filter(c => c.video_path).sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
  if (vfilter === 'star') list = list.filter(c => starsOf(c.id).length);
  const used = data.stars.filter(s => s.member_id === session.id && L.monthOf(data.checkins.find(c => c.id === s.checkin_id)?.day || '') === L.monthOf(today)).length;
  return `<div class="seg"><button class="${vfilter === 'all' ? 'on' : ''}" data-a="vfilter" data-v="all">Últimos</button>
      <button class="${vfilter === 'star' ? 'on' : ''}" data-a="vfilter" data-v="star">★ Destacados</button></div>
    <p class="mut sm" style="margin:0 4px 12px">Los videos se borran a los 7 días, salvo los destacados con ★: esos quedan para el resumen de fin de año. Te quedan ${Math.max(0, 5 - used)} estrellas este mes.</p>
    ${list.slice(0, 30).map(c => {
      const m = memberById(c.member_id), st = starsOf(c.id), url = api.videoUrl(c.video_path);
      return `<div class="card vid"><div class="row">${avatar(m)}<div class="grow"><div class="b">${esc(m.name)}</div><div class="mut sm">${esc(fmtDay(c.day))} · ${fmtTime(c.created_at)}</div></div>
        ${dl(c)}<button class="mini ${st.length ? 'on' : ''}" data-a="star" data-v="${c.id}" ${c.member_id === session.id ? 'disabled' : ''}>★${st.length || ''}</button></div>
        ${url ? `<video src="${esc(url)}#t=0.1" controls playsinline preload="metadata"></video>` : '<div class="novid">En la demo no hay video real</div>'}</div>`;
    }).join('') || '<div class="card mut">Todavía no hay videos acá.</div>'}`;
}

function viewDeudas() {
  const s = data.settings;
  const rows = status.map(x => ({ x, mo: x.byMonth[month] || { ok: 0, miss: 0, leave: 0, fines: 0, paid: 0 } }))
    .filter(r => r.x.member.active || r.mo.fines || r.mo.paid).sort((a, b) => b.mo.fines - a.mo.fines);
  const pot = rows.reduce((a, r) => a + r.mo.fines, 0), paid = rows.reduce((a, r) => a + r.mo.paid, 0);
  const potAll = status.reduce((a, x) => a + x.fines, 0), paidAll = status.reduce((a, x) => a + x.paid, 0);
  const pays = data.payments.filter(p => L.monthOf(p.month) === month);
  const kv = (k, v) => v ? `<div class="kv"><span class="mut sm">${k}</span><span class="row"><b>${esc(v)}</b><button class="copy" data-a="copy" data-v="${esc(v)}">COPIAR</button></span></div>` : '';
  const hasAcc = s.pay_alias || s.pay_cbu;
  return `${monthNav()}
    <div class="card"><h2>Castigos de ${esc(L.monthName(month))}${month === L.monthOf(today) ? ' (en curso)' : ''}</h2><div class="tw"><table class="tight">
      <tr><th>Miembro</th><th>✗</th><th>Castigo</th><th>Pagó</th><th>Debe</th>${session.is_admin ? '<th></th>' : ''}</tr>
      ${rows.map(({ x, mo }) => { const due = mo.fines - mo.paid; return `<tr><td>${esc(x.member.name)}</td><td>${mo.miss}</td><td>${L.money(mo.fines)}</td><td>${L.money(mo.paid)}</td>
        <td class="${due > 0 ? 'neg' : 'pos'}">${due > 0 ? L.money(due) : '✓'}</td>
        ${session.is_admin ? `<td><button class="copy" data-a="pay" data-m="${x.member.id}" data-v="${Math.max(due, 0)}">+PAGO</button></td>` : ''}</tr>`; }).join('')}
      <tr><td class="b">Total</td><td></td><td class="b">${L.money(pot)}</td><td class="b">${L.money(paid)}</td><td class="b">${L.money(Math.max(pot - paid, 0))}</td>${session.is_admin ? '<td></td>' : ''}</tr>
    </table></div></div>
    <div class="tiles" style="grid-template-columns:repeat(3,1fr)">
      <div class="tile"><b>${L.money(potAll)}</b><span>Pozo total</span></div>
      <div class="tile"><b style="color:#0b8f31">${L.money(paidAll)}</b><span>Cobrado</span></div>
      <div class="tile"><b style="color:${potAll - paidAll > 0 ? 'var(--bad)' : '#0b8f31'}">${L.money(Math.max(potAll - paidAll, 0))}</b><span>Falta cobrar</span></div>
    </div>
    <div class="card"><h2>Dónde transferir</h2>
      ${hasAcc ? kv('Titular', s.pay_holder) + kv('Alias', s.pay_alias) + kv('CBU / CVU', s.pay_cbu) + kv('Banco', s.pay_bank) + (s.pay_note ? `<p class="mut sm" style="margin-top:8px">${esc(s.pay_note)}</p>` : '')
        : `<p class="mut">El admin todavía no cargó los datos de la cuenta.</p>`}
      ${session.is_admin ? '<button class="btn ghost sm" style="margin-top:12px" data-a="account">Editar datos de la cuenta</button>' : ''}</div>
    <button class="btn" data-a="wsp">Copiar resumen del mes para WhatsApp</button>
    ${pays.length ? `<div class="card" style="margin-top:12px"><h2>Pagos registrados</h2>${pays.map(p => `<div class="kv"><span>${esc(memberById(p.member_id)?.name || '?')} <span class="mut sm">${esc(p.note || '')}</span></span>
      <span class="row"><b>${L.money(p.amount)}</b>${session.is_admin ? `<button class="copy" data-a="delpay" data-v="${p.id}">BORRAR</button>` : ''}</span></div>`).join('')}</div>` : ''}`;
}

function viewMas() {
  const leaves = [...data.leaves].sort((a, b) => (a.created_at < b.created_at ? 1 : -1)).slice(0, 15);
  const lv = leaves.map(l => {
    const m = memberById(l.member_id), t = L.leaveTally(l, data), mine = l.member_id === session.id;
    const myVote = data.leave_votes.find(v => v.leave_id === l.id && v.member_id === session.id);
    const chip = { pending: '<span class="chip pending">En votación</span>', approved: '<span class="chip ok">Aprobada</span>', rejected: '<span class="chip miss">Rechazada</span>' }[l.status];
    return `<div class="person"><div class="row">${avatar(m)}<div class="grow"><div class="b">${esc(m.name)} · ${esc(fmtDay(l.from_day))}${l.to_day !== l.from_day ? ' al ' + esc(fmtDay(l.to_day)) : ''}</div>
        <div class="mut sm">${esc(l.reason)}</div></div>${chip}</div>
      ${l.status === 'pending' ? `<div class="mut sm" style="margin:6px 0 0 48px">${t.yes} a favor · ${t.no} en contra · se aprueba con ${t.needed} de ${t.voters}</div>` : ''}
      ${l.status === 'pending' && !mine ? `<div class="actions" style="margin:8px 0 0 48px"><button class="btn sm okb" data-a="vote" data-v="${l.id}" data-ok="1">${myVote?.approve === true ? '✓ ' : ''}Aprobar</button>
        <button class="btn sm badb" data-a="vote" data-v="${l.id}" data-ok="0">${myVote?.approve === false ? '✓ ' : ''}Rechazar</button></div>` : ''}
      ${mine && (l.status === 'pending' || l.from_day > today) ? `<button class="link sm" style="margin-left:48px" data-a="cancelleave" data-v="${l.id}">Cancelar pedido</button>` : ''}</div>`;
  }).join('');
  const admin = session.is_admin ? `<div class="card"><h2>Administración</h2><div class="stack">
      <button class="btn ghost" data-a="rules">Reglas del reto (castigo, inicio, código)</button>
      <button class="btn ghost" data-a="account">Datos de la cuenta para transferir</button></div>
      <h2 style="margin-top:16px">Miembros</h2>
      ${data.members.map(m => `<div class="kv"><span>${esc(m.name)}${m.is_admin ? ' <span class="mut sm">admin</span>' : ''}${m.active ? '' : ' <span class="mut sm">(baja)</span>'}</span>
        <span class="row"><button class="copy" data-a="resetpin" data-v="${m.id}">PIN</button>
        ${m.id !== session.id ? `<button class="copy" data-a="${m.active ? 'deactivate' : 'activate'}" data-v="${m.id}">${m.active ? 'BAJA' : 'ALTA'}</button>` : ''}
        ${m.active && !m.is_admin ? `<button class="copy" data-a="makeadmin" data-v="${m.id}">ADMIN</button>` : ''}</span></div>`).join('')}</div>` : '';
  return `<div class="card"><div class="row sp"><h2>Licencias</h2><button class="btn sm" data-a="askleave">Pedir licencia</button></div>
      <p class="mut sm" style="margin-bottom:6px">Se aprueba cuando vota a favor más de la mitad del resto del grupo. Con licencia aprobada, esos días no hay castigo.</p>
      ${lv || '<p class="mut">Nadie pidió licencia todavía.</p>'}</div>
    <div class="card"><h2>Avisos en el teléfono</h2>
      <p class="mut sm" style="margin-bottom:10px">Recordatorios a las 9, 20 y 23 h si todavía no cumpliste, y el resumen de deudas el día 1 de cada mes. En iPhone primero hay que agregar la app a la pantalla de inicio (Compartir → Agregar a inicio) y abrirla desde ese ícono.</p>
      <button class="btn ${pushOn ? 'ghost' : ''}" data-a="push">${pushOn ? '🔔 Avisos activados · desactivar' : '🔔 Activar avisos'}</button></div>
    ${admin}
    <div class="card"><h2>Mi cuenta</h2><div class="stack"><button class="btn ghost" data-a="mypin">Cambiar mi PIN</button>
      <button class="btn line" data-a="logout">Cerrar sesión (${esc(session.name)})</button></div></div>`;
}

function renderLogin() {
  const first = data.members.length === 0, join = first || loginMode === 'join';
  const names = data.members.filter(m => m.active);
  $('#app').innerHTML = `<div class="login"><div class="logo">💪</div><h1>${esc(data.settings.group_name)}</h1>
    <p>Una sede de La Vieja Social Club.<br>${data.settings.daily_reps} flexiones por día. Al que falta, castigo: ${L.money(data.settings.fine_amount)}.</p>
    ${first ? '' : `<div class="seg"><button class="${join ? 'on' : ''}" data-a="lmode" data-v="join">Sumarme</button><button class="${join ? '' : 'on'}" data-a="lmode" data-v="login">Ya tengo cuenta</button></div>`}
    <form class="card" id="login">
      ${first ? '<p class="b">Sos el primero: vas a crear el grupo y ser el admin.</p>' : ''}
      ${!join && names.length ? `<label>¿Quién sos?</label><div class="names">${names.map(m => `<button type="button" class="${loginName === m.name ? 'on' : ''}" data-a="pick" data-v="${esc(m.name)}">${esc(m.name)}</button>`).join('')}</div>` : ''}
      <label>Tu nombre</label><input name="name" required maxlength="20" value="${esc(loginName)}" autocomplete="off">
      <label>PIN (4 a 8 números)</label><input name="pin" type="password" inputmode="numeric" pattern="[0-9]{4,8}" required autocomplete="off">
      ${join ? `<label>${first ? 'Elegí el código de invitación del grupo' : 'Código de invitación'}</label><input name="code" required minlength="4" autocomplete="off">
        ${first ? '<p class="mut sm" style="margin-top:6px">Se lo vas a pasar a tus amigos junto con el link.</p>' : ''}` : ''}
      <div class="actions"><button class="btn">${first ? 'Crear el grupo' : join ? 'Sumarme al reto' : 'Entrar'}</button></div>
    </form></div>`;
  $('#login').addEventListener('submit', async e => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    try {
      const m = join ? await api.join(f.name, f.pin, f.code) : await api.login(f.name, f.pin);
      session = { ...m, pin: f.pin }; ls.set('reto.session', session); tab = 'hoy';
      await refresh();
    } catch (err) { toast(err.message); }
  });
}

// ------------------------------------------------------------------ grabación de video
function pickMime() {
  if (!window.MediaRecorder) return null;
  return ['video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']
    .find(t => MediaRecorder.isTypeSupported(t)) ?? '';
}
function pickFile() {
  return new Promise(resolve => {
    const i = document.createElement('input'); i.type = 'file'; i.accept = 'video/*';
    i.onchange = () => {
      const f = i.files[0];
      if (!f) return resolve(null);
      if (f.size > 50 * 1024 * 1024) { toast('Ese video pesa más de 50 MB. Grabalo desde la app, que pesa mucho menos.'); return resolve(null); }
      resolve(f);
    };
    i.click();
  });
}
function openRecorder() {
  return new Promise(async resolve => {
    const mime = pickMime();
    if (mime === null || !navigator.mediaDevices?.getUserMedia) { toast('Este navegador no puede grabar. Subí un video ya grabado.'); return resolve(await pickFile()); }
    const el = document.createElement('div'); el.className = 'rec';
    el.innerHTML = `<video autoplay muted playsinline class="mirror"></video>
      <div class="rec-top"><button data-r="close" aria-label="Cerrar">✕</button><span class="rec-timer">00:00</span><button data-r="flip" aria-label="Cambiar cámara">🔄</button></div>
      <div class="rec-count"></div>
      <div class="rec-bot"><div class="rec-msg"></div>
        <button class="btn dark" data-r="sound"></button>
        <div class="row"><button class="btn ghost" data-r="close2" hidden>Descartar</button><button class="btn ghost" data-r="redo" hidden>Repetir</button><button class="btn" data-r="main">Empezar</button></div></div>`;
    document.body.append(el);
    const q = s => el.querySelector(s);
    const video = q('video'), timer = q('.rec-timer'), count = q('.rec-count'), main = q('[data-r=main]'), redo = q('[data-r=redo]'),
      close2 = q('[data-r=close2]'), sound = q('[data-r=sound]'), msg = q('.rec-msg'), top = q('.rec-top'), flip = q('[data-r=flip]');
    // Se graban dos versiones a la vez (con y sin sonido) para poder elegir después de grabar.
    let stream, recs = [], blobs = {}, state = 'preview', facing = 'user', withSound = true, hasMic = false, t0 = 0, tick, cd, urls = {};

    const stop = () => stream?.getTracks().forEach(t => t.stop());
    const freeUrls = () => { Object.values(urls).forEach(u => URL.revokeObjectURL(u)); urls = {}; };
    const close = v => {
      clearInterval(tick); clearInterval(cd);
      recs.forEach(r => { try { if (r.state === 'recording') { r.onstop = null; r.stop(); } } catch {} });
      stop(); freeUrls(); el.remove(); resolve(v);
    };
    const paintSound = () => {
      sound.hidden = state === 'count' || state === 'rec';
      if (state === 'preview') { sound.textContent = !hasMic ? '🔇 Sin micrófono: se graba sin sonido' : withSound ? '🔊 Con sonido · tocá para grabar sin sonido' : '🔇 Sin sonido · tocá para grabar con sonido'; sound.disabled = !hasMic; }
      if (state === 'review') {
        const both = blobs.sound && blobs.mute;
        sound.textContent = !both ? (blobs.sound ? '🔊 Se envía con sonido' : '🔇 Se envía sin sonido') : withSound ? '🔊 Se envía con sonido · tocá para quitarlo' : '🔇 Se envía sin sonido · tocá para ponerlo';
        sound.disabled = !both;
      }
    };
    const chosen = () => (withSound && blobs.sound) || blobs.mute || blobs.sound;
    function showReview() {
      const b = chosen(), key = b === blobs.sound ? 'sound' : 'mute', at = video.currentTime || 0;
      urls[key] ||= URL.createObjectURL(b);
      video.srcObject = null; video.src = urls[key]; video.muted = key === 'mute'; video.loop = true; video.controls = false;
      video.currentTime = at; video.play().catch(() => {});
      main.textContent = `Enviar (${(b.size / 1048576).toFixed(1)} MB)`;
      paintSound();
    }
    async function cam() {
      stop();
      const v = { facingMode: facing, width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 24, max: 30 } };
      try { stream = await navigator.mediaDevices.getUserMedia({ video: v, audio: true }); }
      catch { stream = await navigator.mediaDevices.getUserMedia({ video: v }); }
      hasMic = stream.getAudioTracks().length > 0;
      video.removeAttribute('src'); video.srcObject = stream; video.muted = true; video.controls = false; video.loop = false;
      video.classList.toggle('mirror', facing === 'user');
    }
    function preview() {
      state = 'preview'; blobs = {}; freeUrls(); main.textContent = 'Empezar'; main.disabled = false; redo.hidden = close2.hidden = true;
      top.hidden = false; flip.hidden = false; timer.textContent = '00:00'; timer.classList.remove('live');
      msg.textContent = 'Apoyá el celu donde se te vea entero y tocá Empezar.'; paintSound();
    }
    function startRec() {
      state = 'rec'; blobs = {}; recs = []; flip.hidden = true; paintSound();
      const opts = { ...(mime ? { mimeType: mime } : {}), videoBitsPerSecond: 700000, audioBitsPerSecond: 48000 };
      const vOnly = new MediaStream(stream.getVideoTracks());
      const plan = hasMic && withSound ? [['sound', stream], ['mute', vOnly]] : [['mute', vOnly]];
      let pending = 0;
      for (const [key, src] of plan) {
        let r; const chunks = [];
        try { r = new MediaRecorder(src, opts); } catch { try { r = new MediaRecorder(src); } catch { continue; } }
        r.ondataavailable = e => e.data.size && chunks.push(e.data);
        r.onstop = () => {
          if (chunks.length) blobs[key] = new Blob(chunks, { type: (r.mimeType || mime || 'video/webm').split(';')[0] });
          if (--pending > 0) return;
          clearInterval(tick);
          if (!chosen()) { toast('No se pudo grabar. Probá de nuevo.'); preview(); return; }
          state = 'review'; stop(); video.classList.remove('mirror');
          top.hidden = true; redo.hidden = close2.hidden = false; main.disabled = false;
          msg.textContent = 'Revisalo y envialo. El grupo lo va a ver.'; showReview();
        };
        try { r.start(1000); recs.push(r); pending++; } catch {}
      }
      if (!pending) { toast('Este teléfono no pudo empezar a grabar.'); return preview(); }
      t0 = Date.now(); timer.classList.add('live'); main.textContent = 'Terminar'; main.disabled = true;
      msg.textContent = '¡Dale! Contá en voz alta.';
      const stopAll = () => recs.forEach(r => { try { if (r.state === 'recording') r.stop(); } catch {} });
      main._stop = stopAll;
      tick = setInterval(() => {
        const s = Math.floor((Date.now() - t0) / 1000);
        timer.textContent = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
        if (s >= 8) main.disabled = false;
        if (s >= 120) stopAll();
      }, 250);
    }
    el.addEventListener('click', async e => {
      if (e.target === video && state === 'review') { video.paused ? video.play().catch(() => {}) : video.pause(); return; }
      const a = e.target.closest('[data-r]')?.dataset.r;
      if (a === 'close' || a === 'close2') close(null);
      if (a === 'flip' && state === 'preview') { facing = facing === 'user' ? 'environment' : 'user'; cam().then(paintSound).catch(() => {}); }
      if (a === 'sound') { withSound = !withSound; state === 'review' ? showReview() : paintSound(); }
      if (a === 'redo') { preview(); cam().then(paintSound).catch(() => close(null)); }
      if (a === 'main') {
        if (state === 'preview') {
          state = 'count'; main.disabled = true; paintSound(); let n = 3; count.textContent = n;
          cd = setInterval(() => { n--; if (n > 0) count.textContent = n; else { clearInterval(cd); count.textContent = ''; startRec(); } }, 1000);
        } else if (state === 'rec') main._stop();
        else if (state === 'review') close(chosen());
      }
    });
    try { await cam(); preview(); }
    catch { el.remove(); toast('No pude abrir la cámara. Dale permiso o subí un video ya grabado.'); resolve(await pickFile()); }
  });
}
async function submitVideo(blob) {
  if (!blob) return;
  const end = busy('Subiendo la evidencia…');
  try { await api.checkin(session, blob); await refresh(true); end(); const me = status.find(x => x.member.id === session.id); celebrate('Cumplido', me?.streak > 1 ? `🔥 ${me.streak} días seguidos` : 'Hoy no pagás'); }
  catch (e) { toast(e.message); }
  finally { end(); }
}

// ------------------------------------------------------------------ avisos push
function b64ToBytes(b64) {
  const s = atob((b64 + '='.repeat((4 - b64.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(s, c => c.charCodeAt(0));
}
async function togglePush() {
  if (DEMO) return toast('En la demo los avisos no se activan');
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window))
    return toast('En iPhone: agregá la app a la pantalla de inicio y abrila desde ahí para activar avisos.');
  if (!CONFIG.VAPID_PUBLIC_KEY) return toast('Falta configurar la clave de avisos (VAPID_PUBLIC_KEY)');
  const reg = await navigator.serviceWorker.ready;
  const cur = await reg.pushManager.getSubscription();
  if (cur) { await api.removePush(session, cur.endpoint).catch(() => {}); await cur.unsubscribe(); pushOn = false; toast('Avisos desactivados'); return render(); }
  if ((await Notification.requestPermission()) !== 'granted') return toast('Tenés que permitir las notificaciones');
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(CONFIG.VAPID_PUBLIC_KEY) });
  await api.savePush(session, sub.toJSON());
  pushOn = true; toast('🔔 Avisos activados'); render();
}

// ------------------------------------------------------------------ acciones
const pinField = { name: 'pin', label: 'PIN nuevo (4 a 8 números)', type: 'password', pattern: '[0-9]{4,8}', required: true };
const actions = {
  tab: d => { tab = d.v; render(true); $('#scroll').scrollTop = 0; },
  wrapped: d => openWrapped(data, d.v || month, { videoUrl: api.videoUrl, toast, premios: CONFIG.PREMIOS || {} }),
  reload: () => run(async () => {}, 'Actualizado'),
  month: d => { const m = L.addMonths(month, Number(d.v)); if (m <= L.monthOf(today)) { month = m; render(); } },
  vfilter: d => { vfilter = d.v; render(); },
  lmode: d => { loginMode = d.v; render(); },
  pick: d => { loginName = d.v; render(); },
  copy: d => copy(d.v),
  record: async () => submitVideo(await openRecorder()),
  upload: async () => submitVideo(await pickFile()),
  play: d => {
    const c = data.checkins.find(k => k.id === d.v), url = api.videoUrl(c.video_path), m = memberById(c.member_id);
    sheet(`<div class="row sp"><h3>${esc(m.name)} · ${esc(fmtDay(c.day))}</h3>${dl(c)}</div><div class="vid">${url ? `<video src="${esc(url)}" controls autoplay playsinline></video>` : '<div class="novid">En la demo no hay video real</div>'}</div>`);
  },
  nodl: () => toast('En la demo no hay video real para descargar'),
  star: d => run(() => api.toggleStar(session, d.v)),
  wsp: () => copy(L.monthSummaryText(data, month, today), 'Resumen copiado. Pegalo en el grupo.'),
  askleave: async () => {
    const f = await form('Pedir licencia', 'El resto del grupo tiene que aprobarla por mayoría.', [
      { name: 'from', label: 'Desde', type: 'date', value: today, min: today, required: true },
      { name: 'to', label: 'Hasta (inclusive)', type: 'date', value: today, min: today, required: true },
      { name: 'reason', label: 'Motivo', type: 'textarea', required: true }], 'Enviar pedido');
    if (f) run(() => api.requestLeave(session, f.from, f.to, f.reason), 'Pedido enviado al grupo');
  },
  vote: d => run(() => api.voteLeave(session, d.v, d.ok === '1'), 'Voto registrado'),
  cancelleave: async d => { if (await confirmSheet('¿Cancelar el pedido?', 'Se borra la licencia.', 'Sí, cancelar', 'badb')) run(() => api.cancelLeave(session, d.v)); },
  push: () => togglePush().catch(e => toast(e.message)),
  mypin: async () => { const f = await form('Cambiar mi PIN', '', [pinField]); if (f) run(async () => { await api.changePin(session, f.pin); session.pin = f.pin; ls.set('reto.session', session); }, 'PIN cambiado'); },
  logout: async () => { if (await confirmSheet('¿Cerrar sesión?', 'Vas a necesitar tu nombre y PIN para volver a entrar.', 'Cerrar sesión')) { session = null; ls.del('reto.session'); loginMode = 'login'; render(); } },
  rules: async () => {
    const s = data.settings;
    const f = await form('Reglas del reto', 'Cambiar el castigo o la fecha de inicio recalcula todo el historial.', [
      { name: 'group_name', label: 'Nombre del grupo', value: s.group_name, required: true },
      { name: 'daily_reps', label: 'Flexiones por día', type: 'number', value: s.daily_reps, min: 1, required: true },
      { name: 'fine_amount', label: 'Castigo por día incumplido ($)', type: 'number', value: s.fine_amount, min: 0, required: true },
      { name: 'start_date', label: 'Fecha de inicio (desde cuándo hay castigo)', type: 'date', value: s.start_date, required: true },
      { name: 'invite_code', label: 'Nuevo código de invitación (vacío = no cambiar)', placeholder: 'mínimo 4 caracteres' }]);
    if (f) run(() => api.saveSettings(session, { ...f, daily_reps: Number(f.daily_reps), fine_amount: Number(f.fine_amount) }), 'Reglas guardadas');
  },
  account: async () => {
    const s = data.settings;
    const f = await form('Cuenta para transferir', 'Lo ven todos los miembros en la pestaña Deudas.', [
      { name: 'pay_holder', label: 'Titular', value: s.pay_holder }, { name: 'pay_alias', label: 'Alias', value: s.pay_alias },
      { name: 'pay_cbu', label: 'CBU / CVU', value: s.pay_cbu }, { name: 'pay_bank', label: 'Banco o billetera', value: s.pay_bank },
      { name: 'pay_note', label: 'Nota (ej: pagar antes del día 5)', value: s.pay_note }]);
    if (f) run(() => api.saveSettings(session, f), 'Datos guardados');
  },
  pay: async d => {
    const m = memberById(d.m);
    const f = await form(`Registrar pago de ${m.name}`, `Se imputa a ${L.monthName(month)}.`, [
      { name: 'amount', label: 'Monto ($)', type: 'number', value: d.v > 0 ? d.v : '', min: 1, required: true }, { name: 'note', label: 'Nota (opcional)' }], 'Registrar');
    if (f) run(() => api.addPayment(session, d.m, month, Number(f.amount), f.note), 'Pago registrado');
  },
  delpay: async d => { if (await confirmSheet('¿Borrar este pago?', 'La deuda vuelve a aparecer.', 'Borrar', 'badb')) run(() => api.delPayment(session, d.v)); },
  cell: async d => {
    const m = memberById(d.m), st = status.find(x => x.member.id === d.m).days[d.d];
    const isOk = st === 'ok';
    if (await confirmSheet(`${m.name} · ${fmtDay(d.d)}`, isOk ? 'Figura como cumplido. Si el video no vale, podés anularlo (borra el cumplimiento de ese día).' : 'Podés darlo por cumplido sin video (por ejemplo, si falló la subida).',
      isOk ? 'Anular cumplimiento' : 'Marcar como cumplido', isOk ? 'badb' : 'okb')) run(() => api.adminSetDay(session, d.m, d.d, !isOk), 'Día corregido');
  },
  resetpin: async d => { const f = await form(`PIN nuevo para ${memberById(d.v).name}`, 'Pasáselo por privado.', [pinField]); if (f) run(() => api.adminMember(session, d.v, 'reset_pin', f.pin), 'PIN cambiado'); },
  deactivate: async d => { if (await confirmSheet(`¿Dar de baja a ${memberById(d.v).name}?`, 'Deja de sumar castigos desde hoy. Su deuda queda registrada.', 'Dar de baja', 'badb')) run(() => api.adminMember(session, d.v, 'deactivate')); },
  activate: d => run(() => api.adminMember(session, d.v, 'activate'), 'Miembro reactivado'),
  makeadmin: async d => { if (await confirmSheet(`¿Hacer admin a ${memberById(d.v).name}?`, 'Va a poder cambiar reglas, registrar pagos y corregir días.', 'Hacer admin')) run(() => api.adminMember(session, d.v, 'make_admin')); },
};
document.addEventListener('click', e => {
  const el = e.target.closest('[data-a]');
  if (el && actions[el.dataset.a]) actions[el.dataset.a](el.dataset);
});

boot();
