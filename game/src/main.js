// main.js — bootstrap and the game loop. Fixed-timestep simulation at
// 60 Hz with a render every animation frame; input, audio and race state
// meet here and nowhere else.

import { makeRace, stepRace, startCountdown, resetGrid, loadBestTime } from './race.js';
import { makeRenderer } from './render.js';
import { makeInput } from './input.js';
import { makeAudio } from './audio.js';
import { applyShot } from './shots.js';

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');

const race = makeRace();
race.bestTime = loadBestTime();
const renderer = makeRenderer(canvas, race.track, race.decor);
const input = makeInput(canvas);
const audio = makeAudio();

const view = {
  cars: race.cars,
  particles: race.particles,
  tireMarks: race.tireMarks,
  race,
  input,
  audio,
  bestTime: race.bestTime,
};

// Announce state changes for screen readers, quietly.
function announce(text) {
  if (statusEl) statusEl.textContent = text;
}

const shotMode = applyShot(race, audio);
if (shotMode) {
  // Screenshot poses render once and stop: the shot tool waits for
  // window.__shotReady, then captures the frame.
  input.beginFrame();
  renderer.draw(view);
  if (race.phase === 'title') window.__shotReady = true;
} else {
  let last = performance.now();
  let acc = 0;
  const STEP = 1000 / 60;
  let announcedPhase = '';

  function frame(now) {
    requestAnimationFrame(frame);
    let dt = now - last;
    last = now;
    if (dt > 250) dt = 250; // tab was hidden: don't spiral
    acc += dt;
    input.beginFrame();

    // Phase transitions from keys and buttons.
    const clicked = input.clickedButton();
    if (race.phase === 'title') {
      if (input.consume('enter') || clicked === 'start') {
        audio.ensure();
        resetGrid(race);
        startCountdown(race, audio);
        announce('Race starting. Three, two, one, go.');
      }
    } else if (race.phase === 'racing' || race.phase === 'countdown') {
      if (input.consume('pause')) {
        race._prevPhase = race.phase;
        race.phase = 'paused';
        announce('Paused.');
      }
      if (input.consume('restart')) {
        resetGrid(race);
        startCountdown(race, audio);
      }
    } else if (race.phase === 'paused') {
      if (input.consume('pause') || clicked === 'start') {
        race.phase = race._prevPhase || 'racing';
        announce('Resumed.');
      }
      if (input.consume('restart')) {
        resetGrid(race);
        startCountdown(race, audio);
      }
    } else if (race.phase === 'finished') {
      if (input.consume('enter') || input.consume('restart') || clicked === 'restart') {
        resetGrid(race);
        startCountdown(race, audio);
        announce('Race starting. Three, two, one, go.');
      }
    }
    if (input.consume('mute')) {
      const muted = audio.toggleMute();
      announce(muted ? 'Sound off.' : 'Sound on.');
    }
    if (clicked === 'mute') {
      audio.ensure();
      audio.toggleMute();
    }

    // Fixed-step simulation.
    while (acc >= STEP) {
      acc -= STEP;
      const drive = input.drive();
      if (race.phase === 'countdown' || race.phase === 'racing') {
        stepRace(race, drive, STEP / 1000, audio);
      }
    }
    if (race.phase === 'racing' && race.cars[0].position !== announcedPhase) {
      announcedPhase = race.cars[0].position;
    }

    view.bestTime = race.bestTime;
    renderer.draw(view);
  }
  requestAnimationFrame(frame);
  window.__shotReady = true;
}
