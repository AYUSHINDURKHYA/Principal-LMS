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
  solarColor: THREE.CanvasTexture;
  courtColor: THREE.CanvasTexture;
  compassDecal: THREE.CanvasTexture;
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

  // 1. Manicured Lawn (subtle mowing stripes + fine grass grain)
  const [lawnC, lCtx] = makeCanvas(512, 512);
  lCtx.fillStyle = '#5a8754';
  lCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 8; i += 1) {
    lCtx.fillStyle = i % 2 === 0 ? 'rgba(138, 184, 118, 0.14)' : 'rgba(50, 86, 48, 0.14)';
    lCtx.fillRect(i * 64, 0, 64, 512);
  }
  for (let i = 0; i < 2800; i += 1) {
    const x = (i * 73) % 512;
    const y = (i * 197 + Math.floor(i / 7) * 19) % 512;
    lCtx.fillStyle = i % 3 === 0 ? 'rgba(170, 206, 134, 0.18)' : 'rgba(38, 68, 36, 0.16)';
    lCtx.fillRect(x, y, 2, 5);
  }
  const lawnColor = configureTexture(lawnC, true, aniso, 18, 18);
  all.push(lawnColor);

  const [lawnRC, lrCtx] = makeCanvas(256, 256);
  lrCtx.fillStyle = '#e2e2e2';
  lrCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 8; i += 1) {
    lrCtx.fillStyle = i % 2 === 0 ? '#ededed' : '#cfcfcf';
    lrCtx.fillRect(i * 32, 0, 32, 256);
  }
  const lawnRoughness = configureTexture(lawnRC, false, aniso, 18, 18);
  all.push(lawnRoughness);

  // 2. Architectural Stone Courtyard Paving
  const [pavC, pCtx] = makeCanvas(512, 512);
  pCtx.fillStyle = '#cfd6de';
  pCtx.fillRect(0, 0, 512, 512);
  const tile = 64;
  for (let y = 0; y < 512; y += tile) {
    for (let x = 0; x < 512; x += tile) {
      const shade = 216 + (((x * 13 + y * 29) % 22) - 11);
      pCtx.fillStyle = `rgb(${shade}, ${shade + 2}, ${shade + 5})`;
      pCtx.fillRect(x + 2, y + 2, tile - 4, tile - 4);
      pCtx.strokeStyle = 'rgba(100, 116, 139, 0.24)';
      pCtx.lineWidth = 2;
      pCtx.strokeRect(x + 2, y + 2, tile - 4, tile - 4);
    }
  }
  const pavingColor = configureTexture(pavC, true, aniso, 6, 6);
  all.push(pavingColor);

  const [pavRC, prCtx] = makeCanvas(256, 256);
  prCtx.fillStyle = '#c8c8c8';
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

  // 3. Two-Lane Asphalt Driveway with Shoulder & Center Dashes
  const [aspC, aCtx] = makeCanvas(512, 256);
  aCtx.fillStyle = '#2d3748';
  aCtx.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 1800; i += 1) {
    const x = (i * 89) % 512;
    const y = (i * 47) % 256;
    aCtx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.055)' : 'rgba(0,0,0,0.14)';
    aCtx.fillRect(x, y, 2, 2);
  }
  // Crisp edge lines
  aCtx.fillStyle = 'rgba(226, 232, 240, 0.55)';
  aCtx.fillRect(0, 14, 512, 4);
  aCtx.fillRect(0, 238, 512, 4);
  // Center dashed line
  aCtx.fillStyle = 'rgba(251, 191, 36, 0.78)';
  for (let x = 16; x < 512; x += 64) {
    aCtx.fillRect(x, 125, 34, 6);
  }
  const asphaltColor = configureTexture(aspC, true, aniso, 5, 1);
  all.push(asphaltColor);

  // 4. Warm Limestone Facade
  const [stC, sCtx] = makeCanvas(256, 256);
  sCtx.fillStyle = '#f0ece3';
  sCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 32) {
    sCtx.fillStyle = y % 64 === 0 ? 'rgba(204, 198, 186, 0.24)' : 'rgba(255,255,255,0.22)';
    sCtx.fillRect(0, y, 256, 30);
    sCtx.fillStyle = 'rgba(130, 124, 114, 0.16)';
    sCtx.fillRect(0, y + 30, 256, 2);
  }
  const stoneColor = configureTexture(stC, true, aniso, 2, 2);
  all.push(stoneColor);

  const [stRC, srCtx] = makeCanvas(256, 256);
  srCtx.fillStyle = '#d4d4d4';
  srCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 32) {
    srCtx.fillStyle = '#e9e9e9';
    srCtx.fillRect(0, y + 30, 256, 2);
  }
  const stoneRoughness = configureTexture(stRC, false, aniso, 2, 2);
  all.push(stoneRoughness);

  // 5. Recessed Curtain Window Grid with subtle sky reflections & warm rooms
  const [winC, wCtx] = makeCanvas(256, 256);
  const wGrad = wCtx.createLinearGradient(0, 0, 0, 256);
  wGrad.addColorStop(0, '#0f2d47');
  wGrad.addColorStop(0.5, '#1b4b69');
  wGrad.addColorStop(1, '#0b1e31');
  wCtx.fillStyle = wGrad;
  wCtx.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 4; row += 1) {
    for (let col = 0; col < 4; col += 1) {
      const lit = (row * 5 + col * 3) % 3 === 0;
      const g = wCtx.createLinearGradient(col * 64 + 8, row * 64 + 8, col * 64 + 56, row * 64 + 56);
      if (lit) {
        g.addColorStop(0, 'rgba(254, 240, 199, 0.48)');
        g.addColorStop(1, 'rgba(251, 191, 36, 0.2)');
      } else {
        g.addColorStop(0, 'rgba(125, 211, 252, 0.34)');
        g.addColorStop(1, 'rgba(14, 116, 144, 0.16)');
      }
      wCtx.fillStyle = g;
      wCtx.fillRect(col * 64 + 8, row * 64 + 8, 48, 48);
    }
  }
  wCtx.strokeStyle = '#0c1524';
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

  // 6. Rooftop Solar Panel Array Texture
  const [solC, solCtx] = makeCanvas(256, 128);
  solCtx.fillStyle = '#0b1e3b';
  solCtx.fillRect(0, 0, 256, 128);
  for (let r = 0; r < 4; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      solCtx.fillStyle = (r + c) % 2 === 0 ? '#112c56' : '#0f254a';
      solCtx.fillRect(c * 32 + 2, r * 32 + 2, 28, 28);
    }
  }
  solCtx.strokeStyle = 'rgba(186, 230, 253, 0.35)';
  solCtx.lineWidth = 1.5;
  for (let c = 0; c <= 8; c += 1) {
    solCtx.beginPath();
    solCtx.moveTo(c * 32, 0);
    solCtx.lineTo(c * 32, 128);
    solCtx.stroke();
  }
  for (let r = 0; r <= 4; r += 1) {
    solCtx.beginPath();
    solCtx.moveTo(0, r * 32);
    solCtx.lineTo(256, r * 32);
    solCtx.stroke();
  }
  const solarColor = configureTexture(solC, true, aniso, 1, 1);
  all.push(solarColor);

  // 7. Multi-Sport Basketball Court Texture
  const [crtC, crtCtx] = makeCanvas(512, 256);
  crtCtx.fillStyle = '#0f766e';
  crtCtx.fillRect(0, 0, 512, 256);
  crtCtx.fillStyle = '#c2613b';
  crtCtx.fillRect(28, 22, 456, 212);
  // Keys
  crtCtx.fillStyle = '#0d9488';
  crtCtx.fillRect(28, 86, 86, 84);
  crtCtx.fillRect(398, 86, 86, 84);
  // Lines
  crtCtx.strokeStyle = '#f8fafc';
  crtCtx.lineWidth = 4;
  crtCtx.strokeRect(28, 22, 456, 212);
  crtCtx.beginPath();
  crtCtx.moveTo(256, 22);
  crtCtx.lineTo(256, 234);
  crtCtx.stroke();
  crtCtx.beginPath();
  crtCtx.arc(256, 128, 34, 0, Math.PI * 2);
  crtCtx.stroke();
  crtCtx.beginPath();
  crtCtx.arc(114, 128, 34, -Math.PI / 2, Math.PI / 2);
  crtCtx.stroke();
  crtCtx.beginPath();
  crtCtx.arc(398, 128, 34, Math.PI / 2, -Math.PI / 2);
  crtCtx.stroke();
  const courtColor = configureTexture(crtC, true, aniso, 1, 1);
  all.push(courtColor);

  // 8. Courtyard Plaza Inlay Compass Ring
  const [cmpC, cmpCtx] = makeCanvas(512, 512);
  cmpCtx.clearRect(0, 0, 512, 512);
  cmpCtx.strokeStyle = 'rgba(15, 118, 110, 0.55)';
  cmpCtx.lineWidth = 10;
  cmpCtx.beginPath();
  cmpCtx.arc(256, 256, 230, 0, Math.PI * 2);
  cmpCtx.stroke();
  cmpCtx.strokeStyle = 'rgba(248, 250, 252, 0.45)';
  cmpCtx.lineWidth = 4;
  cmpCtx.beginPath();
  cmpCtx.arc(256, 256, 200, 0, Math.PI * 2);
  cmpCtx.stroke();
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2;
    cmpCtx.strokeStyle = i % 2 === 0 ? 'rgba(15, 118, 110, 0.5)' : 'rgba(100, 116, 139, 0.28)';
    cmpCtx.lineWidth = i % 2 === 0 ? 6 : 3;
    cmpCtx.beginPath();
    cmpCtx.moveTo(256 + Math.cos(a) * 110, 256 + Math.sin(a) * 110);
    cmpCtx.lineTo(256 + Math.cos(a) * 230, 256 + Math.sin(a) * 230);
    cmpCtx.stroke();
  }
  const compassDecal = configureTexture(cmpC, true, aniso, 1, 1);
  all.push(compassDecal);

  // 9. Soft Radial Contact Shadow Texture
  const [shC, shCtx] = makeCanvas(256, 256);
  const rad = shCtx.createRadialGradient(128, 128, 16, 128, 128, 120);
  rad.addColorStop(0, 'rgba(9, 16, 30, 0.56)');
  rad.addColorStop(0.55, 'rgba(9, 16, 30, 0.22)');
  rad.addColorStop(1, 'rgba(9, 16, 30, 0)');
  shCtx.fillStyle = rad;
  shCtx.fillRect(0, 0, 256, 256);
  const contactShadow = configureTexture(shC, true, aniso, 1, 1);
  all.push(contactShadow);

  // 10. Clock Turret Dial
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
    ctx.fillStyle = '#14b8a6';
    ctx.fillRect(0, 0, 14, 128);
    ctx.strokeStyle = 'rgba(45, 212, 191, 0.52)';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, 504, 120);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 40px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    const trimmed = title.length > 20 ? `${title.slice(0, 19)}…` : title;
    ctx.fillText(trimmed, 32, subtitle ? 48 : 64);
    if (subtitle) {
      ctx.fillStyle = '#99f6e4';
      ctx.font = '600 22px "Public Sans", system-ui, sans-serif';
      ctx.fillText(subtitle.slice(0, 32), 32, 92);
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
    solarColor,
    courtColor,
    compassDecal,
    contactShadow,
    clockDial,
    createPlaque,
    dispose: () => {
      all.forEach((t) => t.dispose());
    },
  };
}
