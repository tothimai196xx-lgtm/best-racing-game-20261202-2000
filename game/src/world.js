// The race itself: car physics, the TIDE-DRAFT slipstream, coastal gusts,
// sector-validated laps, the AI field and the results breakdown.
//
// One car is a point with a heading and a forward speed. Steering turns the
// heading; the speed follows the heading with a little lateral slide, so a
// hard turn at speed leaves the car drifting wide. Off the asphalt the car
// is capped at a crawl and every excursion is counted. A lap only counts
// after all three checkpoint gates have been passed, in order, so cutting a
// corner can never steal a lap.
import { AI_COUNT, CAR, COUNTDOWN_SECONDS, DRAFT, GUST, NITRO, OFFTRACK_EXCURSION_SECONDS, RACE_LAPS } from './config.js';
import { buildCircuit, CIRCUITS, distanceToGust, gustAt, nearestOnTrack, pointAt, TRACK_HALF_WIDTH } from './tracks.js';
import { randomPick } from './random.js';

export const EVENT_FINISH = 1;
export const EVENT_CRASH = 2;
export const EVENT_OFFTRACK = 4;
export const EVENT_LAP = 8;

const RIVALS = [
  { name: 'MARA', color: '#e5484d', number: 7, skill: 0.97 },
  { name: 'KAI', color: '#4f8ef7', number: 12, skill: 0.94 },
  { name: 'SABLE', color: '#9b6dd6', number: 23, skill: 0.91 },
  { name: 'ORIN', color: '#3ecf8e', number: 31, skill: 0.88 },
  { name: 'VESK', color: '#f28c28', number: 44, skill: 0.85 },
  { name: 'LUMEN', color: '#e8e4d8', number: 55, skill: 0.82 },
  { name: 'DRAY', color: '#ff6b9d', number: 68, skill: 0.79 },
];

/** Checkpoint gates as progress fractions: all three must be passed, in order. */
const GATES = [0.25, 0.5, 0.75];

function makeCar(circuit, slot, isPlayer, rival) {
  const start = pointAt(circuit, -80 - slot * 55);
  const lateral = (slot % 2 === 0 ? -1 : 1) * 26;
  const nx = Math.cos(start.angle + Math.PI / 2);
  const ny = Math.sin(start.angle + Math.PI / 2);
  return {
    isPlayer,
    name: isPlayer ? 'YOU' : rival.name,
    color: isPlayer ? '#ffcf3f' : rival.color,
    number: isPlayer ? 1 : rival.number,
    skill: isPlayer ? 1 : rival.skill,
    x: start.x + nx * lateral,
    y: start.y + ny * lateral,
    angle: start.angle,
    speed: 0,
    slideX: 0,
    slideY: 0,
    s: 0,
    /** Unwrapped distance along the loop: lap and sector timing read this, never `s`. */
    progress: 0,
    lap: 1,
    gate: 0,
    trackIndex: 0,
    lateral: 0,
    offTrack: false,
    offTrackTime: 0,
    excursions: 0,
    collisions: 0,
    draftTime: 0,
    drafting: false,
    gusting: false,
    nitro: NITRO.max,
    boosting: false,
    finished: false,
    finishTime: 0,
    lapStart: 0,
    lapTimes: [],
    sectorTimes: [],
    bestLap: 0,
    bestSector: [0, 0, 0],
    sectorStart: 0,
    sector: 0,
    position: slot + 1,
    lastLapFlash: 0,
  };
}

/** The speed a corner of this curvature can be taken at, in px/s. */
export function cornerSpeed(curvature) {
  const k = Math.abs(curvature);
  if (k < 0.0004) return CAR.baseTopSpeed;
  return Math.max(230, Math.min(CAR.baseTopSpeed, 330 / Math.sqrt(k * 900)));
}

