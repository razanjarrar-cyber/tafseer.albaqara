// تفسير سورة البقرة — تطبيق ويب تقدّمي
const $ = (s, el = document) => el.querySelector(s);
const ar = n => Number(n).toLocaleString('ar-EG');
const JUZ_NAMES = { 1: 'الجزء الأول', 2: 'الجزء الثاني', 3: 'الجزء الثالث' };
const SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2];

let AYAT = [];          // [{n,t,p,j}]
let CLIPS = [];         // [{id,title,from,to,src,speaker,added,duration}]
let MISC = [];          // tafseer from other surahs: [{id,surah,from,to,src,title,speaker,duration,added,pinned}]
let SURAHS = [];        // [[name, ayahCount]] for surahs 1..114
let current = null;     // clip being played

const audio = $('#audio');
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};

/* ---------- data ---------- */
async function loadData() {
  AYAT = await (await fetch('data/ayat.json')).json();
  let local = [];
  try { local = await (await fetch('data/clips.json', { cache: 'no-cache' })).json(); } catch {}
  CLIPS = local.map(c => ({ ...c, origin: 'repo' }));
  try { SURAHS = await (await fetch('data/surahs.json')).json(); } catch {}
  try { MISC = (await (await fetch('data/misc.json', { cache: 'no-cache' })).json()).map(c => ({ ...c, origin: 'repo' })); } catch {}
  render();
}

function sortClips() {
  CLIPS.sort((a, b) => a.from - b.from || a.to - b.to || String(a.added || '').localeCompare(String(b.added || '')));
}
const clipsFor = n => CLIPS.filter(c => c.from <= n && n <= c.to);
const isMisc = c => 'surah' in c;   // misc items always carry a surah key (null when no surah was chosen)
const allClips = () => CLIPS.concat(MISC);
const surahName = n => (SURAHS[n - 1] || [`رقم ${n}`])[0];
const ayatText = c => !c.from ? '' : c.from === c.to ? `الآية ${ar(c.from)}` : `الآيات ${ar(c.from)}–${ar(c.to)}`;
const rangeText = c => isMisc(c) ? [c.surah ? `سورة ${surahName(c.surah)}` : '', c.surah ? ayatText(c) : ''].filter(Boolean).join(' · ') : ayatText(c);
const shareText = c => isMisc(c) ? (c.surah ? `تفسير ${rangeText(c)}` : clipTitle(c)) : `تفسير سورة البقرة — ${rangeText(c)}`;
const pagesFor = c => isMisc(c) ? [] : [...new Set(AYAT.filter(a => a.n >= c.from && a.n <= c.to).map(a => a.p))];
const clipTitle = c => c.title || (rangeText(c) ? `تفسير ${rangeText(c)}` : 'تفسير');
const fmt = s => { if (!isFinite(s)) return '0:00'; s = Math.floor(s); const m = Math.floor(s / 60), x = s % 60; return `${m}:${String(x).padStart(2, '0')}`; };

/* ---------- render ---------- */
function render() {
  sortClips();
  const covered = new Set(); CLIPS.forEach(c => { for (let i = c.from; i <= c.to; i++) covered.add(i); });
  $('#stats').textContent = `${ar(CLIPS.length)} تسجيل · ${ar(covered.size)} من ${ar(286)} آية مغطاة`;
  renderTree(); renderList(); renderMisc(); renderSaved();
}

function renderTree() {
  const open = new Set([...document.querySelectorAll('#tree details[open]')].map(d => d.dataset.key));
  const root = $('#tree'); root.innerHTML = '';
  for (const j of [1, 2, 3]) {
    const ayat = AYAT.filter(a => a.j === j);
    const jClips = CLIPS.filter(c => c.to >= ayat[0].n && c.from <= ayat.at(-1).n);
    const jd = el('details', { class: 'juz', 'data-key': 'j' + j });
    if (open.has('j' + j) || (!open.size && j === 1)) jd.open = true;
    jd.append(summary(JUZ_NAMES[j], `الآيات ${ar(ayat[0].n)}–${ar(ayat.at(-1).n)}`, jClips.length));
    const pages = [...new Set(ayat.map(a => a.p))];
    for (const p of pages) {
      const pa = ayat.filter(a => a.p === p);
      const pClips = CLIPS.filter(c => c.to >= pa[0].n && c.from <= pa.at(-1).n);
      const pd = el('details', { 'data-key': 'p' + p });
      if (open.has('p' + p)) pd.open = true;
      pd.append(summary(`صفحة ${ar(p)}`, `الآيات ${ar(pa[0].n)}–${ar(pa.at(-1).n)}`, pClips.length));
      // build ayat lazily on first open
      pd.addEventListener('toggle', () => { if (pd.open && !pd.dataset.built) buildAyat(pd, pa); });
      if (pd.open) buildAyat(pd, pa);
      jd.append(pd);
    }
    root.append(jd);
  }
}
function buildAyat(pd, pa) {
  pd.dataset.built = 1;
  for (const a of pa) {
    const n = clipsFor(a.n).length;
    const row = el('div', { class: 'ayah' + (n ? ' has' : ''), role: 'button', tabindex: 0 });
    row.append(el('span', { class: 'num' }, ar(a.n)), el('span', { class: 't' }, a.t),
      el('span', { class: 'badge' + (n ? '' : ' empty') }, n ? `${ar(n)} 🎧` : '—'));
    row.onclick = () => openAyah(a);
    pd.append(row);
  }
}
function summary(title, sub, count) {
  const s = el('summary');
  const m = el('span', { class: 'sum-main' }, title); m.append(el('span', { class: 'sum-sub' }, sub));
  s.append(m, el('span', { class: 'badge' + (count ? '' : ' empty') }, count ? `${ar(count)} تسجيل` : 'لا يوجد بعد'));
  return s;
}

