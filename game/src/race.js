// race.js — the race itself: phases, countdown, lap and gate logic,
// positions, timing, particles and the wrong-way flag. No drawing here,
// no DOM reads — render.js owns the pixels.

import { buildTrackSamples, nearestSample, lateralOffset, GATE_COUNT, LAP_COUNT, HALF_WIDTH, buildDecor } from './track.js';
import { makeCar, stepCar, clampToWorld, collideCars } from './car.js';
import { makeRival, driveAI, gridSpot, playerGridSpot, progressGap } from './rivals.js';

export const PHASES = ['title', 'countdown', 'racing', 'paused', 'finished'];

export function makeRace() {
  const track = buildTrackSamples();
  const decor = buildDecor(track);
  const state = {
    track, decor,
    cars: [],
    rivals: [],
    particles: [],
    tireMarks: [],
    phase: 'title',
    countdown: 3,
    time: 0,
    bestLap: 0,
    banner: null,
    bestTime: 0,
    wrongWay: false,
    _prevPhase: 'title',
    _lastLapFlash: 0,
  };
  resetGrid(state);
  return state;
}

export function resetGrid(state) {
  const { track } = state;
  state.cars = [];
  state.rivals = [];
  state.particles = [];
  state.tireMarks = [];
  state.time = 0;
  state.bestLap = 0;
  state.banner = null;
  state.wrongWay = false;

  const playerSpot = playerGridSpot(track);
  const player = makeCar('ember', playerSpot.x, playerSpot.y, playerSpot.angle);
  state.cars.push(player);

  const specs = [
    ['azure', 0.92],
    ['viper', 0.82],
    ['solar', 0.88],
  ];
  specs.forEach(([spec, skill], i) => {
    const spot = gridSpot(track, i);
    const car = makeCar(spec, spot.x, spot.y, spot.angle);
    car.sample = track.points.length - (26 + i * 30);
    state.cars.push(car);
    const rival = makeRival(spec, skill);
    rival.targetLane = (i - 1) * 14;
    state.rivals.push(rival);
  });
  for (const car of state.cars) {
    const near = nearestSample(track, car.x, car.y, 0);
    car.sample = near.index;
    car.gate = 0;
    car.lap = 1;
    car.lapStart = 0;
  }
  // Grid order is the starting position: rivals ahead, player last.
  state.cars[0].position = 4;
  state.cars[1].position = 1;
  state.cars[2].position = 2;
  state.cars[3].position = 3;
}

export function startCountdown(state, audio) {
  state.phase = 'countdown';
  state.countdown = 3.2;
  state.time = 0;
  for (const car of state.cars) {
    car.vx = 0; car.vy = 0; car.speed = 0;
    car.lap = 1; car.gate = 0; car.finished = false;
    car.finishTime = 0; car.lapTimes = []; car.lapStart = 0;
    car.distance = 0;
  }
  if (audio) audio.countdown(false);
}

function showBanner(state, text, color, life = 1.6) {
  state.banner = { text, color, life };
}

// Advance one gate when the car passes it; crossing gate 0 after gate 7
// completes a lap. Gates are spaced around the loop so cutting a corner
// can never skip one.
function updateProgress(state, car, dt) {
  const n = state.track.points.length;
  const near = nearestSample(state.track, car.x, car.y, car.sample);
  car.sample = near.index;
  car.offTrack = near.dist > HALF_WIDTH + 4;
  const gateSize = n / GATE_COUNT;
  const gateIndex = Math.floor(near.index / gateSize) % GATE_COUNT;
  if (gateIndex === car.gate) {
    car.gate = (car.gate + 1) % GATE_COUNT;
    if (car.gate === 0) {
      // A lap is complete.
      const lapTime = state.time - car.lapStart;
      car.lapTimes.push(lapTime);
      car.lapStart = state.time;
      car.lap += 1;
      if (car === state.cars[0]) {
        if (!state.bestLap || lapTime < state.bestLap) state.bestLap = lapTime;
        if (car.lap <= LAP_COUNT) {
          showBanner(state, car.lap === LAP_COUNT ? 'FINAL LAP!' : `LAP ${car.lap}`, '#ffd94a', 1.8);
        }
      }
      if (car.lap > LAP_COUNT && !car.finished) {
        car.finished = true;
        car.finishTime = state.time;
      }
    }
  }
  // Wrong way: the player is moving backwards along the track.
  if (car === state.cars[0]) {
    const prev = car._prevSample ?? near.index;
    let delta = near.index - prev;
    if (delta > n / 2) delta -= n;
    if (delta < -n / 2) delta += n;
    car._wrongStreak = (car._wrongStreak || 0) + (delta < -1 && car.speed > 60 ? 1 : 0);
    if (delta >= 0) car._wrongStreak = 0;
    const wasWrong = state.wrongWay;
    state.wrongWay = (car._wrongStreak || 0) > 24;
    if (state.wrongWay && !wasWrong) showBanner(state, 'WRONG WAY!', '#ff5a2a', 1.4);
    car._prevSample = near.index;
  }
}

