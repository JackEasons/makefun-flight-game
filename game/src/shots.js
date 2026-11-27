// Ridge Runner — the screenshot scenes behind ?shot=start|play|canyon|land.
// Each one plays the real rules forward from a fresh world, steered by a simple
// autopilot (bank toward the next ring, pitch toward its height, hold speed, then
// line up for the strip), so the frame is what a real sortie looks like and the
// same seed always gives the same frame.
import { STEP, SCREEN_TITLE, SCREEN_PLAY } from './config.js';

const SAMPLE = STEP;

// Steer toward a target (lateral metres, altitude feet) at a chosen speed.
// pitchBias adds a steady pitch offset (negative = a constant descent, which
// the glide slope needs: without it the pilot only descends while above the
// slope and never catches it).
function autopilot(state, targetX, targetAlt, targetSpeed, pitchBias = 0, latDiv = 90) {
  const altErr = targetAlt - state.altitude;
  const latErr = targetX - state.x;
  let pitch = Math.max(-1, Math.min(1, altErr / 350 + pitchBias));
  // PD on the lateral error: bank toward the centreline, but ease off as the
  // heading already points that way, so the line-up does not overshoot.
  let roll = Math.max(-1, Math.min(1, latErr / latDiv - state.heading / 25));
  let throttleDelta = 0;
  if (state.speed < targetSpeed - 8) throttleDelta = 1;
  else if (state.speed > targetSpeed + 8) throttleDelta = -1;
  // On the ground: full throttle, rotate past 110 knots.
  if (state.onGround) {
    throttleDelta = 1;
    pitch = state.speed > 110 ? 0.8 : 0;
  }
  return { pitch, roll, throttleDelta, afterburner: false };
}

// Fly the world forward with the autopilot until `stop(state)` is true or the
// step budget runs out. Returns the screen to draw and the score to show.
function flyTo(world, stop, maxSeconds, mission) {
  const state = world.state;
  let steps = 0;
  const maxSteps = Math.floor(maxSeconds / SAMPLE);
  while (steps < maxSteps && !stop(state) && !state.over && !state.won) {
    world.step(SAMPLE, autopilotControl(state), false);
    steps += 1;
  }
  return { screen: SCREEN_PLAY, best: state.score };
}

// One autopilot control tick for the live game (?auto=1): the same steering
// the screenshot scenes use, so a headless run lands the same way a staged
// screenshot flies.
export function autopilotControl(state) {
  const next = state.rings.find((r) => !r.hit && r.s > state.s);
  if (state.onGround) return autopilot(state, 0, 800, 240);
  if (next) return autopilot(state, next.x, next.y, 240);
  // Final approach: line up on the strip and descend on a gentle glide.
  const distToStrip = 11800 - state.s;
  const targetAlt = Math.max(0, distToStrip * 0.18);
  const glideBias = -0.08 - 0.12 * Math.max(0, Math.min(1, state.altitude / 60));
  return autopilot(state, 0, targetAlt, 140, glideBias, 60);
}

/**
 * Set `world` to the named scene and return the screen to draw and the best
 * score to show. Scenes: start (title on the runway), play (mid-flight through
 * the rings), canyon (mission 2 at golden hour), land (final approach).
 */
export function stageShot(name, world) {
  if (name === 'play') {
    world.reset();
    // Stop 420 m short of the third ring, lined up on it with the score
    // flash from the second ring still fresh (it lasts 3.5 s now).
    const target = world.state.rings[2];
    return flyTo(world, (s) => s.s > target.s - 420, 400, world.state.mission);
  }
  if (name === 'canyon') {
    world.reset();
    const target = world.state.rings[3];
    return flyTo(world, (s) => s.s > target.s - 380, 400, world.state.mission);
  }
  if (name === 'land') {
    world.reset();
    // Stop on a stabilised final with the whole strip ahead: close enough to
    // read the runway, low, lined up on the centreline — or at the latest
    // just past the threshold so the frame always shows it.
    return flyTo(world, (s) => (s.s > 10750 && s.altitude < 500 && Math.abs(s.heading) < 8 && Math.abs(s.x) < 15 && !s.onGround) || s.s > 11350, 420, world.state.mission);
  }
  // start: the title screen over the aircraft sitting on the runway.
  world.reset();
  return { screen: SCREEN_TITLE, best: 0 };
}
