'use strict';
// 自然音效
// - 真实录音：Freesound 的 CC0 / CC-BY 录音，两个播放器交替淡入淡出，循环没有缝；可叠加、单独调音量、换一段、收藏
// - 噪音：浏览器生成的白 / 粉红 / 棕色噪音，不用 Key
// - 定时关闭；锁屏后靠播放进度事件推动循环和定时，不怕计时器被放慢
(function () {
  const $ = s => document.querySelector(s);
  let prefs = null;
  try { prefs = JT.SoundPrefs(window.localStorage); } catch (e) { prefs = null; }
  const FADE = 4;           // 循环交接的淡入淡出秒数
  const TIMER_FADE = 30;    // 定时关闭前慢慢变小的秒数
  const env = { fetch: u => fetch(u) };
  const channels = {};      // 录音
  const noises = {};        // 生成的噪音
  let master = 1, timerEnd = 0, pausedBySession = [];

  // ---------- 录音 ----------
  function channel(s) {
    if (channels[s.id]) return channels[s.id];
    const players = [new Audio(), new Audio()];
    const saved = prefs ? prefs.get(s.id) : { volume: 0.7, pick: 0 };
    const c = { s, list: null, page: 0, more: true, busy: false, pick: saved.pick, vol: saved.volume, players, cur: 0, on: false, handed: false, el: null };
    players.forEach((p, i) => {
      p.preload = 'auto'; p.volume = 0;
      p.addEventListener('error', () => { if (c.on && p.src && i === c.cur) setCredit(c, '这段放不出来，点“换一段”试试。'); });
      p.addEventListener('timeupdate', () => { tickChannel(c); tickTimer(); });
      // 万一交接没赶上（比如锁屏时），放完就直接换另一个从头放
      p.addEventListener('ended', () => {
        if (!c.on || i !== c.cur) return;
        const q = c.players[1 - i];
        if (!c.handed) { q.currentTime = 0; q.volume = c.vol * master; q.play().catch(() => {}); }
        c.cur = 1 - i; c.handed = false;
      });
    });
    return (channels[s.id] = c);
  }
  const sound = c => c.list && c.list.length ? c.list[c.pick % c.list.length] : null;

  function setCredit(c, text, link) {
    const el = c.el.querySelector('.s-credit'); el.textContent = '';
    if (link) { const a = document.createElement('a'); a.href = link; a.target = '_blank'; a.rel = 'noopener'; a.textContent = text; el.append(a); }
    else el.textContent = text;
  }
  function showSound(c) {
    const x = sound(c); if (!x) return;
    setCredit(c, '录音：' + x.name + ' · ' + x.user + '（Freesound，' + (x.license || 'CC0') + '）', x.page);
    const cr = c.el.querySelector('.s-credit'); cr.dataset.lp = '1'; cr.dataset.full = x.name;
    updateHeart(c);
  }
  function updateHeart(c) {
    const x = sound(c), h = c.el.querySelector('.s-heart');
    const on = !!(x && prefs && prefs.isFav(x.id));
    h.textContent = on ? '♥' : '♡'; h.classList.toggle('fav', on); h.disabled = !x;
  }
  function setSrc(c) {
    const x = sound(c);
    c.players.forEach(p => { p.pause(); p.src = x.audio; p.currentTime = 0; p.volume = 0; p.loop = false; });
    c.cur = 0; c.handed = false; showSound(c);
  }
  async function loadMore(c) {
    if (!c.more) return 0;
    const r = await JT.fetchSounds(prefs.getKey(), c.s.id, env, c.page + 1);
    c.page += 1; c.more = r.more;
    const have = new Set((c.list || []).map(x => x.id));
    const add = r.list.filter(x => !have.has(x.id));
    c.list = (c.list || []).concat(add);
    return add.length;
  }
  function handleError(c, e) {
    c.on = false; render(c);
    if (e.code === 'BAD_KEY' || e.code === 'NO_KEY') { prefs.clearKey(); showSetup(e.code === 'BAD_KEY' ? 'Freesound 说这个 Key 不对，请再检查一下。' : ''); }
    else setCredit(c, e.name === 'NotAllowedError' ? '浏览器没让播放，再点一次试试。' : '找录音失败：' + e.message);
  }
  async function playCurrent(c) {
    const p = c.players[c.cur]; p.volume = c.vol * master;
    try { await p.play(); }
    catch (e) { if (e.name !== 'AbortError') throw e; }   // 加载中被打断不算失败
    updateSession();
  }
  async function start(c) {
    if (c.busy) return;
    c.on = true; render(c);
    try {
      if (!c.list || !c.list.length) {
        c.busy = true; setCredit(c, '正在找录音…');
        c.list = []; c.page = 0; c.more = true;
        while (!c.list.length && c.more && c.page < 3) await loadMore(c);
        c.busy = false;
        if (!c.list.length) { c.on = false; render(c); return setCredit(c, '没找到合适的录音。'); }
        c.pick = c.pick % c.list.length; setSrc(c);
      }
      if (c.on) await playCurrent(c);
    } catch (e) { c.busy = false; handleError(c, e); }
  }
  async function nextClip(c) {
    if (c.busy) return;
    if (!c.list || !c.list.length) return start(c);
    const wasOn = c.on;
    try {
      if (c.pick + 1 >= c.list.length) {
        c.busy = true; setCredit(c, '正在找更多录音…');
        const added = await loadMore(c);
        c.busy = false;
        if (!added && c.list.length === 1) { setCredit(c, '这种声音暂时只找到这一段。'); setTimeout(() => showSound(c), 3000); return; }
      }
      c.pick = (c.pick + 1) % c.list.length;
      if (prefs) prefs.set(c.s.id, { pick: c.pick });
      setSrc(c);
      if (wasOn) await playCurrent(c);
    } catch (e) { c.busy = false; handleError(c, e); }
  }
  // 从“我喜欢的”点回来：把这段放回它的卡片，接着循环
  async function playFav(f) {
    const s = JT.SOUNDS.find(x => x.id === f.soundId); if (!s) return;
    const c = channel(s);
    if (!c.list) { c.list = []; c.page = 0; c.more = true; }
    let i = c.list.findIndex(x => x.id === f.clip.id);
    if (i < 0) { c.list.unshift(f.clip); i = 0; }
    c.pick = i; setSrc(c);
    showView('nature', true); refresh();
    if (c.el) c.el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    c.on = true; render(c);
    try { await playCurrent(c); } catch (e) { handleError(c, e); }
  }
  function stopChannel(c) { c.on = false; c.players.forEach(p => { p.pause(); p.volume = 0; }); c.handed = false; render(c); updateSession(); }

  function tickChannel(c) {
    if (!c.on) return;
    const p = c.players[c.cur], q = c.players[1 - c.cur];
    const g = JT.loopGains(p.currentTime, p.duration, FADE);
    if (!g) { p.loop = true; p.volume = c.vol * master; return; }   // 太短或还不知道长度：直接循环
    p.loop = false;
    if (g.startNext && !c.handed) { q.currentTime = 0; q.volume = 0; q.play().catch(() => {}); c.handed = true; }
    p.volume = c.vol * master * g.current;
    if (c.handed) q.volume = c.vol * master * g.next;
    if (p.currentTime >= p.duration - 0.05) { p.pause(); p.currentTime = 0; c.cur = 1 - c.cur; c.handed = false; }
  }

  // ---------- 生成的噪音 ----------
  // 所有噪音共用一个音频环境，输出接到一个 <audio> 上，这样锁屏后也照样播，通知栏也能控制
  let ctx = null, sinkAudio = null, out = null;
  function audioCtx() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    out = ctx.createGain(); out.gain.value = 1;
    if (ctx.createMediaStreamDestination) {
      const dest = ctx.createMediaStreamDestination();
      out.connect(dest);
      sinkAudio = new Audio(); sinkAudio.srcObject = dest.stream;
      sinkAudio.addEventListener('timeupdate', tickTimer);
    } else out.connect(ctx.destination);
    return ctx;
  }
  function noiseChannel(n) {
    if (noises[n.id]) return noises[n.id];
    return (noises[n.id] = { n, vol: prefs ? prefs.get(n.id).volume : 0.5, on: false, src: null, gain: null, el: null });
  }
  async function startNoise(k) {
    const a = audioCtx();
    if (!a) { k.el.querySelector('.s-credit').textContent = '这个浏览器不支持生成噪音。'; return; }
    if (a.state === 'suspended') await a.resume();
    if (!k.gain) { k.gain = a.createGain(); k.gain.connect(out); }
    const buf = a.createBuffer(1, a.sampleRate * 10, a.sampleRate);
    buf.copyToChannel(JT.makeNoise(k.n.id, a.sampleRate * 10, a.sampleRate), 0);
    k.src = a.createBufferSource(); k.src.buffer = buf; k.src.loop = true; k.src.connect(k.gain);
    k.gain.gain.setValueAtTime(0, a.currentTime);
    k.gain.gain.linearRampToValueAtTime(k.vol * master, a.currentTime + 1.5);   // 慢慢淡入，不吓人
    k.src.start();
    if (sinkAudio && sinkAudio.paused) sinkAudio.play().catch(() => {});
    k.on = true; render(k); updateSession();
  }
  function stopNoise(k) {
    if (k.src) { try { k.src.stop(); } catch (e) { /* 已经停了 */ } k.src.disconnect(); k.src = null; }
    k.on = false; render(k);
    if (sinkAudio && !Object.values(noises).some(x => x.on)) sinkAudio.pause();
    updateSession();
  }
  function applyNoiseVolumes() {
    if (!ctx) return;
    for (const k of Object.values(noises)) if (k.on && k.gain) k.gain.gain.setTargetAtTime(k.vol * master, ctx.currentTime, 0.1);
  }

  // ---------- 全部 ----------
  function stopAll() { Object.values(channels).forEach(stopChannel); Object.values(noises).forEach(stopNoise); pausedBySession = []; }
  const anyOn = () => Object.values(channels).some(c => c.on) || Object.values(noises).some(k => k.on);

  // ---------- 定时关闭 ----------
  function tickTimer() {
    if (!timerEnd) return;
    const left = (timerEnd - Date.now()) / 1000;
    $('#timerLeft').textContent = left > 0 ? '还剩 ' + Math.ceil(left / 60) + ' 分钟' : '';
    master = Math.max(0, Math.min(1, left / TIMER_FADE));
    const music = document.getElementById('audio');
    if (music) music.volume = master;
    applyNoiseVolumes();
    if (left <= 0) {
      stopAll(); if (music) { music.pause(); music.volume = 1; }
      master = 1; timerEnd = 0; setTimerButtons(0);
    }
  }
  setInterval(() => { tickTimer(); Object.values(channels).forEach(tickChannel); }, 200);
  function setTimerButtons(min) { document.querySelectorAll('.timer button').forEach(b => b.classList.toggle('on', Number(b.dataset.min) === min)); }
  document.querySelectorAll('.timer button').forEach(b => b.onclick = () => {
    const min = Number(b.dataset.min); setTimerButtons(min);
    timerEnd = min ? Date.now() + min * 60000 : 0;
    if (!min) { master = 1; $('#timerLeft').textContent = ''; const m = document.getElementById('audio'); if (m) m.volume = 1; applyNoiseVolumes(); }
  });

  // ---------- 通知栏和锁屏 ----------
  function updateSession() {
    if (!('mediaSession' in navigator)) return;
    const music = document.getElementById('audio');
    if (music && !music.paused) return;   // 正在放音乐时由音乐那边管
    const names = [...Object.values(channels).filter(c => c.on).map(c => c.s.label), ...Object.values(noises).filter(k => k.on).map(k => k.n.label)];
    if (!names.length && !pausedBySession.length) return;
    navigator.mediaSession.metadata = new MediaMetadata({ title: names.length ? names.join(' + ') : '已暂停', artist: '静听 · 自然音效', artwork: [{ src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' }] });
    navigator.mediaSession.playbackState = names.length ? 'playing' : 'paused';
  }
  // 给音乐那边用：通知栏的播放/暂停按钮该交给谁
  window.JTNature = {
    handles() { const m = document.getElementById('audio'); return (anyOn() || pausedBySession.length > 0) && (!m || m.paused); },
    pause() {
      pausedBySession = [...Object.values(channels).filter(c => c.on), ...Object.values(noises).filter(k => k.on)];
      Object.values(channels).forEach(c => { if (c.on) { c.on = false; c.players.forEach(p => p.pause()); render(c); } });
      Object.values(noises).forEach(k => { if (k.on) stopNoise(k); });
      updateSession();
    },
    resume() {
      const list = pausedBySession; pausedBySession = [];
      for (const x of list) { if (x.players) start(x); else startNoise(x); }
    },
    renderFavs,
  };

  // ---------- 界面 ----------
  function render(c) {
    if (!c.el) return;
    c.el.classList.toggle('on', c.on);
    const b = c.el.querySelector('.s-play'); b.textContent = c.on ? '❚❚' : '▶'; b.setAttribute('aria-label', c.on ? '暂停' : '播放');
  }
  function card(label, withClipTools) {
    const li = document.createElement('li');
    li.innerHTML = '<div class="s-top"><button class="s-play" aria-label="播放">▶</button><span class="s-label"></span>' +
      '<input class="s-vol" type="range" min="0" max="1" step="0.01" aria-label="音量">' +
      (withClipTools ? '<button class="s-heart" aria-label="收藏这段">♡</button><button class="s-next" aria-label="换一段" title="换一段">↻</button>' : '') +
      '</div><div class="s-credit"></div>';
    li.querySelector('.s-label').textContent = label;
    return li;
  }
  function build() {
    const root = $('#soundGroups'); root.innerHTML = '';
    for (const g of JT.GROUPS) {
      const h = document.createElement('h3'); h.className = 's-group'; h.textContent = g.label;
      const ul = document.createElement('ul'); ul.className = 'sounds';
      root.append(h, ul);
      for (const s of JT.SOUNDS.filter(x => x.group === g.id)) {
        const c = channel(s), li = card(s.label, true), vol = li.querySelector('.s-vol');
        vol.value = c.vol; c.el = li; render(c); updateHeart(c); if (c.list) showSound(c);
        li.querySelector('.s-play').onclick = () => (c.on ? stopChannel(c) : start(c));
        vol.oninput = () => { c.vol = Number(vol.value); if (prefs) prefs.set(s.id, { volume: c.vol }); };
        li.querySelector('.s-next').onclick = () => nextClip(c);
        li.querySelector('.s-heart').onclick = () => {
          const x = sound(c); if (!x || !prefs) return;
          prefs.toggleFav(s.id, x); updateHeart(c); renderFavs();
        };
        ul.append(li);
      }
      for (const n of JT.NOISES.filter(x => x.group === g.id)) {
        const k = noiseChannel(n), li = card(n.label, false), vol = li.querySelector('.s-vol');
        vol.value = k.vol; k.el = li; render(k); li.querySelector('.s-credit').textContent = n.note + '，浏览器生成，不用联网。';
        li.querySelector('.s-play').onclick = () => (k.on ? stopNoise(k) : startNoise(k));
        vol.oninput = () => { k.vol = Number(vol.value); if (prefs) prefs.set(n.id, { volume: k.vol }); applyNoiseVolumes(); };
        ul.append(li);
      }
    }
  }
  // “我喜欢的”里的音效组
  function renderFavs() {
    const ul = $('#soundFavList'); if (!ul) return;
    const favs = prefs ? prefs.favs() : [];
    ul.innerHTML = '';
    for (const f of favs) {
      const s = JT.SOUNDS.find(x => x.id === f.soundId); if (!s) continue;
      const li = document.createElement('li');
      const main = document.createElement('div'); main.className = 't-main';
      const n = document.createElement('div'); n.className = 't-name'; n.textContent = s.label;
      const sub = document.createElement('div'); sub.className = 't-sub'; sub.textContent = f.clip.name + ' · ' + f.clip.user;
      sub.dataset.lp = '1'; sub.dataset.full = f.clip.name;
      main.append(n, sub);
      const del = document.createElement('button'); del.className = 'icon fav'; del.textContent = '♥'; del.setAttribute('aria-label', '取消收藏');
      del.onclick = e => { e.stopPropagation(); prefs.toggleFav(f.soundId, f.clip); renderFavs(); const c = channels[f.soundId]; if (c && c.el) updateHeart(c); };
      li.append(main, del);
      li.addEventListener('click', () => playFav(f));
      ul.append(li);
    }
    $('#soundFavEmpty').hidden = favs.length > 0;
  }

  function showSetup(msg) { $('#fsSetup').hidden = false; $('#soundPanel').hidden = false; $('#recordingsOff').hidden = false; $('#fsKeyMsg').textContent = msg || ''; }
  function showPanel() { $('#fsSetup').hidden = true; $('#soundPanel').hidden = false; $('#recordingsOff').hidden = true; }
  function refresh() {
    if (!prefs) { showSetup('这个浏览器不让网页存数据，Key 存不下来。'); return; }
    if (prefs.getKey()) showPanel(); else showSetup('');
  }

  $('#fsKeyForm').onsubmit = e => {
    e.preventDefault();
    const k = $('#fsKeyInput').value.trim();
    if (!/^[A-Za-z0-9]{10,80}$/.test(k)) { $('#fsKeyMsg').textContent = '看起来不像 Freesound 的 Key，它通常是一长串字母和数字。'; return; }
    try { prefs.setKey(k); } catch (e2) { $('#fsKeyMsg').textContent = '这个浏览器不让存数据，换个浏览器试试。'; return; }
    $('#fsKeyInput').value = ''; Object.values(channels).forEach(c => { c.list = null; c.page = 0; c.more = true; }); build(); showPanel();
  };
  const changeBtn = $('#btnChangeFsKey');
  if (changeBtn) changeBtn.onclick = () => { stopAll(); if (prefs) prefs.clearKey(); Object.values(channels).forEach(c => { c.list = null; c.page = 0; c.more = true; }); build(); showView('nature', true); refresh(); };
  $('#stopAll').onclick = stopAll;
  const tab = document.querySelector('.tabs button[data-view="nature"]');
  if (tab) tab.addEventListener('click', refresh);

  try { build(); }
  catch (e) {
    const box = $('#soundGroups');
    if (box) box.innerHTML = '<p class="err">音效列表没加载好，可能是旧文件还在缓存里。请把网页完全关掉再打开。</p>';
    console.error(e);
  }
  refresh(); renderFavs();
})();
