// dunia 3D: renderer, langit, sirkuit, pohon, bekas ban, dan partikel.

const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('g'), antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, IS_TOUCH_DEVICE ? 1.5 : 2));   // HP: lebih ringan
renderer.shadowMap.enabled = true;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xcfe0ee, 140, 520);
const camera = new THREE.PerspectiveCamera(70, 1, 0.5, 900);

const sun = new THREE.DirectionalLight(0xfff0d8, 1.05);
sun.castShadow = true;
const shadowSize = IS_TOUCH_DEVICE ? 1024 : 2048;
sun.shadow.mapSize.set(shadowSize, shadowSize);
Object.assign(sun.shadow.camera, { left: -60, right: 60, top: 60, bottom: -60, far: 300 });
scene.add(new THREE.HemisphereLight(0xdde8f0, 0x3a5530, 0.65), sun, sun.target);

const sky = buildSky();
let trees = [];                       // { x, z, size } dipakai untuk tabrakan pohon
let skidIndex = 0;                    // slot berikutnya untuk bekas ban
const skidDummy = new THREE.Object3D();
const track = buildTrack();
const skidMarks = buildSkidMarks();
const particles = buildParticles();

function resize() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

// matahari mengikuti pemain (bayangan tajam), langit mengikuti kamera
function updateWorld(x, z) {
  sun.position.set(x + 60, 100, z + 40);
  sun.target.position.set(x, 0, z);
  sky.position.copy(camera.position);
}

// langit gradasi: biru tua di atas, pucat di horizon
function buildSky() {
  const geometry = new THREE.SphereGeometry(800, 24, 14);
  const top = new THREE.Color(0x4f86c6), horizon = new THREE.Color(0xcfe0ee), color = new THREE.Color();
  const positions = geometry.attributes.position, colors = [];
  for (let i = 0; i < positions.count; i++) {
    color.copy(horizon).lerp(top, Math.pow(clamp(positions.getY(i) / 800, 0, 1), 0.55));
    colors.push(color.r, color.g, color.b);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
  scene.add(mesh);
  return mesh;
}

// ---------- sirkuit ----------
// hasil: { points, tangents, rights, segmentLength, boostPads }
function buildTrack() {
  const curve = new THREE.CatmullRomCurve3(WAYPOINTS.map(([x, z]) => new THREE.Vector3(x, 0, z)), true, 'catmullrom', 0.5);
  const points = curve.getSpacedPoints(TRACK_SAMPLES).slice(0, TRACK_SAMPLES);
  const count = points.length;
  const tangents = points.map((_, i) =>
    new THREE.Vector3().subVectors(points[(i + 1) % count], points[(i + count - 1) % count]).setY(0).normalize());
  const rights = tangents.map((t) => new THREE.Vector3(-t.z, 0, t.x));
  const data = { points, tangents, rights, segmentLength: curve.getLength() / count };

  buildGround();
  buildRoad(data);
  buildStartGate(data);
  data.boostPads = buildBoostPads(data);
  buildTrees(data);
  return data;
}

function buildGround() {
  const grass = makeTexture(128, 128, (g, w, h) => {
    g.fillStyle = '#4f8a3a';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) {
      g.fillStyle = random() < 0.5 ? '#5a9642' : '#427a30';
      g.fillRect(random() * w, random() * h, 2, 2);
    }
  }, true);
  grass.repeat.set(120, 120);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400), lambert(0xffffff, { map: grass }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, -0.02, -100);
  ground.receiveShadow = true;
  scene.add(ground);
}

