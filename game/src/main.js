// Ridge Runner — boot and the one loop. Input is read every frame, the world
// advances in fixed 1/60 s steps, and the renderer paints what is there. The
// game moves between title, play, paused, game over and sortie complete.
//
// ?seed=N fixes the mission's rings. ?shot=start|play|canyon|land (with
// &mission=N) stages that scene instead of running the loop, paints it twice
// and sets window.__shotReady for a screenshot.
import { STEP, BEST_KEY, MISSIONS, SCREEN_TITLE, SCREEN_PLAY, SCREEN_PAUSED, SCREEN_OVER, SCREEN_WIN } from './config.js';
import { createWorld, EVENT_RING, EVENT_NEAR, EVENT_OVER, EVENT_WIN, EVENT_TOUCHDOWN } from './world.js';
import { createInput, ACTION_CONFIRM, ACTION_PAUSE, ACTION_MUTE, ACTION_RESTART } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer } from './render.js';
import { stageShot, autopilotControl } from './shots.js';

const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');

// ?auto=1 flies the sortie hands-off with the screenshot autopilot and runs
// several physics steps a frame, so a headless run can verify a full mission
// lands in seconds. window.__gameState reports the live state for that test.
const autoMode = params.get('auto') === '1';
const AUTO_STEPS_PER_FRAME = 5;
const missionParam = Number.parseInt(params.get('mission') ?? '', 10);
const startMission = Number.isInteger(missionParam) && missionParam >= 0 && missionParam < MISSIONS.length ? missionParam : 0;

const canvas = document.getElementById('game');
const status = document.getElementById('status');
let world = createWorld(startMission);
const renderer = createRenderer(canvas);
const audio = createAudio();

