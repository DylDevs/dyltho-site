/* js/ocean.js - procedural deep-sea dive drawn on <canvas id="sea">.
   Scroll to dive: sunlit reef -> twilight -> midnight -> abyss -> shipwreck. Mouse = parallax. */
(() => {
  const cv = document.getElementById('sea'), ctx = cv.getContext('2d');
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const SCENE = document.body.dataset.scene || 'lagoon', isDive = SCENE === 'dive';   // each page picks its ocean: dive | lagoon | ruins | station
  const TAU = Math.PI * 2, FOG = [8, 70, 105];
  const rand = (a, b) => a + Math.random() * (b - a);
  const mix = (a, b, t) => a + (b - a) * t;
  const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
  const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const rgb = (c, f = 0, a = 1) => `rgba(${mix(c[0], FOG[0], f) | 0},${mix(c[1], FOG[1], f) | 0},${mix(c[2], FOG[2], f) | 0},${a})`;
  const glow = (x, y, r, c, a) => {                              // soft light blob (use with 'lighter')
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${c},${a})`); g.addColorStop(1, `rgba(${c},0)`);
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  };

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

  let W, H, D, U, WORLD, FH, WW, WC, cam = 0, camT = 0, lit = 1, dark = 0, prog = 0;
  let time = 0, mx = 0, my = 0, tx = 0, ty = 0, last = performance.now();
  let R = 1, scaleDown = 1, Q = 0, ft = 0, gf = 0, fno = 0, maxScroll = 1;   // render scale, quality level, frame timing
  let far, mid, reef, raysC, wallC, wallH, wallY0, floorC, wreckC, chestC, cave, caus, ccx, cimg, anem, sharks, school, lant, lant2;
  let fishes, jellies, bubbles, snow, kelp, deep, vents, sparks, flashes = [], flashIn = 1, props = {}, scn = null, snowCol = 'rgb(190,240,255)';

  const layer = (h = H) => {
    const c = document.createElement('canvas'); c.width = W * D; c.height = h * D;
    const x = c.getContext('2d'); x.scale(D, D); return [c, x];
  };
  const sandY = (i) => H * .93 - fbm(i / 150, 9, 3) * H * .07;
  const floorWY = (i) => WORLD - H * .17 - (fbm(i / 170 + 40, 3, 3) - .5) * H * .06;
  const wallX = (y) => {                                          // the reef drop-off: rock lies to the LEFT of this line
    const t = clamp((y - H * .9) / (H * 1.7));
    const x = W * (1.05 - .98 * Math.pow(t, .8)) + (fbm(y / 240 + 11, 2, 3) - .5) * W * .2 * (.25 + .75 * t)
      + Math.pow(Math.max(0, Math.sin(y / (H * .11))), 8) * W * .04;     // ledges
    return Math.max(W * .02, x);
  };
  const fadeBottom = (x, from) => {                               // melt a layer's hard bottom edge into the water
    x.save(); x.globalCompositeOperation = 'destination-out';
    const g = x.createLinearGradient(0, H * from, 0, H); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,1)');
    x.fillStyle = g; x.fillRect(0, H * from, W, H * (1 - from)); x.restore();
  };

  /* ================= HUD: depth gauge + scroll hint ================= */
  const KEYS = [[0, 0], [.16, 200], [.4, 1000], [.82, 3800], [1, 4100]];
  const meters = (p) => { for (let i = 1; i < KEYS.length; i++) if (p <= KEYS[i][0]) return mix(KEYS[i - 1][1], KEYS[i][1], (p - KEYS[i - 1][0]) / (KEYS[i][0] - KEYS[i - 1][0])); return 4100; };
  const zone = (p) => p < .16 ? 'Sunlight Zone' : p < .4 ? 'Twilight Zone' : p < .82 ? 'Midnight Zone' : 'Abyssal Floor';
  const hud = document.createElement('div'); hud.id = 'hud';
  hud.innerHTML = '<div class="hz"></div><div class="hm"></div><div class="hg"><i></i></div>';
  if (isDive) document.body.appendChild(hud);
  const hint = document.createElement('div'); hint.id = 'hint'; hint.textContent = 'Scroll to dive'; if (isDive) document.body.appendChild(hint);
  const hz = hud.querySelector('.hz'), hm = hud.querySelector('.hm'), hgi = hud.querySelector('i');
  let zNow = '', mNow = -1, hintNow = 1;
  const hdrEl = isDive ? document.querySelector('body > header') : null;   // the home-page title fades in step with the camera
  let hdrNow = '';
  function hudUpdate() {
    const m = Math.round(meters(prog) / 10) * 10, z = zone(prog);
    if (m !== mNow) { mNow = m; hm.textContent = m.toLocaleString('en-GB') + ' m'; hgi.style.transform = 'scaleY(' + prog.toFixed(3) + ')'; }
    if (z !== zNow) {
      if (zNow) { hz.classList.remove('flash'); void hz.offsetWidth; hz.classList.add('flash'); }   // the gauge label lights up in a new zone
      zNow = z; hz.textContent = z;
    }
    const ho = cam > H * .15 ? 0 : 1;
    if (ho !== hintNow) { hintNow = ho; hint.style.opacity = ho; }
  }

  /* ================= static layers, painted once ================= */
  function paintFar(x) {
    const g = x.createLinearGradient(0, H * .45, 0, H);
    g.addColorStop(0, 'rgba(30,130,160,0)'); g.addColorStop(.5, 'rgba(24,105,140,.5)'); g.addColorStop(1, 'rgba(14,70,105,.95)');
    x.fillStyle = g; x.beginPath(); x.moveTo(0, H);
    for (let i = 0; i <= W; i += 8) x.lineTo(i, H * .8 - fbm(i / 320 + 1, 2, 4) * H * .42);
    x.lineTo(W, H); x.fill();
  }

  function paintMid() {
    const [c, x] = layer();
    const cx = W * rand(.6, .8), cy = H * .72, rx = Math.max(90, U * .17), ry = rx * .62;
    const topAt = (i) => H * .84 - fbm(i / 230 + 7, 5, 5) * H * .5 - H * .3 * Math.exp(-Math.pow((i - cx) / (W * .2), 2));
    const g = x.createLinearGradient(0, H * .3, 0, H); g.addColorStop(0, '#0f4a63'); g.addColorStop(1, '#03182a');
    x.fillStyle = g; x.beginPath(); x.moveTo(0, H);
    for (let i = 0; i <= W; i += 6) x.lineTo(i, topAt(i));
    x.lineTo(W, H); x.fill();
    x.globalCompositeOperation = 'source-atop';
    for (let k = 0; k < 220; k++) {
      x.fillStyle = Math.random() < .5 ? 'rgba(0,12,24,.18)' : 'rgba(110,200,220,.05)';
      const w = rand(20, 120); x.beginPath(); x.ellipse(rand(0, W), rand(H * .3, H), w, w * rand(.1, .3), rand(-.3, .3), 0, TAU); x.fill();
    }
    x.globalCompositeOperation = 'source-over';
    x.strokeStyle = 'rgba(120,230,240,.18)'; x.lineWidth = 2; x.beginPath();
    for (let i = 0; i <= W; i += 6) x.lineTo(i, topAt(i));
    x.stroke();
    const hole = () => {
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
    x.globalCompositeOperation = 'destination-over'; paintFar(x); x.globalCompositeOperation = 'source-over';   // distant hills live in this layer too: one less full-screen draw
    fadeBottom(x, .86);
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
  function rock(x, cx, by, r, c1 = '#2c6470', c2 = '#06222f') {
    const g = x.createLinearGradient(0, by - r, 0, by); g.addColorStop(0, c1); g.addColorStop(1, c2);
    x.fillStyle = g; x.beginPath();
    for (let a = Math.PI; a <= TAU + .01; a += .2) { const rr = r * (.8 + .35 * vnoise(a * 2 + cx, 3)); x.lineTo(cx + Math.cos(a) * rr * 1.4, by + Math.sin(a) * rr * .8); }
    x.closePath(); x.fill();
  }

  function paintReef(o = {}) {
    const cliff = o.cliff !== false, [c, x] = layer(), sg = x.createLinearGradient(0, H * .86, 0, H);
    sg.addColorStop(0, o.sand ? o.sand[0] : '#3d8a8c'); sg.addColorStop(1, o.sand ? o.sand[1] : 'rgb(22,78,96)');   // dive: ends in the colour the cliff wall starts with
    const body = () => {                                           // sand shelf (on the dive page its right side follows the drop-off)
      x.beginPath(); x.moveTo(0, H);
      for (let i = 0; i <= W; i += 8) x.lineTo(i, sandY(i));
      if (cliff) { for (let y = sandY(W); y <= H; y += 6) x.lineTo(wallX(y), y); x.lineTo(wallX(H), H); } else x.lineTo(W, H);
      x.closePath();
    };
    x.fillStyle = sg; body(); x.fill();
    x.save(); body(); x.clip();
    x.strokeStyle = 'rgba(200,255,255,.07)'; x.lineWidth = 2;
    for (let j = 0; j < 10; j++) {
      x.beginPath();
      for (let i = 0; i <= W; i += 10) x.lineTo(i, sandY(i) + 10 + j * (H * .07 / 10) + Math.sin(i * .03 + j) * 3);
      x.stroke();
    }
    x.restore();
    const cols = [[255, 110, 130], [255, 150, 70], [190, 100, 255], [255, 210, 90], [70, 225, 200], [255, 90, 190]];
    const items = Array.from({ length: Math.round(W / (o.dens || 70)) }, () => ({ x: rand(-.02, 1.02) * W, s: rand(.6, 1.4), t: Math.random(), c: pick(cols), z: Math.random() })).sort((a, b) => a.z - b.z);
    for (const it of items) {
      const by = sandY(it.x) + 8, f = (1 - it.z) * .35, s = it.s * U * (.045 + it.z * .04);
      if (it.t < .38) { x.shadowColor = rgb(it.c, f); x.shadowBlur = 10; branch(x, it.x, by, s * 1.1, -Math.PI / 2 + rand(-.4, .4), s * .22, rgb(it.c, f), 4); x.shadowBlur = 0; }
      else if (it.t < .62) dome(x, it.x, by + 4, s * 1.1, it.c, f);
      else if (it.t < .8) tubes(x, it.x, by + 4, s, it.c, f);
      else fan(x, it.x, by, s * 1.5, it.c, f);
    }
    rock(x, W * .04, H * .98, U * .12); rock(x, W * .8, H * 1.0, U * .1); rock(x, W * .5, H * 1.01, U * .09);
    if (cliff) fadeBottom(x, .955);
    return c;
  }

  /* ---- the drop-off: the reef sits on a cliff that tapers away into the blue as you sink ---- */
  function paintWall() {
    const y0 = H * .95, hh = H * 2.4, sc = Math.min(D, 1);
    wallY0 = y0; wallH = hh;
    const c = document.createElement('canvas'); c.width = W * sc; c.height = hh * sc;
    const x = c.getContext('2d'); x.scale(sc, sc); x.translate(0, -y0);        // paint in the same coordinates as the reef layer
    const body = () => {
      x.beginPath(); x.moveTo(0, y0);
      for (let y = y0; y <= y0 + hh; y += 6) x.lineTo(wallX(y), y);
      x.lineTo(0, y0 + hh); x.closePath();
    };
    const g = x.createLinearGradient(0, H, 0, H + hh * .8);
    g.addColorStop(0, 'rgb(22,78,96)'); g.addColorStop(.4, 'rgb(10,44,62)'); g.addColorStop(1, 'rgb(3,15,26)');
    x.fillStyle = g; body(); x.fill();
    x.save(); body(); x.clip();
    for (let j = 0; j < 70; j++) {                                              // rock strata
      const yy = y0 + j * (hh / 70);
      x.strokeStyle = j % 2 ? 'rgba(0,10,20,.16)' : 'rgba(120,200,215,.05)'; x.lineWidth = rand(1, 3); x.beginPath();
      for (let i = 0; i <= W; i += 12) x.lineTo(i, yy + Math.sin(i * .01 + j) * 6 + (fbm(i / 90, j) - .5) * 16);
      x.stroke();
    }
    for (let k = 0; k < 300; k++) {                                             // mottling
      x.fillStyle = Math.random() < .55 ? 'rgba(0,10,20,.16)' : 'rgba(110,200,220,.05)';
      const w = rand(18, 110); x.beginPath(); x.ellipse(rand(0, W), rand(y0, y0 + hh), w, w * rand(.12, .35), rand(-.3, .3), 0, TAU); x.fill();
    }
    x.strokeStyle = 'rgba(0,6,14,.5)'; x.lineCap = 'round';
    for (let k = 0; k < 16; k++) {                                              // crevices
      let cx = rand(0, W * .7), cy = rand(y0, y0 + hh * .8);
      x.lineWidth = rand(2, 4); x.beginPath(); x.moveTo(cx, cy);
      for (let q = 0; q < 8; q++) { cx += rand(-8, 8); cy += rand(10, 26); x.lineTo(cx, cy); }
      x.stroke();
    }
    x.restore();
    const cols = [[255, 110, 130], [255, 150, 70], [190, 100, 255], [255, 210, 90], [70, 225, 200], [255, 90, 190]];
    for (let y = y0 + 10; y < y0 + hh * .45; y += rand(20, 40)) {               // reef life clinging to the cliff, thinning out with depth
      const t = (y - y0) / (hh * .45), f = .2 + t * .7, px = wallX(y), col = pick(cols), s = U * rand(.025, .045) * (1 - t * .5);
      if (Math.random() < .3) { x.save(); x.translate(px, y); x.rotate(Math.PI / 2); fan(x, 0, 0, s * 1.8, col, f); x.restore(); }
      else { x.shadowColor = rgb(col, f); x.shadowBlur = 8; branch(x, px, y, s, rand(-.7, .5), s * .2, rgb(col, f), 3); x.shadowBlur = 0; }
    }
    x.lineWidth = 2;
    for (let y = y0; y < y0 + hh; y += 8) {                                     // rim light along the cliff edge
      x.strokeStyle = `rgba(120,230,240,${.22 * (1 - (y - y0) / hh)})`;
      x.beginPath(); x.moveTo(wallX(y), y); x.lineTo(wallX(y + 8), y + 8); x.stroke();
    }
    x.globalCompositeOperation = 'destination-out';                             // the wall dissolves into the dark at its lower end
    const fg = x.createLinearGradient(0, y0 + hh * .62, 0, y0 + hh); fg.addColorStop(0, 'rgba(0,0,0,0)'); fg.addColorStop(1, 'rgba(0,0,0,1)');
    x.fillStyle = fg; x.fillRect(-10, y0 + hh * .62, W + 20, hh * .38);
    return c;
  }

  /* ---- the seabed: silt, rocks, bones and an old anchor ---- */
  function bones(x, cx, cy, s) {
    x.strokeStyle = 'rgba(200,215,205,.45)'; x.lineWidth = 1.4; x.lineCap = 'round';
    x.beginPath(); x.moveTo(cx - s, cy); x.lineTo(cx + s * .7, cy); x.stroke();
    for (let i = 0; i < 8; i++) { const px = cx - s * .6 + i * s * .17, h = s * .22 * (1 - Math.abs(i - 3) / 6); x.beginPath(); x.moveTo(px, cy - h); x.quadraticCurveTo(px + 3, cy, px, cy + h); x.stroke(); }
    x.beginPath(); x.ellipse(cx + s * .85, cy, s * .2, s * .14, 0, 0, TAU); x.stroke();
    x.beginPath(); x.moveTo(cx - s, cy); x.lineTo(cx - s * 1.25, cy - s * .2); x.moveTo(cx - s, cy); x.lineTo(cx - s * 1.25, cy + s * .2); x.stroke();
  }
  function anchor(x, cx, cy, s) {
    x.save(); x.translate(cx, cy); x.rotate(-.35); x.strokeStyle = '#46535e'; x.fillStyle = '#46535e'; x.lineCap = 'round'; x.lineWidth = s * .07;
    x.beginPath(); x.arc(0, -s * .55, s * .09, 0, TAU); x.stroke();
    x.beginPath(); x.moveTo(0, -s * .46); x.lineTo(0, s * .5); x.stroke();
    x.beginPath(); x.moveTo(-s * .3, -s * .32); x.lineTo(s * .3, -s * .32); x.stroke();
    x.beginPath(); x.arc(0, s * .18, s * .34, .15 * Math.PI, .85 * Math.PI); x.stroke();
    for (const d of [-1, 1]) { x.beginPath(); x.moveTo(d * s * .3, s * .334); x.lineTo(d * s * .43, s * .2); x.lineTo(d * s * .2, s * .27); x.fill(); }
    x.restore();
  }
  function paintFloor() {
    const [c, x] = layer(FH), top = (i) => floorWY(i) - (WORLD - FH);
    const g = x.createLinearGradient(0, FH * .4, 0, FH); g.addColorStop(0, '#22363a'); g.addColorStop(1, '#05090c');
    x.fillStyle = g; x.beginPath(); x.moveTo(0, FH);
    for (let i = 0; i <= W; i += 8) x.lineTo(i, top(i));
    x.lineTo(W, FH); x.fill();
    x.strokeStyle = 'rgba(150,200,205,.06)'; x.lineWidth = 2;
    for (let j = 0; j < 6; j++) { x.beginPath(); for (let i = 0; i <= W; i += 10) x.lineTo(i, top(i) + 12 + j * 14 + Math.sin(i * .03 + j) * 3); x.stroke(); }
    for (let k = 0; k < 160; k++) {
      const px = rand(0, W); x.fillStyle = `rgba(${rand(60, 110) | 0},${rand(80, 120) | 0},${rand(80, 120) | 0},${rand(.2, .5)})`;
      x.beginPath(); x.ellipse(px, top(px) + rand(4, FH * .25), rand(1.5, 5), rand(1, 2.5), 0, 0, TAU); x.fill();
    }
    for (const fx of [.02, .22, .5, .8, .98]) rock(x, W * fx, top(W * fx) + 14, U * rand(.05, .09), '#1b2c33', '#04090d');
    bones(x, W * .88, top(W * .88) + 12, U * .05); bones(x, W * .2, top(W * .2) + 14, U * .04);
    anchor(x, W * .38, top(W * .38) - U * .05, U * .14);
    return c;
  }

  /* ---- the sunken galleon ---- */
  function paintWreck(S) {
    const c = document.createElement('canvas'); c.width = S * D; c.height = S * .72 * D;
    const x = c.getContext('2d'); x.scale(D, D);
    const hull = () => {
      x.beginPath(); x.moveTo(.04 * S, .4 * S); x.lineTo(.64 * S, .4 * S); x.lineTo(.64 * S, .27 * S); x.lineTo(.96 * S, .22 * S); x.lineTo(.96 * S, .5 * S);
      x.bezierCurveTo(.92 * S, .58 * S, .84 * S, .6 * S, .7 * S, .6 * S); x.lineTo(.34 * S, .6 * S);
      x.bezierCurveTo(.16 * S, .58 * S, .06 * S, .48 * S, .04 * S, .4 * S); x.closePath();
    };
    x.strokeStyle = '#2a2420'; x.lineCap = 'round';
    x.lineWidth = S * .013; x.beginPath(); x.moveTo(.3 * S, .41 * S); x.lineTo(.3 * S, .03 * S); x.stroke();                       // main mast
    x.beginPath(); x.moveTo(.5 * S, .41 * S); x.lineTo(.5 * S, .17 * S); x.lineTo(.53 * S, .13 * S); x.stroke();                  // snapped mast
    x.beginPath(); x.moveTo(.1 * S, .4 * S); x.lineTo(0, .33 * S); x.stroke();                                                    // bowsprit
    x.lineWidth = S * .008;
    for (const q of [[.08, .17, .43], [.2, .15, .45]]) { x.beginPath(); x.moveTo(q[1] * S, q[0] * S); x.lineTo(q[2] * S, q[0] * S); x.stroke(); }   // yards
    x.fillStyle = 'rgba(160,150,125,.5)';
    for (const q of [[.08, .18, .42, .1], [.2, .16, .44, .14]]) {                                                                 // tattered sails
      x.beginPath(); x.moveTo(q[1] * S, q[0] * S); x.lineTo(q[2] * S, q[0] * S);
      for (let i = 0; i <= 8; i++) x.lineTo((q[2] - (q[2] - q[1]) * i / 8) * S, (q[0] + q[3] * (.7 + .3 * Math.random())) * S);
      x.closePath(); x.fill();
    }
    x.strokeStyle = 'rgba(120,108,90,.6)'; x.lineWidth = 1;
    for (const q of [[.3, .03, .05, .36], [.3, .03, .62, .27], [.3, .03, .5, .17]]) { x.beginPath(); x.moveTo(q[0] * S, q[1] * S); x.lineTo(q[2] * S, q[3] * S); x.stroke(); }   // rigging
    const wg = x.createLinearGradient(0, .22 * S, 0, .6 * S); wg.addColorStop(0, '#4a3b2c'); wg.addColorStop(1, '#14120f');
    x.fillStyle = wg; hull(); x.fill();
    x.save(); hull(); x.clip();
    x.strokeStyle = 'rgba(0,0,0,.4)'; x.lineWidth = 1.2;
    for (let yy = .43; yy < .6; yy += .028) { x.beginPath(); x.moveTo(0, yy * S); x.lineTo(S, (yy + .015) * S); x.stroke(); }  // planks
    x.fillStyle = '#02070b';
    for (let i = 0; i < 6; i++) x.fillRect((.17 + i * .075) * S, .46 * S, .03 * S, .028 * S);                                    // gun ports
    for (let i = 0; i < 3; i++) { x.fillStyle = '#071017'; x.fillRect((.74 + i * .07) * S, .3 * S, .045 * S, .06 * S); x.fillStyle = 'rgba(255,200,90,.3)'; x.fillRect((.74 + i * .07) * S, .3 * S, .02 * S, .03 * S); }
    x.globalCompositeOperation = 'destination-out'; x.beginPath();                                                                // storm damage
    [[.4, .43], [.43, .48], [.41, .53], [.46, .56], [.5, .5], [.48, .44], [.45, .46]].forEach((q, i) => x[i ? 'lineTo' : 'moveTo'](q[0] * S, q[1] * S));
    x.closePath(); x.fill();
    x.globalCompositeOperation = 'source-atop';
    for (let k = 0; k < 90; k++) { x.fillStyle = Math.random() < .6 ? 'rgba(40,110,90,.16)' : 'rgba(0,0,0,.22)'; x.beginPath(); x.ellipse(rand(0, S), rand(.22, .6) * S, rand(4, 26), rand(2, 8), 0, 0, TAU); x.fill(); }
    x.globalCompositeOperation = 'source-over'; x.restore();
    x.strokeStyle = 'rgba(110,210,225,.3)'; x.lineWidth = 2; x.beginPath();
    x.moveTo(.04 * S, .4 * S); x.lineTo(.64 * S, .4 * S); x.lineTo(.64 * S, .27 * S); x.lineTo(.96 * S, .22 * S); x.stroke();
    return c;
  }

  /* ---- the treasure chest ---- */
  function coin(x, cx, cy, r) {
    const k = Math.random(), g = x.createLinearGradient(cx - r, cy, cx + r, cy);
    g.addColorStop(0, `rgb(${200 + k * 30 | 0},${150 + k * 40 | 0},30)`); g.addColorStop(.5, `rgb(255,${210 + k * 25 | 0},${80 + k * 40 | 0})`); g.addColorStop(1, `rgb(${170 + k * 30 | 0},120,20)`);
    x.fillStyle = g; x.strokeStyle = 'rgba(110,70,5,.7)'; x.lineWidth = .8;
    x.beginPath(); x.ellipse(cx, cy, r, r * .45, 0, 0, TAU); x.fill(); x.stroke();
  }
  function paintChest(Wc) {
    const cw = Wc * 2.6, chh = Wc * 1.5, c = document.createElement('canvas'); c.width = cw * D; c.height = chh * D;
    const x = c.getContext('2d'); x.scale(D, D);
    const cx = cw * .58, base = chh - 6, bx = cx - Wc * .5, top = base - Wc * .45;
    for (let i = 0; i < 46; i++) coin(x, cx - Wc * (.5 + Math.random() * .75), base - rand(0, Wc * .1), Wc * rand(.035, .05));   // spilled coins
    x.fillStyle = '#3b230f'; x.fillRect(bx, top - Wc * .5, Wc, Wc * .48);                                                         // open lid
    x.strokeStyle = '#d9a93a'; x.lineWidth = 3; x.strokeRect(bx + 1.5, top - Wc * .5 + 1.5, Wc - 3, Wc * .48 - 3);
    x.fillStyle = '#262a33'; for (const d of [.18, .76]) x.fillRect(bx + Wc * d, top - Wc * .5, Wc * .07, Wc * .48);
    const wg = x.createLinearGradient(0, top, 0, base); wg.addColorStop(0, '#7b4a20'); wg.addColorStop(1, '#33200f');
    x.fillStyle = wg; x.fillRect(bx, top, Wc, Wc * .45);                                                                           // chest body
    x.strokeStyle = 'rgba(0,0,0,.35)'; x.lineWidth = 1;
    for (let i = 1; i < 4; i++) { x.beginPath(); x.moveTo(bx, top + i * Wc * .11); x.lineTo(bx + Wc, top + i * Wc * .11); x.stroke(); }
    x.fillStyle = '#262a33'; for (const d of [.18, .76]) x.fillRect(bx + Wc * d, top, Wc * .07, Wc * .45);
    x.fillStyle = '#e0b13a'; x.fillRect(cx - Wc * .06, top - 2, Wc * .12, Wc * .16);
    x.fillStyle = '#1a1208'; x.beginPath(); x.arc(cx, top + Wc * .06, Wc * .018, 0, TAU); x.fill();
    const mg = x.createRadialGradient(cx, top - Wc * .05, 0, cx, top, Wc * .55); mg.addColorStop(0, '#ffe18a'); mg.addColorStop(1, '#a6741b');
    x.fillStyle = mg; x.beginPath(); x.ellipse(cx, top, Wc * .5, Wc * .17, 0, Math.PI, TAU); x.fill();                             // gold mound
    const cs = [];
    for (let i = 0; i < 130; i++) { const a = Math.random(), hh = Math.sin(a * Math.PI) * Wc * .19; cs.push([cx + (a - .5) * Wc * .95, top - rand(0, hh) + rand(-2, 4)]); }
    cs.sort((p, q) => p[1] - q[1]);
    for (const p of cs) coin(x, p[0], p[1], Wc * rand(.035, .05));
    for (const col of ['#ff4466', '#3cf0a0', '#5aa0ff', '#ff4466', '#c46bff', '#3cf0a0', '#5aa0ff', '#ffd23c']) {                  // gems
      const gx = cx + rand(-.35, .35) * Wc, gy = top - rand(0, Wc * .14), r = Wc * rand(.025, .04);
      x.fillStyle = col; x.beginPath(); x.moveTo(gx, gy - r); x.lineTo(gx + r, gy); x.lineTo(gx, gy + r); x.lineTo(gx - r, gy); x.closePath(); x.fill();
      x.fillStyle = 'rgba(255,255,255,.7)'; x.beginPath(); x.moveTo(gx, gy - r); x.lineTo(gx + r * .4, gy - r * .2); x.lineTo(gx - r * .3, gy - r * .2); x.closePath(); x.fill();
    }
    x.save(); x.translate(cx + Wc * .12, top - Wc * .15); x.rotate(-.2);                                                           // crown
    const w = Wc * .13, h = Wc * .13, cg = x.createLinearGradient(0, -h, 0, 0); cg.addColorStop(0, '#ffe58a'); cg.addColorStop(1, '#b8841c');
    x.fillStyle = cg; x.strokeStyle = '#7a520e'; x.lineWidth = 1;
    x.beginPath(); x.moveTo(-w, 0); x.lineTo(-w, -h * .6); x.lineTo(-w * .5, -h * .2); x.lineTo(0, -h); x.lineTo(w * .5, -h * .2); x.lineTo(w, -h * .6); x.lineTo(w, 0); x.closePath(); x.fill(); x.stroke();
    x.fillStyle = '#ff3355'; x.beginPath(); x.arc(0, -h * .3, w * .16, 0, TAU); x.fill();
    x.restore();
    return c;
  }

  /* ================= creatures ================= */
  function shark(s) {
    const L = s.len, N = 24, sp = [], top = [], bot = [], f = s.fog;
    for (let i = 0; i <= N; i++) {
      const t = i / N, h = L * .1 * Math.pow(Math.sin(Math.PI * Math.pow(t, .6)), .9) * (1 - .5 * t) + L * .014 * t;
      const xo = L * (.5 - t), yo = Math.sin(s.ph - t * 3.4) * L * .05 * t * t;
      sp.push([xo, yo]); top.push([xo, yo - h * .9]); bot.push([xo, yo + h]);
    }
    ctx.save(); ctx.translate(s.x, s.y); ctx.scale(s.dir, 1); ctx.lineJoin = 'round';
    const g = ctx.createLinearGradient(0, -L * .1, 0, L * .1);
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
    fin([A, [A[0] - L * .015, A[1] - L * .09], [A[0] - L * .045, A[1] - L * .15], [A[0] - L * .033, B[1] - L * .05], B]);
    fin([P, [P[0] - L * .03, P[1] + L * .09], [P[0] - L * .14, P[1] + L * .16], [P[0] - L * .07, P[1] + L * .04], [P[0] - L * .09, P[1] - L * .005]]);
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
    { top: [40, 110, 255], bot: [10, 40, 160], tail: [255, 210, 40], st: [] },
    { top: [255, 215, 60], bot: [255, 170, 20], tail: [255, 190, 30], st: [] },
    { top: [250, 235, 120], bot: [255, 255, 230], tail: [255, 255, 200], st: [[.18, .09, [15, 15, 40]], [-.2, .1, [60, 120, 255]]] },
    { top: [40, 200, 190], bot: [220, 90, 170], tail: [60, 160, 200], st: [] },
    { top: [200, 60, 255], bot: [100, 20, 200], tail: [255, 100, 200], st: [[-.1, .07, [255, 230, 80]]] }
  ];
  const WHITE = [250, 250, 250];
  const CLOWN = { top: [255, 130, 30], bot: [235, 80, 10], tail: [255, 120, 30], st: [[.12, .1, WHITE], [-.14, .08, WHITE], [-.34, .06, WHITE]] };
  const GOLD = { top: [255, 215, 80], bot: [220, 150, 30], tail: [255, 200, 60], st: [] };

  function fish(x, y, s, dir, c, ph, f) {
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
    const pu = Math.sin(time * 1.6 * j.v + j.ph), r = j.s * (1 + .1 * pu), al = .3 + .7 * dark;
    const x = j.x + Math.sin(time * .11 + j.ph) * W * .06, y = j.y + Math.sin(time * .15 * j.v + j.ph) * H * .16;
    const cr = j.c[0], cg = j.c[1], cb = j.c[2];
    ctx.save(); ctx.translate(x, y); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
    const nt = Q ? 5 : 9;
    for (let i = 0; i < nt; i++) {
      const sx = (i / (nt - 1) - .5) * r * 1.6, ln = i % 3 ? .26 : .36;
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

  /* ---- twilight / midnight / abyss creatures (drawn in world coordinates) ---- */
  function drawSub(dt) {
    const e = deep.sub, S = e.s;
    if (!still) {
      e.x += e.dir * e.v * dt;
      if (e.dir > 0 && e.x > W + S) e.x = -S; else if (e.dir < 0 && e.x < -S) e.x = W + S;
      if ((e.bt -= dt) <= 0) { e.bt = .07; e.b.push({ x: e.x - e.dir * S * .56, y: e.y + rand(-5, 5), r: rand(1.5, 4), l: 0 }); }
      for (const q of e.b) { q.l += dt; q.x -= e.dir * 16 * dt; q.y -= 24 * dt; }
      e.b = e.b.filter((q) => q.l < 3);
    }
    ctx.strokeStyle = 'rgba(200,240,255,.5)'; ctx.lineWidth = 1;
    for (const q of e.b) { ctx.globalAlpha = (1 - q.l / 3) * .8; ctx.beginPath(); ctx.arc(q.x, q.y, q.r, 0, TAU); ctx.stroke(); }
    ctx.globalAlpha = 1;
    ctx.save(); ctx.translate(e.x, e.y + Math.sin(time * .5) * 6); ctx.rotate(Math.sin(time * .35) * .03 * e.dir); ctx.scale(e.dir, 1);
    ctx.save(); ctx.translate(S * .47, S * .03); ctx.rotate(.14 + Math.sin(time * .6) * .16);            // sweeping searchlight
    const bl = S * 3, bg = ctx.createLinearGradient(0, 0, bl, 0); bg.addColorStop(0, 'rgba(255,244,200,.55)'); bg.addColorStop(1, 'rgba(255,244,200,0)');
    ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = bg; ctx.beginPath();
    ctx.moveTo(0, -S * .025); ctx.lineTo(bl, -S * .42); ctx.lineTo(bl, S * .42); ctx.lineTo(0, S * .025); ctx.closePath(); ctx.fill();
    ctx.restore(); ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#6e5516'; ctx.beginPath();                                                           // tail fins
    ctx.moveTo(-S * .38, -S * .02); ctx.lineTo(-S * .56, -S * .22); ctx.lineTo(-S * .5, 0); ctx.lineTo(-S * .56, S * .2); ctx.lineTo(-S * .38, S * .04); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#9c7a1c'; ctx.beginPath();                                                           // conning tower
    ctx.moveTo(-S * .13, -S * .13); ctx.lineTo(-S * .1, -S * .27); ctx.quadraticCurveTo(-S * .03, -S * .31, S * .05, -S * .27); ctx.lineTo(S * .09, -S * .13); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#5b4812'; ctx.fillRect(-S * .02, -S * .38, S * .012, S * .12); ctx.fillRect(-S * .02, -S * .38, S * .05, S * .012);
    const hg = ctx.createLinearGradient(0, -S * .18, 0, S * .18); hg.addColorStop(0, '#e0b93f'); hg.addColorStop(.5, '#a98322'); hg.addColorStop(1, '#4a3a12');
    ctx.fillStyle = hg; ctx.beginPath(); ctx.ellipse(0, 0, S * .5, S * .17, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(255,240,190,.35)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(0, 0, S * .48, S * .155, 0, Math.PI * 1.12, Math.PI * 1.88); ctx.stroke();
    ctx.fillStyle = '#b3342a'; ctx.fillRect(-S * .3, S * .05, S * .6, S * .02);
    for (let i = 0; i < 5; i++) {                                                                         // lit portholes
      const px = -S * .26 + i * S * .13, py = -S * .01;
      ctx.fillStyle = '#3a2d0c'; ctx.beginPath(); ctx.arc(px, py, S * .035, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(255,214,120,.95)'; ctx.beginPath(); ctx.arc(px, py, S * .026, 0, TAU); ctx.fill();
    }
    ctx.fillStyle = 'rgba(200,190,150,.55)'; ctx.beginPath(); ctx.ellipse(-S * .52, 0, S * .012, S * .12 * Math.abs(Math.sin(time * 14)) + 2, 0, 0, TAU); ctx.fill();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 5; i++) glow(-S * .26 + i * S * .13, -S * .01, S * .1, '255,200,100', .22);
    glow(S * .5, S * .03, S * .12, '255,245,200', .8);
    ctx.globalCompositeOperation = 'source-over'; ctx.restore();
  }

  function drawSquid(dt) {
    const e = deep.squid, L = e.len;
    if (!still) {
      e.ph += dt * 1.8; e.x += e.dir * e.v * dt * (1 + .8 * Math.max(0, Math.sin(e.ph)) + 3 * e.boost);
      if (e.dir < 0 && e.x < -L) e.x = W + L; else if (e.dir > 0 && e.x > W + L) e.x = -L;
      if ((e.inkT -= dt) <= 0) {                                      // startled: a cloud of glowing ink and a jet away
        e.inkT = rand(6, 10); e.boost = 1;
        for (let i = 0; i < 26; i++) e.ink.push({ x: e.x - e.dir * L * .05, y: e.y, vx: -e.dir * rand(10, 90) + rand(-20, 20), vy: rand(-45, 45), r: rand(8, 20), l: 0 });
      }
      for (const q of e.ink) { q.l += dt; q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= .985; q.vy *= .985; q.r += 12 * dt; }
      e.ink = e.ink.filter((q) => q.l < 4); e.boost = Math.max(0, e.boost - dt * .5);
    }
    ctx.globalCompositeOperation = 'lighter';
    for (const q of e.ink) glow(q.x, q.y, q.r, '110,220,255', .32 * (1 - q.l / 4));
    ctx.globalCompositeOperation = 'source-over';
    ctx.save(); ctx.translate(e.x, e.y + Math.sin(time * .3) * 10); ctx.scale(e.dir, 1); ctx.lineCap = 'round';
    for (let i = 0; i < 10; i++) {                                                                        // 8 arms + 2 long tentacles
      const lg = i > 7, len = lg ? .72 : .44, sp = (i - 4.5) * L * .016;
      let ex = 0, ey = 0;
      ctx.strokeStyle = lg ? 'rgba(130,34,58,.85)' : 'rgba(120,30,52,.92)'; ctx.lineWidth = lg ? L * .008 : L * .014;
      ctx.beginPath(); ctx.moveTo(-L * .04, sp * .4);
      for (let k = 1; k <= 16; k++) { const t = k / 16; ex = -L * .04 - t * L * len; ey = sp * (1 + t * 1.5) + Math.sin(e.ph * 1.3 - t * 5 + i) * L * .035 * t; ctx.lineTo(ex, ey); }
      ctx.stroke();
      if (lg) { ctx.fillStyle = 'rgba(140,40,64,.9)'; ctx.beginPath(); ctx.ellipse(ex, ey, L * .022, L * .01, 0, 0, TAU); ctx.fill(); }
    }
    const tp = [], bt = [];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14, xx = L * .02 + t * L * .44, h = L * .075 * Math.pow(Math.sin(Math.PI * (.12 + .78 * t)), .8) * (1 - .35 * t);
      tp.push([xx, -h]); bt.push([xx, h]);
    }
    const g = ctx.createLinearGradient(0, -L * .08, 0, L * .08); g.addColorStop(0, '#5a1828'); g.addColorStop(1, '#a2455a');
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(L * .02, 0);
    for (const q of tp) ctx.lineTo(q[0], q[1]);
    for (let i = 14; i >= 0; i--) ctx.lineTo(bt[i][0], bt[i][1]);
    ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(L * .34, 0); ctx.lineTo(L * .46, -L * .1); ctx.lineTo(L * .51, 0); ctx.lineTo(L * .46, L * .1); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.ellipse(0, 0, L * .06, L * .05, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(255,120,150,.22)'; ctx.lineWidth = 1.5; ctx.beginPath();
    for (const q of tp) ctx.lineTo(q[0], q[1]);
    ctx.stroke();
    ctx.fillStyle = '#07040a'; ctx.beginPath(); ctx.arc(L * .025, -L * .008, L * .04, 0, TAU); ctx.fill();
    ctx.globalCompositeOperation = 'lighter'; glow(L * .03, -L * .008, L * .06, '130,225,255', .75);
    ctx.fillStyle = 'rgba(210,250,255,.95)'; ctx.beginPath(); ctx.arc(L * .035, -L * .016, L * .012, 0, TAU); ctx.fill();
    for (let i = 0; i < 7; i++) glow(L * (.12 + i * .05), L * (i % 2 ? .02 : -.03), L * .02, '255,120,170', .35 + .3 * Math.sin(time * 2 + i));
    ctx.globalCompositeOperation = 'source-over'; ctx.restore();
  }

  function drawSiph() {
    const e = deep.siph, n = Q ? 40 : 64, px = (t) => e.x + Math.sin(time * .5 + t * 6 + e.ph) * W * .035;
    ctx.globalCompositeOperation = 'lighter'; ctx.lineWidth = 1.2; ctx.strokeStyle = 'rgba(160,230,255,.22)'; ctx.beginPath();
    for (let i = 0; i < n; i++) { const t = i / n; ctx.lineTo(px(t), e.y - e.h / 2 + t * e.h); }
    ctx.stroke();
    for (let i = 0; i < n; i++) {
      const t = i / n, pu = .5 + .5 * Math.sin(time * 2.2 - t * 14);
      glow(px(t), e.y - e.h / 2 + t * e.h, 4 + 8 * (1 - t * .6) * pu, i % 2 ? '120,240,255' : '255,130,210', .15 + .5 * pu);
    }
    glow(px(0), e.y - e.h / 2 - 6, 22, '255,170,230', .8);
    ctx.globalCompositeOperation = 'source-over';
  }

  function drawAngler(dt) {
    const e = deep.angler, S = e.s;
    if (!still) {
      e.ph += dt * 3; e.x += e.dir * e.v * dt;
      if (e.dir > 0 && e.x > W + S) e.x = -S; else if (e.dir < 0 && e.x < -S) e.x = W + S;
    }
    const open = .5 + .5 * Math.sin(e.ph * .6);
    ctx.save(); ctx.translate(e.x, e.y + Math.sin(time * .5) * 12); ctx.scale(e.dir, 1);
    ctx.fillStyle = '#10151f'; ctx.beginPath(); ctx.moveTo(-S * .35, 0);
    ctx.lineTo(-S * .7, -S * .2 + Math.sin(e.ph) * S * .05); ctx.lineTo(-S * .62, 0); ctx.lineTo(-S * .7, S * .2 + Math.sin(e.ph) * S * .05); ctx.closePath(); ctx.fill();
    const g = ctx.createRadialGradient(S * .1, -S * .15, S * .05, 0, 0, S * .5); g.addColorStop(0, '#2b3446'); g.addColorStop(1, '#0a0e16');
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(0, 0, S * .42, S * .3, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(110,230,255,.15)'; ctx.lineWidth = 1.5; ctx.stroke();
    const mx0 = S * .3, my0 = S * .08, rx = S * .15, ry = S * (.07 + open * .08);
    ctx.fillStyle = '#04070b'; ctx.beginPath(); ctx.ellipse(mx0, my0, rx, ry, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#dfe9ee';
    for (let i = 0; i < 8; i++) for (const up of [0, 1]) {                                                // needle teeth, top and bottom
      const a = up ? Math.PI * (1.12 + i * .1) : Math.PI * (.12 + i * .1);
      const bx = mx0 + Math.cos(a) * rx, by = my0 + Math.sin(a) * ry, tx_ = -Math.sin(a) * rx, ty_ = Math.cos(a) * ry, tl = Math.hypot(tx_, ty_) / 3.2;
      ctx.beginPath(); ctx.moveTo(bx - tx_ / tl, by - ty_ / tl); ctx.lineTo(bx + tx_ / tl, by + ty_ / tl);
      ctx.lineTo(bx - Math.cos(a) * rx * .2, by - Math.sin(a) * ry * .6); ctx.closePath(); ctx.fill();
    }
    ctx.globalCompositeOperation = 'lighter';
    const lx = S * .5 + Math.sin(time * .9) * S * .04, ly = -S * .5 + Math.sin(time * 1.3) * S * .03;
    ctx.strokeStyle = 'rgba(70,90,110,.9)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(S * .18, -S * .26); ctx.quadraticCurveTo(S * .3, -S * .62, lx, ly); ctx.stroke();
    glow(lx, ly, S * .26, '110,240,255', .9); glow(lx, ly, S * .06, '230,255,255', 1);
    glow(S * .12, -S * .12, S * .07, '255,225,110', .85);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#05080c'; ctx.beginPath(); ctx.arc(S * .12, -S * .12, S * .016, 0, TAU); ctx.fill();
    ctx.restore();
  }

  function drawGulper(dt) {
    const e = deep.gulper, L = e.len, N = 40, sp = [];
    if (!still) {
      e.ph += dt * 2; e.x += e.dir * e.v * dt;
      if (e.dir < 0 && e.x < -L) e.x = W + L; else if (e.dir > 0 && e.x > W + L) e.x = -L;
    }
    ctx.save(); ctx.translate(e.x, e.y + Math.sin(time * .4) * 14); ctx.scale(e.dir, 1);
    for (let i = 0; i <= N; i++) { const t = i / N; sp.push([L * (.5 - t), Math.sin(e.ph - t * 5) * L * .06 * t, L * .02 * Math.pow(1 - t, .8) + 1]); }
    ctx.fillStyle = '#0c0f19'; ctx.beginPath();
    for (const q of sp) ctx.lineTo(q[0], q[1] - q[2]);
    for (let i = N; i >= 0; i--) ctx.lineTo(sp[i][0], sp[i][1] + sp[i][2]);
    ctx.closePath(); ctx.fill();
    const hx = L * .5, open = .6 + .4 * Math.sin(e.ph * .7);
    ctx.fillStyle = '#05070c'; ctx.beginPath(); ctx.moveTo(hx - L * .02, -L * .02);
    ctx.quadraticCurveTo(hx + L * .1, -L * .11 * open - L * .02, hx + L * .13, -L * .005);
    ctx.quadraticCurveTo(hx + L * .1, L * .12 * open, hx - L * .02, L * .04); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,110,160,.3)'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = 'rgba(255,230,120,.9)'; ctx.beginPath(); ctx.arc(hx - L * .035, -L * .018, L * .006 + 1, 0, TAU); ctx.fill();
    const tp = sp[N]; ctx.globalCompositeOperation = 'lighter';
    glow(tp[0], tp[1], L * .06, '255,80,140', .5 + .35 * Math.sin(time * 3)); glow(tp[0], tp[1], L * .018, '255,200,220', .9);
    ctx.globalCompositeOperation = 'source-over'; ctx.restore();
  }

  /* ---- the midnight zone, 1,000 - 3,800 m ---- */
  function drawOar(dt) {                                             // oarfish: a silver ribbon with a red crest
    const e = deep.oar, L = e.len, N = 56, sp = [];
    if (!still) {
      e.ph += dt * 3; e.x += e.dir * e.v * dt;
      if (e.dir > 0 && e.x > W + L) e.x = -L; else if (e.dir < 0 && e.x < -L) e.x = W + L;
    }
    ctx.save(); ctx.translate(e.x, e.y + Math.sin(time * .3) * 12); ctx.scale(e.dir, 1);
    for (let i = 0; i <= N; i++) { const t = i / N; sp.push([L * (.5 - t), Math.sin(e.ph - t * 9) * L * .035 * (.3 + t), L * .022 * (t < .12 ? .6 + t * 3.5 : 1 - t * .8) + 1.5]); }
    const g = ctx.createLinearGradient(0, -L * .03, 0, L * .03); g.addColorStop(0, '#4d5c6c'); g.addColorStop(1, '#8da0b2');
    ctx.fillStyle = g; ctx.beginPath();
    for (const q of sp) ctx.lineTo(q[0], q[1] - q[2]);
    for (let i = N; i >= 0; i--) ctx.lineTo(sp[i][0], sp[i][1] + sp[i][2]);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,60,80,.8)'; ctx.lineWidth = 1.4; ctx.lineCap = 'round'; ctx.beginPath();
    for (let i = 3; i < N; i += 2) { const q = sp[i]; ctx.moveTo(q[0], q[1] - q[2]); ctx.lineTo(q[0] - L * .004, q[1] - q[2] - L * .035 * (1 - i / N * .6)); }
    ctx.stroke();
    ctx.fillStyle = '#05080c'; ctx.beginPath(); ctx.arc(sp[2][0], sp[2][1] - sp[2][2] * .2, L * .008 + 1.5, 0, TAU); ctx.fill();
    ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = 'rgba(200,235,255,.15)'; ctx.lineWidth = 2; ctx.beginPath();
    for (const q of sp) ctx.lineTo(q[0], q[1] - q[2]);
    ctx.stroke(); ctx.globalCompositeOperation = 'source-over'; ctx.restore();
  }

  function drawWhale(dt) {                                           // sperm whale: huge, dark, clicking
    const e = deep.whale, L = e.len, N = 32, sp = [], top = [], bot = [];
    if (!still) {
      e.ph += dt * 1.1; e.x += e.dir * e.v * dt;
      if (e.dir < 0 && e.x < -L) e.x = W + L; else if (e.dir > 0 && e.x > W + L) e.x = -L;
      if ((e.ck -= dt) <= 0) { e.ck = 2.4; e.rings.push({ x: e.x + e.dir * L * .46, y: e.y, l: 0 }); }   // echolocation click
      for (const q of e.rings) q.l += dt;
      e.rings = e.rings.filter((q) => q.l < 2.6);
    }
    ctx.globalCompositeOperation = 'lighter'; ctx.lineWidth = 2;
    for (const q of e.rings) { ctx.strokeStyle = `rgba(120,215,255,${.35 * (1 - q.l / 2.6)})`; ctx.beginPath(); ctx.arc(q.x, q.y, q.l * L * .32, 0, TAU); ctx.stroke(); }
    ctx.globalCompositeOperation = 'source-over';
    for (let i = 0; i <= N; i++) {
      const t = i / N, h = L * .12 * Math.pow(Math.sin(Math.PI * Math.pow(t, .45)), .7) * (1 - .6 * t) + L * .012 * t;
      const xo = L * (.5 - t), yo = Math.sin(e.ph - t * 2.6) * L * .035 * t * t;
      sp.push([xo, yo]); top.push([xo, yo - h]); bot.push([xo, yo + h * .8]);
    }
    ctx.save(); ctx.translate(e.x, e.y + Math.sin(time * .2) * 12); ctx.scale(e.dir, 1); ctx.lineJoin = 'round';
    const en = sp[N], pp = sp[N - 3];
    ctx.save(); ctx.translate(en[0], en[1]); ctx.rotate(Math.atan2(en[1] - pp[1], en[0] - pp[0]) + Math.sin(e.ph - 3) * .18);
    ctx.fillStyle = '#26354a'; ctx.beginPath(); ctx.moveTo(0, L * .008);                                  // flukes
    ctx.quadraticCurveTo(L * .05, L * .08, L * .13, L * .15); ctx.quadraticCurveTo(L * .08, L * .06, L * .06, 0);
    ctx.quadraticCurveTo(L * .08, -L * .06, L * .13, -L * .15); ctx.quadraticCurveTo(L * .05, -L * .08, 0, -L * .008);
    ctx.closePath(); ctx.fill(); ctx.restore();
    const F = bot[9]; ctx.fillStyle = '#2c3d52'; ctx.beginPath(); ctx.moveTo(F[0], F[1]);                  // flipper
    ctx.quadraticCurveTo(F[0] - L * .03, F[1] + L * .07, F[0] - L * .09, F[1] + L * .09); ctx.quadraticCurveTo(F[0] - L * .05, F[1] + L * .03, F[0] - L * .06, F[1]); ctx.fill();
    const g = ctx.createLinearGradient(0, -L * .12, 0, L * .1); g.addColorStop(0, '#202c3c'); g.addColorStop(1, '#4a5b70');
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(top[0][0], top[0][1]);
    for (const q of top) ctx.lineTo(q[0], q[1]);
    for (let i = N; i >= 0; i--) ctx.lineTo(bot[i][0], bot[i][1]);
    ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(top[19][0], top[19][1]); ctx.quadraticCurveTo(top[21][0], top[21][1] - L * .03, top[23][0], top[23][1]); ctx.fill();   // dorsal hump
    ctx.strokeStyle = 'rgba(120,200,235,.2)'; ctx.lineWidth = Math.max(1, L * .004); ctx.beginPath();
    for (let i = 1; i < N - 4; i++) ctx.lineTo(top[i][0], top[i][1] + 1);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(150,170,190,.16)'; ctx.lineWidth = 1.5;                                      // sucker scars: it has fought giant squid
    for (let i = 0; i < 9; i++) { ctx.beginPath(); ctx.arc(L * (.32 + (i % 3) * .03), L * (-.02 + Math.floor(i / 3) * .03), L * .008, 0, TAU); ctx.stroke(); }
    ctx.fillStyle = '#03060a'; ctx.beginPath(); ctx.arc(L * .36, L * .02, L * .006 + 1, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,.4)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(L * .49, L * .05); ctx.quadraticCurveTo(L * .4, L * .075, L * .3, L * .06); ctx.stroke();
    ctx.restore();
  }

  function drawCombs() {                                             // comb jellies: rainbow light rippling along rows of beating plates
    ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
    for (const c of deep.combs) {
      const x = c.x + Math.sin(time * .25 + c.ph) * 50, y = c.y + Math.sin(time * .3 + c.ph * 2) * 36, rx = c.s * .55, ry = c.s;
      ctx.save(); ctx.translate(x, y); ctx.rotate(Math.sin(time * .4 + c.ph) * .4);
      ctx.fillStyle = 'rgba(170,220,255,.07)'; ctx.strokeStyle = 'rgba(190,235,255,.3)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, 0, TAU); ctx.fill(); ctx.stroke();
      for (let k = 0; k < 4; k++) for (let j = 0; j < 9; j++) {
        const yy = (j / 8 - .5) * ry * 1.8, xx = (k - 1.5) * rx * .5 * Math.sqrt(Math.max(0, 1 - Math.pow(yy / ry, 2) * .9));
        ctx.fillStyle = `hsla(${(time * 140 - j * 40 + k * 30) % 360},100%,68%,.7)`; ctx.fillRect(xx - 1.5, yy - 1.5, 3, 3);
      }
      ctx.strokeStyle = 'rgba(180,230,255,.25)';
      for (const sd of [-1, 1]) { ctx.beginPath(); ctx.moveTo(sd * rx * .2, ry); ctx.quadraticCurveTo(sd * rx * .6 + Math.sin(time + sd) * 8, ry + c.s * 1.4, sd * rx * .3, ry + c.s * 2.6); ctx.stroke(); }
      ctx.restore();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  function drawBarrel(dt) {                                          // barreleye: a see-through head with eyes looking straight up
    const e = deep.barrel, S = e.s;
    if (!still) {
      e.x += e.dir * e.v * dt;
      if (e.dir > 0 && e.x > W + S) e.x = -S; else if (e.dir < 0 && e.x < -S) e.x = W + S;
    }
    ctx.save(); ctx.translate(e.x, e.y + Math.sin(time * .5) * 8); ctx.rotate(-.12 * e.dir); ctx.scale(e.dir, 1);
    const wag = Math.sin(time * 2.4) * S * .06;
    ctx.fillStyle = '#0d1624'; ctx.beginPath(); ctx.moveTo(-S * .35, 0);
    ctx.lineTo(-S * .72, -S * .2 + wag); ctx.lineTo(-S * .62, wag * .3); ctx.lineTo(-S * .72, S * .2 + wag); ctx.closePath(); ctx.fill();
    const g = ctx.createLinearGradient(0, -S * .2, 0, S * .2); g.addColorStop(0, '#1b2b44'); g.addColorStop(1, '#0b1220');
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(0, 0, S * .45, S * .2, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(130,200,255,.2)'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = 'rgba(150,220,255,.10)'; ctx.strokeStyle = 'rgba(190,235,255,.4)';
    ctx.beginPath(); ctx.ellipse(S * .26, -S * .1, S * .22, S * .15, -.2, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.globalCompositeOperation = 'lighter';
    for (const dx of [.22, .33]) { glow(S * dx, -S * .14, S * .11, '110,255,150', .8); glow(S * dx, -S * .14, S * .035, '230,255,230', 1); }
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#05080c'; ctx.beginPath(); ctx.arc(S * .44, S * .02, S * .02, 0, TAU); ctx.fill();
    ctx.restore();
  }

  function drawDumbo(dt) {                                           // dumbo octopus: flaps its ear-fins to hover
    const e = deep.dumbo, S = e.s;
    if (!still) {
      e.x += e.dir * e.v * dt;
      if (e.dir > 0 && e.x > W + S) e.x = -S; else if (e.dir < 0 && e.x < -S) e.x = W + S;
    }
    const fl = Math.sin(time * 3.2);
    ctx.save(); ctx.translate(e.x, e.y + Math.sin(time * .6) * 14 - fl * 3); ctx.scale(e.dir, 1);
    ctx.globalCompositeOperation = 'lighter'; glow(0, 0, S * 1.7, '255,150,175', .12); ctx.globalCompositeOperation = 'source-over';
    const ear = (side) => {
      ctx.save(); ctx.translate(-S * .06, -S * .28); ctx.rotate(side * (.35 + fl * .35));
      ctx.fillStyle = side < 0 ? '#a95a78' : '#c8728f'; ctx.beginPath(); ctx.ellipse(0, -S * .26, S * .17, S * .32, 0, 0, TAU); ctx.fill(); ctx.restore();
    };
    ear(-1);
    ctx.fillStyle = '#b8657f'; ctx.beginPath(); ctx.moveTo(-S * .46, S * .1);
    for (let i = 0; i <= 8; i++) ctx.lineTo(-S * .46 + i * S * .115, S * (.52 - (i % 2) * .1) + Math.sin(time * 2 + i) * S * .03);
    ctx.lineTo(S * .46, S * .1); ctx.closePath(); ctx.fill();
    const g = ctx.createRadialGradient(S * .1, -S * .15, S * .05, 0, 0, S * .55); g.addColorStop(0, '#f0a7bb'); g.addColorStop(1, '#a24f6e');
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(0, 0, S * .5, S * .36, 0, 0, TAU); ctx.fill();
    ear(1);
    ctx.fillStyle = '#1a0b12'; ctx.beginPath(); ctx.arc(S * .27, -S * .04, S * .045, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.8)'; ctx.beginPath(); ctx.arc(S * .285, -S * .055, S * .014, 0, TAU); ctx.fill();
    ctx.restore();
  }

  function drawFlashes(dt) {                                         // bioluminescent flashes: plankton lighting up as things swim past
    if (!still && dark > .35 && prog < .96 && (flashIn -= dt) <= 0) {
      flashIn = rand(.25, .9);
      if (flashes.length < 14) flashes.push({ x: rand(0, W), y: rand(0, H), l: 0, c: Math.random() < .6 ? '90,190,255' : '100,255,190', r: rand(26, 70) });
    }
    ctx.globalCompositeOperation = 'lighter';
    for (const f of flashes) {
      if (!still) f.l += dt;
      const k = Math.min(1, f.l / .9);
      ctx.strokeStyle = `rgba(${f.c},${.5 * (1 - k)})`; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(f.x, f.y, f.r * k + 1, 0, TAU); ctx.stroke();
      glow(f.x, f.y, f.r * .5 * (1 - k * .5), f.c, .35 * (1 - k));
      ctx.fillStyle = `rgba(${f.c},${.7 * (1 - k)})`;
      for (let i = 0; i < 6; i++) { const a = i * 1.047 + f.x; ctx.fillRect(f.x + Math.cos(a) * f.r * k * 1.2, f.y + Math.sin(a) * f.r * k * 1.2, 2, 2); }
    }
    flashes = flashes.filter((f) => f.l < .9);
    ctx.globalCompositeOperation = 'source-over';
  }

  function drawVents(dt) {
    for (const v of vents) {
      const by = floorWY(v.x) + 10, w = v.cw, h = v.h;
      const g = ctx.createLinearGradient(v.x - w, 0, v.x + w, 0); g.addColorStop(0, '#12100f'); g.addColorStop(.5, '#2b2623'); g.addColorStop(1, '#0a0909');
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(v.x - w, by); ctx.lineTo(v.x - w * .55, by - h); ctx.lineTo(v.x + w * .5, by - h * .98); ctx.lineTo(v.x + w, by); ctx.closePath(); ctx.fill();
      if (!still) {
        if (Math.random() < .5) v.s.push({ x: v.x + rand(-w * .3, w * .3), y: by - h, r: rand(3, 6), l: 0 });
        for (const q of v.s) { q.l += dt; q.y -= 26 * dt; q.x += (Math.sin(q.l * 1.3 + v.x) * 12 + 8) * dt; q.r += 9 * dt; }
        v.s = v.s.filter((q) => q.l < 7);
      }
      for (const q of v.s) { ctx.fillStyle = `rgba(80,88,106,${.22 * (1 - q.l / 7)})`; ctx.beginPath(); ctx.arc(q.x, q.y, q.r, 0, TAU); ctx.fill(); }
      ctx.lineCap = 'round';
      for (const t of v.worms) {                                                                          // tube worms with red plumes
        const bx = v.x + t.dx, sw = Math.sin(time * 1.1 + t.p) * 6, ex = bx + sw, ey = by - t.h;
        ctx.strokeStyle = 'rgba(228,228,216,.92)'; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.moveTo(bx, by); ctx.quadraticCurveTo(bx + sw * .3, by - t.h * .5, ex, ey); ctx.stroke();
        ctx.fillStyle = 'rgba(230,40,60,.95)'; ctx.beginPath(); ctx.arc(ex, ey, 4, 0, TAU); ctx.fill();
      }
      ctx.globalCompositeOperation = 'lighter';
      glow(v.x - w * .03, by - h, w * 1.8, '255,120,40', .55 + .15 * Math.sin(time * 3 + v.x));
      for (const t of v.worms) glow(v.x + t.dx + Math.sin(time * 1.1 + t.p) * 6, by - t.h, 9, '255,60,80', .3);
      ctx.globalCompositeOperation = 'source-over';
    }
  }

  function drawWreck() {
    const wx = W * .66, fy = floorWY(wx);
    ctx.save(); ctx.translate(wx, fy + 6); ctx.rotate(-.06); ctx.drawImage(wreckC, -WW / 2, -WW * .6, WW, WW * .72); ctx.restore();
  }
  function drawTreasure() {
    const cx = W * .3, fy = floorWY(cx), cw = WC * 2.6, ch = WC * 1.5, topY = fy - WC * .5, pu = .5 + .5 * Math.sin(time * 1.7);
    ctx.drawImage(chestC, cx - cw * .58, fy - (ch - 6) + 4, cw, ch);
    ctx.globalCompositeOperation = 'lighter';
    glow(cx, topY, U * .55, '255,170,60', .26 + .08 * pu); glow(cx, topY, U * .16, '255,215,120', .45 + .15 * pu);
    for (let i = 0; i < 6; i++) {                                                                         // shafts of golden light
      const bx = cx + (i - 2.5) * WC * .14, wv = Math.sin(time * .6 + i * 1.3) * 22, hh = H * .5;
      const g = ctx.createLinearGradient(0, topY, 0, topY - hh); g.addColorStop(0, `rgba(255,205,100,${.1 + .08 * pu})`); g.addColorStop(1, 'rgba(255,205,100,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(bx - 6, topY); ctx.lineTo(bx + 6, topY); ctx.lineTo(bx + 30 + wv, topY - hh); ctx.lineTo(bx - 30 + wv, topY - hh); ctx.closePath(); ctx.fill();
    }
    for (const s of sparks) {
      const a = Math.pow(Math.max(0, Math.sin(time * s.f + s.p)), 3); if (a < .03) continue;
      const x = cx + s.dx * WC, y = topY + s.dy * WC;
      glow(x, y, 10 + s.r, '255,240,180', a * .7);
      ctx.strokeStyle = `rgba(255,250,220,${a})`; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x - 7, y); ctx.lineTo(x + 7, y); ctx.moveTo(x, y - 7); ctx.lineTo(x, y + 7); ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
    for (let i = 0; i < 3; i++) {                                                                         // little gold fish guarding the hoard
      const a = time * (.5 + i * .12) + i * 2;
      fish(cx + Math.sin(a) * WC * 1.1, topY - WC * .35 + Math.sin(a * 1.7) * WC * .2, WC * .28, Math.cos(a) >= 0 ? 1 : -1, GOLD, i, 0);
    }
  }

  /* ================= per-frame scenery ================= */
  const WK = [[0, [30, 184, 203]], [.55, [12, 112, 150]], [1.3, [7, 58, 92]], [2.1, [4, 30, 56]], [3, [2, 15, 32]], [4, [1, 8, 18]], [5.2, [2, 10, 14]]];
  function wc(wy) {                                                  // water colour at a world height
    const k = wy / WORLD * 5.2;
    for (let i = 1; i < WK.length; i++) if (k <= WK[i][0] || i === WK.length - 1) {
      const a = WK[i - 1], b = WK[i], t = clamp((k - a[0]) / (b[0] - a[0]));
      return a[1].map((v, j) => mix(v, b[1][j], t));
    }
  }
  function water() {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    for (let i = 0; i <= 6; i++) { const c = wc(cam + H * i / 6); g.addColorStop(i / 6, `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`); }
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
  function surface() {
    if (cam > 90) return;
    ctx.save(); ctx.translate(0, -cam); ctx.fillStyle = `rgba(215,255,255,${.22 * lit})`; ctx.beginPath(); ctx.moveTo(0, 0);
    for (let i = 0; i <= W; i += 14) ctx.lineTo(i, 24 + Math.sin(i * .012 + time * .8) * 7 + Math.sin(i * .031 - time * 1.3) * 3);
    ctx.lineTo(W, 0); ctx.fill(); ctx.restore();
  }
  function paintRays(col = '180,255,255') {                                            // sunbeams painted once, then just slid around
    const sc = .3, c = document.createElement('canvas'); c.width = Math.ceil(W * 1.3 * sc); c.height = Math.ceil(H * .85 * sc);
    const x = c.getContext('2d'); x.scale(sc, sc); x.translate(W * .15, 0);
    for (let i = 0; i < 8; i++) {
      const x0 = (i + .5) / 8 * W * 1.3 - W * .15, w = W * (.04 + .03 * Math.sin(i * 2.1)), sl = .35;
      const g = x.createLinearGradient(x0, 0, x0 + H * sl, H * .85);
      g.addColorStop(0, `rgba(${col},.16)`); g.addColorStop(1, `rgba(${col},0)`);
      x.fillStyle = g; x.beginPath(); x.moveTo(x0 - w, 0); x.lineTo(x0 + w, 0);
      x.lineTo(x0 + w * 3 + H * sl, H * .85); x.lineTo(x0 - w * 3 + H * sl, H * .85); x.fill();
    }
    return c;
  }
  function rays() {
    const la = lit * clamp(1 - cam / (H * 2.6));                    // beams fade with real depth, not just dive progress
    if (la < .03 || Q > 1) return;
    const w = W * 1.3, h = H * .85;
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = la; ctx.drawImage(raysC, -W * .15 + Math.sin(time * .15) * 40, 0, w, h);
    ctx.globalAlpha = la * .6; ctx.drawImage(raysC, -W * .09 + Math.sin(time * .11 + 2) * 50, 0, w, h);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
  function caustics() {                                             // shimmering light web: a few rows per frame keeps the cost flat
    const la = lit * clamp(1 - cam / (H * 1.2));                    // the light web only dances on the seabed in the shallows
    if (la < .04 || Q > 1) return;
    const w = cimg.width, h = cimg.height, d = cimg.data, t = time, step = Q ? 8 : 4;
    for (let j = fno % step; j < h; j += step) for (let i = 0; i < w; i++) {
      const a = fbm(i * .11 + t * .18, j * .11 - t * .12, 3), b = fbm(i * .11 - t * .14 + 5, j * .11 + t * .16 + 3, 3);
      const c = Math.pow(clamp(1 - Math.abs(a - b) * 3.4), 6), k = (j * w + i) * 4;
      d[k] = 200; d[k + 1] = 255; d[k + 2] = 255; d[k + 3] = c * 255 * (1 - j / h);
    }
    ccx.putImageData(cimg, 0, 0);
    ctx.globalAlpha = .55 * la; ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(caus, 0, 0, W, H * .6);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }

  function stepSchool(sc, dt, R, ly) {
    const lx = W * (.5 + .38 * Math.sin(time * .1 + sc.ph));
    for (const f of sc.f) {
      const gx = lx + f.ox * R * (1 + .25 * Math.sin(time * .8 + f.p)), gy = ly + f.oy * R * .6 * (1 + .25 * Math.sin(time * .7 + f.p));
      const vx = gx - f.x, vy = gy - f.y, k = clamp(dt * f.k * 2.2);
      f.x += vx * k; f.y += vy * k;
      if (Math.hypot(vx, vy) > .4) f.a = Math.atan2(vy, vx);
    }
  }
  function drawSchool(dt) {
    stepSchool(school, dt, U * .11, H * (.46 + .14 * Math.sin(time * .17 + 1)));
    const base = ctx.globalAlpha;
    ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round'; ctx.lineWidth = 2.4; ctx.strokeStyle = 'rgb(225,240,255)';
    for (const f of school.f) {
      const b = .5 + .5 * Math.sin(f.a * 2 + time * 1.5 + f.p), l = f.l * U * .006 + 3;
      ctx.globalAlpha = base * (.3 + b * .5);
      ctx.beginPath(); ctx.moveTo(f.x - Math.cos(f.a) * l, f.y - Math.sin(f.a) * l); ctx.lineTo(f.x + Math.cos(f.a) * l, f.y + Math.sin(f.a) * l); ctx.stroke();
    }
    ctx.globalAlpha = base; ctx.globalCompositeOperation = 'source-over';
  }
  function drawLantern(dt, sc) {                                         // lanternfish: dark bodies, rows of glowing photophores
    stepSchool(sc, dt, U * .13, sc.y + H * .12 * Math.sin(time * .17));
    ctx.lineCap = 'round'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(6,22,38,.9)';
    for (const f of sc.f) { const l = f.l * U * .007 + 4; ctx.beginPath(); ctx.moveTo(f.x - Math.cos(f.a) * l, f.y - Math.sin(f.a) * l); ctx.lineTo(f.x + Math.cos(f.a) * l, f.y + Math.sin(f.a) * l); ctx.stroke(); }
    ctx.globalCompositeOperation = 'lighter';
    for (const f of sc.f) {
      const l = f.l * U * .007 + 4, c = Math.cos(f.a) * l, s = Math.sin(f.a) * l, b = .5 + .5 * Math.sin(time * 2 + f.p);
      ctx.fillStyle = `rgba(110,235,255,${.3 + .6 * b})`;
      for (const d of [-.55, -.1, .35]) { ctx.beginPath(); ctx.arc(f.x + c * d, f.y + s * d + 1.3, 1.3, 0, TAU); ctx.fill(); }
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  function drawWall() {
    const sy = (H + 40) / H, top = -20 - my * 24 + wallY0 * sy - cam, hh = wallH * sy;
    if (top > H - 4 || top + hh < 0) return;
    ctx.drawImage(wallC, -30 - mx * 48, top, W + 60, hh);
  }
  function drawKelp() {
    for (const k of kelp) {
      const f = (1 - k.z) * .5, x0 = k.x - mx * (30 + k.z * 18), n = 18, P = [];
      for (let j = 0; j <= n; j++) {
        const t = j / n;
        P.push([x0 + Math.sin(time * .8 + k.p + t * 3) * k.sw * t * t, k.y - t * k.h, k.w * (1 - t * .85) * (1 + .25 * Math.sin(t * 14 + k.p))]);
      }
      if (!k.g) { k.g = ctx.createLinearGradient(0, k.y, 0, k.y - k.h); k.g.addColorStop(0, rgb([20, 80, 60], f)); k.g.addColorStop(1, rgb([90, 200, 120], f)); }
      ctx.fillStyle = k.g; ctx.beginPath();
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
    const fa = clamp(1 - cam / (H * 2.5));
    if (fa < .02) return;
    ctx.lineWidth = 1; ctx.globalAlpha = fa;
    for (const b of Q ? bubbles.slice(0, 19) : bubbles) {
      if (!still) { b.y -= b.v * dt; b.x += Math.sin(time * 2 + b.p) * .3; if (b.y < -10) { b.y = H + 10; b.x = rand(0, W); } }
      ctx.strokeStyle = 'rgba(220,250,255,.5)'; ctx.fillStyle = 'rgba(200,240,255,.07)';
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.beginPath(); ctx.arc(b.x - b.r * .35, b.y - b.r * .35, b.r * .22, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  function drawSnow(dt) {                                           // marine snow, scrolls past faster as you sink
    ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = snowCol;
    for (const s of Q ? snow.slice(0, snow.length >> 1) : snow) {
      if (!still) { s.y += s.v * dt; s.x += Math.sin(time * .3 + s.p) * 8 * dt; }
      ctx.globalAlpha = s.a * (.35 + .65 * dark);
      ctx.fillRect(((s.x % W) + W) % W, (((s.y - cam * (.25 + s.z * .6)) % H) + H) % H, s.r * 2, s.r * 2);
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }
  function lure(fa) {                                                // something glowing lives in the cave...
    const sx = (v) => -30 - mx * 26 + v * (W + 60) / W, sy = (v) => -20 - my * 13 - cam * .75 + v * (H + 40) / H;
    const cx = sx(cave.cx), cy = sy(cave.cy), rx = cave.rx, ry = cave.ry;
    const x = cx + Math.sin(time * .5) * rx * .2, y = cy - ry * .15 + Math.sin(time * .9) * ry * .08;
    ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = fa * (.55 + .45 * dark);
    const g = ctx.createRadialGradient(x, y, 0, x, y, U * .06);
    g.addColorStop(0, 'rgba(210,255,255,.95)'); g.addColorStop(.15, 'rgba(90,240,230,.5)'); g.addColorStop(1, 'rgba(40,200,220,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, U * .06, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(120,230,240,.25)'; ctx.lineWidth = 1.5; ctx.beginPath();
    ctx.moveTo(cx + rx * .45, cy + ry * .25); ctx.quadraticCurveTo(cx + rx * .5, cy - ry * .6, x, y); ctx.stroke();
    if (time % 7 > .18) {
      ctx.fillStyle = 'rgba(255,225,90,.9)';
      for (const d of [-1, 1]) { ctx.beginPath(); ctx.arc(cx + rx * .5 + d * rx * .07, cy + ry * .3, 2.6, 0, TAU); ctx.fill(); }
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }

  /* ================= setup ================= */
  function mkSchool(n, y) {
    return {
      ph: rand(0, 6), y,
      f: Array.from({ length: n }, () => {
        const a = rand(0, TAU), r = Math.sqrt(Math.random());
        return { ox: Math.cos(a) * r, oy: Math.sin(a) * r, x: W / 2, y, a: 0, k: rand(.6, 1.5), p: rand(0, TAU), l: rand(.8, 1.4) };
      })
    };
  }
  /* ================= the other pages: a different ocean for each ================= */
  const SCENES = {
    lagoon:  { water: [[70, 215, 220], [26, 165, 195], [12, 100, 140]], lit: 1,  dark: 0,   vig: .3,  snow: 'rgb(235,255,255)', rays: '200,255,255' },
    ruins:   { water: [[40, 125, 128], [16, 74, 88], [6, 32, 44]],      lit: .6, dark: .35, vig: .5,  snow: 'rgb(255,226,150)', rays: '255,220,140' },
    station: { water: [[10, 40, 72], [5, 22, 44], [2, 10, 22]],         lit: 0,  dark: .85, vig: .62, snow: 'rgb(150,200,255)', rays: '150,200,255' }
  };

  function column(x, cx, by, w, h, broken) {
    const g = x.createLinearGradient(cx - w, 0, cx + w, 0); g.addColorStop(0, '#8fa79f'); g.addColorStop(.45, '#c9d4c8'); g.addColorStop(1, '#45585a');
    x.fillStyle = g; x.beginPath(); x.moveTo(cx - w, by); x.lineTo(cx - w, by - h);
    if (broken) { x.lineTo(cx - w * .5, by - h * 1.07); x.lineTo(cx, by - h * .96); x.lineTo(cx + w * .6, by - h * 1.09); }
    x.lineTo(cx + w, by - h); x.lineTo(cx + w, by); x.closePath(); x.fill();
    x.strokeStyle = 'rgba(20,40,45,.28)'; x.lineWidth = 1;
    for (let i = -2; i <= 2; i++) { x.beginPath(); x.moveTo(cx + i * w * .35, by); x.lineTo(cx + i * w * .35, by - h * .96); x.stroke(); }
    x.fillStyle = '#aab9b0'; x.fillRect(cx - w * 1.25, by - w * .32, w * 2.5, w * .32);
    if (!broken) x.fillRect(cx - w * 1.3, by - h - w * .34, w * 2.6, w * .34);
  }
  function paintRuins(far) {                                         // sunken temple: columns, a broken arch, fallen blocks
    const [c, x] = layer(), base = H * (far ? .84 : .93), fy = (i) => base - fbm(i / 200 + (far ? 3 : 9), 2, 3) * H * .07 + H * .03;
    x.globalAlpha = far ? .4 : 1;
    const g = x.createLinearGradient(0, base - H * .1, 0, H); g.addColorStop(0, far ? '#2f6d70' : '#2b5a5c'); g.addColorStop(1, far ? '#14434b' : '#0b2a32');
    x.fillStyle = g; x.beginPath(); x.moveTo(0, H);
    for (let i = 0; i <= W; i += 8) x.lineTo(i, fy(i));
    x.lineTo(W, H); x.fill();
    const n = far ? 8 : 5;
    for (let i = 0; i < n; i++) {
      const cx = W * (i + .5) / n + rand(-30, 30), w = U * (far ? .022 : .038) * rand(.8, 1.2);
      column(x, cx, fy(cx) + 4, w, U * (far ? .24 : .38) * rand(.55, 1.3), Math.random() < .6);
    }
    if (!far) {
      const ax = W * .72, aw = U * .22, ah = U * .36, w = U * .038, by = fy(ax) + 4;
      column(x, ax - aw / 2, by, w, ah, false); column(x, ax + aw / 2, by, w, ah * .7, true);
      x.strokeStyle = '#a9b9ae'; x.lineWidth = w * 1.3; x.lineCap = 'butt'; x.beginPath(); x.arc(ax, by - ah, aw / 2, Math.PI, Math.PI * 1.7); x.stroke();
      for (let k = 0; k < 7; k++) { const bx = rand(.05, .95) * W; x.fillStyle = `rgb(${rand(70, 110) | 0},${rand(100, 130) | 0},${rand(100, 125) | 0})`; x.fillRect(bx, fy(bx) - rand(4, 16), rand(18, 50), rand(8, 20)); }
    }
    x.globalAlpha = 1;
    return c;
  }
  function drawScrolls(dt) {                                         // old documents drifting up from the ruins
    for (const s of props.scrolls) {
      if (!still) { s.y -= s.v * dt; s.rot += s.vr * dt; if (s.y < -60) { s.y = H + 60; s.x = rand(0, W); } }
      ctx.save(); ctx.translate(s.x + Math.sin(time * .4 + s.ph) * 30 - mx * 20, s.y); ctx.rotate(s.rot);
      ctx.globalCompositeOperation = 'lighter'; glow(0, 0, s.s * 1.1, '255,210,120', .18); ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#e8d6a8'; ctx.fillRect(-s.s * .32, -s.s * .22, s.s * .64, s.s * .44);
      ctx.fillStyle = '#c9b27a'; ctx.fillRect(-s.s * .36, -s.s * .24, s.s * .06, s.s * .48); ctx.fillRect(s.s * .3, -s.s * .24, s.s * .06, s.s * .48);
      ctx.strokeStyle = 'rgba(90,60,20,.5)'; ctx.lineWidth = 1;
      for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(-s.s * .24, -s.s * .12 + i * s.s * .08); ctx.lineTo(s.s * .24 - (i % 2) * s.s * .1, -s.s * .12 + i * s.s * .08); ctx.stroke(); }
      ctx.restore();
    }
  }

  function paintStation() {                                          // seabed research habitat
    const [c, x] = layer(), fy = (i) => H * .9 - fbm(i / 180 + 20, 2, 3) * H * .05;
    const g = x.createLinearGradient(0, H * .8, 0, H); g.addColorStop(0, '#26364a'); g.addColorStop(1, '#070d14');
    x.fillStyle = g; x.beginPath(); x.moveTo(0, H);
    for (let i = 0; i <= W; i += 8) x.lineTo(i, fy(i));
    x.lineTo(W, H); x.fill();
    for (let k = 0; k < 6; k++) { const px = rand(.02, .98) * W; rock(x, px, fy(px) + 12, U * rand(.04, .09), '#2a3c50', '#070d14'); }
    const hx = W * .68, R1 = U * .12, gy = fy(hx), cy = gy - R1 * 1.05;
    x.strokeStyle = '#3a4c60'; x.lineWidth = R1 * .09; x.lineCap = 'round';
    for (const d of [-.8, 0, .8]) { x.beginPath(); x.moveTo(hx + d * R1 * .6, cy + R1 * .6); x.lineTo(hx + d * R1 * 1.1, gy + 6); x.stroke(); }
    const mx0 = hx - R1 * 2.9, mw = R1 * 2.2, mh = R1 * .78, my0 = gy - mh * 1.25;
    const mg = x.createLinearGradient(0, my0, 0, my0 + mh); mg.addColorStop(0, '#7e97b0'); mg.addColorStop(.5, '#4a6076'); mg.addColorStop(1, '#1c2a3a');
    x.fillStyle = '#34485c'; x.fillRect(mx0 + mw - 4, gy - R1 * .78, hx - R1 * .8 - (mx0 + mw) + 8, R1 * .22);        // connector tube
    x.fillStyle = mg; x.beginPath(); x.moveTo(mx0 + mh / 2, my0); x.lineTo(mx0 + mw - mh / 2, my0);
    x.arc(mx0 + mw - mh / 2, my0 + mh / 2, mh / 2, -Math.PI / 2, Math.PI / 2); x.lineTo(mx0 + mh / 2, my0 + mh);
    x.arc(mx0 + mh / 2, my0 + mh / 2, mh / 2, Math.PI / 2, Math.PI * 1.5); x.closePath(); x.fill();
    x.strokeStyle = 'rgba(10,18,28,.5)'; x.lineWidth = 2; x.stroke();
    const dg = x.createRadialGradient(hx - R1 * .3, cy - R1 * .4, R1 * .1, hx, cy, R1 * 1.1); dg.addColorStop(0, '#9fb7cf'); dg.addColorStop(.6, '#4d647b'); dg.addColorStop(1, '#16222f');
    x.fillStyle = dg; x.beginPath(); x.arc(hx, cy, R1, 0, TAU); x.fill(); x.stroke();
    x.strokeStyle = 'rgba(15,25,38,.55)'; x.lineWidth = 3;
    x.beginPath(); x.ellipse(hx, cy, R1, R1 * .32, 0, 0, TAU); x.stroke(); x.beginPath(); x.ellipse(hx, cy, R1 * .35, R1, 0, 0, TAU); x.stroke();
    x.strokeStyle = '#4a5d70'; x.lineWidth = 3; x.beginPath(); x.moveTo(hx + R1 * .2, cy - R1 * .95); x.lineTo(hx + R1 * .2, cy - R1 * 1.9); x.stroke();
    x.beginPath(); x.ellipse(hx + R1 * .2, cy - R1 * 1.55, R1 * .3, R1 * .1, -.5, 0, TAU); x.stroke();
    x.strokeStyle = '#33465a'; x.lineWidth = U * .014; x.beginPath();                                                   // pipeline along the floor
    for (let i = hx - R1 * 3.2; i > -20; i -= 10) x.lineTo(i, fy(i) - 3);
    x.stroke();
    x.strokeStyle = 'rgba(160,190,220,.25)'; x.lineWidth = 2; x.beginPath();
    for (let i = hx - R1 * 3.2; i > -20; i -= 10) x.lineTo(i, fy(i) - 6);
    x.stroke();
    const st = { hx, cy, R1, win: [], beacon: [hx + R1 * .2, cy - R1 * 1.92] };
    for (let i = 0; i < 4; i++) st.win.push([hx + (i - 1.5) * R1 * .42, cy + R1 * .06 - Math.abs(i - 1.5) * R1 * .03, R1 * .1]);
    for (let i = 0; i < 5; i++) st.win.push([mx0 + mh * .7 + i * (mw - mh * 1.4) / 4, my0 + mh * .48, mh * .12]);
    x.fillStyle = '#05080c'; for (const w of st.win) { x.beginPath(); x.arc(w[0], w[1], w[2] * 1.15, 0, TAU); x.fill(); }
    props.st = st;
    return c;
  }
  function drawStationLive(dt) {                                     // lit windows, beacon, sonar ping, and a tethered ROV
    const s = props.st, R1 = s.R1, ox = -mx * 30, oy = -my * 15;
    ctx.save(); ctx.translate(ox, oy); ctx.globalCompositeOperation = 'lighter';
    for (const w of s.win) glow(w[0], w[1], w[2] * 4.5, '255,200,110', .5 * (.75 + .25 * Math.sin(time * 2 + w[0])));
    glow(s.beacon[0], s.beacon[1], R1 * .5, '255,60,60', (time % 1.6) < .25 ? .9 : .1);
    const ph = (time % 5) / 5; ctx.lineWidth = 2;
    ctx.strokeStyle = `rgba(120,190,255,${.35 * (1 - ph)})`; ctx.beginPath(); ctx.arc(s.beacon[0], s.beacon[1], ph * U * 1.1, 0, TAU); ctx.stroke();
    ctx.strokeStyle = `rgba(120,190,255,${.18 * (1 - ph)})`; ctx.beginPath(); ctx.arc(s.beacon[0], s.beacon[1], ph * U * .7, 0, TAU); ctx.stroke();
    ctx.restore();
    const rx = W * (.34 + .16 * Math.sin(time * .17)) + ox, ry = H * (.6 + .08 * Math.sin(time * .26)), dir = Math.cos(time * .17) >= 0 ? 1 : -1, S = U * .07;
    ctx.strokeStyle = 'rgba(180,200,220,.35)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(rx, ry - S * .2);
    ctx.quadraticCurveTo((rx + s.hx + ox) / 2, ry - S * 3, s.hx + ox - R1 * .8, s.cy + oy + R1 * .4); ctx.stroke();
    ctx.save(); ctx.translate(rx, ry); ctx.scale(dir, 1); ctx.globalCompositeOperation = 'lighter';
    const bg = ctx.createLinearGradient(S * .5, 0, S * 4.2, 0); bg.addColorStop(0, 'rgba(255,248,210,.5)'); bg.addColorStop(1, 'rgba(255,248,210,0)');
    ctx.fillStyle = bg; ctx.beginPath(); ctx.moveTo(S * .5, -S * .06); ctx.lineTo(S * 4.2, -S * .8); ctx.lineTo(S * 4.2, S * 1.1); ctx.lineTo(S * .5, S * .06); ctx.closePath(); ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#d98a1f'; ctx.fillRect(-S * .5, -S * .26, S, S * .5); ctx.fillStyle = '#2b3a4a'; ctx.fillRect(-S * .5, -S * .06, S, S * .12);
    ctx.fillStyle = '#e8eef5'; ctx.fillRect(-S * .38, -S * .36, S * .76, S * .1);
    for (const t_ of [-.42, .42]) {
      ctx.fillStyle = '#1a2330'; ctx.beginPath(); ctx.arc(t_ * S, S * .32, S * .14, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(160,200,255,.6)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(t_ * S, S * .32, S * .14, time * 12, time * 12 + 4); ctx.stroke();
    }
    ctx.globalCompositeOperation = 'lighter'; glow(S * .5, 0, S * .35, '255,248,210', .9);
    ctx.globalCompositeOperation = 'source-over'; ctx.restore();
  }

  function drawTurtle(dt) {
    const e = props.turtle, S = e.s;
    if (!still) { e.x += e.dir * e.v * dt; if (e.dir > 0 && e.x > W + S) e.x = -S; else if (e.dir < 0 && e.x < -S) e.x = W + S; }
    const fl = Math.sin(time * 1.6);
    ctx.save(); ctx.translate(e.x - mx * 30, e.y + Math.sin(time * .5) * 10); ctx.rotate(fl * .03); ctx.scale(e.dir, 1);
    ctx.fillStyle = '#4c8f5a'; ctx.beginPath(); ctx.ellipse(-S * .36, S * .12, S * .12, S * .05, .5 + fl * .2, 0, TAU); ctx.fill();
    const flip = (rot, col) => { ctx.save(); ctx.translate(S * .16, S * .12); ctx.rotate(rot); ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(S * .16, 0, S * .24, S * .06, 0, 0, TAU); ctx.fill(); ctx.restore(); };
    flip(.5 - fl * .7, '#4d9a5c');
    ctx.fillStyle = '#6fb97a'; ctx.beginPath(); ctx.ellipse(S * .46, -S * .03, S * .13, S * .085, .15, 0, TAU); ctx.fill();
    ctx.fillStyle = '#10261a'; ctx.beginPath(); ctx.arc(S * .5, -S * .06, S * .016, 0, TAU); ctx.fill();
    const g = ctx.createRadialGradient(-S * .05, -S * .15, S * .05, 0, 0, S * .45); g.addColorStop(0, '#b58f4a'); g.addColorStop(1, '#4b3a1c');
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(0, 0, S * .4, S * .25, 0, 0, TAU); ctx.fill();
    ctx.save(); ctx.clip(); ctx.strokeStyle = 'rgba(40,25,10,.4)'; ctx.lineWidth = 1.5;
    for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(i * S * .16, -S * .26); ctx.lineTo(i * S * .12, S * .26); ctx.stroke(); }
    for (const yy of [-.1, .1]) { ctx.beginPath(); ctx.moveTo(-S * .4, S * yy); ctx.lineTo(S * .4, S * yy); ctx.stroke(); }
    ctx.restore();
    flip(.5 + fl * .7, '#6cbb7b');
    ctx.restore();
  }
  function drawManta(dt) {                                           // seen from below, gliding overhead
    const e = props.manta, S = e.s;
    if (!still) { e.x += e.dir * e.v * dt; if (e.dir > 0 && e.x > W + S) e.x = -S; else if (e.dir < 0 && e.x < -S) e.x = W + S; }
    const fl = Math.sin(time * 1.3 + e.ph);
    ctx.save(); ctx.translate(e.x - mx * 14, e.y + Math.sin(time * .35) * 14); ctx.scale(e.dir, 1);
    ctx.fillStyle = 'rgba(214,230,240,.86)'; ctx.strokeStyle = 'rgba(50,90,120,.45)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(S * .5, 0);
    ctx.quadraticCurveTo(S * .2, -S * .22, -S * .18, -S * (.52 + fl * .1)); ctx.quadraticCurveTo(-S * .05, -S * .15, -S * .34, -S * .03);
    ctx.lineTo(-S * .34, S * .03); ctx.quadraticCurveTo(-S * .05, S * .15, -S * .18, S * (.52 + fl * .1)); ctx.quadraticCurveTo(S * .2, S * .22, S * .5, 0);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = 'rgba(214,230,240,.7)'; ctx.beginPath(); ctx.moveTo(-S * .34, 0); ctx.quadraticCurveTo(-S * .7, Math.sin(time * 2 + e.ph) * S * .06, -S * .95, 0); ctx.stroke();
    ctx.strokeStyle = 'rgba(40,70,100,.35)'; ctx.lineWidth = 1.5;
    for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(S * (.2 - i * .06), -S * .02); ctx.lineTo(S * (.17 - i * .06), S * .02); ctx.stroke(); }
    ctx.restore();
  }
  function drawSharks(dt) {
    for (let i = sharks.length - 1; i >= 0; i--) {
      const s = sharks[i];
      if (!still) {
        s.x += s.dir * s.v * dt; s.ph += dt * (3.2 + s.v / 12); s.y = s.by + Math.sin(time * .2 + i) * U * .02;
        if (s.dir > 0 && s.x > W + s.len) s.x = -s.len; else if (s.dir < 0 && s.x < -s.len) s.x = W + s.len;
      }
      shark(s);
    }
  }

  function buildScene() {
    const kind = SCENES[SCENE] ? SCENE : 'lagoon'; scn = SCENES[kind]; snowCol = scn.snow; props = { kind };
    const JC = kind === 'ruins' ? [[255, 205, 120], [120, 230, 200], [255, 160, 110]] : [[120, 230, 255], [160, 150, 255], [255, 120, 220]];
    snow = Array.from({ length: kind === 'lagoon' ? 70 : 120 }, () => ({ x: rand(0, W), y: rand(0, H), r: rand(.6, 1.6), v: rand(4, 14), a: rand(.15, .4), p: rand(0, TAU), z: Math.random() }));
    bubbles = Array.from({ length: 28 }, () => ({ x: rand(0, W), y: rand(0, H), r: rand(1.5, 5), v: rand(25, 70), p: rand(0, TAU) }));
    jellies = []; school = null; kelp = [];
    if (kind === 'lagoon') {
      const [fc, fx] = layer(); paintFar(fx); props.far = fc;
      props.reef = paintReef({ cliff: false, sand: ['#f1e3b4', '#c6ae72'], dens: 52 });
      const L0 = clamp(W * .34, 240, 520);
      sharks = [{ x: W * .3, by: H * .36, y: H * .36, len: L0 * .55, dir: 1, v: 22, fog: .35, ph: 0 }];
      school = mkSchool(clamp(Math.round(W * H / 18000), 36, 80), H * .5);
      const ax = rand(.2, .4) * W; anem = { x: ax, y: sandY(ax) + 4, r: U * .07 };
      fishes = FISH.concat(FISH.slice(0, 3)).map((cfg) => ({ cfg, cx: rand(.1, .9) * W, cy: rand(.55, .82) * H, ax: rand(.1, .25) * W, ay: rand(.02, .07) * H, sp: rand(.12, .25), ph: rand(0, TAU), s: U * rand(.04, .065) }));
      for (let i = 0; i < 2; i++) fishes.push({ cfg: CLOWN, cx: anem.x, cy: anem.y - anem.r * .6, ax: anem.r * .9, ay: anem.r * .35, sp: .5 + i * .13, ph: i * 2.4, s: U * .035 });
      props.turtle = { x: W * .7, y: H * .42, s: clamp(W * .13, 110, 220), dir: -1, v: 22 };
      props.manta = { x: W * .2, y: H * .16, s: clamp(W * .2, 150, 320), dir: 1, v: 14, ph: rand(0, 6) };
    } else if (kind === 'ruins') {
      props.back = paintRuins(true); props.front = paintRuins(false);
      school = mkSchool(clamp(Math.round(W * H / 24000), 30, 60), H * .45);
      jellies = Array.from({ length: 6 }, () => ({ x: rand(.08, .92) * W, y: rand(.2, .65) * H, s: rand(.7, 1.1) * U * .07, c: pick(JC), ph: rand(0, TAU), v: rand(.7, 1.1) }));
      props.scrolls = Array.from({ length: 9 }, () => ({ x: rand(0, W), y: rand(0, H), rot: rand(0, TAU), vr: rand(-.3, .3), s: U * rand(.06, .1), v: rand(6, 16), ph: rand(0, TAU) }));
    } else {
      props.floor = paintStation();
      jellies = Array.from({ length: 4 }, () => ({ x: rand(.08, .92) * W, y: rand(.2, .6) * H, s: rand(.7, 1.1) * U * .06, c: pick(JC), ph: rand(0, TAU), v: rand(.7, 1.1) }));
    }
  }
  function sceneFrame(dt) {
    const kind = props.kind, sd = still ? 0 : dt;
    cam = 0; prog = 0; lit = scn.lit; dark = scn.dark;
    const g = ctx.createLinearGradient(0, 0, 0, H);
    scn.water.forEach((c, i) => g.addColorStop(i / 2, `rgb(${c[0]},${c[1]},${c[2]})`));
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    surface(); rays(); caustics();
    const put = (c, f, a = 1) => { ctx.globalAlpha = a; ctx.drawImage(c, -30 - mx * f, -20 - my * f / 2, W + 60, H + 40); ctx.globalAlpha = 1; };
    if (kind === 'lagoon') {
      put(props.far, 10, .85); drawSharks(dt); drawSchool(sd); drawManta(dt);
      put(props.reef, 48); drawAnemone(); drawFish(); drawTurtle(dt);
    } else if (kind === 'ruins') {
      put(props.back, 12); drawSchool(sd); for (const j of jellies) jelly(j); put(props.front, 36); drawScrolls(dt);
    } else {
      for (const j of jellies) jelly(j); put(props.floor, 30); drawStationLive(dt);
    }
    drawBubbles(dt); drawSnow(dt);
    const vg = ctx.createRadialGradient(W / 2, H / 2, U * .4, W / 2, H / 2, Math.max(W, H) * .75);
    vg.addColorStop(0, 'rgba(0,5,14,0)'); vg.addColorStop(1, `rgba(0,5,14,${scn.vig})`);
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
  }

  function setRes() { R = D * scaleDown; cv.width = Math.round(W * R); cv.height = Math.round(H * R); }
  function build() {
    W = innerWidth; H = innerHeight; U = Math.min(W, H);
    D = clamp(Math.min(devicePixelRatio || 1, 1.5, Math.sqrt(2.6e6 / (W * H))), .6, 1.5);   // cap the pixel count so big screens stay smooth
    WORLD = 9 * H; FH = H * .5; maxScroll = Math.max(1, document.documentElement.scrollHeight - innerHeight);
    WW = clamp(W * .5, 300, 760); WC = U * .16;
    setRes();
    caus = document.createElement('canvas'); caus.width = Math.ceil(W / 11); caus.height = Math.ceil(H * .6 / 11);
    ccx = caus.getContext('2d'); cimg = ccx.createImageData(caus.width, caus.height);
    raysC = paintRays(isDive ? '180,255,255' : (SCENES[SCENE] || SCENES.lagoon).rays);
    if (!isDive) { buildScene(); return; }                            // the other pages build their own ocean
    mid = paintMid(); reef = paintReef(); wallC = paintWall(); floorC = paintFloor(); wreckC = paintWreck(WW); chestC = paintChest(WC);

    const L0 = clamp(W * .34, 240, 520), at = (p) => p * (WORLD - H) + H * .5;
    sharks = [
      { x: W * .2, by: H * .34, y: H * .34, len: L0, dir: 1, v: 34, fog: .2, ph: 0 },
      { x: W * .8, by: H * .5, y: H * .5, len: L0 * .5, dir: -1, v: 24, fog: .5, ph: 2 },
      { x: W * .5, by: H * .42, y: H * .42, len: L0 * .3, dir: 1, v: 16, fog: .72, ph: 4 }
    ];
    school = mkSchool(clamp(Math.round(W * H / 18000), 36, 80), H / 2);
    lant = mkSchool(56, at(.24));
    lant2 = mkSchool(48, at(.37));
    kelp = Array.from({ length: Math.round(W / 80) }, () => {
      const x = (Math.random() < .75 ? (Math.random() < .5 ? Math.random() * .3 : 1 - Math.random() * .3) : Math.random()) * W;
      return { x, y: sandY(x) + 6, h: rand(.3, .55) * H, w: rand(5, 10), p: rand(0, TAU), sw: rand(20, 45), z: Math.random() };
    });
    const ax = rand(.18, .34) * W;
    anem = { x: ax, y: sandY(ax) + 4, r: U * .07 };
    fishes = FISH.map((cfg) => ({ cfg, cx: rand(.15, .85) * W, cy: rand(.62, .82) * H, ax: rand(.1, .25) * W, ay: rand(.02, .06) * H, sp: rand(.12, .25), ph: rand(0, TAU), s: U * rand(.04, .06) }));
    for (let i = 0; i < 2; i++) fishes.push({ cfg: CLOWN, cx: anem.x, cy: anem.y - anem.r * .6, ax: anem.r * .9, ay: anem.r * .35, sp: .5 + i * .13, ph: i * 2.4, s: U * .035 });

    const Ss = clamp(W * .2, 150, 300);
    deep = {
      oar: { x: W * .3, y: at(.43), len: clamp(W * .5, 300, 700), dir: 1, v: 26, ph: 0 },
      sub: { x: -Ss, y: at(.46), s: Ss, dir: 1, v: 38, b: [], bt: 0 },
      whale: { x: W * 1.1, y: at(.51), len: clamp(W * .62, 380, 820), dir: -1, v: 16, ph: 0, ck: 1, rings: [] },
      squid: { x: W * .7, y: at(.575), len: clamp(W * .3, 220, 420), dir: -1, v: 20, ph: 0, ink: [], inkT: 3, boost: 0 },
      barrel: { x: W * .65, y: at(.61), s: clamp(W * .1, 80, 150), dir: -1, v: 6 },
      siph: { x: W * .2, y: at(.665), h: H * .95, ph: rand(0, 6) },
      dumbo: { x: W * .5, y: at(.70), s: clamp(W * .07, 62, 110), dir: 1, v: 10 },
      angler: { x: W * .3, y: at(.74), s: clamp(W * .13, 90, 180), dir: 1, v: 14, ph: 0 },
      gulper: { x: W * .8, y: at(.80), len: clamp(W * .3, 220, 420), dir: -1, v: 22, ph: 1 },
      combsY: at(.545)
    };
    deep.combs = Array.from({ length: 6 }, (_, i) => ({ x: W * (.12 + i * .15), y: deep.combsY + rand(-.25, .25) * H, s: U * rand(.022, .034), ph: rand(0, 6) }));
    const JC = [[120, 230, 255], [255, 120, 220], [255, 190, 110], [160, 150, 255]];
    jellies = Array.from({ length: Math.round(WORLD / H * 2.5) }, (_, i) => ({
      x: rand(.08, .92) * W, y: i < 3 ? rand(.3, .6) * H : rand(H * .9, WORLD - H * 1.4), s: rand(.7, 1.2) * U * (i < 3 ? .07 : .08),
      c: pick(JC), ph: rand(0, TAU), v: rand(.7, 1.1)
    }));
    vents = [.07, .16].map((fx) => ({
      x: W * fx, cw: U * .035, h: U * rand(.2, .3), s: [],
      worms: Array.from({ length: 14 }, () => ({ dx: rand(-2.2, 2.2) * U * .035, h: U * rand(.03, .07), p: rand(0, TAU) }))
    }));
    sparks = Array.from({ length: 18 }, () => ({ dx: rand(-.6, .6), dy: rand(-.45, .1), r: rand(0, 8), p: rand(0, TAU), f: rand(.8, 2.2) }));
    bubbles = Array.from({ length: 38 }, () => ({ x: rand(0, W), y: rand(0, H), r: rand(1.5, 5), v: rand(25, 70), p: rand(0, TAU) }));
    snow = Array.from({ length: 140 }, () => ({ x: rand(0, W), y: rand(0, H), r: rand(.6, 1.6), v: rand(4, 14), a: rand(.15, .4), p: rand(0, TAU), z: Math.random() }));
  }

  function frame(now) {
    if (!still && now - last < 10) { requestAnimationFrame(frame); return; }   // no need to draw faster than ~60-90 fps
    const raw = now - last, dt = Math.min(.05, raw / 1000); last = now; time += dt; fno++;
    if (!still && raw < 120) {                                       // quality governor: if the frame rate drops, ease off step by step
      ft = ft ? ft + (raw - ft) * .05 : raw;
      if (++gf > 90 && ft > 19.5) {
        gf = 0;
        if (Q < 1) Q = 1;
        else if (scaleDown > .56) { scaleDown = Math.max(.56, scaleDown - .15); setRes(); }
        else Q = 2;
      }
    }
    mx += (tx - mx) * .04; my += (ty - my) * .04;
    if (!isDive) {                                                    // the other pages: a fixed scene, no dive
      ctx.setTransform(R, 0, 0, R, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
      sceneFrame(dt);
      if (!still) requestAnimationFrame(frame);
      return;
    }
    const gap = camT - cam, ag = Math.abs(gap), dif = gap * clamp(dt * (6 + Math.min(14, ag / H))), cap = Math.max(H * 1.6, ag * 8) * dt;   // gentle glide for small moves; after a big jump (dragging the scrollbar) it catches up in well under a second
    cam = still ? camT : cam + Math.sign(dif) * Math.min(Math.abs(dif), cap);
    prog = cam / (WORLD - H); lit = clamp(1 - prog / .32); dark = clamp(prog / .78);
    if (hdrEl) { const o = clamp(1.4 - cam / (H * .5)).toFixed(2); if (o !== hdrNow) { hdrNow = o; hdrEl.style.opacity = o; } }
    ctx.setTransform(R, 0, 0, R, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    water(); surface(); rays(); caustics();

    const fadeA = clamp(1 - cam / (H * 1.15));
    const put = (c, f, sf, a) => { ctx.globalAlpha = a; ctx.drawImage(c, -30 - mx * f, -20 - my * f / 2 - cam * sf, W + 60, H + 40); ctx.globalAlpha = 1; };
    if (cam < H * 1.8) {                                              // sunlit zone: reef, sharks, schools
      ctx.save(); ctx.translate(0, -cam * .9); ctx.globalAlpha = fadeA;
      for (let i = sharks.length - 1; i >= 0; i--) {
        const s = sharks[i];
        if (!still) {
          s.x += s.dir * s.v * dt; s.ph += dt * (3.2 + s.v / 12); s.y = s.by + Math.sin(time * .2 + i) * U * .02;
          if (s.dir > 0 && s.x > W + s.len) s.x = -s.len; else if (s.dir < 0 && s.x < -s.len) s.x = W + s.len;
        }
        shark(s);
      }
      drawSchool(still ? 0 : dt);
      ctx.restore();
      if (fadeA > .01) put(mid, 26, .75, fadeA);
      ctx.save(); ctx.translate(0, -cam); drawKelp(); ctx.restore();
    }
    drawWall();                                                       // the cliff the reef sits on, tapering away below it
    if (cam < H * 1.8) {
      put(reef, 48, 1, 1);
      ctx.save(); ctx.translate(0, -cam); drawAnemone(); drawFish(); ctx.restore();
    }
    drawBubbles(dt);
    if (dark > .01) { ctx.fillStyle = `rgba(1,6,14,${dark * .5})`; ctx.fillRect(0, 0, W, H); }   // deeper = darker

    if (cam > WORLD - H * 2.1) {                                      // the seabed: vents, wreck, treasure
      ctx.save(); ctx.translate(0, -cam);
      ctx.drawImage(floorC, 0, WORLD - FH, W, FH);
      drawVents(still ? 0 : dt); drawWreck(); drawTreasure();
      ctx.restore();
    }
    if (cam < H * 1.2 && fadeA > .02) lure(fadeA);
    const iv = (y, pad) => y - cam > -pad && y - cam < H + pad;
    ctx.save(); ctx.translate(-mx * 22, -cam);                        // deep-water life, in world coordinates
    if (iv(lant.y, H * .5)) drawLantern(still ? 0 : dt, lant);
    if (iv(lant2.y, H * .5)) drawLantern(still ? 0 : dt, lant2);
    for (const j of jellies) if (iv(j.y, H * .4)) jelly(j);
    if (iv(deep.siph.y, H * .7)) drawSiph();
    if (iv(deep.sub.y, H * .6)) drawSub(still ? 0 : dt);
    if (iv(deep.squid.y, H * .5)) drawSquid(still ? 0 : dt);
    if (iv(deep.angler.y, H * .5)) drawAngler(still ? 0 : dt);
    if (iv(deep.gulper.y, H * .5)) drawGulper(still ? 0 : dt);
    if (iv(deep.oar.y, H * .5)) drawOar(still ? 0 : dt);
    if (iv(deep.whale.y, H * .6)) drawWhale(still ? 0 : dt);
    if (iv(deep.combsY, H * .7)) drawCombs();
    if (iv(deep.barrel.y, H * .4)) drawBarrel(still ? 0 : dt);
    if (iv(deep.dumbo.y, H * .4)) drawDumbo(still ? 0 : dt);
    ctx.restore();
    drawFlashes(dt);
    drawSnow(dt);
    const vg = ctx.createRadialGradient(W / 2, H / 2, U * .4, W / 2, H / 2, Math.max(W, H) * .75);
    vg.addColorStop(0, 'rgba(0,5,14,0)'); vg.addColorStop(1, `rgba(0,5,14,${.55 + .2 * dark})`);
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
    hudUpdate();
    if (!still) requestAnimationFrame(frame);
  }

  const onScroll = () => { camT = clamp(scrollY / maxScroll) * (WORLD - H); };
  addEventListener('mousemove', (e) => { tx = e.clientX / W - .5; ty = e.clientY / H - .5; });
  addEventListener('scroll', () => { onScroll(); if (still) frame(performance.now()); }, { passive: true });
  let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => {
    if (innerWidth !== W || Math.abs(innerHeight - H) > 160) build();     // ignore small height jitter (phone toolbars)
    maxScroll = Math.max(1, document.documentElement.scrollHeight - innerHeight); onScroll(); if (still) frame(performance.now());
  }, 200); });
  build(); onScroll(); requestAnimationFrame(frame);
})();