function renderList() {
  const root = $('#list'); root.innerHTML = '';
  if (!CLIPS.length) { root.append(el('p', { class: 'empty-note' }, 'لا توجد تسجيلات بعد.')); return; }
  let lastJ = 0;
  for (const c of CLIPS) {
    const j = AYAT[c.from - 1].j;
    if (j !== lastJ) { root.append(el('h3', { class: 'group-h' }, JUZ_NAMES[j])); lastJ = j; }
    root.append(clipCard(c));
  }
}
function clipCard(c) {
  const card = el('div', { class: 'clip' + (current && current.id === c.id ? ' current' : ''), 'data-clip': c.id });
  const main = el('button', { class: 'clip-main' });
  const info = el('span', { class: 'info' });
  info.append(el('strong', {}, clipTitle(c)),
    el('span', { class: 'muted' }, [rangeText(c), pagesFor(c).length ? `صفحة ${pagesFor(c).map(ar).join('، ')}` : '', c.speaker, c.duration ? fmt(c.duration) : ''].filter(Boolean).join(' · ')));
  main.append(el('span', { class: 'play-ic' }, '▶'), info);
  main.onclick = () => { closeDialogs(); play(c, true); };
  card.append(main);
  const star = isMisc(c) && starButton(c); if (star) card.append(star);
  if (isAdmin()) { const ed = el('button', { class: 'edit-btn', title: 'تعديل أو حذف', 'aria-label': 'تعديل أو حذف' }, '✎'); ed.onclick = e => { e.stopPropagation(); openEdit(c); }; card.append(ed); }
  card.append(dlButton(c));
  return card;
}

/* ---------- miscellaneous tafseer (other surahs): search + admin-pinned items on top ---------- */
// Arabic-insensitive matching: no tashkeel, unified alef/ya/ta marbuta, Arabic digits -> western
const norm = s => String(s || '').replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '').replace(/[أإآٱ]/g, 'ا')
  .replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[٠-٩]/g, d => d.charCodeAt(0) - 1632).toLowerCase();
const miscSorted = () => [...MISC].sort((a, b) => !!b.pinned - !!a.pinned || (a.surah || 999) - (b.surah || 999) || a.from - b.from || a.to - b.to);
function miscMatches(c, q) {
  const hay = norm(`${c.surah ? 'سورة ' + surahName(c.surah) : ''} ${c.title} ${c.speaker}`);
  return norm(q).split(/\s+/).filter(Boolean).every(t => /^\d+$/.test(t) ? (c.surah && c.from <= +t && +t <= c.to) || c.surah === +t || hay.includes(t) : hay.includes(t));
}
function renderMisc() {
  const root = $('#miscList'); if (!root) return; root.innerHTML = '';
  const q = $('#miscSearch').value.trim();
  const items = miscSorted().filter(c => !q || miscMatches(c, q));
  if (!MISC.length) { root.append(el('p', { class: 'empty-note' }, isAdmin() ? 'لا توجد مواضع متفرقة بعد. اضغط "＋ إضافة" لرفع أول تسجيل.' : 'لا توجد مواضع متفرقة بعد.')); return; }
  if (!items.length) { root.append(el('p', { class: 'empty-note' }, `لا توجد نتائج لـ "${q}".`)); return; }
  let last = null;
  for (const c of items) {
    const g = c.pinned ? '★ المثبّتة' : c.surah ? `سورة ${surahName(c.surah)}` : 'مواضع عامة';
    if (g !== last) { root.append(el('h3', { class: 'group-h' + (c.pinned ? ' pin-h' : '') }, g)); last = g; }
    root.append(clipCard(c));
  }
}
$('#miscSearch').addEventListener('input', renderMisc);
function starButton(c) {
  const on = !!c.pinned;
  if (!isAdmin()) return on ? el('span', { class: 'star on', 'aria-label': 'مثبّت' }, '★') : null;
  const b = el('button', { class: 'star admin' + (on ? ' on' : ''), title: on ? 'إلغاء التثبيت' : 'تثبيت في الأعلى', 'aria-label': on ? 'إلغاء التثبيت' : 'تثبيت في الأعلى' }, on ? '★' : '☆');
  b.onclick = e => { e.stopPropagation(); togglePin(c); };
  return b;
}
async function togglePin(c) {
  const on = !c.pinned;
  c.pinned = on; renderMisc();
  try {
    await commitJSON('data/misc.json', list => { const x = list.find(i => i.id === c.id); if (x) x.pinned = on; return list; },
      `${on ? 'Pin' : 'Unpin'} ${c.id}`);
    toast(on ? 'تم التثبيت في الأعلى ✓ يظهر للجميع خلال دقيقتين.' : 'تم إلغاء التثبيت ✓');
  } catch (err) { c.pinned = !on; renderMisc(); toast('تعذّر الحفظ: ' + err.message); }
}

function openAyah(a) {
  $('#ayahSheetTitle').textContent = `الآية ${ar(a.n)} · صفحة ${ar(a.p)}`;
  $('#ayahSheetText').textContent = a.t;
  const box = $('#ayahSheetClips'); box.innerHTML = '';
  const cs = clipsFor(a.n);
  if (!cs.length) box.append(el('p', { class: 'empty-note' }, 'لا يوجد تسجيل لهذه الآية بعد.'));
  cs.forEach(c => box.append(clipCard(c)));
  $('#ayahSheet').showModal();
}

