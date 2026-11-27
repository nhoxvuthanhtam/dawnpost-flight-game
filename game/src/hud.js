// The instrument panel and every screen of the game, drawn on a 2D canvas
// over the 3D view. In chase view it is a clean aviation HUD — speed, altitude
// and heading always in the same corners, a live artificial horizon, throttle,
// fuel and damage bars. In cockpit view it becomes a lit dashboard the pilot
// reads on final. Title, briefing, pause and result screens live here too.

import { FONT, PALETTE, PLANE } from './config.js';
import { clamp } from './math.js';
import { headingDegrees } from './flight-model.js';
import { currentObjective, distanceTo, homePosition } from './missions.js';

const KT = 1.944; // m/s to knots
const FT = 3.281; // m to feet

export function createHud(canvas) {
  const ctx = canvas.getContext('2d');
  let width = 0;
  let height = 0;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function panel(x, y, w, h, alpha = 1) {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = PALETTE.hudPanel;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 10);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  function text(str, x, y, size, colour = PALETTE.hud, align = 'left', weight = 600) {
    ctx.fillStyle = colour;
    ctx.font = `${weight} ${size}px ${FONT}`;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillText(str, x, y);
  }

  function bar(x, y, w, h, fraction, colour) {
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, h / 2);
    ctx.fill();
    ctx.fillStyle = colour;
    if (fraction > 0.01) {
      ctx.beginPath();
      ctx.roundRect(x, y, Math.max(h, w * clamp(fraction, 0, 1)), h, h / 2);
      ctx.fill();
    }
  }

  /** The artificial horizon: sky and ground turning with the plane's own attitude. */
  function drawHorizon(cx, cy, r, plane) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();
    ctx.translate(cx, cy);
    ctx.rotate(plane.bank);
    const pitchOffset = clamp(plane.pitch, -0.6, 0.5) * r * 1.6;
    ctx.fillStyle = '#7fb2dd';
    ctx.fillRect(-r * 1.5, -r * 1.5 + pitchOffset, r * 3, r * 1.5);
    ctx.fillStyle = '#8a6b45';
    ctx.fillRect(-r * 1.5, pitchOffset, r * 3, r * 1.5);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillRect(-r * 1.5, pitchOffset - 1, r * 3, 2);
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    for (const step of [-0.35, -0.18, 0.18, 0.35]) {
      const y = pitchOffset + step * r * 1.6;
      const w = step % 0.35 === 0 ? r * 0.44 : r * 0.3;
      ctx.fillRect(-w / 2, y - 0.75, w, 1.5);
    }
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,233,196,0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    // The fixed aircraft symbol.
    ctx.strokeStyle = PALETTE.hudAccent;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.55, cy);
    ctx.lineTo(cx - r * 0.16, cy);
    ctx.lineTo(cx, cy + r * 0.14);
    ctx.lineTo(cx + r * 0.16, cy);
    ctx.lineTo(cx + r * 0.55, cy);
    ctx.stroke();
  }

  /** A round dial gauge with a needle, for the cockpit dashboard. */
  function drawDial(cx, cy, r, fraction, label, valueText, colour = PALETTE.hudAccent) {
    ctx.fillStyle = '#141a21';
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,179,71,0.55)';
    ctx.lineWidth = 2;
    ctx.stroke();
    for (let i = 0; i <= 10; i += 1) {
      const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
      ctx.strokeStyle = 'rgba(255,233,196,0.65)';
      ctx.lineWidth = i % 5 === 0 ? 2.4 : 1.2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r * 0.8, cy + Math.sin(a) * r * 0.8);
      ctx.lineTo(cx + Math.cos(a) * r * 0.92, cy + Math.sin(a) * r * 0.92);
      ctx.stroke();
    }
    const a = Math.PI * 0.75 + clamp(fraction, 0, 1) * Math.PI * 1.5;
    ctx.strokeStyle = colour;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * r * 0.78, cy + Math.sin(a) * r * 0.78);
    ctx.stroke();
    text(label, cx, cy + r * 0.52, r * 0.26, PALETTE.hudDim, 'center', 700);
    text(valueText, cx, cy - r * 0.42, r * 0.3, PALETTE.hud, 'center', 700);
  }

  function drawHeadingTape(cx, y, headingDeg) {
    const w = 340;
    panel(cx - w / 2, y - 20, w, 40);
    ctx.save();
    ctx.beginPath();
    ctx.rect(cx - w / 2 + 6, y - 18, w - 12, 36);
    ctx.clip();
    const pxPerDeg = 3.4;
    const names = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' };
    const first = Math.ceil((headingDeg - 60) / 5) * 5;
    for (let deg = first; deg <= headingDeg + 60; deg += 5) {
      const wrapped = ((deg % 360) + 360) % 360;
      const x = cx + (deg - headingDeg) * pxPerDeg;
      if (x < cx - w / 2 || x > cx + w / 2) continue;
      if (wrapped % 30 === 0) {
        text(names[wrapped] ?? String(wrapped / 10).padStart(2, '0'), x, y - 4, 15, PALETTE.hud, 'center', 700);
      } else {
        ctx.fillStyle = 'rgba(255,233,196,0.5)';
        ctx.fillRect(x - 0.75, y - 8, 1.5, 8);
      }
    }
    ctx.restore();
    ctx.fillStyle = PALETTE.hudAccent;
    ctx.beginPath();
    ctx.moveTo(cx - 6, y + 14);
    ctx.lineTo(cx + 6, y + 14);
    ctx.lineTo(cx, y + 6);
    ctx.fill();
    text(String(Math.round(headingDeg)).padStart(3, '0') + '°', cx, y + 26, 13, PALETTE.hudAccent, 'center', 700);
  }

  /** The arrow that always points at the current objective, with its range. */
  function drawObjectiveArrow(state) {
    const { plane, mission } = state;
    const objective = currentObjective(mission);
    let target = null;
    let label = '';
    if (objective) {
      if (objective.kind === 'land') {
        target = homePosition();
        label = 'Kestrel Field';
      } else {
        target = objective.position;
        label = objective.kind === 'ring' ? 'Next ring' : objective.name;
      }
    }
    if (!target) return;
    const dx = target[0] - plane.position[0];
    const dz = target[2] - plane.position[2];
    const bearing = (Math.atan2(dx, -dz) * 180) / Math.PI;
    const rel = ((bearing - headingDegrees(plane) + 540) % 360) - 180;
    const cx = width / 2;
    const cy = height / 2;
    const radius = 86;
    const a = ((rel - 90) * Math.PI) / 180;
    const ax = cx + Math.cos(a) * radius;
    const ay = cy + Math.sin(a) * radius;
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(a + Math.PI / 2);
    ctx.fillStyle = PALETTE.hudAccent;
    ctx.beginPath();
    ctx.moveTo(0, -11);
    ctx.lineTo(7, 8);
    ctx.lineTo(0, 3.5);
    ctx.lineTo(-7, 8);
    ctx.fill();
    ctx.restore();
    const dist = objective ? distanceTo(plane, objective.kind === 'land' ? { position: target, kind: 'beacon' } : objective) : 0;
    const distText = dist >= 1000 ? `${(dist / 1000).toFixed(1)} km` : `${Math.round(dist)} m`;
    text(`${label} · ${distText}`, cx, 92, 16, PALETTE.hud, 'center', 700);
  }

  function drawFlightHud(state) {
    const { plane, mission, wind, time } = state;
    const kt = Math.round(plane.speed * KT);
    const altFt = Math.round(plane.position[1] * FT);
    const aglFt = Math.max(0, Math.round((plane.position[1] - state.groundHeight) * FT));
    const vs = Math.round(plane.verticalSpeed * FT * 60);
    const inCockpit = state.cameraMode === 'cockpit';

    if (!inCockpit) {
      panel(18, 18, 168, 108);
      text('SPD', 34, 38, 12, PALETTE.hudDim, 'left', 700);
      text(`${kt}`, 34, 66, 34, PALETTE.hud, 'left', 700);
      text('kt', 34 + ctx.measureText(`${kt}`).width + 30, 66, 13, PALETTE.hudDim);
      text(`ALT ${altFt} ft`, 34, 98, 15, PALETTE.hud, 'left', 700);
      text(`AGL ${aglFt} ft`, 118, 98, 12, PALETTE.hudDim, 'left', 600);
    }

    drawHeadingTape(width / 2, 40, headingDegrees(plane));

    panel(width - 196, 18, 178, 150);
    text('SCORE', width - 180, 36, 11, PALETTE.hudDim, 'left', 700);
    text(`${mission.score}`, width - 28, 36, 16, PALETTE.hud, 'right', 700);
    text('TIME', width - 180, 58, 11, PALETTE.hudDim, 'left', 700);
    const mm = String(Math.floor(time / 60)).padStart(2, '0');
    const ss = String(Math.floor(time % 60)).padStart(2, '0');
    text(`${mm}:${ss}`, width - 28, 58, 15, PALETTE.hud, 'right', 700);
    text('THR', width - 180, 84, 11, PALETTE.hudDim, 'left', 700);
    bar(width - 146, 78, 116, 10, plane.throttle, PALETTE.hudAccent);
    text('FUEL', width - 180, 108, 11, PALETTE.hudDim, 'left', 700);
    bar(width - 146, 102, 116, 10, plane.fuel / PLANE.fuelCapacity, plane.fuel < 22 ? PALETTE.hudBad : PALETTE.hudGood);
    text('HULL', width - 180, 132, 11, PALETTE.hudDim, 'left', 700);
    bar(width - 146, 126, 116, 10, 1 - plane.damage / 100, plane.damage > 55 ? PALETTE.hudBad : '#9fc7e8');
    text(`WIND ${Math.round(Math.hypot(wind[0], wind[1]) * 1.94)} kt`, width - 180, 152, 11, PALETTE.hudDim, 'left', 700);
    text(`VS ${vs > 0 ? '+' : ''}${vs}`, width - 28, 152, 11, PALETTE.hudDim, 'right', 700);

    if (!inCockpit) {
      drawHorizon(84, height - 92, 56, plane);
      text('ATT', 84, height - 158, 11, PALETTE.hudDim, 'center', 700);
    }

    drawObjectiveArrow(state);

    // Centre cross: the nose.
    ctx.strokeStyle = 'rgba(255,233,196,0.75)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(width / 2 - 16, height / 2);
    ctx.lineTo(width / 2 - 5, height / 2);
    ctx.moveTo(width / 2 + 5, height / 2);
    ctx.lineTo(width / 2 + 16, height / 2);
    ctx.moveTo(width / 2, height / 2 - 4);
    ctx.lineTo(width / 2, height / 2 + 4);
    ctx.stroke();

    // Warnings, in the pilot's face when they matter.
    let warnY = height / 2 + 58;
    if (plane.stalled && !plane.onGround) {
      if (Math.floor(time * 3) % 2 === 0) text('STALL', width / 2, warnY, 26, PALETTE.hudBad, 'center', 800);
      warnY += 30;
    }
    if (plane.fuel <= 0) text('ENGINE DRY — GLIDE HER HOME', width / 2, warnY, 17, PALETTE.hudBad, 'center', 800);
    else if (plane.fuel < 22) text('LOW FUEL', width / 2, warnY, 16, PALETTE.hudAccent, 'center', 800);

    // The mission's own words: events as they happen, the brief at the start.
    if (mission.message && state.now < mission.messageUntil) {
      text(mission.message, width / 2, inCockpit ? height - 262 : height - 118, 19, PALETTE.hudGood, 'center', 800);
    } else if (state.bannerUntil > state.now && state.banner) {
      const bannerY = inCockpit ? height - 268 : height - 148;
      panel(width / 2 - 330, bannerY, 660, 44, 0.92);
      text(state.banner, width / 2, bannerY + 22, 16, PALETTE.hud, 'center', 700);
    }

    if (state.showHints && !inCockpit) {
      text('W/S or ↓/↑ pitch · A/D or ←/→ roll · Shift/Ctrl throttle · G flaps · B brake · C camera · P pause', width / 2, height - 22, 13, 'rgba(255,233,196,0.55)', 'center', 500);
    }
  }

  /** The cockpit: a dark, lit dashboard across the bottom of the windscreen. */
  function drawCockpit(state) {
    const { plane } = state;
    const dashTop = height - 218;
    ctx.fillStyle = '#10141a';
    ctx.beginPath();
    ctx.moveTo(0, height);
    ctx.lineTo(0, dashTop + 60);
    ctx.quadraticCurveTo(width * 0.5, dashTop - 30, width, dashTop + 60);
    ctx.lineTo(width, height);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,179,71,0.10)';
    ctx.fillRect(0, dashTop + 58, width, 3);
    // Window posts.
    ctx.fillStyle = '#0b0e12';
    ctx.fillRect(0, 0, 26, dashTop + 62);
    ctx.fillRect(width - 26, 0, 26, dashTop + 62);
    ctx.fillRect(0, 0, width, 14);
    const cy = height - 96;
    drawDial(width * 0.5 - 190, cy, 62, plane.speed / 95, 'AIRSPEED', `${Math.round(plane.speed * KT)} kt`);
    drawHorizon(width * 0.5, cy, 64, plane);
    drawDial(width * 0.5 + 190, cy, 62, plane.position[1] / 420, 'ALTITUDE', `${Math.round(plane.position[1] * FT)} ft`);
    drawDial(width * 0.5 - 330, cy, 46, plane.throttle, 'THROTTLE', `${Math.round(plane.throttle * 100)}%`);
    drawDial(width * 0.5 + 330, cy, 46, plane.fuel / PLANE.fuelCapacity, 'FUEL', `${Math.round(plane.fuel)} L`, plane.fuel < 22 ? PALETTE.hudBad : PALETTE.hudAccent);
    text('KESTREL D-1 · DAWNPOST', width * 0.5, height - 18, 12, 'rgba(255,233,196,0.5)', 'center', 700);
  }

  function drawTitle(state) {
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, 'rgba(10,14,20,0.42)');
    grad.addColorStop(0.55, 'rgba(10,14,20,0.05)');
    grad.addColorStop(1, 'rgba(10,14,20,0.55)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
    text('D A W N P O S T', width / 2, 104, 64, '#fff3da', 'center', 800);
    text('the dawn mail over the Kestrel Islands · a flight game in one small orange plane', width / 2, 152, 17, 'rgba(255,243,218,0.85)', 'center', 500);
    const boxW = 620;
    const boxX = width / 2 - boxW / 2;
    panel(boxX, 196, boxW, 252, 0.9);
    text('CHOOSE YOUR SORTIE', width / 2, 222, 13, PALETTE.hudDim, 'center', 700);
    state.sorties.forEach((sortie, i) => {
      const y = 258 + i * 46;
      const selected = state.selectedSortie === i;
      if (selected) {
        ctx.fillStyle = 'rgba(255,179,71,0.16)';
        ctx.beginPath();
        ctx.roundRect(boxX + 14, y - 19, boxW - 28, 38, 8);
        ctx.fill();
      }
      text(`${i + 1}`, boxX + 42, y, 17, PALETTE.hudAccent, 'center', 800);
      text(sortie.name, boxX + 68, y, 17, selected ? '#ffffff' : PALETTE.hud, 'left', 700);
    });
    text(state.sorties[state.selectedSortie].brief, width / 2, 470, 14.5, 'rgba(255,243,218,0.9)', 'center', 500);
    text('Press 1–4 or ↑/↓ and Enter to fly · best score so far: ' + state.best, width / 2, 502, 14, PALETTE.hudDim, 'center', 600);
    panel(boxX, height - 118, boxW, 76, 0.85);
    text('FLYING', width / 2, height - 96, 12, PALETTE.hudDim, 'center', 700);
    text('W/S or ↑/↓ — pitch · A/D or ←/→ — roll · Q/E — rudder · hold mouse and drag — steer', width / 2, height - 74, 14, PALETTE.hud, 'center', 600);
    text('Shift/Ctrl — throttle · G — flaps · B/Space — brakes · C — cockpit view · M — sound', width / 2, height - 52, 14, PALETTE.hud, 'center', 600);
  }

  function drawResult(state) {
    panel(width / 2 - 300, height / 2 - 148, 600, 296, 0.94);
    const { mission, plane } = state;
    if (plane.crashed) {
      text('THE SORTIE ENDS IN THE GRASS', width / 2, height / 2 - 104, 24, PALETTE.hudBad, 'center', 800);
      text(plane.crashReason, width / 2, height / 2 - 62, 15, PALETTE.hud, 'center', 500);
    } else {
      text('POST DELIVERED', width / 2, height / 2 - 104, 26, PALETTE.hudGood, 'center', 800);
      text(mission.finishReason, width / 2, height / 2 - 62, 15, PALETTE.hud, 'center', 500);
    }
    text(`Rings threaded: ${mission.ringsFlown} · Mail dropped: ${mission.beaconsDropped} · Hull: ${Math.round(100 - plane.damage)}% · Fuel left: ${Math.round(plane.fuel)} L`, width / 2, height / 2 - 16, 14.5, PALETTE.hud, 'center', 600);
    text(`SCORE ${mission.finalScore ?? mission.score}`, width / 2, height / 2 + 30, 30, '#ffffff', 'center', 800);
    text(`best on this machine: ${state.best}`, width / 2, height / 2 + 66, 14, PALETTE.hudDim, 'center', 600);
    text('Enter — fly it again · H — back to the hangar', width / 2, height / 2 + 112, 15, PALETTE.hudAccent, 'center', 700);
  }

  function drawPaused() {
    ctx.fillStyle = 'rgba(8,10,14,0.55)';
    ctx.fillRect(0, 0, width, height);
    text('PAUSED', width / 2, height / 2 - 16, 34, '#ffffff', 'center', 800);
    text('P or Esc to fly on', width / 2, height / 2 + 26, 15, PALETTE.hudDim, 'center', 600);
  }

  /** Draw the overlay for the current screen. */
  function draw(state) {
    ctx.clearRect(0, 0, width, height);
    if (state.screen === 'title') {
      drawTitle(state);
      return;
    }
    if (state.cameraMode === 'cockpit') drawCockpit(state);
    drawFlightHud(state);
    if (state.screen === 'result') drawResult(state);
    if (state.screen === 'paused') drawPaused();
  }

  return { resize, draw };
}
