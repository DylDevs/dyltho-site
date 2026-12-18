/* js/space.js - procedural deep-space backdrop drawn on <canvas id="space"> */
(() => {
  const cv = document.getElementById('space'), ctx = cv.getContext('2d');
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const rand = (a, b) => a + Math.random() * (b - a);
  const mix = (a, b, t) => a + (b - a) * t;
  const clamp = (v) => Math.min(1, Math.max(0, v));
  const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

  /* ---- cloud-like noise (value noise stacked into fbm) ---- */
  const grid = Float32Array.from({ length: 65536 }, Math.random);
  const g = (i, j) => grid[((j & 255) << 8) | (i & 255)];
  function vnoise(x, y) {
    const i = Math.floor(x), j = Math.floor(y), u = smooth(0, 1, x - i), v = smooth(0, 1, y - j);
    return mix(mix(g(i, j), g(i + 1, j), u), mix(g(i, j + 1), g(i + 1, j + 1), u), v);
  }
  function fbm(x, y, o = 5) {
    let s = 0, a = .5;
    for (let k = 0; k < o; k++) { s += a * vnoise(x, y); x *= 2; y *= 2; a /= 2; }
    return s;
  }

  let W, H, D, bg, stars, gas, sea, bh, nova = null, novaIn = 4, meteors = [], meteorIn = 2;
  let time = 0, mx = 0, my = 0, tx = 0, ty = 0, last = performance.now();

  /* ---- background: base colour, warped-noise nebula, dust lanes, Milky Way band ---- */
  function paintBackground(x) {
    x.scale(D, D);
    const base = x.createLinearGradient(0, 0, W, H);
    base.addColorStop(0, '#04050d'); base.addColorStop(.5, '#0a0b1a'); base.addColorStop(1, '#120a24');
    x.fillStyle = base; x.fillRect(0, 0, W, H);

    const w = Math.ceil(W / 4), h = Math.ceil(H / 4), o = document.createElement('canvas');
    o.width = w; o.height = h;
    const ox = o.getContext('2d'), im = ox.createImageData(w, h), d = im.data;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const u = i / w, v = j / h, sx = u * 3.2 * W / H, sy = v * 3.2;
      const q1 = fbm(sx, sy), q2 = fbm(sx + 5.2, sy + 1.3);
      const n = fbm(sx + 3 * q1, sy + 3 * q2);                 // warped = wispy, gas-like shapes
      const m = fbm(sx * .8 + 9, sy * .8 + 3, 4);              // picks the colour
      const band = Math.exp(-Math.pow((v - (.88 - .72 * u)) / .22, 2));
      const dust = smooth(.5, .72, fbm(sx * 1.4 + 20, sy * 1.4, 4));
      const teal = clamp((.5 - m) * 1.6) * .55, hot = smooth(.62, .8, n);
      const r = mix(mix(mix(70, 210, m), 40, teal), 255, hot);
      const gr = mix(mix(mix(40, 60, m), 170, teal), 175, hot);
      const b = mix(mix(mix(190, 150, m), 210, teal), 120, hot);
      const k = (j * w + i) * 4, a = smooth(.42, .72, n) * (.2 + .9 * band) * (1 - .35 * dust);
      d[k] = r * (1 - .6 * dust); d[k + 1] = gr * (1 - .6 * dust); d[k + 2] = b * (1 - .6 * dust); d[k + 3] = a * 210;
    }
    ox.putImageData(im, 0, 0);
    x.imageSmoothingQuality = 'high'; x.drawImage(o, 0, 0, W, H);

    for (let k = 0; k < W * H / 700; k++) {                    // dense star dust along the band
      const t = Math.random(), off = (Math.random() + Math.random() + Math.random() - 1.5) * H * .22;
      x.fillStyle = `rgba(210,220,255,${rand(.1, .55)})`; x.fillRect(t * W, H * (.88 - .72 * t) + off, .9, .9);
    }
  }

  /* ---- planets: every pixel of a sphere is lit and coloured by maths ---- */
  function sphere(R, shade, atmo) {
    const s = Math.ceil(R * 2), c = document.createElement('canvas'); c.width = c.height = s;
    const x = c.getContext('2d'), im = x.createImageData(s, s), d = im.data;
    for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) {
      const nx = (i - R) / R, ny = (j - R) / R, q = nx * nx + ny * ny; if (q >= 1) continue;
      const nz = Math.sqrt(1 - q), L = Math.max(0, -.62 * nx - .38 * ny + .68 * nz);
      const lit = Math.pow(L, .7) * 1.1 + .02, rim = Math.pow(1 - nz, 3) * L * 1.2;
      const col = shade(nx, ny, nz), k = (j * s + i) * 4;
      for (let t = 0; t < 3; t++) d[k + t] = col[t] * lit + atmo[t] * rim;
      d[k + 3] = clamp((1 - Math.sqrt(q)) * R) * 255;
    }
    x.putImageData(im, 0, 0); return c;
  }
  function ring(x, R, front) {
    x.save(); x.translate(x.canvas.width / 2, x.canvas.height / 2);
    for (let k = 1.35; k < 2.2; k += .012) {
      if (k > 1.78 && k < 1.84) continue;                        // Cassini-style gap
      x.strokeStyle = `rgba(226,200,160,${.1 + .5 * vnoise(k * 40, 3)})`; x.lineWidth = R * .014 + .6;
      x.beginPath(); x.ellipse(0, 0, R * k, R * k * .28, 0, front ? 0 : Math.PI, front ? Math.PI : Math.PI * 2); x.stroke();
    }
    x.restore();
  }
  const gasShade = (nx, ny, nz) => {
    const y = ny * .94 + nz * .34, t = .5 + .5 * Math.sin(y * 16 + 4 * fbm(nx * 1.5 + y * 2, y * 7, 4));
    const f = .85 + .3 * fbm(nx * 6, y * 28, 3);
    return [mix(150, 236, t) * f, mix(95, 198, t) * f, mix(60, 150, t) * f];
  };
  const seaShade = (nx, ny) => {
    const e = fbm(nx * 2.3 + 3, ny * 2.3 + 1, 5), c = smooth(.5, .7, fbm(nx * 3.4 + 8, ny * 3.4 + 2, 5));
    const base = e > .56 ? [86, 120, 66] : [18, 60, 140];
    return base.map((v) => mix(v, 245, c * .85));
  };

  function build() {
    D = Math.min(devicePixelRatio || 1, 2); W = innerWidth; H = innerHeight;
    cv.width = W * D; cv.height = H * D;
    const U = Math.min(W, H);
    bg = document.createElement('canvas'); bg.width = W * D; bg.height = H * D; paintBackground(bg.getContext('2d'));

    const SC = ['155,176,255', '202,215,255', '248,247,255', '255,244,234', '255,210,161', '255,160,77'];
    stars = Array.from({ length: Math.round(W * H / 3500) }, () => {
      const m = Math.pow(Math.random(), 3.2);
      return { x: Math.random() * W, y: Math.random() * H, z: Math.random(), r: .5 + m * 1.8, a: .4 + m * .6,
        p: rand(0, 6.28), f: rand(.6, 2.2), c: SC[Math.floor(Math.pow(Math.random(), 1.5) * 6)] };
    });

    const R1 = Math.min(140, Math.max(60, U * .13)) * D, S = Math.ceil(R1 * 5);
    gas = document.createElement('canvas'); gas.width = gas.height = S;
    const gx = gas.getContext('2d');
    ring(gx, R1, false); gx.drawImage(sphere(R1, gasShade, [255, 190, 120]), S / 2 - R1, S / 2 - R1); ring(gx, R1, true);
    sea = sphere(Math.min(60, Math.max(28, U * .055)) * D, seaShade, [90, 160, 255]);

    bh = { x: W * .8, y: H * .78, r: Math.max(34, U * .07),
      p: Array.from({ length: 700 }, () => ({ a: rand(0, 6.28), d: mix(1.25, 3.6, Math.pow(Math.random(), 1.4)), s: rand(.6, 1.6) })) };
  }

  /* ---- per-frame drawing ---- */
  function drawStars() {
    for (const s of stars) {
      const x = ((s.x + time * (1.5 + s.z * 5) + mx * s.z * 26) % W + W) % W, y = s.y + my * s.z * 26;
      const a = s.a * (.72 + .28 * Math.sin(time * s.f + s.p));
      if (s.r > 1.4) {
        const gr = ctx.createRadialGradient(x, y, 0, x, y, s.r * 7);
        gr.addColorStop(0, `rgba(${s.c},${a * .5})`); gr.addColorStop(1, `rgba(${s.c},0)`);
        ctx.fillStyle = gr; ctx.fillRect(x - s.r * 7, y - s.r * 7, s.r * 14, s.r * 14);
        if (s.r > 1.9) {                                          // diffraction spikes on the brightest stars
          ctx.strokeStyle = `rgba(${s.c},${a * .45})`; ctx.lineWidth = .7; ctx.beginPath();
          ctx.moveTo(x - s.r * 9, y); ctx.lineTo(x + s.r * 9, y); ctx.moveTo(x, y - s.r * 9); ctx.lineTo(x, y + s.r * 9); ctx.stroke();
        }
      }
      ctx.fillStyle = `rgba(${s.c},${a})`; ctx.beginPath(); ctx.arc(x, y, s.r * .55, 0, 7); ctx.fill();
    }
  }

  function planet(sp, cx, cy, z, rot) {
    ctx.save(); ctx.translate(cx + mx * z * 40, cy + Math.sin(time * .3 + cx) * 6 + my * z * 40); ctx.rotate(rot);
    ctx.drawImage(sp, -sp.width / 2 / D, -sp.height / 2 / D, sp.width / D, sp.height / D); ctx.restore();
  }

  function blackHole(dt) {
    const { r, p } = bh;
    ctx.save(); ctx.translate(bh.x + mx * 14, bh.y + my * 14);
    ctx.globalCompositeOperation = 'lighter';
    const gl = ctx.createRadialGradient(0, 0, r, 0, 0, r * 5);
    gl.addColorStop(0, 'rgba(255,140,50,.30)'); gl.addColorStop(1, 'rgba(255,140,50,0)');
    ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(0, 0, r * 5, 0, 7); ctx.fill();
    ctx.rotate(-.2);
    if (!still) for (const q of p) q.a += dt * 2.2 / Math.pow(q.d, 1.5);   // inner gas orbits faster
    const disk = (far) => {
      for (const q of p) {
        const s = Math.sin(q.a); if ((s < 0) !== far) continue;
        const t = (q.d - 1.25) / 2.35, b = clamp((1.15 - t * .8) * (1 + .7 * -Math.cos(q.a)) * .55);
        ctx.fillStyle = `rgba(255,${mix(235, 70, t)},${mix(190, 30, t)},${b})`;
        ctx.fillRect(Math.cos(q.a) * q.d * r, s * q.d * r * .17, q.s * 1.6, q.s * 1.1);
      }
    };
    disk(true);                                                   // far side of the disk, behind the hole
    ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = '#000';
    ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill();          // the event horizon
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = 'rgba(255,170,80,.08)'; ctx.lineWidth = r * .5; ctx.beginPath(); ctx.arc(0, 0, r * 1.3, 0, 7); ctx.stroke();
    ctx.shadowBlur = r * .5; ctx.shadowColor = '#ff9a3c'; ctx.strokeStyle = 'rgba(255,225,180,.95)'; ctx.lineWidth = r * .07;
    ctx.beginPath(); ctx.arc(0, 0, r * 1.06, 0, 7); ctx.stroke(); ctx.shadowBlur = 0;   // photon ring
    disk(false);                                                  // near side crosses in front
    ctx.restore();
  }

  function novaFx(dt) {
    if (!nova) {
      if (!still && (novaIn -= dt) <= 0)
        nova = { x: rand(.08, .5) * W, y: rand(.08, .4) * H, t: 0, p: Array.from({ length: 90 }, () => ({ a: rand(0, 6.28), v: rand(30, 170), l: rand(.4, 1) })) };
      return;
    }
    const t = (nova.t += dt), k = t / 9;
    if (k >= 1) { nova = null; novaIn = rand(10, 22); return; }
    const f = Math.exp(-Math.pow((t - 1.3) / .9, 2)), R = 14 + f * 150;
    ctx.save(); ctx.translate(nova.x, nova.y); ctx.globalCompositeOperation = 'lighter';
    const gr = ctx.createRadialGradient(0, 0, 0, 0, 0, R);
    gr.addColorStop(0, `rgba(255,255,255,${.4 + f * .6})`); gr.addColorStop(.25, `rgba(190,170,255,${.5 * f + .1})`); gr.addColorStop(1, 'rgba(124,92,255,0)');
    ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(0, 0, R, 0, 7); ctx.fill();
    ctx.strokeStyle = `rgba(220,225,255,${f * .8})`; ctx.lineWidth = 1.2;
    for (const a of [0, 1.5708, .7854, 2.356]) {
      const L = (a % 1.5708 ? 90 : 260) * f + 10;
      ctx.beginPath(); ctx.moveTo(-Math.cos(a) * L, -Math.sin(a) * L); ctx.lineTo(Math.cos(a) * L, Math.sin(a) * L); ctx.stroke();
    }
    if (t > 1) {                                                  // shockwave + debris
      ctx.lineWidth = 2 + k * 14; ctx.strokeStyle = `hsla(${215 - k * 190},90%,${72 - k * 25}%,${(1 - k) * .45})`;
      ctx.beginPath(); ctx.arc(0, 0, (t - 1) * 85, 0, 7); ctx.stroke();
      for (const p of nova.p) {
        const d = p.v * (t - 1); ctx.fillStyle = `rgba(255,${200 - k * 100},150,${(1 - k) * p.l})`;
        ctx.fillRect(Math.cos(p.a) * d, Math.sin(p.a) * d, 1.6, 1.6);
      }
    }
    ctx.restore();
  }

  function meteorFx(dt) {
    if (!still && (meteorIn -= dt) <= 0) {
      meteorIn = rand(2.5, 7); const a = rand(.35, .75);
      meteors.push({ x: rand(0, W), y: rand(-20, H * .4), vx: Math.cos(a) * 900, vy: Math.sin(a) * 900, l: 0 });
    }
    ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round'; ctx.lineWidth = 1.8;
    meteors = meteors.filter((m) => (m.l += dt) < 1.1);
    for (const m of meteors) {
      m.x += m.vx * dt; m.y += m.vy * dt;
      const f = 1 - m.l / 1.1, ex = m.x - m.vx * .16, ey = m.y - m.vy * .16;
      const gr = ctx.createLinearGradient(m.x, m.y, ex, ey);
      gr.addColorStop(0, `rgba(255,255,255,${f})`); gr.addColorStop(1, 'rgba(124,92,255,0)');
      ctx.strokeStyle = gr; ctx.beginPath(); ctx.moveTo(m.x, m.y); ctx.lineTo(ex, ey); ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  function frame(now) {
    const dt = Math.min(.05, (now - last) / 1000); last = now; time += dt;
    mx += (tx - mx) * .04; my += (ty - my) * .04;
    ctx.setTransform(D, 0, 0, D, 0, 0); ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(bg, 0, 0, W, H);
    drawStars();
    planet(gas, W * .82, H * .26, .5, -.3);
    planet(sea, W * .1, H * .72, .8, 0);
    blackHole(dt); novaFx(dt); meteorFx(dt);
    if (!still) requestAnimationFrame(frame);
  }

  addEventListener('mousemove', (e) => { tx = e.clientX / W - .5; ty = e.clientY / H - .5; });
  let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { build(); if (still) frame(performance.now()); }, 200); });
  build(); requestAnimationFrame(frame);
})();
