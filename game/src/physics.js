// physics.js — movement, ball flight and the laws of the pitch.
// One job: advance positions, bounce the ball off the woodwork and the
// touchlines, and report goals and restarts. No decisions live here.

import { PITCH, PITCH_CX, PITCH_CY, GOAL_HALF, clamp, dist } from './world.js';

export const PLAYER_RADIUS = 13;
export const BALL_RADIUS = 7;
const GROUND_FRICTION = 0.985; // per frame at 60fps, ground ball
const AIR_FRICTION = 0.995;
const GRAVITY = 0.55; // px/frame^2 pulling a lofted ball down
const POST_RADIUS = 5;

// Move one player toward (tx, ty) at up to `speed` px/frame, with a soft
// arrival so AI players do not jitter on their spot.
export function steerPlayer(p, tx, ty, speed, dt) {
  const dx = tx - p.x;
  const dy = ty - p.y;
  const d = Math.hypot(dx, dy);
  if (d < 2) {
    p.vx *= 0.8;
    p.vy *= 0.8;
  } else {
    const want = Math.min(speed, d * 0.12);
    p.vx += ((dx / d) * want - p.vx) * 0.25;
    p.vy += ((dy / d) * want - p.vy) * 0.25;
  }
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  keepPlayerOnPitch(p);
}

export function keepPlayerOnPitch(p) {
  p.x = clamp(p.x, PITCH.x + PLAYER_RADIUS, PITCH.x + PITCH.w - PLAYER_RADIUS);
  p.y = clamp(p.y, PITCH.y + PLAYER_RADIUS, PITCH.y + PITCH.h - PLAYER_RADIUS);
}

// Advance the ball one frame. Returns an event string when the ball does
// something the match must answer: 'goal-blue', 'goal-red', 'goal-kick',
// 'throw-in', or ''.
export function stepBall(match, dt) {
  const b = match.ball;
  if (b.noTrapT > 0) b.noTrapT -= dt;
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  b.z += b.vz * dt;
  if (b.z > 0) {
    b.vz -= GRAVITY * dt;
    b.vx *= AIR_FRICTION;
    b.vy *= AIR_FRICTION;
    if (b.z <= 0) {
      b.z = 0;
      b.vz = 0;
      b.vx *= 0.7; // landing bounce scrubs speed
      b.vy *= 0.7;
    }
  } else {
    b.vx *= Math.pow(GROUND_FRICTION, dt);
    b.vy *= Math.pow(GROUND_FRICTION, dt);
    if (Math.hypot(b.vx, b.vy) < 0.15) {
      b.vx = 0;
      b.vy = 0;
    }
  }
  b.spin += Math.hypot(b.vx, b.vy) * 0.02 * dt;

  // Goal posts: two small circles at each mouth that the ball pings off.
  for (const gx of [PITCH.x, PITCH.x + PITCH.w]) {
    for (const gy of [PITCH_CY - GOAL_HALF, PITCH_CY + GOAL_HALF]) {
      const d = dist(b.x, b.y, gx, gy);
      const min = BALL_RADIUS + POST_RADIUS;
      if (b.z < 24 && d < min && d > 0.01) {
        const nx = (b.x - gx) / d;
        const ny = (b.y - gy) / d;
        const dot = b.vx * nx + b.vy * ny;
        if (dot < 0) {
          b.vx -= 2 * dot * nx;
          b.vy -= 2 * dot * ny;
          b.vx *= 0.75;
          b.vy *= 0.75;
        }
        b.x = gx + nx * min;
        b.y = gy + ny * min;
      }
    }
  }

  // Touchlines (top / bottom): the ball goes out for a throw-in.
  if (b.y < PITCH.y) {
    b.y = PITCH.y;
    return 'throw-in';
  }
  if (b.y > PITCH.y + PITCH.h) {
    b.y = PITCH.y + PITCH.h;
    return 'throw-in';
  }

  // Goal lines: a goal the instant the ball crosses the line inside the
  // mouth — that is the real rule. Outside the mouth it is a goal kick.
  // (Before, a goal only registered 26px past the line, but the net drag
  // below slowed the ball x0.6 every frame past the line, so a weak shot
  // stopped dead inside the net — no goal, no restart, match played dead
  // until the clock expired. The drag now only runs during the goal
  // celebration, when the ball is already in the net.)
  if (b.x < PITCH.x) {
    if (Math.abs(b.y - PITCH_CY) <= GOAL_HALF) return 'goal-red';
    return 'goal-kick';
  }
  if (b.x > PITCH.x + PITCH.w) {
    if (Math.abs(b.y - PITCH_CY) <= GOAL_HALF) return 'goal-blue';
    return 'goal-kick';
  }
  // Inside the net after a goal (the celebration keeps stepping the ball
  // with its velocity already zeroed by onGoal): drag it down so it
  // settles in the net instead of drifting. Unreachable during play —
  // a ball past the line has already returned 'goal-*' above.
  if (b.x < PITCH.x || b.x > PITCH.x + PITCH.w) {
    b.vx *= 0.6;
    b.vy *= 0.6;
  }
  return '';
}