/* ---------- player ---------- */
function play(c, expand) {
  if (!current || current.id !== c.id) {
    current = c;
    audio.src = c.src;
    offlineURL(c).then(u => { if (u && current === c) { const t = audio.currentTime, p = !audio.paused; audio.src = u; if (t) audio.currentTime = t; if (p) audio.play().catch(() => {}); } });
    audio.playbackRate = store.get('speed', 1);
    const pos = store.get('pos:' + c.id, 0);
    audio.addEventListener('loadedmetadata', () => { if (pos && pos < audio.duration - 5) audio.currentTime = pos; }, { once: true });
    $('#pTitle').textContent = $('#mTitle').textContent = clipTitle(c);
    $('#pRange').textContent = $('#mRange').textContent = rangeText(c);
    buildPages(c);
    setMediaSession(c);
    history.replaceState(null, '', '#clip=' + encodeURIComponent(c.id));
    renderList(); renderMisc(); paintPlayerDl();
  }
  audio.play().catch(() => {});
  $('#mini').hidden = false;
  if (expand) showPlayer(true);
}
const quranCache = {};
const surahText = n => quranCache[n] || (quranCache[n] = fetch(`data/quran/${n}.json`).then(r => r.json()).catch(() => { delete quranCache[n]; return []; }));
function buildPages(c) {
  const box = $('#pages'), dots = $('#pageDots'); box.innerHTML = ''; dots.innerHTML = '';
  if (isMisc(c)) {
    dots.hidden = true;
    const f = el('figure', { class: 'surah-text' });
    if (!c.surah) { f.append(el('h3', {}, clipTitle(c)), el('figcaption', {}, c.speaker || '')); box.append(f); return; }
    f.append(el('h3', {}, `سورة ${surahName(c.surah)}`), el('figcaption', {}, ayatText(c)));
    const t = el('p', { class: 'ayah-text' }); f.append(t); box.append(f);
    surahText(c.surah).then(vs => {
      if (current !== c) return;
      vs.slice(c.from - 1, c.to).forEach((v, i) => { t.append(v + ' '); t.append(el('span', { class: 'ayah-no' }, `﴿${ar(c.from + i)}﴾`), ' '); });
    });
    return;
  }
  const ps = pagesFor(c);
  ps.forEach((p, i) => {
    const f = el('figure');
    f.append(el('img', { src: `pages/${String(p).padStart(2, '0')}.webp`, alt: `صفحة ${p} من المصحف`, loading: i ? 'lazy' : 'eager' }),
      el('figcaption', {}, `صفحة ${ar(p)}`));
    box.append(f); dots.append(el('span', { class: i ? '' : 'on' }));
  });
  dots.hidden = ps.length < 2;
  box.scrollLeft = 0;
}
$('#pages').addEventListener('scroll', () => {
  const box = $('#pages'); const i = Math.round(Math.abs(box.scrollLeft) / box.clientWidth);
  [...$('#pageDots').children].forEach((d, k) => d.classList.toggle('on', k === i));
}, { passive: true });

function showPlayer(on) { $('#player').hidden = !on; document.body.style.overflow = on ? 'hidden' : ''; }
$('#playerMin').onclick = () => showPlayer(false);
$('#mini').onclick = e => { if (!e.target.closest('#miniPlay')) showPlayer(true); };
const toggle = () => audio.paused ? audio.play() : audio.pause();
$('#play').onclick = toggle; $('#miniPlay').onclick = toggle;
$('#back').onclick = () => audio.currentTime = Math.max(0, audio.currentTime - 15);
$('#fwd').onclick = () => audio.currentTime = Math.min(audio.duration || 0, audio.currentTime + 15);
$('#speed').onclick = () => {
  const i = (SPEEDS.indexOf(audio.playbackRate) + 1) % SPEEDS.length;
  audio.playbackRate = SPEEDS[i]; store.set('speed', SPEEDS[i]); updateSpeed();
};
const updateSpeed = () => $('#speed').textContent = `${audio.playbackRate}×`;
audio.addEventListener('ratechange', updateSpeed);
$('#next').onclick = () => { const L = current && isMisc(current) ? miscSorted() : CLIPS; const i = L.findIndex(c => c.id === current?.id); if (L[i + 1]) play(L[i + 1]); };
$('#seek').oninput = e => { if (audio.duration) audio.currentTime = e.target.value / 1000 * audio.duration; };
audio.addEventListener('timeupdate', () => {
  const r = audio.duration ? audio.currentTime / audio.duration : 0;
  $('#seek').value = r * 1000; $('#mProg').style.width = r * 100 + '%';
  $('#tCur').textContent = fmt(audio.currentTime); $('#tDur').textContent = fmt(audio.duration);
  if (current && Math.floor(audio.currentTime) % 5 === 0) store.set('pos:' + current.id, audio.currentTime);
});
const playState = () => { const p = audio.paused ? '▶' : '❚❚'; $('#play').textContent = p; $('#miniPlay').textContent = p; };
audio.addEventListener('play', playState); audio.addEventListener('pause', playState);
audio.addEventListener('ended', () => { if (current) store.set('pos:' + current.id, 0); });

