'use strict';
const $ = s => document.querySelector(s);
const audio = $('#audio');

const state = {
  cat: 'piano', search: '', nextOffset: 0, loading: false,
  browse: [],          // 发现页的歌
  queue: [], index: -1, // 正在播放的队列
  likedIds: new Set(), liked: [],
};

// ---------- 小工具 ----------
const fmt = s => { s = Math.max(0, Math.floor(s || 0)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
function notice(msg) { const n = $('#notice'); n.textContent = msg || ''; n.hidden = !msg; }
let store;
try { store = JT.Store(window.localStorage); } catch (e) { store = null; }
const env = { fetch: (u) => fetch(u), document };
let downloads = null;
try { downloads = JT.DownloadLog(window.localStorage); } catch (e) { downloads = null; }
const isDownloaded = t => !!(downloads && t && !t.local && downloads.has(t.id));
function send(action, track, extra = {}) {
  if (track && track.local) return;   // 手机里的文件不算进喜好
  try { store.add(action, track, extra.listenedSec); } catch (e) { notice('没记上：这个浏览器不让存数据。'); }
}
const current = () => state.queue[state.index];
const I = window.JTIcons;
document.querySelectorAll('[data-ico]').forEach(el => el.insertAdjacentHTML('afterbegin', I.svg(el.dataset.ico, Number(el.dataset.size) || 18)));
function coverPh(size) { const d = document.createElement('div'); d.className = 'cover-ph'; d.innerHTML = I.svg('note', size || 22); return d; }

// ---------- 风格 ----------
const THEME_KEY = 'jingting.theme';
const THEMES = [
  { id: 'night',  label: '夜空', meta: '#0b1026', sw: 'linear-gradient(180deg,#0b1026,#1d1740)', dot: '#e2c98f' },
  { id: 'mist',   label: '晨雾', meta: '#f7e6d6', sw: 'linear-gradient(180deg,#f7e6d6,#e2e8e1)', dot: '#5f8577' },
  { id: 'ink',    label: '水墨', meta: '#efe8d8', sw: '#efe8d8', dot: '#9b3a30' },
  { id: 'forest', label: '森林', meta: '#0c1f15', sw: 'linear-gradient(180deg,#0c1f15,#163a27)', dot: '#d4a35f' },
];
function getTheme() { try { const v = new URLSearchParams(location.search).get('theme') || localStorage.getItem(THEME_KEY); return THEMES.some(t => t.id === v) ? v : 'night'; } catch (e) { return 'night'; } }
function applyTheme(id) {
  const t = THEMES.find(x => x.id === id) || THEMES[0];
  document.documentElement.dataset.theme = t.id;
  const m = document.querySelector('meta[name="theme-color"]'); if (m) m.content = t.meta;
  document.querySelectorAll('#themeList button').forEach(b => b.classList.toggle('on', b.dataset.theme === t.id));
  window.dispatchEvent(new Event('jt-theme'));   // 让画面动效换颜色
}
function renderThemes() {
  const box = $('#themeList'); if (!box) return; box.innerHTML = '';
  for (const t of THEMES) {
    const b = document.createElement('button'); b.type = 'button'; b.dataset.theme = t.id;
    const sw = document.createElement('span'); sw.className = 'sw'; sw.style.background = t.sw; sw.style.setProperty('--d', t.dot);
    const l = document.createElement('span'); l.textContent = t.label;
    b.append(sw, l);
    b.onclick = () => { try { localStorage.setItem(THEME_KEY, t.id); } catch (e) {} applyTheme(t.id); };
    box.append(b);
  }
  applyTheme(getTheme());
}

// ---------- 列表 ----------
function trackItem(t, onTap) {
  const li = document.createElement('li');
  li.dataset.id = t.id;
  if (current() && current().id === t.id) li.classList.add('playing');
  let img;
  if (t.image) { img = document.createElement('img'); img.loading = 'lazy'; img.alt = ''; img.src = t.image; img.onerror = () => img.replaceWith(coverPh()); }
  else img = coverPh();
  const main = document.createElement('div'); main.className = 't-main';
  const n = document.createElement('div'); n.className = 't-name'; n.textContent = t.name; n.dataset.lp = '1';
  const sub = document.createElement('div'); sub.className = 't-sub';
  sub.textContent = [t.artist, ...(t.tags.instruments || []).slice(0, 2), ...(t.tags.genres || []).slice(0, 2)].filter(Boolean).join(' · ');
  main.append(n, sub);
  const heart = document.createElement('span'); heart.className = 't-heart'; heart.innerHTML = state.likedIds.has(t.id) ? I.heartFilled(16) : '';
  const d = document.createElement('span'); d.className = 't-dur'; d.textContent = fmt(t.duration);
  li.append(img, main, heart);
  if (isDownloaded(t)) { const k = document.createElement('span'); k.className = 't-dl'; k.title = '下载过'; k.innerHTML = I.svg('downloaded', 16); li.append(k); }
  li.append(d);
  li.addEventListener('click', onTap);
  return li;
}
function renderBrowse() {
  const ul = $('#trackList'); ul.innerHTML = '';
  state.browse.forEach((t, i) => ul.append(trackItem(t, () => playQueue(state.browse, i))));
  if (!state.browse.length && !state.loading) { const li = document.createElement('li'); li.className = 'status'; li.textContent = state.emptyMsg || '这里暂时没有歌，换个分类或搜索词试试。'; ul.append(li); }
  $('#more').hidden = state.nextOffset == null || !state.browse.length;
}
function renderLiked() {
  const ul = $('#likedList'); ul.innerHTML = '';
  state.liked.forEach((t, i) => {
    const li = trackItem(t, () => playQueue(state.liked, i));
    if (canDownload(t)) {
      const b = document.createElement('button'); b.className = 'icon dl'; b.innerHTML = I.svg('download', 22); b.setAttribute('aria-label', isDownloaded(t) ? '再下载一次' : '下载到手机');
      b.onclick = e => { e.stopPropagation(); downloadTrack(t); };
      li.append(b);
    }
    ul.append(li);
  });
  $('#likedEmpty').hidden = state.liked.length > 0;
  $('#likeCount').textContent = state.liked.length ? '(' + state.liked.length + ')' : '';
  renderDownloads(); renderLocal();
  if (window.JTNature) window.JTNature.renderFavs();
}

async function loadTracks(reset) {
  if (state.loading) return;
  if (reset) { state.browse = []; state.nextOffset = 0; state.emptyMsg = ''; $('#trackList').innerHTML = '<li class="status">正在找歌…</li>'; }
  if (state.nextOffset == null) return;
  state.loading = true;
  try {
    const q = { offset: state.nextOffset, search: state.search, cat: state.cat, instrumental: $('#instrumental').checked };
    const r = (!state.search && state.cat === 'classics') ? await JT.fetchClassics(env, store.summary().skippedIds)
      : (!state.search && state.cat === 'foryou') ? await JT.fetchRecommendations(store.getKey(), q, env, store)
      : await JT.fetchTracks(store.getKey(), q, env, store.summary().skippedIds);
    const reason = $('#reason');
    if (r.reason && r.reason.length) { reason.textContent = '因为你喜欢 ' + r.reason.map(JT.tagLabel).join('、'); reason.hidden = false; } else if (reset) reason.hidden = true;
    const seen = new Set(state.browse.map(t => t.id));
    state.browse.push(...r.tracks.filter(t => !seen.has(t.id)));
    state.nextOffset = r.nextOffset;
    notice('');
  } catch (e) {
    if (e.code === 'NEED_LIKES') { $('#reason').hidden = true; state.nextOffset = null; state.emptyMsg = '为你推荐要先有 3 首喜欢的歌（现在 ' + (e.have || 0) + ' 首）。去别的分类听歌时点爱心就行。'; return; }
    if (e.code === 'NO_KEY' || e.code === 'BAD_KEY') { showView('keySetup'); $('#keyMsg').textContent = e.code === 'BAD_KEY' ? 'Jamendo 说这个 Key 不对，请再检查一下。' : ''; }
    else notice('拉歌失败：' + e.message);
    state.nextOffset = null;
  } finally { state.loading = false; renderBrowse(); }
}
function loadLiked() {
  try { const r = store.summary(); state.liked = r.liked; state.likedIds = new Set(r.liked.map(t => t.id)); }
  catch (e) { notice('读不到喜欢列表。'); }
  renderLiked();
}

// ---------- 播放 ----------
function playQueue(list, i) { state.queue = list.slice(); state.index = i; start(); }
function start() {
  const t = current(); if (!t) return;
  audio.src = t.audio;
  audio.play().catch(() => {});
  $('#player').hidden = false; document.body.classList.add('has-player');
  if (t.image) { $('#pImg').src = t.image; $('#pImg').hidden = false; $('#pCover').hidden = true; }
  else { $('#pImg').removeAttribute('src'); $('#pImg').hidden = true; $('#pCover').hidden = false; }
  setPlayerTitle(t.name);
  if (t.local) { $('#pArtist').textContent = '手机里的文件'; $('#pArtist').removeAttribute('href'); }
  else { $('#pArtist').textContent = t.artist + ' · 在 Jamendo 上查看'; $('#pArtist').href = t.page; }
  $('#btnLike').hidden = !!t.local;
  updateLikeBtn();
  updateDlBtn();
  document.querySelectorAll('.tracks li').forEach(li => li.classList.toggle('playing', li.dataset.id === t.id));
  if ('mediaSession' in navigator) {
    navigator.mediaSession.metadata = new MediaMetadata({ title: t.name, artist: t.artist, album: t.album, artwork: t.image ? [{ src: t.image, sizes: '300x300', type: 'image/jpeg' }] : [] });
  }
}
async function next() {
  if (state.index + 1 >= state.queue.length) {
    // 发现页放完了，自动多拉一些接着放
    const fromBrowse = state.queue.length && state.browse.some(b => b.id === state.queue[0].id);
    if (fromBrowse && state.nextOffset != null) {
      await loadTracks(false);
      const have = new Set(state.queue.map(t => t.id));
      state.queue.push(...state.browse.filter(t => !have.has(t.id)));
    }
  }
  if (state.index + 1 < state.queue.length) { state.index++; start(); }
  else { audio.pause(); updatePlayBtn(); }
}
function prev() { if (audio.currentTime > 5 || state.index <= 0) audio.currentTime = 0; else { state.index--; start(); } }

function updatePlayBtn() {
  $('#btnPlay').innerHTML = I.svg(audio.paused ? 'play' : 'pause', 22);
  if ('mediaSession' in navigator && current()) navigator.mediaSession.playbackState = audio.paused ? 'paused' : 'playing';
}
function updateLikeBtn() {
  const t = current(); const on = !!t && state.likedIds.has(t.id);
  $('#btnLike').innerHTML = on ? I.heartFilled(24) : I.svg('heart', 24); $('#btnLike').classList.toggle('on', on);
}

$('#btnPlay').onclick = () => { if (!current()) return; audio.paused ? audio.play() : audio.pause(); };
$('#btnLike').onclick = async () => {
  const t = current(); if (!t) return;
  const liking = !state.likedIds.has(t.id);
  if (liking) { state.likedIds.add(t.id); state.liked.unshift(t); }
  else { state.likedIds.delete(t.id); state.liked = state.liked.filter(x => x.id !== t.id); }
  updateLikeBtn(); renderLiked(); renderBrowse();
  send(liking ? 'like' : 'unlike', t, { listenedSec: audio.currentTime });
};
$('#btnSkip').onclick = async () => {
  const t = current(); if (!t) return;
  send('skip', t, { listenedSec: audio.currentTime });
  if (state.likedIds.has(t.id)) { state.likedIds.delete(t.id); state.liked = state.liked.filter(x => x.id !== t.id); renderLiked(); }
  state.browse = state.browse.filter(x => x.id !== t.id);
  state.queue.splice(state.index, 1); state.index--;
  renderBrowse();
  next();
};
audio.addEventListener('play', updatePlayBtn);
audio.addEventListener('pause', updatePlayBtn);
audio.addEventListener('timeupdate', () => {
  const d = audio.duration || (current() && current().duration) || 0;
  $('#progress').style.width = d ? (audio.currentTime / d * 100) + '%' : '0';
  $('#tCur').textContent = fmt(audio.currentTime); $('#tDur').textContent = fmt(d);
});
audio.addEventListener('ended', () => { const t = current(); if (t) send('complete', t, { listenedSec: audio.duration }); next(); });
audio.addEventListener('error', () => { if (current()) { notice('这首放不出来，换下一首。'); setTimeout(() => notice(''), 3000); next(); } });
$('.bar').addEventListener('click', e => {
  const r = e.currentTarget.getBoundingClientRect();
  if (audio.duration) audio.currentTime = (e.clientX - r.left) / r.width * audio.duration;
});
if ('mediaSession' in navigator) {
  // 通知栏的播放/暂停：没在放音乐、只在放自然音效时，交给自然音效
  const nat = () => window.JTNature && window.JTNature.handles();
  navigator.mediaSession.setActionHandler('play', () => (nat() ? window.JTNature.resume() : audio.play()));
  navigator.mediaSession.setActionHandler('pause', () => (nat() ? window.JTNature.pause() : audio.pause()));
  navigator.mediaSession.setActionHandler('nexttrack', () => next());       // 锁屏上的“下一首”不算不喜欢
  navigator.mediaSession.setActionHandler('previoustrack', () => prev());
}

function updateDlBtn() {
  const t = current(), b = $('#btnDl'); b.hidden = !canDownload(t); if (b.hidden) return;
  const done = isDownloaded(t);
  b.classList.toggle('done', done); b.innerHTML = I.svg(done ? 'downloaded' : 'download', 22);
  b.setAttribute('aria-label', done ? '下载过，再下载一次' : '下载到手机');
}
// ---------- 已下载的记录 ----------
function fmtDate(ms) { const d = new Date(ms); return (d.getMonth() + 1) + '月' + d.getDate() + '日'; }
function renderDownloads() {
  const ul = $('#dlList'); if (!ul) return; ul.innerHTML = '';
  const list = downloads ? downloads.list() : [];
  const tracks = list.map(x => x.track);
  list.forEach((x, i) => {
    const li = trackItem(x.track, () => playQueue(tracks, i));
    const sub = li.querySelector('.t-sub'); if (sub) sub.textContent = x.track.artist + ' · ' + fmtDate(x.at) + '下载';
    const k = li.querySelector('.t-dl'); if (k) k.remove();
    const rm = document.createElement('button'); rm.className = 'icon rm'; rm.innerHTML = I.svg('close', 18); rm.setAttribute('aria-label', '删掉这条记录');
    rm.onclick = e => { e.stopPropagation(); downloads.remove(x.track.id); renderLiked(); renderBrowse(); updateDlBtn(); };
    li.append(rm); ul.append(li);
  });
  $('#dlEmpty').hidden = list.length > 0;
}
// ---------- 手机里的文件（你选的才能放，断网也行） ----------
state.local = [];
function renderLocal() {
  const ul = $('#localList'); if (!ul) return; ul.innerHTML = '';
  state.local.forEach((t, i) => ul.append(trackItem(t, () => playQueue(state.local, i))));
}
$('#filePick').onchange = e => {
  const files = [...e.target.files].filter(f => /^audio\//.test(f.type) || /\.(mp3|m4a|ogg|wav|flac|aac)$/i.test(f.name));
  state.local.forEach(t => URL.revokeObjectURL(t.audio));
  state.local = files.map((f, i) => ({ id: 'local:' + i + ':' + f.name + ':' + f.size, name: f.name.replace(/\.[^.]+$/, ''), artist: '手机里的文件', album: '', duration: 0, image: '', audio: URL.createObjectURL(f), page: '', tags: {}, local: true }));
  e.target.value = '';
  renderLocal();
  if (state.local.length) playQueue(state.local, 0);
  else notice('没选到能放的音频文件。');
};

// ---------- 下载到手机（只给音乐人允许下载的歌，用来源网站自己的下载链接） ----------
const canDownload = t => !!(t && t.downloadAllowed && t.download);
function safeName(t) { return ((t.artist ? t.artist + ' - ' : '') + t.name).replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) + '.mp3'; }
async function downloadTrack(t) {
  if (!canDownload(t)) return;
  notice('正在下载“' + t.name + '”，会存进手机的“下载”文件夹…');
  try { if (downloads) downloads.add(t, safeName(t)); } catch (e) { /* 存不下记录也照样下载 */ }
  renderLiked(); renderBrowse(); updateDlBtn();
  try {
    const r = await fetch(t.download);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const blob = await r.blob();
    const u = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = u; a.download = safeName(t); document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 60000);
    notice('“' + t.name + '”已下载，在手机的“下载”文件夹里，断网也能用手机的音乐播放器听。');
  } catch (e) {
    // 浏览器不让网页直接取文件时，改为打开来源网站的下载链接
    const a = document.createElement('a'); a.href = t.download; a.target = '_blank'; a.rel = 'noopener'; document.body.append(a); a.click(); a.remove();
    notice('已打开“' + t.name + '”的下载链接；如果是播放页面，点菜单里的“下载”保存。');
  }
  setTimeout(() => notice(''), 6000);
}
$('#btnDl').onclick = () => downloadTrack(current());

// ---------- 长名字：播放条滚动显示、长按看全名和中文 ----------
function setPlayerTitle(text) {
  const box = $('#pName'), sp = box.firstElementChild;
  sp.textContent = text; box.dataset.full = text; box.classList.remove('marq');
  requestAnimationFrame(() => {
    const d = sp.scrollWidth - box.clientWidth;
    if (d > 4) { box.style.setProperty('--d', -d + 'px'); box.style.setProperty('--t', Math.max(6, d / 25) + 's'); box.classList.add('marq'); }
  });
}
let trCache = null;
try { trCache = JT.TranslationCache(window.localStorage); } catch (e) { trCache = null; }
const lp = { timer: null, x: 0, y: 0, shown: false, eatClick: false };
function showTip(text) {
  $('#tip').hidden = false; $('#tipEn').textContent = text; $('#tipZh').textContent = '翻译中…';
  JT.translateTitle(text, { fetch: u => fetch(u) }, trCache).then(r => {
    if ($('#tipEn').textContent !== text) return;
    $('#tipZh').textContent = r.how === 'none' ? '' : r.zh + (r.how === 'mt' ? '（机器翻译）' : '');
  }).catch(e => { if ($('#tipEn').textContent === text) $('#tipZh').textContent = '暂时翻不了：' + e.message; });
}
document.addEventListener('pointerdown', e => {
  const el = e.target.closest('[data-lp]'); if (!el) return;
  lp.x = e.clientX; lp.y = e.clientY; clearTimeout(lp.timer);
  lp.timer = setTimeout(() => {
    lp.timer = null; lp.shown = true; lp.eatClick = true;
    showTip(el.dataset.full || el.textContent.trim());
    if (navigator.vibrate) navigator.vibrate(10);
  }, 500);
});
document.addEventListener('pointermove', e => { if (lp.timer && Math.hypot(e.clientX - lp.x, e.clientY - lp.y) > 10) { clearTimeout(lp.timer); lp.timer = null; } });
const lpEnd = () => { clearTimeout(lp.timer); lp.timer = null; if (lp.shown) { lp.shown = false; $('#tip').hidden = true; } };
['pointerup', 'pointercancel'].forEach(t => document.addEventListener(t, lpEnd));
// 长按之后松手的那一下点击不算（不然会顺手播放或打开链接）
document.addEventListener('click', e => { if (lp.eatClick) { lp.eatClick = false; e.preventDefault(); e.stopPropagation(); } }, true);
document.addEventListener('contextmenu', e => { if (e.target.closest('[data-lp]')) e.preventDefault(); });

// ---------- 页面 ----------
// 每次换页都记进浏览器历史，这样安卓返回键会回到上一页，而不是直接退出
// 记住上次停在哪个页签和分类（存在这台设备上），刷新或重新打开时回到那里
const UI_KEY = 'jingting.ui.v1';
function loadUi() { try { return JSON.parse(localStorage.getItem(UI_KEY)) || {}; } catch (e) { return {}; } }
function saveUi(part) { try { localStorage.setItem(UI_KEY, JSON.stringify(Object.assign(loadUi(), part))); } catch (e) { /* 存不下就算了 */ } }
function showView(id, push) {
  if (push && history.state?.view !== id) history.pushState({ view: id }, '', '#' + id);
  if (id === 'browse' || id === 'liked' || id === 'nature') saveUi({ view: id });
  document.querySelectorAll('.view, .setup').forEach(v => v.hidden = v.id !== id);
  document.querySelectorAll('.tabs button').forEach(x => x.classList.toggle('on', x.dataset.view === id));
  $('.tabs').hidden = id === 'keySetup' || id === 'settings';
  if (id === 'liked') renderLiked();
  window.scrollTo(0, 0);
}
addEventListener('popstate', e => {
  const id = (e.state && e.state.view) || 'browse';
  if (id !== 'keySetup' && store && !store.getKey()) return showView('keySetup');
  showView(id);
  if (id === 'nature') document.querySelector('.tabs button[data-view="nature"]').click();
});
document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => showView(b.dataset.view, true));
$('#searchForm').onsubmit = e => {
  e.preventDefault(); state.search = $('#searchInput').value.trim(); saveUi({ search: state.search });
  document.querySelectorAll('#chips button').forEach(x => x.classList.toggle('on', !state.search && x.dataset.cat === state.cat));
  loadTracks(true);
};
function openSearch(open) {
  $('#searchForm').hidden = !open; $('#btnSearch').classList.toggle('on', open);
  if (open) setTimeout(() => $('#searchInput').focus(), 0);
}
$('#btnSearch').onclick = () => openSearch($('#searchForm').hidden);
$('#btnSearchClose').onclick = () => {
  openSearch(false);
  if (state.search) { state.search = ''; $('#searchInput').value = ''; saveUi({ search: '' }); document.querySelectorAll('#chips button').forEach(x => x.classList.toggle('on', x.dataset.cat === state.cat)); loadTracks(true); }
};
$('#instrumental').onchange = () => { saveUi({ instrumental: $('#instrumental').checked }); loadTracks(true); };
$('#more').onclick = () => loadTracks(false);

