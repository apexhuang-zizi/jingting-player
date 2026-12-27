// 核心逻辑：向 Jamendo 要歌、过滤、记录喜欢/跳过。网页和测试共用。
(function (root) {
  'use strict';
  const API = 'https://api.jamendo.com/v3.0';
  const KEY_NAME = 'jingting.clientId';
  const FB_NAME = 'jingting.feedback.v1';
  // 带这些标签的歌不推：常带刻意的杂音或低保真效果
  const BLOCKED_TAGS = ['lofi', 'lo-fi', 'noise', 'vinyl', 'chiptune', '8bit'];
  const CATEGORIES = [
    { id: 'piano',     label: '钢琴',   fuzzytags: 'piano' },
    { id: 'light',     label: '轻音乐', fuzzytags: 'relaxation+easylistening+newage+calm' },
    { id: 'classical', label: '古典',   fuzzytags: 'classical+orchestral' },
    { id: 'chinese',   label: '中国风', fuzzytags: 'chinese+guzheng+erhu+asian', search: 'chinese' },
    { id: 'guitar',    label: '吉他',   fuzzytags: 'acousticguitar+guitar' },
    { id: 'ambient',   label: '氛围',   fuzzytags: 'ambient+meditation' },
  ];
  const LIMIT = 30;

  function buildUrl(clientId, q, apiBase) {
    const p = new URLSearchParams({
      client_id: clientId, format: 'json', limit: String(LIMIT), offset: String(Math.max(0, q.offset | 0)),
      include: 'musicinfo licenses',
      audioformat: 'mp32',        // 高音质 VBR，不用默认的 96kbps
      imagesize: '300',
      durationbetween: '60_1500', // 去掉太短的片段
      boost: 'popularity_total',
    });
    const search = String(q.search || '').trim().slice(0, 100);
    const cat = CATEGORIES.find(c => c.id === q.cat) || CATEGORIES[0];
    if (search) p.set('search', search);
    else { p.set('fuzzytags', cat.fuzzytags); if (cat.search) p.set('search', cat.search); }
    if (q.instrumental) p.set('vocalinstrumental', 'instrumental');
    return (apiBase || API) + '/tracks/?' + p.toString();
  }

  function slimTrack(t) {
    const mi = t.musicinfo || {}; const tags = mi.tags || {};
    return {
      id: String(t.id), name: String(t.name || ''), artist: String(t.artist_name || ''), album: String(t.album_name || ''),
      duration: Number(t.duration) || 0, image: t.album_image || t.image || '', audio: t.audio || '',
      page: t.shareurl || ('https://www.jamendo.com/track/' + t.id), license: t.license_ccurl || '',
      downloadAllowed: !!t.audiodownload_allowed,
      tags: { genres: tags.genres || [], instruments: tags.instruments || [], vartags: tags.vartags || [] },
      vocal: mi.vocalinstrumental || '', speed: mi.speed || '',
    };
  }
  function hasBlockedTag(t) {
    return [...t.tags.genres, ...t.tags.instruments, ...t.tags.vartags].some(s => BLOCKED_TAGS.includes(String(s).toLowerCase()));
  }

  // 先用普通请求；浏览器不让跨域时改用 Jamendo 支持的 JSONP
  function jsonp(url, doc) {
    return new Promise((resolve, reject) => {
      const cb = 'jt_cb_' + Date.now() + '_' + Math.floor(Math.random() * 1e6);
      const s = doc.createElement('script');
      const done = () => { delete root[cb]; s.remove(); };
      root[cb] = data => { done(); resolve(data); };
      s.onerror = () => { done(); reject(new Error('连不上 Jamendo')); };
      s.src = url + '&callback=' + cb;
      doc.head.appendChild(s);
      setTimeout(() => { if (root[cb]) { done(); reject(new Error('Jamendo 没有回应')); } }, 15000);
    });
  }
  async function getJson(url, env) {
    try {
      const r = await env.fetch(url);
      if (!r.ok) throw Object.assign(new Error('Jamendo 返回 HTTP ' + r.status), { http: true });
      return await r.json();
    } catch (e) {
      if (e.http || !env.document) throw e;
      return jsonp(url, env.document);
    }
  }

  async function fetchTracks(clientId, q, env, skippedIds) {
    if (!clientId) throw Object.assign(new Error('还没填 Key'), { code: 'NO_KEY' });
    const body = await getJson(buildUrl(clientId, q, env.apiBase), env);
    const h = body.headers || {};
    if (h.status && h.status !== 'success') {
      const msg = String(h.error_message || h.status);
      throw Object.assign(new Error('Jamendo 报错：' + msg), { code: /client/i.test(msg) ? 'BAD_KEY' : 'UPSTREAM' });
    }
    const raw = Array.isArray(body.results) ? body.results : [];
    const skipped = new Set(skippedIds || []);
    const tracks = raw.map(slimTrack).filter(t => t.audio && !hasBlockedTag(t) && !skipped.has(t.id));
    return { tracks, nextOffset: raw.length < LIMIT ? null : (q.offset | 0) + LIMIT };
  }

  // ---------- 本机记录 ----------
  // 事件：like / unlike / skip / complete（听完，留给推荐用，不改变喜欢和跳过的状态）
  function Store(storage) {
    const read = () => { try { return JSON.parse(storage.getItem(FB_NAME)) || { events: [] }; } catch { return { events: [] }; } };
    return {
      getKey() { try { return (storage.getItem(KEY_NAME) || '').trim(); } catch { return ''; } },
      setKey(k) { storage.setItem(KEY_NAME, String(k).trim()); },
      clearKey() { storage.removeItem(KEY_NAME); },
      add(action, track, listenedSec) {
        if (!['like', 'unlike', 'skip', 'complete'].includes(action)) throw new Error('bad action');
        const db = read();
        db.events.push({ action, at: new Date().toISOString(), listenedSec: Math.round(listenedSec || 0), track });
        storage.setItem(FB_NAME, JSON.stringify(db));
      },
      summary() {
        const latest = new Map();
        for (const ev of read().events) if (ev.action !== 'complete') latest.set(ev.track.id, ev);
        const liked = [], skippedIds = [];
        for (const ev of latest.values()) { if (ev.action === 'like') liked.push(ev.track); if (ev.action === 'skip') skippedIds.push(ev.track.id); }
        return { liked: liked.reverse(), skippedIds };
      },
      exportText() { return JSON.stringify(read(), null, 1); },
    };
  }


  // ---------- 自然音效（Freesound） ----------
  const FS_API = 'https://freesound.org/apiv2';
  const FS_KEY_NAME = 'jingting.freesoundKey';
  // 每种只用一两个核心词（Freesound 会要求所有词同时出现），减号表示排除
  const SOUNDS = [
    { id: 'rain',     group: 'nature', label: '下雨',     query: 'rain -thunder -music -voice -talking -people' },
    { id: 'waves',    group: 'nature', label: '海浪',     query: 'ocean waves -music -voice -people' },
    { id: 'birds',    group: 'nature', label: '鸟鸣',     query: 'birdsong -music -voice -traffic' },
    { id: 'wind',     group: 'nature', label: '风声',     query: 'wind -music -voice -microphone' },
    { id: 'stream',   group: 'nature', label: '溪水',     query: 'stream water -music -voice -traffic' },
    { id: 'thunder',  group: 'nature', label: '远处雷雨', query: 'thunderstorm -music -voice -people' },
    { id: 'crickets', group: 'nature', label: '夏夜虫鸣', query: 'crickets night -music -voice -traffic' },
    { id: 'fire',     group: 'life',   label: '篝火噼啪', query: 'fireplace crackling -music -voice -people' },
    { id: 'train',    group: 'life',   label: '火车车厢', query: 'train interior -music -announcement -voice' },
    { id: 'fan',      group: 'life',   label: '风扇声',   query: 'fan hum -music -voice' },
    { id: 'purr',     group: 'life',   label: '猫咪呼噜', query: 'cat purring -music -voice' },
  ];
  // 浏览器自己生成的噪音：不用 Key、不用联网，循环没有缝
  const NOISES = [
    { id: 'white', group: 'noise', label: '白噪音',   note: '均匀的沙沙声' },
    { id: 'pink',  group: 'noise', label: '粉红噪音', note: '比白噪音柔和，像远处的雨' },
    { id: 'brown', group: 'noise', label: '棕色噪音', note: '最低沉，像瀑布或飞机舱' },
  ];
  const GROUPS = [{ id: 'nature', label: '自然' }, { id: 'life', label: '生活' }, { id: 'noise', label: '噪音' }];
  // 生成一段可以无缝循环的噪音：多生成 fade 个样本，把尾巴和开头交叉淡化
  function makeNoise(kind, n, fade, rand) {
    rand = rand || Math.random;
    const total = n + fade, x = new Float32Array(total);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0;
    for (let i = 0; i < total; i++) {
      const w = rand() * 2 - 1;
      if (kind === 'pink') { // Paul Kellet 的粉红噪音滤波
        b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.96900 * b2 + w * 0.1538520;
        b3 = 0.86650 * b3 + w * 0.3104856; b4 = 0.55000 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.0168980;
        x[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.09; b6 = w * 0.115926;
      } else if (kind === 'brown') { last = (last + 0.02 * w) / 1.02; x[i] = last * 3.0; }
      else x[i] = w * 0.5;
    }
    const out = x.slice(0, n);
    for (let i = 0; i < fade; i++) { const k = i / fade; out[i] = x[i] * Math.sin(k * Math.PI / 2) + x[n + i] * Math.cos(k * Math.PI / 2); }
    return out;
  }
  const PAGE_SIZE = 40;
  function buildSoundUrl(token, soundId, path, apiBase, page) {
    const s = SOUNDS.find(x => x.id === soundId);
    if (!s) throw new Error('unknown sound');
    const p = new URLSearchParams({
      query: s.query,
      filter: 'duration:[60 TO 1800]',   // 一分钟以上；授权在下面自己筛
      sort: 'downloads_desc',            // 下载多的通常是好录音
      fields: 'id,name,username,duration,previews,license,avg_rating,num_ratings,url',
      page_size: String(PAGE_SIZE),
      page: String(page || 1),
      token,
    });
    return (apiBase || FS_API) + (path || '/search/') + '?' + p.toString();
  }
  // 只要 CC0 和 CC-BY（署名）；不要非商用、采样等限制更多的授权
  function licenseKind(lic) {
    const l = String(lic || '').toLowerCase();
    if (l.includes('/zero/') || l === 'creative commons 0' || l === 'cc0') return 'CC0';
    if (l === 'attribution' || /\/licenses\/by\/\d/.test(l)) return 'CC-BY';
    return '';
  }
  function slimSound(x) {
    const pv = x.previews || {};
    return { id: String(x.id), name: String(x.name || ''), user: String(x.username || ''), duration: Number(x.duration) || 0,
      audio: pv['preview-hq-mp3'] || pv['preview-hq-ogg'] || '', page: x.url || ('https://freesound.org/s/' + x.id + '/'),
      license: licenseKind(x.license), rating: Number(x.avg_rating) || 0, ratings: Number(x.num_ratings) || 0 };
  }
  async function fetchSounds(token, soundId, env, page) {
    if (!token) throw Object.assign(new Error('还没填 Freesound 的 Key'), { code: 'NO_KEY' });
    page = page || 1;
    let r = await env.fetch(buildSoundUrl(token, soundId, '/search/', env.fsApiBase, page));
    if (r.status === 404 && page > 1) return { list: [], more: false };
    if (r.status === 404) r = await env.fetch(buildSoundUrl(token, soundId, '/search/text/', env.fsApiBase, page));
    if (r.status === 401 || r.status === 403) throw Object.assign(new Error('Freesound 说这个 Key 不对'), { code: 'BAD_KEY' });
    if (r.status === 404) return { list: [], more: false };
    if (!r.ok) throw new Error('Freesound 返回 HTTP ' + r.status);
    const body = await r.json();
    const raw = Array.isArray(body.results) ? body.results : [];
    const list = raw.map(slimSound).filter(x => x.audio && x.license);
    return { list, more: !!body.next && raw.length > 0 };
  }
  function SoundPrefs(storage) {
    const NAME = 'jingting.sounds.v1', FAV_NAME = 'jingting.soundFavs.v1';
    const read = () => { try { return JSON.parse(storage.getItem(NAME)) || {}; } catch { return {}; } };
    return {
      getKey() { try { return (storage.getItem(FS_KEY_NAME) || '').trim(); } catch { return ''; } },
      setKey(k) { storage.setItem(FS_KEY_NAME, String(k).trim()); },
      clearKey() { storage.removeItem(FS_KEY_NAME); },
      get(id) { return Object.assign({ volume: 0.7, pick: 0 }, read()[id] || {}); },
      set(id, v) { const all = read(); all[id] = Object.assign(this.get(id), v); storage.setItem(NAME, JSON.stringify(all)); },
      // 收藏的录音：[{ soundId, clip }]，最新的在前
      favs() { try { return JSON.parse(storage.getItem(FAV_NAME)) || []; } catch { return []; } },
      isFav(clipId) { return this.favs().some(f => f.clip.id === clipId); },
      toggleFav(soundId, clip) {
        let f = this.favs(); const on = f.some(x => x.clip.id === clip.id);
        f = on ? f.filter(x => x.clip.id !== clip.id) : [{ soundId, clip }].concat(f);
        storage.setItem(FAV_NAME, JSON.stringify(f)); return !on;
      },
    };
  }
  // 无缝循环：快放完前 fade 秒，另一个播放器从头淡入，当前的淡出
  function loopGains(t, duration, fade) {
    if (!duration || duration <= fade * 2) return null;
    const left = duration - t;
    if (left > fade) return { current: 1, next: 0, startNext: false };
    const k = Math.max(0, Math.min(1, 1 - left / fade));
    return { current: Math.cos(k * Math.PI / 2), next: Math.sin(k * Math.PI / 2), startNext: true };
  }

  const Lib = { NOISES, GROUPS, makeNoise, SOUNDS, buildSoundUrl, slimSound, licenseKind, fetchSounds, SoundPrefs, loopGains, CATEGORIES, BLOCKED_TAGS, buildUrl, slimTrack, hasBlockedTag, fetchTracks, Store };
  if (typeof module !== 'undefined' && module.exports) module.exports = Lib; else root.JT = Lib;
})(typeof window !== 'undefined' ? window : globalThis);
