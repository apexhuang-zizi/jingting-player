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
  const fu = new URL(JT.buildSoundUrl('FSKEY', 'rain'));
  assert.equal(fu.origin + fu.pathname, 'https://freesound.org/apiv2/search/'); assert.equal(fu.searchParams.get('token'), 'FSKEY');
  assert.match(fu.searchParams.get('filter'), /license:"Creative Commons 0"/); assert.match(fu.searchParams.get('filter'), /duration:\[120 TO 1800\]/);
  assert.match(fu.searchParams.get('query'), /-music/);
  assert.equal(JT.SOUNDS.length, 5);
  const snd = (id, rating, n, hq = true) => ({ id, name: 'n' + id, username: 'u', duration: 300, avg_rating: rating, num_ratings: n, url: 'https://freesound.org/s/' + id + '/', previews: hq ? { 'preview-hq-mp3': 'https://cdn/' + id + '.mp3' } : {} });
  const urls = [];
  const fsEnv = (status, body) => ({ fetch: async u => { urls.push(u); const st = Array.isArray(status) ? status.shift() : status; return { ok: st === 200, status: st, json: async () => body }; } });
  let list = await JT.fetchSounds('K', 'waves', fsEnv(200, { results: [snd(1, 5, 1), snd(2, 4.5, 20), snd(3, 4.8, 9), snd(4, 5, 50, false)] }));
  assert.deepEqual(list.map(x => x.id), ['3', '2', '1'], '没音频的去掉，评分人数少的排后');
  list = await JT.fetchSounds('K', 'wind', fsEnv([404, 200], { results: [snd(7, 4, 5)] }));
  assert.equal(list.length, 1); assert.match(urls[urls.length - 1], /\/search\/text\//, '新路径找不到时退回旧路径');
  await assert.rejects(JT.fetchSounds('K', 'rain', fsEnv(401, {})), e => e.code === 'BAD_KEY');
  await assert.rejects(JT.fetchSounds('', 'rain', fsEnv(200, {})), e => e.code === 'NO_KEY');
  const sp = JT.SoundPrefs(mem()); assert.equal(sp.get('rain').volume, 0.7); sp.set('rain', { volume: 0.3 }); sp.set('rain', { pick: 2 });
  assert.deepEqual(sp.get('rain'), { volume: 0.3, pick: 2 }); sp.setKey(' abc '); assert.equal(sp.getKey(), 'abc');
  // 循环交接：音量平方和保持 1，不会忽大忽小
  assert.equal(JT.loopGains(10, NaN, 4), null); assert.equal(JT.loopGains(1, 6, 4), null);
  assert.deepEqual(JT.loopGains(50, 300, 4), { current: 1, next: 0, startNext: false });
  const mid = JT.loopGains(298, 300, 4); assert.ok(mid.startNext); assert.ok(Math.abs(mid.current ** 2 + mid.next ** 2 - 1) < 1e-9);
  const end = JT.loopGains(300, 300, 4); assert.ok(end.current < 1e-9 && Math.abs(end.next - 1) < 1e-9);
  console.log('全部通过 ✔');
})().catch(e => { console.error('失败：', e.message); process.exit(1); });
