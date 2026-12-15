// alur game: input, suara, HUD, balapan (hitung mundur -> balapan -> selesai), dan game loop.

const racers = createRacers();
const player = racers.find((racer) => racer.isPlayer);
const trackLength = track.points.length;

const race = { phase: 'menu', countdown: 3, shownNumber: null, time: 0, lap: 1 };
let cameraHeading = player.heading;     // arah kamera, sedikit tertinggal dari arah kart
let skidTimer = 0;
let bannerTimer;
let paused = false;

// ---------- input ----------
const keys = {};

function pressed() {
  return Array.prototype.some.call(arguments, (code) => keys[code]);
}

function getPlayerInput() {
  return {
    throttle: (pressed('KeyW', 'ArrowUp') ? 1 : 0) - (pressed('KeyS', 'ArrowDown') ? 1 : 0),
    steer: (pressed('KeyD', 'ArrowRight') ? 1 : 0) - (pressed('KeyA', 'ArrowLeft') ? 1 : 0),
    drift: pressed('Space', 'ShiftLeft'),
  };
}

addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (/Space|Arrow/.test(e.code)) e.preventDefault();
  if (e.code === 'KeyR' && race.phase !== 'menu') restartRace();
  if (e.code === 'Escape') setPaused(!paused);
  resumeAudio();
  if (race.phase === 'menu' && (e.code === 'Enter' || e.code === 'Space')) startGame();
});
addEventListener('keyup', (e) => { keys[e.code] = false; });
addEventListener('pointerdown', resumeAudio);

if (IS_TOUCH_DEVICE) document.body.classList.add('touch');
addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('selectstart', (e) => e.preventDefault());       // iOS: cegah blok teks saat tekan lama     // tahan lama tombol tidak membuka menu browser
document.querySelectorAll('.b').forEach((button) => {     // tombol sentuh di layar
  const code = button.dataset.k;
  button.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
  const release = () => { keys[code] = false; button.classList.remove('on'); };
  button.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    keys[code] = true;
    button.classList.add('on');
    try { button.setPointerCapture(e.pointerId); } catch (err) { /* abaikan */ }   // jari bergeser sedikit tidak melepas tombol
  });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach((type) => button.addEventListener(type, release));
});

// ---------- suara mesin (ada perpindahan gigi) ----------
const GEAR_TOP_SPEEDS = [9, 17, 25, 40];     // kecepatan maksimal tiap gigi (m/s)
let audioContext, engineOscillator;

function startEngineSound() {
  if (audioContext) return;
  try {
    audioContext = new (window.AudioContext || window.webkitAudioContext)();
    engineOscillator = audioContext.createOscillator();
    engineOscillator.type = 'sawtooth';
    const volume = audioContext.createGain(), filter = audioContext.createBiquadFilter();
    volume.gain.value = 0.03;
    filter.type = 'lowpass';
    filter.frequency.value = 380;
    engineOscillator.connect(filter);
    filter.connect(volume);
    volume.connect(audioContext.destination);
    engineOscillator.start();
  } catch (e) { /* tanpa suara kalau tidak didukung */ }
}

// browser menahan suara sampai ada interaksi (misalnya setelah restart otomatis)
function resumeAudio() {
  if (audioContext && audioContext.state === 'suspended' && !paused) audioContext.resume();
}

// nada naik di dalam satu gigi, lalu turun sedikit saat pindah gigi
function updateEngineSound(speed, boosting) {
  if (!engineOscillator) return;
  let gear = GEAR_TOP_SPEEDS.findIndex((top) => speed < top);
  if (gear < 0) gear = GEAR_TOP_SPEEDS.length - 1;
  const low = gear ? GEAR_TOP_SPEEDS[gear - 1] : 0;
  const ratio = clamp((speed - low) / (GEAR_TOP_SPEEDS[gear] - low), 0, 1);
  engineOscillator.frequency.setTargetAtTime(55 + gear * 8 + ratio * 95 + (boosting ? 25 : 0), audioContext.currentTime, 0.04);
}

