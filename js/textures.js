// Procedural CanvasTexture generator — zero external assets, instant loading
import * as THREE from 'three';

function mkCanvas(size = 256) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return [c, c.getContext('2d')];
}

function finalizeTex(canvas, repeatX = 1, repeatY = 1, isColor = true) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createTextures() {
  // 1. Night kampung soil + patchy grass
  const [gc, gx] = mkCanvas(256);
  gx.fillStyle = '#1b2618';
  gx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 900; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const r = 2 + Math.random() * 9;
    gx.fillStyle = Math.random() < 0.45 ? 'rgba(18, 24, 15, 0.5)' : 'rgba(38, 52, 29, 0.35)';
    gx.beginPath();
    gx.arc(x, y, r, 0, Math.PI * 2);
    gx.fill();
  }
  for (let i = 0; i < 180; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    gx.fillStyle = 'rgba(54, 42, 28, 0.25)';
    gx.fillRect(x, y, 4 + Math.random() * 8, 2 + Math.random() * 4);
  }
  const grass = finalizeTex(gc, 36, 36);

  // 2. Cracked dark asphalt road
  const [ac, ax] = mkCanvas(256);
  ax.fillStyle = '#25272b';
  ax.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1800; i++) {
    const v = 26 + Math.floor(Math.random() * 34);
    ax.fillStyle = `rgba(${v},${v},${v + 2},0.45)`;
    ax.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  ax.strokeStyle = 'rgba(12,12,14,0.65)';
  ax.lineWidth = 1.5;
  for (let i = 0; i < 7; i++) {
    ax.beginPath();
    let cx = Math.random() * 256;
    let cy = Math.random() * 256;
    ax.moveTo(cx, cy);
    for (let s = 0; s < 5; s++) {
      cx += (Math.random() - 0.5) * 32;
      cy += (Math.random() - 0.5) * 32;
      ax.lineTo(cx, cy);
    }
    ax.stroke();
  }
  const asphalt = finalizeTex(ac, 1, 1);

  // 3. Weathered kampung plaster wall
  const [wc, wx] = mkCanvas(256);
  wx.fillStyle = '#736b5f';
  wx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 600; i++) {
    wx.fillStyle = Math.random() < 0.5 ? 'rgba(42,38,31,0.22)' : 'rgba(140,130,115,0.16)';
    wx.fillRect(Math.random() * 256, Math.random() * 256, 4 + Math.random() * 14, 4 + Math.random() * 18);
  }
  // damp base stain
  const stain = wx.createLinearGradient(0, 170, 0, 256);
  stain.addColorStop(0, 'rgba(20, 28, 18, 0)');
  stain.addColorStop(1, 'rgba(18, 26, 16, 0.72)');
  wx.fillStyle = stain;
  wx.fillRect(0, 170, 256, 86);
  const plaster = finalizeTex(wc, 1, 1);

  // 4. Woven bamboo / timber wall (rumah bilik)
  const [bc, bx] = mkCanvas(256);
  bx.fillStyle = '#4c3824';
  bx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 16) {
    bx.fillStyle = y % 32 === 0 ? '#5c4329' : '#43301f';
    bx.fillRect(0, y, 256, 14);
    bx.fillStyle = 'rgba(0,0,0,0.28)';
    bx.fillRect(0, y + 14, 256, 2);
  }
  for (let x = 0; x < 256; x += 24) {
    bx.fillStyle = 'rgba(255,215,165,0.06)';
    bx.fillRect(x, 0, 6, 256);
    bx.fillStyle = 'rgba(0,0,0,0.22)';
    bx.fillRect(x + 22, 0, 2, 256);
  }
  const bamboo = finalizeTex(bc, 2, 1);

  // 5. Clay tile roof (genteng merah tua)
  const [rc, rx] = mkCanvas(256);
  rx.fillStyle = '#4a2118';
  rx.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 12; row++) {
    const y = row * (256 / 12);
    for (let col = 0; col < 10; col++) {
      const x = col * (256 / 10) + (row % 2 ? 12 : 0);
      const tone = 62 + Math.floor(Math.random() * 26);
      rx.fillStyle = `rgb(${tone + 18}, ${Math.floor(tone * 0.48)}, ${Math.floor(tone * 0.34)})`;
      rx.fillRect(x, y, 23, 19);
      rx.fillStyle = 'rgba(0,0,0,0.38)';
      rx.fillRect(x, y + 18, 25, 3);
    }
  }
  const roof = finalizeTex(rc, 2, 2);

  // 6. Cemetery soil
  const [cc, cx] = mkCanvas(256);
  cx.fillStyle = '#201914';
  cx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 650; i++) {
    cx.fillStyle = Math.random() < 0.5 ? 'rgba(15,11,8,0.5)' : 'rgba(48,38,26,0.35)';
    cx.beginPath();
    cx.arc(Math.random() * 256, Math.random() * 256, 3 + Math.random() * 8, 0, Math.PI * 2);
    cx.fill();
  }
  const dirt = finalizeTex(cc, 6, 6);

  // 7. Mosque ceramic floor
  const [mc, mx] = mkCanvas(256);
  mx.fillStyle = '#d8d6c8';
  mx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 32) {
    for (let x = 0; x < 256; x += 32) {
      mx.fillStyle = ((x / 32 + y / 32) % 2 === 0) ? '#cfd8cf' : '#c0cbc0';
      mx.fillRect(x + 1, y + 1, 30, 30);
    }
  }
  const mosqueTile = finalizeTex(mc, 6, 6);

  // 8. Soft radial glow sprite
  const [sc, sx] = mkCanvas(128);
  const g = sx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.28, 'rgba(255,255,255,0.55)');
  g.addColorStop(0.65, 'rgba(255,255,255,0.12)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  sx.fillStyle = g;
  sx.fillRect(0, 0, 128, 128);
  const glow = finalizeTex(sc, 1, 1);

  return { grass, asphalt, plaster, bamboo, roof, dirt, mosqueTile, glow };
}
