// render.js — everything the eye sees, drawn on one canvas.
// One job: paint the floodlit night pitch, the crowd, the players, the
// ball and the HUD, plus the GOAL banner, confetti and full-time screen.
// Nothing here changes the match; it only reads it.

import {
  VIEW_W, VIEW_H, PITCH, PITCH_CX, PITCH_CY, GOAL_HALF, GOAL_DEPTH,
  TEAMS, formatClock, clamp,
} from './world.js';
import { PLAYER_RADIUS, BALL_RADIUS } from './physics.js';

// The crowd is one fixed seating plan, seeded once so the dots do not
// shimmer between frames; each dot remembers its seat and its colours.
function buildCrowd() {
  let seed = 20261207;
  const rnd = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  const palette = ['#e8dcc8', '#d94f3d', '#4f7ed9', '#e8b13c', '#7ed957', '#c86dd7', '#f2f2f2'];
  const dots = [];
  const bands = [
    { x0: 60, y0: 18, x1: 1220, y1: 84 }, // north stand
    { x0: 60, y0: 636, x1: 1220, y1: 702 }, // south stand
    { x0: 24, y0: 100, x1: 128, y1: 620 }, // west stand
    { x0: 1152, y0: 100, x1: 1256, y1: 620 }, // east stand
  ];
  for (const b of bands) {
    for (let x = b.x0 + 4; x < b.x1; x += 11) {
      for (let y = b.y0 + 5; y < b.y1; y += 12) {
        if (rnd() < 0.82) {
          dots.push({
            x: x + rnd() * 5,
            y: y + rnd() * 5,
            r: 2.4 + rnd() * 1.8,
            c: palette[Math.floor(rnd() * palette.length)],
            ph: rnd() * Math.PI * 2,
          });
        }
      }
    }
  }
  return dots;
}

