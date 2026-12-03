// car.js — one racing car: arcade physics with drift, off-track drag,
// wall scrape and rival bumps. Speeds are world units per second; the
// speedometer converts them to km/h for the HUD.

export const CAR_LENGTH = 34;
export const CAR_WIDTH = 18;

// Per-car tuning: top speed, acceleration, grip and steering feel.
// The four cars play differently on purpose — the player's Ember is the
// balanced one, the rivals trade speed for grip or the other way round.
export const CAR_SPECS = {
  ember:  { topSpeed: 430, accel: 300, brake: 520, reverse: 150, grip: 6.5, steer: 2.9, color: '#ff5a2a', dark: '#c22e08', name: 'EMBER',  driver: 'YOU' },
  azure:  { topSpeed: 442, accel: 285, brake: 500, reverse: 150, grip: 6.0, steer: 2.7, color: '#2a9dff', dark: '#0b5cb8', name: 'AZURE',  driver: 'MARA' },
  viper:  { topSpeed: 418, accel: 320, brake: 540, reverse: 150, grip: 7.2, steer: 3.1, color: '#37d67a', dark: '#0f8a44', name: 'VIPER',  driver: 'KOBO' },
  solar:  { topSpeed: 436, accel: 292, brake: 510, reverse: 150, grip: 6.3, steer: 2.8, color: '#ffc93a', dark: '#b8860b', name: 'SOLAR',  driver: 'INES' },
};

export function makeCar(specKey, x, y, angle) {
  const spec = CAR_SPECS[specKey];
  return {
    specKey, spec,
    x, y, angle,
    // Velocity is a true vector; heading is where the nose points. The gap
    // between them is the drift — grip pulls velocity toward heading.
    vx: 0, vy: 0,
    speed: 0,           // signed forward speed
    drift: 0,           // lateral slide, -1..1, for smoke and sound
    offTrack: false,
    scraping: false,    // rubbing the track edge
    throttle: 0, steerInput: 0, braking: false,
    sample: 0,          // nearest track sample (race progress)
    lap: 1,
    gate: 0,            // next gate index the car must pass (0..7)
    finished: false,
    finishTime: 0,
    lapTimes: [],
    lapStart: 0,
    distance: 0,        // total distance raced, tie-break for positions
  };
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

// One fixed physics step. `ctrl` is { throttle 0..1, brake bool,
// steer -1..1 } and `surface` says whether the car is on asphalt.
export function stepCar(car, ctrl, dt, surface) {
  const s = car.spec;
  const onRoad = surface.onRoad;
  const top = onRoad ? s.topSpeed : s.topSpeed * 0.55;
  const accel = onRoad ? s.accel : s.accel * 0.45;

  // Forward speed along the car's heading.
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  let forward = car.vx * fx + car.vy * fy;
  let lateral = -car.vx * fy + car.vy * fx;

  if (ctrl.brake) {
    if (forward > 12) forward -= s.brake * dt;
    else forward -= s.reverse * dt * 0.6; // creep backwards
  } else if (ctrl.throttle > 0) {
    forward += accel * ctrl.throttle * dt * (forward < 0 ? 1.6 : 1);
  }
  // Rolling drag + strong off-road drag.
  forward -= forward * (onRoad ? 0.22 : 0.9) * dt;
  if (!onRoad) forward -= Math.sign(forward) * 40 * dt;
  forward = clamp(forward, -s.reverse, top);

  // Steering bites harder at speed, then washes out near the top end.
  const steerAuthority = clamp(Math.abs(forward) / 120, 0, 1) *
    (1 - clamp(Math.abs(forward) / top, 0, 1) * 0.45);
  car.angle += ctrl.steer * s.steer * steerAuthority * dt * Math.sign(forward || 1);

  // Grip: velocity is pulled toward the heading. Low grip = drift.
  const grip = (onRoad ? s.grip : s.grip * 0.35) * dt;
  const nx = Math.cos(car.angle);
  const ny = Math.sin(car.angle);
  const newForward = forward;
  const newLateral = lateral * Math.max(0, 1 - grip);
  car.vx = nx * newForward - ny * newLateral;
  car.vy = ny * newForward + nx * newLateral;

  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.speed = newForward;
  car.drift = clamp(newLateral / 160, -1, 1);
  car.distance += Math.abs(newForward) * dt;
  car.throttle = ctrl.throttle;
  car.steerInput = ctrl.steer;
  car.braking = ctrl.brake;
  return car;
}

// Keep a car inside the track's outer edge: it may run wide onto the sand,
// but the canyon wall stops it with a scrape, sparks and lost speed.
export function clampToWorld(car, track, halfWidth) {
  const margin = halfWidth + 130;
  const { dist } = nearestSampleLoose(track, car.x, car.y, car.sample);
  if (dist > margin) {
    const p = track.points[car.sample];
    const dx = car.x - p.x;
    const dy = car.y - p.y;
    const d = Math.hypot(dx, dy) || 1;
    car.x = p.x + (dx / d) * margin;
    car.y = p.y + (dy / d) * margin;
    // Kill the outward velocity, keep the along-track part.
    const ox = dx / d;
    const oy = dy / d;
    const out = car.vx * ox + car.vy * oy;
    if (out > 0) {
      car.vx -= ox * out * 1.4;
      car.vy -= oy * out * 1.4;
    }
    car.speed *= 0.55;
    car.scraping = true;
    return true;
  }
  car.scraping = false;
  return false;
}

// Cheap nearest-sample that trusts the car's last sample as a hint.
import { nearestSample } from './track.js';
function nearestSampleLoose(track, x, y, hint) {
  return nearestSample(track, x, y, hint);
}

// Soft circle collision between two cars: push apart and trade a little
// speed so a bump reads as a bump, not a wall.
export function collideCars(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  const min = 30;
  if (d >= min || d === 0) return false;
  const push = (min - d) / 2;
  const nx = dx / d;
  const ny = dy / d;
  a.x -= nx * push; a.y -= ny * push;
  b.x += nx * push; b.y += ny * push;
  const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (rel < 0) {
    const imp = -rel * 0.35;
    a.vx -= nx * imp; a.vy -= ny * imp;
    b.vx += nx * imp; b.vy += ny * imp;
  }
  return true;
}

// km/h for the speedometer: 1 world unit ~ 0.55 km/h at full chat.
export function speedKmh(car) {
  return Math.round(Math.abs(car.speed) * 0.55);
}
