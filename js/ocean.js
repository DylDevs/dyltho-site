
/* js/ocean.js - procedural deep-sea dive drawn on <canvas id="sea">.
   Scroll to dive: sunlit reef -> twilight -> midnight -> abyss -> shipwreck. Mouse = parallax. */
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
  let far, mid, reef, wallC, wallH, wallY0, floorC, wreckC, chestC, cave, caus, ccx, cimg, anem, sharks, school, lant, lant2;
  let fishes, jellies, bubbles, snow, kelp, deep, vents, sparks;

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
  const zone = (p) => p < .16 ? 'Sunlight Zone' : p < .4 ? 'Twilight Zone' : p < .82 ? 'Midnight Zone' : p < .985 ? 'Abyssal Floor' : 'The Wreck';
  const hud = document.createElement('div'); hud.id = 'hud';
  hud.innerHTML = '<div class="hz"></div><div class="hm"></div><div class="hg"><i></i></div>';
  document.body.appendChild(hud);
  const hint = document.createElement('div'); hint.id = 'hint'; hint.textContent = 'Scroll to dive'; document.body.appendChild(hint);
  const banner = document.createElement('div'); banner.id = 'banner'; document.body.appendChild(banner);
  const ZD = { 'Sunlight Zone': '0 - 199', 'Twilight Zone': '200 - 999', 'Midnight Zone': '1,000 - 3,799', 'Abyssal Floor': '3,800 - ?'};
  const hz = hud.querySelector('.hz'), hm = hud.querySelector('.hm'), hgi = hud.querySelector('i');
  let zNow = '', mNow = -1, hintNow = 1;
  function hudUpdate() {
    const m = Math.round(meters(prog) / 10) * 10, z = zone(prog);
    const atWreck = z === 'The Wreck';

    if (m !== mNow) {
      mNow = m;
      hm.textContent = atWreck ? '' : m.toLocaleString('en-GB') + ' m';
      hgi.style.transform = 'scaleY(' + prog.toFixed(3) + ')';
    }
    if (z !== zNow) {
      if (zNow && !atWreck) {                                        // announce each new zone except The Wreck
        banner.innerHTML = `<b>${z}</b><small>${ZD[z]} m</small>`;
        banner.classList.remove('show'); void banner.offsetWidth; banner.classList.add('show');
      }
      zNow = z;
      hz.textContent = atWreck ? '' : z;
    }
    if (atWreck) {
      hz.textContent = '';
      hm.textContent = '';
    }
    const ho = cam > H * .15 ? 0 : 1;
    if (ho !== hintNow) { hintNow = ho; hint.style.opacity = ho; }
  }

  /* ================= static layers, painted once ================= */
  function paintFar() {
    const [c, x] = layer(), g = x.createLinearGradient(0, H * .45, 0, H);
    g.addColorStop(0, 'rgba(30,130,160,0)'); g.addColorStop(.5, 'rgba(24,105,140,.5)'); g.addColorStop(1, 'rgba(14,70,105,.95)');
    x.fillStyle = g; x.beginPath(); x.moveTo(0, H);
    for (let i = 0; i <= W; i += 8) x.lineTo(i, H * .8 - fbm(i / 320 + 1, 2, 4) * H * .42);
    x.lineTo(W, H); x.fill();
    fadeBottom(x, .86);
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

  function paintReef() {
    const [c, x] = layer(), sg = x.createLinearGradient(0, H * .86, 0, H);
    sg.addColorStop(0, '#3d8a8c'); sg.addColorStop(1, 'rgb(22,78,96)');   // ends in the colour the cliff wall starts with
    const body = () => {                                           // sand shelf whose right side follows the drop-off
      x.beginPath(); x.moveTo(0, H);
      for (let i = 0; i <= W; i += 8) x.lineTo(i, sandY(i));
      for (let y = sandY(W); y <= H; y += 6) x.lineTo(wallX(y), y);
      x.lineTo(wallX(H), H); x.closePath();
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
    const items = Array.from({ length: Math.round(W / 70) }, () => ({ x: rand(-.02, 1.02) * W, s: rand(.6, 1.4), t: Math.random(), c: pick(cols), z: Math.random() })).sort((a, b) => a.z - b.z);
    for (const it of items) {
      const by = sandY(it.x) + 8, f = (1 - it.z) * .35, s = it.s * U * (.045 + it.z * .04);
      if (it.t < .38) { x.shadowColor = rgb(it.c, f); x.shadowBlur = 10; branch(x, it.x, by, s * 1.1, -Math.PI / 2 + rand(-.4, .4), s * .22, rgb(it.c, f), 4); x.shadowBlur = 0; }
      else if (it.t < .62) dome(x, it.x, by + 4, s * 1.1, it.c, f);
      else if (it.t < .8) tubes(x, it.x, by + 4, s, it.c, f);
      else fan(x, it.x, by, s * 1.5, it.c, f);
    }
    rock(x, W * .04, H * .98, U * .12); rock(x, W * .8, H * 1.0, U * .1); rock(x, W * .5, H * 1.01, U * .09);
    fadeBottom(x, .955);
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
      e.ph += dt * 1.8; e.x += e.dir * e.v * dt * (1 + .8 * Math.max(0, Math.sin(e.ph)));
      if (e.dir < 0 && e.x < -L) e.x = W + L; else if (e.dir > 0 && e.x > W + L) e.x = -L;
    }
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
  function rays() {
    if (lit < .03 || Q > 1) return;
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 8; i++) {
      const x0 = (i + .5) / 8 * W * 1.3 - W * .15 + Math.sin(time * .15 + i) * 40, w = W * (.04 + .03 * Math.sin(i * 2.1)), sl = .35 + Math.sin(time * .1 + i) * .05;
      const g = ctx.createLinearGradient(x0, 0, x0 + H * sl, H * .85);
      g.addColorStop(0, `rgba(180,255,255,${.16 * lit})`); g.addColorStop(1, 'rgba(180,255,255,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(x0 - w, 0); ctx.lineTo(x0 + w, 0);
      ctx.lineTo(x0 + w * 3 + H * sl, H * .85); ctx.lineTo(x0 - w * 3 + H * sl, H * .85); ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
  }
  function caustics() {                                             // shimmering light web: refreshed a few times a second, not every frame
    if (lit < .04 || Q > 1) return;
    if (fno % (Q ? 8 : 4) === 0) {
      const w = cimg.width, h = cimg.height, d = cimg.data, t = time;
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        const a = fbm(i * .11 + t * .18, j * .11 - t * .12, 3), b = fbm(i * .11 - t * .14 + 5, j * .11 + t * .16 + 3, 3);
        const c = Math.pow(clamp(1 - Math.abs(a - b) * 3.4), 6), k = (j * w + i) * 4;
        d[k] = 200; d[k + 1] = 255; d[k + 2] = 255; d[k + 3] = c * 255 * (1 - j / h);
      }
      ccx.putImageData(cimg, 0, 0);
    }
    ctx.globalAlpha = .55 * lit; ctx.globalCompositeOperation = 'lighter';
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
    ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round'; ctx.lineWidth = 2.4;
    for (const f of school.f) {
      const b = .5 + .5 * Math.sin(f.a * 2 + time * 1.5 + f.p), l = f.l * U * .006 + 3, c = Math.cos(f.a) * l, s = Math.sin(f.a) * l;
      ctx.strokeStyle = `rgba(${190 + b * 65 | 0},${215 + b * 40 | 0},255,${.3 + b * .5})`;
      ctx.beginPath(); ctx.moveTo(f.x - c, f.y - s); ctx.lineTo(f.x + c, f.y + s); ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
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
    if (top > H || top + hh < 0) return;
    ctx.drawImage(wallC, -30 - mx * 48, top, W + 60, hh);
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
  function drawSnow(dt) {                                            // marine snow, scrolls past faster as you sink
    ctx.globalCompositeOperation = 'lighter';
    for (const s of Q ? snow.slice(0, snow.length >> 1) : snow) {
      if (!still) { s.y += s.v * dt; s.x += Math.sin(time * .3 + s.p) * 8 * dt; }
      const y = (((s.y - cam * (.25 + s.z * .6)) % H) + H) % H, x = ((s.x % W) + W) % W;
      ctx.fillStyle = `rgba(190,240,255,${s.a * (.35 + .65 * dark)})`; ctx.beginPath(); ctx.arc(x, y, s.r, 0, TAU); ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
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
  function setRes() { R = D * scaleDown; cv.width = Math.round(W * R); cv.height = Math.round(H * R); }
  function build() {
    W = innerWidth; H = innerHeight; U = Math.min(W, H);
    D = clamp(Math.min(devicePixelRatio || 1, 1.5, Math.sqrt(2.6e6 / (W * H))), .6, 1.5);   // cap the pixel count so big screens stay smooth
    WORLD = 6.8 * H; FH = H * .5; maxScroll = Math.max(1, document.documentElement.scrollHeight - innerHeight);
    WW = clamp(W * .5, 300, 760); WC = U * .16;
    setRes();
    far = paintFar(); mid = paintMid(); reef = paintReef(); wallC = paintWall(); floorC = paintFloor(); wreckC = paintWreck(WW); chestC = paintChest(WC);
    caus = document.createElement('canvas'); caus.width = Math.ceil(W / 11); caus.height = Math.ceil(H * .6 / 11);
    ccx = caus.getContext('2d'); cimg = ccx.createImageData(caus.width, caus.height);

    const L0 = clamp(W * .34, 240, 520), at = (p) => p * (WORLD - H) + H * .5;
    sharks = [
      { x: W * .2, by: H * .34, y: H * .34, len: L0, dir: 1, v: 34, fog: .2, ph: 0 },
      { x: W * .8, by: H * .5, y: H * .5, len: L0 * .5, dir: -1, v: 24, fog: .5, ph: 2 },
      { x: W * .5, by: H * .42, y: H * .42, len: L0 * .3, dir: 1, v: 16, fog: .72, ph: 4 }
    ];
    school = mkSchool(clamp(Math.round(W * H / 16000), 40, 110), H / 2);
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
      sub: { x: -Ss, y: at(.46), s: Ss, dir: 1, v: 38, b: [], bt: 0 },
      squid: { x: W * .7, y: at(.56), len: clamp(W * .3, 220, 420), dir: -1, v: 20, ph: 0 },
      siph: { x: W * .2, y: at(.665), h: H * .95, ph: rand(0, 6) },
      angler: { x: W * .3, y: at(.74), s: clamp(W * .13, 90, 180), dir: 1, v: 14, ph: 0 },
      gulper: { x: W * .8, y: at(.82), len: clamp(W * .3, 220, 420), dir: -1, v: 22, ph: 1 }
    };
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
      if (++gf > 150 && ft > 24) {
        gf = 0;
        if (Q < 1) Q = 1;
        else if (scaleDown > .56) { scaleDown = Math.max(.56, scaleDown - .15); setRes(); }
        else Q = 2;
      }
    }
    mx += (tx - mx) * .04; my += (ty - my) * .04;
    const dif = (camT - cam) * clamp(dt * 6), cap = H * 1.6 * dt;     // the camera glides down, never faster than 1.6 screens a second
    cam = still ? camT : cam + Math.sign(dif) * Math.min(Math.abs(dif), cap);
    prog = cam / (WORLD - H); lit = clamp(1 - prog / .32); dark = clamp(prog / .78);
    ctx.setTransform(R, 0, 0, R, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    water(); surface(); rays(); caustics();

    const fadeA = clamp(1 - cam / (H * 1.15));
    const put = (c, f, sf, a) => { ctx.globalAlpha = a; ctx.drawImage(c, -30 - mx * f, -20 - my * f / 2 - cam * sf, W + 60, H + 40); ctx.globalAlpha = 1; };
    if (cam < H * 1.8) {                                              // sunlit zone: reef, sharks, schools
      if (fadeA > .01) put(far, 10, .5, fadeA);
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
    ctx.fillStyle = `rgba(1,6,14,${dark * .5})`; ctx.fillRect(0, 0, W, H);   // deeper = darker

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
    ctx.restore();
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
