// kart: model 3D, data pembalap, fisika, AI, dan tabrakan.
// arah hadap = (sin heading, cos heading). Belok kanan = heading berkurang.

// ---------- model & data ----------
function createKartModel(color) {
  const model = new THREE.Group();
  const body = new THREE.Group();          // bagian yang miring saat belok & rem
  body.position.y = 0.4;
  const addBox = (w, h, d, boxColor, x, y, z) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), lambert(boxColor));
    mesh.position.set(x, y - 0.4, z);
    mesh.castShadow = true;
    body.add(mesh);
  };
  addBox(1.5, 0.35, 2.4, color, 0, 0.55, 0);        // sasis
  addBox(1.0, 0.3, 0.9, color, 0, 0.62, 1.4);       // hidung
  addBox(0.9, 0.55, 0.7, 0x222222, 0, 0.9, -1.05);  // mesin
  addBox(0.9, 0.5, 0.2, 0x333333, 0, 1.0, -0.35);   // sandaran kursi
  addBox(0.55, 0.6, 0.4, 0xeeeeee, 0, 1.1, -0.1);   // badan pengemudi
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.34, 10, 8), lambert(color));
  helmet.position.set(0, 1.22, -0.1);
  helmet.castShadow = true;
  body.add(helmet);
  model.add(body);

  // roda: pivot (belok) > spinner (berputar) > ban. Ada garis abu di ban supaya putarannya terlihat.
  const tireGeometry = new THREE.CylinderGeometry(0.4, 0.4, 0.35, 12), tireMaterial = lambert(0x151515);
  const markGeometry = new THREE.BoxGeometry(0.14, 0.37, 0.14), markMaterial = lambert(0x888888);
  const spinners = [], frontPivots = [];
  for (const [x, z, isFront] of [[-0.9, 1, true], [0.9, 1, true], [-0.95, -0.95, false], [0.95, -0.95, false]]) {
    const tire = new THREE.Mesh(tireGeometry, tireMaterial);
    tire.rotation.z = Math.PI / 2;
    tire.castShadow = true;
    const mark = new THREE.Mesh(markGeometry, markMaterial);
    mark.position.z = 0.3;
    tire.add(mark);
    const spinner = new THREE.Group();
    spinner.add(tire);
    const pivot = new THREE.Group();
    pivot.position.set(x, 0.4, z);
    pivot.add(spinner);
    model.add(pivot);
    spinners.push(spinner);
    if (isFront) frontPivots.push(pivot);
  }
  model.userData = { body, spinners, frontPivots };
  scene.add(model);
  return model;
}

// semua pembalap di grid start (2 kart per baris, di belakang garis start)
function createRacers() {
  const count = track.points.length;
  return RACERS.map((info, slot) => {
    const index = count - 8 - (slot >> 1) * 5;
    const lane = slot % 2 ? 4 : -4;
    const point = track.points[index], right = track.rights[index];
    const topSpeed = info.isPlayer ? KART.playerTopSpeed : randomRange(KART.aiTopSpeedRange[0], KART.aiTopSpeedRange[1]);
    const kart = {
      name: info.name, color: info.color, isPlayer: !!info.isPlayer,
      mesh: createKartModel(info.color),
      x: point.x + right.x * lane, z: point.z + right.z * lane,
      heading: Math.atan2(track.tangents[index].x, track.tangents[index].z),
      vx: 0, vz: 0, speed: 0, accel: 0, slip: 0, steer: 0, bumpPhase: 0,
      maxSpeed: topSpeed, baseMaxSpeed: topSpeed, laneOffset: lane,
      driftDir: 0, driftCharge: 0, boostTime: 0, boostLevel: 0, boostStarted: false,
      trackIndex: index, progress: index - count, lateral: 0, hitTrees: 0,
    };
    kart.mesh.position.set(kart.x, 0, kart.z);     // taruh kart di grid sejak awal
    kart.mesh.rotation.y = kart.heading;
    return kart;
  });
}

function rankRacers(list) {
  return [...list].sort((a, b) => b.progress - a.progress);
}

function isOffTrack(kart) {
  return Math.abs(kart.lateral) > TRACK_HALF_WIDTH + CURB_WIDTH;
}

// ---------- fisika ----------
// kecepatan dipecah: forward (searah hadap) dan side (menyamping / slip)
function getLocalSpeed(kart) {
  const fx = Math.sin(kart.heading), fz = Math.cos(kart.heading);
  return { forward: kart.vx * fx + kart.vz * fz, side: -kart.vx * fz + kart.vz * fx };
}
function setWorldVelocity(kart, forward, side) {
  const fx = Math.sin(kart.heading), fz = Math.cos(kart.heading);
  kart.vx = fx * forward - fz * side;
  kart.vz = fz * forward + fx * side;
}

function startBoost(kart, duration, level) {
  kart.boostTime = duration;
  kart.boostLevel = level;
  kart.boostStarted = true;     // dibaca main.js untuk banner "BOOST!"
}

