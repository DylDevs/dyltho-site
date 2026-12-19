
(() => {
  const cv = document.getElementById('sea'), ctx = cv.getContext('2d');
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const TAU = Math.PI * 2, FOG = [8, 70, 105];
  const rand = (a, b) => a + Math.random() * (b - a);
  const mix = (a, b, t) => a + (b - a) * t;
  const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
  const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const rgb = (c, f = 0, a = 1) => `rgba(${mix(c[0], FOG[0], f) | 0},${mix(c[1], FOG[1], f) | 0},${mix(c[2], FOG[2], f) | 0},${a})`;
  const mc = (a, b, t) => `rgb(${mix(a[0], b[0], t) | 0},${mix(a[1], b[1], t) | 0},${mix(a[2], b[2], t) | 0})`;

  /* ---- cloud-like noise (value noise stacked into fbm) ---- */
  const grid = Float32Array.from({ length: 65536 }, Math.random);
  const gv = (i, j) => grid[((j & 255) << 8) | (i & 255)];
  function vnoise(x, y) {
    const i = Math.floor(x), j = Math.floor(y), u = smooth(0, 1, x - i), v = smooth(0, 1, y - j);
    return mix(mix(gv(i, j), gv(i + 1, j), u), mix(gv(i, j + 1), gv(i + 1, j + 1), u), v);
  }
  function fbm(x, y, o = 5) {
    let s = 0, a = .5;
    for (let k = 0; k < o; k++) { s += a * vnoise(x, y); x *= 2; y *= 2; a /= 2; }
    return s;
  }

  let W, H, D, U, dep = .22, depT = .22, time = 0, mx = 0, my = 0, tx = 0, ty = 0, last = performance.now();
  let far, mid, reef, cave, caus, ccx, cimg, anem, sharks, school, fishes, jellies, bubbles, snow, kelp;

  const layer = () => {
    const c = document.createElement('canvas'); c.width = W * D; c.height = H * D;
    const x = c.getContext('2d'); x.scale(D, D); return [c, x];
  };
  const sandY = (i) => H * .93 - fbm(i / 150, 9, 3) * H * .07;

  /* ---------- static layers, painted once ---------- */
  function paintFar() {
    const [c, x] = layer(), g = x.createLinearGradient(0, H * .45, 0, H);
    g.addColorStop(0, 'rgba(30,130,160,0)'); g.addColorStop(.5, 'rgba(24,105,140,.5)'); g.addColorStop(1, 'rgba(14,70,105,.95)');
    x.fillStyle = g; x.beginPath(); x.moveTo(0, H);
    for (let i = 0; i <= W; i += 8) x.lineTo(i, H * .8 - fbm(i / 320 + 1, 2, 4) * H * .42);
    x.lineTo(W, H); x.fill();
    return c;
  }

  function paintMid() {
    const [c, x] = layer();
    const cx = W * rand(.6, .8), cy = H * .72, rx = Math.max(90, U * .17), ry = rx * .62;
    const topAt = (i) => H * .84 - fbm(i / 230 + 7, 5, 5) * H * .5 - H * .3 * Math.exp(-Math.pow((i - cx) / (W * .2), 2));
    const g = x.createLinearGradient(0, H * .3, 0, H); g.addColorStop(0, '#0f4a63'); g.addColorStop(1, '#03182a');
    x.fillStyle = g; x.beginPath(); x.moveTo(0, H);
    for (let i = 0; i <= W; i += 6) x.lineTo(i, topAt(i));
    x.lineTo(W, H); x.fill();
    x.globalCompositeOperation = 'source-atop';                  // rock texture, only over the rock
    for (let k = 0; k < 220; k++) {
      x.fillStyle = Math.random() < .5 ? 'rgba(0,12,24,.18)' : 'rgba(110,200,220,.05)';
      const w = rand(20, 120); x.beginPath(); x.ellipse(rand(0, W), rand(H * .3, H), w, w * rand(.1, .3), rand(-.3, .3), 0, TAU); x.fill();
    }
    x.globalCompositeOperation = 'source-over';
    x.strokeStyle = 'rgba(120,230,240,.18)'; x.lineWidth = 2; x.beginPath();
    for (let i = 0; i <= W; i += 6) x.lineTo(i, topAt(i));
    x.stroke();
    const hole = () => {                                         // wobbly cave mouth
      x.beginPath();
      for (let a = 0; a <= TAU + .1; a += .15) {
        const r = 1 + .13 * Math.sin(a * 3 + 1) + .07 * Math.sin(a * 7);
        x[a ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * rx * r, cy + Math.sin(a) * ry * r);
      }
      x.closePath();
    };
    x.globalCompositeOperation = 'destination-out'; hole(); x.fill(); x.globalCompositeOperation = 'source-over';
    const dg = x.createRadialGradient(cx, cy, 0, cx, cy, rx * 1.1); dg.addColorStop(0, '#000409'); dg.addColorStop(1, '#021423');
    x.fillStyle = dg; hole(); x.fill();
    x.strokeStyle = 'rgba(110,230,240,.22)'; x.lineWidth = 3; hole(); x.stroke();
    cave = { cx, cy, rx, ry };
    return c;
  }

  function branch(x, px, py, len, a, w, col, d) {
    const ex = px + Math.cos(a) * len, ey = py + Math.sin(a) * len;
    x.strokeStyle = col; x.lineWidth = Math.max(1, w); x.lineCap = 'round';
    x.beginPath(); x.moveTo(px, py); x.lineTo(ex, ey); x.stroke();
    if (d > 0) for (let i = 0, n = 2 + (Math.random() < .35); i < n; i++) branch(x, ex, ey, len * rand(.68, .82), a + rand(-.7, .7), w * .72, col, d - 1);
  }
  function dome(x, cx, by, r, c, f) {
    const g = x.createRadialGradient(cx - r * .3, by - r * .6, r * .1, cx, by - r * .3, r * 1.3);
    g.addColorStop(0, rgb(c.map((v) => Math.min(255, v + 70)), f)); g.addColorStop(1, rgb(c.map((v) => v * .4), f));
    x.fillStyle = g; x.beginPath(); x.ellipse(cx, by, r, r * .75, 0, Math.PI, TAU); x.closePath(); x.fill();
    x.save(); x.clip(); x.strokeStyle = 'rgba(0,0,0,.2)'; x.lineWidth = 1.2;
    for (let j = 1; j < 9; j++) {
      x.beginPath();
      for (let a = Math.PI; a <= TAU; a += .2) x.lineTo(cx + Math.cos(a) * r * (j / 8), by + Math.sin(a) * r * .75 * (j / 8) + Math.sin(a * 9 + j) * 2);
      x.stroke();
    }
    x.restore();
  }
  function tubes(x, cx, by, s, c, f) {
    for (let i = 0; i < 4; i++) {
      const w = s * rand(.12, .2), h = s * rand(.5, 1.1), px = cx + (i - 1.5) * s * .3;
      const g = x.createLinearGradient(px - w, 0, px + w, 0);
      g.addColorStop(0, rgb(c.map((v) => v * .5), f)); g.addColorStop(.5, rgb(c, f)); g.addColorStop(1, rgb(c.map((v) => v * .4), f));
      x.fillStyle = g; x.beginPath(); x.moveTo(px - w, by); x.lineTo(px - w, by - h);
      x.ellipse(px, by - h, w, w * .35, 0, Math.PI, TAU); x.lineTo(px + w, by); x.fill();
      x.fillStyle = 'rgba(0,10,20,.55)'; x.beginPath(); x.ellipse(px, by - h, w * .8, w * .28, 0, 0, TAU); x.fill();
    }
  }
  function fan(x, cx, by, r, c, f) {
    x.strokeStyle = rgb(c, f); x.lineWidth = 1.4;
    for (let i = 0; i < 16; i++) {
      const a = -Math.PI / 2 + (i / 15 - .5) * 2.2;
      x.beginPath(); x.moveTo(cx, by);
      x.quadraticCurveTo(cx + Math.cos(a) * r * .5 + rand(-4, 4), by + Math.sin(a) * r * .6, cx + Math.cos(a) * r, by + Math.sin(a) * r); x.stroke();
    }
    x.strokeStyle = rgb(c, f, .35); x.lineWidth = 1;
    for (let k = .3; k < 1; k += .17) {
      x.beginPath();
      for (let i = 0; i <= 15; i++) { const a = -Math.PI / 2 + (i / 15 - .5) * 2.2; x.lineTo(cx + Math.cos(a) * r * k, by + Math.sin(a) * r * k); }
      x.stroke();
    }
  }
  function rock(x, cx, by, r) {
    const g = x.createLinearGradient(0, by - r, 0, by); g.addColorStop(0, '#2c6470'); g.addColorStop(1, '#06222f');
    x.fillStyle = g; x.beginPath();
    for (let a = Math.PI; a <= TAU + .01; a += .2) { const rr = r * (.8 + .35 * vnoise(a * 2 + cx, 3)); x.lineTo(cx + Math.cos(a) * rr * 1.4, by + Math.sin(a) * rr * .8); }
    x.closePath(); x.fill();
  }

  function paintReef() {
    const [c, x] = layer(), sg = x.createLinearGradient(0, H * .86, 0, H);
    sg.addColorStop(0, '#3d8a8c'); sg.addColorStop(1, '#0c3340');
    x.fillStyle = sg; x.beginPath(); x.moveTo(0, H);
    for (let i = 0; i <= W; i += 8) x.lineTo(i, sandY(i));
    x.lineTo(W, H); x.fill();
    x.strokeStyle = 'rgba(200,255,255,.07)'; x.lineWidth = 2;
    for (let j = 0; j < 10; j++) {                               // sand ripples
      x.beginPath();
      for (let i = 0; i <= W; i += 10) x.lineTo(i, sandY(i) + 10 + j * (H * .07 / 10) + Math.sin(i * .03 + j) * 3);
      x.stroke();
    }
    const cols = [[255, 110, 130], [255, 150, 70], [190, 100, 255], [255, 210, 90], [70, 225, 200], [255, 90, 190]];
    const items = Array.from({ length: Math.round(W / 70) }, () => ({ x: rand(-.02, 1.02) * W, s: rand(.6, 1.4), t: Math.random(), c: pick(cols), z: Math.random() })).sort((a, b) => a.z - b.z);
    for (const it of items) {                                    // back to front, far ones are hazier
      const by = sandY(it.x) + 8, f = (1 - it.z) * .35, s = it.s * U * (.045 + it.z * .04);
      if (it.t < .38) { x.shadowColor = rgb(it.c, f); x.shadowBlur = 10; branch(x, it.x, by, s * 1.1, -Math.PI / 2 + rand(-.4, .4), s * .22, rgb(it.c, f), 4); x.shadowBlur = 0; }
      else if (it.t < .62) dome(x, it.x, by + 4, s * 1.1, it.c, f);
      else if (it.t < .8) tubes(x, it.x, by + 4, s, it.c, f);
      else fan(x, it.x, by, s * 1.5, it.c, f);
    }
    rock(x, W * .04, H * .98, U * .12); rock(x, W * .97, H * .99, U * .15); rock(x, W * .5, H * 1.01, U * .09);
    return c;
  }

  /* ---------- creatures ---------- */
  function shark(s) {
    const L = s.len, N = 24, sp = [], top = [], bot = [], f = s.fog;
    for (let i = 0; i <= N; i++) {                               // spine with a travelling S-wave
      const t = i / N, h = L * .1 * Math.pow(Math.sin(Math.PI * Math.pow(t, .6)), .9) * (1 - .5 * t) + L * .014 * t;
      const xo = L * (.5 - t), yo = Math.sin(s.ph - t * 3.4) * L * .05 * t * t;
      sp.push([xo, yo]); top.push([xo, yo - h * .9]); bot.push([xo, yo + h]);
    }
    ctx.save(); ctx.translate(s.x, s.y); ctx.scale(s.dir, 1); ctx.lineJoin = 'round';
    const g = ctx.createLinearGradient(0, -L * .1, 0, L * .1);   // dark back, pale belly (countershading)
    g.addColorStop(0, rgb([48, 68, 98], f)); g.addColorStop(.5, rgb([105, 130, 158], f));
    g.addColorStop(.62, rgb([200, 218, 232], f)); g.addColorStop(1, rgb([232, 242, 248], f));
    const e = sp[N], p = sp[N - 2], tp = L * .02;
    ctx.save(); ctx.translate(e[0], e[1]); ctx.rotate(Math.atan2(e[1] - p[1], e[0] - p[0]) + Math.sin(s.ph - 3.9) * .12);
    ctx.fillStyle = rgb([70, 92, 120], f); ctx.beginPath(); ctx.moveTo(0, tp);
    ctx.quadraticCurveTo(L * .07, L * .07, L * .16, L * .15); ctx.quadraticCurveTo(L * .09, L * .07, L * .06, 0);
    ctx.quadraticCurveTo(L * .08, -L * .05, L * .1, -L * .09); ctx.quadraticCurveTo(L * .05, -L * .04, 0, -tp);
    ctx.closePath(); ctx.fill(); ctx.restore();
    ctx.fillStyle = g;
    const fin = (q) => { ctx.beginPath(); ctx.moveTo(q[0][0], q[0][1]); ctx.quadraticCurveTo(q[1][0], q[1][1], q[2][0], q[2][1]); ctx.quadraticCurveTo(q[3][0], q[3][1], q[4][0], q[4][1]); ctx.fill(); };
    const A = top[7], B = top[12], P = bot[8];
    fin([A, [A[0] - L * .015, A[1] - L * .09], [A[0] - L * .045, A[1] - L * .15], [A[0] - L * .033, B[1] - L * .05], B]);       // dorsal fin
    fin([P, [P[0] - L * .03, P[1] + L * .09], [P[0] - L * .14, P[1] + L * .16], [P[0] - L * .07, P[1] + L * .04], [P[0] - L * .09, P[1] - L * .005]]); // pectoral fin
    ctx.beginPath(); ctx.moveTo(top[0][0], top[0][1]);
    for (const q of top) ctx.lineTo(q[0], q[1]);
    for (let i = N; i >= 0; i--) ctx.lineTo(bot[i][0], bot[i][1]);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(190,240,255,.16)'; ctx.lineWidth = Math.max(1, L * .008); ctx.beginPath();
    for (let i = 2; i < N - 5; i++) ctx.lineTo(top[i][0], top[i][1] + L * .012);
    ctx.stroke();
    ctx.fillStyle = '#04101c'; ctx.beginPath(); ctx.arc(sp[2][0], sp[2][1] - L * .008, L * .0065 + 1, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(0,10,20,.3)'; ctx.lineWidth = Math.max(1, L * .003);
    for (let i = 7; i < 10; i++) { ctx.beginPath(); ctx.moveTo(top[i][0], sp[i][1] - L * .035); ctx.quadraticCurveTo(top[i][0] + L * .012, sp[i][1], top[i][0], sp[i][1] + L * .035); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(bot[1][0], bot[1][1] - L * .006); ctx.quadraticCurveTo(bot[3][0], bot[3][1] + L * .008, bot[5][0], bot[5][1] - L * .012); ctx.stroke();
    ctx.restore();
  }

  const FISH = [
    { top: [40, 110, 255], bot: [10, 40, 160], tail: [255, 210, 40], st: [] },                                             // blue tang
    { top: [255, 215, 60], bot: [255, 170, 20], tail: [255, 190, 30], st: [] },                                            // yellow tang
    { top: [250, 235, 120], bot: [255, 255, 230], tail: [255, 255, 200], st: [[.18, .09, [15, 15, 40]], [-.2, .1, [60, 120, 255]]] }, // butterflyfish
    { top: [40, 200, 190], bot: [220, 90, 170], tail: [60, 160, 200], st: [] },                                            // parrotfish
    { top: [200, 60, 255], bot: [100, 20, 200], tail: [255, 100, 200], st: [[-.1, .07, [255, 230, 80]]] }                  // basslet
  ];
  const WHITE = [250, 250, 250];
  const CLOWN = { top: [255, 130, 30], bot: [235, 80, 10], tail: [255, 120, 30], st: [[.12, .1, WHITE], [-.14, .08, WHITE], [-.34, .06, WHITE]] };

  function fish(x, y, s, dir, c, ph, f) {                        // drawn in a unit box: length 1, facing +x
    ctx.save(); ctx.translate(x, y); ctx.scale(dir * s, s);
    const wag = Math.sin(time * 6 + ph) * .1;
    ctx.fillStyle = rgb(c.tail, f); ctx.beginPath(); ctx.moveTo(-.4, 0);
    ctx.quadraticCurveTo(-.62, -.05 + wag, -.84, -.3 + wag * 2); ctx.quadraticCurveTo(-.74, wag, -.84, .3 + wag * 2); ctx.quadraticCurveTo(-.62, .05 + wag, -.4, 0); ctx.fill();
    ctx.beginPath(); ctx.moveTo(.22, -.24); ctx.quadraticCurveTo(0, -.55, -.32, -.2); ctx.fill();
    ctx.beginPath(); ctx.moveTo(.1, .25); ctx.quadraticCurveTo(-.05, .45, -.26, .22); ctx.fill();
    const g = ctx.createLinearGradient(0, -.28, 0, .28); g.addColorStop(0, rgb(c.top, f)); g.addColorStop(1, rgb(c.bot, f));
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(0, 0, .5, .27, 0, 0, TAU); ctx.fill();
    ctx.save(); ctx.beginPath(); ctx.ellipse(0, 0, .5, .27, 0, 0, TAU); ctx.clip();
    for (const q of c.st) { ctx.fillStyle = rgb(q[2], f); ctx.fillRect(q[0], -.3, q[1], .6); }
    ctx.restore();
    ctx.fillStyle = 'rgba(255,255,255,.22)'; ctx.beginPath(); ctx.ellipse(.05, -.14, .34, .06, -.05, 0, TAU); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(.3, -.06, .05, 0, TAU); ctx.fill();
    ctx.fillStyle = '#05101c'; ctx.beginPath(); ctx.arc(.315, -.06, .028, 0, TAU); ctx.fill();
    ctx.restore();
  }

  function jelly(j) {
    const pu = Math.sin(time * 1.6 * j.v + j.ph), r = j.s * (1 + .1 * pu), al = .3 + .7 * dep;
    const x = j.x + Math.sin(time * .11 + j.ph) * W * .06 - mx * 20, y = j.y + Math.sin(time * .15 * j.v + j.ph) * H * .16;
    const cr = j.c[0], cg = j.c[1], cb = j.c[2];
    ctx.save(); ctx.translate(x, y); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
    for (let i = 0; i < 9; i++) {                                // trailing tentacles
      const sx = (i / 8 - .5) * r * 1.6, ln = i % 3 ? .26 : .36;
      ctx.strokeStyle = `rgba(${cr},${cg},${cb},${.22 * al})`; ctx.lineWidth = i % 3 ? 1.2 : 2.6;
      ctx.beginPath(); ctx.moveTo(sx, r * .1);
      for (let k = 1; k <= 12; k++) ctx.lineTo(sx + Math.sin(time * 1.4 + i + k * .5) * r * .03 * k, r * .1 + k * r * ln);
      ctx.stroke();
    }
    const gr = ctx.createRadialGradient(0, -r * .4, r * .1, 0, -r * .2, r * 1.2);
    gr.addColorStop(0, `rgba(${cr},${cg},${cb},${.5 * al})`); gr.addColorStop(1, `rgba(${cr},${cg},${cb},${.08 * al})`);
    ctx.fillStyle = gr; ctx.strokeStyle = `rgba(${cr},${cg},${cb},${.75 * al})`; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(-r, 0); ctx.bezierCurveTo(-r, -r * 1.35, r, -r * 1.35, r, 0);
    ctx.quadraticCurveTo(0, r * (.45 - .2 * pu), -r, 0); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = `rgba(255,255,255,${.25 * al})`; ctx.beginPath(); ctx.arc(0, -r * .35, r * .35, Math.PI * .15, Math.PI * .85); ctx.stroke();
    ctx.restore();
  }

  /* ---------- per-frame scenery ---------- */
  function water() {                                             // colour of the water changes with depth
    const A = [[30, 184, 203], [12, 112, 150], [5, 44, 70]], B = [[9, 52, 78], [5, 25, 46], [1, 7, 18]];
    const g = ctx.createLinearGradient(0, 0, 0, H);
    for (let i = 0; i < 3; i++) g.addColorStop(i / 2, mc(A[i], B[i], dep));
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
  function surface() {
    ctx.fillStyle = `rgba(215,255,255,${.22 * (1 - dep)})`; ctx.beginPath(); ctx.moveTo(0, 0);
    for (let i = 0; i <= W; i += 14) ctx.lineTo(i, 24 + Math.sin(i * .012 + time * .8) * 7 + Math.sin(i * .031 - time * 1.3) * 3);
    ctx.lineTo(W, 0); ctx.fill();
  }
  function rays() {                                              // sunbeams from the surface
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 8; i++) {
      const x0 = (i + .5) / 8 * W * 1.3 - W * .15 + Math.sin(time * .15 + i) * 40, w = W * (.04 + .03 * Math.sin(i * 2.1)), sl = .35 + Math.sin(time * .1 + i) * .05;
      const g = ctx.createLinearGradient(x0, 0, x0 + H * sl, H * .85);
      g.addColorStop(0, `rgba(180,255,255,${.16 * (1 - dep * .8)})`); g.addColorStop(1, 'rgba(180,255,255,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(x0 - w, 0); ctx.lineTo(x0 + w, 0);
      ctx.lineTo(x0 + w * 3 + H * sl, H * .85); ctx.lineTo(x0 - w * 3 + H * sl, H * .85); ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
  }
  function caustics() {                                          // shimmering light web, fades with depth
    if (dep > .95) return;
    const w = cimg.width, h = cimg.height, d = cimg.data, t = time;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const a = fbm(i * .09 + t * .18, j * .09 - t * .12, 3), b = fbm(i * .09 - t * .14 + 5, j * .09 + t * .16 + 3, 3);
      const c = Math.pow(clamp(1 - Math.abs(a - b) * 3.4), 6), k = (j * w + i) * 4;
      d[k] = 200; d[k + 1] = 255; d[k + 2] = 255; d[k + 3] = c * 255 * (1 - j / h);
    }
    ccx.putImageData(cimg, 0, 0);
    ctx.globalAlpha = .55 * (1 - dep); ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(caus, 0, 0, W, H * .6);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }

  function drawSchool(dt) {                                      // silvery school following a wandering leader
    const R = U * .11, lx = W * (.5 + .38 * Math.sin(time * .1 + school.ph)), ly = H * (.46 + .14 * Math.sin(time * .17 + 1));
    ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round'; ctx.lineWidth = 2.4;
    for (const f of school.f) {
      const gx = lx + f.ox * R * (1 + .25 * Math.sin(time * .8 + f.p)), gy = ly + f.oy * R * .6 * (1 + .25 * Math.sin(time * .7 + f.p));
      const vx = gx - f.x, vy = gy - f.y, k = clamp(dt * f.k * 2.2);
      f.x += vx * k; f.y += vy * k;
      if (Math.hypot(vx, vy) > .4) f.a = Math.atan2(vy, vx);
      const b = .5 + .5 * Math.sin(f.a * 2 + time * 1.5 + f.p), l = f.l * U * .006 + 3, c = Math.cos(f.a) * l, s = Math.sin(f.a) * l;
      ctx.strokeStyle = `rgba(${190 + b * 65 | 0},${215 + b * 40 | 0},255,${.3 + b * .5})`;
      ctx.beginPath(); ctx.moveTo(f.x - c, f.y - s); ctx.lineTo(f.x + c, f.y + s); ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  function drawKelp() {
    for (const k of kelp) {
      const f = (1 - k.z) * .5, x0 = k.x - mx * (30 + k.z * 18), n = 18, P = [];
      for (let j = 0; j <= n; j++) {
        const t = j / n;
        P.push([x0 + Math.sin(time * .8 + k.p + t * 3) * k.sw * t * t, k.y - t * k.h, k.w * (1 - t * .85) * (1 + .25 * Math.sin(t * 14 + k.p))]);
      }
      const g = ctx.createLinearGradient(0, k.y, 0, k.y - k.h); g.addColorStop(0, rgb([20, 80, 60], f)); g.addColorStop(1, rgb([90, 200, 120], f));
      ctx.fillStyle = g; ctx.beginPath();
      for (const q of P) ctx.lineTo(q[0] - q[2], q[1]);
      for (let j = n; j >= 0; j--) ctx.lineTo(P[j][0] + P[j][2], P[j][1]);
      ctx.fill();
    }
  }

  function drawAnemone() {
    const r = anem.r, y = anem.y, x0 = anem.x - mx * 48;
    const g = ctx.createRadialGradient(x0, y - r * .1, 0, x0, y, r); g.addColorStop(0, '#9a3f9f'); g.addColorStop(1, '#3a1450');
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x0, y, r * .55, r * .22, 0, Math.PI, TAU); ctx.fill();
    ctx.lineCap = 'round';
    for (let i = 0; i < 36; i++) {
      const t = i / 35, ang = -Math.PI / 2 + (t - .5) * 2.1, len = r * (.85 + .35 * Math.sin(i * 7.3)), sw = Math.sin(time * 1.3 + i * .6) * r * .2;
      const bx = x0 + (t - .5) * r * .9, ex = x0 + Math.cos(ang) * len * .8 + sw, ey = y + Math.sin(ang) * len;
      ctx.strokeStyle = i % 2 ? 'rgba(255,120,200,.9)' : 'rgba(210,90,255,.9)'; ctx.lineWidth = r * .07;
      ctx.beginPath(); ctx.moveTo(bx, y); ctx.quadraticCurveTo(x0 + Math.cos(ang) * len * .4 + sw * .3, y + Math.sin(ang) * len * .6, ex, ey); ctx.stroke();
      ctx.fillStyle = 'rgba(255,235,250,.95)'; ctx.beginPath(); ctx.arc(ex, ey, r * .04, 0, TAU); ctx.fill();
    }
  }

  function drawFish() {
    const ox = -mx * 48;
    for (const f of fishes) {
      const a = time * f.sp + f.ph;
      fish(f.cx + ox + Math.sin(a) * f.ax, f.cy + Math.sin(a * 1.7) * f.ay, f.s, Math.cos(a) >= 0 ? 1 : -1, f.cfg, f.ph, .1);
    }
  }

  function drawBubbles(dt) {
    ctx.lineWidth = 1;
    for (const b of bubbles) {
      if (!still) { b.y -= b.v * dt; b.x += Math.sin(time * 2 + b.p) * .3; if (b.y < -10) { b.y = H + 10; b.x = rand(0, W); } }
      ctx.strokeStyle = 'rgba(220,250,255,.5)'; ctx.fillStyle = 'rgba(200,240,255,.07)';
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.beginPath(); ctx.arc(b.x - b.r * .35, b.y - b.r * .35, b.r * .22, 0, TAU); ctx.fill();
    }
  }

  function drawSnow(dt) {                                        // drifting marine snow, glows more in the deep
    ctx.globalCompositeOperation = 'lighter';
    for (const s of snow) {
      if (!still) { s.y += s.v * dt; s.x += Math.sin(time * .3 + s.p) * 8 * dt; if (s.y > H) { s.y = -4; s.x = rand(0, W); } }
      ctx.fillStyle = `rgba(190,240,255,${s.a * (.4 + .6 * dep)})`; ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, TAU); ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  function lure() {                                              // something glowing lives in the cave...
    const sx = (v) => -30 - mx * 26 + v * (W + 60) / W, sy = (v) => -20 - my * 13 + v * (H + 40) / H;
    const cx = sx(cave.cx), cy = sy(cave.cy), rx = cave.rx, ry = cave.ry;
    const x = cx + Math.sin(time * .5) * rx * .2, y = cy - ry * .15 + Math.sin(time * .9) * ry * .08;
    ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = .55 + .45 * dep;
    const g = ctx.createRadialGradient(x, y, 0, x, y, U * .06);
    g.addColorStop(0, 'rgba(210,255,255,.95)'); g.addColorStop(.15, 'rgba(90,240,230,.5)'); g.addColorStop(1, 'rgba(40,200,220,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, U * .06, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(120,230,240,.25)'; ctx.lineWidth = 1.5; ctx.beginPath();
    ctx.moveTo(cx + rx * .45, cy + ry * .25); ctx.quadraticCurveTo(cx + rx * .5, cy - ry * .6, x, y); ctx.stroke();
    if (time % 7 > .18) {                                        // ...and it blinks
      ctx.fillStyle = 'rgba(255,225,90,.9)';
      for (const d of [-1, 1]) { ctx.beginPath(); ctx.arc(cx + rx * .5 + d * rx * .07, cy + ry * .3, 2.6, 0, TAU); ctx.fill(); }
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }

  /* ---------- setup ---------- */
  function build() {
    D = Math.min(devicePixelRatio || 1, 2); W = innerWidth; H = innerHeight; U = Math.min(W, H);
    cv.width = W * D; cv.height = H * D;
    far = paintFar(); mid = paintMid(); reef = paintReef();
    caus = document.createElement('canvas'); caus.width = Math.ceil(W / 9); caus.height = Math.ceil(H * .6 / 9);
    ccx = caus.getContext('2d'); cimg = ccx.createImageData(caus.width, caus.height);

    const L0 = clamp(W * .34, 240, 520);
    sharks = [
      { x: W * .2, by: H * .34, y: H * .34, len: L0, dir: 1, v: 34, fog: .2, ph: 0 },
      { x: W * .8, by: H * .5, y: H * .5, len: L0 * .5, dir: -1, v: 24, fog: .5, ph: 2 },
      { x: W * .5, by: H * .42, y: H * .42, len: L0 * .3, dir: 1, v: 16, fog: .72, ph: 4 }
    ];
    school = {
      ph: rand(0, 6),
      f: Array.from({ length: clamp(Math.round(W * H / 16000), 40, 110) }, () => {
        const a = rand(0, TAU), r = Math.sqrt(Math.random());
        return { ox: Math.cos(a) * r, oy: Math.sin(a) * r, x: W / 2, y: H / 2, a: 0, k: rand(.6, 1.5), p: rand(0, TAU), l: rand(.8, 1.4) };
      })
    };
    kelp = Array.from({ length: Math.round(W / 80) }, () => {
      const x = (Math.random() < .75 ? (Math.random() < .5 ? Math.random() * .3 : 1 - Math.random() * .3) : Math.random()) * W;
      return { x, y: sandY(x) + 6, h: rand(.3, .55) * H, w: rand(5, 10), p: rand(0, TAU), sw: rand(20, 45), z: Math.random() };
    });
    const ax = rand(.18, .34) * W;
    anem = { x: ax, y: sandY(ax) + 4, r: U * .07 };
    fishes = FISH.map((cfg) => ({ cfg, cx: rand(.15, .85) * W, cy: rand(.62, .82) * H, ax: rand(.1, .25) * W, ay: rand(.02, .06) * H, sp: rand(.12, .25), ph: rand(0, TAU), s: U * rand(.04, .06) }));
    for (let i = 0; i < 2; i++) fishes.push({ cfg: CLOWN, cx: anem.x, cy: anem.y - anem.r * .6, ax: anem.r * .9, ay: anem.r * .35, sp: .5 + i * .13, ph: i * 2.4, s: U * .035 });
    jellies = Array.from({ length: 4 }, () => ({ x: rand(.1, .9) * W, y: rand(.3, .6) * H, s: rand(.7, 1.2) * U * .07, c: pick([[120, 230, 255], [255, 120, 220], [255, 190, 110], [160, 150, 255]]), ph: rand(0, TAU), v: rand(.7, 1.1) }));
    bubbles = Array.from({ length: 38 }, () => ({ x: rand(0, W), y: rand(0, H), r: rand(1.5, 5), v: rand(25, 70), p: rand(0, TAU) }));
    snow = Array.from({ length: 140 }, () => ({ x: rand(0, W), y: rand(0, H), r: rand(.6, 1.6), v: rand(4, 14), a: rand(.15, .4), p: rand(0, TAU) }));
  }

  function frame(now) {
    const dt = Math.min(.05, (now - last) / 1000); last = now; time += dt;
    mx += (tx - mx) * .04; my += (ty - my) * .04; dep += (depT - dep) * .04;
    ctx.setTransform(D, 0, 0, D, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    water(); surface(); rays(); caustics();
    const put = (c, f) => ctx.drawImage(c, -30 - mx * f, -20 - my * f / 2, W + 60, H + 40);
    put(far, 10);
    for (let i = sharks.length - 1; i >= 0; i--) {               // far sharks first, so near ones overlap them
      const s = sharks[i];
      if (!still) {
        s.x += s.dir * s.v * dt; s.ph += dt * (3.2 + s.v / 12); s.y = s.by + Math.sin(time * .2 + i) * U * .02;
        if (s.dir > 0 && s.x > W + s.len) s.x = -s.len; else if (s.dir < 0 && s.x < -s.len) s.x = W + s.len;
      }
      shark(s);
    }
    put(mid, 26);
    drawSchool(still ? 0 : dt); drawKelp(); put(reef, 48); drawAnemone(); drawFish(); drawBubbles(dt);
    ctx.fillStyle = `rgba(1,8,20,${dep * .45})`; ctx.fillRect(0, 0, W, H);   // deeper = darker
    lure(); for (const j of jellies) jelly(j); drawSnow(dt);
    const vg = ctx.createRadialGradient(W / 2, H / 2, U * .4, W / 2, H / 2, Math.max(W, H) * .75);
    vg.addColorStop(0, 'rgba(0,5,14,0)'); vg.addColorStop(1, 'rgba(0,5,14,.55)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
    if (!still) requestAnimationFrame(frame);
  }

  const onScroll = () => { const m = document.documentElement.scrollHeight - innerHeight; depT = .22 + .78 * (m > 20 ? clamp(scrollY / m) : 0); };
  addEventListener('mousemove', (e) => { tx = e.clientX / W - .5; ty = e.clientY / H - .5; });
  addEventListener('scroll', () => { onScroll(); if (still) frame(performance.now()); }, { passive: true });
  let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { build(); onScroll(); if (still) frame(performance.now()); }, 200); });
  build(); onScroll(); requestAnimationFrame(frame);
})();