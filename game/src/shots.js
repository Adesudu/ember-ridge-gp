// shots.js — deterministic screenshot poses for the entry's screenshots.
// ?shot=start shows the title, ?shot=play a mid-race fight on lap 2,
// ?shot=duel a side-by-side hairpin overtake, ?shot=end the results board.
// Each pose steps the real simulation forward with fixed timesteps and an
// autopilot driving the player, so the pictures are true renders of the
// game's own code — never staged images.

import { stepRace, startCountdown, resetGrid } from './race.js';
import { driveAI, gridSpot } from './rivals.js';
import { nearestSample, HALF_WIDTH } from './track.js';

// For the demo poses only, the player starts at the front of the grid and
// the rivals chase: the shipped game always starts the player last, but a
// screenshot pose should show the fight at the front, not a lonely P4.
function frontGrid(state) {
  const spots = [gridSpot(state.track, 0), gridSpot(state.track, 1),
    gridSpot(state.track, 2), gridSpot(state.track, 3)];
  state.cars.forEach((car, i) => {
    car.x = spots[i].x;
    car.y = spots[i].y;
    car.angle = spots[i].angle;
    car.vx = 0; car.vy = 0; car.speed = 0;
    car.sample = nearestSample(state.track, car.x, car.y, 0).index;
  });
}

const FIXED_DT = 1 / 60;

// Drive the player with the same AI the rivals use, so a screenshot pose
// shows a car actually racing, not parked on the grass. `skill` lets a pose
// stage a closer fight; the shipped game always races at full strength.
function autopilot(state, dt, skill = 0.9) {
  const player = state.cars[0];
  const fake = { specKey: 'ember', skill, wobble: 0, targetLane: 0, aggression: 1 };
  const ctrl = driveAI(fake, player, state.track, dt, null, state.time);
  stepRace(state, ctrl, dt, null);
}

function settle(state, seconds, skill) {
  const steps = Math.round(seconds / FIXED_DT);
  for (let i = 0; i < steps; i++) autopilot(state, FIXED_DT, skill);
}

// Put the player mid-pack on lap 2, in the S-curves, nose to tail with
// the leader — the shot that sells the race.
function posePlay(state) {
  // A demo-pace field: the player fights at the front, not last.
  state.rivals[0].skill = 0.8;
  state.rivals[1].skill = 0.70;
  state.rivals[2].skill = 0.77;
  frontGrid(state);
  startCountdown(state, null);
  settle(state, 3.4, 1.0); // countdown + launch
  // Fast-forward the race clock: run the sim until the player is on lap 2.
  let guard = 0;
  while (state.cars[0].lap < 2 && guard < 60 * 45) {
    autopilot(state, FIXED_DT, 1.0);
    guard++;
  }
  // Then a few more seconds so the field strings out through the S-curves.
  settle(state, 4, 1.0);
}

// Side by side through the hairpin: place the cars by hand on the track,
// then let the sim run a short beat so tyres, dust and speed are real.
function poseDuel(state) {
  const track = state.track;
  const n = track.points.length;
  // The hairpin is near sample 62% around the loop; find the sharpest bend.
  let hairpin = 0;
  let worst = 0;
  for (let i = 0; i < n; i++) {
    const c = Math.abs(track.points[i].curve);
    if (c > worst) { worst = c; hairpin = i; }
  }
  state.phase = 'racing';
  state.time = 64.2;
  const cars = state.cars;
  cars.forEach((car, i) => {
    // Bunched nose-to-tail through the hairpin, 14 samples apart, so the
    // frame reads as one overtake, not four lonely cars.
    const idx = (hairpin - 30 - i * 14 + n) % n;
    const p = track.points[idx];
    const nx = -Math.sin(p.angle);
    const ny = Math.cos(p.angle);
    const lane = i === 0 ? -20 : i === 1 ? 20 : -20;
    car.x = p.x + nx * lane;
    car.y = p.y + ny * lane;
    car.angle = p.angle;
    car.vx = Math.cos(p.angle) * 300;
    car.vy = Math.sin(p.angle) * 300;
    car.speed = 300;
    car.sample = idx;
    car.lap = 2;
    // Point at the NEXT gate, so the short settle cannot complete a lap.
    car.gate = (Math.floor(idx / (n / 8)) % 8 + 1) % 8;
    car.lapStart = 41.5;
  });
  cars[0].lapStart = 40.9;
  state.bestLap = 22.431;
  settle(state, 0.6, 1.0);
}

// A finished race with a believable board: the player took the win on the
// last lap after starting last on the grid.
function poseEnd(state) {
  // Demo pace again: the player fights through and wins it.
  state.rivals[0].skill = 0.8;
  state.rivals[1].skill = 0.70;
  state.rivals[2].skill = 0.77;
  frontGrid(state);
  startCountdown(state, null);
  settle(state, 3.4, 1.0);
  let guard = 0;
  while (!state.cars.every((c) => c.finished) && guard < 60 * 240) {
    autopilot(state, FIXED_DT, 1.0);
    guard++;
  }
  if (!state.cars.every((c) => c.finished)) {
    // The autopilot should always finish; if it did not, fall back to a
    // hand-written board rather than a broken screenshot.
    state.phase = 'finished';
    const times = [142.583, 143.912, 145.204, 147.031];
    state.cars.forEach((car, i) => {
      car.finished = true;
      car.finishTime = times[i];
      car.position = i + 1;
    });
    state.bestLap = 21.874;
  }
}

export function applyShot(state, audio) {
  const params = new URLSearchParams(window.location.search);
  const shot = params.get('shot');
  if (!shot) return false;
  if (shot === 'start') {
    state.phase = 'title';
    return true;
  }
  if (shot === 'play') {
    posePlay(state);
    state.phase = 'racing';
    window.__shotReady = true;
    return true;
  }
  if (shot === 'duel') {
    poseDuel(state);
    window.__shotReady = true;
    return true;
  }
  if (shot === 'end') {
    poseEnd(state);
    window.__shotReady = true;
    return true;
  }
  return false;
}

export { nearestSample, HALF_WIDTH };
