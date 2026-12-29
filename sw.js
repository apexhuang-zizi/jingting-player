// 只缓存播放器自己的页面，让它能像 App 一样打开。
// 歌曲和音效不缓存（Jamendo 条款不允许做离线缓存）。
// 每次先联网取最新文件（不用浏览器的旧缓存），断网时才用缓存，避免新旧文件混在一起。
const CACHE = 'jingting-web-v21';
const SHELL = ['./', 'index.html', 'style.css?v=21', 'icons.js?v=21', 'lib.js?v=21', 'app.js?v=21', 'effects.js?v=21', 'nature.js?v=21', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request)));
});
