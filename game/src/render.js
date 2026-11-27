// Ridge Runner — the canvas renderer. A pseudo-3D chase view: the sky and the
// ridge silhouettes, a scanline ground (patchwork fields, a winding river, a
// road), projected rings and runways, the aircraft drawn big in the lower centre,
// and a lit HUD (compass tape, altitude, speed, throttle, fuel, attitude,
// ring progress). Everything is drawn from the world state, so a screenshot is
// exactly what a player sees.
import { SCREEN_TITLE, SCREEN_PLAY, SCREEN_PAUSED, SCREEN_OVER, SCREEN_WIN, COURSE_LENGTH } from './config.js';
import { groundColour, groundHeight, riverX, roadX, townBlocks, ridgeHeight } from './terrain.js';
import { createRandom } from './random.js';

const FT_TO_M = 0.3048;
const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace';
const SANS = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const clouds = [];
  const town = townBlocks();
  let W = 1280;
  let H = 720;
  let particles = [];
  let time = 0;
  // Per-frame projection constants, set at the top of draw() so project()
  // does not recompute the same sines and cosines for every point it maps.
  let projCache = null;

  // Clouds are fixed in the world, spread along the course.
  {
    const rand = createRandom(777);
    for (let i = 0; i < 26; i += 1) {
      clouds.push({
        s: 400 + rand() * 11800,
        x: (rand() - 0.5) * 3600,
        y: 3200 + rand() * 3200,
        r: 90 + rand() * 190,
      });
    }
  }

  function resize() {
    W = canvas.width;
    H = canvas.height;
  }

  function focal() {
    return H * 1.05;
  }

  // Blend two #rrggbb colours: t = 0 is `a`, t = 1 is `b`.
  function mixHex(a, b, t) {
    const pa = parseInt(a.slice(1), 16);
    const pb = parseInt(b.slice(1), 16);
    const r = Math.round(((pa >> 16) & 255) + (((pb >> 16) & 255) - ((pa >> 16) & 255)) * t);
    const g = Math.round(((pa >> 8) & 255) + (((pb >> 8) & 255) - ((pa >> 8) & 255)) * t);
    const bl = Math.round((pa & 255) + ((pb & 255) - (pa & 255)) * t);
    return `rgb(${r},${g},${bl})`;
  }

  function horizonY(state) {
    return H * 0.42 - state.pitch * 3.2;
  }

  // Project a world point to the screen. Returns null when behind the camera.
  // Uses the per-frame constants draw() sets (same state, same frame).
  function project(state, s, x, yFt) {
    const p = projCache;
    const relS = s - state.s;
    const relX = x - state.x;
    const relY = yFt * FT_TO_M - p.camH;
    // Rotate by heading so the view follows the nose.
    const fwd = relS * p.cosH + relX * p.sinH;
    const lat = -relS * p.sinH + relX * p.cosH;
    if (fwd < 8) return null;
    const sx = W / 2 + (lat * p.f) / fwd;
    const sy = p.hy - ((relY - fwd * p.pitchRad) * p.f) / fwd;
    return { x: sx, y: sy, depth: fwd, scale: p.f / fwd };
  }

  function burst(x, y, colour, count, speed) {
    for (let i = 0; i < count; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.4 + Math.random() * 0.8);
      particles.push({
        x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 30,
        life: 0.7 + Math.random() * 0.5, max: 1.2, colour, size: 2 + Math.random() * 3,
      });
    }
  }

  function ringBurst(sx, sy) {
    burst(sx, sy, '#ffd34d', 26, 260);
    burst(sx, sy, '#fff3c4', 12, 160);
  }

  function smoke(x, y) {
    for (let i = 0; i < 10; i += 1) {
      particles.push({
        x: x + (Math.random() - 0.5) * 60, y: y + (Math.random() - 0.5) * 10,
        vx: (Math.random() - 0.5) * 40, vy: -20 - Math.random() * 30,
        life: 0.9 + Math.random() * 0.6, max: 1.5, colour: '#cfd4d8', size: 5 + Math.random() * 7,
      });
    }
  }

  function updateParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const p = particles[i];
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy -= 20 * dt;
      if (p.life <= 0) particles.splice(i, 1);
    }
  }

  function drawParticles() {
    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.max);
      ctx.fillStyle = p.colour;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawSky(state) {
    const pal = state.mission.sky;
    const hy = horizonY(state);
    const grad = ctx.createLinearGradient(0, 0, 0, Math.max(hy + 1, H));
    grad.addColorStop(0, pal.top);
    grad.addColorStop(0.55, pal.mid);
    grad.addColorStop(1, pal.low);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, Math.max(hy + 1, 1));
    // Sun / moon.
    const sunX = W * 0.78 - state.heading * 2.2;
    const sunY = hy - H * 0.2;
    ctx.save();
    ctx.globalAlpha = 0.9;
    const glow = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 90);
    glow.addColorStop(0, pal.sun);
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 90, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = pal.sun;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    // Ground base colour below the horizon (overdrawn by the scanlines).
    ctx.fillStyle = pal.fieldA || '#5d8a4e';
    ctx.fillRect(0, Math.max(hy, 0), W, H - Math.max(hy, 0));
  }

  function drawRidges(state) {
    const hy = horizonY(state);
    const layers = [
      { colour: 'rgba(58, 74, 110, 0.85)', height: 0.34, shift: 0.5 },
      { colour: 'rgba(38, 52, 84, 0.95)', height: 0.22, shift: 1.0 },
    ];
    for (const layer of layers) {
      ctx.fillStyle = layer.colour;
      ctx.beginPath();
      ctx.moveTo(0, hy + 1);
      for (let sx = 0; sx <= W; sx += 16) {
        const angle = ((sx - W / 2) / focal()) * 1.4 + (state.heading * Math.PI) / 180 * layer.shift;
        const peak = ridgeHeight(angle) * H * layer.height;
        ctx.lineTo(sx, hy - peak);
      }
      ctx.lineTo(W, hy + 1);
      ctx.closePath();
      ctx.fill();
    }
  }

  function drawClouds(state) {
    ctx.save();
    for (const c of clouds) {
      const p = project(state, c.s, c.x, c.y);
      if (!p || p.depth > 9000) continue;
      const r = c.r * p.scale;
      if (r < 4) continue;
      ctx.globalAlpha = Math.min(0.85, 900 / p.depth + 0.25);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, r, r * 0.36, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(p.x - r * 0.4, p.y + r * 0.08, r * 0.6, r * 0.28, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // The ground: a projected world-space grid — each cell is a quad at its
  // real height, so the patchwork fields, the river and the road converge
  // toward the horizon instead of lying flat, and the valley sides rise.
  // The old horizontal bands run underneath as a full-width base (the grid
  // only spans the valley floor), and the same terrain function colours both,
  // so there is no seam between them.
  function drawGround(state) {
    const hy = horizonY(state);
    if (hy >= H) return;
    const pal = state.mission.ground;
    const camH = Math.max(state.altitude * FT_TO_M, 3);
    const f = focal();
    const bands = 80;
    const cells = 20;
    for (let i = 0; i < bands; i += 1) {
      const t0 = i / bands;
      const t1 = (i + 1) / bands;
      const y0 = hy + (H - hy) * Math.pow(t0, 1.55);
      const y1 = hy + (H - hy) * Math.pow(t1, 1.55);
      if (y1 <= hy + 1) continue;
      const yMid = (y0 + y1) / 2;
      const depth = (camH * f) / Math.max(2, yMid - hy);
      const worldS = state.s + depth;
      const halfWidth = (W / 2) * (depth / f) * 1.15;
      // Atmospheric haze: far ground fades toward the sky's low colour.
      const haze = Math.min(0.55, depth / 9000);
      for (let j = 0; j < cells; j += 1) {
        const fx0 = j / cells;
        const fx1 = (j + 1) / cells;
        const sx0 = (W / 2 - halfWidth) + (2 * halfWidth) * fx0;
        const sx1 = (W / 2 - halfWidth) + (2 * halfWidth) * fx1;
        const midX = (sx0 + sx1) / 2;
        // Lateral world position of this cell, shifted by the heading.
        const worldX = state.x + ((midX - W / 2) * depth) / f - state.heading * depth * 0.011;
        ctx.fillStyle = mixHex(groundColour(worldS, worldX, pal), state.mission.sky.low, haze);
        ctx.fillRect(Math.max(0, sx0), y0, Math.min(W, sx1) - Math.max(0, sx0), y1 - y0 + 1);
      }
    }
    // Perspective grid over the valley floor: far rows first so nearer quads
    // overdraw them. Each corner is projected at its true ground height, so
    // the fields converge, the river winds in perspective and the valley
    // sides climb. Rows near the camera use smaller cells: a 250 m cell
    // right under the nose would cover half the frame as one flat colour.
    const sStart = Math.max(0, state.s - 300);
    const sEnd = state.s + 5000;
    const xMin = -700;
    const xMax = 700;
    let s = sEnd;
    while (s > sStart) {
      const depth = s - state.s;
      const sStep = depth < 1500 ? 125 : 250;
      const xStep = depth < 1500 ? 88 : 175;
      const s0 = Math.max(sStart, s - sStep);
      for (let x = xMin; x < xMax; x += xStep) {
        const x1 = x + xStep;
        const c00 = project(state, s0, x, groundHeight(s0, x));
        const c10 = project(state, s, x, groundHeight(s, x));
        const c11 = project(state, s, x1, groundHeight(s, x1));
        const c01 = project(state, s0, x1, groundHeight(s0, x1));
        if (!c00 || !c10 || !c11 || !c01) continue;
        const top = Math.min(c00.y, c10.y, c11.y, c01.y);
        const bottom = Math.max(c00.y, c10.y, c11.y, c01.y);
        if (bottom < hy - 1 || top > H + 1) continue;
        const cellDepth = (c00.depth + c11.depth) / 2;
        const haze = Math.min(0.55, cellDepth / 9000);
        ctx.fillStyle = mixHex(groundColour((s0 + s) / 2, (x + x1) / 2, pal), state.mission.sky.low, haze);
        ctx.beginPath();
        ctx.moveTo(c00.x, c00.y);
        ctx.lineTo(c10.x, c10.y);
        ctx.lineTo(c11.x, c11.y);
        ctx.lineTo(c01.x, c01.y);
        ctx.closePath();
        ctx.fill();
      }
      s = s0;
    }
    if (state.mission.id === 'canyon') drawCanyonWalls(state);
  }

  // Canyon Thread only: vertical rock faces flanking the course, drawn as
  // projected quads between course rows, so the golden-hour sortie really
  // flies between walls. Strata bands alternate by row; haze by depth.
  function drawCanyonWalls(state) {
    const pal = state.mission.ground;
    const strata = ['#7a5a38', '#8a6a44', '#5f4630'];
    for (const side of [-1, 1]) {
      const wx = side * 680;
      const sStart = Math.max(0, state.s - 100);
      const sEnd = state.s + 4000;
      const sStep = 250;
      for (let s = sEnd - sStep; s >= sStart; s -= sStep) {
        const s1 = s + sStep;
        const base0 = groundHeight(s, wx);
        const base1 = groundHeight(s1, wx);
        const top0 = base0 + 1900;
        const top1 = base1 + 1900;
        const a = project(state, s, wx, base0);
        const b = project(state, s1, wx, base1);
        const c = project(state, s1, wx, top1);
        const d = project(state, s, wx, top0);
        if (!a || !b || !c || !d) continue;
        const top = Math.min(a.y, b.y, c.y, d.y);
        const bottom = Math.max(a.y, b.y, c.y, d.y);
        if (bottom < horizonY(state) - 1 || top > H + 1) continue;
        const depth = (a.depth + c.depth) / 2;
        const haze = Math.min(0.55, depth / 9000);
        const band = strata[Math.floor(s / sStep) % strata.length];
        ctx.fillStyle = mixHex(band, state.mission.sky.low, haze);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.lineTo(c.x, c.y);
        ctx.lineTo(d.x, d.y);
        ctx.closePath();
        ctx.fill();
        // Sunlit rim along the wall top.
        ctx.strokeStyle = mixHex('#e8b878', state.mission.sky.low, haze);
        ctx.lineWidth = Math.max(1, 2.5 * d.scale);
        ctx.beginPath();
        ctx.moveTo(d.x, d.y);
        ctx.lineTo(c.x, c.y);
        ctx.stroke();
      }
    }
  }

  function drawTown(state) {
    for (const b of town) {
      const p = project(state, b.s, b.x, 0);
      if (!p || p.depth > 5000) continue;
      const w = b.w * p.scale;
      const d = b.d * p.scale;
      const hgt = b.h * p.scale;
      if (w < 2) continue;
      ctx.fillStyle = '#8a8f96';
      ctx.fillRect(p.x - w / 2, p.y - hgt, w, hgt);
      ctx.fillStyle = '#5d6167';
      ctx.beginPath();
      ctx.moveTo(p.x - w / 2, p.y - hgt);
      ctx.lineTo(p.x, p.y - hgt - d * 0.6);
      ctx.lineTo(p.x + w / 2, p.y - hgt);
      ctx.closePath();
      ctx.fill();
    }
  }

  function drawRunway(state, s0, s1, label) {
    const corners = [
      project(state, s0, -22, 0),
      project(state, s0, 22, 0),
      project(state, s1, 22, 0),
      project(state, s1, -22, 0),
    ];
    if (corners.some((c) => c === null)) return;
    if (corners.every((c) => c.y < -40 || c.y > H + 40)) return;
    ctx.fillStyle = '#2c2c31';
    ctx.beginPath();
    ctx.moveTo(corners[0].x, corners[0].y);
    for (let i = 1; i < 4; i += 1) ctx.lineTo(corners[i].x, corners[i].y);
    ctx.closePath();
    ctx.fill();
    // Centreline dashes.
    ctx.fillStyle = '#f2f2ee';
    for (let s = s0 + 40; s < s1 - 20; s += 90) {
      const a = project(state, s, -1.2, 0.4);
      const b = project(state, s + 42, -1.2, 0.4);
      const c = project(state, s + 42, 1.2, 0.4);
      const d = project(state, s, 1.2, 0.4);
      if (!a || !b || !c || !d) continue;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.lineTo(c.x, c.y);
      ctx.lineTo(d.x, d.y);
      ctx.closePath();
      ctx.fill();
    }
    // Threshold bars and the runway number at the near end. The number is
    // ~9 m tall in the world, so it scales with distance like the strip.
    const t = project(state, s0 + 30, 0, 0.4);
    if (t && t.scale > 0.02) {
      ctx.fillStyle = '#f2f2ee';
      ctx.font = `bold ${Math.max(8, 9 * t.scale)}px ${SANS}`;
      ctx.textAlign = 'center';
      ctx.fillText(label, t.x, t.y - 5 * t.scale);
    }
    // Edge lights: bright dots along both sides so the strip reads from the air.
    for (let s = s0 + 20; s < s1 - 10; s += 110) {
      for (const side of [-22, 22]) {
        const p = project(state, s, side, 0.6);
        if (!p || p.y < 0 || p.y > H) continue;
        const r = Math.max(1.5, 3.2 * p.scale);
        ctx.fillStyle = '#ffe9a8';
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function drawRings(state) {
    const next = state.rings.find((r) => !r.hit && r.s > state.s);
    const sorted = [...state.rings].sort((a, b) => b.s - a.s);
    for (const ring of sorted) {
      if (ring.hit || ring.s < state.s - 30) continue;
      const p = project(state, ring.s, ring.x, ring.y);
      if (!p || p.depth > 6000) continue;
      const rx = ring.r * p.scale;
      if (rx < 3) continue;
      const isNext = ring === next;
      const pulse = isNext ? 1 + 0.07 * Math.sin(time * 5) : 1;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.scale(pulse, pulse * 0.94);
      ctx.lineWidth = Math.max(2, rx * 0.16);
      ctx.strokeStyle = isNext ? '#ffd34d' : 'rgba(255, 211, 77, 0.45)';
      ctx.shadowColor = '#ffbf1f';
      ctx.shadowBlur = isNext ? 22 : 6;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.lineWidth = Math.max(1, rx * 0.05);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
      ctx.beginPath();
      ctx.arc(0, 0, rx * 0.82, 0, Math.PI * 2);
      ctx.stroke();
      if (isNext) {
        ctx.fillStyle = '#fff3c4';
        ctx.font = `bold ${Math.max(11, rx * 0.28)}px ${SANS}`;
        ctx.textAlign = 'center';
        ctx.fillText(`${Math.round(p.depth)} m`, 0, -rx - 10);
      }
      ctx.restore();
    }
  }

  // The aircraft, drawn big in the lower centre, banked with the roll.
  function drawAircraft(state) {
    const cx = W / 2;
    const cy = H * 0.64 - state.pitch * 1.1;
    const size = Math.min(W, H) * 0.36;
    const rollRad = (state.roll * Math.PI) / 180;
    const flicker = 0.75 + Math.random() * 0.5;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rollRad * 0.85);
    ctx.scale(size / 220, size / 220);
    // Afterburner flame.
    if (state.throttle > 0.25 && !state.onGround) {
      const len = (30 + state.throttle * 55) * flicker * (state.afterburner ? 1.6 : 1);
      const grad = ctx.createLinearGradient(-118, 0, -118 - len, 0);
      grad.addColorStop(0, 'rgba(255, 220, 120, 0.95)');
      grad.addColorStop(0.5, 'rgba(255, 140, 40, 0.8)');
      grad.addColorStop(1, 'rgba(255, 80, 20, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(-112, -7);
      ctx.lineTo(-118 - len, 0);
      ctx.lineTo(-112, 7);
      ctx.closePath();
      ctx.fill();
    }
    // Wings (swept, far side darker).
    ctx.fillStyle = '#5a6270';
    ctx.beginPath();
    ctx.moveTo(-30, -6);
    ctx.lineTo(-95, -58);
    ctx.lineTo(-108, -52);
    ctx.lineTo(-48, 4);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#7d8593';
    ctx.beginPath();
    ctx.moveTo(-30, 6);
    ctx.lineTo(-95, 62);
    ctx.lineTo(-108, 56);
    ctx.lineTo(-48, -4);
    ctx.closePath();
    ctx.fill();
    // Tail fins.
    ctx.fillStyle = '#4c5563';
    ctx.beginPath();
    ctx.moveTo(-88, -4);
    ctx.lineTo(-118, -34);
    ctx.lineTo(-126, -30);
    ctx.lineTo(-102, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#6a7280';
    ctx.beginPath();
    ctx.moveTo(-88, 4);
    ctx.lineTo(-118, 36);
    ctx.lineTo(-126, 32);
    ctx.lineTo(-102, 0);
    ctx.closePath();
    ctx.fill();
    // Fuselage.
    const body = ctx.createLinearGradient(0, -16, 0, 16);
    body.addColorStop(0, '#e8ebee');
    body.addColorStop(0.45, '#c9ced6');
    body.addColorStop(1, '#878e9a');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(108, 0);
    ctx.quadraticCurveTo(70, -15, 10, -14);
    ctx.lineTo(-105, -9);
    ctx.lineTo(-118, -4);
    ctx.lineTo(-118, 4);
    ctx.lineTo(-105, 9);
    ctx.lineTo(10, 14);
    ctx.quadraticCurveTo(70, 15, 108, 0);
    ctx.closePath();
    ctx.fill();
    // Gold cheatline.
    ctx.strokeStyle = '#d9a441';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(96, -4);
    ctx.quadraticCurveTo(40, -9, -100, -5);
    ctx.stroke();
    // Canopy (lit glass).
    const glass = ctx.createLinearGradient(28, -14, 78, -2);
    glass.addColorStop(0, '#9fd8ff');
    glass.addColorStop(0.5, '#3d7fb8');
    glass.addColorStop(1, '#123a5c');
    ctx.fillStyle = glass;
    ctx.beginPath();
    ctx.moveTo(34, -13);
    ctx.quadraticCurveTo(58, -17, 82, -6);
    ctx.quadraticCurveTo(60, -2, 34, -4);
    ctx.closePath();
    ctx.fill();
    // Canopy glint: a bright streak so the glass reads as glass, not paint.
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(44, -12);
    ctx.lineTo(66, -8);
    ctx.stroke();
    // Engine intake under the nose and a gold tail flash.
    ctx.fillStyle = '#2c313a';
    ctx.beginPath();
    ctx.ellipse(62, 10, 16, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#d9a441';
    ctx.beginPath();
    ctx.moveTo(-104, -8);
    ctx.lineTo(-116, -26);
    ctx.lineTo(-110, -27);
    ctx.lineTo(-98, -9);
    ctx.closePath();
    ctx.fill();
    // Panel lines and rivets.
    ctx.strokeStyle = 'rgba(60, 66, 76, 0.5)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(20, -13);
    ctx.lineTo(20, 13);
    ctx.moveTo(-30, -12);
    ctx.lineTo(-30, 12);
    ctx.moveTo(-80, -10);
    ctx.lineTo(-80, 10);
    ctx.stroke();
    // Tail number.
    ctx.fillStyle = '#2c313a';
    ctx.font = 'bold 11px ' + SANS;
    ctx.textAlign = 'center';
    ctx.fillText('RR-01', -58, -18);
    // Navigation lights.
    const blink = Math.sin(time * 6) > 0;
    ctx.fillStyle = '#ff3b30';
    ctx.beginPath();
    ctx.arc(-100, -56, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#34e07a';
    ctx.beginPath();
    ctx.arc(-100, 58, 3, 0, Math.PI * 2);
    ctx.fill();
    if (blink) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(-118, 0, 3.4, 0, Math.PI * 2);
      ctx.fill();
    }
    // Landing gear while on the ground.
    if (state.onGround) {
      ctx.strokeStyle = '#2c313a';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(52, 12);
      ctx.lineTo(52, 26);
      ctx.moveTo(-72, 10);
      ctx.lineTo(-72, 24);
      ctx.stroke();
      ctx.fillStyle = '#1d2126';
      ctx.beginPath();
      ctx.arc(52, 29, 5, 0, Math.PI * 2);
      ctx.arc(-72, 27, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function panel(x, y, w, h) {
    ctx.fillStyle = 'rgba(8, 14, 26, 0.62)';
    ctx.strokeStyle = 'rgba(120, 200, 255, 0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 8);
    ctx.fill();
    ctx.stroke();
  }

  function drawCompass(state) {
    const w = Math.min(460, W * 0.36);
    const x0 = W / 2 - w / 2;
    const y = 14;
    panel(x0, y, w, 44);
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0, y, w, 44);
    ctx.clip();
    const labels = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
    const pxPerDeg = w / 120;
    const heading = ((state.heading % 360) + 360) % 360;
    for (let d = -60; d <= 60; d += 5) {
      const deg = Math.round((heading + d + 360) % 360);
      const sx = W / 2 + d * pxPerDeg;
      const isMajor = deg % 45 === 0;
      ctx.strokeStyle = isMajor ? '#bfe6ff' : 'rgba(191, 230, 255, 0.4)';
      ctx.lineWidth = isMajor ? 2 : 1;
      ctx.beginPath();
      ctx.moveTo(sx, y + 30);
      ctx.lineTo(sx, y + (isMajor ? 18 : 24));
      ctx.stroke();
      if (isMajor) {
        ctx.fillStyle = '#bfe6ff';
        ctx.font = `bold 12px ${MONO}`;
        ctx.textAlign = 'center';
        ctx.fillText(labels[deg] || String(deg), sx, y + 14);
      }
    }
    ctx.restore();
    // Centre marker + current heading.
    ctx.fillStyle = '#ffd34d';
    ctx.beginPath();
    ctx.moveTo(W / 2 - 6, y + 44);
    ctx.lineTo(W / 2 + 6, y + 44);
    ctx.lineTo(W / 2, y + 36);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffd34d';
    ctx.font = `bold 13px ${MONO}`;
    ctx.textAlign = 'center';
    ctx.fillText(`${String(Math.round(heading)).padStart(3, '0')}°`, W / 2, y + 58);
  }

  function drawLeftPanel(state) {
    panel(14, 14, 218, 108);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#8fd0ff';
    ctx.font = `11px ${MONO}`;
    ctx.fillText('ALTITUDE', 26, 32);
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold 26px ${MONO}`;
    ctx.fillText(`${Math.max(0, Math.round(state.altitude)).toLocaleString('en-US')} FT`, 26, 60);
    const vs = Math.round(state.vspeed);
    ctx.fillStyle = vs >= 0 ? '#7be495' : '#ff9d5c';
    ctx.font = `bold 14px ${MONO}`;
    ctx.fillText(`${vs >= 0 ? '▲ +' : '▼ '}${Math.abs(vs).toLocaleString('en-US')} FPM`, 26, 82);
    ctx.fillStyle = '#8fd0ff';
    ctx.font = `11px ${MONO}`;
    ctx.fillText('AIRSPEED', 26, 104);
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold 20px ${MONO}`;
    ctx.fillText(`${Math.round(state.speed)} KT`, 100, 104);
  }

  function drawRightPanel(state) {
    panel(W - 232, 14, 218, 132);
    const x = W - 220;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#8fd0ff';
    ctx.font = `11px ${MONO}`;
    ctx.fillText('THROTTLE', x, 32);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(x, 38, 194, 9);
    ctx.fillStyle = state.afterburner ? '#ff8c2e' : '#57c8ff';
    ctx.fillRect(x, 38, 194 * state.throttle, 9);
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold 13px ${MONO}`;
    ctx.fillText(`${Math.round(state.throttle * 100)}%${state.afterburner ? ' AB' : ''}`, x, 64);
    ctx.fillStyle = '#8fd0ff';
    ctx.font = `11px ${MONO}`;
    ctx.fillText('FUEL', x, 84);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(x, 90, 194, 9);
    ctx.fillStyle = state.fuel < 20 ? '#ff5a4e' : '#7be495';
    ctx.fillRect(x, 90, 194 * (state.fuel / 100), 9);
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold 13px ${MONO}`;
    ctx.fillText(`${Math.round(state.fuel)}%`, x, 116);
    ctx.fillStyle = '#8fd0ff';
    ctx.font = `11px ${MONO}`;
    ctx.fillText('SCORE', x + 110, 116);
    ctx.fillStyle = '#ffd34d';
    ctx.font = `bold 15px ${MONO}`;
    ctx.fillText(String(state.score), x + 156, 116);
    const mm = Math.floor(state.time / 60);
    const ss = Math.floor(state.time % 60);
    ctx.fillStyle = '#8fd0ff';
    ctx.font = `11px ${MONO}`;
    ctx.fillText(`TIME ${mm}:${String(ss).padStart(2, '0')}`, x, 138);
  }

  function drawAttitude(state) {
    const cx = 92;
    const cy = H - 92;
    const r = 66;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();
    ctx.translate(cx, cy);
    ctx.rotate((-state.roll * Math.PI) / 180);
    const pitchShift = state.pitch * 2.2;
    ctx.fillStyle = '#3d7fc4';
    ctx.fillRect(-r - 2, -r - 2 + pitchShift, r * 2 + 4, r + 2 - pitchShift);
    ctx.fillStyle = '#8a6a44';
    ctx.fillRect(-r - 2, pitchShift, r * 2 + 4, r + 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-r, pitchShift);
    ctx.lineTo(r, pitchShift);
    ctx.stroke();
    for (const d of [-20, -10, 10, 20]) {
      const yy = pitchShift - d * 2.2;
      ctx.beginPath();
      ctx.moveTo(-16, yy);
      ctx.lineTo(16, yy);
      ctx.stroke();
    }
    ctx.restore();
    ctx.strokeStyle = 'rgba(191, 230, 255, 0.7)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    // Fixed aircraft symbol.
    ctx.fillStyle = '#ffd34d';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 4);
    ctx.lineTo(cx + 16, cy + 6);
    ctx.lineTo(cx - 16, cy + 6);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#8fd0ff';
    ctx.font = `11px ${MONO}`;
    ctx.textAlign = 'center';
    ctx.fillText('ATTITUDE', cx, cy + r + 16);
  }

  function drawRingProgress(state) {
    const n = state.rings.length;
    const w = 62 + n * 22 + 48;
    const x0 = W / 2 - w / 2;
    const y = H - 34;
    panel(x0, y - 6, w, 30);
    ctx.fillStyle = '#8fd0ff';
    ctx.font = `bold 11px ${MONO}`;
    ctx.textAlign = 'left';
    ctx.fillText('RINGS', x0 + 10, y + 13);
    for (let i = 0; i < n; i += 1) {
      const ring = state.rings[i];
      const cx = x0 + 62 + i * 22;
      ctx.fillStyle = ring.hit ? '#ffd34d' : 'rgba(255,255,255,0.25)';
      ctx.beginPath();
      ctx.arc(cx, y + 9, ring.hit ? 7 : 5.5, 0, Math.PI * 2);
      ctx.fill();
      if (ring.hit) {
        ctx.strokeStyle = '#fff3c4';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(cx, y + 9, 9, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold 12px ${MONO}`;
    ctx.textAlign = 'right';
    ctx.fillText(`${state.ringsHit}/${n}`, x0 + w - 8, y + 13);
  }

  function drawWarnings(state) {
    const ground = groundHeight(state.s, state.x);
    // No PULL UP on final: descending to the strip is the plan, not a hazard.
    const onFinal = state.s > 10200 && Math.abs(state.x) < 150 && Math.abs(state.heading) < 20;
    const low = !onFinal && !state.onGround && state.altitude - ground < 350 && state.vspeed < -200;
    const items = [];
    if (low) items.push(['PULL UP', '#ff5a4e']);
    if (state.stalled) items.push(['STALL', '#ff5a4e']);
    if (state.engineOut) items.push(['ENGINE OUT', '#ff5a4e']);
    else if (state.fuel < 20 && !state.onGround) items.push(['LOW FUEL', '#ffb02e']);
    if (items.length === 0) return;
    if (Math.sin(time * 9) < -0.2) return; // blink
    ctx.textAlign = 'center';
    items.forEach(([text, colour], i) => {
      ctx.fillStyle = colour;
      ctx.font = `bold 30px ${MONO}`;
      ctx.fillText(text, W / 2, H * 0.3 + i * 38);
    });
  }

  function drawMessage(state) {
    if (state.messageTime <= 0 || !state.message) return;
    ctx.save();
    ctx.globalAlpha = Math.min(1, state.messageTime);
    ctx.textAlign = 'center';
    ctx.font = `bold 26px ${SANS}`;
    // A dark pill behind the flash text: gold on gold over a ring is unreadable.
    const w = ctx.measureText(state.message).width + 40;
    const x = W / 2 - w / 2;
    const y = H * 0.52 - 31;
    ctx.fillStyle = 'rgba(8, 14, 26, 0.78)';
    ctx.strokeStyle = 'rgba(255, 211, 77, 0.65)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(x, y, w, 42, 10);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffd34d';
    ctx.fillText(state.message, W / 2, H * 0.52);
    ctx.restore();
  }

  function drawNextRingArrow(state, nextRing) {
    if (!nextRing) return;
    const p = project(state, nextRing.s, nextRing.x, nextRing.y);
    if (p && p.x > 40 && p.x < W - 40 && p.y > 80 && p.y < H - 80) return;
    const dx = nextRing.x - state.x;
    const dy = (nextRing.y - state.altitude) * FT_TO_M;
    const angle = Math.atan2(dy, dx) - (state.heading * Math.PI) / 180;
    const ax = W / 2 + Math.cos(angle) * 190;
    const ay = H * 0.6 + Math.sin(angle) * 130;
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(angle);
    ctx.fillStyle = '#ffd34d';
    ctx.beginPath();
    ctx.moveTo(16, 0);
    ctx.lineTo(-10, -10);
    ctx.lineTo(-10, 10);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#ffd34d';
    ctx.font = `bold 12px ${MONO}`;
    ctx.textAlign = 'center';
    ctx.fillText(`NEXT RING ${Math.max(0, Math.round(nextRing.s - state.s))} m`, W / 2, H * 0.6 - 150);
  }

  function overlay(title, lines, accent) {
    ctx.fillStyle = 'rgba(6, 10, 20, 0.55)';
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.fillStyle = accent;
    ctx.font = `bold ${Math.min(64, W * 0.055)}px ${SANS}`;
    ctx.fillText(title, W / 2, H * 0.32);
    ctx.fillStyle = '#e8eef4';
    ctx.font = `20px ${SANS}`;
    lines.forEach((line, i) => {
      ctx.fillText(line, W / 2, H * 0.32 + 44 + i * 32);
    });
  }

  function drawTitle(state, best, selectedMission) {
    overlay('', [], '#ffd34d');
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd34d';
    ctx.font = `bold ${Math.min(72, W * 0.062)}px ${SANS}`;
    ctx.fillText('RIDGE RUNNER', W / 2, H * 0.24);
    ctx.fillStyle = '#bfe6ff';
    ctx.font = `20px ${SANS}`;
    ctx.fillText('A chase-view flight game — thread the rings, mind the fuel, land the strip.', W / 2, H * 0.24 + 36);
    // Mission cards.
    const cardW = 300;
    const gap = 24;
    const total = cardW * 3 + gap * 2;
    let x = W / 2 - total / 2;
    state.missionList.forEach((m, i) => {
      const y = H * 0.38;
      const sel = i === selectedMission;
      ctx.fillStyle = sel ? 'rgba(255, 211, 77, 0.16)' : 'rgba(8, 14, 26, 0.62)';
      ctx.strokeStyle = sel ? '#ffd34d' : 'rgba(120, 200, 255, 0.4)';
      ctx.lineWidth = sel ? 2.5 : 1;
      ctx.beginPath();
      ctx.roundRect(x, y, cardW, 128, 10);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = sel ? '#ffd34d' : '#ffffff';
      ctx.font = `bold 22px ${SANS}`;
      ctx.fillText(`${i + 1}. ${m.name}`, x + cardW / 2, y + 34);
      ctx.fillStyle = '#cfe3f2';
      ctx.font = `15px ${SANS}`;
      // Wrap the brief so it never spills past the card.
      const words = m.brief.split(' ');
      const lines = [''];
      for (const word of words) {
        const test = lines[lines.length - 1] ? `${lines[lines.length - 1]} ${word}` : word;
        if (ctx.measureText(test).width > cardW - 28 && lines[lines.length - 1]) lines.push(word);
        else lines[lines.length - 1] = test;
      }
      lines.slice(0, 2).forEach((line, li) => {
        ctx.fillText(line, x + cardW / 2, y + 62 + li * 20);
      });
      ctx.fillStyle = '#8fd0ff';
      ctx.font = `13px ${MONO}`;
      ctx.fillText(`${m.rings} rings · fuel ${m.fuel}%`, x + cardW / 2, y + 104);
      x += cardW + gap;
    });
    ctx.fillStyle = '#e8eef4';
    ctx.font = `17px ${SANS}`;
    ctx.fillText('Fly: arrows / WASD to pitch and bank · hold mouse to steer · Shift / Ctrl throttle · Space afterburner', W / 2, H * 0.38 + 168);
    ctx.fillText('Press 1 / 2 / 3 to pick a sortie, then SPACE or click to fly.  P pauses · M mutes · R restarts.', W / 2, H * 0.38 + 198);
    if (best > 0) {
      ctx.fillStyle = '#ffd34d';
      ctx.font = `bold 18px ${MONO}`;
      ctx.fillText(`BEST SCORE ${best.toLocaleString('en-US')}`, W / 2, H * 0.38 + 232);
    }
  }

  function draw(state, screen, best, selectedMission, nextRing) {
    resize();
    time += 1 / 60;
    // Per-frame projection constants for project().
    const headingRad = (state.heading * Math.PI) / 180;
    projCache = {
      headingRad,
      pitchRad: (state.pitch * Math.PI) / 180,
      cosH: Math.cos(headingRad),
      sinH: Math.sin(headingRad),
      camH: Math.max(state.altitude * FT_TO_M, 3),
      f: focal(),
      hy: horizonY(state),
    };
    ctx.clearRect(0, 0, W, H);
    // Sky-over-ground base for the whole canvas: the world layer below is
    // counter-rotated by the bank, and its corners would otherwise show the
    // page's dark background as wedges. The gradient is sky above the horizon
    // and field below it, so any uncovered corner still reads as the world.
    const base = ctx.createLinearGradient(0, 0, 0, H);
    base.addColorStop(0, state.mission.sky.top);
    base.addColorStop(0.42, state.mission.sky.low);
    base.addColorStop(0.43, state.mission.ground.fieldA);
    base.addColorStop(1, state.mission.ground.fieldC);
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, W, H);
    // World layer, counter-rotated by the bank so the horizon tilts.
    ctx.save();
    ctx.translate(W / 2, H * 0.55);
    ctx.rotate((-state.roll * Math.PI) / 180 * 0.45);
    ctx.translate(-W / 2, -H * 0.55);
    drawSky(state);
    drawRidges(state);
    drawClouds(state);
    drawGround(state);
    drawTown(state);
    drawRunway(state, 0, 950, '09');
    drawRunway(state, 11050, 12000, '27');
    drawRings(state);
    ctx.restore();
    drawAircraft(state);
    updateParticles(1 / 60);
    drawParticles();
    // HUD.
    drawCompass(state);
    drawLeftPanel(state);
    drawRightPanel(state);
    drawAttitude(state);
    drawRingProgress(state);
    if (screen === SCREEN_PLAY || screen === SCREEN_PAUSED) {
      drawNextRingArrow(state, nextRing);
      drawWarnings(state);
      drawMessage(state);
    }
    // Vignette.
    const vig = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.45, W / 2, H / 2, Math.max(W, H) * 0.75);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.34)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, W, H);
    // Screens.
    if (screen === SCREEN_TITLE) drawTitle(state, best, selectedMission);
    else if (screen === SCREEN_PAUSED) overlay('PAUSED', ['Press P or click to keep flying.'], '#bfe6ff');
    else if (screen === SCREEN_OVER) {
      overlay('CRASHED', [
        state.overReason || 'The sortie is over.',
        `Score ${state.score.toLocaleString('en-US')} · Rings ${state.ringsHit}/${state.rings.length} · Best ${Math.max(best, state.score).toLocaleString('en-US')}`,
        'Press R or SPACE to fly again.',
      ], '#ff5a4e');
    } else if (screen === SCREEN_WIN) {
      overlay('SORTIE COMPLETE', [
        `Landed clean on the strip. Landing bonus +${state.landingBonus.toLocaleString('en-US')}.`,
        `Score ${state.score.toLocaleString('en-US')} · Rings ${state.ringsHit}/${state.rings.length} · Best ${Math.max(best, state.score).toLocaleString('en-US')}`,
        'Press R or SPACE to fly again.',
      ], '#7be495');
    }
  }

  return { draw, ringBurst, smoke, get W() { return W; }, get H() { return H; } };
}
