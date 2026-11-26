// Ridge Runner — the flight model and the sortie. One fixed 1/60 s step, arcade
// physics: throttle sets speed, pitch sets climb, bank turns the heading, and a
// stall drops the nose. Rings, fuel, damage and the landing rules live here; the
// renderer only paints this state.
import {
  STEP, COURSE_LENGTH, MAX_SPEED, STALL_SPEED, MAX_LANDING_SPEED,
  MAX_LANDING_VSPEED, CEILING, FUEL_BURN, AFTERBURNER_BURN, RING_RADIUS,
  MISSIONS,
} from './config.js';
import { noise1 } from './random.js';
import { groundHeight, riverX, onRunway } from './terrain.js';

export const EVENT_NONE = 0;
export const EVENT_RING = 1;
export const EVENT_NEAR = 2;
export const EVENT_OVER = 4;
export const EVENT_WIN = 8;
export const EVENT_TOUCHDOWN = 16;

const KT_TO_MS = 0.514444;
const FT_TO_M = 0.3048;

// Rings for a mission, generated from its seed: they follow the river down the
// valley, rising and falling smoothly (value noise, not jumps) so a pilot can
// actually fly the course, and the last ring ends well before the strip so
// there is a real final approach.
function buildRings(mission) {
  const rings = [];
  const n = mission.rings;
  for (let i = 0; i < n; i += 1) {
    const s = 1300 + (i / Math.max(1, n - 1)) * 7200;
    const x = riverX(s) + (noise1(i * 0.9 + mission.seed * 0.13) - 0.5) * 300;
    // Rings descend toward the strip, so the last ones set up the landing.
    const taper = 1 - 0.45 * (i / Math.max(1, n - 1));
    const y = (1400 + noise1(i * 0.7 + mission.seed * 0.29) * 1400) * taper;
    rings.push({ s, x, y, r: RING_RADIUS, hit: false, near: false, centre: false });
  }
  return rings;
}

