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
  assert.equal(u.searchParams.get('fuzzytags'), 'chinese+guzheng+erhu+asian'); assert.equal(u.searchParams.get('search'), 'chinese');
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
  console.log('全部通过 ✔');
})().catch(e => { console.error('失败：', e.message); process.exit(1); });