// pita datar mengikuti sirkuit, dari offset `from` sampai `to` (meter dari garis tengah)
function addRibbon(data, from, to, y, material, colorOfSegment) {
  const { points, rights, segmentLength } = data;
  const positions = [], colors = [], uvs = [];
  const vertex = (i, offset) => [points[i].x + rights[i].x * offset, y, points[i].z + rights[i].z * offset];
  for (let i = 0; i < points.length; i++) {
    const next = (i + 1) % points.length;
    const [a, b, c, d] = [vertex(i, from), vertex(i, to), vertex(next, to), vertex(next, from)];
    const color = colorOfSegment ? colorOfSegment(i) : [1, 1, 1];
    for (const v of [a, b, c, a, c, d]) { positions.push(...v); colors.push(...color); }
    const v0 = (i * segmentLength) / 12, v1 = v0 + segmentLength / 12;
    uvs.push(0, v0, 1, v0, 1, v1, 0, v0, 1, v1, 0, v1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  scene.add(mesh);
}

function buildRoad(data) {
  const asphalt = makeTexture(128, 128, (g, w, h) => {
    g.fillStyle = '#3b3b40';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1400; i++) {
      const v = 40 + Math.floor(random() * 40);
      g.fillStyle = 'rgb(' + v + ',' + v + ',' + (v + 4) + ')';
      g.fillRect(random() * w, random() * h, 2, 2);
    }
    for (let i = 0; i < 6; i++) {            // noda oli/ban gelap supaya aspal tidak terlalu rata
      g.fillStyle = 'rgba(20,20,22,0.35)';
      g.fillRect(random() * w, 0, 8 + random() * 10, h);
    }
    g.fillStyle = '#ddd';                    // garis tepi putih
    g.fillRect(3, 0, 3, h);
    g.fillRect(w - 6, 0, 3, h);
  }, true);
  addRibbon(data, -TRACK_HALF_WIDTH, TRACK_HALF_WIDTH, 0.05, lambert(0xffffff, { map: asphalt, side: THREE.DoubleSide }));

  // curb merah-putih, warna berganti tiap 2 segmen
  const curbColor = (i) => ((i >> 1) % 2 ? [0.85, 0.1, 0.1] : [0.95, 0.95, 0.95]);
  const curbMaterial = lambert(0xffffff, { vertexColors: true, side: THREE.DoubleSide });
  addRibbon(data, TRACK_HALF_WIDTH, TRACK_HALF_WIDTH + CURB_WIDTH, 0.08, curbMaterial, curbColor);
  addRibbon(data, -TRACK_HALF_WIDTH - CURB_WIDTH, -TRACK_HALF_WIDTH, 0.08, curbMaterial, curbColor);
}

function buildStartGate(data) {
  const checker = makeTexture(64, 16, (g) => {
    for (let x = 0; x < 16; x++) for (let y = 0; y < 4; y++) {
      g.fillStyle = (x + y) % 2 ? '#fff' : '#111';
      g.fillRect(x * 4, y * 4, 4, 4);
    }
  });
  const origin = data.points[0], right = data.rights[0];
  const heading = Math.atan2(data.tangents[0].x, data.tangents[0].z);

  const line = new THREE.Mesh(new THREE.PlaneGeometry(TRACK_HALF_WIDTH * 2, 2.4), lambert(0xffffff, { map: checker }));
  line.rotation.order = 'YXZ';
  line.rotation.set(-Math.PI / 2, heading, 0);
  line.position.set(origin.x, 0.1, origin.z);
  scene.add(line);

  for (const side of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.8, 10, 0.8), lambert(0x333840));
    post.position.set(origin.x + right.x * side * (TRACK_HALF_WIDTH + 3), 5, origin.z + right.z * side * (TRACK_HALF_WIDTH + 3));
    post.castShadow = true;
    scene.add(post);
  }
  const banner = new THREE.Mesh(new THREE.BoxGeometry(TRACK_HALF_WIDTH * 2 + 6, 2.2, 0.8), lambert(0xffffff, { map: checker }));
  banner.position.set(origin.x, 10, origin.z);
  banner.rotation.y = heading;
  scene.add(banner);
}

// mengembalikan daftar posisi boost pad (dipakai fisika)
function buildBoostPads(data) {
  const arrows = makeTexture(64, 96, (g, w, h) => {
    g.fillStyle = '#0a3a55';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#5ff';
    g.lineWidth = 8;
    for (let i = 0; i < 3; i++) {
      g.beginPath();
      g.moveTo(10, 40 + i * 26); g.lineTo(32, 18 + i * 26); g.lineTo(54, 40 + i * 26);
      g.stroke();
    }
  });
  return BOOST_PAD_INDICES.map((index) => {
    const pad = new THREE.Mesh(new THREE.PlaneGeometry(6, 9), new THREE.MeshBasicMaterial({ map: arrows }));
    pad.rotation.order = 'YXZ';
    pad.rotation.set(-Math.PI / 2, Math.atan2(data.tangents[index].x, data.tangents[index].z) + Math.PI, 0);   // +PI: panah ke arah balapan
    pad.position.set(data.points[index].x, 0.12, data.points[index].z);
    scene.add(pad);
    return data.points[index];
  });
}

