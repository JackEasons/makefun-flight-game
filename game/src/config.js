// Ridge Runner — configuration: physics constants, mission definitions, screen ids.
// Every number here is tuned for an arcade flight feel: forgiving lift, visible
// speed changes, and a stall that warns before it bites.
export const STEP = 1 / 60;
export const BEST_KEY = 'ridge-runner-best';

// World units: distance along the course in metres, altitude in feet, speed in knots.
export const COURSE_LENGTH = 12000;
export const MAX_SPEED = 420; // knots at full throttle, level flight
export const STALL_SPEED = 95; // knots; below this the nose drops
export const MAX_LANDING_SPEED = 190; // knots; touch down slower than this
export const MAX_LANDING_VSPEED = 900; // feet per minute on touchdown
export const CEILING = 9000; // feet; soft ceiling, the air gets thin above it
export const FUEL_BURN = 0.55; // percent per second at full throttle
export const AFTERBURNER_BURN = 2.4; // percent per second with afterburner
export const RING_RADIUS = 60; // metres; fly through the centre of a ring this wide
export const RUNWAY_HALF_WIDTH = 22; // metres
export const RUNWAY_LENGTH = 900; // metres

// Missions: same engine, three sorties. Rings are generated from the mission seed,
// so every sortie is identical every time it is flown.
export const MISSIONS = [
  {
    id: 'valley',
    name: 'Valley Run',
    brief: '12 rings down the valley, then land.',
    seed: 101,
    rings: 12,
    fuel: 100,
    ceiling: 6500,
    sky: { top: '#2f6fb2', mid: '#7fb2dd', low: '#cfe4f2', sun: '#fff3c4' },
    ground: { fieldA: '#7da05c', fieldB: '#a8a05e', fieldC: '#5d8a4e', river: '#4d8fc4' },
    light: 'day',
  },
  {
    id: 'canyon',
    name: 'Canyon Thread',
    brief: 'Golden hour, tight walls, 14 rings.',
    seed: 202,
    rings: 14,
    fuel: 85,
    ceiling: 4200,
    sky: { top: '#3d3a6e', mid: '#c97e4e', low: '#f2b06e', sun: '#ffd9a0' },
    ground: { fieldA: '#8a6a44', fieldB: '#a8874f', fieldC: '#6e5236', river: '#c97e4e' },
    light: 'golden',
  },
  {
    id: 'night',
    name: 'Night Approach',
    brief: 'Ten rings by moonlight, lit runway.',
    seed: 303,
    rings: 10,
    fuel: 75,
    ceiling: 7000,
    sky: { top: '#0d1530', mid: '#1e2c55', low: '#3a4a7a', sun: '#e8ecff' },
    ground: { fieldA: '#3d5a3a', fieldB: '#4a5a3d', fieldC: '#2e4a30', river: '#2c4a72' },
    light: 'night',
  },
];

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';
export const SCREEN_WIN = 'win';
