'use strict';
// 自然音效：Freesound 的 CC0 录音，两个播放器交替淡入淡出，循环没有缝；可叠加、单独调音量、定时关闭
(function () {
  const $ = s => document.querySelector(s);
  let prefs = null;
  try { prefs = JT.SoundPrefs(window.localStorage); } catch (e) { prefs = null; }
  const FADE = 4;           // 循环交接的淡入淡出秒数
  const TIMER_FADE = 30;    // 定时关闭前慢慢变小的秒数
  const env = { fetch: u => fetch(u) };
  const channels = {};
  let master = 1, timerEnd = 0;

  function channel(s) {
    if (channels[s.id]) return channels[s.id];
    const players = [new Audio(), new Audio()];
    players.forEach(p => { p.preload = 'auto'; p.volume = 0; });
    const saved = prefs ? prefs.get(s.id) : { volume: 0.7, pick: 0 };
    const c = { s, list: null, pick: saved.pick, vol: saved.volume, players, cur: 0, on: false, handed: false, el: null };
    players.forEach(p => p.addEventListener('error', () => { if (c.on && p.src) setCredit(c, '这段放不出来，点“换一段”试试。'); }));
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
    setCredit(c, '录音：' + x.name + ' · ' + x.user + '（Freesound，CC0）', x.page);
  }
  function setSrc(c) {
    const x = sound(c);
    c.players.forEach(p => { p.pause(); p.src = x.audio; p.currentTime = 0; p.volume = 0; p.loop = false; });
    c.cur = 0; c.handed = false; showSound(c);
  }

  async function start(c) {
    c.on = true; render(c);
    try {
      if (!c.list) {
        setCredit(c, '正在找录音…');
        c.list = await JT.fetchSounds(prefs.getKey(), c.s.id, env);
        if (!c.list.length) { c.on = false; render(c); return setCredit(c, '没找到合适的录音。'); }
        setSrc(c);
      }
      if (!c.on) return;
      const p = c.players[c.cur]; p.volume = c.vol * master;
      await p.play();
    } catch (e) {
      c.on = false; render(c);
      if (e.code === 'BAD_KEY' || e.code === 'NO_KEY') { prefs.clearKey(); showSetup(e.code === 'BAD_KEY' ? 'Freesound 说这个 Key 不对，请再检查一下。' : ''); }
      else setCredit(c, e.name === 'NotAllowedError' ? '浏览器没让播放，再点一次试试。' : '找录音失败：' + e.message);
    }
  }
  function stop(c) { c.on = false; c.players.forEach(p => { p.pause(); p.volume = 0; }); c.handed = false; render(c); }
  function stopAll() { Object.values(channels).forEach(stop); }

  // 每 0.2 秒：交接循环、跟音量、算定时
  setInterval(() => {
    if (timerEnd) {
      const left = (timerEnd - Date.now()) / 1000;
      $('#timerLeft').textContent = left > 0 ? '还剩 ' + Math.ceil(left / 60) + ' 分钟' : '';
      master = Math.max(0, Math.min(1, left / TIMER_FADE));
      const music = document.getElementById('audio');
      if (music) music.volume = master;
      if (left <= 0) {
        stopAll(); if (music) { music.pause(); music.volume = 1; }
        master = 1; timerEnd = 0; setTimerButtons(0);
      }
    }
    for (const c of Object.values(channels)) {
      if (!c.on) continue;
      const p = c.players[c.cur], q = c.players[1 - c.cur];
      const g = JT.loopGains(p.currentTime, p.duration, FADE);
      if (!g) { p.loop = true; p.volume = c.vol * master; continue; }   // 太短或还不知道长度：直接循环
      p.loop = false;
      if (g.startNext && !c.handed) { q.currentTime = 0; q.volume = 0; q.play().catch(() => {}); c.handed = true; }
      p.volume = c.vol * master * g.current;
      if (c.handed) q.volume = c.vol * master * g.next;
      if (p.ended || p.currentTime >= p.duration - 0.05) { p.pause(); p.currentTime = 0; c.cur = 1 - c.cur; c.handed = false; }
    }
  }, 200);

  function render(c) {
    if (!c.el) return;
    c.el.classList.toggle('on', c.on);
    c.el.querySelector('.s-play').textContent = c.on ? '❚❚' : '▶';
  }
  function build() {
    const ul = $('#soundList'); ul.innerHTML = '';
    for (const s of JT.SOUNDS) {
      const c = channel(s);
      const li = document.createElement('li');
      li.innerHTML = '<div class="s-top"><button class="s-play" aria-label="播放">▶</button><span class="s-label"></span><button class="s-next">换一段</button></div>' +
        '<input class="s-vol" type="range" min="0" max="1" step="0.01" aria-label="音量"><div class="s-credit"></div>';
      li.querySelector('.s-label').textContent = s.label;
      const vol = li.querySelector('.s-vol'); vol.value = c.vol;
      c.el = li; render(c); if (c.list) showSound(c);
      li.querySelector('.s-play').onclick = () => (c.on ? stop(c) : start(c));
      vol.oninput = () => { c.vol = Number(vol.value); if (prefs) prefs.set(s.id, { volume: c.vol }); };
      li.querySelector('.s-next').onclick = async () => {
        if (!c.list) { await start(c); return; }
        c.pick = (c.pick + 1) % c.list.length; if (prefs) prefs.set(s.id, { pick: c.pick });
        const wasOn = c.on; setSrc(c); if (wasOn) start(c);
      };
      ul.append(li);
    }
  }

  function setTimerButtons(min) { document.querySelectorAll('.timer button').forEach(b => b.classList.toggle('on', Number(b.dataset.min) === min)); }
  document.querySelectorAll('.timer button').forEach(b => b.onclick = () => {
    const min = Number(b.dataset.min); setTimerButtons(min);
    timerEnd = min ? Date.now() + min * 60000 : 0;
    if (!min) { master = 1; $('#timerLeft').textContent = ''; const m = document.getElementById('audio'); if (m) m.volume = 1; }
  });
  $('#stopAll').onclick = stopAll;

  function showSetup(msg) { $('#fsSetup').hidden = false; $('#soundPanel').hidden = true; $('#fsKeyMsg').textContent = msg || ''; }
  function showPanel() { $('#fsSetup').hidden = true; $('#soundPanel').hidden = false; }
  function refresh() { if (!prefs) return showSetup('这个浏览器不让网页存数据，Key 存不下来。'); if (prefs.getKey()) showPanel(); else showSetup(''); }

  $('#fsKeyForm').onsubmit = e => {
    e.preventDefault();
    const k = $('#fsKeyInput').value.trim();
    if (!/^[A-Za-z0-9]{10,80}$/.test(k)) { $('#fsKeyMsg').textContent = '看起来不像 Freesound 的 Key，它通常是一长串字母和数字。'; return; }
    try { prefs.setKey(k); } catch (e2) { $('#fsKeyMsg').textContent = '这个浏览器不让存数据，换个浏览器试试。'; return; }
    $('#fsKeyInput').value = ''; Object.values(channels).forEach(c => { c.list = null; }); build(); showPanel();
  };
  const changeBtn = $('#btnChangeFsKey');
  if (changeBtn) changeBtn.onclick = () => { stopAll(); if (prefs) prefs.clearKey(); Object.values(channels).forEach(c => { c.list = null; }); build(); showView('nature'); refresh(); };
  const tab = document.querySelector('.tabs button[data-view="nature"]');
  if (tab) tab.addEventListener('click', refresh);

  build(); refresh();
})();