// pohon pinus: 2 InstancedMesh (batang & daun) supaya ringan. Posisinya disimpan di `trees`.
function buildTrees(data) {
  const minDistance = TRACK_HALF_WIDTH + 9;
  const leaves = new THREE.InstancedMesh(new THREE.ConeGeometry(3.2, 9, 7), lambert(0x1f5a2c), TREE_COUNT);
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.5, 0.7, 3), lambert(0x4a3322), TREE_COUNT);
  const dummy = new THREE.Object3D();
  const farFromTrack = (x, z) => data.points.every((p, i) => i % 3 || (p.x - x) ** 2 + (p.z - z) ** 2 >= minDistance ** 2);

  for (let n = 0; n < TREE_COUNT; n++) {
    let x, z;
    do { x = randomRange(-330, 350); z = randomRange(-330, 130); } while (!farFromTrack(x, z));
    const size = randomRange(0.8, 1.6);
    trees.push({ x, z, size });
    dummy.scale.set(size, size, size);
    dummy.position.set(x, 1.5 * size, z);
    dummy.updateMatrix();
    trunks.setMatrixAt(n, dummy.matrix);
    dummy.position.y = 6.5 * size;
    dummy.updateMatrix();
    leaves.setMatrixAt(n, dummy.matrix);
  }
  leaves.castShadow = true;
  scene.add(leaves, trunks);
}

// ---------- bekas ban ----------
function buildSkidMarks() {
  const material = new THREE.MeshBasicMaterial({ color: 0x0a0a0a, transparent: true, opacity: 0.5, depthWrite: false });
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.35, 1.1), material, SKID_MAX);
  skidDummy.scale.set(0, 0, 0);               // semua disembunyikan dulu
  skidDummy.updateMatrix();
  for (let i = 0; i < SKID_MAX; i++) mesh.setMatrixAt(i, skidDummy.matrix);
  mesh.frustumCulled = false;
  scene.add(mesh);
  return mesh;
}

// heading = arah gerak ban saat itu. Tanda lama ditimpa kalau sudah penuh.
function addSkidMark(x, z, heading) {
  skidDummy.scale.set(1, 1, 1);
  skidDummy.rotation.order = 'YXZ';
  skidDummy.rotation.set(-Math.PI / 2, heading, 0);
  skidDummy.position.set(x, 0.1, z);
  skidDummy.updateMatrix();
  skidMarks.setMatrixAt(skidIndex, skidDummy.matrix);
  skidIndex = (skidIndex + 1) % SKID_MAX;
  skidMarks.instanceMatrix.needsUpdate = true;
}

// ---------- partikel (asap drift, api boost, debu) ----------
function buildParticles() {
  const MAX = 260;
  const state = {
    positions: new Float32Array(MAX * 3), colors: new Float32Array(MAX * 3), velocities: new Float32Array(MAX * 3),
    baseColors: new Float32Array(MAX * 3), lifetimes: new Float32Array(MAX), next: 0, max: MAX,
  };
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(state.positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(state.colors, 3));
  const softDot = makeTexture(32, 32, (g) => {
    const gradient = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    gradient.addColorStop(0, '#fff');
    gradient.addColorStop(1, '#0000');
    g.fillStyle = gradient;
    g.fillRect(0, 0, 32, 32);
  });
  const points = new THREE.Points(geometry, new THREE.PointsMaterial({
    size: 1.8, map: softDot, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  points.frustumCulled = false;
  scene.add(points);
  state.geometry = geometry;
  return state;
}

// color = [r, g, b] (0..1). Memudar dengan mengecilkan warna (additive blending).
function emitParticle(x, y, z, vx, vy, vz, life, color) {
  const slot = particles.next++ % particles.max;
  particles.positions.set([x, y, z], slot * 3);
  particles.velocities.set([vx, vy, vz], slot * 3);
  particles.baseColors.set(color, slot * 3);
  particles.lifetimes[slot] = life;
}

function updateParticles(dt) {
  const p = particles;
  for (let i = 0; i < p.max; i++) {
    if (p.lifetimes[i] <= 0) { p.colors.fill(0, i * 3, i * 3 + 3); continue; }
    p.lifetimes[i] -= dt;
    const fade = clamp(p.lifetimes[i] * 1.6, 0, 1);
    for (let axis = 0; axis < 3; axis++) {
      p.positions[i * 3 + axis] += p.velocities[i * 3 + axis] * dt;
      p.colors[i * 3 + axis] = p.baseColors[i * 3 + axis] * fade;
    }
  }
  p.geometry.attributes.position.needsUpdate = true;
  p.geometry.attributes.color.needsUpdate = true;
}
