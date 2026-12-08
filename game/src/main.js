// main.js — the game loop and the match state machine.
// One job: read input, drive the human player, run the phases
// (kickoff → play → goal → fulltime), and hand each frame to render.js.
// Screenshot states (?shot=cover|pass|goal|fulltime) set the match up
// deterministically so the screenshots are real states of this same code.

import {
  VIEW_W, VIEW_H, PITCH, PITCH_CX, PITCH_CY, GOAL_HALF, MATCH_SECONDS,
  createMatch, resetKickoff, controlledPlayer, formatClock,
} from './world.js';
import { createInput } from './input.js';
import { stepBall, tryTrap, carryBall, separatePlayers, restartSpot } from './physics.js';
import { choosePassTarget, playPass, takeShot, tryTackle, sprintFactor, baseSpeed } from './actions.js';
import { stepAI, autoSwitchControl } from './ai.js';
import { createAudio } from './audio.js';
import { renderGame } from './render.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const input = createInput(canvas);
const audio = createAudio();
const match = createMatch();

let paused = false;
let lastT = performance.now();
let elapsed = 0; // seconds since load, drives crowd bob and light breathing
let shotMode = null; // null in normal play; 'cover' | 'pass' | 'goal' | 'fulltime'

const CONFETTI_COLORS = ['#ffe14d', '#ff5a3c', '#37d67a', '#7db4ff', '#ff8ad8', '#ffffff'];

function showMessage(text, seconds = 2.2) {
  match.message = text;
  match.messageT = seconds;
}

function burstConfetti(n = 160) {
  for (let i = 0; i < n; i++) {
    match.confetti.push({
      x: Math.random() * VIEW_W,
      y: -20 - Math.random() * 120,
      vx: (Math.random() - 0.5) * 60,
      vy: 90 + Math.random() * 160,
      w: 6 + Math.random() * 6,
      h: 4 + Math.random() * 6,
      rot: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 6,
      color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
    });
  }
}

function onGoal(scoringTeam) {
  match.score[scoringTeam] += 1;
  match.goalScorer = scoringTeam;
  match.phase = 'goal';
  match.phaseT = 0;
  match.crowdExcite = 1;
  match.ball.owner = null;
  match.ball.vx = 0;
  match.ball.vy = 0;
  const mins = formatClock(match.clock);
  match.events.push(`${scoringTeam === 'blue' ? 'Harbor Blues' : 'Ember Reds'} score — ${match.score.blue}:${match.score.red} (${mins})`);
  burstConfetti();
  audio.cheer(true);
  audio.horn();
}

// A restart after the ball leaves play: throw-in to the team that did not
// touch it last, goal kick to the defending keeper's team.
function onRestart(kind) {
  const spot = restartSpot(match, kind);
  const takingTeam = kind === 'throw-in'
    ? (match.ball.lastTouch === 'blue' ? 'red' : 'blue')
    : spot.team;
  const taker = match.players
    .filter((p) => p.team === takingTeam && p.role !== 'GK')
    .sort((a, b) => Math.hypot(a.x - spot.x, a.y - spot.y) - Math.hypot(b.x - spot.x, b.y - spot.y))[0];
  match.ball.x = spot.x;
  match.ball.y = spot.y;
  match.ball.z = 0;
  match.ball.vx = 0;
  match.ball.vy = 0;
  match.ball.vz = 0;
  match.ball.owner = taker || null;
  match.ball.lastTouch = takingTeam;
  if (taker) {
    taker.x = spot.x;
    taker.y = spot.y;
  }
  if (kind === 'goal-kick' && spot.team === 'blue') {
    // Goal kicks go to the keeper, who plays it out from the box.
    const gk = match.players.find((p) => p.team === 'blue' && p.role === 'GK');
    match.ball.owner = gk;
    gk.x = spot.x;
    gk.y = spot.y;
  }
  showMessage(kind === 'throw-in' ? 'Throw-in' : 'Goal kick');
  audio.whistle(1);
}