function setMediaSession(c) {
  if (!('mediaSession' in navigator)) return;
  navigator.mediaSession.metadata = new MediaMetadata({ title: clipTitle(c), artist: c.speaker || (isMisc(c) ? 'تفسير' : 'تفسير سورة البقرة'), album: rangeText(c),
    artwork: [{ src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' }] });
  navigator.mediaSession.setActionHandler('seekbackward', () => $('#back').click());
  navigator.mediaSession.setActionHandler('seekforward', () => $('#fwd').click());
  navigator.mediaSession.setActionHandler('nexttrack', () => $('#next').click());
}

/* ---------- offline downloads (kept in the app's own storage) ---------- */
const OFF = 'tafseer-offline';
const SAVED_KEY = 'saved';
let saved = store.get(SAVED_KEY, {});          // id -> {size, at}
const downloading = {};                       // id -> percent
const ICON_DL = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 18a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 8.5a4 4 0 0 1-.5 9.5"/><path d="M12 11v8m-3-3 3 3 3-3"/></svg>';
const ICON_OK = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 18a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 8.5a4 4 0 0 1-.5 9.5"/><path d="m9 15 2.2 2.2L15.5 13"/></svg>';
const absURL = u => new URL(u, location.href).href;
async function offlineBlob(c) {
  if (!saved[c.id] || !('caches' in window)) return null;
  try { const r = await (await caches.open(OFF)).match(absURL(c.src)); return r ? await r.blob() : null; } catch { return null; }
}
async function offlineURL(c) { const b = await offlineBlob(c); return b ? URL.createObjectURL(b) : null; }
function dlButton(c) {
  const b = el('button', { class: 'dl-btn', 'data-dl': c.id, 'aria-label': 'تنزيل للاستماع دون إنترنت' });
  paintDl(b, c.id);
  b.onclick = e => { e.stopPropagation(); saved[c.id] ? confirmRemove(c) : download(c); };
  return b;
}
function paintDl(b, id) {
  b.classList.toggle('saved', !!saved[id]); b.classList.toggle('busy', id in downloading);
  if (id in downloading) { b.innerHTML = `<span class="pct">${downloading[id]}%</span>`; b.title = 'جاري التنزيل'; }
  else { b.innerHTML = saved[id] ? ICON_OK : ICON_DL; b.title = saved[id] ? 'محفوظ على الجهاز' : 'تنزيل للاستماع دون إنترنت'; }
}
const repaint = id => { document.querySelectorAll(`[data-dl="${CSS.escape(id)}"]`).forEach(b => paintDl(b, id)); paintPlayerDl(); };
function paintPlayerDl() { if (current) { const b = $('#pDl'); b.setAttribute('data-dl', current.id); paintDl(b, current.id); } }
$('#pDl').onclick = () => current && (saved[current.id] ? confirmRemove(current) : download(current));
async function download(c) {
  if (c.id in downloading) return;
  if (!navigator.onLine) return toast('لا يوجد اتصال بالإنترنت الآن.');
  downloading[c.id] = 0; repaint(c.id);
  try {
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    const res = await fetch(c.src, { cache: 'no-store' });
    if (!res.ok) throw new Error(res.status);
    const total = +res.headers.get('content-length') || 0, reader = res.body.getReader(), parts = []; let got = 0;
    for (;;) {
      const { done, value } = await reader.read(); if (done) break;
      parts.push(value); got += value.length;
      if (total) { const p = Math.floor(got / total * 100); if (p !== downloading[c.id]) { downloading[c.id] = p; repaint(c.id); } }
    }
    const blob = new Blob(parts, { type: res.headers.get('content-type') || 'audio/mp4' });
    const cache = await caches.open(OFF);
    await cache.put(absURL(c.src), new Response(blob, { headers: { 'Content-Type': blob.type, 'Content-Length': blob.size } }));
    // the mushaf pages for this clip, so they show offline too
    await Promise.all(pagesFor(c).map(p => cache.add(absURL(`pages/${String(p).padStart(2, '0')}.webp`)).catch(() => {})));
    if (isMisc(c) && c.surah) await cache.add(absURL(`data/quran/${c.surah}.json`)).catch(() => {}); // ayah text shown in the player
    saved[c.id] = { size: blob.size, at: Date.now() }; store.set(SAVED_KEY, saved);
    toast('تم الحفظ للاستماع دون إنترنت ✓');
  } catch (e) {
    toast(/quota/i.test(e.name + e.message) ? 'لا توجد مساحة كافية على الجهاز. احذف بعض المحفوظات.' : 'تعذّر التنزيل، حاول مرة أخرى.');
  }
  delete downloading[c.id]; repaint(c.id); renderSaved();
}
async function removeSaved(ids) {
  try {
    const cache = await caches.open(OFF);
    for (const id of ids) { const c = allClips().find(x => x.id === id); if (c) await cache.delete(absURL(c.src)); delete saved[id]; }
  } catch {}
  store.set(SAVED_KEY, saved); ids.forEach(repaint); renderSaved();
}
function confirmRemove(c) { if (confirm(`حذف "${clipTitle(c)}" من المحفوظات على الجهاز؟`)) removeSaved([c.id]); }
const fmtSize = n => n >= 1048576 ? `${(n / 1048576).toLocaleString('ar-EG', { maximumFractionDigits: 1 })} ميجا` : `${Math.ceil(n / 1024).toLocaleString('ar-EG')} كيلو`;
async function renderSaved() {
  const root = $('#saved'); if (!root) return; root.innerHTML = '';
  const ids = Object.keys(saved).filter(id => allClips().some(c => c.id === id));
  const used = ids.reduce((s, id) => s + (saved[id].size || 0), 0);
  const head = el('div', { class: 'saved-head' });
  let free = '';
  try { const est = await navigator.storage.estimate(); if (est.quota) free = ` · المساحة المتاحة للتطبيق ${fmtSize(Math.max(0, est.quota - est.usage))}`; } catch {}
  head.append(el('p', {}, `${ar(ids.length)} تسجيل محفوظ · ${fmtSize(used)}${free}`));
  if (ids.length) { const all = el('button', { class: 'pill danger' }, 'حذف الكل'); all.onclick = () => confirm('حذف كل التسجيلات المحفوظة من الجهاز؟') && removeSaved(ids); head.append(all); }
  root.append(head);
  if (!ids.length) { root.append(el('p', { class: 'empty-note' }, 'لا توجد تسجيلات محفوظة بعد. اضغط على أيقونة السحابة بجانب أي تسجيل لحفظه والاستماع له دون إنترنت.')); return; }
  allClips().filter(c => saved[c.id]).forEach(c => {
    const card = clipCard(c);
    const del = el('button', { class: 'dl-btn del', 'aria-label': 'حذف من الجهاز', title: 'حذف من الجهاز' }, '🗑');
    del.onclick = e => { e.stopPropagation(); confirmRemove(c); };
    card.querySelector('.muted').textContent += ` · ${fmtSize(saved[c.id].size)}`;
    card.replaceChild(del, card.querySelector('.dl-btn'));
    root.append(card);
  });
}
let toastT;
function toast(t) { const d = $('#toast'); d.textContent = t; d.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => d.hidden = true, 3500); }
const netState = () => document.body.classList.toggle('offline', !navigator.onLine);
addEventListener('online', netState); addEventListener('offline', netState); netState();

/* ---------- share ---------- */
const clipUrl = c => location.origin + location.pathname + '#clip=' + encodeURIComponent(c.id);
$('#pShare').onclick = () => { $('#shareMsg').textContent = ''; $('#shareSheet').showModal(); };
$('#shareLink').onclick = async () => {
  const c = current, data = { title: clipTitle(c), text: shareText(c), url: clipUrl(c) };
  if (navigator.share) { try { await navigator.share(data); } catch {} } else { copy(data.url); }
};
$('#copyLink').onclick = () => copy(clipUrl(current));
$('#shareFile').onclick = async () => {
  const c = current; $('#shareMsg').textContent = 'جاري تجهيز الملف…';
  try {
    const blob = (await offlineBlob(c)) || await (await fetch(c.src)).blob();
    const ext = (blob.type.split('/')[1] || 'm4a').replace('mpeg', 'mp3').replace('mp4', 'm4a');
    const file = new File([blob], `${isMisc(c) && !c.surah ? clipTitle(c) : `تفسير ${isMisc(c) ? surahName(c.surah) : 'البقرة'} ${c.from}-${c.to}`}.${ext}`.replace(/[\\/:*?"<>|]/g, '-'), { type: blob.type || 'audio/mp4' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: clipTitle(c), text: shareText(c) });
      $('#shareMsg').textContent = '';
    } else {
      const a = el('a', { href: URL.createObjectURL(blob), download: file.name }); a.click();
      $('#shareMsg').textContent = 'تم تنزيل الملف، يمكنك إرساله من التنزيلات.';
    }
  } catch (e) { $('#shareMsg').textContent = 'تعذّرت مشاركة الملف.'; }
};
async function copy(t) { try { await navigator.clipboard.writeText(t); $('#shareMsg').textContent = 'تم نسخ الرابط ✓'; } catch { prompt('انسخ الرابط:', t); } }

/* ---------- admin (uploads commit straight to the GitHub repo) ---------- */
const REPO = 'razanjarrar-cyber/tafseer.albaqara', BRANCH = 'main';
const GH = 'https://api.github.com/repos/' + REPO;
let ghToken = '';
const adminToken = () => ghToken;
const isAdmin = () => !!ghToken;
const ADMIN_DOMAIN = '@tafseer-albaqara.app';
// Firebase is served from our own site (vendor/) so blockers, DNS filters or old certificates that stop
// www.gstatic.com on some devices can't break login; the Google CDN stays as a fallback.
const FB_SOURCES = ['/vendor/firebase-10.12.2/', 'https://www.gstatic.com/firebasejs/10.12.2/'];
let fbx = null; // lazily loaded Firebase auth + firestore
async function loadFirebaseModules() {
  let last;
  for (const base of FB_SOURCES) {
    try { return await Promise.all(['app', 'auth', 'firestore'].map(n => import(base + 'firebase-' + n + '.js'))); }
    catch (e) { last = e; }
  }
  throw Object.assign(new Error('module-load'), { code: 'module-load', cause: last });
}
async function firebase() {
  if (fbx) return fbx;
  const [{ initializeApp }, au, fs] = await loadFirebaseModules();
  const cfg = await (await fetch('/__/firebase/init.json')).json();
  const app = initializeApp(cfg);
  fbx = { au, fs, auth: au.getAuth(app), db: fs.getFirestore(app) };
  return fbx;
}
// The GitHub key lives in Firestore at admin/github; rules let only the admin account read or write it.
async function loadKey() {
  const { fs, db } = await firebase();
  const snap = await Promise.race([fs.getDoc(fs.doc(db, 'admin', 'github')),
    new Promise((_, rej) => setTimeout(() => rej(Object.assign(new Error('no-firestore'), { code: 'no-firestore' })), 12000))]);
  return snap.exists() ? snap.data().token : '';
}
const b64 = buf => { let s = ''; const b = new Uint8Array(buf); for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };
const utf8b64 = str => b64(new TextEncoder().encode(str));
async function gh(path, opts = {}) {
  const r = await fetch(GH + path, { ...opts, headers: { Authorization: 'Bearer ' + adminToken(), Accept: 'application/vnd.github+json', ...(opts.headers || {}) } });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).message || r.status);
  return r.json();
}
let updateAdminUI = function () {
  $('#adminBtn').hidden = !isAdmin();
  $('#miscAdd').hidden = !isAdmin();
  $('#adminLink').textContent = isAdmin() ? 'تسجيل خروج الأدمن' : 'دخول الأدمن';
  if (AYAT.length) renderList(); renderMisc();
}
async function verifyToken(t) {
  const r = await fetch(GH, { headers: { Authorization: 'Bearer ' + t, Accept: 'application/vnd.github+json' } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.permissions || !j.permissions.push) throw new Error('المفتاح لا يملك صلاحية الكتابة على المستودع');
}
$('#adminLink').onclick = async () => {
  if (isAdmin()) {
    if (confirm('تسجيل الخروج من حساب المشرف على هذا الجهاز؟')) { const { au, auth } = await firebase(); await au.signOut(auth); ghToken = ''; updateAdminUI(); }
    return;
  }
  $('#loginMsg').textContent = ''; $('#loginForm').hidden = false; $('#keyForm').hidden = true; $('#loginSheet').showModal();
};
$('#loginForm').onsubmit = async e => {
  e.preventDefault();
  const f = new FormData(e.target); let user = f.get('user').trim().toLowerCase();
  if (!user.includes('@')) user += ADMIN_DOMAIN;
  const msg = t => $('#loginMsg').textContent = t;
  msg('جاري الدخول…');
  try {
    const { au, auth } = await firebase();
    await au.signInWithEmailAndPassword(auth, user, f.get('pass'));
    e.target.reset();
    await afterSignIn();
  } catch (err) {
    const c = err.code || '';
    msg(/invalid-credential|wrong-password|user-not-found|invalid-email/.test(c) ? 'اسم المستخدم أو كلمة المرور غير صحيحة.'
      : /too-many-requests/.test(c) ? 'محاولات كثيرة، حاول بعد قليل.'
      : /permission-denied/.test(c) ? 'هذا الحساب ليس حساب الأدمن، أو قواعد Firestore لم تُضبط بعد.'
      : /module-load/.test(c) ? 'تعذّر تحميل ملفات الدخول على هذا الجهاز. تأكد من الاتصال بالإنترنت وأغلق التطبيق وافتحه من جديد، وإن استمر حدِّث المتصفح.'
      : /no-firestore|unavailable|failed-precondition/.test(c) ? 'تم الدخول، لكن قاعدة بيانات Firestore غير مفعّلة بعد في Firebase.' : 'تعذّر الدخول: ' + (err.message || c));
  }
};
async function afterSignIn() {
  const t = await loadKey();
  if (t) { ghToken = t; updateAdminUI(); hideWelcome(); $('#loginSheet').close(); return; }
  // first time: ask once for the GitHub key and keep it in Firestore
  $('#loginForm').hidden = true; $('#keyForm').hidden = false; $('#keyMsg').textContent = '';
}
$('#keyForm').onsubmit = async e => {
  e.preventDefault();
  const t = new FormData(e.target).get('token').trim();
  $('#keyMsg').textContent = 'جاري التحقق…';
  try {
    await verifyToken(t);
    const { fs, db } = await firebase();
    await fs.setDoc(fs.doc(db, 'admin', 'github'), { token: t, updated: new Date().toISOString() });
    ghToken = t; updateAdminUI(); hideWelcome(); e.target.reset(); $('#loginSheet').close();
  } catch (err) { $('#keyMsg').textContent = 'تعذّر الحفظ: ' + (err.message || err.code); }
};
// keep the admin signed in across visits
(async () => {
  try {
    const { au, auth } = await firebase();
    au.onAuthStateChanged(auth, async u => {
      if (u && !ghToken) { try { ghToken = await loadKey(); } catch {} updateAdminUI(); }
    });
  } catch {}
})();
$('#adminBtn').onclick = () => {
  if (store.get('tab') === 'misc') return openMiscSheet();
  const last = CLIPS.reduce((m, c) => Math.max(m, c.to), 0);
  const f = $('#uploadForm');
  $('#upMsg').textContent = ''; $('#adminSheet').showModal();
};
$('#uploadForm').onsubmit = async e => {
  e.preventDefault();
  const form = e.target, f = new FormData(form), file = f.get('file');
  const from = +f.get('from') || 0, to = +f.get('to') || 0, auto = !from && !to;
  const msg = t => $('#upMsg').textContent = t;
  if (!auto && (!from || !to)) return msg('اكتب رقم أول آية وآخر آية، أو اتركهما فارغين للتحديد التلقائي.');
  if (from > to) return msg('رقم "من" يجب ألا يكون أكبر من "إلى".');
  if (file.size > 95 * 1024 * 1024) return msg('الملف أكبر من 95 ميجا.');
  const btn = form.querySelector('button[type=submit]'); btn.disabled = true;
  try {
    const ext = (file.name.split('.').pop() || 'm4a').toLowerCase().replace('mp4', 'm4a');
    const meta = { title: f.get('title') || '', speaker: f.get('speaker') || '' };
    if (auto) {
      const name = new Date().toISOString().replace(/[:.]/g, '-') + '.' + ext;
      msg('جاري رفع الملف الصوتي…');
      await gh('/contents/audio/inbox/' + name + '.json', { method: 'PUT', body: JSON.stringify({ message: 'Recording info ' + name, content: utf8b64(JSON.stringify(meta)), branch: BRANCH }) });
      await gh('/contents/audio/inbox/' + name, { method: 'PUT', body: JSON.stringify({ message: 'New recording ' + name + ' (detect ayat)', content: b64(await file.arrayBuffer()), branch: BRANCH }) });
      form.reset(); msg('تم الرفع ✓ سيتم تحديد الآيات تلقائياً، ويظهر التسجيل في مكانه خلال 10 دقائق تقريباً.');
      btn.disabled = false; return;
    }
    const base = from === to ? `${from}` : `${from}-${to}`;
    let id = base; let n = 2; while (CLIPS.some(c => c.id === id)) id = `${base}_${n++}`;
    const path = `audio/${id}.${ext}`;
    msg('جاري قراءة الملف…');
    const duration = await new Promise(r => { const a = new Audio(); a.preload = 'metadata'; a.src = URL.createObjectURL(file); a.onloadedmetadata = () => r(Math.round(a.duration) || null); a.onerror = () => r(null); });
    msg('جاري رفع الملف الصوتي…');
    await gh('/contents/' + path, { method: 'PUT', body: JSON.stringify({ message: `Add recording ${id} (ayat ${from}-${to})`, content: b64(await file.arrayBuffer()), branch: BRANCH }) });
    msg('جاري تحديث قائمة التسجيلات…');
    const clip = { id, from, to, src: path, ...meta, duration, added: new Date().toISOString().slice(0, 10) };
    for (let attempt = 0; attempt < 3; attempt++) {
      const cur = await gh('/contents/data/clips.json?ref=' + BRANCH, { cache: 'no-store' });
      const list = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(cur.content.replace(/\n/g, '')), c => c.charCodeAt(0))));
      list.push(clip); list.sort((a, b) => a.from - b.from || a.to - b.to);
      try {
        await gh('/contents/data/clips.json', { method: 'PUT', body: JSON.stringify({ message: `List recording ${id}`, content: utf8b64(JSON.stringify(list, null, 2) + '\n'), sha: cur.sha, branch: BRANCH }) });
        break;
      } catch (err) { if (attempt === 2) throw err; }
    }
    CLIPS.push({ ...clip, src: URL.createObjectURL(file), repoSrc: path, origin: 'local' }); render();
    form.reset(); msg('تم الرفع ✓ سيظهر للجميع خلال دقيقتين تقريباً.');
  } catch (err) { msg('فشل الرفع: ' + err.message); }
  btn.disabled = false;
};

// read-modify-write a JSON file in the repo, retrying if someone else changed it meanwhile
async function commitJSON(path, mutate, message) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const cur = await gh(`/contents/${path}?ref=${BRANCH}`, { cache: 'no-store' });
    const list = mutate(JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(cur.content.replace(/\n/g, '')), c => c.charCodeAt(0)))));
    try {
      return await gh('/contents/' + path, { method: 'PUT', body: JSON.stringify({ message, content: utf8b64(JSON.stringify(list, null, 2) + '\n'), sha: cur.sha, branch: BRANCH }) });
    } catch (err) { if (attempt === 2) throw err; }
  }
}
const fileDuration = file => new Promise(r => { const a = new Audio(); a.preload = 'metadata'; a.src = URL.createObjectURL(file); a.onloadedmetadata = () => r(Math.round(a.duration) || null); a.onerror = () => r(null); });
function openMiscSheet() {
  const sel = $('#miscSurah');
  if (!sel.options.length) { sel.append(el('option', { value: '' }, '— بدون سورة —')); SURAHS.forEach(([name], i) => { if (i !== 1) sel.append(el('option', { value: i + 1 }, `${ar(i + 1)}. ${name}`)); }); }
  sel.value = store.get('miscSurah', 3); sel.onchange();
  $('#miscMsg').textContent = ''; $('#miscSheet').showModal();
}
$('#miscSurah').onchange = () => {
  const v = $('#miscSurah').value, n = (SURAHS[v - 1] || [0, 286])[1];
  $('#miscForm').querySelectorAll('[type=number]').forEach(i => { i.max = n; i.disabled = !v; i.required = !!v; if (!v) i.value = ''; i.placeholder = v ? `1–${ar(n)}` : 'بدون سورة'; });
};
$('#miscAdd').onclick = openMiscSheet;
$('#miscForm').onsubmit = async e => {
  e.preventDefault();
  const form = e.target, f = new FormData(form), file = f.get('file');
  const surah = +f.get('surah'), from = +f.get('from'), to = +f.get('to'), max = (SURAHS[surah - 1] || [0, 286])[1];
  const msg = t => $('#miscMsg').textContent = t;
  if (!surah && !String(f.get('title') || '').trim()) return msg('بدون سورة: اكتب عنواناً للتسجيل ليسهل العثور عليه.');
  if (surah && (!from || !to)) return msg('اكتب رقم أول آية وآخر آية.');
  if (from > to) return msg('رقم "من" يجب ألا يكون أكبر من "إلى".');
  if (to > max) return msg(`سورة ${surahName(surah)} فيها ${ar(max)} آية فقط.`);
  if (file.size > 95 * 1024 * 1024) return msg('الملف أكبر من 95 ميجا.');
  const btn = form.querySelector('button[type=submit]'); btn.disabled = true;
  try {
    store.set('miscSurah', surah || '');
    const ext = (file.name.split('.').pop() || 'm4a').toLowerCase().replace('mp4', 'm4a');
    const base = surah ? `s${surah}-${from}` + (from === to ? '' : `-${to}`) : `m-${new Date().toISOString().slice(0, 10)}`;
    let id = base; let n = 2; while (allClips().some(c => c.id === id)) id = `${base}_${n++}`;
    const path = `audio/misc/${id}.${ext}`;
    msg('جاري قراءة الملف…');
    const duration = await fileDuration(file);
    msg('جاري رفع الملف الصوتي…');
    await gh('/contents/' + path, { method: 'PUT', body: JSON.stringify({ message: surah ? `Add misc recording ${id} (surah ${surah}, ayat ${from}-${to})` : `Add misc recording ${id} (no surah)`, content: b64(await file.arrayBuffer()), branch: BRANCH }) });
    msg('جاري تحديث القائمة…');
    const clip = { id, surah: surah || null, from: surah ? from : null, to: surah ? to : null, src: path, title: f.get('title') || '', speaker: f.get('speaker') || '', duration, added: new Date().toISOString().slice(0, 10), pinned: !!f.get('pinned') };
    await commitJSON('data/misc.json', list => { list.push(clip); list.sort((a, b) => (a.surah || 999) - (b.surah || 999) || a.from - b.from || a.to - b.to); return list; }, `List misc recording ${id}`);
    MISC.push({ ...clip, src: URL.createObjectURL(file), repoSrc: path, origin: 'local' }); renderMisc();
    form.reset(); $('#miscSurah').value = surah || ''; $('#miscSurah').onchange(); msg('تم الرفع ✓ سيظهر للجميع خلال دقيقتين تقريباً.');
  } catch (err) { msg('فشل الرفع: ' + err.message); }
  btn.disabled = false;
};
/* ---------- admin: edit / delete a recording (Al-Baqara or misc) ---------- */
let editing = null;
const listPath = c => isMisc(c) ? 'data/misc.json' : 'data/clips.json';
const repoPath = c => c.repoSrc || c.src;
const sortList = (list, misc) => list.sort((a, b) => (misc ? (a.surah || 999) - (b.surah || 999) : 0) || a.from - b.from || a.to - b.to);
async function deleteRepoFile(path, message) {
  const cur = await gh(`/contents/${path}?ref=${BRANCH}`, { cache: 'no-store' });
  await gh('/contents/' + path, { method: 'DELETE', body: JSON.stringify({ message, sha: cur.sha, branch: BRANCH }) });
}
function openEdit(c) {
  editing = c; closeDialogs();
  const form = $('#editForm'), misc = isMisc(c), sel = $('#editSurah');
  form.reset(); $('#editMsg').textContent = '';
  $('#editSurahRow').hidden = !misc; $('#editPinRow').hidden = !misc;
  if (misc && !sel.options.length) { sel.append(el('option', { value: '' }, '— بدون سورة —')); SURAHS.forEach(([name], i) => { if (i !== 1) sel.append(el('option', { value: i + 1 }, `${ar(i + 1)}. ${name}`)); }); }
  if (misc) sel.value = c.surah || '';
  const F = form.elements;
  F.from.value = c.from || ''; F.to.value = c.to || '';
  F.title.value = c.title || ''; F.speaker.value = c.speaker || ''; F.pinned.checked = !!c.pinned;
  editRange();
  $('#editSheet').showModal();
}
function editRange() {
  const misc = editing && isMisc(editing), v = misc ? $('#editSurah').value : 2, n = (SURAHS[v - 1] || [0, 286])[1];
  $('#editForm').querySelectorAll('[type=number]').forEach(i => { i.max = n; i.disabled = !v; i.required = !!v; if (!v) i.value = ''; i.placeholder = v ? `1–${ar(n)}` : 'بدون سورة'; });
}
$('#editSurah').onchange = editRange;
$('#editForm').onsubmit = async e => {
  e.preventDefault();
  const c = editing, misc = isMisc(c), form = e.target, f = new FormData(form), file = f.get('file');
  const surah = misc ? +f.get('surah') || null : 2, from = +f.get('from') || null, to = +f.get('to') || null;
  const max = (SURAHS[(surah || 2) - 1] || [0, 286])[1], title = String(f.get('title') || '').trim();
  const msg = t => $('#editMsg').textContent = t;
  if (misc && !surah && !title) return msg('بدون سورة: اكتب عنواناً للتسجيل.');
  if (surah && (!from || !to)) return msg('اكتب رقم أول آية وآخر آية.');
  if (surah && from > to) return msg('رقم "من" يجب ألا يكون أكبر من "إلى".');
  if (surah && to > max) return msg(`السورة فيها ${ar(max)} آية فقط.`);
  if (file && file.size > 95 * 1024 * 1024) return msg('الملف أكبر من 95 ميجا.');
  const patch = { from, to, title, speaker: String(f.get('speaker') || '').trim() };
  if (misc) { patch.surah = surah; patch.pinned = !!f.get('pinned'); }
  const btns = form.querySelectorAll('button'); btns.forEach(b => b.disabled = true);
  try {
    const oldPath = repoPath(c); let newPath = null;
    if (file && file.size) {
      const ext = (file.name.split('.').pop() || 'm4a').toLowerCase().replace('mp4', 'm4a');
      newPath = `${oldPath.slice(0, oldPath.lastIndexOf('/'))}/${c.id}_v${Date.now().toString(36)}.${ext}`;
      msg('جاري قراءة الملف…'); patch.duration = await fileDuration(file);
      msg('جاري رفع الملف الصوتي الجديد…');
      await gh('/contents/' + newPath, { method: 'PUT', body: JSON.stringify({ message: `Replace audio of ${c.id}`, content: b64(await file.arrayBuffer()), branch: BRANCH }) });
      patch.src = newPath;
    }
    msg('جاري حفظ التعديلات…');
    let found = false;
    await commitJSON(listPath(c), list => { const x = list.find(i => i.id === c.id); if (x) { found = true; Object.assign(x, patch); } return sortList(list, misc); }, `Edit recording ${c.id}`);
    if (!found) throw new Error('لم يُعثر على التسجيل في القائمة');
    if (newPath) {
      if (saved[c.id]) await removeSaved([c.id]);
      deleteRepoFile(oldPath, `Remove old audio of ${c.id}`).catch(() => {});
      Object.assign(c, patch, { src: URL.createObjectURL(file), repoSrc: newPath });
      if (current === c) { current = null; audio.pause(); play(c); audio.pause(); }
    } else Object.assign(c, patch);
    if (current === c) { $('#pTitle').textContent = $('#mTitle').textContent = clipTitle(c); $('#pRange').textContent = $('#mRange').textContent = rangeText(c); buildPages(c); }
    render(); $('#editSheet').close(); toast('تم حفظ التعديلات ✓ تظهر للجميع خلال دقيقتين تقريباً.');
  } catch (err) { msg('تعذّر الحفظ: ' + err.message); }
  btns.forEach(b => b.disabled = false);
};
$('#editDelete').onclick = async () => {
  const c = editing; if (!c) return;
  if (!confirm(`حذف "${clipTitle(c)}" نهائياً من التطبيق للجميع؟\nلا يمكن التراجع عن الحذف.`)) return;
  const msg = t => $('#editMsg').textContent = t, btns = $('#editForm').querySelectorAll('button');
  btns.forEach(b => b.disabled = true);
  try {
    msg('جاري الحذف…');
    await commitJSON(listPath(c), list => list.filter(i => i.id !== c.id), `Delete recording ${c.id}`);
    deleteRepoFile(repoPath(c), `Delete audio of ${c.id}`).catch(() => {});
    if (saved[c.id]) await removeSaved([c.id]);
    if (current === c) { audio.pause(); audio.removeAttribute('src'); current = null; $('#mini').hidden = true; showPlayer(false); history.replaceState(null, '', location.pathname); }
    const L = isMisc(c) ? MISC : CLIPS; L.splice(L.indexOf(c), 1);
    render(); $('#editSheet').close(); toast('تم حذف التسجيل ✓');
  } catch (err) { msg('تعذّر الحذف: ' + err.message); }
  btns.forEach(b => b.disabled = false);
};
updateAdminUI();

