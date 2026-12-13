import * as THREE from 'three';

function hash2d(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

export interface ProceduralTextureSet {
  terrainAlbedo: THREE.CanvasTexture;
  terrainRoughness: THREE.CanvasTexture;
  containerAlbedo: THREE.CanvasTexture;
  concreteAlbedo: THREE.CanvasTexture;
  helipadAlbedo: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  // 1. Terrain Albedo (tactical asphalt center + damp earth/moss speckles)
  const tCanvas = document.createElement('canvas');
  tCanvas.width = 512;
  tCanvas.height = 512;
  const tCtx = tCanvas.getContext('2d')!;
  tCtx.fillStyle = '#1c222b';
  tCtx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 6500; i++) {
    const x = hash2d(i, 1) * 512;
    const y = hash2d(i, 2) * 512;
    const sz = 1 + hash2d(i, 3) * 3.5;
    const v = 22 + Math.floor(hash2d(i, 4) * 26);
    const g = v + Math.floor(hash2d(i, 5) * 8);
    tCtx.fillStyle = `rgb(${v},${g},${v + 4})`;
    tCtx.fillRect(x, y, sz, sz);
  }
  // Subtle tactical concrete expansion joints
  tCtx.strokeStyle = 'rgba(10, 14, 20, 0.45)';
  tCtx.lineWidth = 2;
  for (let g = 0; g < 512; g += 128) {
    tCtx.beginPath();
    tCtx.moveTo(g, 0);
    tCtx.lineTo(g, 512);
    tCtx.stroke();
    tCtx.beginPath();
    tCtx.moveTo(0, g);
    tCtx.lineTo(512, g);
    tCtx.stroke();
  }
  const terrainAlbedo = new THREE.CanvasTexture(tCanvas);
  terrainAlbedo.colorSpace = THREE.SRGBColorSpace;
  terrainAlbedo.wrapS = THREE.RepeatWrapping;
  terrainAlbedo.wrapT = THREE.RepeatWrapping;
  terrainAlbedo.repeat.set(22, 22);
  terrainAlbedo.anisotropy = maxAnisotropy;

  // 2. Terrain Roughness Map (linear)
  const rCanvas = document.createElement('canvas');
  rCanvas.width = 256;
  rCanvas.height = 256;
  const rCtx = rCanvas.getContext('2d')!;
  rCtx.fillStyle = '#cfcfcf';
  rCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2000; i++) {
    const x = hash2d(i, 11) * 256;
    const y = hash2d(i, 12) * 256;
    const sz = 2 + hash2d(i, 13) * 8;
    const c = 155 + Math.floor(hash2d(i, 14) * 80);
    rCtx.fillStyle = `rgb(${c},${c},${c})`;
    rCtx.fillRect(x, y, sz, sz);
  }
  const terrainRoughness = new THREE.CanvasTexture(rCanvas);
  terrainRoughness.wrapS = THREE.RepeatWrapping;
  terrainRoughness.wrapT = THREE.RepeatWrapping;
  terrainRoughness.repeat.set(22, 22);

  // 3. Corrugated Shipping Container Texture
  const cCanvas = document.createElement('canvas');
  cCanvas.width = 256;
  cCanvas.height = 256;
  const cCtx = cCanvas.getContext('2d')!;
  cCtx.fillStyle = '#c8c8c8';
  cCtx.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 16) {
    cCtx.fillStyle = 'rgba(0,0,0,0.22)';
    cCtx.fillRect(x, 0, 6, 256);
    cCtx.fillStyle = 'rgba(255,255,255,0.14)';
    cCtx.fillRect(x + 6, 0, 4, 256);
  }
  // Weathering grime
  for (let i = 0; i < 500; i++) {
    const x = hash2d(i, 21) * 256;
    const y = hash2d(i, 22) * 256;
    cCtx.fillStyle = 'rgba(40,24,14,0.12)';
    cCtx.fillRect(x, y, 4, 14);
  }
  const containerAlbedo = new THREE.CanvasTexture(cCanvas);
  containerAlbedo.colorSpace = THREE.SRGBColorSpace;
  containerAlbedo.wrapS = THREE.RepeatWrapping;
  containerAlbedo.wrapT = THREE.RepeatWrapping;
  containerAlbedo.anisotropy = maxAnisotropy;

  // 4. Concrete Bunker Texture
  const bCanvas = document.createElement('canvas');
  bCanvas.width = 256;
  bCanvas.height = 256;
  const bCtx = bCanvas.getContext('2d')!;
  bCtx.fillStyle = '#647082';
  bCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2400; i++) {
    const x = hash2d(i, 31) * 256;
    const y = hash2d(i, 32) * 256;
    const v = 78 + Math.floor(hash2d(i, 33) * 45);
    bCtx.fillStyle = `rgb(${v},${v + 4},${v + 10})`;
    bCtx.fillRect(x, y, 3, 3);
  }
  // Caution hazard stripe along bottom
  bCtx.fillStyle = '#f59e0b';
  bCtx.fillRect(0, 224, 256, 32);
  bCtx.fillStyle = '#111827';
  for (let x = -32; x < 288; x += 32) {
    bCtx.beginPath();
    bCtx.moveTo(x, 224);
    bCtx.lineTo(x + 16, 224);
    bCtx.lineTo(x + 32, 256);
    bCtx.lineTo(x + 16, 256);
    bCtx.closePath();
    bCtx.fill();
  }
  const concreteAlbedo = new THREE.CanvasTexture(bCanvas);
  concreteAlbedo.colorSpace = THREE.SRGBColorSpace;
  concreteAlbedo.anisotropy = maxAnisotropy;

  // 5. Central Extraction Helipad Texture
  const hCanvas = document.createElement('canvas');
  hCanvas.width = 512;
  hCanvas.height = 512;
  const hCtx = hCanvas.getContext('2d')!;
  hCtx.fillStyle = '#1e2632';
  hCtx.fillRect(0, 0, 512, 512);
  hCtx.strokeStyle = '#f59e0b';
  hCtx.lineWidth = 14;
  hCtx.beginPath();
  hCtx.arc(256, 256, 220, 0, Math.PI * 2);
  hCtx.stroke();

  hCtx.setLineDash([28, 18]);
  hCtx.strokeStyle = 'rgba(245, 158, 11, 0.55)';
  hCtx.lineWidth = 6;
  hCtx.beginPath();
  hCtx.arc(256, 256, 175, 0, Math.PI * 2);
  hCtx.stroke();
  hCtx.setLineDash([]);

  // 'H' pad mark
  hCtx.fillStyle = '#e2e8f0';
  hCtx.fillRect(175, 145, 36, 222);
  hCtx.fillRect(301, 145, 36, 222);
  hCtx.fillRect(175, 238, 162, 36);
  const helipadAlbedo = new THREE.CanvasTexture(hCanvas);
  helipadAlbedo.colorSpace = THREE.SRGBColorSpace;
  helipadAlbedo.anisotropy = maxAnisotropy;

  // 6. Soft Radial Contact Shadow
  const sCanvas = document.createElement('canvas');
  sCanvas.width = 128;
  sCanvas.height = 128;
  const sCtx = sCanvas.getContext('2d')!;
  const grad = sCtx.createRadialGradient(64, 64, 4, 64, 64, 60);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.65)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.25)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  sCtx.fillStyle = grad;
  sCtx.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.CanvasTexture(sCanvas);

  return {
    terrainAlbedo,
    terrainRoughness,
    containerAlbedo,
    concreteAlbedo,
    helipadAlbedo,
    contactShadow,
    dispose: () => {
      terrainAlbedo.dispose();
      terrainRoughness.dispose();
      containerAlbedo.dispose();
      concreteAlbedo.dispose();
      helipadAlbedo.dispose();
      contactShadow.dispose();
    },
  };
}
