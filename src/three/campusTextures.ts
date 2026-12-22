import * as THREE from 'three';

export interface CampusTextureLibrary {
  lawnColor: THREE.CanvasTexture;
  lawnRoughness: THREE.CanvasTexture;
  pavingColor: THREE.CanvasTexture;
  pavingRoughness: THREE.CanvasTexture;
  asphaltColor: THREE.CanvasTexture;
  stoneColor: THREE.CanvasTexture;
  stoneRoughness: THREE.CanvasTexture;
  windowColor: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  clockDial: THREE.CanvasTexture;
  createPlaque: (title: string, subtitle?: string) => THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function configureTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = anisotropy;
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  tex.needsUpdate = true;
  return tex;
}

export function createCampusTextures(maxAnisotropy: number): CampusTextureLibrary {
  const all: THREE.Texture[] = [];
  const aniso = Math.max(1, Math.min(8, maxAnisotropy));

  // 1. Manicured Lawn (color + subtle mowing stripes + roughness variation)
  const [lawnC, lCtx] = makeCanvas(512, 512);
  lCtx.fillStyle = '#5c8456';
  lCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 8; i += 1) {
    lCtx.fillStyle = i % 2 === 0 ? 'rgba(130, 175, 112, 0.14)' : 'rgba(54, 88, 52, 0.14)';
    lCtx.fillRect(i * 64, 0, 64, 512);
  }
  for (let i = 0; i < 2400; i += 1) {
    const x = (i * 73) % 512;
    const y = (i * 197 + Math.floor(i / 7) * 19) % 512;
    lCtx.fillStyle = i % 3 === 0 ? 'rgba(165, 200, 130, 0.16)' : 'rgba(42, 70, 38, 0.16)';
    lCtx.fillRect(x, y, 2, 5);
  }
  const lawnColor = configureTexture(lawnC, true, aniso, 16, 16);
  all.push(lawnColor);

  const [lawnRC, lrCtx] = makeCanvas(256, 256);
  lrCtx.fillStyle = '#dcdcdc';
  lrCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 8; i += 1) {
    lrCtx.fillStyle = i % 2 === 0 ? '#e8e8e8' : '#c8c8c8';
    lrCtx.fillRect(i * 32, 0, 32, 256);
  }
  const lawnRoughness = configureTexture(lawnRC, false, aniso, 16, 16);
  all.push(lawnRoughness);

  // 2. Architectural Stone Courtyard Paving
  const [pavC, pCtx] = makeCanvas(512, 512);
  pCtx.fillStyle = '#cbd2da';
  pCtx.fillRect(0, 0, 512, 512);
  const tile = 64;
  for (let y = 0; y < 512; y += tile) {
    for (let x = 0; x < 512; x += tile) {
      const shade = 216 + (((x * 13 + y * 29) % 24) - 12);
      pCtx.fillStyle = `rgb(${shade}, ${shade + 2}, ${shade + 6})`;
      pCtx.fillRect(x + 2, y + 2, tile - 4, tile - 4);
      pCtx.strokeStyle = 'rgba(100, 116, 139, 0.25)';
      pCtx.lineWidth = 2;
      pCtx.strokeRect(x + 2, y + 2, tile - 4, tile - 4);
    }
  }
  const pavingColor = configureTexture(pavC, true, aniso, 6, 6);
  all.push(pavingColor);

  const [pavRC, prCtx] = makeCanvas(256, 256);
  prCtx.fillStyle = '#c4c4c4';
  prCtx.fillRect(0, 0, 256, 256);
  prCtx.strokeStyle = '#f2f2f2';
  prCtx.lineWidth = 3;
  for (let y = 0; y < 256; y += 32) {
    for (let x = 0; x < 256; x += 32) {
      prCtx.strokeRect(x, y, 32, 32);
    }
  }
  const pavingRoughness = configureTexture(pavRC, false, aniso, 6, 6);
  all.push(pavingRoughness);

  // 3. Asphalt Driveway
  const [aspC, aCtx] = makeCanvas(512, 256);
  aCtx.fillStyle = '#334155';
  aCtx.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 1600; i += 1) {
    const x = (i * 89) % 512;
    const y = (i * 47) % 256;
    aCtx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.12)';
    aCtx.fillRect(x, y, 2, 2);
  }
  aCtx.fillStyle = 'rgba(226, 232, 240, 0.65)';
  for (let x = 16; x < 512; x += 64) {
    aCtx.fillRect(x, 125, 34, 6);
  }
  const asphaltColor = configureTexture(aspC, true, aniso, 4, 1);
  all.push(asphaltColor);

  // 4. Limestone / Architectural Facade
  const [stC, sCtx] = makeCanvas(256, 256);
  sCtx.fillStyle = '#ece9e2';
  sCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 32) {
    sCtx.fillStyle = y % 64 === 0 ? 'rgba(200, 195, 185, 0.25)' : 'rgba(255,255,255,0.18)';
    sCtx.fillRect(0, y, 256, 30);
    sCtx.fillStyle = 'rgba(130, 126, 118, 0.16)';
    sCtx.fillRect(0, y + 30, 256, 2);
  }
  const stoneColor = configureTexture(stC, true, aniso, 2, 2);
  all.push(stoneColor);

  const [stRC, srCtx] = makeCanvas(256, 256);
  srCtx.fillStyle = '#cfcfcf';
  srCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 32) {
    srCtx.fillStyle = '#e5e5e5';
    srCtx.fillRect(0, y + 30, 256, 2);
  }
  const stoneRoughness = configureTexture(stRC, false, aniso, 2, 2);
  all.push(stoneRoughness);

  // 5. Recessed Curtain Window Grid
  const [winC, wCtx] = makeCanvas(256, 256);
  const wGrad = wCtx.createLinearGradient(0, 0, 0, 256);
  wGrad.addColorStop(0, '#0f2940');
  wGrad.addColorStop(0.5, '#19455f');
  wGrad.addColorStop(1, '#0b1c2e');
  wCtx.fillStyle = wGrad;
  wCtx.fillRect(0, 0, 256, 256);
  // Subtle interior warm glow rectangles
  for (let row = 0; row < 4; row += 1) {
    for (let col = 0; col < 4; col += 1) {
      const lit = (row * 5 + col * 3) % 3 === 0;
      wCtx.fillStyle = lit ? 'rgba(253, 230, 168, 0.36)' : 'rgba(56, 189, 248, 0.18)';
      wCtx.fillRect(col * 64 + 8, row * 64 + 8, 48, 48);
    }
  }
  // Mullions
  wCtx.strokeStyle = '#0b1220';
  wCtx.lineWidth = 6;
  for (let i = 0; i <= 4; i += 1) {
    wCtx.beginPath();
    wCtx.moveTo(i * 64, 0);
    wCtx.lineTo(i * 64, 256);
    wCtx.stroke();
    wCtx.beginPath();
    wCtx.moveTo(0, i * 64);
    wCtx.lineTo(256, i * 64);
    wCtx.stroke();
  }
  const windowColor = configureTexture(winC, true, aniso, 1, 1);
  all.push(windowColor);

  // 6. Soft Radial Contact Shadow Texture
  const [shC, shCtx] = makeCanvas(256, 256);
  const rad = shCtx.createRadialGradient(128, 128, 14, 128, 128, 120);
  rad.addColorStop(0, 'rgba(9, 16, 30, 0.58)');
  rad.addColorStop(0.55, 'rgba(9, 16, 30, 0.24)');
  rad.addColorStop(1, 'rgba(9, 16, 30, 0)');
  shCtx.fillStyle = rad;
  shCtx.fillRect(0, 0, 256, 256);
  const contactShadow = configureTexture(shC, true, aniso, 1, 1);
  all.push(contactShadow);

  // 7. Clock Turret Dial
  const [clkC, cCtx] = makeCanvas(256, 256);
  cCtx.fillStyle = '#0b1220';
  cCtx.fillRect(0, 0, 256, 256);
  cCtx.beginPath();
  cCtx.arc(128, 128, 114, 0, Math.PI * 2);
  cCtx.fillStyle = '#f8fafc';
  cCtx.fill();
  cCtx.lineWidth = 10;
  cCtx.strokeStyle = '#0d9488';
  cCtx.stroke();
  for (let h = 0; h < 12; h += 1) {
    const ang = (h / 12) * Math.PI * 2 - Math.PI / 2;
    cCtx.strokeStyle = '#0f172a';
    cCtx.lineWidth = h % 3 === 0 ? 7 : 3;
    cCtx.beginPath();
    cCtx.moveTo(128 + Math.cos(ang) * 78, 128 + Math.sin(ang) * 78);
    cCtx.lineTo(128 + Math.cos(ang) * 98, 128 + Math.sin(ang) * 98);
    cCtx.stroke();
  }
  cCtx.strokeStyle = '#0f172a';
  cCtx.lineWidth = 8;
  cCtx.lineCap = 'round';
  cCtx.beginPath();
  cCtx.moveTo(128, 128);
  cCtx.lineTo(128, 66);
  cCtx.stroke();
  cCtx.strokeStyle = '#0f766e';
  cCtx.lineWidth = 6;
  cCtx.beginPath();
  cCtx.moveTo(128, 128);
  cCtx.lineTo(176, 128);
  cCtx.stroke();
  cCtx.beginPath();
  cCtx.arc(128, 128, 9, 0, Math.PI * 2);
  cCtx.fillStyle = '#0d9488';
  cCtx.fill();
  const clockDial = configureTexture(clkC, true, aniso, 1, 1);
  all.push(clockDial);

  const createPlaque = (title: string, subtitle?: string) => {
    const [pc, ctx] = makeCanvas(512, 128);
    ctx.fillStyle = '#0b1220';
    ctx.fillRect(0, 0, 512, 128);
    ctx.fillStyle = '#0d9488';
    ctx.fillRect(0, 0, 14, 128);
    ctx.strokeStyle = 'rgba(45, 212, 191, 0.45)';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, 504, 120);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 40px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    const trimmed = title.length > 20 ? `${title.slice(0, 19)}…` : title;
    ctx.fillText(trimmed, 34, subtitle ? 50 : 64);
    if (subtitle) {
      ctx.fillStyle = '#99f6e4';
      ctx.font = '600 22px "Public Sans", system-ui, sans-serif';
      ctx.fillText(subtitle.slice(0, 32), 34, 92);
    }
    const tex = configureTexture(pc, true, aniso, 1, 1);
    all.push(tex);
    return tex;
  };

  return {
    lawnColor,
    lawnRoughness,
    pavingColor,
    pavingRoughness,
    asphaltColor,
    stoneColor,
    stoneRoughness,
    windowColor,
    contactShadow,
    clockDial,
    createPlaque,
    dispose: () => {
      all.forEach((t) => t.dispose());
    },
  };
}
