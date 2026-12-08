// ai.js — the other nine players. One job: decide where each AI player
// runs and when they pass, shoot or tackle, so the match plays itself
// around the human.
//   - Teammates make runs: forwards push up when their team has the ball,
//     everyone drops goalside when they do not.
//   - Opponents press: the two nearest reds hunt the ball carrier, the
//     rest hold a goalside shape.
//   - Keepers shuffle along their line tracking the ball and dive at shots.

import { PITCH, PITCH_CX, PITCH_CY, GOAL_HALF, clamp, dist, attackGoal, teamOf } from './world.js';
import { steerPlayer, keepPlayerOnPitch } from './physics.js';
import { choosePassTarget, playPass, takeShot, tryTackle, baseSpeed, sprintFactor, shootingRange } from './actions.js';

const PRESS_SPEED = 3.3;
const SUPPORT_SPEED = 3.0;

// A player's attacking home: formation spot shifted upfield when their team
// has the ball, so forwards make runs instead of standing on their spot.
function attackingSpot(p, match) {
  const shift = p.team === 'blue' ? 150 : -150;
  const roleShift = p.role === 'FWD' ? shift : p.role === 'DEF' ? shift * 0.45 : 0;
  return {
    x: clamp(p.homeX + roleShift, PITCH.x + 30, PITCH.x + PITCH.w - 30),
    y: p.homeY,
  };
}

function defendingSpot(p, match) {
  const b = match.ball;
  const goalside = p.team === 'blue' ? 1 : -1;
  // Drop between the ball and our own goal, biased toward our home spot.
  const gx = p.team === 'blue' ? PITCH.x : PITCH.x + PITCH.w;
  return {
    x: clamp(p.homeX * 0.6 + (gx + (b.x - gx) * 0.35) * 0.4, PITCH.x + 30, PITCH.x + PITCH.w - 30),
    y: clamp(p.homeY * 0.55 + b.y * 0.45, PITCH.y + 30, PITCH.y + PITCH.h - 30),
  };
}

// Keeper positioning: shuffle along the line, a step out when the ball is
// close, tracking the ball's height on the pitch.
function keeperSpot(p, match) {
  const b = match.ball;
  const lineX = p.team === 'blue' ? PITCH.x + 16 : PITCH.x + PITCH.w - 16;
  const out = clamp(dist(b.x, b.y, lineX, PITCH_CY) < 260 ? 26 : 8, 8, 30);
  const dir = p.team === 'blue' ? 1 : -1;
  return {
    x: lineX + dir * out,
    y: clamp(PITCH_CY + (b.y - PITCH_CY) * 0.38, PITCH_CY - GOAL_HALF + 6, PITCH_CY + GOAL_HALF - 6),
  };
}

// A keeper dives when a fast ball is heading for their goal: a burst of
// speed toward the ball's line, then a slow recovery.
function keeperDive(p, match, dt) {
  const b = match.ball;
  if (p.diveT > 0) {
    p.diveT -= dt / 60;
    steerPlayer(p, p.diveX, p.diveY, 6.5, dt);
    return true;
  }
  if (b.owner) return false;
  const speed = Math.hypot(b.vx, b.vy);
  if (speed < 7 || b.z > 30) return false;
  const goalX = p.team === 'blue' ? PITCH.x : PITCH.x + PITCH.w;
  const headingHere = (p.team === 'blue' && b.vx < 0) || (p.team === 'red' && b.vx > 0);
  if (!headingHere) return false;
  // Where will the ball cross our line?
  const t = (goalX - b.x) / (b.vx || 0.001);
  if (t < 0 || t > 40) return false;
  const crossY = b.y + b.vy * t;
  if (Math.abs(crossY - PITCH_CY) > GOAL_HALF + 26) return false;
  p.diveT = 0.55;
  p.diveX = clamp(goalX + (p.team === 'blue' ? -14 : 14), PITCH.x, PITCH.x + PITCH.w);
  p.diveY = clamp(crossY, PITCH_CY - GOAL_HALF - 10, PITCH_CY + GOAL_HALF + 10);
  return true;
}