function endMatch() {
  match.phase = 'fulltime';
  match.phaseT = 0;
  match.ball.owner = null;
  match.charge = 0;
  match.charging = false;
  audio.whistle(3);
  audio.cheer(match.score.blue !== match.score.red);
}

function restartMatch() {
  const fresh = createMatch();
  match.players = fresh.players;
  match.ball = fresh.ball;
  match.score = fresh.score;
  match.clock = fresh.clock;
  match.phase = 'kickoff';
  match.phaseT = 0;
  match.goalScorer = null;
  match.controlledId = fresh.controlledId;
  match.charge = 0;
  match.charging = false;
  match.passTrail = [];
  match.confetti = [];
  match.crowdExcite = 0;
  match.message = '';
  match.messageT = 0;
  match.shots = fresh.shots;
  match.events = [];
  paused = false;
}

// ---- human control, one frame of 'play' ----

function stepHuman(dt) {
  const me = controlledPlayer(match);
  if (!me) return;
  if (me.kickCooldown > 0) me.kickCooldown -= dt / 60;
  if (me.flash > 0) me.flash -= dt / 60;

  const wantSprint = input.keys.has('ShiftLeft') || input.keys.has('ShiftRight');
  const speed = baseSpeed(me) * sprintFactor(me, wantSprint, dt)
    * (match.ball.owner === me ? 0.88 : 1); // dribbling is a touch slower
  me.x += input.moveX * speed * dt;
  me.y += input.moveY * speed * dt;
  me.x = Math.max(PITCH.x + 13, Math.min(PITCH.x + PITCH.w - 13, me.x));
  me.y = Math.max(PITCH.y + 13, Math.min(PITCH.y + PITCH.h - 13, me.y));
  // Smooth velocity for the pass-lead and the dribble direction.
  me.vx += (input.moveX * speed - me.vx) * 0.3;
  me.vy += (input.moveY * speed - me.vy) * 0.3;

  const hasBall = match.ball.owner === me;
  if (hasBall) {
    if (input.passPressed) {
      const target = choosePassTarget(match, me);
      if (target && playPass(match, me, target)) {
        audio.kick(0.4);
        autoSwitchControl(match);
      }
    } else if (input.shotHeld) {
      // Charging: the meter fills, the player plants their feet.
      match.charging = true;
      match.shotByMouse = input.shotByMouse; // latched: release may come later
      match.charge = Math.min(1, match.charge + dt / 45);
      me.vx *= 0.86;
      me.vy *= 0.86;
    } else if (input.shotReleased || (match.charging && !input.shotHeld)) {
      // Release fires toward the mouse for a mouse shot; a keyboard shot
      // goes for the far post, across the keeper, not at their chest.
      const aimX = match.shotByMouse ? input.mouseX : PITCH.x + PITCH.w;
      const aimY = match.shotByMouse
        ? input.mouseY
        : PITCH_CY + (me.y >= PITCH_CY ? -1 : 1) * (GOAL_HALF - 14);
      if (takeShot(match, me, Math.max(0.25, match.charge), aimX, aimY)) {
        audio.kick(match.charge);
      }
      match.charging = false;
      match.charge = 0;
    }
  } else {
    match.charging = false;
    match.charge = 0;
    // Defending: get close and win it back.
    tryTackle(match, me);
  }
}

// ---- one frame of the match ----

