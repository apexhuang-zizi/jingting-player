(function (root) {
  'use strict';
  // 静听·画面动效：海浪 + 溪水（四个候选里评分最高的 D 版）
  // 透视约定：地平线 HOR=0.56；深度 z=1 在屏幕底边，z→∞ 趋近地平线；屏幕 y = hy + (h-hy)/z
  const HOR = 0.56;
  const TAU = Math.PI * 2;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const sstep = (a, b, v) => { const x = clamp((v - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };

  // 颜色解析缓存：'#rrggbb' -> 'r,g,b'
  const rgbCache = {};
  function rgb(hex) {
    let v = rgbCache[hex];
    if (!v) {
      const n = parseInt(hex.slice(1), 16);
      v = rgbCache[hex] = ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255);
    }
    return v;
  }
  const rgba = (hex, a) => 'rgba(' + rgb(hex) + ',' + a.toFixed(3) + ')';

  // =====================================================================
  // 海浪：远处月光（或雾日）碎光带 + 细碎水纹；中近处 2~3 道浪线由远而近卷起白沫，
  // 冲上沙滩后化为蕾丝状的浪花边缘，再缓缓退去
  // =====================================================================
  const SHORE_N = 0.70;          // 岸线的“近度” n=1/z（约在屏幕 0.87h 处）
  const waves = {
    make(w, h, k) {
      const s = { t: 0, k, glints: [], ripples: [], brk: [], key: '' };
      const ng = Math.round(110 * k), nr = Math.round(70 * k);
      for (let i = 0; i < ng; i++) s.glints.push(newGlint({}, true));
      for (let i = 0; i < nr; i++) s.ripples.push(newRipple({}, true));
      // 三道浪，周期约 10 秒，错开相位
      const T = 10.5;
      for (let i = 0; i < 3; i++) {
        const b = { T, off: i * T / 3 + rnd(-0.6, 0.6), cyc: null };
        s.brk.push(b);
      }
      return s;
    },
    draw(c, s, dt, w, h, col) {
      s.t += dt;
      const t = s.t, ga = c.globalAlpha, L = col.light;
      const hy = h * HOR, H = h - hy;
      c.save();

      // ---- 1. 海面底色：远处偏亮（映天光），近处偏深；沙滩部分不着色 ----
      const key = w + 'x' + h + col.water + col.deep + L;
      if (s.key !== key) {
        s.key = key;
        const g = c.createLinearGradient(0, hy, 0, h);
        g.addColorStop(0, rgba(col.water, L ? 0.16 : 0.13));
        g.addColorStop(0.3, rgba(col.water, L ? 0.10 : 0.07));
        g.addColorStop(SHORE_N - 0.04, rgba(col.deep, L ? 0.08 : 0.16));
        g.addColorStop(SHORE_N + 0.08, rgba(col.deep, L ? 0.04 : 0.08));
        g.addColorStop(1, rgba(col.deep, 0));
        s.gSea = g;
        // 天际的一层薄雾光
        const g2 = c.createLinearGradient(0, hy - 26, 0, hy + 4);
        g2.addColorStop(0, rgba(col.foam, 0));
        g2.addColorStop(1, rgba(L ? col.water : col.foam, L ? 0.10 : 0.07));
        s.gHaze = g2;
        // 月亮（深色）/ 雾中淡日（浅色）的光晕
        const mx = w * 0.68, my = hy - h * 0.085;
        s.mx = mx; s.my = my;
        const g3 = c.createRadialGradient(mx, my, 0, mx, my, w * 0.22);
        if (L) { // 雾中淡日：一枚边缘柔和的浅色圆
          g3.addColorStop(0, rgba(col.warm, 0.10));
          g3.addColorStop(0.07, rgba(col.warm, 0.09));
          g3.addColorStop(0.10, rgba(col.warm, 0.03));
          g3.addColorStop(1, rgba(col.warm, 0));
        } else {
          g3.addColorStop(0, rgba(col.glint, 0.30));
          g3.addColorStop(0.09, rgba(col.glint, 0.20));
          g3.addColorStop(0.13, rgba(col.foam, 0.06));
          g3.addColorStop(1, rgba(col.foam, 0));
        }
        s.gMoon = g3;
      }
      c.globalAlpha = ga;
      c.fillStyle = s.gHaze; c.fillRect(0, hy - 26, w, 30);
      c.fillStyle = s.gSea; c.fillRect(0, hy, w, H);
      // 月亮由界面风格的背景来画，这里不再画，免得出现两个
      // 地平线：一条很淡的细线
      c.globalAlpha = ga * (L ? 0.22 : 0.16);
      c.fillStyle = L ? col.deep : col.foam;
      c.fillRect(0, hy - 0.5, w, 1);

      // ---- 2. 细碎水纹：散布全海面的短横纹，随涌浪慢慢向近处漂，忽隐忽现 ----
      c.fillStyle = L ? col.deep : col.water;
      for (const r of s.ripples) {
        r.life += dt;
        r.z -= dt * 0.11 * r.z * 0.25;               // 远慢近快
        if (r.life > r.L || r.z < 1 / (SHORE_N - 0.02)) newRipple(r, false);
        const n = 1 / r.z, y = hy + H * n;
        const a = Math.sin(Math.PI * r.life / r.L);
        const len = r.len * (3 + 46 * n);
        c.globalAlpha = ga * a * (0.10 + 0.22 * n) * (L ? 1.1 : 1);
        c.fillRect(w * 0.5 + r.x * w * 0.75 * (0.25 + n) - len / 2, y, len, 0.5 + 1.3 * n);
      }

      // ---- 3. 碎光：月光（或日光）在水面形成的闪烁光带，越近越宽越大 ----
      c.fillStyle = L ? '#ffffff' : col.glint;
      for (const g of s.glints) {
        g.life += dt;
        if (g.life > g.L) newGlint(g, false);
        const n = 1 / g.z, y = hy + H * n;
        let b = Math.sin(Math.PI * g.life / g.L); b = b * b * b;
        const spread = w * (0.025 + 0.40 * n * n + 0.12 * n);
        const x = s.mx + (g.x * spread) * (1 + 0.15 * Math.sin(t * 0.4 + g.z));
        const len = (1.5 + 15 * n) * g.len;
        const core = 1 - Math.abs(g.x) * 0.6;          // 光带中心更亮
        c.globalAlpha = ga * b * core * (L ? 0.75 : 0.55) * (0.45 + 0.55 * n);
        c.fillRect(x - len / 2, y, len, 0.6 + 1.4 * n);
      }

      // ---- 4. 浪：由远而近，先是暗色浪面，再从一侧开始卷起白沫，最后冲上沙滩 ----
      // 先画远的再画近的
      const order = s.brk.map(b => { const p = ((t + b.off) / b.T) % 1; return [p, b]; }).sort((a, b) => a[0] - b[0]);
      for (const [p, b] of order) {
        const cyc = Math.floor((t + b.off) / b.T);
        if (cyc !== b.cyc) newBreakerCycle(b, cyc);
        drawBreaker(c, ga, b, p, t, w, hy, H, col);
      }
      c.restore();
    }
  };

  function newGlint(g, init) {
    g.z = Math.exp(rnd(Math.log(1.55), Math.log(45)));   // 深度按对数分布
    let x = (Math.random() + Math.random() + Math.random() - 1.5) / 1.5; // 近似正态
    g.x = x;
    g.L = rnd(0.35, 1.4);
    g.life = init ? rnd(0, g.L) : 0;
    g.len = rnd(0.5, 1.3);
    return g;
  }
  function newRipple(r, init) {
    r.z = Math.exp(rnd(Math.log(1.5), Math.log(30)));
    r.x = rnd(-1.1, 1.1);
    r.L = rnd(2.5, 6);
    r.life = init ? rnd(0, r.L) : 0;
    r.len = rnd(0.4, 1.2);
    return r;
  }
  // 每一周期给浪换一套形状参数，避免重复感
  function newBreakerCycle(b, cyc) {
    b.cyc = cyc;
    b.x0 = rnd(0.15, 0.85);         // 开始破碎的位置（白沫从这里向两边蔓延）
    b.peelMax = rnd(0.35, 0.75);    // 白沫最多蔓延多宽（留一段不破的浪）
    b.tilt = rnd(-0.05, 0.05);      // 浪线略微倾斜
    b.bow = rnd(-0.02, 0.03);       // 轻微弯曲
    b.ph = [rnd(0, TAU), rnd(0, TAU), rnd(0, TAU), rnd(0, TAU), rnd(0, TAU)];
    b.reach = rnd(0.84, 0.95);      // 冲上沙滩的最远处（近度）
    b.amp = rnd(0.75, 1.1);
    if (!b.dots) { // 泡沫团：位置一次生成，跟着浪走
      b.dots = [];
      for (let i = 0; i < 40; i++) b.dots.push([Math.random(), Math.random(), rnd(0.5, 1.5), rnd(0, TAU)]);
    }
  }

  // 平滑噪声：几组不同频率的正弦叠加
  function lace(b, u, t, s1, s2) {
    const ph = b.ph;
    return Math.sin(u * 7.3 + ph[0] + t * 0.13) * 0.45 + Math.sin(u * 17.1 + ph[1] - t * 0.21) * 0.3 * s1 +
      Math.sin(u * 31.7 + ph[2] + t * 0.37) * 0.12 * s2 + Math.sin(u * 3.1 + ph[3]) * 0.35;
  }
  // 白沫分段：真实的浪不是整条同时破碎，中间会有缺口
  function section(b, u) {
    return sstep(-0.95, 0.15, Math.sin(u * 6.1 + b.ph[4]) + 0.3 * Math.sin(u * 13 + b.ph[2]));
  }

  const NS = 48;  // 浪线采样点数
  const tmpY = new Float32Array(NS + 1), tmpY2 = new Float32Array(NS + 1), tmpX = new Float32Array(NS + 1), tmpM = new Float32Array(NS + 1);
  function strokeRow(c, ys) {
    c.beginPath(); c.moveTo(tmpX[0], ys[0]);
    for (let i = 1; i <= NS; i++) c.lineTo(tmpX[i], ys[i]);
  }
  function drawBreaker(c, ga, b, p, t, w, hy, H, col) {
    const L = col.light;
    const zFar = 3.4, zShore = 1 / SHORE_N;
    const xAt = u => -0.04 * w + u * 1.08 * w;
    if (p < 0.62) {
      // —— 涌浪接近：z 从远处移到岸线，远慢近快 ——
      const q = p / 0.62;
      const z = zFar - (zFar - zShore) * (q * q * 0.45 + q * 0.55);
      const n = 1 / z;
      const yc = hy + H * n;
      const vis = sstep(0, 0.2, p);                        // 刚出现时淡入
      const br = sstep(0.14, 0.5, p);                      // 破碎程度
      const peel = 0.04 + br * b.peelMax;                  // 白沫横向蔓延范围
      const faceH = (3 + 26 * n * n) * b.amp * (0.35 + 0.65 * sstep(0, 0.3, p));
      const lipH = (1.5 + 20 * n * n) * b.amp;
      for (let i = 0; i <= NS; i++) {
        const u = i / NS;
        tmpX[i] = xAt(u);
        tmpY[i] = yc + (b.tilt * (u - 0.5) + b.bow * (4 * (u - 0.5) * (u - 0.5) - 1)) * H * (0.4 + n) +
          lace(b, u * 2, t, 0.4, 0) * (1 + 3 * n);
        const d = Math.abs(u - b.x0);
        tmpM[i] = br > 0 ? sstep(0, 0.14, peel - d) * section(b, u) : 0;
        tmpY2[i] = 0.3 + 0.7 * Math.exp(-(d * d) / 0.12);   // 浪高包络
      }
      // 浪面：朝向观者的暗色斜面，两端淡出（用左右渐变）
      c.globalAlpha = ga * vis * (L ? 0.11 : 0.18);
      c.fillStyle = col.deep;
      c.beginPath();
      c.moveTo(tmpX[0], tmpY[0]);
      for (let i = 1; i <= NS; i++) c.lineTo(tmpX[i], tmpY[i]);
      for (let i = NS; i >= 0; i--) c.lineTo(tmpX[i], tmpY[i] + faceH * tmpY2[i] * (0.7 + 0.3 * Math.sin(i * 0.7 + b.ph[1])) * (1 - 0.35 * tmpM[i]));
      c.closePath(); c.fill();
      // 未破碎处的浪脊：一缕断续的淡亮边
      c.globalAlpha = ga * vis * (L ? 0.22 : 0.15);
      c.strokeStyle = L ? col.water : col.foam;
      c.lineWidth = 0.6 + 1.0 * n;
      c.beginPath();
      let on = false;
      for (let i = 0; i <= NS; i++) {
        const ok = tmpM[i] < 0.3 && Math.sin(i * 0.55 + b.ph[3] + t * 0.2) > -0.4;
        if (ok) { on ? c.lineTo(tmpX[i], tmpY[i] - 0.5) : c.moveTo(tmpX[i], tmpY[i] - 0.5); on = true; } else on = false;
      }
      c.stroke();
      if (br > 0) {
        // 白沫唇：按分段分别成形，上沿起伏不平，下沿向浪面“流淌”
        const gf = c.createLinearGradient(0, yc - lipH * 1.4, 0, yc + faceH * 0.9);
        gf.addColorStop(0, rgba(col.foam, L ? 0.75 : 0.55));
        gf.addColorStop(0.45, rgba(col.foam, L ? 0.55 : 0.38));
        gf.addColorStop(1, rgba(col.foam, 0.0));
        c.fillStyle = gf;
        c.globalAlpha = ga * vis;
        c.beginPath();
        let i = 0;
        while (i <= NS) {
          while (i <= NS && tmpM[i] <= 0.02) i++;
          if (i > NS) break;
          const a = i;
          while (i <= NS && tmpM[i] > 0.02) i++;
          const e = i - 1;
          if (e - a < 1) continue;
          for (let j = a; j <= e; j++) {
            const u = j / NS, m = tmpM[j];
            c[j === a ? 'moveTo' : 'lineTo'](tmpX[j], tmpY[j] - lipH * m * tmpY2[j] * (0.8 + 0.5 * lace(b, u * 3.3, t * 2.2, 1, 1)));
          }
          for (let j = e; j >= a; j--) {
            const u = j / NS, m = tmpM[j];
            c.lineTo(tmpX[j], tmpY[j] + faceH * m * tmpY2[j] * (0.45 + 0.35 * (0.5 + 0.5 * Math.sin(u * 41 + b.ph[0] + t * 0.8))));
          }
          c.closePath();
        }
        c.fill();
        // 白沫团：在浪唇上方翻滚的小圆团（近处大远处小），一次性路径填充
        c.fillStyle = col.foam;
        c.globalAlpha = ga * vis * (L ? 0.40 : 0.26);
        c.beginPath();
        for (const d of b.dots) {
          const u = d[0], j = Math.round(u * NS), m = tmpM[j] * tmpY2[j];
          if (m < 0.15) continue;
          const r = d[2] * (0.4 + 2.2 * n) * m * (0.7 + 0.3 * Math.sin(t * 1.7 + d[3]));
          const yy = tmpY[j] - lipH * m * (0.5 + 0.6 * d[1]) + Math.sin(t * 2.1 + d[3]) * n * 2;
          c.moveTo(xAt(u) + r * 1.4, yy); c.ellipse(xAt(u), yy, r * 1.4, r, 0, 0, TAU);
        }
        c.fill();
        if (L) { // 浅色主题：白沫加一圈极淡的墨线，宣纸底上才看得见
          c.globalAlpha = ga * vis * 0.16 * br;
          c.strokeStyle = col.deep; c.lineWidth = 0.6; c.stroke();
        }
        // 浪后方（远侧）残留的白色泡沫汤：浪破碎后留下的一片，远边不规则、越往后越淡
        const soup = (3 + 30 * n) * br;
        const gs = c.createLinearGradient(0, yc - lipH * 0.5 - soup * 0.7, 0, yc - lipH * 0.5);
        gs.addColorStop(0, rgba(col.foam, 0));
        gs.addColorStop(1, rgba(col.foam, L ? 0.35 : 0.20));
        c.fillStyle = gs;
        c.globalAlpha = ga * vis;
        c.beginPath();
        let a2 = -1;
        for (let j = 0; j <= NS + 1; j++) {
          const m = j <= NS ? tmpM[j] * tmpY2[j] : 0;
          if (m > 0.05 && a2 < 0) a2 = j;
          if ((m <= 0.05 || j > NS) && a2 >= 0) {
            const e = j - 1;
            for (let q = a2; q <= e; q++) { const mm = tmpM[q] * tmpY2[q]; c[q === a2 ? 'moveTo' : 'lineTo'](tmpX[q], tmpY[q] - lipH * 0.5 * mm); }
            for (let q = e; q >= a2; q--) {
              const mm = tmpM[q] * tmpY2[q];
              c.lineTo(tmpX[q], tmpY[q] - lipH * 0.5 * mm - soup * mm * (0.6 + 0.22 * Math.sin(q * 0.61 + b.ph[2]) + 0.12 * Math.sin(q * 2.9 + b.ph[0] + t * 0.5) + 0.06 * Math.sin(q * 7.3)));
            }
            c.closePath(); a2 = -1;
          }
        }
        c.fill();
        // 泡沫汤里的细碎斑点
        c.fillStyle = col.foam;
        c.globalAlpha = ga * vis * br * (L ? 0.35 : 0.22);
        for (const d of b.dots) {
          const u = 1 - d[0], j = Math.round(u * NS), m = tmpM[j] * tmpY2[j];
          if (m < 0.2) continue;
          const yy = tmpY[j] - lipH * 0.6 - soup * m * d[1] * 0.9;
          const r = d[2] * (0.4 + 1.4 * n);
          c.fillRect(xAt(u), yy, r * 2.2, r * 0.8);
        }
      }
    } else {
      // —— 冲上沙滩（上冲 → 回落）——
      const q = (p - 0.62) / 0.38;
      const up = q < 0.42 ? Math.sin(q / 0.42 * Math.PI / 2) : 1 - sstep(0.42, 1, q) * 0.8;
      const fade = 1 - sstep(0.5, 1, q);
      const ys = hy + H * SHORE_N;
      const yr = hy + H * b.reach;
      const yf = ys + (yr - ys) * up;
      for (let i = 0; i <= NS; i++) {
        const u = i / NS;
        tmpX[i] = xAt(u);
        // 前缘由一串圆弧状的舌头组成（尖角朝岸外、圆弧朝观者）
        const lobe = Math.abs(Math.sin(u * 5.2 + b.ph[4] + 0.3 * Math.sin(u * 11 + b.ph[1])));
        tmpY[i] = yf + (lace(b, u * 2.2 + 0.7, t * 0.4, 0.6, 0) * 4 + lobe * 7 - 7) * (0.4 + up) +
          b.tilt * (u - 0.5) * H * 0.5 + b.bow * 25 * (4 * (u - 0.5) * (u - 0.5) - 1);
        tmpY2[i] = ys + Math.sin(u * 9 + b.ph[2]) * 2 - 8;
      }
      // 薄薄一层上冲的水
      c.globalAlpha = ga * fade;
      const gw = c.createLinearGradient(0, ys - 6, 0, yf + 4);
      gw.addColorStop(0, rgba(col.water, 0));
      gw.addColorStop(0.6, rgba(col.water, L ? 0.10 : 0.10));
      gw.addColorStop(1, rgba(col.water, L ? 0.16 : 0.15));
      c.fillStyle = gw;
      c.beginPath();
      c.moveTo(tmpX[0], tmpY2[0]);
      for (let i = 1; i <= NS; i++) c.lineTo(tmpX[i], tmpY2[i]);
      for (let i = NS; i >= 0; i--) c.lineTo(tmpX[i], tmpY[i]);
      c.closePath(); c.fill();
      // 浪花前缘：一条白边
      c.lineJoin = 'round';
      c.globalAlpha = ga * fade * (L ? 0.6 : 0.40);
      c.strokeStyle = col.foam;
      c.lineWidth = 1 + 2 * (1 - q);
      strokeRow(c, tmpY); c.stroke();
      if (L) { c.globalAlpha = ga * fade * 0.18; c.strokeStyle = col.deep; c.lineWidth = 0.6; c.stroke(); }
      // 前缘后面的蕾丝泡沫（断续、更细）
      c.globalAlpha = ga * fade * (L ? 0.35 : 0.24);
      c.strokeStyle = L ? col.water : col.foam;
      c.lineWidth = 0.7;
      c.beginPath();
      let on = false;
      for (let i = 0; i <= NS; i++) {
        const u = i / NS;
        const yy = tmpY[i] - (4 + 10 * up) * (0.8 + 0.2 * Math.sin(u * 7 + b.ph[1]));
        if (Math.sin(u * 11 + b.ph[0] + 0.5 * Math.sin(u * 29)) > -0.1) { on ? c.lineTo(tmpX[i], yy) : c.moveTo(tmpX[i], yy); on = true; } else on = false;
      }
      c.stroke();
      // 散落的气泡
      c.fillStyle = L ? col.water : col.foam;
      c.globalAlpha = ga * fade * (L ? 0.35 : 0.28);
      c.beginPath();
      for (const d of b.dots) {
        const u = d[0], i = Math.round(u * NS);
        const yy = tmpY2[i] + (tmpY[i] - tmpY2[i]) * (0.15 + 0.8 * d[1]);
        const r = d[2] * 0.9;
        c.moveTo(tmpX[0] + u * 1.08 * w + r, yy); c.ellipse(tmpX[0] + u * 1.08 * w, yy, r, r * 0.55, 0, 0, TAU);
      }
      c.fill();
    }
  }
  // =====================================================================
  // 溪水：一条在草地间蜿蜒、由远而近变宽的小溪（世界坐标下的曲线再做透视投影）
  // 水面有顺流而下、忽明忽暗的流纹和碎光，溪中几块石头激起 V 形水花，偶尔漂过一片叶子
  // =====================================================================
  const ZN = 0.92, ZF = 20;      // 溪流可见的近、远深度
  const NSEG = 44;
  function cxW(Z) { // 世界坐标下溪流中线的横向位置：越远弯得越大
    const A = 0.22 + 0.055 * Z;
    return A * Math.sin(0.62 * Z + 2.2) + 0.09 * Math.sin(1.9 * Z + 0.4) - 0.05;
  }
  function hwW(Z) { // 世界坐标下的半宽（略有起伏）
    return 0.30 * (1 + 0.14 * Math.sin(Z * 2.7 + 1) + 0.07 * Math.sin(Z * 6.3));
  }
  function buildStream(s, w, h) {
    s.gw = w; s.gh = h; s.gkey = '';
    const hy = h * HOR, H = h - hy, F = w * 0.95;
    s.hy = hy; s.H = H; s.F = F;
    s.cl = []; // 中线与两岸的屏幕点
    for (let i = 0; i <= NSEG; i++) {
      const Z = ZN * Math.pow(ZF / ZN, i / NSEG);
      const X = cxW(Z), hw = hwW(Z);
      const y = hy + H / Z;
      s.cl.push({ Z, y, xc: w * 0.5 + X * F / Z, xl: w * 0.5 + (X - hw) * F / Z, xr: w * 0.5 + (X + hw) * F / Z });
    }
  }
  function sproj(s, w, Z, u, out) { // 世界(Z, 横向比例 u∈[-1,1]) → 屏幕
    const X = cxW(Z) + u * hwW(Z);
    out.x = w * 0.5 + X * s.F / Z; out.y = s.hy + s.H / Z; out.n = 1 / Z;
    return out;
  }
  const P1 = { x: 0, y: 0, n: 0 }, P2 = { x: 0, y: 0, n: 0 }, P3 = { x: 0, y: 0, n: 0 };

  const stream = {
    make(w, h, k) {
      const s = { t: 0, k, streaks: [], sparks: [], stones: [], rocks: [], tufts: [], leaves: [], leafT: rnd(3, 8) };
      const ns = Math.round(95 * k), np = Math.round(55 * k);
      for (let i = 0; i < ns; i++) s.streaks.push(newStreak({}, true));
      for (let i = 0; i < np; i++) s.sparks.push(newSpark({}, true));
      // 岸边卵石（世界坐标，近处大远处小）
      const nst = Math.round(46 * k);
      for (let i = 0; i < nst; i++) {
        const Z = Math.exp(rnd(Math.log(1.0), Math.log(14)));
        const side = Math.random() < 0.5 ? -1 : 1;
        s.stones.push({ Z, u: side * rnd(0.9, 1.25), r: rnd(0.015, 0.05), a: rnd(0.5, 1), sh: rnd(0.45, 0.7), rot: rnd(-0.4, 0.4) });
      }
      s.stones.sort((a, b) => b.Z - a.Z);
      // 溪中的石头（会激起水花）
      const rocks = [[1.25, 0.35, 0.075], [2.1, -0.45, 0.06], [3.4, 0.15, 0.07], [5.8, -0.3, 0.08], [9, 0.4, 0.09]];
      for (const r of rocks) {
        const pts = [];
        for (let j = 0; j < 9; j++) { const a = j / 9 * TAU; pts.push([Math.cos(a) * rnd(0.8, 1.15), Math.sin(a) * rnd(0.75, 1.1)]); }
        s.rocks.push({ Z: r[0], u: r[1], r: r[2], pts, ph: rnd(0, TAU) });
      }
      s.rocks.sort((a, b) => b.Z - a.Z);
      // 近岸草叶
      const nt = Math.round(14 * k);
      for (let i = 0; i < nt; i++) {
        const Z = rnd(0.95, 3.2), side = i % 2 ? -1 : 1;
        const blades = [];
        const nb = 3 + Math.floor(Math.random() * 4);
        for (let j = 0; j < nb; j++) blades.push([rnd(-0.6, 0.6), rnd(0.6, 1.2), rnd(0, TAU)]);
        s.tufts.push({ Z, u: side * rnd(1.15, 1.9), hgt: rnd(0.08, 0.16), blades });
      }
      s.tufts.sort((a, b) => b.Z - a.Z);
      return s;
    },
    draw(c, s, dt, w, h, col) {
      s.t += dt;
      const t = s.t, ga = c.globalAlpha, L = col.light;
      if (s.gw !== w || s.gh !== h) buildStream(s, w, h);
      const hy = s.hy, H = s.H, cl = s.cl;
      c.save();

      // ---- 1. 水面：沿两岸轮廓填充，远淡近浓 ----
      const key = col.water + col.deep + L;
      if (s.gkey !== key) {
        s.gkey = key;
        const g = c.createLinearGradient(0, hy, 0, h);
        g.addColorStop(0, rgba(col.water, 0.02));
        g.addColorStop(0.15, rgba(col.water, L ? 0.10 : 0.08));
        g.addColorStop(1, rgba(col.water, L ? 0.20 : 0.17));
        s.gWater = g;
        const g2 = c.createLinearGradient(0, hy, 0, h);
        g2.addColorStop(0, rgba(col.leaf, 0));
        g2.addColorStop(0.2, rgba(col.leaf, L ? 0.05 : 0.045));
        g2.addColorStop(1, rgba(col.leaf, L ? 0.10 : 0.08));
        s.gGrass = g2;
        // 岸线描边用的竖向渐变：远处淡到消失
        const mk = (hex, a) => { const g = c.createLinearGradient(0, hy, 0, h); g.addColorStop(0, rgba(hex, 0)); g.addColorStop(0.12, rgba(hex, a * 0.4)); g.addColorStop(0.45, rgba(hex, a)); return g; };
        s.gBankD = mk(col.deep, L ? 0.24 : 0.30);
        s.gBankL = mk(L ? col.water : col.foam, L ? 0.32 : 0.18);
      }
      c.globalAlpha = ga;
      // 草地底色（很淡），让溪水有“岸”
      c.fillStyle = s.gGrass; c.fillRect(0, hy, w, H);
      c.fillStyle = s.gWater;
      c.beginPath();
      c.moveTo(cl[0].xl, cl[0].y);
      for (let i = 1; i <= NSEG; i++) c.lineTo(cl[i].xl, cl[i].y);
      for (let i = NSEG; i >= 0; i--) c.lineTo(cl[i].xr, cl[i].y);
      c.closePath(); c.fill();

      // ---- 2. 岸线：湿润的暗边 + 一道细亮线 ----
      c.lineJoin = 'round';
      for (const side of [-1, 1]) {
        c.globalAlpha = ga;
        c.strokeStyle = s.gBankD;
        c.lineWidth = 2;
        c.beginPath();
        for (let i = 0; i <= NSEG; i++) { const q = cl[i], x = side < 0 ? q.xl : q.xr; i ? c.lineTo(x, q.y) : c.moveTo(x, q.y); }
        c.stroke();
        c.strokeStyle = s.gBankL;
        c.lineWidth = 0.7;
        c.beginPath();
        for (let i = 0; i <= NSEG; i++) {
          const q = cl[i], hwS = (q.xr - q.xl) * 0.5;
          const x = (side < 0 ? q.xl : q.xr) - side * hwS * 0.06;
          i ? c.lineTo(x, q.y) : c.moveTo(x, q.y);
        }
        c.stroke();
      }

      // ---- 3. 岸边卵石 ----
      for (const st of s.stones) {
        sproj(s, w, st.Z, st.u, P1);
        const r = st.r * s.F / st.Z;
        if (r < 0.6) continue;
        c.globalAlpha = ga * st.a * (L ? 0.22 : 0.16) * (0.35 + 0.65 * P1.n);
        c.fillStyle = L ? col.warm : col.warm;
        c.beginPath(); c.ellipse(P1.x, P1.y, r, r * st.sh, st.rot, 0, TAU); c.fill();
        c.globalAlpha = ga * st.a * (L ? 0.30 : 0.14) * P1.n;
        c.fillStyle = L ? '#ffffff' : col.band;
        c.beginPath(); c.ellipse(P1.x - r * 0.2, P1.y - r * st.sh * 0.35, r * 0.5, r * st.sh * 0.35, st.rot, 0, TAU); c.fill();
      }

      // ---- 4. 流纹：顺流而下的细长亮纹，远慢近快，中间快两边慢 ----
      c.lineCap = 'round';
      c.strokeStyle = L ? '#ffffff' : col.foam;
      for (const p of s.streaks) {
        p.life += dt;
        const sp = p.v * (1 - 0.65 * p.u * p.u);
        p.Z -= sp * dt;
        if (p.life > p.L || p.Z < ZN) newStreak(p, false);
        const a = Math.sin(Math.PI * p.life / p.L);
        sproj(s, w, p.Z, p.u, P1);
        sproj(s, w, p.Z + p.len * (0.3 + 0.22 * p.Z), p.u + p.du, P2);   // 近处纹路不拉得过长
        const wob = Math.sin(t * p.f + p.ph) * (0.4 + 2.5 * P1.n) * p.cv;
        c.globalAlpha = ga * a * p.a * (L ? 0.36 : 0.20) * (0.25 + 0.75 * P1.n);
        c.lineWidth = 0.4 + 1.3 * P1.n * p.wd;
        c.beginPath(); c.moveTo(P2.x, P2.y);
        c.quadraticCurveTo((P1.x + P2.x) / 2 + wob, (P1.y + P2.y) / 2, P1.x, P1.y); c.stroke();
      }
      // 深色流纹（水面起伏的阴影），只在浅色主题加强
      // ---- 5. 溪中石头与 V 形水花 ----
      for (const rk of s.rocks) drawRock(c, ga, s, rk, t, w, col);

      // ---- 6. 碎光：快速闪烁的小亮点 ----
      c.fillStyle = L ? '#ffffff' : col.glint;
      for (const g of s.sparks) {
        g.life += dt;
        g.Z -= dt * 0.25 * (1 - 0.6 * g.u * g.u);
        if (g.life > g.L || g.Z < ZN) newSpark(g, false);
        let b = Math.sin(Math.PI * g.life / g.L); b = b * b * b * b;
        sproj(s, w, g.Z, g.u, P1);
        const sz = 0.6 + 2.6 * P1.n;
        c.globalAlpha = ga * b * (L ? 0.85 : 0.65) * (0.35 + 0.65 * P1.n);
        c.fillRect(P1.x - sz, P1.y - sz * 0.22, sz * 2, sz * 0.45);
      }

      // ---- 7. 偶尔漂过的落叶 ----
      s.leafT -= dt;
      if (s.leafT <= 0 && s.leaves.length < 2) {
        s.leaves.push({ Z: rnd(9, 14), u: rnd(-0.35, 0.35), rot: rnd(0, TAU), vr: rnd(-0.5, 0.5), sz: rnd(0.04, 0.06), ph: rnd(0, TAU) });
        s.leafT = rnd(7, 15);
      }
      for (let i = s.leaves.length - 1; i >= 0; i--) {
        const lf = s.leaves[i];
        lf.Z -= dt * 0.24 * (1 - 0.5 * lf.u * lf.u);
        lf.u += Math.sin(t * 0.7 + lf.ph) * dt * 0.05;
        lf.rot += lf.vr * dt;
        if (lf.Z < ZN) { s.leaves.splice(i, 1); continue; }
        sproj(s, w, lf.Z, lf.u, P1);
        const r = lf.sz * s.F / lf.Z;
        const fin = sstep(14, 10, lf.Z);
        c.save();
        c.translate(P1.x, P1.y); c.scale(1, 0.55); c.rotate(lf.rot);
        c.globalAlpha = ga * fin * (L ? 0.55 : 0.45);
        c.fillStyle = col.leaf;
        c.beginPath();
        c.moveTo(-r, 0); c.quadraticCurveTo(0, -r * 0.62, r, 0); c.quadraticCurveTo(0, r * 0.62, -r, 0);
        c.fill();
        c.globalAlpha = ga * fin * 0.35; c.strokeStyle = col.deep; c.lineWidth = 0.6;
        c.beginPath(); c.moveTo(-r * 1.15, 0); c.lineTo(r * 0.9, 0); c.stroke();
        c.restore();
        // 叶子下方的一圈淡淡涟漪
        c.globalAlpha = ga * fin * 0.18; c.strokeStyle = L ? col.deep : col.foam; c.lineWidth = 0.6;
        c.beginPath(); c.ellipse(P1.x, P1.y + r * 0.1, r * 1.5, r * 0.55, 0, 0, TAU); c.stroke();
      }

      // ---- 8. 近岸草叶，微微摇动 ----
      c.strokeStyle = col.leaf;
      for (const tf of s.tufts) {
        sproj(s, w, tf.Z, tf.u, P1);
        const hh = tf.hgt * s.F / tf.Z;
        c.lineWidth = 0.8 + 0.8 * P1.n;
        c.globalAlpha = ga * (L ? 0.35 : 0.28) * P1.n;
        c.beginPath();
        for (const bl of tf.blades) {
          const bx = P1.x + bl[0] * hh * 0.4, sway = Math.sin(t * 0.8 + bl[2]) * hh * 0.08 + bl[0] * hh * 0.35;
          c.moveTo(bx, P1.y);
          c.quadraticCurveTo(bx + sway * 0.3, P1.y - hh * bl[1] * 0.6, bx + sway, P1.y - hh * bl[1]);
        }
        c.stroke();
      }
      c.restore();
    }
  };

  function newStreak(p, init) {
    p.Z = Math.exp(rnd(Math.log(ZN + 0.05), Math.log(16)));
    p.u = rnd(-0.85, 0.85);
    p.du = rnd(-0.06, 0.06);
    p.v = rnd(0.22, 0.38);
    p.len = rnd(0.05, 0.16);
    p.f = rnd(1.5, 3.5); p.ph = rnd(0, TAU); p.cv = rnd(-1, 1);
    p.L = rnd(1.2, 3.2);
    p.life = init ? rnd(0, p.L) : 0;
    p.a = rnd(0.4, 1);
    p.wd = rnd(0.5, 1.2);
    return p;
  }
  function newSpark(g, init) {
    g.Z = Math.exp(rnd(Math.log(ZN + 0.05), Math.log(18)));
    g.u = rnd(-0.9, 0.9);
    g.L = rnd(0.2, 0.7);
    g.life = init ? rnd(0, g.L) : 0;
    return g;
  }
  function drawRock(c, ga, s, rk, t, w, col) {
    const L = col.light;
    sproj(s, w, rk.Z, rk.u, P1);
    const R = rk.r * s.F / rk.Z, n = P1.n;
    if (R < 0.8) return;
    const sh = 0.55;
    // 石头上游一侧的“水枕”：水撞到石头隆起的亮弧
    c.globalAlpha = ga * (L ? 0.45 : 0.32) * (0.4 + 0.6 * n);
    c.strokeStyle = L ? '#ffffff' : col.foam;
    c.lineWidth = 0.5 + 1.0 * n;
    c.beginPath(); c.ellipse(P1.x, P1.y - R * sh * 0.1, R * 1.12, R * sh * 0.95, 0, Math.PI * 1.15, Math.PI * 1.85); c.stroke();
    // 石头本体
    c.globalAlpha = ga * (L ? 0.30 : 0.35);
    c.fillStyle = L ? col.warm : col.deep;
    c.beginPath();
    for (let j = 0; j < rk.pts.length; j++) {
      const q = rk.pts[j], x = P1.x + q[0] * R, y = P1.y + q[1] * R * sh - R * 0.15;
      j ? c.lineTo(x, y) : c.moveTo(x, y);
    }
    c.closePath(); c.fill();
    c.globalAlpha = ga * (L ? 0.35 : 0.18);
    c.fillStyle = L ? '#ffffff' : col.warm;
    c.beginPath(); c.ellipse(P1.x - R * 0.2, P1.y - R * 0.38, R * 0.55, R * 0.22, -0.15, 0, TAU); c.fill();
    // 下游的 V 形尾迹：两条向外张开、虚线流动的白线
    c.setLineDash([3 + 8 * n, 1.5 + 2 * n, 1 + 3 * n, 2 + 3 * n]);
    c.lineDashOffset = -((t * (8 + 50 * n)) % 200);
    c.strokeStyle = L ? '#ffffff' : col.foam;
    for (const side of [-1, 1]) {
      const rw = rk.r / hwW(rk.Z);   // 石头半径占溪宽的比例
      sproj(s, w, Math.max(ZN, rk.Z - rk.r * 1.5), rk.u + side * rw * 1.5, P2);
      sproj(s, w, Math.max(ZN, rk.Z - rk.r * 3.2), rk.u + side * rw * 2.8, P3);
      const wob = Math.sin(t * 2.3 + rk.ph + side) * R * 0.15;
      c.globalAlpha = ga * (L ? 0.40 : 0.24) * (0.4 + 0.6 * n);
      c.lineWidth = 0.6 + 1.1 * n;
      c.beginPath();
      c.moveTo(P1.x + side * R * 0.85, P1.y);
      c.quadraticCurveTo(P2.x + wob, P2.y, P3.x, P3.y);
      c.stroke();
    }
    // 石后中间的一小片翻花
    c.setLineDash([1 + 3 * n, 2 + 4 * n]);
    c.lineDashOffset = -((t * (6 + 35 * n)) % 200);
    sproj(s, w, Math.max(ZN, rk.Z - rk.r * 3.5), rk.u + Math.sin(t * 1.3 + rk.ph) * 0.04, P2);
    c.globalAlpha = ga * (L ? 0.35 : 0.22) * (0.4 + 0.6 * n);
    c.beginPath(); c.moveTo(P1.x, P1.y + R * sh * 0.6); c.lineTo(P2.x, P2.y); c.stroke();
    c.setLineDash([]);
  }

  const FX = { waves, stream };
  root.JTFX_WATER = FX;
  if (typeof module !== 'undefined') module.exports = FX;
})(typeof window !== 'undefined' ? window : globalThis);

// 自然音效的画面动效：画在一块透明画布上，盖在页面上面，但手指点得穿（pointer-events:none）。
// 远近：画面里有一条“地平线”，越远的东西越小、越慢、越淡、越靠近地平线；越近越大、越快、越清楚。
// 最多同时两种；两种一起时每种的数量减到六成，免得太花。
// 用 requestAnimationFrame，手机熄屏、切到后台、离开这一页时浏览器会自己停掉，不耗电，也不影响声音。
(function (root) {
  'use strict';
  const TAU = Math.PI * 2;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const HOR = 0.56;                                   // 地平线在屏幕高度的位置
  const rgb = hex => { const h = hex.replace('#', ''); const n = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h, 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
  const rgba = (hex, a) => { const [r, g, b] = rgb(hex); return 'rgba(' + r + ',' + g + ',' + b + ',' + Math.max(0, Math.min(1, a)).toFixed(3) + ')'; };
  const groundY = (z, h) => h * HOR + (h - h * HOR) * z;          // 地面上：z=0 在地平线，z=1 在屏幕底
  const skyY = (z, h) => h * HOR * (1 - z * 0.85);                // 天上：z=0 贴着地平线，z=1 在高处

  const FX = {
    // ---------- 下雨：远的雨丝细、短、慢、淡，近的粗、长、快；落到地面溅起小水花 ----------
    rain: {
      make(w, h, k, speed) {
        const drop = () => { const z = Math.random() ** 0.7; return { z, x: rnd(-40, w + 40), y: rnd(-h * 0.3, groundY(z, h)), land: groundY(z, h) }; };
        return { d: Array.from({ length: Math.round(110 * k) }, drop), sp: [], drop, speed: speed || 1 };
      },
      draw(c, s, dt, w, h, col) {
        c.lineCap = 'round';
        for (const d of s.d) {
          const v = (260 + 700 * d.z) * s.speed, len = (6 + 22 * d.z) * (0.7 + 0.3 * s.speed);
          d.y += v * dt; d.x -= v * dt * 0.1 * s.speed;
          if (d.y >= d.land) {
            if (d.z > 0.35) s.sp.push({ x: d.x, y: d.land, z: d.z, t: 0 });
            Object.assign(d, s.drop()); d.y = rnd(-60, 0);
          }
          c.strokeStyle = rgba(col.ink, 0.1 + 0.28 * d.z); c.lineWidth = 0.5 + 1.2 * d.z;
          c.beginPath(); c.moveTo(d.x, d.y); c.lineTo(d.x + len * 0.1 * s.speed, d.y - len); c.stroke();
        }
        c.lineWidth = 1;
        s.sp = s.sp.filter(p => (p.t += dt) < 0.35);
        for (const p of s.sp) {
          const r = (2 + 9 * p.z) * (p.t / 0.35);
          c.strokeStyle = rgba(col.ink, 0.25 * p.z * (1 - p.t / 0.35));
          c.beginPath(); c.ellipse(p.x, p.y, r, r * 0.28, 0, 0, TAU); c.stroke();
        }
      },
    },
    // ---------- 远处雷雨：比下雨明显更密、更快、更斜的暴雨 + 远处偶尔一道细闪电，画面柔柔地亮一下 ----------
    thunder: {
      make(w, h, k) { return { rain: FX.rain.make(w, h, k * 1.9, 1.6), t: rnd(4, 8), flash: 0, bolt: null }; },   // 比下雨密近一倍、快六成
      draw(c, s, dt, w, h, col) {
        s.t -= dt;
        if (s.t <= 0) {                                  // 9 到 16 秒一次，很柔，不闪眼
          s.flash = 1; s.t = rnd(9, 16);
          let x = rnd(w * 0.15, w * 0.85), y = h * 0.12; const pts = [[x, y]];
          while (y < h * HOR) { y += rnd(10, 22); x += rnd(-12, 12); pts.push([x, y]); }
          s.bolt = pts;
        }
        if (s.flash > 0) {
          c.fillStyle = 'rgba(255,255,255,' + (0.1 * s.flash) + ')'; c.fillRect(0, 0, w, h);
          if (s.bolt && s.flash > 0.5) {
            c.strokeStyle = 'rgba(255,255,255,' + (0.6 * (s.flash - 0.5) * 2) + ')'; c.lineWidth = 1.2;
            c.beginPath(); s.bolt.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke();
          }
          s.flash = Math.max(0, s.flash - dt * 1.2);
        }
        FX.rain.draw(c, s.rain, dt, w, h, col);
      },
    },
    // ---------- 海浪：一道道浪从远处地平线推过来，越近越高、越宽，到跟前卷起白沫再退去 ----------
    waves: {
      make(w, h, k) { return { rows: Array.from({ length: 11 }, (_, i) => ({ z: i / 11, ph: rnd(0, TAU) })), t: 0, foam: [], k }; },
      draw(c, s, dt, w, h, col) {
        s.t += dt;
        const top = h * HOR;
        const sea = c.createLinearGradient(0, top, 0, h);
        sea.addColorStop(0, rgba(col.water, col.light ? 0.16 : 0.1)); sea.addColorStop(1, rgba(col.water, col.light ? 0.28 : 0.2));
        c.fillStyle = sea; c.fillRect(0, top, w, h - top);
        c.strokeStyle = rgba(col.foam, 0.35); c.lineWidth = 1; c.beginPath(); c.moveTo(0, top); c.lineTo(w, top); c.stroke();
        s.rows.sort((a, b) => a.z - b.z);
        for (const r of s.rows) {
          r.z += dt * 0.07 * (0.4 + r.z);                // 越近走得越快（透视）
          if (r.z >= 1.05) { r.z = 0; r.ph = rnd(0, TAU); }
          const z = r.z, y0 = top + (h - top) * z * z, amp = 1 + 16 * z * z, wl = 40 + 260 * z, thick = 1 + 22 * z * z;
          const yAt = x => y0 + Math.sin(x / wl * TAU + r.ph + s.t * (0.4 + z)) * amp * 0.35 - amp;
          // 浪背的暗面
          c.fillStyle = rgba(col.deep, (col.light ? 0.12 : 0.18) * Math.min(1, z * 2.5));
          c.beginPath(); c.moveTo(0, yAt(0));
          for (let x = 0; x <= w; x += 10) c.lineTo(x, yAt(x));
          for (let x = w; x >= 0; x -= 10) c.lineTo(x, yAt(x) + thick);
          c.closePath(); c.fill();
          // 浪尖的白沫
          const fa = z < 0.15 ? z / 0.15 : z > 0.92 ? Math.max(0, (1.05 - z) / 0.13) : 1;
          c.strokeStyle = rgba(col.foam, (0.18 + 0.5 * z) * fa); c.lineWidth = 0.6 + 2.2 * z;
          c.beginPath();
          for (let x = 0; x <= w; x += 8) { const y = yAt(x); x ? c.lineTo(x, y) : c.moveTo(x, y); }
          c.stroke();
          if (z > 0.78 && Math.random() < 0.6 * s.k) for (let i = 0; i < 3; i++) { const x = rnd(0, w); s.foam.push({ x, y: yAt(x) + rnd(-2, thick), r: rnd(1, 3.5) * z, t: 0 }); }
        }
        s.foam = s.foam.filter(f => (f.t += dt) < 1.2).slice(-220);
        for (const f of s.foam) { c.fillStyle = rgba(col.foam, 0.5 * (1 - f.t / 1.2)); c.beginPath(); c.arc(f.x, f.y + f.t * 6, f.r, 0, TAU); c.fill(); }
      },
    },
    // ---------- 溪水：一条小溪从远处弯弯地流到跟前，水纹顺着往下流，越近越宽越快，水面闪光 ----------
    stream: {
      make(w, h, k) {
        const rip = () => ({ z: rnd(0, 1), u: rnd(-0.85, 0.85), len: rnd(0.4, 1) });
        return { r: Array.from({ length: Math.round(70 * k) }, rip), g: Array.from({ length: Math.round(30 * k) }, () => ({ z: rnd(0, 1), u: rnd(-0.8, 0.8), p: rnd(0, TAU) })), rip, t: 0 };
      },
      draw(c, s, dt, w, h, col) {
        s.t += dt;
        const cx = z => w * (0.62 - 0.22 * z + 0.06 * Math.sin(z * 5)), half = z => 5 + w * 0.42 * z ** 1.5, Y = z => groundY(z, h);
        const at = (z, u) => [cx(z) + half(z) * u, Y(z)];
        // 溪床
        c.fillStyle = rgba(col.water, col.light ? 0.2 : 0.13);
        c.beginPath();
        for (let z = 0; z <= 1.0001; z += 0.05) { const [x, y] = at(z, -1); z ? c.lineTo(x, y) : c.moveTo(x, y); }
        for (let z = 1; z >= -0.0001; z -= 0.05) { const [x, y] = at(z, 1); c.lineTo(x, y); }
        c.closePath(); c.fill();
        c.strokeStyle = rgba(col.deep, 0.18); c.lineWidth = 1;
        for (const side of [-1, 1]) { c.beginPath(); for (let z = 0; z <= 1.0001; z += 0.05) { const [x, y] = at(z, side); z ? c.lineTo(x, y) : c.moveTo(x, y); } c.stroke(); }
        // 水纹：小弧线顺着水流下来
        c.lineCap = 'round';
        for (const r of s.r) {
          r.z += dt * (0.05 + 0.25 * r.z * r.z) + dt * 0.02;
          if (r.z > 1) Object.assign(r, s.rip(), { z: 0 });
          const [x, y] = at(r.z, r.u), L = (4 + 34 * r.z) * r.len;
          c.strokeStyle = rgba(col.foam, (0.12 + 0.45 * r.z) * Math.min(1, r.z * 6)); c.lineWidth = 0.5 + 1.4 * r.z;
          c.beginPath(); c.moveTo(x - L / 2, y); c.quadraticCurveTo(x, y - 2 - 3 * r.z, x + L / 2, y); c.stroke();
        }
        for (const g of s.g) {
          g.z += dt * (0.04 + 0.2 * g.z * g.z); g.p += dt * 4;
          if (g.z > 1) { g.z = 0; g.u = rnd(-0.8, 0.8); }
          const [x, y] = at(g.z, g.u), a = Math.max(0, Math.sin(g.p)) ** 3;
          c.fillStyle = rgba(col.glint, 0.7 * a * Math.min(1, g.z * 4)); c.beginPath(); c.arc(x, y, 0.6 + 1.6 * g.z, 0, TAU); c.fill();
        }
      },
    },
    // ---------- 鸟鸣：大小快慢不同的鸟飞过；隔一阵有一队大雁排成人字往南飞 ----------
    birds: {
      make(w, h, k) {
        const bird = (first) => { const z = Math.random() ** 1.3; return { z, x: first ? rnd(-w, w) : rnd(-160, -30), y: skyY(z, h) + rnd(-20, 20), f: rnd(0, TAU), bob: rnd(0, TAU) }; };
        return { b: Array.from({ length: Math.max(3, Math.round(7 * k)) }, () => bird(true)), bird, geese: null, gt: rnd(6, 12) };
      },
      draw(c, s, dt, w, h, col) {
        c.lineCap = 'round'; c.lineJoin = 'round';
        const drawBird = (x, y, size, flap, a, wTh) => {
          const lift = Math.sin(flap) * size * 0.7;
          c.strokeStyle = rgba(col.ink, a); c.lineWidth = wTh;
          c.beginPath(); c.moveTo(x - size, y - lift); c.quadraticCurveTo(x - size * 0.45, y - size * 0.25 - lift * 0.3, x, y);
          c.quadraticCurveTo(x + size * 0.45, y - size * 0.25 - lift * 0.3, x + size, y - lift); c.stroke();
        };
        for (const b of s.b) {
          const size = 2.5 + 11 * b.z, v = 14 + 95 * b.z;           // 近的大、快，远的小、慢
          b.x += v * dt; b.f += dt * (14 - 7 * b.z); b.bob += dt * 1.3;
          if (b.x > w + 30) Object.assign(b, s.bird(false));
          drawBird(b.x, b.y + Math.sin(b.bob) * 3 * b.z, size, b.f, 0.18 + 0.4 * b.z, 0.6 + 1.3 * b.z);
        }
        // 大雁：远处一小队，人字形，从右往左慢慢飞
        s.gt -= dt;
        if (!s.geese && s.gt <= 0) {
          const n = 7 + 2 * Math.floor(rnd(0, 3)), z = rnd(0.15, 0.35);
          s.geese = { x: w + 40, y: skyY(z + 0.35, h), z, n, f: 0, t: 0 };
        }
        if (s.geese) {
          const g = s.geese, size = 3 + 4 * g.z, gap = 9 + 10 * g.z;
          g.x -= (16 + 30 * g.z) * dt; g.f += dt * 6; g.t += dt;
          for (let i = 0; i < g.n; i++) {
            const row = Math.ceil(i / 2), side = i === 0 ? 0 : (i % 2 ? -1 : 1);
            const x = g.x + row * gap * 1.1, y = g.y + side * row * gap * 0.7 + Math.sin(g.t * 1.5 + i) * 1.5;
            drawBird(x, y, size, g.f + i * 0.5, 0.35, 0.9);
          }
          if (g.x + g.n * gap < -20) { s.geese = null; s.gt = rnd(25, 40); }
        }
      },
    },
    // ---------- 风声：风本身看不见，只看它吹动的东西——阵风一阵阵来，细尘和草籽被吹着走，底部的草跟着弯，叶子翻着跟头飞 ----------
    wind: {
      make(w, h, k) {
        const dust = () => { const z = Math.random(); return { z, x: rnd(-w * 0.3, w), y: rnd(h * 0.08, h), px: 0, py: 0, ph: rnd(0, TAU) }; };
        const leaf = () => { const z = rnd(0.2, 1); return { z, x: rnd(-w * 0.6, -10), y: rnd(0, h * 0.9), r: rnd(0, TAU), s: rnd(0, TAU) }; };
        const grass = [];
        for (let i = 0; i < Math.round(70 * k); i++) { const z = Math.random() ** 0.6; grass.push({ z, x: rnd(-10, w + 10), y: groundY(0.55 + 0.45 * z, h) + 2, hgt: (10 + 46 * z) * rnd(0.6, 1.1), ph: rnd(0, TAU) }); }
        grass.sort((a, b) => a.z - b.z);
        return { d: Array.from({ length: Math.round(70 * k) }, dust), leaves: Array.from({ length: Math.round(7 * k) }, leaf), grass, dust, leaf, t: 0, g: 0.5 };
      },
      draw(c, s, dt, w, h, col) {
        s.t += dt;
        // 阵风强弱：几种慢波叠起来，忽强忽弱，偶尔一阵大风
        const gust = Math.max(0, 0.45 + 0.3 * Math.sin(s.t * 0.37) + 0.2 * Math.sin(s.t * 0.91 + 1) + 0.15 * Math.sin(s.t * 2.3 + 2));
        s.g += (gust - s.g) * Math.min(1, dt * 1.5);
        const G = s.g;
        // 细尘、草籽：顺着风飘，带一点被风拉出的短尾巴；远的小、慢、淡
        c.lineCap = 'round';
        for (const p of s.d) {
          p.px = p.x; p.py = p.y; p.ph += dt * (1 + p.z);
          const v = (30 + 260 * p.z) * (0.25 + G);
          p.x += v * dt; p.y += (Math.sin(p.ph) * 18 + 6) * p.z * dt;
          if (p.x > w + 20 || p.y > h + 10) { Object.assign(p, s.dust()); p.x = rnd(-60, -5); p.px = p.x; p.py = p.y; continue; }
          const tail = Math.min(26, v * dt * 2.2);
          c.strokeStyle = rgba(col.ink, (0.05 + 0.22 * p.z) * (0.5 + 0.5 * G)); c.lineWidth = 0.6 + 1.3 * p.z;
          c.beginPath(); c.moveTo(p.x - tail, p.y - (p.y - p.py) * 2); c.lineTo(p.x, p.y); c.stroke();
        }
        // 底部的草：根不动，草尖顺风弯，弯多少跟着阵风走，一波一波从左往右传过去
        for (const b of s.grass) {
          const bend = (0.15 + 0.85 * G) * (0.55 + 0.25 * Math.sin(s.t * 2.2 - b.x / 60 + b.ph));
          const tx = b.x + b.hgt * Math.sin(bend), ty = b.y - b.hgt * Math.cos(bend);
          c.strokeStyle = rgba(col.leaf, 0.12 + 0.35 * b.z); c.lineWidth = 0.6 + 1.6 * b.z;
          c.beginPath(); c.moveTo(b.x, b.y); c.quadraticCurveTo(b.x + b.hgt * 0.1, b.y - b.hgt * 0.55, tx, ty); c.stroke();
        }
        // 叶子：被风推着走，翻着跟头
        for (const L of s.leaves) {
          L.x += (30 + 170 * L.z) * (0.35 + G) * dt; L.r += dt * (1.5 + 3 * L.z) * (0.5 + G); L.s += dt * 2; L.y += Math.sin(L.s) * 30 * L.z * dt + 12 * dt;
          if (L.x > w + 30 || L.y > h + 20) Object.assign(L, s.leaf(), { x: rnd(-80, -10) });
          const size = 2 + 7 * L.z;
          c.save(); c.translate(L.x, L.y); c.rotate(L.r); c.scale(1, Math.abs(Math.cos(L.r * 1.7)) * 0.9 + 0.1);   // 翻转
          c.fillStyle = rgba(col.leaf, 0.25 + 0.4 * L.z);
          c.beginPath(); c.ellipse(0, 0, size, size * 0.42, 0, 0, TAU); c.fill(); c.restore();
        }
      },
    },
    // ---------- 夏夜虫鸣：萤火虫，远的小而暗、靠近地平线，近的大而亮 ----------
    crickets: {
      make(w, h, k) {
        return { f: Array.from({ length: Math.round(26 * k) }, () => { const z = Math.random() ** 1.5; return { z, x: rnd(0, w), y: groundY(z, h) - rnd(10, 160) * (0.3 + z), vx: rnd(-1, 1), vy: rnd(-1, 1), p: rnd(0, TAU), sp: rnd(0.5, 1.3) }; }) };
      },
      draw(c, s, dt, w, h, col) {
        for (const f of s.f) {
          const sp = 4 + 18 * f.z;
          f.p += dt * f.sp; f.vx += rnd(-1, 1) * dt; f.vy += rnd(-1, 1) * dt; f.vx *= 0.99; f.vy *= 0.99;
          f.x += f.vx * sp * dt; f.y += f.vy * sp * dt;
          if (f.x < -10) f.x = w + 10; if (f.x > w + 10) f.x = -10;
          const a = Math.max(0, Math.sin(f.p)) ** 2; if (a < 0.02) continue;
          const R = 3 + 12 * f.z, g = c.createRadialGradient(f.x, f.y, 0, f.x, f.y, R);
          g.addColorStop(0, rgba(col.glow, (0.35 + 0.6 * f.z) * a)); g.addColorStop(0.3, rgba(col.glow, 0.3 * a * f.z)); g.addColorStop(1, rgba(col.glow, 0));
          c.fillStyle = g; c.fillRect(f.x - R, f.y - R, R * 2, R * 2);
        }
      },
    },
    // ---------- 篝火：底部一堆柴火，几条火苗各自忽高忽低、时隐时现；火星往上飘，越飘越小 ----------
    fire: {
      make(w, h, k) {
        const tongue = () => ({ off: rnd(-1, 1), life: 0, dur: rnd(0.6, 1.6), hgt: rnd(0.5, 1), lean: rnd(-0.3, 0.3), wait: rnd(0, 0.8) });
        return { tg: Array.from({ length: 7 }, tongue), tongue, e: [], t: 0, k };
      },
      draw(c, s, dt, w, h) {
        s.t += dt;
        const cx = w * 0.5, base = h - Math.min(70, h * 0.08), R = Math.min(w * 0.22, 90);   // 火堆在底部中间
        const pulse = 0.75 + 0.15 * Math.sin(s.t * 7) + 0.1 * Math.sin(s.t * 17);
        // 地上的暖光（压扁的椭圆 = 透视）
        const gl = c.createRadialGradient(cx, base, 0, cx, base, R * 3.2);
        gl.addColorStop(0, 'rgba(255,140,50,' + (0.28 * pulse) + ')'); gl.addColorStop(1, 'rgba(255,140,50,0)');
        c.save(); c.translate(cx, base); c.scale(1, 0.35); c.translate(-cx, -base); c.fillStyle = gl; c.fillRect(cx - R * 3.2, base - R * 3.2, R * 6.4, R * 6.4); c.restore();
        // 柴火
        c.fillStyle = 'rgba(40,24,14,0.55)';
        for (const a of [-0.25, 0.25]) { c.save(); c.translate(cx, base + 4); c.rotate(a); c.beginPath(); c.ellipse(0, 0, R * 0.75, 5, 0, 0, TAU); c.fill(); c.restore(); }
        // 火苗：每条自己长大、摇晃、缩小、消失，过一会儿再冒出来
        c.globalCompositeOperation = 'lighter';
        for (const f of s.tg) {
          if (f.wait > 0) { f.wait -= dt; continue; }
          f.life += dt / f.dur;
          if (f.life >= 1) { Object.assign(f, s.tongue()); continue; }
          const grow = Math.sin(Math.PI * f.life), x = cx + f.off * R * 0.55, hh = R * 1.5 * f.hgt * grow * (0.85 + 0.15 * Math.sin(s.t * 11 + f.off * 9));
          if (hh < 2) continue;
          const sway = Math.sin(s.t * 6 + f.off * 5) * hh * 0.12 + f.lean * hh * 0.3, bw = R * 0.28 * (0.6 + 0.4 * grow);
          const g = c.createLinearGradient(x, base, x, base - hh);
          g.addColorStop(0, 'rgba(255,230,140,' + (0.55 * grow) + ')'); g.addColorStop(0.45, 'rgba(255,140,40,' + (0.45 * grow) + ')'); g.addColorStop(1, 'rgba(200,40,10,0)');
          c.fillStyle = g; c.beginPath(); c.moveTo(x - bw, base);
          c.bezierCurveTo(x - bw, base - hh * 0.45, x + sway - bw * 0.3, base - hh * 0.75, x + sway, base - hh);
          c.bezierCurveTo(x + sway + bw * 0.3, base - hh * 0.75, x + bw, base - hh * 0.45, x + bw, base);
          c.closePath(); c.fill();
        }
        c.globalCompositeOperation = 'source-over';
        // 火星
        if (Math.random() < dt * 22 * s.k) s.e.push({ x: cx + rnd(-R * 0.4, R * 0.4), y: base - rnd(5, R), vx: rnd(-14, 14), vy: rnd(-70, -35), t: 0, life: rnd(1.5, 3.2) });
        s.e = s.e.filter(e => (e.t += dt) < e.life);
        for (const e of s.e) {
          e.x += (e.vx + Math.sin(e.t * 5) * 10) * dt; e.y += e.vy * dt; const q = 1 - e.t / e.life;
          c.fillStyle = 'rgba(255,' + Math.round(140 + 80 * q) + ',70,' + (0.85 * q) + ')';
          c.beginPath(); c.arc(e.x, e.y, 0.5 + 1.6 * q, 0, TAU); c.fill();
        }
      },
    },
    // ---------- 火车车厢：窗外近处的电线杆飞快闪过，远处的灯光慢慢移动（远近不同速） ----------
    train: {
      make(w, h, k) {
        return { poles: Array.from({ length: 2 }, (_, i) => ({ x: w * (0.3 + i * 0.7) })), lights: Array.from({ length: Math.round(14 * k) }, () => ({ x: rnd(0, w), y: h * HOR + rnd(-6, 6), r: rnd(0.8, 1.8) })), band: 0 };
      },
      draw(c, s, dt, w, h, col) {
        const top = h * HOR;
        for (const L of s.lights) { L.x -= 12 * dt; if (L.x < -5) L.x = w + 5; c.fillStyle = rgba(col.band, 0.5); c.beginPath(); c.arc(L.x, L.y, L.r, 0, TAU); c.fill(); }
        c.strokeStyle = rgba(col.band, 0.12); c.lineWidth = 1; c.beginPath(); c.moveTo(0, top + 8); c.lineTo(w, top + 8); c.stroke();
        s.band -= 90 * dt; if (s.band < -w) s.band += w;
        for (const x of [s.band, s.band + w]) {
          const g = c.createLinearGradient(x, 0, x + w * 0.5, 0);
          g.addColorStop(0, rgba(col.band, 0)); g.addColorStop(0.5, rgba(col.band, col.light ? 0.05 : 0.07)); g.addColorStop(1, rgba(col.band, 0));
          c.fillStyle = g; c.fillRect(x, 0, w * 0.5, h);
        }
        for (const p of s.poles) {
          p.x -= 520 * dt; if (p.x < -30) p.x += w + rnd(150, 400);
          c.fillStyle = rgba(col.ink, col.light ? 0.1 : 0.14); c.fillRect(p.x, 0, 9, h);
          c.strokeStyle = rgba(col.ink, 0.08); c.beginPath(); c.moveTo(p.x, h * 0.12); c.quadraticCurveTo(p.x + 220, h * 0.2, p.x + 440, h * 0.12); c.stroke();
        }
      },
    },
    // ---------- 风扇：大大的扇叶影子从角落转过整个画面 ----------
    fan: {
      make() { return { a: 0 }; },
      draw(c, s, dt, w, h, col) {
        s.a += dt * 0.9; const cx = w * 0.85, cy = h * 0.12, R = Math.max(w, h) * 0.95;
        c.fillStyle = rgba(col.ink, 0.045);
        c.beginPath();
        for (let i = 0; i < 3; i++) { const a = s.a + i * TAU / 3; c.moveTo(cx, cy); c.arc(cx, cy, R, a, a + 0.38); c.closePath(); }
        c.fill();
        const hub = c.createRadialGradient(cx, cy, 0, cx, cy, 30); hub.addColorStop(0, rgba(col.ink, 0.08)); hub.addColorStop(1, rgba(col.ink, 0));
        c.fillStyle = hub; c.fillRect(cx - 30, cy - 30, 60, 60);
      },
    },
    // ---------- 猫咪呼噜：一只蜷着睡觉的猫咪剪影，肚子一起一伏，尾巴尖偶尔动一下，隔一阵翻个身；头上飘出小小的 z ----------
    purr: {
      make(w, h) { return { t: 0, dir: 1, flip: -1, next: rnd(14, 24), twitch: 0, tw: rnd(3, 7), zs: [], zt: 1.5 }; },
      draw(c, s, dt, w, h, col) {
        s.t += dt;
        const u = Math.min(w * 0.42, 190) / 100, cx = w * 0.5, cy = h * 0.8;
        // 翻身：1.6 秒里身子转过去，中间稍微抬起
        let sx = s.dir, lift = 0;
        if (s.flip >= 0) {
          s.flip += dt / 1.6; const p = Math.min(1, s.flip);
          sx = s.dir * Math.cos(Math.PI * p); lift = Math.sin(Math.PI * p) * 8 * u;
          if (p >= 1) { s.dir = -s.dir; s.flip = -1; s.next = rnd(18, 35); sx = s.dir; }
        } else if ((s.next -= dt) <= 0) s.flip = 0;
        if ((s.tw -= dt) <= 0) { s.twitch = 1; s.tw = rnd(4, 9); }
        s.twitch = Math.max(0, s.twitch - dt * 1.5);
        const breathe = 1 + 0.035 * Math.sin(s.t * 1.6);
        // 地上的影子（压扁的椭圆 = 透视）
        c.fillStyle = rgba(col.ink, 0.07);
        c.beginPath(); c.ellipse(cx, cy + 30 * u, 62 * u * (0.75 + 0.25 * Math.abs(sx)), 9 * u, 0, 0, TAU); c.fill();
        c.save(); c.translate(cx, cy - lift); c.scale(Math.abs(sx) < 0.08 ? 0.08 * Math.sign(sx || 1) : sx, 1);
        // 整只猫画成一条路径、只填一次，重叠的地方不会更深
        c.fillStyle = rgba(col.ink, 0.2);
        c.beginPath();
        c.save(); c.scale(1, breathe); c.moveTo(48 * u, 0); c.ellipse(0, 0, 48 * u, 30 * u, 0, 0, TAU); c.restore();   // 身子（会呼吸）
        c.moveTo(-36 * u + 19 * u, -4 * u); c.arc(-36 * u, -4 * u, 19 * u, 0, TAU);                                   // 头
        c.moveTo(-50 * u, -14 * u); c.lineTo(-47 * u, -34 * u); c.lineTo(-38 * u, -20 * u); c.closePath();            // 耳朵
        const ear = s.twitch * 0.25;
        c.moveTo(-31 * u, -21 * u); c.lineTo(-24 * u + ear * 20 * u, -38 * u); c.lineTo(-20 * u, -17 * u); c.closePath();
        // 尾巴：沿着身子前面绕过来，尾巴尖偶尔动一下
        const tip = Math.sin(s.t * 6) * s.twitch * 6 * u;
        for (let i = 0; i <= 60; i++) {
          const q = i / 60, a = -0.1 + q * 2.2;
          const x = Math.cos(a) * 50 * u - q * 14 * u, y = Math.sin(a) * 30 * u + 2 * u + (q > 0.8 ? tip * (q - 0.8) * 5 : 0);
          const r = (5.5 - 2 * q) * u; c.moveTo(x + r, y); c.arc(x, y, r, 0, TAU);
        }
        c.fill('nonzero');
        c.restore();
        // 小 z：从头上慢慢飘起来
        if (s.flip < 0 && (s.zt -= dt) <= 0) { s.zt = 2.6; s.zs.push({ x: cx - 36 * u * s.dir, y: cy - 30 * u, t: 0 }); }
        s.zs = s.zs.filter(z => (z.t += dt) < 3);
        for (const z of s.zs) {
          c.fillStyle = rgba(col.ink, 0.35 * Math.sin(Math.PI * z.t / 3));
          c.font = Math.round((9 + z.t * 4) * Math.max(0.8, u)) + 'px serif';
          c.fillText('z', z.x - s.dir * z.t * 10 + Math.sin(z.t * 2) * 4, z.y - z.t * 22);
        }
      },
    },
    // ---------- 噪音：像老电视的雪花点，稀一点；偶尔一条亮带从上往下滚 ----------
    white: { make: (w, h, k) => tv(w, h, k, 0.55, 1.5, 1), draw: (c, s, dt, w, h, col) => tvDraw(c, s, dt, w, h, col) },
    pink: { make: (w, h, k) => tv(w, h, k, 0.38, 2, 2), draw: (c, s, dt, w, h, col) => tvDraw(c, s, dt, w, h, col) },
    brown: { make: (w, h, k) => tv(w, h, k, 0.22, 2.5, 3), draw: (c, s, dt, w, h, col) => tvDraw(c, s, dt, w, h, col) },
  };
  function tv(w, h, k, dens, px, every) { return { n: Math.round(w * h / 1000 * dens * k), px, every, f: 0, pts: [], roll: rnd(0, h), warm: every === 3 }; }
  function tvDraw(c, s, dt, w, h, col) {
    if (!(s.f++ % s.every)) s.pts = Array.from({ length: s.n }, () => [Math.random() * w, Math.random() * h, Math.random()]);
    const base = s.warm ? col.warm : col.snow;
    for (const [x, y, v] of s.pts) { c.fillStyle = rgba(v > 0.5 ? base : col.ink, 0.05 + 0.13 * v); c.fillRect(x, y, s.px, s.px); }
    s.roll = (s.roll + 40 * dt) % (h + 80);
    const g = c.createLinearGradient(0, s.roll - 40, 0, s.roll + 40);
    g.addColorStop(0, rgba(col.snow, 0)); g.addColorStop(0.5, rgba(col.snow, col.light ? 0.05 : 0.04)); g.addColorStop(1, rgba(col.snow, 0));
    c.fillStyle = g; c.fillRect(0, s.roll - 40, w, 80);
  }

  // 颜色跟着界面风格走
  function colors(el) {
    const cs = getComputedStyle(el);
    let ink = (cs.getPropertyValue('--text') || '').trim(); if (!/^#[0-9a-f]{3,6}$/i.test(ink)) ink = '#eef0f6';
    const [r, g, b] = rgb(ink), light = (r + g + b) / 3 < 128;   // 文字深 = 浅色风格
    return {
      light, ink,
      water: light ? '#4f86a8' : '#7fb3d8', deep: light ? '#2c5670' : '#0a1a2c', foam: light ? '#ffffff' : '#e8f3ff',
      leaf: light ? '#5f8a4a' : '#9cc27e', warm: light ? '#7a5a3a' : '#d8b48a', glow: light ? '#c9a21c' : '#e6f096',
      glint: '#ffffff', band: light ? '#6b5a40' : '#fff0d2', snow: light ? '#3b3b3b' : '#ffffff',
    };
  }

  function create(canvas, opts) {
    opts = opts || {};
    const c = canvas.getContext('2d');
    let ids = [], states = {}, w = 0, h = 0, raf = 0, last = 0, level = 1, col = colors(opts.themeEl || document.documentElement);
    const fps = 30;
    function size() {
      const r = canvas.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
      w = Math.max(1, r.width); h = Math.max(1, r.height);
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); c.setTransform(dpr, 0, 0, dpr, 0, 0);
      rebuild();
    }
    function rebuild() { const k = ids.length > 1 ? 0.6 : 1; states = {}; for (const id of ids) if (FX[id]) states[id] = FX[id].make(w, h, k); }
    function frame(t) {
      raf = 0;
      if (!ids.length) { c.clearRect(0, 0, w, h); return; }
      raf = requestAnimationFrame(frame);
      if (t - last < 1000 / fps - 2) return;                 // 每秒最多 30 帧，省电
      const dt = Math.min(0.1, (t - last) / 1000 || 0.033); last = t;
      c.clearRect(0, 0, w, h);
      for (const id of ids) if (states[id]) { c.save(); c.globalAlpha = level; FX[id].draw(c, states[id], dt, w, h, col); c.restore(); }
    }
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(size) : null;
    if (ro) ro.observe(canvas); else window.addEventListener('resize', size);
    size();
    return {
      set(list) {
        const next = list.filter(id => FX[id]).slice(0, 2);
        if (next.join() === ids.join()) return;
        ids = next; rebuild();
        if (ids.length && !raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
        if (!ids.length) c.clearRect(0, 0, w, h);
      },
      level(v) { level = Math.max(0, Math.min(1, v)); },      // 定时关闭时跟着声音一起变淡
      recolor() { col = colors(opts.themeEl || document.documentElement); },
      stop() { ids = []; if (raf) cancelAnimationFrame(raf); raf = 0; c.clearRect(0, 0, w, h); },
    };
  }
  if (root.JTFX_WATER) { FX.waves = root.JTFX_WATER.waves; FX.stream = root.JTFX_WATER.stream; }   // 海浪、溪水用上面那一版
  root.JTFX = { create, kinds: Object.keys(FX) };
})(window);