export function createWorld(missionIndex) {
  const mission = MISSIONS[missionIndex % MISSIONS.length];
  const state = {
    missionIndex,
    mission,
    missionList: MISSIONS,
    rings: buildRings(mission),
    s: 0,
    x: 0,
    altitude: 0,
    speed: 0,
    heading: 0,
    pitch: 0,
    roll: 0,
    throttle: 0,
    fuel: mission.fuel,
    score: 0,
    time: 0,
    ringsHit: 0,
    damage: 0,
    onGround: true,
    vspeed: 0,
    afterburner: false,
    stalled: false,
    engineOut: false,
    over: false,
    won: false,
    overReason: '',
    landingBonus: 0,
    message: '',
    messageTime: 0,
  };

  function reset() {
    state.rings = buildRings(mission);
    state.s = 0;
    state.x = 0;
    state.altitude = 0;
    state.speed = 0;
    state.heading = 0;
    state.pitch = 0;
    state.roll = 0;
    state.throttle = 0;
    state.fuel = mission.fuel;
    state.score = 0;
    state.time = 0;
    state.ringsHit = 0;
    state.damage = 0;
    state.onGround = true;
    state.vspeed = 0;
    state.afterburner = false;
    state.stalled = false;
    state.engineOut = false;
    state.over = false;
    state.won = false;
    state.overReason = '';
    state.landingBonus = 0;
    state.message = '';
    state.messageTime = 0;
  }

  function flash(message) {
    state.message = message;
    state.messageTime = 2.2;
  }

  function crash(reason) {
    state.over = true;
    state.overReason = reason;
    state.vspeed = 0;
  }

  // One physics step. `ctl` is {pitch, roll, throttleDelta, afterburner} with
  // pitch/roll in -1..1. `attract` (title screen) flies the plane hands-off.
  function step(dt, ctl, attract) {
    if (state.over || state.won) return EVENT_NONE;
    let events = EVENT_NONE;
    state.time += dt;
    if (state.messageTime > 0) state.messageTime -= dt;

    // Throttle and afterburner.
    if (state.engineOut) {
      state.throttle = 0;
    } else {
      state.throttle = Math.max(0, Math.min(1, state.throttle + (ctl.throttleDelta || 0) * dt));
    }
    state.afterburner = !!ctl.afterburner && state.fuel > 0 && !state.engineOut;
    if (state.afterburner) state.fuel -= AFTERBURNER_BURN * dt;
    else state.fuel -= FUEL_BURN * state.throttle * dt;
    if (state.fuel <= 0) {
      state.fuel = 0;
      if (!state.engineOut) {
        state.engineOut = true;
        flash('FUEL EMPTY — GLIDE TO THE STRIP');
      }
    }

    // Speed chases the throttle; climbing bleeds it, diving gains it.
    const targetSpeed = state.throttle * MAX_SPEED * (state.afterburner ? 1.28 : 1);
    const climbBleed = state.pitch > 0 ? state.pitch * 2.2 : 0;
    const diveGain = state.pitch < 0 ? -state.pitch * 1.6 : 0;
    const accel = state.speed < targetSpeed ? 26 : 14;
    state.speed += Math.max(-accel, Math.min(accel, targetSpeed - state.speed + diveGain - climbBleed)) * dt;
    state.speed = Math.max(0, state.speed);

    // Pitch and roll chase the stick.
    const pitchTarget = attract ? 4 : (ctl.pitch || 0) * 16;
    const rollTarget = attract ? 0 : (ctl.roll || 0) * 55;
    const pitchRate = 26;
    const rollRate = 95;
    state.pitch += Math.max(-pitchRate * dt, Math.min(pitchRate * dt, pitchTarget - state.pitch));
    state.roll += Math.max(-rollRate * dt, Math.min(rollRate * dt, rollTarget - state.roll));

    // Stall: below the floor speed the nose drops on its own.
    state.stalled = state.speed < STALL_SPEED && !state.onGround;
    if (state.stalled) state.pitch = Math.max(state.pitch - 9 * dt, -14);

    // Heading turns with bank; faster turns need more bank.
    const turnRate = state.roll * 0.11 * (state.speed / 220 + 0.35);
    state.heading += turnRate * dt;
    if (state.heading > 180) state.heading -= 360;
    if (state.heading < -180) state.heading += 360;

    // Vertical speed from pitch and speed; thin air above the ceiling.
    let vspeed = state.speed * Math.sin((state.pitch * Math.PI) / 180) * 101;
    if (state.altitude > state.mission.ceiling) vspeed = Math.min(vspeed, 0) + Math.max(0, vspeed) * 0.25;
    if (state.altitude > CEILING) vspeed = Math.min(vspeed, -200);
    state.vspeed = vspeed;

    // Move along the course and sideways with the heading.
    const forward = state.speed * KT_TO_MS * dt;
    state.s += forward * Math.cos((state.heading * Math.PI) / 180);
    state.x += forward * Math.sin((state.heading * Math.PI) / 180);
    state.altitude += (vspeed / 60) * dt;

    // Takeoff: rotate past 110 knots and the wheels leave the runway.
    const ground = groundHeight(state.s, state.x);
    if (state.onGround) {
      state.altitude = ground;
      state.vspeed = 0;
      if (state.speed > 110 && state.pitch > 3) {
        state.onGround = false;
        flash('AIRBORNE');
      }
    } else {
      // Terrain contact.
      if (state.altitude <= ground) {
        const runway = onRunway(state.s, state.x);
        const gentle = state.vspeed > -MAX_LANDING_VSPEED;
        const slow = state.speed < MAX_LANDING_SPEED;
        const aligned = Math.abs(state.heading) < 15;
        if (runway && gentle && slow && aligned) {
          state.altitude = ground;
          state.onGround = true;
          state.vspeed = 0;
          state.won = true;
          const timeBonus = Math.max(0, Math.round((300 - state.time) * 2));
          const fuelBonus = Math.round(state.fuel * 2);
          state.landingBonus = 400 + timeBonus + fuelBonus;
          state.score += state.landingBonus;
          events |= EVENT_WIN | EVENT_TOUCHDOWN;
        } else if (runway && gentle && slow) {
          crash('LANDED CROOKED — OFF THE CENTRELINE');
          events |= EVENT_OVER;
        } else if (runway) {
          crash(state.speed >= MAX_LANDING_SPEED ? 'TOO FAST TO LAND' : 'HIT THE RUNWAY TOO HARD');
          events |= EVENT_OVER;
        } else {
          crash('TERRAIN — FLEW INTO THE GROUND');
          events |= EVENT_OVER;
        }
      }
    }

    // Flew past the field.
    if (!state.over && !state.won && state.s > COURSE_LENGTH + 800) {
      crash('OVERSHOT THE FIELD');
      events |= EVENT_OVER;
    }

    // Rings: crossing a ring's plane scores it.
    for (let i = 0; i < state.rings.length; i += 1) {
      const ring = state.rings[i];
      if (ring.hit) continue;
      const prevS = state.s - forward;
      if (prevS < ring.s && state.s >= ring.s) {
        const dx = state.x - ring.x;
        const dy = (state.altitude - ring.y) * FT_TO_M;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < ring.r * 0.8) {
          ring.hit = true;
          ring.centre = true;
          state.ringsHit += 1;
          state.score += 150;
          flash('DEAD CENTRE +150');
          events |= EVENT_RING;
        } else if (dist < ring.r) {
          ring.hit = true;
          state.ringsHit += 1;
          state.score += 100;
          flash('RING +100');
          events |= EVENT_RING;
        } else if (dist < ring.r * 1.7) {
          ring.near = true;
          state.score += 25;
          flash('NEAR MISS +25');
          events |= EVENT_NEAR;
        }
      }
    }

    return events;
  }

  // The next ring the pilot should aim for (or null when the course is done).
  function nextRing() {
    for (let i = 0; i < state.rings.length; i += 1) {
      if (!state.rings[i].hit && state.rings[i].s > state.s) return state.rings[i];
    }
    return null;
  }

  return { state, reset, step, nextRing };
}
