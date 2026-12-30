# Kampung Angker 3D — Malam Jumat Kliwon

Upgrade masif dari prototipe 2D canvas `kampung.html` menjadi game horor **3D Three.js WebGL** yang dapat dimainkan di **desktop dan mobile** tanpa build step berat maupun aset eksternal.

## Fitur Utama
- **Dunia Kampung Indonesia 3D**: Masjid berkubah hijau & menara (Safe Zone), Pemakaman Tua berkabut dengan batu nisan miring, rumah kampung (dinding plester & bilik bambu beratap genteng), jalan aspal berjaring, lampu jalan temaram, pohon, dan 5 altar **Jimat** bersinar (Keris, Kemenyan, Bunga 7 Rupa, Tasbih, Batu Akik).
- **3 Hantu & AI 5-State**:
  - **Pocong** (lompat parabola, mundur saat disorot senter)
  - **Kuntilanak** (melayang, tawa spasial, mundur saat disorot senter)
  - **Genderuwo** (besar & lambat, mata merah menyala, hanya melambat saat disorot)
  - State machine: `PATROL`, `INVESTIGATE`, `CHASE`, `RETREAT`, `COOLDOWN`.
- **Motor Bisa Dikendarai**: Tekan `E` untuk naik/turun motor (pencari titik turun aman 8 arah), lampu depan menyala, kecepatan lebih tinggi di jalan aspal, dan `R` untuk **Unstuck** ke jalan terdekat.
- **Kontrol Dual Desktop & Mobile**:
  - Desktop: `WASD`/Panah, Pointer Lock mouse (+ fallback drag-to-look jika Pointer Lock tidak tersedia), `Shift` lari (stamina), `Klik`/`F` senter, `E` motor, `R` unstuck, `Esc`/`P` jeda, `M` mute.
  - Mobile: Virtual joystick kiri, drag kamera kanan, tombol sentuh (`SENTER`, `LARI`, `MOTOR`, `UNSTUCK`).
- **Audio Spasial Web Audio API**: Drone malam, angin, suara mesin motor dinamis, *heartbeat* adaptif saat hantu mendekat, tawa kuntilanak & geraman genderuwo 3D (`PannerNode`), jump-scare & pengaturan volume terpisah.
- **HUD & UX Lengkap**: Kompas atas (arah mata angin + indikator jimat & masjid), minimap berputar, indikator zona aman, pause/settings (`localStorage`), preset grafis (`Low`/`Medium`/`High`), dan rekor waktu terbaik.

## Menjalankan Secara Lokal
```bash
python3 -m http.server 8080
```
Buka `http://localhost:8080` di browser modern.

## Hasil Audit Teknis (Gemini 4 Neon)
Perbaikan utama dari versi 2D:
1. Loop game menggunakan clamped `dt` (`Math.min(rawDt, 0.05)`) — tidak bergantung refresh rate 60/120/144Hz.
2. Kolisi O(1) dengan *Spatial Hash Grid 2D* + *circle-vs-AABB sliding*, termasuk Masjid sebagai bangunan solid.
3. Turun motor memakai 8-direction safe-spot check + `[R]` unstuck agar tidak pernah *soft-lock*.
4. Semua 5 jimat dijamin bebas kolisi bangunan/pohon.
5. `AudioContext.resume()`, penghentian suara dinamis saat pause/end, reset state penuh saat `Main Lagi`, dan auto-pause saat tab tidak aktif (`visibilitychange`).
6. Tekstur prosedural `CanvasTexture` + `THREE.InstancedMesh` untuk performa ringan di desktop & mobile.