$('#keyForm').onsubmit = e => {
  e.preventDefault();
  const k = $('#keyInput').value.trim();
  if (!/^[A-Za-z0-9]{6,64}$/.test(k)) { $('#keyMsg').textContent = '看起来不像 Client ID，它通常是一串字母和数字。'; return; }
  try { store.setKey(k); } catch (e2) { $('#keyMsg').textContent = '这个浏览器不让存数据，换个浏览器试试。'; return; }
  $('#keyInput').value = ''; $('#keyMsg').textContent = '';
  showView('browse'); loadTracks(true);
};
$('#btnSettings').onclick = () => { if (store && store.getKey()) { $('#settingsMsg').textContent = ''; showView('settings', true); } else showView('keySetup'); };
$('#btnCloseSettings').onclick = () => history.back();
$('#btnChangeKey').onclick = () => { store.clearKey(); $('#keyMsg').textContent = ''; showView('keySetup'); };
$('#btnCopyLog').onclick = async () => {
  try { await navigator.clipboard.writeText(store.exportText()); $('#settingsMsg').textContent = '已复制。'; }
  catch (e) { $('#settingsMsg').textContent = '复制不了，这个浏览器不允许。'; }
};

(function init() {
  renderThemes();
  const ui = loadUi();
  if (ui.cat && JT.CATEGORIES.some(c => c.id === ui.cat)) state.cat = ui.cat;
  if (ui.search) { state.search = String(ui.search).slice(0, 100); $('#searchInput').value = state.search; $('#searchForm').hidden = false; $('#btnSearch').classList.add('on'); }
  if (typeof ui.instrumental === 'boolean') $('#instrumental').checked = ui.instrumental;
  const chips = $('#chips');
  for (const c of JT.CATEGORIES) {
    const b = document.createElement('button'); b.dataset.cat = c.id;
    b.innerHTML = I.svg(I.CAT_ICON[c.id] || 'note', 15); const sp = document.createElement('span'); sp.textContent = c.label; b.append(sp);
    if (c.id === state.cat && !state.search) b.classList.add('on');
    b.onclick = () => {
      state.cat = c.id; state.search = ''; $('#searchInput').value = ''; saveUi({ cat: c.id, search: '' });
      chips.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
      b.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
      loadTracks(true);
    };
    chips.append(b);
  }
  if (!store) { notice('这个浏览器不让网页存数据，Key 和喜欢的记录存不下来。换个浏览器试试。'); return; }
  loadLiked();
  if (!store.getKey()) { showView('keySetup'); return; }
  const startView = ['browse', 'liked', 'nature'].includes(ui.view) ? ui.view : 'browse';
  history.replaceState({ view: startView }, '', location.pathname);
  showView(startView); loadTracks(true);
})();

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').then(r => r.update()).catch(() => {});
