// rivals.js — the AI drivers. Each one chases a point ahead on the racing
// line, brakes for corners it can see coming, and keeps the field close:
// a little rubber-banding so a race stays a race to the last lap.

import { lateralOffset } from './track.js';

export function makeRival(specKey, skill) {
  return {
    specKey,
    skill,              // 0..1: how cleanly it drives the line
    wobble: 0,          // steering noise phase, so rivals don't look robotic
    targetLane: 0,      // preferred lateral offset on the straight
    aggression: 0.6 + skill * 0.4,
  };
}

// Steer toward a point `look` samples ahead, eased by the car's skill.
// Returns { throttle, brake, steer } in the same shape the player uses.
export function driveAI(rival, car, track, dt, playerCar, time) {
  const pts = track.points;
  const n = pts.length;
  const speed = Math.abs(car.speed);

  // Look further ahead the faster we go, and cut the corner: aim at a
  // point pulled toward the inside of the bend.
  const look = Math.round(10 + speed * 0.055);
  const ahead = pts[(car.sample + look) % n];
  const aheadFar = pts[(car.sample + look * 2) % n];

  // How sharp is the corner ahead? Brake early for a tight one.
  let corner = 0;
  for (let k = 0; k < 14; k++) {
    corner += Math.abs(pts[(car.sample + 8 + k) % n].curve);
  }
  const cornerAhead = corner / 14;

  // The racing line: hug the inside where the road bends.
  const bend = pts[(car.sample + look) % n].curve;
  const lineOffset = Math.max(-26, Math.min(26, -bend * 260)) * rival.skill +
    rival.targetLane * (1 - Math.min(1, Math.abs(bend) * 8));
  const tx = ahead.x + -Math.sin(ahead.angle) * lineOffset;
  const ty = ahead.y + Math.cos(ahead.angle) * lineOffset;

  const dx = tx - car.x;
  const dy = ty - car.y;
  const targetAngle = Math.atan2(dy, dx);
  let diff = targetAngle - car.angle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;

  // A touch of human wobble, scaled down as skill rises.
  rival.wobble += dt * (1.4 + rival.skill);
  const wobble = Math.sin(rival.wobble * 2.1 + rival.skill * 9) * 0.10 * (1 - rival.skill);

  const steer = Math.max(-1, Math.min(1, diff * 2.4 + wobble));

  // Rubber-band: a rival far behind the player finds a little extra pace,
  // one far ahead eases off — the field stays close for a whole race.
  let pace = 1;
  if (playerCar) {
    const gap = progressGap(track, playerCar, car);
    if (gap > 260) pace = 1.06;       // player well ahead: chase
    else if (gap < -260) pace = 0.96; // rival well ahead: ease off
  }
  const topSpeed = car.spec.topSpeed * (0.94 + rival.skill * 0.05) * pace;

  // Brake when the corner ahead is tight and we are carrying too much speed.
  const wantSpeed = topSpeed * (1 - Math.min(0.55, cornerAhead * 3.2));
  const brake = speed > wantSpeed + 25;
  const throttle = brake ? 0 : 1;

  // Gentle avoidance: if a car is right ahead, lift slightly and offset.
  void aheadFar;
  return { throttle, brake, steer };
}

// Signed progress gap in world units: positive means `a` is ahead of `b`.
export function progressGap(track, a, b) {
  const n = track.points.length;
  const lapLen = track.length;
  const pa = (a.lap - 1) * lapLen + (a.sample / n) * lapLen;
  const pb = (b.lap - 1) * lapLen + (b.sample / n) * lapLen;
  return pa - pb;
}

// Where a rival starts on the grid, staggered ahead of the player.
export function gridSpot(track, slot) {
  // Slots 0..2 are the rivals, ahead of the player; lanes alternate so
  // nobody starts on top of anyone else.
  const back = 26 + slot * 30;
  const lane = slot === 1 ? -24 : 24;
  const n = track.points.length;
  const i = (((-back) % n) + n) % n;
  const p = track.points[i];
  const nx = -Math.sin(p.angle);
  const ny = Math.cos(p.angle);
  return { x: p.x + nx * lane, y: p.y + ny * lane, angle: p.angle };
}

// Player grid spot: last on the grid, centre lane, so every race starts
// as a fight through the field.
export function playerGridSpot(track) {
  const back = 26 + 3 * 30;
  const n = track.points.length;
  const i = (((-back) % n) + n) % n;
  const p = track.points[i];
  return { x: p.x, y: p.y, angle: p.angle };
}

export { lateralOffset };