// A loose ball can be picked up: the nearest player inside the trap radius
// takes ownership (keepers may catch balls below head height). The player
// who just passed or shot it cannot trap it straight back while noTrapT
// runs — otherwise every pass dies at the passer's feet.
export function tryTrap(match, p) {
  const b = match.ball;
  if (b.owner || b.z > 26) return false;
  if (b.noTrap === p && b.noTrapT > 0) return false;
  if (dist(p.x, p.y, b.x, b.y) < PLAYER_RADIUS + BALL_RADIUS + 6) {
    b.owner = p;
    b.noTrap = null;
    b.noTrapT = 0;
    b.vx = 0;
    b.vy = 0;
    b.vz = 0;
    b.z = 0;
    b.lastTouch = p.team;
    return true;
  }
  return false;
}

// While owned, the ball rides a step ahead of its carrier's movement.
export function carryBall(match, p, dt) {
  const b = match.ball;
  const speed = Math.hypot(p.vx, p.vy);
  const ax = speed > 0.5 ? p.vx / speed : (p.team === 'blue' ? 1 : -1);
  const ay = speed > 0.5 ? p.vy / speed : 0;
  b.x = p.x + ax * (PLAYER_RADIUS + 4);
  b.y = p.y + ay * (PLAYER_RADIUS + 4);
  b.z = 0;
  void dt;
}

// Push overlapping players apart so the pack does not collapse into one dot.
export function separatePlayers(players) {
  for (let i = 0; i < players.length; i++) {
    for (let j = i + 1; j < players.length; j++) {
      const a = players[i];
      const c = players[j];
      const dx = c.x - a.x;
      const dy = c.y - a.y;
      const d = Math.hypot(dx, dy);
      const min = PLAYER_RADIUS * 2 - 2;
      if (d > 0.01 && d < min) {
        const push = (min - d) / 2;
        const nx = dx / d;
        const ny = dy / d;
        a.x -= nx * push;
        a.y -= ny * push;
        c.x += nx * push;
        c.y += ny * push;
      }
    }
  }
}

// Where a throw-in / goal kick restarts from, and who takes it.
export function restartSpot(match, kind) {
  const b = match.ball;
  if (kind === 'throw-in') {
    return {
      x: clamp(b.x, PITCH.x + 40, PITCH.x + PITCH.w - 40),
      y: b.y <= PITCH.y + 2 ? PITCH.y + 30 : PITCH.y + PITCH.h - 30,
    };
  }
  // Goal kick: the defending keeper's team takes it from their own box.
  const defending = b.lastTouch === 'blue' ? 'red' : 'blue';
  const gx = defending === 'blue' ? PITCH.x + 90 : PITCH.x + PITCH.w - 90;
  return { x: gx, y: PITCH_CY, team: defending };
}
