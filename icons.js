// 内置图标：都是线条小图，不用联网，颜色跟着文字颜色（也就跟着风格）走
(function (root) {
  'use strict';
  const P = {
    discover: '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',
    heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
    leaf: '<path d="M5 19c8 0 14-6 14-14C11 5 5 11 5 19zM5 19l8-8"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>',
    search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/>',
    star: '<path d="M12 3.5l2.4 5.2 5.6.6-4.2 3.8 1.2 5.6L12 15.9l-5 2.8 1.2-5.6L4 9.3l5.6-.6z"/>',
    piano: '<rect x="3" y="6" width="18" height="12" rx="1.5"/><path d="M8 6v7M12 6v7M16 6v7"/>',
    feather: '<path d="M20 4c-8 0-14 6-14 14M6 18c4 0 10-2 12-8M9 15h5"/>',
    violin: '<path d="M14 3l7 7M15.5 4.5l-5 5M9 9c-3-1-6 1-6 4 0 2 1 3 2 3l3 3c0 1 1 2 3 2 3 0 5-3 4-6"/>',
    lantern: '<path d="M12 2v2M8 4h8M7 7c0-1.5 2-3 5-3s5 1.5 5 3v8c0 1.5-2 3-5 3s-5-1.5-5-3zM12 18v3M7 11h10"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
    keys: '<path d="M4 18V7l8-3 8 3v11"/><path d="M9 18v-6h6v6M2 18h20"/>',
    guitar: '<path d="M19 3l2 2-6.5 6.5M14 6l4 4M10.5 10.5c-2-1-5-.5-6 2s0 5 2 6.5 5 1.5 6.5-1 .5-4-1-5zM8 14l2 2"/>',
    ambient: '<path d="M3 12c2-3 4-3 6 0s4 3 6 0 4-3 6 0M3 17c2-3 4-3 6 0s4 3 6 0 4-3 6 0M3 7c2-3 4-3 6 0s4 3 6 0 4-3 6 0"/>',
    note: '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
    rain: '<path d="M7 15a4 4 0 0 1-.5-8A5.5 5.5 0 0 1 17 6a4 4 0 0 1 0 9"/><path d="M8 18l-1 2M12 18l-1 2M16 18l-1 2"/>',
    waves: '<path d="M2 9c2.5 0 2.5-2 5-2s2.5 2 5 2 2.5-2 5-2 2.5 2 5 2M2 14c2.5 0 2.5-2 5-2s2.5 2 5 2 2.5-2 5-2 2.5 2 5 2M2 19c2.5 0 2.5-2 5-2s2.5 2 5 2 2.5-2 5-2 2.5 2 5 2"/>',
    bird: '<path d="M3 13c3-1 5 0 7 2 1-5 5-8 11-8-2 2-3 4-3 6 0 4-4 7-9 7-3 0-5-1-6-3z"/><circle cx="16" cy="10" r=".6" fill="currentColor"/>',
    wind: '<path d="M3 8h11a3 3 0 1 0-3-3M3 12h16a3 3 0 1 1-3 3M3 16h8"/>',
    stream: '<path d="M12 3c3 4 5 7 5 10a5 5 0 0 1-10 0c0-3 2-6 5-10z"/><path d="M9.5 14a2.5 2.5 0 0 0 2.5 2.5"/>',
    thunder: '<path d="M7 14a4 4 0 0 1-.5-8A5.5 5.5 0 0 1 17 5a4 4 0 0 1 1 8"/><path d="M13 11l-3 5h4l-3 5"/>',
    moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
    fire: '<path d="M12 21c-4 0-6-2.5-6-6 0-4 4-6 4-11 3 2 6 5 6 9 1-1 1.5-2 1.5-3 1.5 1.5 2.5 3.5 2.5 5 0 3.5-3 6-8 6z"/>',
    train: '<rect x="5" y="3" width="14" height="14" rx="3"/><path d="M5 11h14M9 21l-2-4M15 21l2-4"/><circle cx="9" cy="14" r=".8" fill="currentColor"/><circle cx="15" cy="14" r=".8" fill="currentColor"/>',
    fan: '<circle cx="12" cy="12" r="1.5"/><path d="M12 10.5C11 6 12 3 15 3s3 4-1.5 7.5M13.5 12c4.5-1 7.5 0 7.5 3s-4 3-7.5-1.5M12 13.5c1 4.5 0 7.5-3 7.5s-3-4 1.5-7.5M10.5 12C6 13 3 12 3 9s4-3 7.5 1.5"/>',
    cat: '<path d="M5 20v-8l-1-7 4 3h8l4-3-1 7v8z"/><path d="M9 14h.01M15 14h.01M11 17h2"/>',
    noise: '<path d="M3 12h2M7 8v8M11 5v14M15 9v6M19 7v10M21 12h0"/>',
    play: '<path d="M7 4.5v15l12-7.5z" fill="currentColor" stroke="none"/>',
    pause: '<rect x="6" y="4.5" width="4" height="15" rx="1" fill="currentColor" stroke="none"/><rect x="14" y="4.5" width="4" height="15" rx="1" fill="currentColor" stroke="none"/>',
    next: '<path d="M5 5l9 7-9 7z" fill="currentColor" stroke="none"/><rect x="16" y="5" width="3" height="14" rx="1" fill="currentColor" stroke="none"/>',
    download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
    shuffle: '<path d="M4 17h3l10-10h3M17 4l3 3-3 3M4 7h3l3 3M14 14l3 3h3M17 20l3-3-3-3"/>',
    downloaded: '<path d="M12 4v9M8 9l4 4 4-4"/><path d="M5 17l3 3 5-5"/><path d="M15 20h4"/>',
    folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
  };
  const svg = (name, size, extra) => '<svg class="ico" viewBox="0 0 24 24" width="' + (size || 20) + '" height="' + (size || 20) + '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"' + (extra || '') + '>' + (P[name] || P.note) + '</svg>';
  const heartFilled = size => svg('heart', size, ' style="fill:currentColor"');
  const CAT_ICON = { foryou: 'star', piano: 'piano', light: 'feather', classical: 'violin', chinese: 'lantern', cvocal: 'mic', classics: 'keys', guitar: 'guitar', ambient: 'ambient' };
  const SOUND_ICON = { rain: 'rain', waves: 'waves', birds: 'bird', wind: 'wind', stream: 'stream', thunder: 'thunder', crickets: 'moon', fire: 'fire', train: 'train', fan: 'fan', purr: 'cat', white: 'noise', pink: 'noise', brown: 'noise' };
  root.JTIcons = { svg, heartFilled, CAT_ICON, SOUND_ICON };
})(window);