/* ---------- misc ---------- */
function el(tag, attrs = {}, text) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (text != null) e.textContent = text;
  return e;
}
function closeDialogs() { document.querySelectorAll('dialog[open]').forEach(d => d.close()); }
document.addEventListener('click', e => {
  if (e.target.matches('[data-close]')) e.target.closest('dialog').close();
  if (e.target.tagName === 'DIALOG') e.target.close(); // backdrop tap
});
document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => {
  document.querySelectorAll('.tabs button').forEach(x => x.classList.toggle('active', x === b));
  document.querySelectorAll('.view').forEach(v => v.hidden = v.id !== b.dataset.tab);
  store.set('tab', b.dataset.tab);
});
function openFromHash() {
  const m = location.hash.match(/clip=([^&]+)/);
  const c = m && allClips().find(x => x.id === decodeURIComponent(m[1]));
  if (c && (!current || current.id !== c.id)) { play(c, true); audio.pause(); }
}
window.addEventListener('hashchange', openFromHash);
window.addEventListener('popstate', () => showPlayer(false));

// welcome screen: guest or admin (skipped for shared clip links and a signed-in admin)
function hideWelcome() { $('#welcome').hidden = true; try { sessionStorage.setItem('entered', '1'); } catch {} }
let entered = false; try { entered = sessionStorage.getItem('entered') === '1'; } catch {}
if (!entered && !/clip=/.test(location.hash)) $('#welcome').hidden = false;
// guest = no admin controls: end any admin session left on this device
$('#guestBtn').onclick = async () => {
  hideWelcome();
  ghToken = ''; updateAdminUI();
  try { const { au, auth } = await firebase(); await au.signOut(auth); } catch {}
  ghToken = ''; updateAdminUI();
};
$('#welcomeAdmin').onclick = () => isAdmin() ? hideWelcome() : $('#adminLink').click();


if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
const tab = store.get('tab', 'tree'); document.querySelector(`.tabs [data-tab="${tab}"]`)?.click();
loadData().then(openFromHash);