// ---------- HUD ----------
const $ = (id) => document.getElementById(id);
const ORDINALS = ['ST', 'ND', 'RD', 'TH', 'TH', 'TH'];
const gaugeCtx = $('gauge').getContext('2d');
const mapCtx = $('mini').getContext('2d');
const minimap = createMinimapProjection();

// ubah koordinat dunia (x, z) jadi piksel minimap 150x150
function createMinimapProjection() {
  const xs = track.points.map((p) => p.x), zs = track.points.map((p) => p.z);
  const minX = Math.min(...xs), minZ = Math.min(...zs);
  const scale = 120 / Math.max(Math.max(...xs) - minX, Math.max(...zs) - minZ);
  return (p) => [15 + (p.x - minX) * scale, 15 + (p.z - minZ) * scale];
}

function drawGauge() {
  const g = gaugeCtx, kmh = Math.abs(player.speed) * 3.6, boosting = player.boostTime > 0;
  g.clearRect(0, 0, 170, 170);
  g.lineCap = 'round';
  g.lineWidth = 10;
  g.strokeStyle = '#0009';
  g.beginPath(); g.arc(85, 85, 70, 0.75 * Math.PI, 2.25 * Math.PI); g.stroke();
  g.strokeStyle = boosting ? '#4cf' : '#ffb020';
  g.beginPath(); g.arc(85, 85, 70, 0.75 * Math.PI, (0.75 + 1.5 * clamp(kmh / 140, 0, 1)) * Math.PI); g.stroke();
  g.fillStyle = '#fff';
  g.textAlign = 'center';
  g.font = 'bold 46px system-ui';
  g.fillText(Math.round(kmh), 85, 98);
  g.font = '11px system-ui';
  g.fillText(boosting ? 'BOOST' : 'KM/H', 85, 114);

  // bar drift turbo: putih -> oranye -> biru
  const charge = player.driftCharge;
  g.fillStyle = '#0009';
  g.fillRect(40, 128, 90, 8);
  g.fillStyle = charge > KART.driftLevel2Charge ? '#4cf' : charge > KART.driftLevel1Charge ? '#fa3' : '#fff';
  g.fillRect(40, 128, 90 * clamp(charge / KART.driftLevel2Charge, 0, 1), 8);
  g.fillStyle = '#fff';
  g.fillText('DRIFT TURBO', 85, 150);
}

function drawMinimap() {
  const g = mapCtx;
  g.clearRect(0, 0, 150, 150);
  g.strokeStyle = '#fffc';
  g.lineWidth = 5;
  g.beginPath();
  track.points.forEach((p, i) => { const q = minimap(p); if (i) g.lineTo(q[0], q[1]); else g.moveTo(q[0], q[1]); });
  g.closePath();
  g.stroke();
  for (const racer of racers) {
    const q = minimap(racer);
    g.fillStyle = toCssColor(racer.color);
    g.beginPath(); g.arc(q[0], q[1], racer.isPlayer ? 5 : 3.5, 0, TAU); g.fill();
    if (racer.isPlayer) { g.strokeStyle = '#fff'; g.lineWidth = 2; g.stroke(); }
  }
}

function drawLeaderboard(ranked) {
  const leader = ranked[0];
  $('lb').innerHTML = ranked.map((racer, i) => {
    const gap = i ? '+' + (((leader.progress - racer.progress) * track.segmentLength) / 27).toFixed(1) : 'LEADER';
    const style = racer.isPlayer ? 'font-weight:800;color:#ffd84a' : '';
    return '<div style="' + style + '">' + (i + 1) + ' <span style="color:' + toCssColor(racer.color) + '">■</span> ' + racer.name +
      '<span style="float:right;margin-left:14px;opacity:.8">' + gap + '</span></div>';
  }).join('');
}