function step(dt) {
  match.phaseT += dt / 60;
  if (match.messageT > 0) match.messageT -= dt / 60;
  match.crowdExcite = Math.max(0, match.crowdExcite - dt / 240);
  // Confetti falls and fades.
  for (const c of match.confetti) {
    c.x += c.vx * dt / 60;
    c.y += c.vy * dt / 60;
    c.rot += c.vr * dt / 60;
  }
  match.confetti = match.confetti.filter((c) => c.y < VIEW_H + 30);

  if (match.phase === 'kickoff') {
    if (input.startPressed) {
      match.phase = 'play';
      match.phaseT = 0;
      audio.whistle(1);
    }
    return;
  }

  if (match.phase === 'goal') {
    // Celebrate, then kick off again to the team that conceded.
    stepBall(match, dt);
    if (match.phaseT > 2.8) {
      resetKickoff(match, match.goalScorer === 'blue' ? 'red' : 'blue');
      match.goalScorer = null;
      match.phase = 'play';
      match.phaseT = 0;
      showMessage('Kick-off');
    }
    return;
  }

  if (match.phase === 'fulltime') return;

  // Phase 'play': the clock runs, everyone moves, the ball flies.
  match.clock -= dt / 60;
  if (match.clock <= 0) {
    match.clock = 0;
    endMatch();
    return;
  }

  stepHuman(dt);
  stepAI(match, dt);
  separatePlayers(match.players);

  const b = match.ball;
  if (b.owner) {
    carryBall(match, b.owner, dt);
  } else {
    // Loose ball: anyone close enough traps it; track the trail for the
    // pass/shot motion blur while it travels.
    for (const p of match.players) {
      if (tryTrap(match, p)) {
        audio.kick(0.15);
        autoSwitchControl(match);
        break;
      }
    }
    const speed = Math.hypot(b.vx, b.vy);
    if (speed > 4) {
      match.passTrail.push({ x: b.x, y: b.y, z: b.z });
      if (match.passTrail.length > 14) match.passTrail.shift();
    } else if (match.passTrail.length > 0) {
      match.passTrail.shift();
    }
    const event = stepBall(match, dt);
    if (event === 'goal-blue') onGoal('blue');
    else if (event === 'goal-red') onGoal('red');
    else if (event === 'goal-kick' || event === 'throw-in') onRestart(event);
  }
}

// ---- deterministic screenshot states ----
// Each is a real state of this same code, set up before the first frame:
//   ?shot=cover    kickoff done, play just started, 0-0, clock running
//   ?shot=pass     a Blues pass travelling upfield toward a flashing receiver
//   ?shot=goal     GOAL banner up, crowd jumping, scoreboard 1-0
//   ?shot=fulltime the full-time screen after a 2-1 Blues win