function fitCanvas() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}
fitCanvas();
window.addEventListener('resize', fitCanvas);

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best, startMission, world.nextRing());
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let selectedMission = 0;
  let accumulator = 0;
  let last = performance.now();
  let warnTimer = 0;

  // Headless test hook: the live state, for the ?auto=1 full-mission check.
  window.__gameState = () => ({
    screen,
    mission: world.state.mission.name,
    score: world.state.score,
    ringsHit: world.state.ringsHit,
    rings: world.state.rings.length,
    fuel: Math.round(world.state.fuel),
    time: Math.round(world.state.time),
    won: world.state.won,
    over: world.state.over,
    overReason: world.state.overReason,
    landingBonus: world.state.landingBonus,
    s: Math.round(world.state.s),
    altitude: Math.round(world.state.altitude),
    speed: Math.round(world.state.speed),
  });
  if (autoMode) selectedMission = startMission;

  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    audio.ensure();
    if (selectedMission !== world.state.missionIndex) {
      // Rebuild the world for the picked sortie (a fresh closure over its state).
      world = createWorld(selectedMission);
    }
    world.reset();
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce(`Flying ${world.state.mission.name}. Thread the rings, then land.`);
  }

  function endGame() {
    screen = SCREEN_OVER;
    if (world.state.score > best) {
      best = world.state.score;
      saveBest(best);
    }
    announce(`Crashed. Score ${world.state.score}. Best ${best}.`);
  }

  function winGame() {
    screen = SCREEN_WIN;
    if (world.state.score > best) {
      best = world.state.score;
      saveBest(best);
    }
    announce(`Sortie complete. Score ${world.state.score}. Best ${best}.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) {
      const muted = audio.toggleMute();
      announce(muted ? 'Muted.' : 'Sound on.');
    }
    if (actions & ACTION_RESTART && screen !== SCREEN_TITLE) {
      startGame();
      return;
    }
    if (screen === SCREEN_TITLE) {
      if (actions & ACTION_CONFIRM) startGame();
    } else if (screen === SCREEN_OVER || screen === SCREEN_WIN) {
      if (actions & ACTION_CONFIRM) startGame();
    } else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Flying.');
    }
  }

  function step() {
    if (screen === SCREEN_TITLE) {
      // Attract mode: the plane flies itself behind the title.
      const next = world.nextRing();
      let ctl = { pitch: 0, roll: 0, throttleDelta: 0, afterburner: false };
      if (world.state.onGround) {
        ctl = { pitch: world.state.speed > 110 ? 0.8 : 0, roll: 0, throttleDelta: 1, afterburner: false };
      } else if (next) {
        const altErr = next.y - world.state.altitude;
        const latErr = next.x - world.state.x;
        ctl = {
          pitch: Math.max(-1, Math.min(1, altErr / 500)),
          roll: Math.max(-1, Math.min(1, latErr / 160)),
          throttleDelta: world.state.speed < 240 ? 1 : -1,
          afterburner: false,
        };
      }
      world.step(STEP, ctl, true);
      if (world.state.over || world.state.won) world.reset();
      return;
    }
    if (screen !== SCREEN_PLAY) return;
    const events = world.step(STEP, autoMode ? autopilotControl(world.state) : input.controls(), false);
    if (events & EVENT_RING) {
      audio.chime(true);
      const next = world.nextRing();
      if (next) {
        const p = projectForBurst(next);
        if (p) renderer.ringBurst(p.x, p.y);
      }
    } else if (events & EVENT_NEAR) {
      audio.chime(false);
    }
    if (events & EVENT_TOUCHDOWN) {
      audio.thud();
      renderer.smoke(canvas.width / 2, canvas.height * 0.66);
    }
    if (events & EVENT_OVER) {
      audio.crash();
      endGame();
    } else if (events & EVENT_WIN) {
      audio.thud();
      winGame();
    }
    // Low-fuel / stall warnings, at most one beep a second.
    warnTimer -= STEP;
    if ((world.state.fuel < 20 || world.state.stalled) && warnTimer <= 0) {
      audio.warn();
      warnTimer = 1;
    }
    audio.update(world.state);
  }

  // Project a point the way the renderer does, for the ring burst position.
  function projectForBurst(ring) {
    const st = world.state;
    const headingRad = (st.heading * Math.PI) / 180;
    const relS = ring.s - st.s;
    const relX = ring.x - st.x;
    const fwd = relS * Math.cos(headingRad) + relX * Math.sin(headingRad);
    if (fwd < 8) return null;
    const lat = -relS * Math.sin(headingRad) + relX * Math.cos(headingRad);
    const f = canvas.height * 1.05;
    const hy = canvas.height * 0.42 - st.pitch * 3.2;
    const camH = Math.max(st.altitude * 0.3048, 3);
    const relY = ring.y * 0.3048 - camH;
    const pitchRad = (st.pitch * Math.PI) / 180;
    return {
      x: canvas.width / 2 + (lat * f) / fwd,
      y: hy - ((relY - fwd * pitchRad) * f) / fwd,
    };
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    // ?auto=1 starts the picked sortie on its own and steps the world several
    // times a frame, so a headless run finishes a mission in seconds.
    if (autoMode && screen === SCREEN_TITLE) startGame();
    // Mission select on the title screen (keys 1/2/3).
    if (screen === SCREEN_TITLE) {
      if (window.__missionPick !== undefined && window.__missionPick !== selectedMission) {
        selectedMission = window.__missionPick;
      }
    }
    while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
      step();
      accumulator -= STEP;
    }
    if (autoMode && screen === SCREEN_PLAY) {
      for (let i = 0; i < AUTO_STEPS_PER_FRAME; i += 1) step();
    }
    if (screen !== SCREEN_TITLE && screen !== SCREEN_PLAY) accumulator = 0;
    renderer.draw(world.state, screen, best, selectedMission, world.nextRing());
  }

  // Mission select keys.
  window.addEventListener('keydown', (event) => {
    if (screen !== SCREEN_TITLE) return;
    const n = Number.parseInt(event.key, 10);
    if (n >= 1 && n <= MISSIONS.length) {
      selectedMission = n - 1;
      window.__missionPick = selectedMission;
    }
  });

  // Leaving the tab pauses a running game rather than letting it fly unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Ridge Runner. Press Space or click to fly.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
