// actions.js — what players DO with the ball: directed passes, charged
// shots, tackles and sprinting with stamina. One job: turn an intent
// (human or AI) into ball velocity and possession changes.

import { PITCH, PITCH_CX, PITCH_CY, clamp, dist, attackGoal } from './world.js';
import { PLAYER_RADIUS, BALL_RADIUS } from './physics.js';

const PASS_SPEED = 11; // px/frame at 60fps, a crisp ground pass
const SHOT_MIN = 9;
const SHOT_MAX = 19;
const TACKLE_RADIUS = PLAYER_RADIUS + BALL_RADIUS + 10;

// Pick the pass target: the teammate most in the direction the passer is
// moving or facing, weighted toward forward progress and open space.
export function choosePassTarget(match, passer) {
  const mates = match.players.filter((p) => p.team === passer.team && p !== passer);
  const dirX = Math.hypot(passer.vx, passer.vy) > 0.5 ? passer.vx : passer.team === 'blue' ? 1 : -1;
  const dirY = Math.hypot(passer.vx, passer.vy) > 0.5 ? passer.vy : 0;
  const dl = Math.hypot(dirX, dirY) || 1;
  let best = null;
  let bestScore = -Infinity;
  for (const m of mates) {
    const dx = m.x - passer.x;
    const dy = m.y - passer.y;
    const d = Math.hypot(dx, dy) || 1;
    const forward = (dx * dirX + dy * dirY) / (d * dl); // 1 = straight ahead
    const progress = passer.team === 'blue' ? dx : -dx; // yards gained
    // Prefer a teammate ahead and upfield, not too close, not across the
    // whole pitch; punish a target with a red shirt standing on them.
    const nearestFoe = Math.min(
      ...match.players.filter((p) => p.team !== passer.team).map((p) => dist(p.x, p.y, m.x, m.y)),
    );
    const score = forward * 2.2 + progress / 260 + Math.min(nearestFoe, 120) / 240
      - Math.abs(d - 240) / 900;
    if (score > bestScore) {
      bestScore = score;
      best = m;
    }
  }
  return best;
}

// Roll a ground pass to `target`, leading them by their velocity.
export function playPass(match, passer, target) {
  const b = match.ball;
  if (b.owner !== passer || !target) return false;
  const lead = 14;
  const tx = target.x + target.vx * lead;
  const ty = target.y + target.vy * lead;
  const dx = tx - b.x;
  const dy = ty - b.y;
  const d = Math.hypot(dx, dy) || 1;
  const speed = Math.min(PASS_SPEED, 6 + d * 0.02);
  b.owner = null;
  b.noTrap = passer; // the passer cannot trap their own pass straight back
  b.noTrapT = 25;
  b.vx = (dx / d) * speed;
  b.vy = (dy / d) * speed;
  b.vz = 0;
  b.z = 0;
  b.lastTouch = passer.team;
  target.flash = 0.6; // receiver lights up so the pass reads on screen
  return true;
}

// Fire a shot. `power` 0..1 comes from the charge meter; `aimX/aimY` is the
// target point (mouse cursor, or the goal mouth for a keyboard shot). The
// ball leaves the ground with a rising arc and a shadow that shrinks.
export function takeShot(match, shooter, power, aimX, aimY) {
  const b = match.ball;
  if (b.owner !== shooter) return false;
  const goal = attackGoal(shooter.team);
  // Aim at the point, but pull it toward the mouth so wild clicks still
  // threaten the goal instead of row Z.
  const ax = clamp(aimX, goal.x - 4, goal.x + 4);
  const ay = clamp(aimY, goal.top + 8, goal.bottom - 8);
  const dx = ax - b.x;
  const dy = ay - b.y;
  const d = Math.hypot(dx, dy) || 1;
  const speed = SHOT_MIN + (SHOT_MAX - SHOT_MIN) * power;
  const spread = (1 - power) * 0.12; // weak shots wobble more
  const ang = Math.atan2(dy, dx) + (Math.random() - 0.5) * spread;
  b.owner = null;
  b.noTrap = shooter; // the shooter cannot trap their own shot straight back
  b.noTrapT = 15;
  b.vx = Math.cos(ang) * speed;
  b.vy = Math.sin(ang) * speed;
  b.vz = 2.2 + power * 3.4; // the arc: stronger shots climb higher
  b.z = 2;
  b.lastTouch = shooter.team;
  match.shots[shooter.team] += 1;
  shooter.kickCooldown = 0.4;
  return true;
}

// A defender's tackle: if the ball carrier is in reach and the tackle
// lands, the ball pops loose in front of the tackler.
export function tryTackle(match, tackler) {
  const b = match.ball;
  if (!b.owner || b.owner.team === tackler.team) return false;
  if (tackler.kickCooldown > 0) return false;
  if (dist(tackler.x, tackler.y, b.x, b.y) > TACKLE_RADIUS) return false;
  const carrier = b.owner;
  const dx = tackler.x - carrier.x;
  const dy = tackler.y - carrier.y;
  const d = Math.hypot(dx, dy) || 1;
  b.owner = null;
  b.vx = (dx / d) * 5 + tackler.vx;
  b.vy = (dy / d) * 5 + tackler.vy;
  b.lastTouch = tackler.team;
  tackler.kickCooldown = 0.8;
  carrier.kickCooldown = 0.3;
  return true;
}

// Sprint: Shift while moving. Drains stamina; empty legs run slower until
// it recovers. Returns the speed multiplier for this frame.
export function sprintFactor(p, wantSprint, dt) {
  const frames = dt; // dt is in 60fps frames
  if (wantSprint && p.stamina > 1) {
    p.stamina = Math.max(0, p.stamina - 0.55 * frames);
    p.sprinting = true;
    return 1.38;
  }
  p.sprinting = false;
  p.stamina = Math.min(100, p.stamina + (p.stamina < 20 ? 0.35 : 0.22) * frames);
  return p.stamina < 20 ? 0.78 : 1; // gassed players jog
}

// Base run speed for a role: forwards are quickest, keepers slowest.
export function baseSpeed(p) {
  if (p.role === 'GK') return 2.5;
  if (p.role === 'FWD') return 3.4;
  return 3.1;
}

// Where the ball carrier's team wants the ball to go next, used by the AI
// to decide between passing and shooting.
export function shootingRange(p) {
  const goal = attackGoal(p.team);
  return dist(p.x, p.y, goal.x, PITCH_CY);
}