export function createWorld(random) {
  const state = {
    circuitIndex: 0,
    circuitList: CIRCUITS,
    circuit: buildCircuit(CIRCUITS[0]),
    cars: [],
    time: 0,
    countdown: COUNTDOWN_SECONDS,
    racing: false,
    finished: false,
    results: null,
    best: 0,
    messages: [],
    messageTime: 0,
    skidMarks: [],
    sparks: [],
  };

  function gridOrder() {
    // Shuffle the AI grid order with the seeded random; the player starts last.
    const rivals = [...RIVALS];
    for (let i = rivals.length - 1; i > 0; i -= 1) {
      const j = Math.floor(random() * (i + 1));
      [rivals[i], rivals[j]] = [rivals[j], rivals[i]];
    }
    return rivals;
  }

  function reset(circuitIndex = 0) {
    state.circuitIndex = circuitIndex;
    state.circuit = buildCircuit(CIRCUITS[circuitIndex]);
    const rivals = gridOrder();
    state.cars = [];
    for (let i = 0; i < AI_COUNT; i += 1) {
      state.cars.push(makeCar(state.circuit, i, false, rivals[i]));
    }
    state.cars.push(makeCar(state.circuit, AI_COUNT, true, null));
    state.time = 0;
    state.countdown = COUNTDOWN_SECONDS;
    state.racing = false;
    state.finished = false;
    state.results = null;
    state.messages = [];
    state.messageTime = 0;
    state.skidMarks = [];
    state.sparks = [];
    for (const car of state.cars) {
      car.lapStart = 0;
      car.sectorStart = 0;
      car.sector = 0;
    }
  }

  function announce(text, seconds = 2.5) {
    state.messages.push(text);
    state.messageTime = seconds;
    if (state.messages.length > 3) state.messages.shift();
  }

  function player() {
    return state.cars[state.cars.length - 1];
  }

  /** Rank the field by (laps completed, distance along the lap) and number them. */
  function rankField() {
    const order = [...state.cars].sort((a, b) => {
      const la = a.finished ? RACE_LAPS : a.lap - 1;
      const lb = b.finished ? RACE_LAPS : b.lap - 1;
      if (la !== lb) return lb - la;
      const fa = a.finished ? a.finishTime : 0;
      const fb = b.finished ? b.finishTime : 0;
      if (a.finished && b.finished) return fa - fb;
      return b.s - a.s;
    });
    order.forEach((car, i) => { car.position = i + 1; });
    return order;
  }

  function crossSector(car, now) {
    const sectorTime = now - car.sectorStart;
    car.sectorTimes.push(sectorTime);
    if (!car.bestSector[car.sector] || sectorTime < car.bestSector[car.sector]) {
      car.bestSector[car.sector] = sectorTime;
    }
    car.sector = (car.sector + 1) % 3;
    car.sectorStart = now;
  }

  function crossStartLine(car, now) {
    const lapTime = now - car.lapStart;
    car.lapTimes.push(lapTime);
    if (!car.bestLap || lapTime < car.bestLap) car.bestLap = lapTime;
    car.lapStart = now;
    car.sectorStart = now;
    car.sector = 0;
    car.gate = 0;
    if (car.isPlayer) car.lastLapFlash = 1.2;
  }

  /** Advance one car's lap/sector bookkeeping from its unwrapped progress along the loop. */
  function trackProgress(car, prevProgress, now) {
    const L = state.circuit.length;
    const lapBase = (car.lap - 1) * L;
    // Sector boundaries at 1/3 and 2/3 of the loop, plus the start line at its end.
    const boundaries = [lapBase + L / 3, lapBase + (2 * L) / 3, lapBase + L];
    for (const b of boundaries) {
      if (prevProgress < b && car.progress >= b) {
        if (b === lapBase + L) {
          if (car.gate >= GATES.length) {
            crossStartLine(car, now);
            car.lap += 1;
            if (car.lap > RACE_LAPS) {
              car.finished = true;
              car.finishTime = now;
            }
          }
        } else {
          crossSector(car, now);
        }
      }
    }
    // Checkpoint gates: each must be passed in order before the lap counts.
    for (let g = car.gate; g < GATES.length; g += 1) {
      const gateAt = lapBase + GATES[g] * L;
      if (prevProgress < gateAt && car.progress >= gateAt) car.gate = g + 1;
      else break;
    }
  }

  function stepCar(car, steer, throttle, boost, dt, now) {
    const circuit = state.circuit;
    const near = nearestOnTrack(circuit, car.x, car.y, car.trackIndex);
    car.trackIndex = near.index;
    car.lateral = near.lateral;
    const prevS = car.s;
    // Progress along the loop advances only when the car moves forward along it.
    let ds = near.s - car.s;
    if (ds < -circuit.length / 2) ds += circuit.length;
    if (ds > circuit.length / 2) ds -= circuit.length;
    car.s = near.s;
    if (Math.abs(ds) < 400) {
      const prevProgress = car.progress;
      car.progress += ds;
      trackProgress(car, prevProgress, now);
    }

    car.offTrack = Math.abs(car.lateral) > TRACK_HALF_WIDTH - 6;
    if (car.offTrack) {
      car.offTrackTime += dt;
      if (car.offTrackTime > OFFTRACK_EXCURSION_SECONDS && car.offTrackTime - dt <= OFFTRACK_EXCURSION_SECONDS) {
        car.excursions += 1;
        if (car.isPlayer) announce('OFF TRACK — the basalt slows you down');
      }
    } else {
      car.offTrackTime = 0;
    }

    // TIDE-DRAFT: a rival ahead, close and in front, lends speed and nitro.
    car.drafting = false;
    for (const other of state.cars) {
      if (other === car || other.finished) continue;
      const dx = other.x - car.x;
      const dy = other.y - car.y;
      const dist = Math.hypot(dx, dy);
      if (dist < DRAFT.range && dist > 10) {
        const ahead = (dx * Math.cos(car.angle) + dy * Math.sin(car.angle)) / dist;
        if (ahead > DRAFT.coneCos) {
          car.drafting = true;
          car.draftTime += dt;
          break;
        }
      }
    }

    // Coastal gust: a sideways shove while crossing a marked gust zone.
    const gust = gustAt(circuit, car.s);
    car.gusting = gust !== null;
    let topSpeed = CAR.baseTopSpeed * car.skill;
    if (car.offTrack) topSpeed = Math.min(topSpeed, CAR.offTrackTopSpeed);
    if (car.drafting) topSpeed += CAR.draftTopSpeedBonus;
    if (boost && car.nitro > 0 && throttle > 0) {
      topSpeed += CAR.nitroTopSpeedBonus;
      car.boosting = true;
      car.nitro = Math.max(0, car.nitro - NITRO.drain * dt);
    } else {
      car.boosting = false;
      car.nitro = Math.min(NITRO.max, car.nitro + (car.drafting ? NITRO.draftRefill : NITRO.refill) * dt);
    }

    // Corners cap the speed: the sharper the bend ahead, the earlier you brake.
    const aheadPoint = pointAt(circuit, car.s + 150);
    const cornerCap = cornerSpeed(aheadPoint.curvature) * (car.isPlayer ? 1 : car.skill + 0.04);
    topSpeed = Math.min(topSpeed, Math.max(cornerCap, 190));

    if (throttle > 0) car.speed += (CAR.accel + (car.boosting ? CAR.nitroAccelBonus : 0)) * dt;
    else if (throttle < 0) car.speed -= CAR.brake * dt;
    else car.speed -= Math.sign(car.speed) * Math.min(Math.abs(car.speed), 180 * dt);
    if (car.speed > topSpeed) car.speed = Math.max(topSpeed, car.speed - 900 * dt);
    if (car.speed < -CAR.reverseMax) car.speed = -CAR.reverseMax;

    const steerAuthority = Math.min(1, Math.abs(car.speed) / 220);
    const turn = steer * CAR.steerRate * steerAuthority * (1 - Math.min(0.45, Math.abs(car.speed) / CAR.baseTopSpeed * 0.4));
    car.angle += turn * dt * Math.sign(car.speed || 1);

    // The car slides: velocity follows the heading, with a lateral remainder that
    // decays — that remainder is the drift you can see in the skid marks.
    const fx = Math.cos(car.angle);
    const fy = Math.sin(car.angle);
    const vx = fx * car.speed + car.slideX;
    const vy = fy * car.speed + car.slideY;
    car.x += vx * dt;
    car.y += vy * dt;
    const slideDecay = Math.exp(-CAR.grip * dt);
    car.slideX = (vx - fx * car.speed) * slideDecay;
    car.slideY = (vy - fy * car.speed) * slideDecay;
    if (gust) {
      const gx = Math.cos(car.angle + Math.PI / 2) * gust.dir;
      const gy = Math.sin(car.angle + Math.PI / 2) * gust.dir;
      car.slideX += gx * GUST.push * dt * 0.4;
      car.slideY += gy * GUST.push * dt * 0.4;
      if (car.isPlayer && !car.gustWarned) {
        announce('COASTAL GUST — hold your line');
        car.gustWarned = true;
      }
    } else {
      car.gustWarned = false;
    }

    // Skid marks when steering hard at speed.
    if (Math.abs(steer) > 0.6 && Math.abs(car.speed) > 300) {
      state.skidMarks.push({ x: car.x, y: car.y, angle: car.angle, life: 1.6 });
      if (state.skidMarks.length > 240) state.skidMarks.shift();
    }
    if (car.lastLapFlash > 0) car.lastLapFlash -= dt;
  }

  /** Push overlapping cars apart; both lose speed and count a collision, but a
   *  single shunt counts once — a pack grinding together must not drain every
   *  car to a standstill one step at a time. */
  function resolveCollisions() {
    const cars = state.cars;
    for (let i = 0; i < cars.length; i += 1) {
      for (let j = i + 1; j < cars.length; j += 1) {
        const a = cars[i];
        const b = cars[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        const min = CAR.radius * 2;
        if (dist > 0 && dist < min) {
          const push = (min - dist) / 2;
          const nx = dx / dist;
          const ny = dy / dist;
          a.x -= nx * push;
          a.y -= ny * push;
          b.x += nx * push;
          b.y += ny * push;
          if (state.time - Math.max(a.lastCollisionAt || -9, b.lastCollisionAt || -9) > 0.6) {
            const exchange = Math.abs(a.speed - b.speed) * 0.35;
            a.speed = Math.max(0, a.speed - exchange);
            b.speed = Math.max(0, b.speed - exchange);
            a.collisions += 1;
            b.collisions += 1;
            a.lastCollisionAt = state.time;
            b.lastCollisionAt = state.time;
            state.sparks.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, life: 0.4 });
            if (a.isPlayer || b.isPlayer) {
              const me = a.isPlayer ? a : b;
              if (state.time - (me.lastCrashAnnounce || -9) > 4) {
                me.lastCrashAnnounce = state.time;
                announce('CONTACT — speed lost');
              }
            }
          }
        }
      }
    }
  }

  /** The AI: chase a point ahead on the racing line, brake for the corner after it. */
  function aiControl(car, dt) {
    const circuit = state.circuit;
    const lookAhead = 130 + Math.abs(car.speed) * 0.28;
    const target = pointAt(circuit, car.s + lookAhead);
    // Each rival holds its own line across the road, so the field spreads out.
    let lane = ((car.number * 37) % 70) - 35;
    // ... and eases off its line when a rival sits right in front of it.
    for (const other of state.cars) {
      if (other === car) continue;
      const gapS = other.s - car.s;
      if (gapS > 0 && gapS < 90 && Math.abs(other.lateral - car.lateral) < 44) {
        lane += other.lateral > car.lateral ? -46 : 46;
        break;
      }
    }
    const nx = Math.cos(target.angle + Math.PI / 2);
    const ny = Math.sin(target.angle + Math.PI / 2);
    const tx = target.x + nx * lane;
    const ty = target.y + ny * lane;
    const dx = tx - car.x;
    const dy = ty - car.y;
    let want = Math.atan2(dy, dx) - car.angle;
    while (want > Math.PI) want -= 2 * Math.PI;
    while (want < -Math.PI) want += 2 * Math.PI;
    const steer = Math.max(-1, Math.min(1, want * 2.2));
    const cornerAhead = pointAt(circuit, car.s + 260);
    const cap = cornerSpeed(cornerAhead.curvature);
    const throttle = car.speed < cap * (0.92 + car.skill * 0.06) ? 1 : -0.4;
    // Rubber band: a rival far behind the player finds a little extra pace.
    const gap = player().s - car.s + (player().lap - car.lap) * circuit.length;
    const rubber = Math.max(-0.06, Math.min(0.08, gap / circuit.length * 0.5));
    car.skillBoost = rubber;
    return { steer, throttle, boost: false, rubber };
  }

  function finishRace() {
    state.finished = true;
    const order = rankField();
    const me = player();
    const sectorLoss = [0, 0, 0];
    for (let s = 0; s < 3; s += 1) {
      const times = me.sectorTimes.filter((_, i) => i % 3 === s);
      if (times.length > 0 && me.bestSector[s] > 0) {
        sectorLoss[s] = times.reduce((sum, t) => sum + (t - me.bestSector[s]), 0);
      }
    }
    state.results = {
      position: me.position,
      totalTime: me.finishTime,
      bestLap: me.bestLap,
      lapTimes: [...me.lapTimes],
      sectorLoss,
      excursions: me.excursions,
      collisions: me.collisions,
      draftTime: me.draftTime,
      order: order.map((c) => ({ name: c.name, color: c.color, number: c.number, isPlayer: c.isPlayer, time: c.finished ? c.finishTime : 0, lap: c.lap })),
    };
  }

  /** Advance the world one fixed step. Returns event flags. */
  function step(dt, steer, throttle, boost) {
    let events = 0;
    if (state.finished) return events;
    if (!state.racing) {
      state.countdown -= dt;
      if (state.countdown <= 0) {
        state.racing = true;
        state.time = 0;
        for (const car of state.cars) {
          car.lapStart = 0;
          car.sectorStart = 0;
        }
        announce('GO!');
      }
      return events;
    }
    state.time += dt;
    if (state.messageTime > 0) state.messageTime -= dt;
    else state.messages = [];

    const me = player();
    const prevLap = me.lap;
    stepCar(me, steer, throttle, boost, dt, state.time);
    if (me.lap > prevLap && me.lap <= RACE_LAPS) {
      events |= EVENT_LAP;
      announce(me.lap === RACE_LAPS ? 'FINAL LAP — bring it home' : `LAP ${me.lap} / ${RACE_LAPS}`);
    }
    for (const car of state.cars) {
      if (car.isPlayer) continue;
      const control = aiControl(car, dt);
      const savedSkill = car.skill;
      car.skill = Math.max(0.7, Math.min(1.02, savedSkill + (control.rubber || 0)));
      stepCar(car, control.steer, control.throttle, control.boost, dt, state.time);
      car.skill = savedSkill;
    }
    resolveCollisions();
    rankField();

    for (const mark of state.skidMarks) mark.life -= dt;
    state.skidMarks = state.skidMarks.filter((m) => m.life > 0);
    for (const spark of state.sparks) spark.life -= dt;
    state.sparks = state.sparks.filter((s) => s.life > 0);

    if (me.finished) {
      events |= EVENT_FINISH;
      finishRace();
    }
    return events;
  }

  /** Respawn the player on the road at their last good progress point. */
  function respawnPlayer() {
    const me = player();
    const p = pointAt(state.circuit, me.s - 30);
    me.x = p.x;
    me.y = p.y;
    me.angle = p.angle;
    me.speed = 0;
    me.slideX = 0;
    me.slideY = 0;
    me.trackIndex = 0;
    me.progress = (me.lap - 1) * state.circuit.length + me.s;
    announce('Back on the road');
  }

  reset(0);
  return {
    state,
    reset,
    step,
    player,
    rankField,
    respawnPlayer,
    announce,
    gustDistanceAhead() {
      return distanceToGust(state.circuit, player().s);
    },
  };
}
