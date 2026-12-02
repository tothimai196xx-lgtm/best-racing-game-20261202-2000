// Every tuning number and colour for Basalt Tide Grand Prix in one place.
// The playfield is a fixed 1280x720 logical area; the renderer scales it to the
// window, so no rule below depends on the screen size.
export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** A race is this many laps of the chosen circuit. */
export const RACE_LAPS = 3;

/** Cars in the field, the player plus this many AI rivals. */
export const AI_COUNT = 7;

/** How long the start lights hold before GO, in seconds. */
export const COUNTDOWN_SECONDS = 3;

/** Car physics: speeds are px/s in world space; 1 px/s reads as 0.36 km/h on the HUD. */
export const CAR = {
  length: 46,
  width: 24,
  radius: 17,
  accel: 430,
  brake: 760,
  reverseMax: 170,
  baseTopSpeed: 560,
  offTrackTopSpeed: 250,
  draftTopSpeedBonus: 72,
  nitroTopSpeedBonus: 150,
  nitroAccelBonus: 320,
  steerRate: 2.9,
  grip: 8.5,
};

/** Nitro: 100 units, drained while boosting, refilled slowly and faster while drafting. */
export const NITRO = { max: 100, drain: 55, refill: 7, draftRefill: 26 };

/** TIDE-DRAFT slipstream: a rival this far ahead, inside this cone, gives a draft. */
export const DRAFT = { range: 170, coneCos: 0.86 };

/** Coastal gusts: lateral push in world px/s^2 inside a gust zone. */
export const GUST = { push: 260, warnRange: 320 };

/** Seconds of off-track driving that count as one excursion in the results breakdown. */
export const OFFTRACK_EXCURSION_SECONDS = 0.8;

export const PALETTE = {
  backdrop: '#14161d',
  sea: '#16324a',
  seaDeep: '#0e2233',
  sand: '#3a3230',
  rock: '#23262e',
  rockLight: '#2e323d',
  grass: '#23301f',
  asphalt: '#33373f',
  asphaltEdge: '#e8e4d8',
  kerbRed: '#c73e3a',
  kerbWhite: '#e8e4d8',
  centreLine: '#d8c95a',
  startLine: '#f2f0e6',
  player: '#ffcf3f',
  playerTrim: '#1c1c22',
  text: '#f4f1e6',
  muted: '#9aa0ad',
  panel: 'rgba(16, 18, 24, 0.82)',
  panelEdge: 'rgba(244, 241, 230, 0.22)',
  accent: '#ff8a3d',
  nitro: '#39c6ff',
  draft: '#7fe3a8',
  danger: '#ff5a4e',
  sector: '#8fd0ff',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

export const BEST_KEY = 'basalt-tide-gp.best';
