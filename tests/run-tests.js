// 测试核心逻辑（不连网）：node tests/run-tests.js
'use strict';
const assert = require('assert');
const JT = require('../lib.js');
const mem = () => { const m = new Map(); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), _m: m }; };
const mk = (id, genres, extra = {}) => ({ id, name: 'Song ' + id, artist_name: 'A' + id, duration: 200, audio: 'https://a/' + id, shareurl: 'https://www.jamendo.com/track/' + id,
  musicinfo: { tags: { genres, instruments: ['piano'], vartags: [] } }, ...extra });
let lastUrl;
const okEnv = body => ({ fetch: async u => { lastUrl = u; return { ok: true, json: async () => body }; } });
(async () => {
  const u = new URL(JT.buildUrl('KEY1', { cat: 'chinese', instrumental: true, offset: 30 }));
  assert.equal(u.searchParams.get('client_id'), 'KEY1'); assert.equal(u.searchParams.get('audioformat'), 'mp32');
  assert.match(u.searchParams.get('fuzzytags'), /^chinese+/); assert.equal(u.searchParams.get('search'), null);
  assert.equal(u.searchParams.get('vocalinstrumental'), 'instrumental'); assert.equal(u.searchParams.get('offset'), '30');
  const s = new URL(JT.buildUrl('K', { search: 'guzheng' })); assert.equal(s.searchParams.get('fuzzytags'), null);

  const body = { headers: { status: 'success' }, results: [mk('1', ['classical']), mk('2', ['lofi']), mk('3', ['newage']), mk('4', [], { audio: '' })] };
  let r = await JT.fetchTracks('K', { cat: 'piano' }, okEnv(body), ['3']);
  assert.deepEqual(r.tracks.map(t => t.id), ['1'], '去掉 lofi、没音频的、跳过的'); assert.equal(r.nextOffset, null);
  await assert.rejects(JT.fetchTracks('', {}, okEnv(body)), e => e.code === 'NO_KEY');
  await assert.rejects(JT.fetchTracks('bad', {}, okEnv({ headers: { status: 'failed', error_message: 'Your credential is not authorized. (client_id invalid)' } })), e => e.code === 'BAD_KEY');
  await assert.rejects(JT.fetchTracks('K', {}, { fetch: async () => ({ ok: false, status: 500 }) }), /HTTP 500/);

  const st = JT.Store(mem());
  assert.equal(st.getKey(), ''); st.setKey('  abc123  '); assert.equal(st.getKey(), 'abc123');
  const t = JT.slimTrack(mk('9', ['newage']));
  st.add('like', t, 12.3); st.add('complete', t, 200);
  assert.equal(st.summary().liked.length, 1, '听完不冲掉喜欢'); assert.deepEqual(st.summary().liked[0].tags.instruments, ['piano']);
  st.add('skip', t, 3); assert.equal(st.summary().liked.length, 0); assert.deepEqual(st.summary().skippedIds, ['9']);
  assert.throws(() => st.add('hack', t));
  assert.ok(!st.exportText().includes('abc123'), '导出记录里没有 Key');
  st.clearKey(); assert.equal(st.getKey(), '');
  // 中国风 / 华语歌声 / 钢琴名曲
  let cu = new URL(JT.buildUrl('K', { cat: 'chinese', instrumental: true }));
  assert.match(cu.searchParams.get('fuzzytags'), /suona/); assert.match(cu.searchParams.get('fuzzytags'), /dizi/); assert.match(cu.searchParams.get('fuzzytags'), /harmonica/);
  assert.equal(cu.searchParams.get('search'), null, '中国风不再叠搜索词');
  cu = new URL(JT.buildUrl('K', { cat: 'cvocal', instrumental: true }));
  assert.equal(cu.searchParams.get('lang'), 'zh'); assert.equal(cu.searchParams.get('vocalinstrumental'), 'vocal', '华语歌声不受“只要纯音乐”影响'); assert.equal(cu.searchParams.get('fuzzytags'), null);
  const seenUrls = []; let n = 0;
  const fbEnv = { fetch: async u => { seenUrls.push(u); n++; return { ok: true, json: async () => ({ headers: { status: 'success' }, results: n === 1 ? [] : [mk('77', ['pop'])] }) }; } };
  r = await JT.fetchTracks('K', { cat: 'cvocal' }, fbEnv, []);
  assert.deepEqual(r.tracks.map(t => t.id), ['77']); assert.equal(new URL(seenUrls[1]).searchParams.get('search'), 'chinese mandarin', '没结果时退回搜索');
  const ia = JT.iaTracks({ id: 'musopen-chopin', artist: 'Musopen', album: '肖邦全集', license: 'CC0' }, { files: [
    { name: 'Nocturne Op. 9 no. 2 in E flat major.mp3', format: 'VBR MP3', length: '04:36' }, { name: 'x.ogg', format: 'Ogg Vorbis' }, { name: 'Ballade no. 1 - Op. 23.mp3', format: 'VBR MP3', length: '613.2', title: 'Ballade No. 1' }] });
  assert.equal(ia.length, 2); assert.equal(ia[0].name, 'Nocturne Op. 9 no. 2 in E flat major'); assert.equal(ia[0].duration, 276);
  assert.equal(ia[0].audio, 'https://archive.org/download/musopen-chopin/Nocturne%20Op.%209%20no.%202%20in%20E%20flat%20major.mp3'); assert.equal(ia[1].name, 'Ballade No. 1');
  const wc = JT.commonsTracks({ query: { pages: {
    1: { pageid: 1, title: 'File:Beethoven - Moonlight sonata - i.ogg', imageinfo: [{ mime: 'audio/ogg', url: 'https://upload.wikimedia.org/a.ogg', duration: 360, extmetadata: { Artist: { value: 'Musopen' }, LicenseShortName: { value: 'Public domain' } } }] },
    2: { pageid: 2, title: 'File:Other.ogg', imageinfo: [{ mime: 'audio/ogg', url: 'https://u/b.ogg', extmetadata: { Artist: { value: 'Someone 1920' }, LicenseShortName: { value: 'Public domain' } } }] },
    3: { pageid: 3, title: 'File:NC.ogg', imageinfo: [{ mime: 'audio/ogg', url: 'https://u/c.ogg', extmetadata: { Artist: { value: 'Musopen' }, LicenseShortName: { value: 'CC BY-NC 4.0' } } }] },
    4: { pageid: 4, title: 'File:Pic.jpg', imageinfo: [{ mime: 'image/jpeg', url: 'https://u/d.jpg', extmetadata: { Artist: { value: 'Musopen' } } }] } } } });
  assert.deepEqual(wc.map(t => t.name), ['Beethoven - Moonlight sonata - i'], '只要 Musopen 的、可自由用的音频');
  const clEnv = { fetch: async u => /archive\.org/.test(u) ? { ok: false, status: 500 } : { ok: true, json: async () => ({ query: { pages: { 1: { pageid: 9, title: 'File:M.ogg', imageinfo: [{ mime: 'audio/ogg', url: 'https://u/m.ogg', extmetadata: { Credit: { value: 'Recorded by Musopen' }, LicenseShortName: { value: 'CC0' } } }] } } } }) } };
  r = await JT.fetchClassics(clEnv, []); assert.deepEqual(r.tracks.map(t => t.id), ['wc:9'], '一边失败另一边照样出歌，重复的去掉'); assert.equal(r.nextOffset, null);
  await assert.rejects(JT.fetchClassics({ fetch: async () => { throw new Error('offline'); } }, []), /连不上/);
  // 多个标签之间要用网址里的 +（空格），不能是字面的 %2B
  const raw1 = JT.buildUrl('K', { cat: 'chinese', instrumental: true });
  assert.ok(raw1.includes('fuzzytags=chinese+china+asian'), '标签用 + 分隔'); assert.ok(!raw1.includes('%2B'), '不能出现 %2B');
  assert.ok(JT.buildUrl('K', { cat: 'light' }).includes('fuzzytags=relaxation+easylistening'));
  const steps = []; const chainEnv = { fetch: async u => { const sp = new URL(u).searchParams; steps.push([sp.get('fuzzytags') ? 'tags' : 'search:' + sp.get('search'), sp.get('vocalinstrumental')]);
    return { ok: true, json: async () => ({ headers: { status: 'success' }, results: steps.length < 3 ? [] : [mk('88', ['world'])] }) }; } };
  r = await JT.fetchTracks('K', { cat: 'chinese', instrumental: true }, chainEnv, []);
  assert.deepEqual(steps, [['tags', 'instrumental'], ['tags', null], ['search:chinese', null]], '空了就先放开纯音乐，再改文字搜索');
  assert.deepEqual(r.tracks.map(t => t.id), ['88']);
  // 为你推荐
  const rs = JT.Store(mem());
  const tk = (id, genres, inst, vt) => ({ id, name: 'S' + id, tags: { genres, instruments: inst, vartags: vt } });
  await assert.rejects(JT.fetchRecommendations('K', {}, okEnv(body), rs), e => e.code === 'NEED_LIKES' && e.have === 0);
  rs.add('like', tk('a', ['classical'], ['piano'], ['calm'])); rs.add('like', tk('b', ['newage'], ['piano'], ['calm'])); rs.add('like', tk('c', ['ambient'], ['piano'], []));
  rs.add('skip', tk('d', ['rock'], ['guitar'], ['energetic']), 3); rs.add('complete', tk('a', ['classical'], ['piano'], ['calm']));
  const sc = JT.tagScores(rs.events()); assert.equal(sc.piano, 10); assert.equal(sc.rock, -2); assert.equal(sc.classical, 4);
  assert.deepEqual(JT.topTags(sc, 2), ['piano', 'calm']);
  const recUrls = [];
  const recEnv = { fetch: async u => { recUrls.push(u); return { ok: true, json: async () => ({ headers: { status: 'success' }, results: [
    { id: 'x1', name: 'Rock', artist_name: 'r', audio: 'https://a/1', musicinfo: { tags: { genres: ['rock'], instruments: ['guitar'], vartags: ['energetic'] } } },
    { id: 'x2', name: 'Calm piano', artist_name: 'p', audio: 'https://a/2', audiodownload_allowed: true, audiodownload: 'https://dl/2', musicinfo: { tags: { genres: ['classical'], instruments: ['piano'], vartags: ['calm'] } } },
    { id: 'a', name: 'Liked', artist_name: 'p', audio: 'https://a/3', musicinfo: { tags: { genres: [], instruments: ['piano'], vartags: [] } } },
    { id: 'x3', name: 'Ambient', artist_name: 'q', audio: 'https://a/4', audiodownload_allowed: false, audiodownload: 'https://dl/4', musicinfo: { tags: { genres: ['ambient'], instruments: [], vartags: [] } } }] }) }; } };
  r = await JT.fetchRecommendations('K', { offset: 0 }, recEnv, rs);
  assert.ok(recUrls[0].includes('fuzzytags=piano+calm+classical'), recUrls[0]);
  assert.deepEqual(r.tracks.map(t => t.id), ['x2', 'x3'], '按分数排序，不出已喜欢的，讨厌的风格不出');
  assert.deepEqual(r.reason, ['piano', 'calm', 'classical', 'newage']); assert.equal(JT.tagLabel('piano'), '钢琴');
  assert.equal(r.tracks[0].download, 'https://dl/2', '音乐人允许下载才有下载链接'); assert.equal(r.tracks[1].download, '', '不允许下载的没有链接');
  assert.ok(new URL(JT.buildUrl('K', { cat: 'piano' })).searchParams.get('audiodlformat') === 'mp32');
  // 歌名中文
  assert.equal(JT.glossTitle('Nocturne Op. 9 no. 2 in E flat major').text, '夜曲 作品9 第2号 降E大调');
  assert.equal(JT.glossTitle('NocturneOp.9No.1InBFlatMinor').text, '夜曲 作品9 第1号 降B小调');
  const tc = JT.TranslationCache(mem()); let mmCalls = 0;
  const mmEnv = { fetch: async u => { mmCalls++; return { ok: true, json: async () => ({ responseStatus: 200, responseData: { translatedText: '夏日之雨' } }) }; } };
  assert.deepEqual(await JT.translateTitle('Fantasie Impromptu Op. 66', mmEnv, tc), { zh: '幻想即兴曲 作品66', how: 'gloss' }); assert.equal(mmCalls, 0, '古典曲目不联网');
  assert.deepEqual(await JT.translateTitle('Summer Rain', mmEnv, tc), { zh: '夏日之雨', how: 'mt' });
  await JT.translateTitle('Summer Rain', mmEnv, tc); assert.equal(mmCalls, 1, '翻过的不再联网');
  assert.equal((await JT.translateTitle('月光下', mmEnv, tc)).how, 'none');
  await assert.rejects(JT.translateTitle('Night Drive', { fetch: async () => ({ ok: true, json: async () => ({ responseStatus: 429, responseData: { translatedText: 'MYMEMORY WARNING: YOU USED ALL AVAILABLE FREE TRANSLATIONS' } }) }) }, tc), /额度/);
  // 自然音效
  const fu = new URL(JT.buildSoundUrl('FSKEY', 'birds', null, null, 2));
  assert.equal(fu.origin + fu.pathname, 'https://freesound.org/apiv2/search/'); assert.equal(fu.searchParams.get('token'), 'FSKEY');
  assert.equal(fu.searchParams.get('filter'), 'duration:[60 TO 1800]'); assert.equal(fu.searchParams.get('sort'), 'downloads_desc');
  assert.equal(fu.searchParams.get('page'), '2'); assert.equal(fu.searchParams.get('query').split(' ').filter(w => !w.startsWith('-')).length, 1, '鸟鸣只用一个核心词');
  for (const x of JT.SOUNDS) assert.ok(new URL(JT.buildSoundUrl('K', x.id)).searchParams.get('query').split(' ').filter(w => !w.startsWith('-')).length <= 2, x.id);
  assert.equal(JT.licenseKind('http://creativecommons.org/publicdomain/zero/1.0/'), 'CC0');
  assert.equal(JT.licenseKind('https://creativecommons.org/licenses/by/4.0/'), 'CC-BY');
  assert.equal(JT.licenseKind('Attribution'), 'CC-BY'); assert.equal(JT.licenseKind('Creative Commons 0'), 'CC0');
  assert.equal(JT.licenseKind('http://creativecommons.org/licenses/by-nc/3.0/'), ''); assert.equal(JT.licenseKind('Attribution NonCommercial'), '');
  const snd = (id, lic, hq = true) => ({ id, name: 'n' + id, username: 'u', duration: 300, license: lic, url: 'https://freesound.org/s/' + id + '/', previews: hq ? { 'preview-hq-mp3': 'https://cdn/' + id + '.mp3' } : {} });
  const urls = [];
  const fsEnv = (status, body) => ({ fetch: async u => { urls.push(u); const st = Array.isArray(status) ? status.shift() : status; return { ok: st === 200, status: st, json: async () => body }; } });
  let res = await JT.fetchSounds('K', 'waves', fsEnv(200, { next: 'x', results: [snd(1, 'http://creativecommons.org/publicdomain/zero/1.0/'), snd(2, 'http://creativecommons.org/licenses/by/3.0/'), snd(3, 'http://creativecommons.org/licenses/by-nc/3.0/'), snd(4, 'Attribution', false)] }));
  assert.deepEqual(res.list.map(x => x.id), ['1', '2'], '去掉非商用授权和没音频的'); assert.equal(res.more, true); assert.equal(res.list[1].license, 'CC-BY');
  res = await JT.fetchSounds('K', 'wind', fsEnv([404, 200], { results: [snd(7, 'Creative Commons 0')] }));
  assert.equal(res.list.length, 1); assert.equal(res.more, false); assert.match(urls[urls.length - 1], /\/search\/text\//, '新路径找不到时退回旧路径');
  res = await JT.fetchSounds('K', 'wind', fsEnv(404, {}), 3); assert.deepEqual(res, { list: [], more: false }, '翻页翻过头不报错');
  await assert.rejects(JT.fetchSounds('K', 'rain', fsEnv(401, {})), e => e.code === 'BAD_KEY');
  await assert.rejects(JT.fetchSounds('', 'rain', fsEnv(200, {})), e => e.code === 'NO_KEY');
  const sp = JT.SoundPrefs(mem()); assert.equal(sp.get('rain').volume, 0.7); sp.set('rain', { volume: 0.3 }); sp.set('rain', { pick: 2 });
  assert.deepEqual(sp.get('rain'), { volume: 0.3, pick: 2 }); sp.setKey(' abc '); assert.equal(sp.getKey(), 'abc');
  // 新声音、分组、收藏、生成噪音
  assert.equal(JT.SOUNDS.length, 11); assert.equal(JT.NOISES.length, 3);
  for (const x of [...JT.SOUNDS, ...JT.NOISES]) assert.ok(JT.GROUPS.some(g => g.id === x.group), x.id + ' 有分组');
  assert.equal(new Set([...JT.SOUNDS, ...JT.NOISES].map(x => x.id)).size, 14, 'id 不重复');
  const fp = JT.SoundPrefs(mem()); const clip = { id: '55', name: 'Rain', user: 'u', audio: 'https://a' };
  assert.equal(fp.isFav('55'), false); assert.equal(fp.toggleFav('rain', clip), true); assert.equal(fp.isFav('55'), true);
  fp.toggleFav('waves', { id: '66', name: 'W', user: 'u', audio: 'x' }); assert.deepEqual(fp.favs().map(f => f.clip.id), ['66', '55'], '新收藏在前');
  assert.equal(fp.toggleFav('rain', clip), false); assert.deepEqual(fp.favs().map(f => f.soundId), ['waves']);
  for (const k of ['white', 'pink', 'brown']) {
    const a = JT.makeNoise(k, 48000, 4800); assert.equal(a.length, 48000);
    let peak = 0, sq = 0; for (const v of a) { peak = Math.max(peak, Math.abs(v)); sq += v * v; }
    assert.ok(peak < 1, k + ' 不爆音'); assert.ok(Math.sqrt(sq / a.length) > 0.05, k + ' 有声音');
  }
  // 循环交接：音量平方和保持 1，不会忽大忽小
  assert.equal(JT.loopGains(10, NaN, 4), null); assert.equal(JT.loopGains(1, 6, 4), null);
  assert.deepEqual(JT.loopGains(50, 300, 4), { current: 1, next: 0, startNext: false });
  const mid = JT.loopGains(298, 300, 4); assert.ok(mid.startNext); assert.ok(Math.abs(mid.current ** 2 + mid.next ** 2 - 1) < 1e-9);
  const end = JT.loopGains(300, 300, 4); assert.ok(end.current < 1e-9 && Math.abs(end.next - 1) < 1e-9);
  // 噪音存成 WAV
  { const w = new DataView(JT.encodeWav(new Float32Array([0, 1, -1, 0.5]), 32000));
    const tag = o => String.fromCharCode(w.getUint8(o), w.getUint8(o + 1), w.getUint8(o + 2), w.getUint8(o + 3));
    assert.equal(tag(0), 'RIFF'); assert.equal(tag(8), 'WAVE'); assert.equal(w.getUint32(24, true), 32000);
    assert.equal(w.getUint32(40, true), 8); assert.equal(w.byteLength, 52);
    assert.equal(w.getInt16(46, true), 32767); assert.equal(w.getInt16(48, true), -32768); }
  // 下载记录
  { const mem = {}; const st = { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); } };
    const d = JT.DownloadLog(st);
    assert.equal(d.list().length, 0); assert.equal(d.has('1'), false);
    d.add({ id: '1', name: 'A' }, 'A.mp3', 100); d.add({ id: '2', name: 'B' }, 'B.mp3', 200); d.add({ id: '1', name: 'A' }, 'A.mp3', 300);
    assert.deepEqual(d.list().map(x => x.track.id), ['1', '2']); assert.equal(d.list()[0].at, 300); assert.ok(d.has('2'));
    d.remove('2'); assert.deepEqual(d.list().map(x => x.track.id), ['1']);
    mem['jingting.downloads.v1'] = 'oops'; assert.deepEqual(d.list(), []); }
  console.log('全部通过 ✔');
})().catch(e => { console.error('失败：', e.message); process.exit(1); });