function updateHud() {
  const ranked = rankRacers(racers), place = ranked.indexOf(player);
  $('pos').innerHTML = (place + 1) + '<small>' + ORDINALS[place] + ' /' + racers.length + '</small>';
  $('lap').textContent = race.lap === LAPS ? 'FINAL LAP' : 'LAP ' + race.lap + '/' + LAPS;
  $('time').textContent = formatTime(race.time);
  drawLeaderboard(ranked);
  drawGauge();
  drawMinimap();
}

function showBanner(text, seconds) {
  const banner = $('big');
  banner.textContent = text;
  banner.style.opacity = 1;
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => { banner.style.opacity = 0; }, (seconds || 1.4) * 1000);
}

// ---------- layar awal ----------
let menuAngle = 0;      // sudut kamera yang berputar mengelilingi kart di layar awal

function startGame() {
  if (race.phase !== 'menu') return;
  race.phase = 'countdown';
  $('menu').style.display = 'none';
  document.body.classList.add('playing');
  startEngineSound();
}
$('startBtn').addEventListener('click', startGame);

// ---------- menu jeda (tombol Esc atau tombol di pojok kanan atas) ----------
function setPaused(value) {
  if (race.phase === 'menu') return;
  paused = value;
  $('pause').style.display = value ? 'flex' : 'none';
  if (audioContext) { if (value) audioContext.suspend(); else audioContext.resume(); }
}

// restart: muat ulang halaman lalu langsung mulai (melewati layar awal)
function restartRace() {
  location.hash = 'play';
  location.reload();
}

function backToMenu() {
  history.replaceState(null, '', location.pathname + location.search);
  location.reload();
}

$('pauseBtn').addEventListener('click', () => setPaused(true));
$('resumeBtn').addEventListener('click', () => setPaused(false));
$('restartBtn').addEventListener('click', restartRace);
$('menuBtn').addEventListener('click', backToMenu);
if (location.hash === '#play') startGame();

// ---------- alur balapan ----------
function updateRaceFlow(dt) {
  if (race.phase === 'countdown') {
    race.countdown -= dt;
    const number = Math.ceil(race.countdown);
    if (race.countdown <= 0) { race.phase = 'racing'; showBanner('GO!', 1); }
    else if (number !== race.shownNumber) { race.shownNumber = number; showBanner(String(number), 0.9); }
  } else if (race.phase === 'racing') {
    race.time += dt;
    const lap = clamp(Math.floor(player.progress / trackLength) + 1, 1, LAPS);
    if (lap !== race.lap) { race.lap = lap; showBanner(lap === LAPS ? 'FINAL LAP!' : 'LAP ' + lap); }
    if (player.progress >= LAPS * trackLength) finishRace();
  }
}

function finishRace() {
  race.phase = 'finished';
  const place = rankRacers(racers).indexOf(player) + 1;
  $('endt').innerHTML = '<h1>🏁 Selesai!</h1>Posisi <b>' + place + '/' + racers.length + '</b> · Waktu <b>' + formatTime(race.time) +
    '</b><br><br><button class="mbtn main" onclick="restartRace()">MAIN LAGI</button>' +
    '<button class="mbtn" onclick="backToMenu()">KEMBALI KE MENU</button>';
  $('end').style.display = 'flex';
}

function updateRacers(dt) {
  if (race.phase === 'menu' || race.phase === 'countdown') return;      // kart diam sampai "GO!"
  for (const racer of racers) {
    let input;
    if (!racer.isPlayer) input = getAiInput(racer, player.progress);
    else if (race.phase === 'finished') input = { throttle: -1, steer: 0, drift: false };
    else input = getPlayerInput();
    updateKart(racer, input, dt);
  }
  separateKarts(racers);
  if (player.boostStarted) showBanner('BOOST!', 1);
  racers.forEach((racer) => { racer.boostStarted = false; });
}