// gas, rem, hambatan, boost. Mengembalikan kecepatan maju baru.
function applyEngine(kart, input, forward, dt) {
  const topSpeed = (isOffTrack(kart) ? KART.offTrackTopSpeed : kart.maxSpeed) + (kart.boostTime > 0 ? KART.boostExtraTopSpeed : 0);
  if (input.throttle > 0) {
    if (forward < topSpeed) forward += KART.acceleration * dt * Math.max(0.15, 1 - forward / topSpeed);
    else forward -= 15 * dt;
  } else if (input.throttle < 0) {
    forward = Math.max(forward - (forward > 1 ? KART.brakeForce : KART.reverseBrake) * dt, -KART.maxReverseSpeed);
  } else {
    forward -= Math.sign(forward) * Math.min(Math.abs(forward), KART.coastDrag * dt);
  }
  if (kart.boostTime > 0) {
    forward += KART.boostAcceleration * dt;
    kart.boostTime -= dt;
  }
  if (isOffTrack(kart) && forward > KART.offTrackTopSpeed) forward -= KART.offTrackDrag * dt;
  return forward;
}

// mulai / lanjut / akhiri drift. Mengembalikan nilai setir efektif.
function updateDrift(kart, input, forward, dt) {
  const canStart = input.drift && !kart.driftDir && forward > KART.driftMinSpeed && Math.abs(input.steer) > 0.25 && !isOffTrack(kart);
  if (canStart) kart.driftDir = Math.sign(input.steer);
  if (!kart.driftDir) return input.steer;

  if (!input.drift || forward < KART.driftCancelSpeed) {    // lepas tombol: boost sesuai muatan
    if (kart.driftCharge > KART.driftLevel2Charge) startBoost(kart, KART.driftLevel2Boost, 2);
    else if (kart.driftCharge > KART.driftLevel1Charge) startBoost(kart, KART.driftLevel1Boost, 1);
    kart.driftDir = 0;
    kart.driftCharge = 0;
    return input.steer;
  }
  kart.driftCharge += dt * (input.steer * kart.driftDir > 0 ? 1.5 : 1);
  return clamp(kart.driftDir * 0.75 + input.steer * 0.5, -1.25, 1.25);
}

// cari titik sirkuit terdekat -> kemajuan (progress) dan jarak kiri/kanan dari garis tengah
function updateTrackProgress(kart) {
  const count = track.points.length;
  let bestIndex = kart.trackIndex, bestDistance = Infinity;
  for (let offset = -8; offset <= 14; offset++) {
    const index = (kart.trackIndex + offset + count) % count, p = track.points[index];
    const distance = (kart.x - p.x) ** 2 + (kart.z - p.z) ** 2;
    if (distance < bestDistance) { bestDistance = distance; bestIndex = index; }
  }
  let delta = bestIndex - kart.trackIndex;
  if (delta < -count / 2) delta += count;     // lewat garis start
  if (delta > count / 2) delta -= count;
  kart.progress += delta;
  kart.trackIndex = bestIndex;
  const p = track.points[bestIndex], right = track.rights[bestIndex];
  kart.lateral = (kart.x - p.x) * right.x + (kart.z - p.z) * right.z;
}

// dinding tak terlihat supaya kart tidak hilang ke luar peta
function keepInsideWalls(kart) {
  const limit = TRACK_HALF_WIDTH + WALL_DISTANCE;
  if (Math.abs(kart.lateral) <= limit) return;
  const dir = Math.sign(kart.lateral), excess = Math.abs(kart.lateral) - limit, right = track.rights[kart.trackIndex];
  kart.x -= right.x * excess * dir;
  kart.z -= right.z * excess * dir;
  const intoWall = kart.vx * right.x + kart.vz * right.z;
  if (intoWall * dir > 0) {
    kart.vx -= right.x * intoWall * 1.4;
    kart.vz -= right.z * intoWall * 1.4;
  }
}

function checkBoostPads(kart) {
  for (const pad of track.boostPads) {
    const close = (kart.x - pad.x) ** 2 + (kart.z - pad.z) ** 2 < 20;
    if (close && kart.boostTime < KART.padBoostTime) startBoost(kart, KART.padBoostTime, 1);
  }
}

// batang pohon itu keras: kart terpental dan kehilangan kecepatan
function checkTreeHits(kart) {
  if (!isOffTrack(kart)) return;
  for (const tree of trees) {
    const dx = kart.x - tree.x, dz = kart.z - tree.z, distance = Math.hypot(dx, dz);
    const minDistance = 0.8 * tree.size + KART.treeHitDistance;
    if (distance >= minDistance || distance < 0.01) continue;
    const nx = dx / distance, nz = dz / distance;
    kart.x += nx * (minDistance - distance);
    kart.z += nz * (minDistance - distance);
    const into = kart.vx * nx + kart.vz * nz;
    if (into < 0) {
      kart.vx -= nx * into * 1.6;
      kart.vz -= nz * into * 1.6;
      kart.vx *= 0.6;
      kart.vz *= 0.6;
      kart.hitTrees = 1;      // dipakai kamera untuk efek guncangan
    }
  }
}

