// 核心逻辑：向 Jamendo 要歌、过滤、记录喜欢/跳过。网页和测试共用。
(function (root) {
  'use strict';
  const API = 'https://api.jamendo.com/v3.0';
  const KEY_NAME = 'jingting.clientId';
  const FB_NAME = 'jingting.feedback.v1';
  // 带这些标签的歌不推：常带刻意的杂音或低保真效果
  const BLOCKED_TAGS = ['lofi', 'lo-fi', 'noise', 'vinyl', 'chiptune', '8bit'];
  const CATEGORIES = [
    // 为你推荐：按你喜欢和跳过的标签打分，见下面 fetchRecommendations
    { id: 'foryou',    label: '为你推荐', foryou: true },
    { id: 'piano',     label: '钢琴',   fuzzytags: 'piano' },
    { id: 'light',     label: '轻音乐', fuzzytags: 'relaxation+easylistening+newage+calm' },
    { id: 'classical', label: '古典',   fuzzytags: 'classical+orchestral' },
    // 命中任意一个标签就算（fuzzytags 是“或”），不再叠搜索词
    { id: 'chinese',   label: '中国风', fuzzytags: 'chinese+china+asian+oriental+guzheng+erhu+pipa+dizi+suona+harmonica', fallbackSearch: 'chinese' },
    // 中文歌词、带人声；结果太少时退回搜索 chinese / mandarin
    { id: 'cvocal',    label: '华语歌声', lang: 'zh', vocal: true, fallbackSearch: 'chinese mandarin' },
    // 钢琴名曲不走 Jamendo，见下面 fetchClassics
    { id: 'classics',  label: '钢琴名曲', classics: true },
    { id: 'guitar',    label: '吉他',   fuzzytags: 'acousticguitar+guitar' },
    { id: 'ambient',   label: '氛围',   fuzzytags: 'ambient+meditation' },
  ];
  const LIMIT = 30;

  function buildUrl(clientId, q, apiBase) {
    const p = new URLSearchParams({
      client_id: clientId, format: 'json', limit: String(LIMIT), offset: String(Math.max(0, q.offset | 0)),
      include: 'musicinfo licenses',
      audioformat: 'mp32',        // 高音质 VBR，不用默认的 96kbps
      audiodlformat: 'mp32',      // 下载也用高音质
      imagesize: '300',
      durationbetween: '60_1500', // 去掉太短的片段
      boost: 'popularity_total',
    });
    const search = String(q.search || '').trim().slice(0, 100);
    const piano = CATEGORIES.find(c => c.id === 'piano');
    let cat = CATEGORIES.find(c => c.id === q.cat) || piano;
    if (!cat.fuzzytags && !cat.lang) cat = piano;   // 为你推荐、钢琴名曲不走这里
    if (search) p.set('search', search);
    else if (cat.lang) { p.set('lang', cat.lang); if (q.fallback) p.set('search', cat.fallbackSearch); }
    // 注意：Jamendo 要的分隔符是网址里的“+”（也就是空格），不能写成字面上的“+”号，
    // 否则整串会被当成一个标签，一首都搜不到。所以这里换成空格，让浏览器编码成 +
    else if (q.fallback === 'search') p.set('search', cat.fallbackSearch || cat.fuzzytags.split('+')[0]);
    else { p.set('fuzzytags', cat.fuzzytags.replace(/\+/g, ' ')); if (cat.search) p.set('search', cat.search); }
    if (!search && cat.vocal) p.set('vocalinstrumental', 'vocal');
    else if (q.instrumental && !q.fallback) p.set('vocalinstrumental', 'instrumental');
    return (apiBase || API) + '/tracks/?' + p.toString();
  }

  function slimTrack(t) {
    const mi = t.musicinfo || {}; const tags = mi.tags || {};
    return {
      id: String(t.id), name: String(t.name || ''), artist: String(t.artist_name || ''), album: String(t.album_name || ''),
      duration: Number(t.duration) || 0, image: t.album_image || t.image || '', audio: t.audio || '',
      page: t.shareurl || ('https://www.jamendo.com/track/' + t.id), license: t.license_ccurl || '',
      downloadAllowed: !!t.audiodownload_allowed, download: t.audiodownload_allowed ? (t.audiodownload || '') : '',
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
    const cat = CATEGORIES.find(c => c.id === q.cat);
    // 一首都没有时放宽条件再试：先不限纯音乐，再改成按文字搜索
    if (!raw.length && !q.search && !(q.offset | 0) && cat) {
      if (cat.lang && !q.fallback) return fetchTracks(clientId, Object.assign({}, q, { fallback: true }), env, skippedIds);
      if (cat.fuzzytags && !q.fallback && q.instrumental) return fetchTracks(clientId, Object.assign({}, q, { fallback: 'any' }), env, skippedIds);
      if (cat.fuzzytags && q.fallback !== 'search' && cat.fallbackSearch) return fetchTracks(clientId, Object.assign({}, q, { fallback: 'search' }), env, skippedIds);
    }
    const skipped = new Set(skippedIds || []);
    const tracks = raw.map(slimTrack).filter(t => t.audio && !hasBlockedTag(t) && !skipped.has(t.id));
    return { tracks, nextOffset: raw.length < LIMIT ? null : (q.offset | 0) + LIMIT };
  }


  // ---------- 钢琴名曲：只用几批干净的近年公开录音 ----------
  // archive.org 上的合集（CC0）：Musopen 肖邦全集、石坂公美子的开放版哥德堡变奏曲
  const IA_ITEMS = [
    { id: 'musopen-chopin', artist: 'Musopen', album: '肖邦全集', license: 'CC0' },
    { id: 'OpenGoldbergVariations', artist: 'Kimiko Ishizaka', album: '巴赫 哥德堡变奏曲（开放版）', license: 'CC0' },
  ];
  // Wikimedia Commons 上 Musopen 自己的录音（只要作者或来源里写着 Musopen 的）
  const COMMONS_QUERIES = ['Musopen Beethoven sonata', 'Musopen Beethoven', 'Musopen Mozart piano', 'Musopen Schubert', 'Musopen Liszt', 'Musopen Debussy', 'Musopen Schumann'];
  const parseLen = v => { if (v == null) return 0; const s = String(v); if (s.includes(':')) return s.split(':').reduce((a, b) => a * 60 + Number(b), 0); return Number(s) || 0; };
  const classicTags = { genres: ['classical'], instruments: ['piano'], vartags: [] };
  function cleanTitle(name) {
    return String(name).replace(/\.mp3$/i, '').replace(/^.*?(Goldberg Variations, BWV 988 \(Piano\) - |GoldbergVariationsBwv988piano-)/, '').replace(/^\d+\s*/, '').trim();
  }
  function iaTracks(item, meta) {
    const files = (meta && Array.isArray(meta.files)) ? meta.files : [];
    return files.filter(f => f.format === 'VBR MP3' && f.name).map(f => ({
      id: 'ia:' + item.id + ':' + f.name, name: f.title || cleanTitle(f.name), artist: item.artist, album: item.album,
      duration: parseLen(f.length), image: '', audio: 'https://archive.org/download/' + item.id + '/' + encodeURIComponent(f.name).replace(/%2F/g, '/'),
      page: 'https://archive.org/details/' + item.id, license: item.license, downloadAllowed: true, download: 'https://archive.org/download/' + item.id + '/' + encodeURIComponent(f.name), tags: classicTags, vocal: 'instrumental', speed: '',
    }));
  }
  function commonsTracks(body) {
    const pages = body && body.query && body.query.pages ? Object.values(body.query.pages) : [];
    const out = [];
    for (const pg of pages) {
      const ii = (pg.imageinfo || [])[0]; if (!ii || !/^audio\//.test(ii.mime || '')) continue;
      const em = ii.extmetadata || {};
      const who = [em.Artist, em.Credit, em.ImageDescription].map(x => (x && x.value) || '').join(' ');
      if (!/musopen/i.test(who)) continue;   // 只要 Musopen 的录音
      const lic = ((em.LicenseShortName && em.LicenseShortName.value) || '').trim();
      if (!/public domain|cc0|cc[ -]by(?![ -]?(nc|nd))/i.test(lic)) continue;
      const title = String(pg.title || '').replace(/^File:/, '').replace(/\.(ogg|oga|flac|mp3|wav|opus)$/i, '');
      out.push({ id: 'wc:' + pg.pageid, name: title, artist: 'Musopen', album: 'Wikimedia Commons', duration: Number(ii.duration) || 0, image: '',
        audio: ii.url, page: ii.descriptionurl || ('https://commons.wikimedia.org/wiki/' + encodeURIComponent(pg.title)), license: lic,
        downloadAllowed: true, download: ii.url, tags: classicTags, vocal: 'instrumental', speed: '' });
    }
    return out;
  }
  async function fetchClassics(env, skippedIds) {
    const get = async u => { const r = await env.fetch(u); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); };
    const commonsUrl = q => 'https://commons.wikimedia.org/w/api.php?' + new URLSearchParams({
      action: 'query', format: 'json', origin: '*', generator: 'search', gsrnamespace: '6', gsrsearch: q + ' filemime:audio', gsrlimit: '30',
      prop: 'imageinfo', iiprop: 'url|mime|extmetadata|size', iiextmetadatafilter: 'Artist|Credit|ImageDescription|LicenseShortName' }).toString();
    const jobs = [
      ...COMMONS_QUERIES.map(q => get(commonsUrl(q)).then(commonsTracks)),
      ...IA_ITEMS.map(it => get('https://archive.org/metadata/' + it.id).then(m => iaTracks(it, m))),
    ];
    const results = await Promise.allSettled(jobs);
    const seen = new Set(), skipped = new Set(skippedIds || []), tracks = [];
    for (const r of results) if (r.status === 'fulfilled') for (const t of r.value) {
      if (seen.has(t.id) || skipped.has(t.id) || !t.audio) continue; seen.add(t.id); tracks.push(t);
    }
    if (!tracks.length && results.every(r => r.status === 'rejected')) throw new Error('连不上 archive.org 和 Wikimedia');
    return { tracks, nextOffset: null };
  }


  // ---------- 歌名中文：古典术语对照表 + 免费的 MyMemory 机器翻译 ----------
  const GLOSS = [
    ['Grande Valse Brillante', '华丽大圆舞曲'], ['Grande Valse Brilliante', '华丽大圆舞曲'], ['Fantasie[- ]Impromptu', '幻想即兴曲'],
    ['Allegro de Concert', '音乐会快板'], ['Goldberg Variations', '哥德堡变奏曲'], ['Well[- ]Tempered Clavier', '平均律钢琴曲集'],
    ['Aria da Capo e Fine', '咏叹调（反复，终曲）'], ['Moonlight', '月光'], ['Path[eé]tique', '悲怆'], ['Appassionata', '热情'],
    ['F[uü]r Elise', '致爱丽丝'], ['Heroic', '英雄'], ['Revolutionary', '革命'], ['Raindrop', '雨滴'], ['Minute', '小狗'],
    ['Nocturnes?', '夜曲'], ['Ballades?', '叙事曲'], ['Sonatas?', '奏鸣曲'], ['Sonatinas?', '小奏鸣曲'], ['Waltz(es)?', '圆舞曲'], ['Valse', '圆舞曲'],
    ['Mazurkas?', '玛祖卡'], ['Polonaises?', '波兰舞曲'], ['Preludes?', '前奏曲'], ['[EÉ]tudes?', '练习曲'], ['Impromptus?', '即兴曲'],
    ['Fantas(y|ie|ia)', '幻想曲'], ['Scherzos?', '谐谑曲'], ['Berceuse', '摇篮曲'], ['Barcarolle', '船歌'], ['Tarantel(le|la)', '塔兰泰拉'],
    ['Rondo', '回旋曲'], ['Variations?', '变奏曲'], ['Variatio', '变奏'], ['Aria', '咏叹调'], ['Fugues?', '赋格'], ['Canon(e)?', '卡农'],
    ['Concerto', '协奏曲'], ['Symphony', '交响曲'], ['Suite', '组曲'], ['Bagatelle', '小品'], ['Songs? Without Words', '无词歌'],
    ['Lullaby', '摇篮曲'], ['Minuet', '小步舞曲'], ['Gavotte', '加沃特舞曲'], ['Invention', '创意曲'], ['Toccata', '托卡塔'], ['Quodlibet', '集腋曲'],
    ['Ouverture|Overture', '序曲'], ['Adagio', '柔板'], ['Andante', '行板'], ['Allegro', '快板'], ['Largo', '广板'], ['Presto', '急板'], ['Lento', '慢板'],
    ['Piano', '钢琴'], ['sostenuto', '持续地'], ['cantabile', '如歌地'], ['con moto', '稍快'], ['ma non troppo', '但不过分'],
    ['Ludwig van Beethoven', '贝多芬'], ['Beethoven', '贝多芬'], ['Fr[eé]d[eé]ric Chopin', '肖邦'], ['Chopin', '肖邦'],
    ['Johann Sebastian Bach|J\\.\\s?S\\.\\s?Bach', '巴赫'], ['Bach', '巴赫'], ['Wolfgang Amadeus Mozart', '莫扎特'], ['Mozart', '莫扎特'],
    ['Franz Schubert', '舒伯特'], ['Schubert', '舒伯特'], ['Franz Liszt', '李斯特'], ['Liszt', '李斯特'], ['Claude Debussy', '德彪西'], ['Debussy', '德彪西'],
    ['Robert Schumann', '舒曼'], ['Schumann', '舒曼'], ['Tchaikovsky', '柴可夫斯基'], ['Brahms', '勃拉姆斯'], ['Mendelssohn', '门德尔松'],
  ];
  const KEY_NAMES = { major: '大调', minor: '小调' };
  function glossTitle(text) {
    let t = String(text || ''), hits = 0;
    // 连在一起的文件名（NocturneOp.9No.1InBFlatMinor）先拆开
    if (!/\s/.test(t)) t = t.replace(/([a-z])([A-Z0-9])/g, '$1 $2').replace(/([A-Z])([A-Z][a-z])/g, '$1 $2').replace(/(\d)([A-Za-z])/g, '$1 $2');
    t = t.replace(/\ba 1 ovvero 2 Clav\.?/gi, () => { hits++; return '（1 或 2 层键盘）'; }).replace(/\ba (\d) Clav\.?/gi, (m, n) => { hits++; return '（' + n + ' 层键盘）'; });
    // 调性：in E flat major → 降E大调
    t = t.replace(/\bin ([A-G])(?:[ -]?(flat|sharp))? (major|minor)\b/gi, (m, k, acc, mode) => { hits++; return (acc ? (/flat/i.test(acc) ? '降' : '升') : '') + k.toUpperCase() + KEY_NAMES[mode.toLowerCase()]; });
    t = t.replace(/\b([A-G])(?:[ -]?(flat|sharp))?[ -](major|minor)\b/gi, (m, k, acc, mode) => { hits++; return (acc ? (/flat/i.test(acc) ? '降' : '升') : '') + k.toUpperCase() + KEY_NAMES[mode.toLowerCase()]; });
    t = t.replace(/\bOp\.?\s*(\d+)/gi, (m, n) => { hits++; return '作品' + n; });
    t = t.replace(/\b(?:no|nr|n°)\.?\s*(\d+)/gi, (m, n) => { hits++; return '第' + n + '号'; });
    t = t.replace(/\bBWV\s*(\d+)/gi, (m, n) => { hits++; return 'BWV ' + n; });
    for (const [en, zh] of GLOSS) t = t.replace(new RegExp('\\b(' + en + ')\\b', 'gi'), () => { hits++; return zh; });
    return { text: t.replace(/\s{2,}/g, ' ').trim(), hits };
  }
  const hasCJK = s => /[\u3400-\u9fff]/.test(String(s || ''));
  // 返回 { zh, how }：how 是 'gloss'（对照表）、'mt'（机器翻译）、'none'（本来就是中文）
  async function translateTitle(text, env, cache) {
    const src = String(text || '').trim();
    if (!src) return { zh: '', how: 'none' };
    if (hasCJK(src) && !/[A-Za-z]{3,}/.test(src)) return { zh: src, how: 'none' };
    const g = glossTitle(src);
    if (g.hits >= 1 && (!/[A-Za-z]{4,}/.test(g.text.replace(/BWV/g, '')) || g.hits >= 2)) return { zh: g.text, how: 'gloss' };
    const key = 'mt:' + src;
    if (cache && cache.get(key)) return { zh: cache.get(key), how: 'mt' };
    const u = 'https://api.mymemory.translated.net/get?' + new URLSearchParams({ q: src.slice(0, 450), langpair: 'en|zh-CN' }).toString();
    const r = await env.fetch(u);
    if (!r.ok) throw new Error('翻译服务返回 HTTP ' + r.status);
    const body = await r.json();
    const zh = body && body.responseData && body.responseData.translatedText;
    if (!zh || Number(body.responseStatus) >= 400 || /MYMEMORY WARNING|QUOTA/i.test(zh)) throw new Error('今天的免费翻译额度可能用完了');
    if (cache) cache.set(key, zh);
    return { zh, how: 'mt' };
  }
  function TranslationCache(storage) {
    const NAME = 'jingting.tr.v1';
    const read = () => { try { return JSON.parse(storage.getItem(NAME)) || {}; } catch { return {}; } };
    return {
      get(k) { return read()[k]; },
      set(k, v) { try { const all = read(); const keys = Object.keys(all); if (keys.length > 2000) delete all[keys[0]]; all[k] = v; storage.setItem(NAME, JSON.stringify(all)); } catch { /* 存不下就不存 */ } },
    };
  }


  // ---------- 为你推荐 ----------
  const TAG_ZH = { piano: '钢琴', calm: '平静', relaxation: '放松', relaxing: '放松', ambient: '氛围', classical: '古典', guitar: '吉他', acousticguitar: '原声吉他',
    newage: '新世纪', easylistening: '轻松', cinematic: '电影感', chillout: '舒缓', soundtrack: '配乐', acoustic: '原声', strings: '弦乐', violin: '小提琴',
    cello: '大提琴', flute: '长笛', orchestral: '管弦', meditation: '冥想', romantic: '浪漫', peaceful: '宁静', sad: '忧伤', melancholic: '忧郁', happy: '欢快',
    dreamy: '梦幻', world: '世界音乐', jazz: '爵士', pop: '流行', folk: '民谣', electronic: '电子', lounge: '休闲', emotional: '动情', soft: '柔和',
    chinese: '中国风', asian: '亚洲', oriental: '东方', guzheng: '古筝', erhu: '二胡', pipa: '琵琶', dizi: '笛子', suona: '唢呐', harmonica: '口琴', vocal: '人声', singersongwriter: '唱作' };
  const tagLabel = t => TAG_ZH[String(t).toLowerCase()] || t;
  // 喜欢 +3，取消喜欢 -3，听完 +1，跳过 -1（开头 15 秒内就跳过 -2）
  function tagScores(events) {
    const sc = {};
    for (const ev of events || []) {
      const w = ev.action === 'like' ? 3 : ev.action === 'unlike' ? -3 : ev.action === 'complete' ? 1 : ev.action === 'skip' ? ((ev.listenedSec || 0) < 15 ? -2 : -1) : 0;
      if (!w || !ev.track || !ev.track.tags) continue;
      const t = ev.track.tags;
      for (const tag of new Set([...(t.genres || []), ...(t.instruments || []), ...(t.vartags || [])].map(x => String(x).toLowerCase()))) sc[tag] = (sc[tag] || 0) + w;
    }
    return sc;
  }
  function topTags(sc, n) {
    return Object.entries(sc).filter(([t, v]) => v > 0 && !BLOCKED_TAGS.includes(t)).sort((a, b) => b[1] - a[1]).slice(0, n || 4).map(x => x[0]);
  }
  function scoreTrack(t, sc) {
    return [...t.tags.genres, ...t.tags.instruments, ...t.tags.vartags].reduce((a, x) => a + (sc[String(x).toLowerCase()] || 0), 0);
  }
  async function fetchRecommendations(clientId, q, env, store) {
    const sum = store.summary();
    if (sum.liked.length < 3) throw Object.assign(new Error('先多点几首喜欢'), { code: 'NEED_LIKES', have: sum.liked.length });
    const sc = tagScores(store.events());
    const tags = topTags(sc, 4);
    if (!tags.length) throw Object.assign(new Error('还看不出你的口味'), { code: 'NEED_LIKES', have: sum.liked.length });
    if (!clientId) throw Object.assign(new Error('还没填 Key'), { code: 'NO_KEY' });
    const p = new URL(buildUrl(clientId, { offset: q.offset, instrumental: q.instrumental }, env.apiBase));
    p.searchParams.set('fuzzytags', tags.join(' '));
    p.searchParams.set('limit', '60');
    const body = await getJson(p.toString(), env);
    const h = body.headers || {};
    if (h.status && h.status !== 'success') throw Object.assign(new Error('Jamendo 报错：' + (h.error_message || h.status)), { code: /client/i.test(String(h.error_message)) ? 'BAD_KEY' : 'UPSTREAM' });
    const raw = Array.isArray(body.results) ? body.results : [];
    const seen = new Set([...sum.liked.map(t => t.id), ...sum.skippedIds]);
    const tracks = raw.map(slimTrack).filter(t => t.audio && !hasBlockedTag(t) && !seen.has(t.id))
      .map(t => ({ t, s: scoreTrack(t, sc) })).filter(x => x.s > -3).sort((a, b) => b.s - a.s).map(x => x.t);
    return { tracks, nextOffset: raw.length < 60 ? null : (q.offset | 0) + 60, reason: tags };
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
      events() { return read().events; },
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
  // 把生成的噪音存成 WAV（16 位单声道），好交给普通播放器循环播放：熄屏后手机会接着放
  function encodeWav(samples, rate) {
    const n = samples.length, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
    const str = (o, t) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
    str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
    str(36, 'data'); v.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) { const x = Math.max(-1, Math.min(1, samples[i])); v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true); }
    return buf;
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
  // 在这台设备上点过下载的歌（网页看不到手机的下载文件夹，只能自己记）
  function DownloadLog(storage) {
    const NAME = 'jingting.downloads.v1';
    const read = () => { try { const v = JSON.parse(storage.getItem(NAME)); return Array.isArray(v) ? v : []; } catch { return []; } };
    const write = l => storage.setItem(NAME, JSON.stringify(l.slice(0, 500)));
    return {
      list: () => read(),
      has: id => read().some(x => x.track && x.track.id === id),
      add(track, file, now) {
        const l = read().filter(x => x.track && x.track.id !== track.id);
        l.unshift({ track, file, at: now || Date.now() }); write(l);
      },
      remove(id) { write(read().filter(x => x.track && x.track.id !== id)); },
    };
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

  const Lib = { tagLabel, tagScores, topTags, fetchRecommendations, glossTitle, translateTitle, TranslationCache, fetchClassics, iaTracks, commonsTracks, NOISES, GROUPS, makeNoise, encodeWav, SOUNDS, buildSoundUrl, slimSound, licenseKind, fetchSounds, SoundPrefs, DownloadLog, loopGains, CATEGORIES, BLOCKED_TAGS, buildUrl, slimTrack, hasBlockedTag, fetchTracks, Store };
  if (typeof module !== 'undefined' && module.exports) module.exports = Lib; else root.JT = Lib;
})(typeof window !== 'undefined' ? window : globalThis);
