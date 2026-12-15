// pengaturan game + fungsi bantu kecil. Ubah angka di sini untuk mengatur rasa berkendara.

const LAPS = 3;
const IS_TOUCH_DEVICE = 'ontouchstart' in window || navigator.maxTouchPoints > 0;

// sirkuit
const TRACK_SAMPLES = 500;      // jumlah titik di garis tengah sirkuit
const TRACK_HALF_WIDTH = 9;     // setengah lebar aspal (meter)
const CURB_WIDTH = 1.6;
const WALL_DISTANCE = 14;       // jarak dinding tak terlihat dari tepi aspal
const BOOST_PAD_INDICES = [60, 190, 330, 440];
const TREE_COUNT = 170;
const SKID_MAX = 600;           // jumlah bekas ban yang disimpan

// titik kontrol sirkuit (x, z), kurva ditarik halus melewati titik-titik ini
const WAYPOINTS = [
  [0, 0], [140, -10], [230, -70], [250, -160], [190, -230], [90, -215], [40, -150],
  [-30, -120], [-110, -150], [-190, -110], [-200, -30], [-140, 40], [-60, 60],
];

// urutan = slot di grid start
const RACERS = [
  { name: 'BLU', color: 0x2a5adf },
  { name: 'YOU', color: 0xe02020, isPlayer: true },
  { name: 'YEL', color: 0xf0c020 },
  { name: 'PUR', color: 0x9040c0 },
  { name: 'CYN', color: 0x20c0d0 },
  { name: 'GRN', color: 0x30b050 },
];

// fisika kart (meter, detik)
const KART = {
  playerTopSpeed: 31,
  aiTopSpeedRange: [27.5, 30.5],
  acceleration: 24,
  brakeForce: 40,
  reverseBrake: 14,
  maxReverseSpeed: 8,
  coastDrag: 5,
  turnRate: 1.7,
  gripNormal: 9,
  gripDrift: 2,
  gripOffTrack: 5,
  offTrackTopSpeed: 14,
  offTrackDrag: 22,
  boostExtraTopSpeed: 10,
  boostAcceleration: 30,
  padBoostTime: 1.2,
  driftMinSpeed: 12,
  driftCancelSpeed: 8,
  driftLevel1Charge: 1.1,   // detik drift untuk boost oranye
  driftLevel2Charge: 2.2,   // detik drift untuk boost biru
  driftLevel1Boost: 1.0,
  driftLevel2Boost: 1.7,
  collisionDistance: 2.6,
  treeHitDistance: 1.1,     // jarak tambahan dari batang pohon
};

// --- fungsi bantu ---
const TAU = Math.PI * 2;
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));   // ke rentang -PI..PI

// angka acak dengan seed tetap, supaya pohon & kecepatan AI sama tiap main
let seed = 11;
function random() { return (seed = (seed * 16807) % 2147483647) / 2147483647; }
function randomRange(min, max) { return min + random() * (max - min); }

function lambert(color, options) {
  return new THREE.MeshLambertMaterial({ color, ...options });
}

// bikin tekstur dengan menggambar di canvas
function makeTexture(width, height, draw, repeat) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d'), width, height);
  const texture = new THREE.CanvasTexture(canvas);
  if (repeat) texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

function formatTime(sec) {
  return Math.floor(sec / 60) + ':' + (sec % 60).toFixed(3).padStart(6, '0');
}
function toCssColor(hex) {
  return '#' + hex.toString(16).padStart(6, '0');
}
