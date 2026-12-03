// render.js — every pixel of Ember Ridge GP: the desert, the circuit, the
// cars, the particles and the whole HUD. Screen-space HUD is drawn last so
// it stays readable at any zoom; the track is drawn in world space under a
// camera that follows the player.

import { HALF_WIDTH, minimapPoints } from './track.js';
import { CAR_LENGTH, CAR_WIDTH, speedKmh } from './car.js';

const SAND = '#d9a066';
const SAND_DARK = '#c98f52';
const ASPHALT = '#3a3f4a';
const ASPHALT_EDGE = '#2c303a';
const GRASS_EDGE = '#8a6b3a';

export function makeRenderer(canvas, track, decor) {
  const ctx = canvas.getContext('2d');
  let vw = 1280;
  let vh = 720;
  let dpr = 1;

  // Pre-computed sand speckles so the desert does not look flat.
  const speckles = [];
  {
    let seed = 987654321;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < 900; i++) {
      speckles.push({ x: rnd() * 2500, y: rnd() * 1700, r: 1 + rnd() * 2.6, a: 0.05 + rnd() * 0.12 });
    }
  }

  const mini = minimapPoints(track, 208, 132);

  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    vw = canvas.clientWidth || window.innerWidth;
    vh = canvas.clientHeight || window.innerHeight;
    canvas.width = Math.round(vw * dpr);
    canvas.height = Math.round(vh * dpr);
  }
  window.addEventListener('resize', resize);
  resize();

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function edgePoint(i, side) {
    const p = track.points[i];
    const nx = -Math.sin(p.angle);
    const ny = Math.cos(p.angle);
    return { x: p.x + nx * side, y: p.y + ny * side };
  }

  function strokePath(points, width, color, dash) {
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
    ctx.closePath();
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.setLineDash(dash || []);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  function drawTrack() {
    const pts = track.points;
    // Sand base with speckles.
    ctx.fillStyle = SAND;
    ctx.fillRect(-200, -200, 2900, 2100);
    ctx.fillStyle = SAND_DARK;
    for (const s of speckles) {
      ctx.globalAlpha = s.a;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Trackside decor, behind the asphalt.
    for (const d of decor) drawDecor(d);

    // Asphalt: one thick closed stroke, then a darker inner edge.
    strokePath(pts, HALF_WIDTH * 2, ASPHALT_EDGE);
    strokePath(pts, HALF_WIDTH * 2 - 10, ASPHALT);
    // Centre dashes.
    strokePath(pts, 3, 'rgba(255,255,255,0.55)', [26, 34]);

    // Red/white kerbs on the bends, both edges.
    const n = pts.length;
    for (const side of [-1, 1]) {
      for (let i = 0; i < n; i += 2) {
        const curve = Math.abs(pts[i].curve);
        if (curve < 0.012) continue;
        const a = edgePoint(i, side * (HALF_WIDTH - 5));
        const b = edgePoint((i + 2) % n, side * (HALF_WIDTH - 5));
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.lineWidth = 9;
        ctx.strokeStyle = (Math.floor(i / 6) % 2 === 0) ? '#e23b2e' : '#f5f0e6';
        ctx.stroke();
      }
    }

    // Start/finish: a checkered band across the road at sample 0.
    const p0 = pts[0];
    const nx = -Math.sin(p0.angle);
    const ny = Math.cos(p0.angle);
    const tx = Math.cos(p0.angle);
    const ty = Math.sin(p0.angle);
    for (let row = -2; row < 2; row++) {
      for (let col = 0; col < 12; col++) {
        const cx = p0.x + tx * (row * 7 - 10) + nx * (-HALF_WIDTH + col * (HALF_WIDTH * 2 / 12));
        const cy = p0.y + ty * (row * 7 - 10) + ny * (-HALF_WIDTH + col * (HALF_WIDTH * 2 / 12));
        ctx.fillStyle = (row + col) % 2 === 0 ? '#111' : '#fff';
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(p0.angle);
        ctx.fillRect(-3.5, -HALF_WIDTH / 12, 7, HALF_WIDTH * 2 / 12 + 1);
        ctx.restore();
      }
    }
    // "START" painted on the road just past the line.
    ctx.save();
    ctx.translate(p0.x + tx * 46, p0.y + ty * 46);
    ctx.rotate(p0.angle);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = 'bold 26px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('START', 0, 9);
    ctx.restore();
  }

  function drawDecor(d) {
    ctx.save();
    ctx.translate(d.x, d.y);
    ctx.rotate(d.r);
    ctx.scale(d.s, d.s);
    if (d.kind === 'rock') {
      ctx.fillStyle = '#a87c4f';
      ctx.beginPath();
      ctx.moveTo(-14, 6); ctx.lineTo(-8, -9); ctx.lineTo(6, -11); ctx.lineTo(14, 2); ctx.lineTo(8, 10); ctx.lineTo(-6, 11);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.beginPath();
      ctx.moveTo(-8, -9); ctx.lineTo(6, -11); ctx.lineTo(2, -2); ctx.lineTo(-6, -1);
      ctx.closePath(); ctx.fill();
    } else if (d.kind === 'cactus') {
      ctx.fillStyle = '#3f7d3a';
      roundRect(-4, -18, 8, 30, 4); ctx.fill();
      roundRect(-14, -8, 8, 14, 4); ctx.fill();
      roundRect(6, -12, 8, 16, 4); ctx.fill();
      ctx.fillStyle = '#57a04e';
      roundRect(-2, -18, 4, 30, 2); ctx.fill();
    } else if (d.kind === 'tyres') {
      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = i % 2 ? '#c22e2e' : '#f5f0e6';
        ctx.beginPath(); ctx.arc(0, -i * 7, 11, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#1c1c1c';
        ctx.beginPath(); ctx.arc(0, -i * 7, 6, 0, Math.PI * 2); ctx.fill();
      }
    } else {
      ctx.fillStyle = '#7a5a34';
      ctx.beginPath(); ctx.arc(0, 0, 9, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(-7, 4, 6, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(7, 4, 6, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  function drawCar(car, isPlayer) {
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(car.angle);
    if (isPlayer) {
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 2.5;
      roundRect(-CAR_LENGTH / 2 - 3, -CAR_WIDTH / 2 - 3, CAR_LENGTH + 6, CAR_WIDTH + 6, 8);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    roundRect(-CAR_LENGTH / 2 + 3, -CAR_WIDTH / 2 + 4, CAR_LENGTH, CAR_WIDTH, 7);
    ctx.fill();
    ctx.fillStyle = car.spec.dark;
    roundRect(-CAR_LENGTH / 2, -CAR_WIDTH / 2, CAR_LENGTH, CAR_WIDTH, 7);
    ctx.fill();
    ctx.fillStyle = car.spec.color;
    roundRect(-CAR_LENGTH / 2 + 1, -CAR_WIDTH / 2 + 1, CAR_LENGTH - 2, CAR_WIDTH - 2, 6);
    ctx.fill();
    // Cockpit, nose stripe, spoiler.
    ctx.fillStyle = '#16202e';
    roundRect(-4, -6, 12, 12, 4);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillRect(2, -CAR_WIDTH / 2 + 2, 10, 2);
    ctx.fillRect(2, CAR_WIDTH / 2 - 4, 10, 2);
    ctx.fillStyle = car.spec.dark;
    ctx.fillRect(-CAR_LENGTH / 2 - 2, -CAR_WIDTH / 2 - 1, 4, CAR_WIDTH + 2);
    // Headlights.
    ctx.fillStyle = '#fff8c9';
    ctx.fillRect(CAR_LENGTH / 2 - 2, -CAR_WIDTH / 2 + 3, 2, 4);
    ctx.fillRect(CAR_LENGTH / 2 - 2, CAR_WIDTH / 2 - 7, 2, 4);
    ctx.restore();
    // Name tag above the car.
    ctx.save();
    ctx.translate(car.x, car.y - 26);
    ctx.font = 'bold 11px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    const w = ctx.measureText(car.spec.name).width + 10;
    roundRect(-w / 2, -10, w, 15, 7);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillText(car.spec.name, 0, 2);
    ctx.restore();
  }

  function drawParticles(particles) {
    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife) * p.alpha;
      if (p.kind === 'dust') {
        ctx.fillStyle = '#c9a06a';
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
      } else if (p.kind === 'smoke') {
        ctx.fillStyle = '#e8e8e8';
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
      } else if (p.kind === 'spark') {
        ctx.strokeStyle = '#ffd94a';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.05, p.y - p.vy * 0.05);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawTireMarks(marks) {
    ctx.strokeStyle = 'rgba(20,20,24,0.5)';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    for (const m of marks) {
      ctx.globalAlpha = Math.max(0, m.life / 6) * 0.55;
      ctx.beginPath();
      ctx.moveTo(m.x1, m.y1);
      ctx.lineTo(m.x2, m.y2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  // ---- Screen-space HUD ----
  function panel(x, y, w, h, alpha = 0.82) {
    ctx.fillStyle = `rgba(12,16,24,${alpha})`;
    roundRect(x, y, w, h, 10);
    ctx.fill();
  }

  function drawHUD(s) {
    const player = s.cars[0];
    const race = s.race;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';

    // Top-left: lap counter + circuit name.
    panel(16, 14, 218, 74);
    ctx.fillStyle = '#ffb347';
    ctx.font = 'bold 13px Arial, sans-serif';
    ctx.fillText('EMBER RIDGE GP', 30, 36);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 34px Arial, sans-serif';
    const lapText = player.finished ? `LAP ${Math.min(player.lap, 3)}/3` : `LAP ${Math.min(player.lap, 3)}/3`;
    ctx.fillText(lapText, 30, 72);
    ctx.fillStyle = '#9fb2c8';
    ctx.font = 'bold 13px Arial, sans-serif';
    const phaseLabel = { countdown: 'GET READY', racing: 'RACE', paused: 'PAUSED', finished: 'FINISH', title: '' }[race.phase] || '';
    ctx.fillText(phaseLabel, 168, 70);

    // Top-centre: race clock + best lap.
    panel(vw / 2 - 130, 14, 260, 56);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 24px Arial, sans-serif';
    ctx.fillText(formatTime(race.time), vw / 2, 42);
    ctx.fillStyle = '#9fb2c8';
    ctx.font = 'bold 12px Arial, sans-serif';
    ctx.fillText(race.bestLap ? `BEST LAP ${formatTime(race.bestLap)}` : 'BEST LAP --:--.---', vw / 2, 60);
    ctx.textAlign = 'left';

    // Top-right: position + speed.
    panel(vw - 234, 14, 218, 74);
    ctx.textAlign = 'right';
    ctx.fillStyle = player.position === 1 ? '#ffd94a' : '#fff';
    ctx.font = 'bold 34px Arial, sans-serif';
    ctx.fillText(`P${player.position}/4`, vw - 30, 50);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 30px Arial, sans-serif';
    ctx.fillText(`${speedKmh(player)}`, vw - 30, 80);
    ctx.fillStyle = '#9fb2c8';
    ctx.font = 'bold 13px Arial, sans-serif';
    ctx.fillText('km/h', vw - 92, 80);
    ctx.textAlign = 'left';

    // Bottom-left: controls hint.
    ctx.fillStyle = 'rgba(12,16,24,0.66)';
    roundRect(16, vh - 44, 330, 28, 8);
    ctx.fill();
    ctx.fillStyle = '#dfe8f2';
    ctx.font = 'bold 12px Arial, sans-serif';
    ctx.fillText('WASD / Arrows drive  ·  R restart  ·  P pause  ·  M mute', 28, vh - 25);

    // Bottom-right: minimap with live dots.
    panel(vw - 240, vh - 164, 224, 148);
    ctx.save();
    ctx.translate(vw - 232, vh - 156);
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 5;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    mini.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.stroke();
    for (const car of s.cars) {
      const i = Math.round((car.sample / track.points.length) * (mini.length - 1));
      const mp = mini[i];
      ctx.fillStyle = car.spec.color;
      ctx.beginPath();
      ctx.arc(mp.x, mp.y, car === player ? 6 : 4.5, 0, Math.PI * 2);
      ctx.fill();
      if (car === player) {
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
    ctx.restore();
    ctx.fillStyle = '#9fb2c8';
    ctx.font = 'bold 11px Arial, sans-serif';
    ctx.fillText('TRACK MAP', vw - 228, vh - 168 + 12);

    // Flash banner (LAP 2, FINAL LAP, WRONG WAY, FINISH).
    if (s.banner && s.banner.life > 0) {
      ctx.globalAlpha = Math.min(1, s.banner.life);
      ctx.textAlign = 'center';
      ctx.font = 'bold 44px Arial, sans-serif';
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fillText(s.banner.text, vw / 2 + 3, 178);
      ctx.fillStyle = s.banner.color || '#fff';
      ctx.fillText(s.banner.text, vw / 2, 175);
      ctx.textAlign = 'left';
      ctx.globalAlpha = 1;
    }

    // Countdown lights.
    if (race.phase === 'countdown') {
      const n = Math.ceil(race.countdown);
      ctx.textAlign = 'center';
      ctx.font = 'bold 110px Arial, sans-serif';
      ctx.fillStyle = n === 0 ? '#37d67a' : '#ffd94a';
      ctx.fillText(n === 0 ? 'GO!' : String(n), vw / 2, vh / 2 + 30);
      ctx.textAlign = 'left';
    }

    // Paused veil.
    if (race.phase === 'paused') {
      ctx.fillStyle = 'rgba(8,10,16,0.6)';
      ctx.fillRect(0, 0, vw, vh);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 52px Arial, sans-serif';
      ctx.fillText('PAUSED', vw / 2, vh / 2 - 8);
      ctx.font = 'bold 18px Arial, sans-serif';
      ctx.fillStyle = '#9fb2c8';
      ctx.fillText('Press P or click Resume to keep racing', vw / 2, vh / 2 + 30);
      ctx.textAlign = 'left';
    }
  }

  function drawTitle(s) {
    ctx.fillStyle = 'rgba(10,12,18,0.55)';
    ctx.fillRect(0, 0, vw, vh);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffb347';
    ctx.font = 'bold 22px Arial, sans-serif';
    ctx.fillText('MAKE.FUN  ·  BEST RACING GAME', vw / 2, vh / 2 - 148);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 84px Arial, sans-serif';
    ctx.fillText('EMBER RIDGE', vw / 2, vh / 2 - 62);
    ctx.fillStyle = '#ff5a2a';
    ctx.font = 'bold 84px Arial, sans-serif';
    ctx.fillText('GRAND PRIX', vw / 2, vh / 2 + 22);
    ctx.fillStyle = '#dfe8f2';
    ctx.font = '20px Arial, sans-serif';
    ctx.fillText('3 laps around the canyon circuit. Four cars. One winner.', vw / 2, vh / 2 + 66);
    ctx.font = 'bold 15px Arial, sans-serif';
    ctx.fillStyle = '#9fb2c8';
    ctx.fillText('WASD or Arrow Keys to drive  ·  Brake early, drift the hairpin, own the S-curves', vw / 2, vh / 2 + 96);

    const bw = 260;
    const bh = 58;
    const bx = vw / 2 - bw / 2;
    const by = vh / 2 + 122;
    const hover = s.input.hoverButton() === 'start';
    ctx.fillStyle = hover ? '#ff7a4a' : '#ff5a2a';
    roundRect(bx, by, bw, bh, 12);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 26px Arial, sans-serif';
    ctx.fillText('▶  START RACE', vw / 2, by + 38);
    s.input.registerButton('start', bx, by, bw, bh);
    if (s.bestTime) {
      ctx.fillStyle = '#ffd94a';
      ctx.font = 'bold 16px Arial, sans-serif';
      ctx.fillText(`Your best race: ${formatTime(s.bestTime)}`, vw / 2, by + 92);
    }
    ctx.textAlign = 'left';
  }

  function drawResults(s) {
    ctx.fillStyle = 'rgba(10,12,18,0.62)';
    ctx.fillRect(0, 0, vw, vh);
    const pw = 520;
    const ph = 380;
    const px = vw / 2 - pw / 2;
    const py = vh / 2 - ph / 2;
    panel(px, py, pw, ph, 0.94);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd94a';
    ctx.font = 'bold 34px Arial, sans-serif';
    ctx.fillText('RACE COMPLETE', vw / 2, py + 52);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 20px Arial, sans-serif';
    const order = [...s.cars].sort((a, b) => (a.finishTime || Infinity) - (b.finishTime || Infinity));
    order.forEach((car, i) => {
      const y = py + 104 + i * 46;
      ctx.fillStyle = i === 0 ? '#ffd94a' : '#dfe8f2';
      ctx.font = 'bold 22px Arial, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(`${i + 1}.`, px + 36, y);
      ctx.fillStyle = car.spec.color;
      ctx.beginPath();
      ctx.arc(px + 88, y - 7, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.fillText(`${car.spec.name}  ·  ${car.spec.driver}`, px + 108, y);
      ctx.textAlign = 'right';
      ctx.fillText(car.finishTime ? formatTime(car.finishTime) : 'DNF', px + pw - 36, y);
      ctx.textAlign = 'center';
    });
    ctx.fillStyle = '#9fb2c8';
    ctx.font = '15px Arial, sans-serif';
    ctx.fillText(`Your best lap: ${s.race.bestLap ? formatTime(s.race.bestLap) : '--:--.---'}`, vw / 2, py + 104 + 4 * 46 + 8);
    const bw = 240;
    const bh = 52;
    const bx = vw / 2 - bw / 2;
    const by = py + ph - 76;
    const hover = s.input.hoverButton() === 'restart';
    ctx.fillStyle = hover ? '#ff7a4a' : '#ff5a2a';
    roundRect(bx, by, bw, bh, 12);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 22px Arial, sans-serif';
    ctx.fillText('↻  RACE AGAIN', vw / 2, by + 34);
    s.input.registerButton('restart', bx, by, bw, bh);
    ctx.textAlign = 'left';
  }

  function formatTime(t) {
    const m = Math.floor(t / 60);
    const s = t - m * 60;
    return `${String(m).padStart(2, '0')}:${s.toFixed(3).padStart(6, '0')}`;
  }

  // Main draw: world under the camera, then HUD, then screens.
  function draw(s) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, vw, vh);
    // Desert everywhere, even where the camera looks past the track's edge.
    ctx.fillStyle = SAND;
    ctx.fillRect(0, 0, vw, vh);
    const player = s.cars[0];
    const speedNorm = Math.min(1, Math.abs(player.speed) / player.spec.topSpeed);
    const scale = 1.02 - speedNorm * 0.22;
    const camX = player.x;
    const camY = player.y;
    ctx.save();
    ctx.translate(vw / 2, vh / 2);
    ctx.scale(scale, scale);
    ctx.translate(-camX, -camY);
    drawTrack();
    drawTireMarks(s.tireMarks);
    // Cars behind the player first so the player draws on top.
    const sorted = [...s.cars].sort((a, b) => (a === player ? 1 : b === player ? -1 : 0));
    for (const car of sorted) drawCar(car, car === player);
    drawParticles(s.particles);
    ctx.restore();

    if (s.race.phase !== 'title') drawHUD(s);
    if (s.race.phase === 'title') drawTitle(s);
    if (s.race.phase === 'finished') drawResults(s);
    // Mute button, always visible: a drawn speaker, never an emoji glyph
    // (headless browsers may have no emoji font).
    ctx.fillStyle = 'rgba(12,16,24,0.66)';
    roundRect(vw - 52, vh - 44, 36, 28, 8);
    ctx.fill();
    ctx.fillStyle = '#fff';
    const mx = vw - 52;
    const my = vh - 44;
    ctx.beginPath();
    ctx.moveTo(mx + 8, my + 11); ctx.lineTo(mx + 13, my + 11); ctx.lineTo(mx + 18, my + 6);
    ctx.lineTo(mx + 18, my + 22); ctx.lineTo(mx + 13, my + 17); ctx.lineTo(mx + 8, my + 17);
    ctx.closePath(); ctx.fill();
    if (s.audio.muted) {
      ctx.strokeStyle = '#ff5a2a';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(mx + 21, my + 9); ctx.lineTo(mx + 29, my + 19);
      ctx.moveTo(mx + 29, my + 9); ctx.lineTo(mx + 21, my + 19);
      ctx.stroke();
    } else {
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(mx + 20, my + 14, 4, -0.9, 0.9); ctx.stroke();
      ctx.beginPath(); ctx.arc(mx + 20, my + 14, 7, -0.9, 0.9); ctx.stroke();
    }
    s.input.registerButton('mute', vw - 52, vh - 44, 36, 28);
    ctx.textAlign = 'left';
  }

  return { draw, resize, get vw() { return vw; }, get vh() { return vh; } };
}
