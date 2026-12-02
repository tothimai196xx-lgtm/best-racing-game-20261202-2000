// The screenshot scenes behind ?shot=start|play|end. Each one plays the real
// rules forward from a fresh world for a fixed number of steps, steered by a
// simple autopilot (chase a point ahead on the racing line, brake for the
// corner after it), so the frame is what a short game really looks like and
// the same seed always gives the same frame.
//
// The start scene shows the title over the grid; the play scene is mid-race
// with the HUD full; the end scene runs the whole race to the results panel.
import { STEP } from './config.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { pointAt } from './tracks.js';

const START_SECONDS = 4;
const PLAY_SECONDS = 26;
const END_LIMIT_SECONDS = 600;

function autopilot(world) {
  const state = world.state;
  const me = world.player();
  if (!state.racing) return { steer: 0, throttle: 0, boost: false };
  const circuit = state.circuit;
  // Reuse the AI's racing line: look ahead, steer toward it, brake for corners.
  const lookAhead = 130 + Math.abs(me.speed) * 0.3;
  const target = pointAt(circuit, me.s + lookAhead);
  let tx = target.x;
  let ty = target.y;
  // Ease off the racing line when a rival sits right in front of it.
  for (const other of state.cars) {
    if (other.isPlayer) continue;
    const dx = other.x - me.x;
    const dy = other.y - me.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 110 && dist > 1) {
      const ahead = (dx * Math.cos(me.angle) + dy * Math.sin(me.angle)) / dist;
      if (ahead > 0.7) {
        const px = Math.cos(me.angle + Math.PI / 2);
        const py = Math.sin(me.angle + Math.PI / 2);
        const side = (other.x - tx) * px + (other.y - ty) * py;
        const off = side > 0 ? -55 : 55;
        tx += px * off;
        ty += py * off;
        break;
      }
    }
  }
  const dx = tx - me.x;
  const dy = ty - me.y;
  let want = Math.atan2(dy, dx) - me.angle;
  while (want > Math.PI) want -= 2 * Math.PI;
  while (want < -Math.PI) want += 2 * Math.PI;
  const steer = Math.max(-1, Math.min(1, want * 2.4));
  const cornerAhead = pointAt(circuit, me.s + 300);
  const cap = cornerSpeedOf(cornerAhead.curvature);
  const throttle = me.speed < cap * 0.98 ? 1 : -0.3;
  const boost = me.nitro > 60 && Math.abs(cornerAhead.curvature) < 0.0004 && me.speed > 380;
  return { steer, throttle, boost };
}

function cornerSpeedOf(curvature) {
  const k = Math.abs(curvature);
  if (k < 0.0004) return 560;
  return Math.max(230, Math.min(560, 330 / Math.sqrt(k * 900)));
}

/**
 * Set `world` to the named scene (start, play or end; any other name is start)
 * and return the screen to draw over it.
 */
export function stageShot(name, world) {
  world.reset(0);
  if (name !== 'play' && name !== 'end') {
    for (let index = 0; index < START_SECONDS / STEP; index += 1) world.step(STEP, 0, 0, false);
    return { screen: SCREEN_TITLE };
  }
  const limit = name === 'end' ? END_LIMIT_SECONDS : PLAY_SECONDS;
  // Skip the countdown lights so the shot is the race itself.
  world.state.countdown = 0;
  world.state.racing = true;
  for (let index = 0; index < limit / STEP; index += 1) {
    const control = autopilot(world);
    const events = world.step(STEP, control.steer, control.throttle, control.boost);
    if (world.state.finished) break;
    void events;
  }
  return { screen: world.state.finished ? SCREEN_OVER : SCREEN_PLAY };
}
