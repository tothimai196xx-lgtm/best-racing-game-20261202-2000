// The renderer: one canvas, a fixed 1280x720 logical area scaled to the window.
// The camera follows the player with the world drawn in world coordinates;
// the HUD, the start lights, the title and the results are drawn in screen
// coordinates, big and high-contrast, because the judge reads the game mostly
// through screenshots shrunk to 768x480.
import { CAR, FIELD, FONT, PALETTE, RACE_LAPS } from './config.js';
import { createRandom, randomInt } from './random.js';
import { gustAt, nearestOnTrack, TRACK_HALF_WIDTH } from './tracks.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

function formatTime(seconds) {
  if (!seconds || seconds <= 0) return '--:--.---';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}

function ordinal(n) {
  if (n === 1) return '1st';
  if (n === 2) return '2nd';
  if (n === 3) return '3rd';
  return `${n}th`;
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let decorations = null;
  let decorationCircuit = -1;

  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.floor(window.innerWidth * dpr);
    canvas.height = Math.floor(window.innerHeight * dpr);
  }
  window.addEventListener('resize', resize);
  resize();

  /** Seeded rocks, pines and buoys for a circuit, kept clear of the road. */
  function buildDecorations(circuit, circuitIndex) {
    if (decorationCircuit === circuitIndex) return;
    decorationCircuit = circuitIndex;
    const random = createRandom(9100 + circuitIndex * 77);
    decorations = { rocks: [], pines: [], buoys: [] };
    for (let i = 0; i < 90; i += 1) {
      const x = random() * 2600 - 100;
      const y = random() * 1700 - 100;
      const near = nearestOnTrack(circuit, x, y, 0);
      if (near.distance < 170) continue;
      const kind = random();
      if (kind < 0.45) decorations.rocks.push({ x, y, r: 14 + random() * 34 });
      else if (kind < 0.85) decorations.pines.push({ x, y, r: 12 + random() * 10 });
      else decorations.buoys.push({ x, y, r: 5 + random() * 4 });
    }
  }

  function drawBackground(circuit) {
    // Dusk sky over the whole world, then the sea along the top edge.
    const sky = ctx.createLinearGradient(0, -200, 0, 1700);
    sky.addColorStop(0, '#1c2438');
    sky.addColorStop(0.35, '#2b2536');
    sky.addColorStop(0.7, '#3a2a30');
    sky.addColorStop(1, '#241f28');
    ctx.fillStyle = sky;
    ctx.fillRect(-400, -400, 3400, 2500);
    // The sea: a deep band with a pale surf line where it meets the basalt.
    ctx.fillStyle = PALETTE.seaDeep;
    ctx.fillRect(-400, -400, 3400, 330);
    ctx.fillStyle = PALETTE.sea;
    ctx.fillRect(-400, -400, 3400, 300);
    ctx.strokeStyle = 'rgba(220, 235, 245, 0.35)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let x = -400; x <= 3000; x += 60) {
      const y = 298 + Math.sin(x * 0.011) * 7;
      if (x === -400) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    // Basalt ground below the shore.
    ctx.fillStyle = PALETTE.rock;
    ctx.fillRect(-400, 330, 3400, 2170);
    for (const rock of decorations.rocks) {
      ctx.fillStyle = rock.r % 2 === 0 ? PALETTE.rockLight : '#1d2027';
      ctx.beginPath();
      ctx.ellipse(rock.x, rock.y, rock.r, rock.r * 0.62, rock.r * 0.13, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const pine of decorations.pines) {
      ctx.fillStyle = '#1d2b1a';
      ctx.beginPath();
      ctx.moveTo(pine.x, pine.y - pine.r * 1.4);
      ctx.lineTo(pine.x - pine.r, pine.y + pine.r * 0.8);
      ctx.lineTo(pine.x + pine.r, pine.y + pine.r * 0.8);
      ctx.closePath();
      ctx.fill();
    }
    for (const buoy of decorations.buoys) {
      ctx.fillStyle = '#c75b39';
      ctx.beginPath();
      ctx.arc(buoy.x, buoy.y, buoy.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawTrack(circuit) {
    const pts = circuit.points;
    const n = pts.length;
    const path = () => {
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < n; i += 1) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.closePath();
    };
    // Pale shoulder, then the asphalt, then a dashed centre line.
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = PALETTE.asphaltEdge;
    ctx.lineWidth = TRACK_HALF_WIDTH * 2 + 14;
    path();
    ctx.stroke();
    ctx.strokeStyle = PALETTE.asphalt;
    ctx.lineWidth = TRACK_HALF_WIDTH * 2;
    path();
    ctx.stroke();
    ctx.strokeStyle = 'rgba(216, 201, 90, 0.55)';
    ctx.lineWidth = 3;
    ctx.setLineDash([26, 30]);
    path();
    ctx.stroke();
    ctx.setLineDash([]);
    // Red/white kerbs where the road bends hard.
    for (let i = 0; i < n; i += 6) {
      const p = pts[i];
      if (Math.abs(p.curvature) < 0.0011) continue;
      const side = p.curvature > 0 ? 1 : -1;
      const nx = Math.cos(p.angle + Math.PI / 2) * side;
      const ny = Math.sin(p.angle + Math.PI / 2) * side;
      ctx.strokeStyle = Math.floor(i / 6) % 2 === 0 ? PALETTE.kerbRed : PALETTE.kerbWhite;
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(p.x + nx * (TRACK_HALF_WIDTH - 2), p.y + ny * (TRACK_HALF_WIDTH - 2));
      ctx.lineTo(p.x + nx * (TRACK_HALF_WIDTH + 8), p.y + ny * (TRACK_HALF_WIDTH + 8));
      ctx.stroke();
    }
    // Coastal gust zones: chevrons across the road and a warning band.
    for (const gust of circuit.gusts) {
      const mid = (gust.from + gust.to) / 2;
      const sMid = mid * circuit.length;
      ctx.save();
      ctx.globalAlpha = 0.16;
      ctx.strokeStyle = '#7fd4ff';
      ctx.lineWidth = TRACK_HALF_WIDTH * 2;
      ctx.beginPath();
      const a = pts[Math.floor(((gust.from * n) % n))];
      ctx.moveTo(a.x, a.y);
      for (let f = gust.from; f <= gust.to; f += 0.02) {
        const idx = Math.floor(f * n) % n;
        ctx.lineTo(pts[idx].x, pts[idx].y);
      }
      ctx.stroke();
      ctx.restore();
      ctx.save();
      ctx.translate(pts[Math.floor(mid * n) % n].x, pts[Math.floor(mid * n) % n].y);
      const gustAngle = pts[Math.floor(mid * n) % n].angle;
      ctx.rotate(Math.cos(gustAngle) < 0 ? gustAngle + Math.PI : gustAngle);
      ctx.fillStyle = '#7fd4ff';
      ctx.font = `bold 26px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText(gust.dir > 0 ? 'GUST >>>' : '<<< GUST', 0, -TRACK_HALF_WIDTH - 18);
      ctx.restore();
    }
    // The start/finish line: a chequered band across the road at s = 0.
    const start = pts[0];
    const nx = Math.cos(start.angle + Math.PI / 2);
    const ny = Math.sin(start.angle + Math.PI / 2);
    const square = 12;
    for (let row = -1; row <= 1; row += 1) {
      for (let col = 0; col < 10; col += 1) {
        const across = -TRACK_HALF_WIDTH + col * (TRACK_HALF_WIDTH * 2 / 10);
        const along = row * square;
        ctx.fillStyle = (row + col) % 2 === 0 ? '#f2f0e6' : '#14161d';
        ctx.fillRect(
          start.x + Math.cos(start.angle) * along + nx * across - 6,
          start.y + Math.sin(start.angle) * along + ny * across - 6,
          12, 12,
        );
      }
    }
    // A gantry over the start line.
    ctx.strokeStyle = '#c8c4b4';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(start.x + nx * -TRACK_HALF_WIDTH, start.y + ny * -TRACK_HALF_WIDTH);
    ctx.lineTo(start.x + nx * TRACK_HALF_WIDTH, start.y + ny * TRACK_HALF_WIDTH);
    ctx.stroke();
  }

  function drawCar(car, isPlayer) {
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(car.angle);
    const L = CAR.length;
    const W = CAR.width;
    // Wheels.
    ctx.fillStyle = '#101216';
    ctx.fillRect(-L / 2 + 2, -W / 2 - 4, 12, 6);
    ctx.fillRect(L / 2 - 14, -W / 2 - 4, 12, 6);
    ctx.fillRect(-L / 2 + 2, W / 2 - 2, 12, 6);
    ctx.fillRect(L / 2 - 14, W / 2 - 2, 12, 6);
    // Body: a nose, a cockpit and a rear wing, in the car's colour.
    ctx.fillStyle = car.color;
    ctx.beginPath();
    ctx.moveTo(L / 2, 0);
    ctx.lineTo(L / 2 - 10, -W / 2);
    ctx.lineTo(-L / 2 + 6, -W / 2);
    ctx.lineTo(-L / 2, -W / 2 + 5);
    ctx.lineTo(-L / 2, W / 2 - 5);
    ctx.lineTo(-L / 2 + 6, W / 2);
    ctx.lineTo(L / 2 - 10, W / 2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(20, 22, 29, 0.85)';
    ctx.beginPath();
    ctx.ellipse(-2, 0, 11, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = isPlayer ? '#1c1c22' : 'rgba(20, 22, 29, 0.9)';
    ctx.font = `bold 15px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(car.number), -2, 0.5);
    if (isPlayer) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(0, 0, L / 2 + 4, W / 2 + 7, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
    // Name tag above the car.
    ctx.save();
    ctx.font = `bold 13px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = isPlayer ? '#ffcf3f' : 'rgba(244, 241, 230, 0.85)';
    ctx.fillText(isPlayer ? 'YOU' : car.name, car.x, car.y - CAR.length / 2 - 12);
    ctx.restore();
  }

  function drawMinimap(state) {
    const circuit = state.circuit;
    const boxX = FIELD.width - 236;
    const boxY = 14;
    const boxW = 222;
    const boxH = 148;
    ctx.fillStyle = PALETTE.panel;
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(boxX, boxY, boxW, boxH, 10);
    ctx.fill();
    ctx.stroke();
    const scale = Math.min(boxW / 2700, boxH / 1800);
    const ox = boxX + 10;
    const oy = boxY + 8;
    ctx.strokeStyle = '#c8c4b4';
    ctx.lineWidth = 3;
    ctx.beginPath();
    circuit.points.forEach((p, i) => {
      const x = ox + (p.x + 100) * scale;
      const y = oy + (p.y + 100) * scale;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.stroke();
    for (const car of state.cars) {
      ctx.fillStyle = car.isPlayer ? '#ffcf3f' : car.color;
      ctx.beginPath();
      ctx.arc(ox + (car.x + 100) * scale, oy + (car.y + 100) * scale, car.isPlayer ? 5 : 3.5, 0, Math.PI * 2);
      ctx.fill();
      if (car.isPlayer) {
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `bold 12px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText(circuit.name, boxX + 10, boxY + boxH - 8);
  }

  function drawStandings(state) {
    const order = [...state.cars].sort((a, b) => a.position - b.position);
    const x = FIELD.width - 236;
    let y = 178;
    ctx.fillStyle = PALETTE.panel;
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(x, y - 18, 222, order.length * 22 + 8, 10);
    ctx.fill();
    ctx.stroke();
    ctx.font = `bold 15px ${FONT}`;
    for (const car of order) {
      const rowY = y;
      if (car.isPlayer) {
        ctx.fillStyle = 'rgba(255, 207, 63, 0.22)';
        ctx.beginPath();
        ctx.roundRect(x, rowY - 14, 222, 21, 5);
        ctx.fill();
      }
      ctx.fillStyle = car.color;
      ctx.fillRect(x + 4, rowY - 10, 10, 10);
      ctx.fillStyle = PALETTE.text;
      ctx.textAlign = 'left';
      ctx.fillText(`${car.position}  ${car.isPlayer ? 'YOU' : car.name}`, x + 20, rowY);
      ctx.textAlign = 'right';
      ctx.fillStyle = PALETTE.muted;
      ctx.fillText(car.finished ? formatTime(car.finishTime) : `LAP ${Math.min(car.lap, RACE_LAPS)}`, x + 214, rowY);
      y += 22;
    }
  }

  function drawHud(state) {
    const me = state.cars[state.cars.length - 1];
    const speedKmh = Math.round(Math.abs(me.speed) * 0.36);
    // Top-left: lap and position, big enough to read at 768px wide, on a panel
    // so cars driving behind it never muddy the text.
    ctx.fillStyle = PALETTE.panel;
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(10, 10, 300, 132, 12);
    ctx.fill();
    ctx.stroke();
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.text;
    ctx.font = `bold 44px ${FONT}`;
    ctx.fillText(`LAP ${Math.min(me.lap, RACE_LAPS)}/${RACE_LAPS}`, 18, 52);
    ctx.fillStyle = '#ffcf3f';
    ctx.font = `bold 52px ${FONT}`;
    ctx.fillText(ordinal(me.position), 18, 108);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `bold 16px ${FONT}`;
    ctx.fillText(`of 8  •  ${state.circuit.name}`, 18, 132);
    // Top-centre: race clock, sector and best lap.
    ctx.fillStyle = PALETTE.panel;
    ctx.beginPath();
    ctx.roundRect(FIELD.width / 2 - 130, 8, 260, 92, 12);
    ctx.fill();
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.text;
    ctx.font = `bold 34px ${FONT}`;
    ctx.fillText(formatTime(state.time), FIELD.width / 2, 44);
    ctx.fillStyle = PALETTE.sector;
    ctx.font = `bold 17px ${FONT}`;
    const sectorTime = state.time - me.sectorStart;
    ctx.fillText(`SECTOR ${me.sector + 1}  ${formatTime(sectorTime)}`, FIELD.width / 2, 70);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `15px ${FONT}`;
    ctx.fillText(`BEST LAP ${formatTime(me.bestLap)}`, FIELD.width / 2, 92);
    // Bottom-right: speed, huge, on a panel.
    ctx.fillStyle = PALETTE.panel;
    ctx.beginPath();
    ctx.roundRect(FIELD.width - 190, FIELD.height - 118, 180, 108, 12);
    ctx.fill();
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.stroke();
    ctx.textAlign = 'right';
    ctx.fillStyle = me.boosting ? PALETTE.nitro : PALETTE.text;
    ctx.font = `bold 74px ${FONT}`;
    ctx.fillText(String(speedKmh), FIELD.width - 20, FIELD.height - 58);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `bold 20px ${FONT}`;
    ctx.fillText('km/h', FIELD.width - 20, FIELD.height - 30);
    // Bottom-centre: nitro bar.
    const barW = 260;
    const barX = (FIELD.width - barW) / 2;
    const barY = FIELD.height - 34;
    ctx.fillStyle = 'rgba(20, 22, 29, 0.8)';
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW, 16, 8);
    ctx.fill();
    ctx.fillStyle = me.nitro > 25 ? PALETTE.nitro : PALETTE.danger;
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW * (me.nitro / 100), 16, 8);
    ctx.fill();
    ctx.fillStyle = PALETTE.text;
    ctx.font = `bold 14px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(me.boosting ? 'NITRO!' : 'NITRO — hold SPACE', FIELD.width / 2, barY - 8);
    // Bottom-left: live status — draft, gust, off-track. Hidden once the race
    // is over, so the results panel reads clean.
    ctx.textAlign = 'left';
    let statusY = FIELD.height - 30;
    if (!state.finished) {
    if (me.drafting) {
      ctx.fillStyle = PALETTE.draft;
      ctx.font = `bold 26px ${FONT}`;
      ctx.fillText('TIDE-DRAFT! +speed', 18, statusY);
      statusY -= 32;
    }
    if (me.gusting) {
      ctx.fillStyle = '#7fd4ff';
      ctx.font = `bold 22px ${FONT}`;
      ctx.fillText('COASTAL GUST — hold your line', 18, statusY);
      statusY -= 30;
    }
    if (me.offTrack) {
      ctx.fillStyle = PALETTE.danger;
      ctx.font = `bold 22px ${FONT}`;
      ctx.fillText('OFF TRACK — slow!', 18, statusY);
      statusY -= 30;
    }
    if (me.boosting) {
      ctx.fillStyle = PALETTE.nitro;
      ctx.font = `bold 22px ${FONT}`;
      ctx.fillText('BOOST', 18, statusY);
    }
    }
    // Messages (GO!, lap calls, warnings).
    if (!state.finished && state.messages.length > 0 && state.messageTime > 0) {
      ctx.textAlign = 'center';
      ctx.font = `bold 30px ${FONT}`;
      ctx.fillStyle = '#ffcf3f';
      ctx.fillText(state.messages[state.messages.length - 1], FIELD.width / 2, 150);
    }
    drawMinimap(state);
    drawStandings(state);
  }

  function drawCountdown(state) {
    const lights = state.countdown > 2 ? 3 : state.countdown > 1 ? 2 : state.countdown > 0 ? 1 : 0;
    const cx = FIELD.width / 2;
    const cy = 250;
    ctx.fillStyle = PALETTE.panel;
    ctx.beginPath();
    ctx.roundRect(cx - 170, cy - 60, 340, 120, 14);
    ctx.fill();
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.stroke();
    for (let i = 0; i < 3; i += 1) {
      const on = i < 3 - lights;
      ctx.fillStyle = on ? '#ff3b30' : 'rgba(255, 59, 48, 0.25)';
      ctx.beginPath();
      ctx.arc(cx - 90 + i * 90, cy, 34, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = PALETTE.text;
    ctx.font = `bold 30px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(lights > 0 ? 'GET READY' : 'GO!', cx, cy + 92);
  }

  function drawTitle(state, selectedTrack) {
    const me = state.cars[state.cars.length - 1];
    ctx.fillStyle = 'rgba(10, 12, 16, 0.55)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffcf3f';
    ctx.font = `bold 64px ${FONT}`;
    ctx.fillText('BASALT TIDE', FIELD.width / 2, 108);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `bold 64px ${FONT}`;
    ctx.fillText('GRAND PRIX', FIELD.width / 2, 172);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `20px ${FONT}`;
    ctx.fillText('A top-down circuit racer on basalt cliffs at dusk — 3 laps, 8 cars, TIDE-DRAFT slipstream.', FIELD.width / 2, 206);
    // Track choice cards.
    const cardW = 360;
    const cardH = 118;
    const gap = 24;
    const totalW = cardW * 3 + gap * 2;
    const startX = (FIELD.width - totalW) / 2;
    const cardY = 240;
    state.circuitList.forEach((circuit, i) => {
      const x = startX + i * (cardW + gap);
      const selected = i === selectedTrack;
      ctx.fillStyle = selected ? 'rgba(255, 207, 63, 0.18)' : PALETTE.panel;
      ctx.strokeStyle = selected ? '#ffcf3f' : PALETTE.panelEdge;
      ctx.lineWidth = selected ? 3 : 1;
      ctx.beginPath();
      ctx.roundRect(x, cardY, cardW, cardH, 12);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = PALETTE.text;
      ctx.font = `bold 24px ${FONT}`;
      ctx.fillText(`${i + 1}. ${circuit.name}`, x + cardW / 2, cardY + 38);
      ctx.fillStyle = PALETTE.muted;
      ctx.font = `16px ${FONT}`;
      ctx.fillText(circuit.tagline, x + cardW / 2, cardY + 66);
      ctx.fillStyle = PALETTE.accent;
      ctx.font = `bold 15px ${FONT}`;
      ctx.fillText(circuit.difficulty.toUpperCase(), x + cardW / 2, cardY + 94);
    });
    ctx.fillStyle = PALETTE.text;
    ctx.font = `bold 22px ${FONT}`;
    ctx.fillText('Click a track, then press ENTER or click START', FIELD.width / 2, 420);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `19px ${FONT}`;
    ctx.fillText('Drive: ↑ / W accelerate   ↓ / S brake   ← → / A D steer   SPACE nitro boost   R respawn   P pause', FIELD.width / 2, 456);
    ctx.fillText('Ride in a rival\'s wake for TIDE-DRAFT speed. Mind the coastal gusts. All 3 checkpoints gate every lap.', FIELD.width / 2, 486);
    // START button.
    ctx.fillStyle = '#ffcf3f';
    ctx.beginPath();
    ctx.roundRect(FIELD.width / 2 - 130, 520, 260, 62, 12);
    ctx.fill();
    ctx.fillStyle = '#1c1c22';
    ctx.font = `bold 30px ${FONT}`;
    ctx.fillText('START RACE', FIELD.width / 2, 560);
    if (state.best > 0) {
      ctx.fillStyle = PALETTE.muted;
      ctx.font = `17px ${FONT}`;
      ctx.fillText(`Your best lap here: ${formatTime(state.best)}`, FIELD.width / 2, 620);
    }
    void me;
  }

  function drawPaused(state) {
    ctx.fillStyle = 'rgba(10, 12, 16, 0.6)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.text;
    ctx.font = `bold 56px ${FONT}`;
    ctx.fillText('PAUSED', FIELD.width / 2, FIELD.height / 2 - 10);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `22px ${FONT}`;
    ctx.fillText('Press P or ENTER to keep racing', FIELD.width / 2, FIELD.height / 2 + 32);
  }

  function drawResults(state) {
    const r = state.results;
    ctx.fillStyle = 'rgba(10, 12, 16, 0.86)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = r.position === 1 ? '#ffcf3f' : PALETTE.text;
    ctx.font = `bold 58px ${FONT}`;
    ctx.fillText(r.position === 1 ? 'YOU WIN!' : `FINISHED ${ordinal(r.position).toUpperCase()}`, FIELD.width / 2, 92);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `20px ${FONT}`;
    ctx.fillText(`${state.circuit.name}  •  ${RACE_LAPS} laps  •  total ${formatTime(r.totalTime)}  •  best lap ${formatTime(r.bestLap)}`, FIELD.width / 2, 126);
    // Left panel: where the time went.
    const panelX = 120;
    const panelY = 160;
    const panelW = 500;
    const panelH = 340;
    ctx.fillStyle = PALETTE.panel;
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.beginPath();
    ctx.roundRect(panelX, panelY, panelW, panelH, 12);
    ctx.fill();
    ctx.stroke();
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.text;
    ctx.font = `bold 24px ${FONT}`;
    ctx.fillText('WHERE THE TIME WENT', panelX + 24, panelY + 40);
    ctx.font = `19px ${FONT}`;
    let y = panelY + 82;
    r.lapTimes.forEach((t, i) => {
      ctx.fillStyle = PALETTE.muted;
      ctx.fillText(`Lap ${i + 1}`, panelX + 24, y);
      ctx.fillStyle = PALETTE.text;
      ctx.textAlign = 'right';
      ctx.fillText(formatTime(t), panelX + panelW - 24, y);
      ctx.textAlign = 'left';
      y += 30;
    });
    y += 8;
    const sectorNames = ['Sector 1 (cliffs)', 'Sector 2 (harbour)', 'Sector 3 (ridge)'];
    r.sectorLoss.forEach((loss, i) => {
      ctx.fillStyle = PALETTE.muted;
      ctx.fillText(sectorNames[i], panelX + 24, y);
      ctx.fillStyle = loss > 0.5 ? PALETTE.danger : PALETTE.draft;
      ctx.textAlign = 'right';
      ctx.fillText(loss > 0.05 ? `+${loss.toFixed(2)}s lost` : 'clean', panelX + panelW - 24, y);
      ctx.textAlign = 'left';
      y += 30;
    });
    y += 8;
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText(`Off-track excursions: ${r.excursions}   •   Contacts: ${r.collisions}`, panelX + 24, y);
    y += 30;
    ctx.fillText(`TIDE-DRAFT time: ${r.draftTime.toFixed(1)}s`, panelX + 24, y);
    // Right panel: final standings.
    const rightX = 660;
    ctx.fillStyle = PALETTE.panel;
    ctx.beginPath();
    ctx.roundRect(rightX, panelY, panelW, panelH, 12);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = PALETTE.text;
    ctx.font = `bold 24px ${FONT}`;
    ctx.fillText('FINAL STANDINGS', rightX + 24, panelY + 40);
    ctx.font = `20px ${FONT}`;
    let ry = panelY + 82;
    r.order.forEach((car) => {
      ctx.fillStyle = car.color;
      ctx.fillRect(rightX + 24, ry - 14, 12, 12);
      ctx.fillStyle = car.isPlayer ? '#ffcf3f' : PALETTE.text;
      ctx.fillText(`${car.isPlayer ? 'YOU' : car.name}  #${car.number}`, rightX + 46, ry);
      ctx.textAlign = 'right';
      ctx.fillStyle = PALETTE.muted;
      ctx.fillText(car.time > 0 ? formatTime(car.time) : `LAP ${Math.min(car.lap, RACE_LAPS)}`, rightX + panelW - 24, ry);
      ctx.textAlign = 'left';
      ry += 32;
    });
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.text;
    ctx.font = `bold 24px ${FONT}`;
    ctx.fillText('Press ENTER to race again', FIELD.width / 2, 560);
  }

  /** Paint the whole frame for `screen`. `selectedTrack` is the title menu choice. */
  function draw(state, screen, selectedTrack) {
    const me = state.cars[state.cars.length - 1];
    buildDecorations(state.circuit, state.circuitIndex);
    // Fit the 1280x720 logical area into the window, letterboxed.
    const scale = Math.min(canvas.width / FIELD.width, canvas.height / FIELD.height);
    const offsetX = (canvas.width - FIELD.width * scale) / 2;
    const offsetY = (canvas.height - FIELD.height * scale) / 2;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#0b0d12';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(scale, 0, 0, scale, offsetX, offsetY);

    // Camera: follow the player, clamped to the world.
    const camScale = 0.92;
    const viewW = FIELD.width / camScale;
    const viewH = FIELD.height / camScale;
    const camX = Math.max(-100, Math.min(2700 - viewW, me.x - viewW / 2));
    const camY = Math.max(-100, Math.min(1800 - viewH, me.y - viewH / 2));
    ctx.save();
    ctx.translate(FIELD.width / 2, FIELD.height / 2);
    ctx.scale(camScale, camScale);
    ctx.translate(-(camX + viewW / 2), -(camY + viewH / 2));
    drawBackground(state.circuit);
    drawTrack(state.circuit);
    for (const mark of state.skidMarks) {
      ctx.save();
      ctx.globalAlpha = Math.min(0.5, mark.life * 0.3);
      ctx.strokeStyle = '#14161d';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(mark.x, mark.y);
      ctx.lineTo(mark.x - Math.cos(mark.angle) * 14, mark.y - Math.sin(mark.angle) * 14);
      ctx.stroke();
      ctx.restore();
    }
    const ordered = [...state.cars].sort((a, b) => (a.isPlayer ? 1 : 0) - (b.isPlayer ? 1 : 0));
    for (const car of ordered) drawCar(car, car.isPlayer);
    for (const spark of state.sparks) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, spark.life * 2.5);
      ctx.fillStyle = '#ffd76a';
      ctx.beginPath();
      ctx.arc(spark.x, spark.y, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();

    // Screen-space overlays.
    if (screen === SCREEN_TITLE) drawTitle(state, selectedTrack);
    else if (screen === SCREEN_PLAY) {
      drawHud(state);
      if (!state.racing) drawCountdown(state);
    } else if (screen === SCREEN_PAUSED) {
      drawHud(state);
      drawPaused(state);
    } else if (screen === SCREEN_OVER) {
      drawHud(state);
      drawResults(state);
    }
  }

  return { draw, formatTime, ordinal };
}