// miring saat belok, mengangguk saat gas/rem, bergetar di rumput, roda berputar
function updateKartVisuals(kart, dt) {
  const { body, spinners, frontPivots } = kart.mesh.userData;
  const speedFactor = clamp(Math.abs(kart.speed) / 30, 0, 1);
  body.rotation.z = lerp(body.rotation.z, -kart.steer * speedFactor * 0.08, Math.min(1, 8 * dt));
  body.rotation.x = lerp(body.rotation.x, clamp(-kart.accel * 0.0035, -0.06, 0.06), Math.min(1, 6 * dt));
  kart.bumpPhase += dt * 45;
  body.position.y = 0.4 + (isOffTrack(kart) ? Math.sin(kart.bumpPhase) * 0.06 * speedFactor : 0);
  for (const spinner of spinners) spinner.rotation.x += (kart.speed * dt) / 0.4;
  for (const pivot of frontPivots) pivot.rotation.y = -kart.steer * 0.5;
  kart.mesh.position.set(kart.x, 0, kart.z);
  kart.mesh.rotation.y = kart.heading + kart.driftDir * 0.18;
}

// input = { throttle: -1..1, steer: -1..1 (kanan positif), drift: boolean }
function updateKart(kart, input, dt) {
  const previousSpeed = kart.speed;

  // 1. gas/rem + drift (di arah hadap lama)
  let { forward, side } = getLocalSpeed(kart);
  forward = applyEngine(kart, input, forward, dt);
  const effectiveSteer = updateDrift(kart, input, forward, dt);
  setWorldVelocity(kart, forward, side);

  // 2. belok: heading berubah, kecepatan dunia belum -> terjadi slip
  kart.steer += (effectiveSteer - kart.steer) * Math.min(1, 8 * dt);
  const turn = KART.turnRate * clamp(forward / 8, -1, 1) / (1 + Math.abs(forward) / 40) * (kart.driftDir ? 1.25 : 1);
  kart.heading -= kart.steer * turn * dt;

  // 3. grip ban meredam slip menyamping
  ({ forward, side } = getLocalSpeed(kart));
  kart.slip = Math.abs(side);
  const grip = kart.driftDir ? KART.gripDrift : isOffTrack(kart) ? KART.gripOffTrack : KART.gripNormal;
  side -= side * Math.min(1, grip * dt);
  setWorldVelocity(kart, forward, side);
  kart.speed = forward;
  kart.accel = lerp(kart.accel, (forward - previousSpeed) / dt, Math.min(1, 6 * dt));

  // 4. gerak + cek sirkuit
  kart.x += kart.vx * dt;
  kart.z += kart.vz * dt;
  updateTrackProgress(kart);
  keepInsideWalls(kart);
  checkBoostPads(kart);
  checkTreeHits(kart);
  updateKartVisuals(kart, dt);
}

// kart yang bertabrakan saling dorong
function separateKarts(list) {
  for (let a = 0; a < list.length; a++) {
    for (let b = a + 1; b < list.length; b++) {
      const A = list[a], B = list[b], dx = B.x - A.x, dz = B.z - A.z, distance = Math.hypot(dx, dz);
      if (distance >= KART.collisionDistance || distance < 0.01) continue;
      const push = (KART.collisionDistance - distance) / 2;
      A.x -= (dx / distance) * push; A.z -= (dz / distance) * push;
      B.x += (dx / distance) * push; B.z += (dz / distance) * push;
      for (const kart of [A, B]) { kart.vx *= 0.96; kart.vz *= 0.96; }
    }
  }
}

// ---------- AI ----------
// hasilnya berbentuk sama dengan input pemain
function getAiInput(kart, playerProgress) {
  const count = track.points.length;
  const lookAhead = (kart.trackIndex + 10 + Math.floor(Math.abs(kart.speed) / 5)) % count;
  const target = track.points[lookAhead], right = track.rights[lookAhead];
  const dx = target.x + right.x * kart.laneOffset - kart.x;
  const dz = target.z + right.z * kart.laneOffset - kart.z;
  const angleError = wrapAngle(Math.atan2(dx, dz) - kart.heading);    // positif = target di kiri

  // rubber band: tertinggal sedikit lebih cepat, jauh di depan sedikit lebih lambat
  const rubberBand = clamp(1 + (playerProgress - kart.progress) * 0.0025, 0.9, 1.1);
  kart.maxSpeed = kart.baseMaxSpeed * rubberBand * (1 - Math.min(0.3, Math.abs(angleError) * 0.5));   // pelan di tikungan tajam
  return { throttle: 1, steer: clamp(-angleError * 2.6, -1, 1), drift: false };
}