function applyShotState(mode) {
  shotMode = mode;
  if (mode === 'cover') {
    match.phase = 'play';
    match.phaseT = 0;
    match.clock = 118;
    // The ball rides at the kicker's feet, clearly clear of the player
    // sprite so it reads at thumbnail scale (at +17 it hid behind the
    // kicker and only a sliver showed).
    const kicker = match.players.find((p) => p.id === match.controlledId);
    if (kicker) {
      match.ball.x = kicker.x + 25;
      match.ball.y = kicker.y + 6;
    }
    return;
  }
  if (mode === 'pass') {
    match.phase = 'play';
    match.phaseT = 0;
    match.clock = 87;
    const passer = match.players.find((p) => p.id === 'blue-4');
    const receiver = match.players.find((p) => p.id === 'blue-3');
    passer.x = PITCH_CX + 40;
    passer.y = PITCH_CY + 30;
    receiver.x = PITCH_CX + 250;
    receiver.y = PITCH_CY - 90;
    receiver.flash = 1;
    match.ball.owner = null;
    // Ball well upfield, close to the flashing receiver, with a long
    // trail behind it — at contact-sheet scale a 7px ball and a faint
    // 3-dot trail vanished and the shot read as a near-duplicate of cover.
    match.ball.x = PITCH_CX + 190;
    match.ball.y = PITCH_CY - 58;
    match.ball.vx = 10;
    match.ball.vy = -3.4;
    match.ball.lastTouch = 'blue';
    match.controlledId = 'blue-3';
    match.passTrail = [];
    for (let i = 0; i < 8; i++) {
      const f = i / 7;
      match.passTrail.push({
        x: PITCH_CX + 46 + f * (190 - 46),
        y: PITCH_CY + 28 + f * (-58 - 28),
        z: 0,
      });
    }
    return;
  }
  if (mode === 'goal') {
    match.phase = 'play';
    match.phaseT = 0;
    match.clock = 64;
    match.ball.x = PITCH.x + PITCH.w - 4;
    match.ball.y = PITCH_CY + 6;
    match.ball.vx = 12;
    match.ball.vy = 0;
    match.ball.owner = null;
    onGoal('blue');
    match.phaseT = 0.6; // banner fully popped, confetti mid-fall
    match.ball.x = PITCH.x + PITCH.w + 8;
    match.ball.y = PITCH_CY + 6;
    for (let i = 0; i < 90; i++) {
      match.confetti.push({
        x: Math.random() * VIEW_W,
        y: Math.random() * 320,
        vx: (Math.random() - 0.5) * 60,
        vy: 90 + Math.random() * 160,
        w: 6 + Math.random() * 6,
        h: 4 + Math.random() * 6,
        rot: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 6,
        color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
      });
    }
    return;
  }
  if (mode === 'fulltime') {
    match.phase = 'play';
    match.phaseT = 0;
    match.clock = 0;
    match.score.blue = 2;
    match.score.red = 1;
    match.shots.blue = 7;
    match.shots.red = 4;
    match.events = [
      'Harbor Blues score — 1:0 (01:12)',
      'Ember Reds score — 1:1 (00:48)',
      'Harbor Blues score — 2:1 (00:21)',
    ];
    endMatch();
  }
}

// ---- frame loop ----

function frame(now) {
  const dt = Math.min(3, (now - lastT) / (1000 / 60)); // in 60fps frames
  lastT = now;
  elapsed += dt / 60;
  input.beginFrame();
  if (input.anyKey) audio.ensure();
  if (input.mutePressed) audio.setMuted(!audio.muted);
  if (input.pausePressed && match.phase === 'play') paused = !paused;
  if (input.restartPressed && match.phase === 'fulltime') restartMatch();
  // Clicking Play Again on the full-time screen restarts.
  if (match.phase === 'fulltime' && input.mouseDown) {
    const mx = input.mouseX;
    const my = input.mouseY;
    if (mx > VIEW_W / 2 - 110 && mx < VIEW_W / 2 + 110 && my > 590 && my < 638) {
      restartMatch();
    }
  }
  // Screenshot states freeze the clock: the shot is the state, not a race.
  if (!paused && !shotMode) step(dt);
  if (!paused && shotMode) {
    // Let the crowd and confetti animate, but hold the match itself still.
    match.phaseT += dt / 60;
    match.crowdExcite = 1;
    for (const c of match.confetti) {
      c.x += c.vx * dt / 60;
      c.y += c.vy * dt / 60;
      c.rot += c.vr * dt / 60;
    }
    match.confetti = match.confetti.filter((c) => c.y < VIEW_H + 30);
    if (shotMode === 'pass') {
      // Keep the pass travelling in a loop so the frame always shows motion.
      const b = match.ball;
      b.x += b.vx * dt * 0.2;
      b.y += b.vy * dt * 0.2;
      if (b.x > PITCH_CX + 240) {
        b.x = PITCH_CX + 190;
        b.y = PITCH_CY - 58;
      }
    }
  }
  renderGame(ctx, match, { time: elapsed, muted: audio.muted, paused });
  input.endFrame();
  requestAnimationFrame(frame);
}

// Expose the match for playtests and debugging (read-only from outside).
window.__match = match;
window.__restart = restartMatch;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
if (shot === 'cover' || shot === 'pass' || shot === 'goal' || shot === 'fulltime') {
  applyShotState(shot);
}
requestAnimationFrame(frame);
