// world.js — pitch geometry, team definitions and match state for
// "Harbor Lights Soccer" (original 5-a-side night game).
// One job: hold the numbers every other module reads, and build/reset a match.

export const VIEW_W = 1280;
export const VIEW_H = 720;

// Pitch rectangle (the playing surface inside the stands).
export const PITCH = { x: 150, y: 100, w: 980, h: 520 };
export const PITCH_CX = PITCH.x + PITCH.w / 2;
export const PITCH_CY = PITCH.y + PITCH.h / 2;
export const GOAL_HALF = 58; // half-width of the goal mouth, in px
export const GOAL_DEPTH = 26; // how far the net sticks out past the line
export const MATCH_SECONDS = 120; // a full match lasts two minutes

export const TEAMS = {
  blue: {
    key: 'blue',
    name: 'Harbor Blues',
    short: 'BLUES',
    shirt: '#2f7fe0',
    trim: '#bfe0ff',
    shorts: '#123a6e',
    attack: +1, // attacks the right-hand goal
    homeGoalX: PITCH.x,
  },
  red: {
    key: 'red',
    name: 'Ember Reds',
    short: 'REDS',
    shirt: '#e0402f',
    trim: '#ffd2c8',
    shorts: '#6e1410',
    attack: -1, // attacks the left-hand goal
    homeGoalX: PITCH.x + PITCH.w,
  },
};

// Formation spots, as fractions of the pitch from a team's own goal line
// (u) across and from the top touchline (v) down. Five players: keeper,
// two defenders, two forwards.
const FORMATION = [
  { role: 'GK',  u: 0.04, v: 0.50, num: 1 },
  { role: 'DEF', u: 0.28, v: 0.28, num: 2 },
  { role: 'DEF', u: 0.28, v: 0.72, num: 3 },
  { role: 'FWD', u: 0.58, v: 0.30, num: 9 },
  { role: 'FWD', u: 0.58, v: 0.70, num: 10 },
];

export function makePlayer(teamKey, spot, index) {
  const team = TEAMS[teamKey];
  const u = team.attack === 1 ? spot.u : 1 - spot.u;
  return {
    id: `${teamKey}-${index}`,
    team: teamKey,
    role: spot.role,
    num: spot.num,
    x: PITCH.x + u * PITCH.w,
    y: PITCH.y + spot.v * PITCH.h,
    vx: 0,
    vy: 0,
    homeX: PITCH.x + u * PITCH.w,
    homeY: PITCH.y + spot.v * PITCH.h,
    stamina: 100,
    sprinting: false,
    kickCooldown: 0,
    diveT: 0, // goalkeeper dive timer, 0 = not diving
    diveX: 0,
    diveY: 0,
    flash: 0, // highlight timer after receiving a pass
  };
}

export function makeBall() {
  return {
    x: PITCH_CX,
    y: PITCH_CY,
    z: 0, // height above the turf, for shot arcs
    vx: 0,
    vy: 0,
    vz: 0,
    lastTouch: 'blue', // team that last touched it (throw-in / goal-kick calls)
    owner: null, // player currently dribbling it, or null while loose
    noTrap: null, // player barred from trapping it (just passed / shot)
    noTrapT: 0, // frames that bar lasts
    spin: 0,
  };
}

// A fresh match: both teams in formation, Blues kicking off at centre.
export function createMatch() {
  const players = [];
  for (const key of ['blue', 'red']) {
    FORMATION.forEach((spot, i) => players.push(makePlayer(key, spot, i)));
  }
  const match = {
    players,
    ball: makeBall(),
    score: { blue: 0, red: 0 },
    clock: MATCH_SECONDS, // seconds remaining
    phase: 'kickoff', // kickoff | play | goal | fulltime
    phaseT: 0, // seconds spent in the current phase
    goalScorer: null, // 'blue' | 'red' while the GOAL banner shows
    controlledId: 'blue-4', // the Blue forward the human drives
    charge: 0, // shot-charge 0..1 while S / mouse is held
    charging: false,
    passTrail: [], // recent ball positions, drawn as a motion trail
    confetti: [],
    crowdExcite: 0, // 0..1, crowd jump energy (spikes on a goal)
    message: '',
    messageT: 0,
    shots: { blue: 0, red: 0 },
    events: [], // text log of goals, for the full-time screen
  };
  resetKickoff(match, 'blue');
  return match;
}

// Put everyone back in formation and give the named team the centre ball.
export function resetKickoff(match, teamKey) {
  for (const p of match.players) {
    p.x = p.homeX;
    p.y = p.homeY;
    p.vx = 0;
    p.vy = 0;
    p.diveT = 0;
    p.kickCooldown = 0;
  }
  const kicker = match.players.find((p) => p.team === teamKey && p.role === 'FWD');
  match.ball.x = PITCH_CX;
  match.ball.y = PITCH_CY;
  match.ball.z = 0;
  match.ball.vx = 0;
  match.ball.vy = 0;
  match.ball.vz = 0;
  match.ball.owner = kicker;
  match.ball.lastTouch = teamKey;
  match.controlledId = kicker.id;
  match.passTrail = [];
  match.charge = 0;
  match.charging = false;
}

export function controlledPlayer(match) {
  return match.players.find((p) => p.id === match.controlledId);
}

export function teamOf(match, teamKey) {
  return match.players.filter((p) => p.team === teamKey);
}

export function goalmouthY() {
  return { top: PITCH_CY - GOAL_HALF, bottom: PITCH_CY + GOAL_HALF };
}

// The goal a team attacks: its x line and mouth.
export function attackGoal(teamKey) {
  const team = TEAMS[teamKey];
  const x = team.attack === 1 ? PITCH.x + PITCH.w : PITCH.x;
  return { x, ...goalmouthY() };
}

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

export function formatClock(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
