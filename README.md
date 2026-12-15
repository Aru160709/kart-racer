# Kart Racer

Game balap kart 3D di browser (three.js). Tidak perlu install apa pun.

## Cara menjalankan
Klik dua kali `index.html`, atau lewat localhost:

    python -m http.server 8000     # lalu buka http://localhost:8000

## Kontrol
Tekan tombol MULAI (atau Enter/Spasi) di layar awal untuk memulai.

- W / S (atau panah atas/bawah): gas / rem
- A / D (atau panah kiri/kanan): setir
- Spasi atau Shift: drift (lepas saat bar DRIFT TURBO oranye/biru untuk boost)
- Esc atau tombol ❚❚ di pojok kanan atas: menu jeda (lanjutkan, ulangi balapan, kembali ke menu)
- R: ulangi balapan
- HP: tombol sentuh muncul otomatis

## Struktur file
    index.html      kerangka halaman (HUD + tombol sentuh)
    style.css       tampilan HUD
    lib/three.min.js  library three.js (r128)
    js/config.js    pengaturan (jumlah lap, sirkuit, fisika) + fungsi bantu
    js/scene.js     dunia 3D: langit, sirkuit, pohon, bekas ban, partikel
    js/karts.js     model kart, fisika, AI, tabrakan
    js/main.js      input, suara, HUD, alur balapan, game loop (mulai baca dari sini)

Urutan load di index.html penting: config -> scene -> karts -> main.

## Hal yang bisa diubah di js/config.js
- `LAPS` jumlah lap
- `KART.aiTopSpeedRange` kecepatan lawan
- `WAYPOINTS` bentuk sirkuit
- `KART.gripDrift` makin kecil = drift makin licin

## Yang bikin lebih realistis
Kart miring saat belok dan mengangguk saat gas/rem, roda berputar, bekas ban hitam
di aspal saat drift, kart bergetar di rumput, pohon bisa ditabrak, kamera bergetar
saat boost, suara mesin dengan perpindahan gigi, dan langit gradasi.
