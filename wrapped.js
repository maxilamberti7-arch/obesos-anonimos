// "Las flexiones del mes": historias tipo Instagram dibujadas en canvas (1080x1920), cada placa se puede guardar o compartir.
import * as L from './logic.js';

const W = 1080, H = 1920;
const F_T = '"Anton", Impact, "Arial Narrow Bold", sans-serif';
const F_B = '"Inter", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const BLUE = '#1034e6', RED = '#ff1e1e', YEL = '#ffd60a', GRN = '#16c247', INK = '#0a0a0a';

function bg(c, color) {
  c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = color; c.fillRect(0, 0, W, H);
  c.fillStyle = 'rgba(255,255,255,.09)';
  for (let i = 0; i < 30; i += 2) {
    c.beginPath(); c.moveTo(W / 2, H * 0.42);
    c.arc(W / 2, H * 0.42, 2600, (i * Math.PI) / 15, ((i + 1) * Math.PI) / 15); c.closePath(); c.fill();
  }
}
function fit(c, text, font, size, maxW) {
  do { c.font = `${size}px ${font}`; if (c.measureText(text).width <= maxW) break; size -= 6; } while (size > 30);
  return size;
}
// Texto meme: relleno con borde negro grueso y sombra dura.
function meme(c, text, x, y, size, o = {}) {
  text = String(text).toUpperCase();
  c.save(); c.translate(x, y); if (o.rot) c.rotate((o.rot * Math.PI) / 180);
  size = fit(c, text, F_T, size, o.maxW || W - 140);
  c.textAlign = o.align || 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
  c.fillStyle = INK; c.fillText(text, size * 0.07, size * 0.09);
  c.strokeStyle = INK; c.lineWidth = size * 0.17; c.strokeText(text, size * 0.07, size * 0.09); c.strokeText(text, 0, 0);
  c.fillStyle = o.fill || '#fff'; c.fillText(text, 0, 0); c.restore();
}
function txt(c, text, x, y, size, o = {}) {
  c.save(); c.font = `${o.weight || 800} ${size}px ${F_B}`; c.fillStyle = o.fill || '#fff'; c.textAlign = o.align || 'center'; c.textBaseline = 'middle';
  if (o.maxW) { let s = size; while (c.measureText(text).width > o.maxW && s > 24) { s -= 2; c.font = `${o.weight || 800} ${s}px ${F_B}`; } }
  c.fillText(text, x, y); c.restore();
}
function emoji(c, e, x, y, size, rot = 0) {
  c.save(); c.translate(x, y); c.rotate((rot * Math.PI) / 180); c.font = `${size}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
  c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#000'; c.globalAlpha = 1; c.fillText(e, 0, 0); c.restore();
}
function box(c, x, y, w, h, fill, rot = 0, r = 36) {
  c.save(); c.translate(x + w / 2, y + h / 2); c.rotate((rot * Math.PI) / 180);
  const p = (dx, dy, col) => { c.beginPath(); c.roundRect(-w / 2 + dx, -h / 2 + dy, w, h, r); c.fillStyle = col; c.fill(); };
  p(18, 18, INK); p(0, 0, fill); c.lineWidth = 10; c.strokeStyle = INK; c.stroke(); c.restore();
}
// Foto del premio como polaroid inclinada.
function polaroid(c, img, x, y, size, rot = -5) {
  const m = size * 0.06, w = size + m * 2, h = size + m + size * 0.17;
  c.save(); c.translate(x, y); c.rotate((rot * Math.PI) / 180);
  c.fillStyle = INK; c.fillRect(-w / 2 + 18, -h / 2 + 18, w, h);
  c.fillStyle = '#fff'; c.fillRect(-w / 2, -h / 2, w, h); c.lineWidth = 8; c.strokeStyle = INK; c.strokeRect(-w / 2, -h / 2, w, h);
  const s = Math.min(img.naturalWidth, img.naturalHeight);
  c.drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, -size / 2, -h / 2 + m, size, size);
  c.strokeRect(-size / 2, -h / 2 + m, size, size); c.restore();
}
function loadImg(src) {
  return new Promise(res => { if (!src) return res(null); const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
}
function footer(c, d, a) {
  txt(c, `${d.settings.group_name} · ${L.monthName(a.ym)}${a.partial ? ' (parcial)' : ''}`.toUpperCase(), W / 2, H - 70, 34, { fill: 'rgba(255,255,255,.85)', maxW: W - 120 });
}
const plural = (n, s, p) => `${n} ${n === 1 ? s : p}`;

function buildSlides(d, a, pics = {}) {
  const S = [];
  S.push({ name: 'portada', draw: c => {
    bg(c, BLUE);
    emoji(c, '💪', 250, 330, 230, -14); emoji(c, '🔥', 850, 400, 170, 12);
    meme(c, 'Las flexiones', W / 2, 660, 190, { maxW: W - 220 });
    meme(c, 'del mes', W / 2, 890, 280, { fill: RED, rot: -3 });
    box(c, 190, 1080, 700, 170, YEL, 2);
    c.save(); c.translate(W / 2, 1165); c.rotate((2 * Math.PI) / 180); const big = `BIG ${L.monthName(a.ym)}`.toUpperCase(); c.font = `${fit(c, big, F_T, 110, 620)}px ${F_T}`;
    c.fillStyle = INK; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(big, 0, 6); c.restore();
    meme(c, d.settings.group_name, W / 2, 1480, 120);
    txt(c, a.partial ? 'Mes en curso: números parciales' : 'Tocá para ver quién la rompió y quién paga', W / 2, 1640, 42, { maxW: W - 140 });
    footer(c, d, a);
  } });
  S.push({ name: 'numeros', draw: c => {
    bg(c, RED); meme(c, 'Los números', W / 2, 260, 170);
    const t = a.totals, items = [[t.reps.toLocaleString('es-AR'), 'flexiones entre todos', '💪'], [t.pct == null ? '–' : t.pct + '%', 'de cumplimiento del grupo', '📈'], [L.money(t.pot), 'de pozo en castigos', '💸']];
    items.forEach(([big, small, e], i) => {
      const y = 430 + i * 420; box(c, 110, y, 860, 340, '#fff', i % 2 ? 1.5 : -1.5);
      emoji(c, e, 250, y + 170, 150); c.save(); c.font = `${fit(c, big, F_T, 170, 540)}px ${F_T}`; c.fillStyle = BLUE; c.textAlign = 'left'; c.textBaseline = 'middle';
      c.fillText(big, 370, y + 135); c.restore(); txt(c, small, 372, y + 250, 40, { fill: INK, align: 'left', maxW: 560 });
    });
    txt(c, `${plural(t.days, 'día cumplido', 'días cumplidos')} · ${plural(t.miss, 'falta', 'faltas')}`, W / 2, 1730, 44);
    footer(c, d, a);
  } });
  const award = (key, color, title, e, detail, none) => {
    const aw = a[key];
    if (!aw && !none) return;
    S.push({ name: key, draw: c => {
      bg(c, color);
      box(c, 370, 150, 340, 96, YEL, -3, 24); txt(c, 'PREMIO', W / 2, 200, 50, { fill: INK, weight: 900 });
      meme(c, title, W / 2, 400, 170);
      if (pics[key]) polaroid(c, pics[key], W / 2, 770, 430); else emoji(c, e, W / 2, 760, 380, -6);
      if (aw) {
        meme(c, aw.winner.member.name, W / 2, 1150, 250, { fill: YEL, rot: -2 });
        box(c, 120, 1320, 840, 150, '#fff', 1); txt(c, detail(aw.winner), W / 2, 1397, 48, { fill: INK, maxW: 780 });
        aw.podium.forEach((r, i) => txt(c, `${i + 2}º ${r.member.name} · ${detail(r)}`, W / 2, 1570 + i * 70, 40, { maxW: W - 160 }));
      } else {
        meme(c, 'Nadie', W / 2, 1150, 250, { fill: YEL, rot: -2 });
        box(c, 120, 1320, 840, 150, '#fff', 1); txt(c, none, W / 2, 1397, 48, { fill: INK, maxW: 780 });
      }
      footer(c, d, a);
    } });
  };
  award('giga', BLUE, 'El Gigachad', '🗿', r => `${r.pct}% cumplido · racha de ${plural(r.best, 'día', 'días')}`);
  award('moroso', RED, 'El Moroso', '🤡', r => `${plural(r.miss, 'falta', 'faltas')} = ${L.money(r.fines)}`, 'Mes perfecto: cero castigos');
  award('early', BLUE, 'El Madrugador', '🐓', r => `sube en promedio a las ${L.hhmm(r.avg)}`);
  award('late', INK, 'Sobre la hora', '⏰', r => `${plural(r.late, 'video', 'videos')} después de las 23`);
  award('leave', RED, 'El Licenciado', '🏖️', r => `${plural(r.leave, 'día', 'días')} de licencia`);
  award('zorro', INK, 'El Zorro', '🦊', r => `repartió ${plural(r.given, 'estrella', 'estrellas')}`);
  if (a.videos.length) S.push({ name: 'video', video: a.videos[0].checkin, draw: c => {
    const v = a.videos[0];
    bg(c, BLUE); box(c, 370, 150, 340, 96, YEL, -3, 24); txt(c, 'PREMIO', W / 2, 200, 50, { fill: INK, weight: 900 });
    meme(c, 'Video del mes', W / 2, 400, 170); if (pics.video) polaroid(c, pics.video, W / 2, 770, 430, 5); else emoji(c, '🎬', W / 2, 760, 380, 6);
    meme(c, v.member.name, W / 2, 1150, 250, { fill: YEL, rot: -2 });
    box(c, 120, 1320, 840, 150, '#fff', 1);
    txt(c, `${'★'.repeat(Math.min(v.stars, 5))} ${plural(v.stars, 'estrella', 'estrellas')} · ${Number(v.checkin.day.slice(8))} de ${L.monthName(a.ym).split(' ')[0]}`, W / 2, 1397, 46, { fill: INK, maxW: 780 });
    a.videos.slice(1).forEach((r, i) => txt(c, `${i + 2}º ${r.member.name} · ${plural(r.stars, 'estrella', 'estrellas')}`, W / 2, 1570 + i * 70, 40));
    footer(c, d, a);
  } });
  S.push({ name: 'cierre', draw: c => {
    bg(c, RED); meme(c, a.totals.pot ? 'A pagar' : 'Nadie paga', W / 2, 250, 200); emoji(c, a.totals.pot ? '💸' : '🏆', 900, 240, 130, 14);
    const rows = [...a.rows].sort((x, y) => y.fines - x.fines).slice(0, 9), rh = 112, top = 400;
    box(c, 90, top, 900, rows.length * rh + 50, '#fff', 0);
    rows.forEach((r, i) => {
      const y = top + 80 + i * rh, due = r.fines - r.paid;
      txt(c, r.member.name, 140, y, 54, { fill: INK, align: 'left', weight: 900, maxW: 420 });
      txt(c, r.fines === 0 ? '✓ limpio' : due <= 0 ? '✓ pagó' : L.money(due), 940, y, 58, { fill: r.fines === 0 || due <= 0 ? '#0b8f31' : RED, align: 'right', weight: 900 });
      if (r.fines) txt(c, plural(r.miss, 'falta', 'faltas'), 610, y, 34, { fill: '#4b5270', align: 'center', weight: 700 });
    });
    const s = d.settings, y0 = top + rows.length * rh + 130;
    if (s.pay_alias || s.pay_cbu) {
      box(c, 90, y0, 900, 250, YEL, -1);
      txt(c, 'TRANSFERIR A', W / 2, y0 + 60, 38, { fill: INK, weight: 900 });
      txt(c, s.pay_alias || s.pay_cbu, W / 2, y0 + 135, 64, { fill: INK, weight: 900, maxW: 820 });
      if (s.pay_holder) txt(c, s.pay_holder, W / 2, y0 + 205, 36, { fill: INK, weight: 700, maxW: 820 });
    }
    footer(c, d, a);
  } });
  return S;
}

export async function openWrapped(data, ym, { videoUrl, toast, premios = {} }) {
  const a = L.monthAwards(data, ym);
  if (!a.rows.length) return toast('Ese mes todavía no tiene datos');
  try { await Promise.all([document.fonts.load('100px "Anton"'), document.fonts.load('800 40px "Inter"')]); } catch {}
  const pics = Object.fromEntries(await Promise.all(Object.entries(premios).map(async ([k, src]) => [k, await loadImg(src)])));
  const slides = buildSlides(data, a, pics);
  let i = 0;
  const el = document.createElement('div'); el.className = 'story';
  el.innerHTML = `<div class="story-bars">${slides.map(() => '<i><b></b></i>').join('')}</div>
    <button class="story-x" data-s="close" aria-label="Cerrar">✕</button>
    <div class="story-stage"><canvas width="${W}" height="${H}"></canvas>
      <button class="story-hit l" data-s="prev" aria-label="Anterior"></button><button class="story-hit r" data-s="next" aria-label="Siguiente"></button></div>
    <div class="story-bot"><button class="btn dark" data-s="video" hidden>▶ Ver el video</button><button class="btn" data-s="save">⬇ Guardar placa</button></div>`;
  document.body.append(el);
  const canvas = el.querySelector('canvas'), c = canvas.getContext('2d'), bars = [...el.querySelectorAll('.story-bars i')], vbtn = el.querySelector('[data-s=video]');
  const show = () => {
    slides[i].draw(c);
    bars.forEach((b, k) => b.classList.toggle('on', k <= i));
    const v = slides[i].video; vbtn.hidden = !(v && v.video_path && videoUrl(v.video_path));
    canvas.classList.remove('pop'); void canvas.offsetWidth; canvas.classList.add('pop');
  };
  const onKey = e => { if (e.key === 'ArrowRight') go(1); if (e.key === 'ArrowLeft') go(-1); if (e.key === 'Escape') close(); };
  const close = () => { document.removeEventListener('keydown', onKey); el.remove(); };
  const go = n => { if (i + n >= slides.length) return close(); i = Math.max(0, i + n); show(); };
  document.addEventListener('keydown', onKey);
  el.addEventListener('click', e => {
    const s = e.target.closest('[data-s]')?.dataset.s;
    if (s === 'close') close();
    if (s === 'next') go(1);
    if (s === 'prev') go(-1);
    if (s === 'video') window.open(videoUrl(slides[i].video.video_path), '_blank');
    if (s === 'save') canvas.toBlob(async blob => {
      const name = `flexiones-del-mes-${ym}-${String(i + 1).padStart(2, '0')}-${slides[i].name}.png`;
      const file = new File([blob], name, { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch (err) { if (err.name === 'AbortError') return; } }
      const link = document.createElement('a'); link.href = URL.createObjectURL(blob); link.download = name; link.click();
      toast('Placa guardada');
    }, 'image/png');
  });
  show();
  return { slides, canvas };
}