// One AI decision tick for a single outfield player.
function outfieldAI(p, match, dt) {
  const b = match.ball;
  const hasBall = b.owner === p;
  const myBall = b.owner && b.owner.team === p.team;
  const theirBall = b.owner && b.owner.team !== p.team;

  if (hasBall) {
    // AI ball carrier: dribble upfield, pass if pressed, shoot if close.
    const goal = attackGoal(p.team);
    const range = shootingRange(p);
    if (range < 280 && Math.random() < 0.03 * dt) {
      takeShot(match, p, 0.55 + Math.random() * 0.4,
        goal.x, PITCH_CY + (Math.random() - 0.5) * GOAL_HALF);
      return;
    }
    const nearestFoe = Math.min(
      ...match.players.filter((q) => q.team !== p.team).map((q) => dist(q.x, q.y, p.x, p.y)),
    );
    if (nearestFoe < 55 && Math.random() < 0.09 * dt) {
      const target = choosePassTarget(match, p);
      if (target) playPass(match, p, target);
      return;
    }
    const dir = p.team === 'blue' ? 1 : -1;
    const laneY = clamp(p.y + (Math.random() - 0.5) * 4, PITCH.y + 40, PITCH.y + PITCH.h - 40);
    steerPlayer(p, p.x + dir * 160, laneY, baseSpeed(p), dt);
    return;
  }

  if (myBall) {
    // Off the ball, our team has it: make a run into space upfield.
    const spot = attackingSpot(p, match);
    const lane = p.role === 'FWD'
      ? { x: spot.x + (p.team === 'blue' ? 90 : -90), y: clamp(spot.y + (p.id.endsWith('3') ? -70 : 70), PITCH.y + 40, PITCH.y + PITCH.h - 40) }
      : spot;
    steerPlayer(p, lane.x, lane.y, SUPPORT_SPEED, dt);
    return;
  }

  if (theirBall) {
    // Press: the two closest reds hunt the carrier, the rest hold shape.
    const carrier = b.owner;
    const foes = match.players
      .filter((q) => q.team === p.team && q.role !== 'GK')
      .sort((a, c) => dist(a.x, a.y, carrier.x, carrier.y) - dist(c.x, c.y, carrier.x, carrier.y));
    const pressing = foes[0] === p || foes[1] === p;
    if (pressing) {
      // Only the closest hunter runs at full press speed; the second
      // closes slower, leaving the carrier a lane to pass into.
      const speed = foes[0] === p ? PRESS_SPEED : PRESS_SPEED - 0.4;
      steerPlayer(p, carrier.x, carrier.y, speed, dt);
      // Give the carrier a beat after kick-off before the tackle lands:
      // the human needs a second to pick a pass, not an instant mugging.
      if (match.phaseT > 1.0) tryTackle(match, p);
    } else {
      const spot = defendingSpot(p, match);
      steerPlayer(p, spot.x, spot.y, SUPPORT_SPEED, dt);
    }
    return;
  }

  // Loose ball: nearest player on each team chases it, the rest shape up.
  const chasers = match.players
    .filter((q) => q.team === p.team && q.role !== 'GK')
    .sort((a, c) => dist(a.x, a.y, b.x, b.y) - dist(c.x, c.y, b.x, b.y));
  if (chasers[0] === p) {
    steerPlayer(p, b.x, b.y, baseSpeed(p), dt);
  } else {
    // Our last touch: push up for the second ball; theirs: hold shape.
    const spot = b.lastTouch === p.team ? attackingSpot(p, match) : defendingSpot(p, match);
    steerPlayer(p, spot.x, spot.y, SUPPORT_SPEED, dt);
  }
}

// Drive every AI player one frame. The human's controlled Blue is skipped:
// main.js moves them from input instead.
export function stepAI(match, dt) {
  for (const p of match.players) {
    if (p.id === match.controlledId) continue;
    if (p.kickCooldown > 0) p.kickCooldown -= dt / 60;
    if (p.flash > 0) p.flash -= dt / 60;
    if (p.role === 'GK') {
      if (!keeperDive(p, match, dt)) {
        const spot = keeperSpot(p, match);
        steerPlayer(p, spot.x, spot.y, 2.8, dt);
      }
    } else {
      outfieldAI(p, match, dt);
    }
    keepPlayerOnPitch(p);
    // Sprinting is an AI luxury too: pressing players burn stamina.
    sprintFactor(p, p.sprinting, dt);
  }
}

// When the human passes, control switches to the receiver; when the ball
// goes loose, control goes to the nearest Blue. Called by main.js.
export function autoSwitchControl(match) {
  const b = match.ball;
  if (b.owner && b.owner.team === 'blue') {
    match.controlledId = b.owner.id;
    return;
  }
  if (!b.owner) {
    const blues = teamOf(match, 'blue').filter((p) => p.role !== 'GK');
    blues.sort((a, c) => dist(a.x, a.y, b.x, b.y) - dist(c.x, c.y, b.x, b.y));
    if (blues[0]) match.controlledId = blues[0].id;
  }
}
