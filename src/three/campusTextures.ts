import * as THREE from 'three';

export interface CampusTextureLibrary {
  lawnColor: THREE.CanvasTexture;
  lawnRoughness: THREE.CanvasTexture;
  pavingColor: THREE.CanvasTexture;
  pavingRoughness: THREE.CanvasTexture;
  asphaltColor: THREE.CanvasTexture;
  stoneColor: THREE.CanvasTexture;
  stoneRoughness: THREE.CanvasTexture;
  brickAccentColor: THREE.CanvasTexture;
  woodFloorColor: THREE.CanvasTexture;
  windowColor: THREE.CanvasTexture;
  solarColor: THREE.CanvasTexture;
  courtColor: THREE.CanvasTexture;
  footballPitchColor: THREE.CanvasTexture;
  bookshelfColor: THREE.CanvasTexture;
  compassDecal: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  clockDial: THREE.CanvasTexture;
  createPlaque: (title: string, subtitle?: string) => THREE.CanvasTexture;
  createChalkboard: (
    className: string,
    sectionName: string,
    teacherName: string,
    studentCount: number,
    attPct: number | null,
    lessonTopic: string
  ) => THREE.CanvasTexture;
  createPoster: (title: string, accent: string, lines: string[]) => THREE.CanvasTexture;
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