// ---------- efek di belakang kart pemain ----------
function updatePlayerEffects(dt) {
  const fx = Math.sin(player.heading), fz = Math.cos(player.heading), rx = -fz, rz = fx;
  const blue = [0.3, 0.6, 1], orange = [1, 0.55, 0.15], dust = [0.45, 0.38, 0.2];
  const driftColor = player.driftCharge > KART.driftLevel2Charge ? blue : player.driftCharge > KART.driftLevel1Charge ? [1, 0.6, 0.2] : [0.55, 0.55, 0.55];
  const sliding = player.driftDir !== 0 || player.slip > 3.5;
  const moveAngle = Math.atan2(player.vx, player.vz);
  skidTimer -= dt;

  for (const side of [-0.9, 0.9]) {       // roda belakang kiri & kanan
    const x = player.x - fx * 1.2 + rx * side, z = player.z - fz * 1.2 + rz * side;
    if (sliding && skidTimer <= 0 && !isOffTrack(player)) addSkidMark(x, z, moveAngle);
    if (sliding) emitParticle(x, 0.3, z, randomRange(-1, 1) - fx * 2, randomRange(0.5, 1.5), randomRange(-1, 1) - fz * 2, 0.9, driftColor);
    if (player.boostTime > 0) emitParticle(x - fx * 0.3, 0.6, z - fz * 0.3, -fx * 9 + randomRange(-1, 1), randomRange(0, 1), -fz * 9 + randomRange(-1, 1), 0.45, player.boostLevel === 2 ? blue : orange);
    if (isOffTrack(player) && Math.abs(player.speed) > 6) emitParticle(x, 0.3, z, randomRange(-2, 2), randomRange(1, 2.5), randomRange(-2, 2), 0.8, dust);
  }
  if (skidTimer <= 0) skidTimer = 0.05;
  updateParticles(dt);
}

// ---------- kamera ----------
function updateCamera(dt) {
  if (race.phase === 'menu') {       // layar awal: kamera berputar pelan mengelilingi kart
    menuAngle += dt * 0.35;
    camera.position.set(player.x + Math.sin(menuAngle) * 9, 3.2, player.z + Math.cos(menuAngle) * 9);
    camera.lookAt(player.x, 1, player.z);
    updateWorld(player.x, player.z);
    return;
  }
  const speed = Math.abs(player.speed);
  cameraHeading += wrapAngle(player.heading - cameraHeading) * Math.min(1, 4 * dt);
  const distance = 7.5 + speed * 0.05;
  const target = new THREE.Vector3(player.x - Math.sin(cameraHeading) * distance, 3.4 + speed * 0.03, player.z - Math.cos(cameraHeading) * distance);
  camera.position.lerp(target, Math.min(1, 10 * dt));
  camera.lookAt(player.x + Math.sin(player.heading) * 5, 1.2, player.z + Math.cos(player.heading) * 5);

  // guncangan: kencang di boost, bergetar di rumput, hentakan saat menabrak pohon
  player.hitTrees = Math.max(0, player.hitTrees - dt * 3);
  const shake = (player.boostTime > 0 ? 0.08 : 0) + (isOffTrack(player) ? speed * 0.004 : 0) + player.hitTrees * 0.5;
  camera.position.x += (Math.random() - 0.5) * shake;
  camera.position.y += (Math.random() - 0.5) * shake;

  const baseFov = camera.aspect < 1 ? 86 : 68;      // layar tegak (HP) butuh sudut pandang lebih lebar
  camera.fov = lerp(camera.fov, baseFov + speed * 0.8 + (player.boostTime > 0 ? 10 : 0), Math.min(1, 4 * dt));
  camera.updateProjectionMatrix();
  updateWorld(player.x, player.z);
}

// ---------- game loop ----------
let lastTime = performance.now();

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;
  if (paused) { renderer.render(scene, camera); return; }

  updateRaceFlow(dt);
  updateRacers(dt);
  updatePlayerEffects(dt);
  updateCamera(dt);
  updateHud();
  updateEngineSound(Math.abs(player.speed), player.boostTime > 0);
  renderer.render(scene, camera);
}
requestAnimationFrame(frame);