function spawnParticles(state, car, dt) {
  const speed = Math.abs(car.speed);
  if (car.offTrack && speed > 60 && Math.random() < 0.55) {
    state.particles.push({
      kind: 'dust', x: car.x, y: car.y, vx: (Math.random() - 0.5) * 30,
      vy: (Math.random() - 0.5) * 30, size: 5 + Math.random() * 7,
      life: 0.7, maxLife: 0.7, alpha: 0.7,
    });
  }
  if (Math.abs(car.drift) > 0.45 && speed > 140 && Math.random() < 0.6) {
    state.particles.push({
      kind: 'smoke', x: car.x, y: car.y, vx: (Math.random() - 0.5) * 20,
      vy: (Math.random() - 0.5) * 20, size: 4 + Math.random() * 5,
      life: 0.5, maxLife: 0.5, alpha: 0.6,
    });
    const bx = car.x - Math.cos(car.angle) * 16;
    const by = car.y - Math.sin(car.angle) * 16;
    const px = -Math.sin(car.angle);
    const py = Math.cos(car.angle);
    const side = car.drift > 0 ? 1 : -1;
    state.tireMarks.push({
      x1: bx + px * 7 * side, y1: by + py * 7 * side,
      x2: bx + px * 7 * side - car.vx * dt, y2: by + py * 7 * side - car.vy * dt,
      life: 6,
    });
    if (state.tireMarks.length > 420) state.tireMarks.splice(0, state.tireMarks.length - 420);
  }
  if (car.scraping && Math.random() < 0.7) {
    state.particles.push({
      kind: 'spark', x: car.x, y: car.y,
      vx: (Math.random() - 0.5) * 260, vy: (Math.random() - 0.5) * 260,
      size: 2, life: 0.3, maxLife: 0.3, alpha: 1,
    });
  }
}

function updateParticles(state, dt) {
  for (const p of state.particles) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt;
    p.size += dt * 6;
  }
  state.particles = state.particles.filter((p) => p.life > 0);
  for (const m of state.tireMarks) m.life -= dt;
  state.tireMarks = state.tireMarks.filter((m) => m.life > 0);
  if (state.banner) {
    state.banner.life -= dt;
    if (state.banner.life <= 0) state.banner = null;
  }
}

// Rank the field: laps, then progress along the current lap.
export function updatePositions(state) {
  const n = state.track.points.length;
  const scored = state.cars.map((car) => {
    const lapLen = state.track.length;
    const progress = (car.lap - 1) * lapLen + (car.sample / n) * lapLen;
    return { car, score: car.finished ? 1e9 - car.finishTime : progress };
  });
  scored.sort((a, b) => b.score - a.score);
  scored.forEach((entry, i) => {
    entry.car.position = i + 1;
  });
}

// One simulation step. `drive` is the player's controls; rivals drive
// themselves. Returns nothing — the state is mutated in place.
export function stepRace(state, drive, dt, audio) {
  if (state.phase === 'countdown') {
    const prev = Math.ceil(state.countdown);
    state.countdown -= dt;
    const now = Math.ceil(state.countdown);
    if (now !== prev && now > 0 && audio) audio.countdown(false);
    if (state.countdown <= 0) {
      state.phase = 'racing';
      state.time = 0;
      for (const car of state.cars) car.lapStart = 0;
      showBanner(state, 'GO!', '#37d67a', 1.0);
      if (audio) audio.countdown(true);
    }
    return;
  }
  if (state.phase !== 'racing') return;

  state.time += dt;
  const player = state.cars[0];
  for (let i = 0; i < state.cars.length; i++) {
    const car = state.cars[i];
    const ctrl = i === 0 ? drive : driveAI(state.rivals[i - 1], car, state.track, dt, player, state.time);
    const near = nearestSample(state.track, car.x, car.y, car.sample);
    stepCar(car, ctrl, dt, { onRoad: near.dist <= HALF_WIDTH + 4 });
    clampToWorld(car, state.track, HALF_WIDTH);
    updateProgress(state, car, dt);
    spawnParticles(state, car, dt);
  }
  for (let i = 0; i < state.cars.length; i++) {
    for (let j = i + 1; j < state.cars.length; j++) {
      if (collideCars(state.cars[i], state.cars[j]) && audio) audio.thud();
    }
  }
  updatePositions(state);
  updateParticles(state, dt);

  if (audio) {
    const speedNorm = Math.min(1, Math.abs(player.speed) / player.spec.topSpeed);
    audio.engine(speedNorm, player.drift, true);
  }

  if (state.cars.every((c) => c.finished)) {
    state.phase = 'finished';
    for (const car of state.cars) {
      car.vx = 0; car.vy = 0; car.speed = 0;
    }
    const best = state.cars[0].finishTime;
    if (best && (!state.bestTime || best < state.bestTime)) {
      state.bestTime = best;
      try { localStorage.setItem('ember-ridge-best', String(best)); } catch { /* private mode */ }
    }
    if (audio) audio.fanfare();
    if (state.cars[0].position === 1) showBanner(state, 'YOU WIN!', '#ffd94a', 2.5);
  }
}

export function loadBestTime() {
  try {
    const v = localStorage.getItem('ember-ridge-best');
    return v ? parseFloat(v) : 0;
  } catch {
    return 0;
  }
}

export { progressGap };