  // 1. Manicured Lawn (mowing stripes + fine grass grain)
  const [lawnC, lCtx] = makeCanvas(512, 512);
  lCtx.fillStyle = '#5a8a53';
  lCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 8; i += 1) {
    lCtx.fillStyle = i % 2 === 0 ? 'rgba(148, 198, 122, 0.14)' : 'rgba(46, 82, 44, 0.14)';
    lCtx.fillRect(i * 64, 0, 64, 512);
  }
  for (let i = 0; i < 2800; i += 1) {
    const x = (i * 73) % 512;
    const y = (i * 197 + Math.floor(i / 7) * 19) % 512;
    lCtx.fillStyle = i % 3 === 0 ? 'rgba(176, 214, 140, 0.18)' : 'rgba(38, 68, 36, 0.16)';
    lCtx.fillRect(x, y, 2, 5);
  }
  const lawnColor = configureTexture(lawnC, true, aniso, 22, 22);
  all.push(lawnColor);

  const [lawnRC, lrCtx] = makeCanvas(256, 256);
  lrCtx.fillStyle = '#e2e2e2';
  lrCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 8; i += 1) {
    lrCtx.fillStyle = i % 2 === 0 ? '#ededed' : '#cfcfcf';
    lrCtx.fillRect(i * 32, 0, 32, 256);
  }
  const lawnRoughness = configureTexture(lawnRC, false, aniso, 22, 22);
  all.push(lawnRoughness);

  // 2. Architectural Stone Courtyard Paving
  const [pavC, pCtx] = makeCanvas(512, 512);
  pCtx.fillStyle = '#d3dae2';
  pCtx.fillRect(0, 0, 512, 512);
  const tile = 64;
  for (let y = 0; y < 512; y += tile) {
    for (let x = 0; x < 512; x += tile) {
      const shade = 220 + (((x * 13 + y * 29) % 20) - 10);
      pCtx.fillStyle = `rgb(${shade}, ${shade + 2}, ${shade + 4})`;
      pCtx.fillRect(x + 2, y + 2, tile - 4, tile - 4);
      pCtx.strokeStyle = 'rgba(100, 116, 139, 0.22)';
      pCtx.lineWidth = 2;
      pCtx.strokeRect(x + 2, y + 2, tile - 4, tile - 4);
    }
  }
  const pavingColor = configureTexture(pavC, true, aniso, 7, 7);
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
  const pavingRoughness = configureTexture(pavRC, false, aniso, 7, 7);
  all.push(pavingRoughness);

  // 3. Two-Lane Asphalt Driveway
  const [aspC, aCtx] = makeCanvas(512, 256);
  aCtx.fillStyle = '#2d3748';
  aCtx.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 1800; i += 1) {
    const x = (i * 89) % 512;
    const y = (i * 47) % 256;
    aCtx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.055)' : 'rgba(0,0,0,0.14)';
    aCtx.fillRect(x, y, 2, 2);
  }
  aCtx.fillStyle = 'rgba(226, 232, 240, 0.58)';
  aCtx.fillRect(0, 14, 512, 4);
  aCtx.fillRect(0, 238, 512, 4);
  aCtx.fillStyle = 'rgba(251, 191, 36, 0.8)';
  for (let x = 16; x < 512; x += 64) {
    aCtx.fillRect(x, 125, 34, 6);
  }
  const asphaltColor = configureTexture(aspC, true, aniso, 7, 1);
  all.push(asphaltColor);

  // 4. Warm Limestone Facade
  const [stC, sCtx] = makeCanvas(256, 256);
  sCtx.fillStyle = '#f2eee6';
  sCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 32) {
    sCtx.fillStyle = y % 64 === 0 ? 'rgba(206, 198, 184, 0.22)' : 'rgba(255,255,255,0.22)';
    sCtx.fillRect(0, y, 256, 30);
    sCtx.fillStyle = 'rgba(130, 124, 114, 0.14)';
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

  // 5. Warm Architectural Terracotta / Brick Accent
  const [brC, bCtx] = makeCanvas(256, 256);
  bCtx.fillStyle = '#d9cab9';
  bCtx.fillRect(0, 0, 256, 256);
  const bh = 24;
  const bw = 56;
  for (let row = 0; row < 11; row += 1) {
    const offset = row % 2 === 0 ? 0 : bw / 2;
    for (let x = -bw; x < 280; x += bw) {
      const tone = (row * 17 + x * 7) % 3;
      bCtx.fillStyle = tone === 0 ? '#a9553c' : tone === 1 ? '#b86246' : '#964933';
      bCtx.fillRect(x + offset + 2, row * bh + 2, bw - 4, bh - 4);
    }
  }
  const brickAccentColor = configureTexture(brC, true, aniso, 2, 1.5);
  all.push(brickAccentColor);

  // 6. Warm Classroom Oak Plank Floor
  const [wfC, wfCtx] = makeCanvas(512, 512);
  wfCtx.fillStyle = '#c89b6e';
  wfCtx.fillRect(0, 0, 512, 512);
  for (let row = 0; row < 16; row += 1) {
    const y = row * 32;
    const shift = (row % 3) * 85;
    for (let x = -170; x < 680; x += 170) {
      const delta = ((row * 11 + x) % 24) - 12;
      wfCtx.fillStyle = `rgb(${198 + delta}, ${152 + Math.round(delta * 0.7)}, ${106 + Math.round(delta * 0.5)})`;
      wfCtx.fillRect(x + shift + 1, y + 1, 168, 30);
      wfCtx.strokeStyle = 'rgba(110, 72, 42, 0.25)';
      wfCtx.lineWidth = 1.5;
      wfCtx.strokeRect(x + shift + 1, y + 1, 168, 30);
    }
  }
  const woodFloorColor = configureTexture(wfC, true, aniso, 2, 2);
  all.push(woodFloorColor);

  // 7. Curtain Window Grid
  const [winC, wCtx] = makeCanvas(256, 256);
  const wGrad = wCtx.createLinearGradient(0, 0, 0, 256);
  wGrad.addColorStop(0, '#103554');
  wGrad.addColorStop(0.5, '#205b7e');
  wGrad.addColorStop(1, '#0c2236');
  wCtx.fillStyle = wGrad;
  wCtx.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 4; row += 1) {
    for (let col = 0; col < 4; col += 1) {
      const lit = (row * 5 + col * 3) % 3 === 0;
      const g = wCtx.createLinearGradient(col * 64 + 8, row * 64 + 8, col * 64 + 56, row * 64 + 56);
      if (lit) {
        g.addColorStop(0, 'rgba(254, 243, 199, 0.58)');
        g.addColorStop(1, 'rgba(251, 191, 36, 0.26)');
      } else {
        g.addColorStop(0, 'rgba(125, 211, 252, 0.4)');
        g.addColorStop(1, 'rgba(14, 116, 144, 0.18)');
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

  // 8. Solar Array Texture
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

  // 9. Multi-Sport Basketball Court
  const [crtC, crtCtx] = makeCanvas(512, 256);
  crtCtx.fillStyle = '#0f766e';
  crtCtx.fillRect(0, 0, 512, 256);
  crtCtx.fillStyle = '#c2613b';
  crtCtx.fillRect(28, 22, 456, 212);
  crtCtx.fillStyle = '#0d9488';
  crtCtx.fillRect(28, 86, 86, 84);
  crtCtx.fillRect(398, 86, 86, 84);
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

  // 10. Vibrant Mini Football Pitch Texture
  const [fpC, fpCtx] = makeCanvas(512, 320);
  fpCtx.fillStyle = '#3f8c4d';
  fpCtx.fillRect(0, 0, 512, 320);
  for (let i = 0; i < 10; i += 1) {
    fpCtx.fillStyle = i % 2 === 0 ? '#469755' : '#398146';
    fpCtx.fillRect(i * 51.2, 0, 51.2, 320);
  }
  fpCtx.strokeStyle = 'rgba(255,255,255,0.88)';
  fpCtx.lineWidth = 4;
  fpCtx.strokeRect(18, 18, 476, 284);
  fpCtx.beginPath();
  fpCtx.moveTo(256, 18);
  fpCtx.lineTo(256, 302);
  fpCtx.stroke();
  fpCtx.beginPath();
  fpCtx.arc(256, 160, 42, 0, Math.PI * 2);
  fpCtx.stroke();
  fpCtx.strokeRect(18, 92, 68, 136);
  fpCtx.strokeRect(426, 92, 68, 136);
  const footballPitchColor = configureTexture(fpC, true, aniso, 1, 1);
  all.push(footballPitchColor);

  // 11. Colorful Library Bookshelf Texture
  const [bkC, bkCtx] = makeCanvas(256, 256);
  bkCtx.fillStyle = '#4e342e';
  bkCtx.fillRect(0, 0, 256, 256);
  const bookPalette = ['#0d9488', '#e11d48', '#d97706', '#2563eb', '#16a34a', '#7c3aed', '#f59e0b', '#334155'];
  for (let shelf = 0; shelf < 4; shelf += 1) {
    const sy = shelf * 64 + 10;
    bkCtx.fillStyle = '#2d1c17';
    bkCtx.fillRect(8, sy, 240, 48);
    let bx = 12;
    let bi = shelf * 13;
    while (bx < 236) {
      const bw2 = 10 + (bi % 8);
      const bh2 = 34 + ((bi * 7) % 12);
      bkCtx.fillStyle = bookPalette[bi % bookPalette.length];
      bkCtx.fillRect(bx, sy + (46 - bh2), bw2, bh2);
      bkCtx.fillStyle = 'rgba(255,255,255,0.32)';
      bkCtx.fillRect(bx + 2, sy + (46 - bh2) + 5, bw2 - 4, 3);
      bx += bw2 + 2;
      bi += 1;
    }
    bkCtx.fillStyle = '#6d4c41';
    bkCtx.fillRect(0, shelf * 64 + 56, 256, 8);
  }
  const bookshelfColor = configureTexture(bkC, true, aniso, 2, 1);
  all.push(bookshelfColor);

  // 12. Courtyard Compass Inlay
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

  // 13. Soft Radial Contact Shadow
  const [shC, shCtx] = makeCanvas(256, 256);
  const rad = shCtx.createRadialGradient(128, 128, 16, 128, 128, 120);
  rad.addColorStop(0, 'rgba(9, 16, 30, 0.52)');
  rad.addColorStop(0.55, 'rgba(9, 16, 30, 0.2)');
  rad.addColorStop(1, 'rgba(9, 16, 30, 0)');
  shCtx.fillStyle = rad;
  shCtx.fillRect(0, 0, 256, 256);
  const contactShadow = configureTexture(shC, true, aniso, 1, 1);
  all.push(contactShadow);

  // 14. Clock Dial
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
    ctx.font = '700 38px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    const trimmed = title.length > 21 ? `${title.slice(0, 20)}…` : title;
    ctx.fillText(trimmed, 30, subtitle ? 48 : 64);
    if (subtitle) {
      ctx.fillStyle = '#99f6e4';
      ctx.font = '600 22px "Public Sans", system-ui, sans-serif';
      ctx.fillText(subtitle.slice(0, 34), 30, 92);
    }
    const tex = configureTexture(pc, true, aniso, 1, 1);
    all.push(tex);
    return tex;
  };

  const createChalkboard = (
    className: string,
    sectionName: string,
    teacherName: string,
    studentCount: number,
    attPct: number | null,
    lessonTopic: string
  ) => {
    const [cb, ctx] = makeCanvas(1024, 384);
    // Rich slate-green chalkboard with subtle chalk dust wash
    const grad = ctx.createLinearGradient(0, 0, 1024, 384);
    grad.addColorStop(0, '#17382c');
    grad.addColorStop(0.5, '#1d4435');
    grad.addColorStop(1, '#143127');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1024, 384);

    // Subtle chalk eraser smudge streaks
    ctx.fillStyle = 'rgba(255,255,255,0.035)';
    ctx.fillRect(140, 110, 420, 70);
    ctx.fillRect(600, 160, 300, 80);

    // Top rule bar
    ctx.strokeStyle = 'rgba(241, 245, 249, 0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(42, 76);
    ctx.lineTo(982, 76);
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 32px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(`${className} · Sec ${sectionName}`, 46, 52);

    ctx.fillStyle = '#99f6e4';
    ctx.font = '600 22px "Public Sans", system-ui, sans-serif';
    const meta = `${studentCount} Students  |  Att: ${attPct !== null ? `${attPct}%` : '—'}`;
    ctx.fillText(meta, 650, 52);

    // Lesson headline
    ctx.fillStyle = '#fef08a';
    ctx.font = '700 30px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(`Today's Lesson: ${lessonTopic}`, 46, 132);

    // Crisp handwritten-feel chalk bullets
    ctx.fillStyle = 'rgba(248, 250, 252, 0.92)';
    ctx.font = '500 24px "Public Sans", system-ui, sans-serif';
    if (lessonTopic.toLowerCase().includes('math')) {
      ctx.fillText('1. Quadratic Form:  ax² + bx + c = 0', 60, 192);
      ctx.fillText('2. Example:  2x² - 8x + 6 = 0  →  x = 1, 3', 60, 242);
      ctx.fillText('3. Practice Qs:  Exercise 4.2 (Q1 to Q4)', 60, 292);
    } else if (lessonTopic.toLowerCase().includes('science')) {
      ctx.fillText('1. Newton\'s Second Law:  F = m × a', 60, 192);
      ctx.fillText('2. Photosynthetic Equation:  6CO₂ + 6H₂O → C₆H₁₂O₆ + 6O₂', 60, 242);
      ctx.fillText('3. Lab Prep:  Safety Goggles & Observation Sheet', 60, 292);
    } else if (lessonTopic.toLowerCase().includes('english')) {
      ctx.fillText('1. Reading & Comprehension:  Theme & Tone Analysis', 60, 192);
      ctx.fillText('2. Active vs. Passive Voice Transformation', 60, 242);
      ctx.fillText('3. Creative Writing:  150-word Paragraph Prompt', 60, 292);
    } else {
      ctx.fillText('1. Key Timeline:  Foundations & Modern Context', 60, 192);
      ctx.fillText('2. Group Discussion:  Cause & Impact Mapping', 60, 242);
      ctx.fillText('3. Homework:  Summary Notes for Next Period', 60, 292);
    }

    // Small diagram box on right side
    ctx.strokeStyle = 'rgba(153, 246, 228, 0.72)';
    ctx.lineWidth = 3;
    ctx.strokeRect(720, 170, 246, 146);
    ctx.beginPath();
    ctx.moveTo(745, 292);
    ctx.lineTo(942, 292);
    ctx.moveTo(752, 298);
    ctx.lineTo(752, 188);
    ctx.stroke();
    ctx.strokeStyle = '#fde047';
    ctx.beginPath();
    ctx.moveTo(758, 282);
    ctx.quadraticCurveTo(845, 190, 932, 270);
    ctx.stroke();

    // Teacher signature
    ctx.fillStyle = 'rgba(226, 232, 240, 0.75)';
    ctx.font = '500 20px "Public Sans", system-ui, sans-serif';
    ctx.fillText(`Instructor: ${teacherName}`, 46, 352);

    const tex = configureTexture(cb, true, aniso, 1, 1);
    all.push(tex);
    return tex;
  };

  const createPoster = (title: string, accent: string, lines: string[]) => {
    const [p, ctx] = makeCanvas(256, 320);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, 256, 320);
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, 256, 62);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 24px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(title.slice(0, 16), 20, 40);
    ctx.fillStyle = '#334155';
    ctx.font = '600 18px "Public Sans", system-ui, sans-serif';
    lines.slice(0, 5).forEach((ln, i) => {
      ctx.fillText(ln.slice(0, 22), 20, 110 + i * 38);
    });
    const tex = configureTexture(p, true, aniso, 1, 1);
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
    brickAccentColor,
    woodFloorColor,
    windowColor,
    solarColor,
    courtColor,
    footballPitchColor,
    bookshelfColor,
    compassDecal,
    contactShadow,
    clockDial,
    createPlaque,
    createChalkboard,
    createPoster,
    dispose: () => {
      all.forEach((t) => t.dispose());
    },
  };
}