const CROWD = buildCrowd();

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawPitch(ctx, time) {
  // Night turf: mowing stripes under a floodlight wash.
  for (let i = 0; i < 10; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#1f7a34' : '#1c6e2f';
    ctx.fillRect(PITCH.x + (i * PITCH.w) / 10, PITCH.y, PITCH.w / 10 + 1, PITCH.h);
  }
  // Floodlight pools in the corners, gently breathing.
  const glow = 0.10 + 0.03 * Math.sin(time * 0.7);
  for (const [gx, gy] of [[PITCH.x, PITCH.y], [PITCH.x + PITCH.w, PITCH.y],
    [PITCH.x, PITCH.y + PITCH.h], [PITCH.x + PITCH.w, PITCH.y + PITCH.h]]) {
    const g = ctx.createRadialGradient(gx, gy, 20, gx, gy, 420);
    g.addColorStop(0, `rgba(255, 244, 200, ${glow})`);
    g.addColorStop(1, 'rgba(255, 244, 200, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(PITCH.x - 40, PITCH.y - 40, PITCH.w + 80, PITCH.h + 80);
  }

  ctx.strokeStyle = 'rgba(255,255,255,0.92)';
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.lineWidth = 3;
  // Boundary, halfway line, centre circle and spot.
  ctx.strokeRect(PITCH.x, PITCH.y, PITCH.w, PITCH.h);
  ctx.beginPath();
  ctx.moveTo(PITCH_CX, PITCH.y);
  ctx.lineTo(PITCH_CX, PITCH.y + PITCH.h);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(PITCH_CX, PITCH_CY, 74, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(PITCH_CX, PITCH_CY, 4, 0, Math.PI * 2);
  ctx.fill();
  // Boxes, six-yard boxes and penalty arcs, both ends.
  for (const side of [0, 1]) {
    const gx = side === 0 ? PITCH.x : PITCH.x + PITCH.w;
    const dir = side === 0 ? 1 : -1;
    ctx.strokeRect(Math.min(gx, gx + dir * 150), PITCH_CY - 150, 150, 300);
    ctx.strokeRect(Math.min(gx, gx + dir * 62), PITCH_CY - 92, 62, 184);
    ctx.beginPath();
    ctx.arc(gx + dir * 104, PITCH_CY, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(gx + dir * 104, PITCH_CY, 62, side === 0 ? -0.93 : Math.PI - 0.93, side === 0 ? 0.93 : Math.PI + 0.93);
    ctx.stroke();
    // Corner arcs.
    ctx.beginPath();
    ctx.arc(gx, side === 0 ? PITCH.y : PITCH.y, 12, 0, Math.PI / 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(gx, PITCH.y + PITCH.h, 12, -Math.PI / 2, 0);
    ctx.stroke();
  }
}

function drawGoals(ctx) {
  for (const side of [0, 1]) {
    const gx = side === 0 ? PITCH.x : PITCH.x + PITCH.w;
    const out = side === 0 ? -GOAL_DEPTH : GOAL_DEPTH;
    // Net: a pale mesh box behind the line.
    ctx.fillStyle = 'rgba(235, 245, 255, 0.16)';
    ctx.fillRect(Math.min(gx, gx + out), PITCH_CY - GOAL_HALF, GOAL_DEPTH, GOAL_HALF * 2);
    ctx.strokeStyle = 'rgba(235, 245, 255, 0.35)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      const x = gx + (out * i) / 4;
      ctx.beginPath();
      ctx.moveTo(x, PITCH_CY - GOAL_HALF);
      ctx.lineTo(x, PITCH_CY + GOAL_HALF);
      ctx.stroke();
    }
    for (let i = 1; i < 6; i++) {
      const y = PITCH_CY - GOAL_HALF + (GOAL_HALF * 2 * i) / 6;
      ctx.beginPath();
      ctx.moveTo(Math.min(gx, gx + out), y);
      ctx.lineTo(Math.max(gx, gx + out), y);
      ctx.stroke();
    }
    // Frame: posts and crossbar, white and thick.
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(gx, PITCH_CY - GOAL_HALF);
    ctx.lineTo(gx + out, PITCH_CY - GOAL_HALF);
    ctx.lineTo(gx + out, PITCH_CY + GOAL_HALF);
    ctx.lineTo(gx, PITCH_CY + GOAL_HALF);
    ctx.stroke();
  }
}

function drawCrowd(ctx, match, time) {
  // Stands: dark tiers behind the dots.
  ctx.fillStyle = '#101826';
  ctx.fillRect(40, 8, 1200, 82);
  ctx.fillRect(40, 630, 1200, 82);
  ctx.fillRect(14, 92, 122, 536);
  ctx.fillRect(1144, 92, 122, 536);
  const excite = match.crowdExcite;
  for (const d of CROWD) {
    const jump = excite > 0.02
      ? Math.abs(Math.sin(time * 9 + d.ph)) * 9 * excite
      : Math.sin(time * 1.4 + d.ph) * 0.8;
    ctx.fillStyle = d.c;
    ctx.beginPath();
    ctx.arc(d.x, d.y - jump, d.r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawPlayer(ctx, p, match, time) {
  const team = TEAMS[p.team];
  const isControlled = p.id === match.controlledId;
  // Control ring + direction tick under the human's player.
  if (isControlled) {
    ctx.strokeStyle = '#ffe14d';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(p.x, p.y, PLAYER_RADIUS + 6 + Math.sin(time * 5) * 1.5, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.30)';
  ctx.beginPath();
  ctx.ellipse(p.x + 2, p.y + PLAYER_RADIUS - 2, PLAYER_RADIUS, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  // Body: shirt circle, shorts arc, head, number.
  ctx.fillStyle = team.shirt;
  ctx.beginPath();
  ctx.arc(p.x, p.y, PLAYER_RADIUS, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = team.shorts;
  ctx.beginPath();
  ctx.arc(p.x, p.y + 6, PLAYER_RADIUS * 0.62, 0, Math.PI);
  ctx.fill();
  ctx.fillStyle = '#f2c79b';
  ctx.beginPath();
  ctx.arc(p.x, p.y - 4, 5.5, 0, Math.PI * 2);
  ctx.fill();
  // Kit trim ring so blue and red read at a glance, plus the number.
  ctx.strokeStyle = team.trim;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(p.x, p.y, PLAYER_RADIUS - 1.5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 10px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(p.num), p.x, p.y + 1);
  // Pass receiver flashes white so a pass reads on screen.
  if (p.flash > 0) {
    ctx.strokeStyle = `rgba(255,255,255,${clamp(p.flash, 0, 1)})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(p.x, p.y, PLAYER_RADIUS + 9, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Low stamina: a small amber puff above a gassed player.
  if (p.stamina < 20 && p.role !== 'GK') {
    ctx.fillStyle = '#ffb02e';
    ctx.font = 'bold 11px sans-serif';
    ctx.fillText('…', p.x, p.y - PLAYER_RADIUS - 8);
  }
}

function drawBall(ctx, match) {
  const b = match.ball;
  // Shadow on the turf: smaller and fainter the higher the ball flies.
  const h = clamp(b.z, 0, 90);
  const shScale = 1 - h / 160;
  ctx.fillStyle = `rgba(0,0,0,${0.35 * shScale})`;
  ctx.beginPath();
  ctx.ellipse(b.x, b.y + 3, BALL_RADIUS * shScale + 2, 4 * shScale + 1, 0, 0, Math.PI * 2);
  ctx.fill();
  // Motion trail for a travelling pass or shot.
  const trail = match.passTrail;
  for (let i = 0; i < trail.length; i++) {
    const t = trail[i];
    ctx.fillStyle = `rgba(255,255,255,${0.10 + (i / trail.length) * 0.22})`;
    ctx.beginPath();
    ctx.arc(t.x, t.y - (t.z || 0), 3 + (i / trail.length) * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  // The ball: white with a dark pentagon that spins with its roll.
  const by = b.y - b.z;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(b.x, by, BALL_RADIUS, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#222';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#222';
  ctx.beginPath();
  const r = BALL_RADIUS * 0.45;
  for (let i = 0; i < 5; i++) {
    const a = b.spin + (i * Math.PI * 2) / 5;
    const px = b.x + Math.cos(a) * r;
    const py = by + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
}

function drawHud(ctx, match, muted) {
  // Scoreboard pill, top centre: names, score, clock.
  const w = 460;
  const x = (VIEW_W - w) / 2;
  ctx.fillStyle = 'rgba(8, 14, 26, 0.88)';
  roundRect(ctx, x, 10, w, 52, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 1;
  roundRect(ctx, x, 10, w, 52, 10);
  ctx.stroke();
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#7db4ff';
  ctx.font = 'bold 19px sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('BLUES', x + 118, 30);
  ctx.fillStyle = '#ff8a7a';
  ctx.textAlign = 'left';
  ctx.fillText('REDS', x + w - 118, 30);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 24px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${match.score.blue}  :  ${match.score.red}`, x + w / 2, 29);
  // Clock on its own line inside the pill, beneath the score.
  ctx.fillStyle = '#ffe14d';
  ctx.font = 'bold 14px monospace';
  ctx.fillText(formatClock(match.clock), x + w / 2, 50);

  // Stamina bar, bottom left, for the human's player.
  const p = match.players.find((q) => q.id === match.controlledId);
  if (p) {
    ctx.fillStyle = 'rgba(8, 14, 26, 0.85)';
    roundRect(ctx, 16, VIEW_H - 40, 210, 26, 8);
    ctx.fill();
    ctx.fillStyle = p.stamina < 20 ? '#ffb02e' : '#37d67a';
    const sw = 150 * clamp(p.stamina / 100, 0, 1);
    roundRect(ctx, 74, VIEW_H - 32, Math.max(sw, 4), 10, 5);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('STAMINA', 24, VIEW_H - 26);
    if (p.sprinting) {
      ctx.fillStyle = '#ffe14d';
      ctx.fillText('SPRINT', 232, VIEW_H - 26);
    }
  }

  // Controls, bottom centre — one line, always visible.
  ctx.fillStyle = 'rgba(8, 14, 26, 0.72)';
  const hint = 'WASD / arrows move   •   Space pass   •   hold X or mouse to charge, release to shoot   •   Shift sprint   •   P pause   •   M sound ' + (muted ? 'OFF' : 'ON');
  ctx.font = '12px sans-serif';
  const hw = ctx.measureText(hint).width + 24;
  roundRect(ctx, (VIEW_W - hw) / 2, VIEW_H - 26, hw, 20, 10);
  ctx.fill();
  ctx.fillStyle = '#dbe7ff';
  ctx.textAlign = 'center';
  ctx.fillText(hint, VIEW_W / 2, VIEW_H - 15);

  // Shot charge meter, floating above the shooter while charging.
  if (match.charging && match.charge > 0) {
    const shooter = match.players.find((q) => q.id === match.controlledId);
    if (shooter) {
      const bw = 64;
      ctx.fillStyle = 'rgba(8, 14, 26, 0.85)';
      roundRect(ctx, shooter.x - bw / 2, shooter.y - 44, bw, 10, 5);
      ctx.fill();
      ctx.fillStyle = match.charge > 0.75 ? '#ff5a3c' : match.charge > 0.4 ? '#ffb02e' : '#37d67a';
      roundRect(ctx, shooter.x - bw / 2 + 2, shooter.y - 42, (bw - 4) * match.charge, 6, 3);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 10px sans-serif';
      ctx.fillText('SHOT', shooter.x, shooter.y - 50);
    }
  }
}

function drawGoalBanner(ctx, match) {
  const t = match.phaseT;
  const pop = t < 0.25 ? t / 0.25 : 1;
  const scorer = TEAMS[match.goalScorer || 'blue'];
  ctx.save();
  ctx.translate(VIEW_W / 2, 210);
  ctx.scale(pop, pop);
  ctx.fillStyle = 'rgba(8, 14, 26, 0.82)';
  roundRect(ctx, -260, -52, 520, 104, 16);
  ctx.fill();
  ctx.strokeStyle = '#ffe14d';
  ctx.lineWidth = 3;
  roundRect(ctx, -260, -52, 520, 104, 16);
  ctx.stroke();
  ctx.fillStyle = '#ffe14d';
  ctx.font = 'bold 56px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('GOAL!', 0, -8);
  ctx.fillStyle = scorer.shirt === '#2f7fe0' ? '#9cc6ff' : '#ffb3a6';
  ctx.font = 'bold 19px sans-serif';
  ctx.fillText(`${scorer.name}  ${match.score.blue} – ${match.score.red}`, 0, 32);
  ctx.restore();
}

function drawConfetti(ctx, match) {
  for (const c of match.confetti) {
    ctx.fillStyle = c.color;
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(c.rot);
    ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
    ctx.restore();
  }
}

function drawCenterMessage(ctx, match) {
  if (match.messageT <= 0 || !match.message) return;
  ctx.fillStyle = 'rgba(8, 14, 26, 0.80)';
  const w = 420;
  roundRect(ctx, (VIEW_W - w) / 2, 120, w, 44, 10);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 20px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(match.message, VIEW_W / 2, 143);
}

function drawFulltime(ctx, match) {
  ctx.fillStyle = 'rgba(6, 10, 20, 0.78)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const blue = match.score.blue;
  const red = match.score.red;
  const title = blue > red ? 'BLUES WIN!' : red > blue ? 'REDS WIN!' : 'IT’S A DRAW';
  ctx.fillStyle = '#ffe14d';
  ctx.font = 'bold 64px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('FULL TIME', VIEW_W / 2, 210);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 34px sans-serif';
  ctx.fillText(title, VIEW_W / 2, 285);
  ctx.font = 'bold 52px sans-serif';
  ctx.fillText(`Harbor Blues  ${blue} – ${red}  Ember Reds`, VIEW_W / 2, 360);
  ctx.fillStyle = '#cfe0ff';
  ctx.font = '16px sans-serif';
  const shots = `Shots: Blues ${match.shots.blue}   Reds ${match.shots.red}`;
  ctx.fillText(shots, VIEW_W / 2, 420);
  if (match.events.length > 0) {
    ctx.font = '15px sans-serif';
    match.events.slice(-4).forEach((e, i) => {
      ctx.fillText(e, VIEW_W / 2, 452 + i * 22);
    });
  }
  ctx.fillStyle = '#ffe14d';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('Press R or click Play Again to go again', VIEW_W / 2, 560);
  // Play Again button (clickable, hit-tested by main.js).
  ctx.fillStyle = '#2f7fe0';
  roundRect(ctx, VIEW_W / 2 - 110, 590, 220, 48, 10);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText('PLAY AGAIN', VIEW_W / 2, 615);
}

function drawKickoff(ctx, match) {
  ctx.fillStyle = 'rgba(6, 10, 20, 0.62)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 46px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('HARBOR LIGHTS SOCCER', VIEW_W / 2, 250);
  ctx.fillStyle = '#ffe14d';
  ctx.font = 'bold 24px sans-serif';
  ctx.fillText('Harbor Blues  vs  Ember Reds', VIEW_W / 2, 305);
  ctx.fillStyle = '#dbe7ff';
  ctx.font = '17px sans-serif';
  ctx.fillText('Two minutes, five a side, under the lights. Outscore the Reds before the whistle.', VIEW_W / 2, 350);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('Press Enter or click to kick off', VIEW_W / 2, 410);
  ctx.fillStyle = '#9fb4d8';
  ctx.font = '15px sans-serif';
  ctx.fillText('WASD move  •  Space pass  •  hold X / mouse, release to shoot  •  Shift sprint', VIEW_W / 2, 448);
}

export function drawPause(ctx) {
  ctx.fillStyle = 'rgba(6, 10, 20, 0.55)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 44px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('PAUSED', VIEW_W / 2, VIEW_H / 2 - 10);
  ctx.font = '17px sans-serif';
  ctx.fillStyle = '#cfe0ff';
  ctx.fillText('Press P to resume', VIEW_W / 2, VIEW_H / 2 + 32);
}

// The one entry point main.js calls each animation frame.
export function renderGame(ctx, match, opts) {
  const time = opts.time;
  ctx.clearRect(0, 0, VIEW_W, VIEW_H);
  // Night sky above the stands.
  ctx.fillStyle = '#0a1226';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  drawCrowd(ctx, match, time);
  drawPitch(ctx, time);
  drawGoals(ctx);
  // Players, sorted so the ball carrier draws last (on top).
  const players = [...match.players].sort((a, b) => (match.ball.owner === a ? 1 : 0) - (match.ball.owner === b ? 1 : 0));
  for (const p of players) drawPlayer(ctx, p, match, time);
  drawBall(ctx, match);
  drawConfetti(ctx, match);
  drawHud(ctx, match, opts.muted);
  drawCenterMessage(ctx, match);
  if (match.phase === 'goal') drawGoalBanner(ctx, match);
  if (match.phase === 'fulltime') drawFulltime(ctx, match);
  if (match.phase === 'kickoff') drawKickoff(ctx, match);
  if (opts.paused) drawPause(ctx);
}
