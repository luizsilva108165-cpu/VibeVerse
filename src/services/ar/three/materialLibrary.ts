import * as THREE from 'three';

export type ARMaterialId =
  | 'clearGlass'
  | 'opticalGlass'
  | 'tintedSunglass'
  | 'transparentAcetate'
  | 'blackAcetate'
  | 'tortoiseshellAcetate'
  | 'polishedGold'
  | 'brushedGold'
  | 'polishedSilver'
  | 'brushedTitanium'
  | 'chrome'
  | 'pearl'
  | 'crystal'
  | 'iceCrystal'
  | 'gemstoneRuby'
  | 'gemstoneSapphire'
  | 'silicone'
  | 'velvetBlack'
  | 'velvetPink'
  | 'softFurWhite'
  | 'softFurDark'
  | 'softFurFox'
  | 'softFurBear'
  | 'holographic'
  | 'rosePetal'
  | 'daisyPetal'
  | 'flowerCenter'
  | 'leafGreen'
  | 'darkHorn'
  | 'crimsonHorn'
  | 'elfSkin'
  | 'fairyWing'
  | 'butterflyWing'
  | 'haloGlow'
  | 'neonCyan'
  | 'neonMagenta'
  | 'capNavy'
  | 'beanieCharcoal'
  | 'headphoneLeather'
  | 'depthOccluder';

function createTortoiseshellTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#3B2314';
  ctx.fillRect(0, 0, 128, 128);
  const colors = ['#7C461F', '#A86428', '#221208', '#C47F34', '#4A2611'];
  for (let i = 0; i < 90; i++) {
    ctx.fillStyle = colors[i % colors.length];
    ctx.globalAlpha = 0.55;
    const x = ((Math.sin(i * 12.9898) * 43758.5453) % 1 + 1) % 1 * 128;
    const y = ((Math.cos(i * 78.233) * 12345.6789) % 1 + 1) % 1 * 128;
    const rx = 5 + (i % 9) * 1.4;
    const ry = 3 + (i % 7) * 1.2;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, (i * 0.7) % Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createBrushedRoughnessTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#404040';
  ctx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y++) {
    const shade = 44 + Math.floor(((Math.sin(y * 19.3) * 43758.5) % 1 + 1) % 1 * 56);
    ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
    ctx.fillRect(0, y, 128, 1);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export class ARMaterialLibrary {
  private cache = new Map<ARMaterialId, THREE.Material>();
  private textures: THREE.Texture[] = [];
  private isSoftwareGl: boolean;

  constructor(isSoftwareGl = false) {
    this.isSoftwareGl = isSoftwareGl;
  }

  public get(id: ARMaterialId): THREE.Material {
    const existing = this.cache.get(id);
    if (existing) return existing;
    const mat = this.create(id);
    this.cache.set(id, mat);
    return mat;
  }

  private create(id: ARMaterialId): THREE.Material {
    switch (id) {
      case 'clearGlass':
        return new THREE.MeshPhysicalMaterial({
          color: 0xeef6ff,
          metalness: 0.0,
          roughness: 0.04,
          transparent: true,
          opacity: this.isSoftwareGl ? 0.2 : 0.18,
          clearcoat: 1.0,
          clearcoatRoughness: 0.04,
          reflectivity: 1.0,
          ior: 1.52,
          depthWrite: false,
        });
      case 'opticalGlass':
        return new THREE.MeshPhysicalMaterial({
          color: 0xdff0ff,
          metalness: 0.05,
          roughness: 0.05,
          transparent: true,
          opacity: 0.22,
          clearcoat: 1.0,
          clearcoatRoughness: 0.03,
          iridescence: 0.35,
          iridescenceIOR: 1.4,
          depthWrite: false,
        });
      case 'tintedSunglass':
        return new THREE.MeshPhysicalMaterial({
          color: 0x10131a,
          metalness: 0.15,
          roughness: 0.06,
          transparent: true,
          opacity: 0.72,
          clearcoat: 1.0,
          clearcoatRoughness: 0.05,
          envMapIntensity: 1.5,
          depthWrite: false,
        });
      case 'transparentAcetate':
        return new THREE.MeshPhysicalMaterial({
          color: 0xf4f7fb,
          metalness: 0.0,
          roughness: 0.12,
          transparent: true,
          opacity: 0.56,
          clearcoat: 0.9,
          clearcoatRoughness: 0.1,
          ior: 1.49,
        });
      case 'blackAcetate':
        return new THREE.MeshPhysicalMaterial({
          color: 0x14161b,
          metalness: 0.06,
          roughness: 0.16,
          clearcoat: 1.0,
          clearcoatRoughness: 0.09,
        });
      case 'tortoiseshellAcetate': {
        const tex = createTortoiseshellTexture();
        if (tex) this.textures.push(tex);
        return new THREE.MeshPhysicalMaterial({
          color: 0xffffff,
          ...(tex ? { map: tex } : {}),
          metalness: 0.05,
          roughness: 0.22,
          clearcoat: 0.9,
          clearcoatRoughness: 0.12,
        });
      }
      case 'polishedGold':
        return new THREE.MeshPhysicalMaterial({
          color: 0xe6be68,
          metalness: 0.96,
          roughness: 0.14,
          clearcoat: 0.35,
          envMapIntensity: 1.35,
        });
      case 'brushedGold': {
        const rTex = createBrushedRoughnessTexture();
        if (rTex) this.textures.push(rTex);
        return new THREE.MeshPhysicalMaterial({
          color: 0xdcb45c,
          metalness: 0.94,
          roughness: 0.28,
          ...(rTex ? { roughnessMap: rTex } : {}),
          envMapIntensity: 1.25,
        });
      }
      case 'polishedSilver':
        return new THREE.MeshPhysicalMaterial({
          color: 0xd8dde4,
          metalness: 0.97,
          roughness: 0.12,
          envMapIntensity: 1.4,
        });
      case 'brushedTitanium': {
        const rTex = createBrushedRoughnessTexture();
        if (rTex) this.textures.push(rTex);
        return new THREE.MeshPhysicalMaterial({
          color: 0x9aa2ad,
          metalness: 0.92,
          roughness: 0.3,
          ...(rTex ? { roughnessMap: rTex } : {}),
          envMapIntensity: 1.25,
        });
      }
      case 'chrome':
        return new THREE.MeshPhysicalMaterial({
          color: 0xf2f5f8,
          metalness: 1.0,
          roughness: 0.05,
          envMapIntensity: 1.65,
        });
      case 'pearl':
        return new THREE.MeshPhysicalMaterial({
          color: 0xf8f3eb,
          metalness: 0.12,
          roughness: 0.18,
          clearcoat: 0.85,
          clearcoatRoughness: 0.14,
          iridescence: 0.65,
          iridescenceIOR: 1.35,
          sheen: 0.3,
          sheenColor: new THREE.Color(0xffeef8),
        });
      case 'crystal':
        return new THREE.MeshPhysicalMaterial({
          color: 0xe6f4ff,
          metalness: 0.15,
          roughness: 0.04,
          transparent: true,
          opacity: 0.78,
          clearcoat: 1.0,
          ior: 1.9,
          iridescence: 0.85,
          envMapIntensity: 1.6,
        });
      case 'iceCrystal':
        return new THREE.MeshPhysicalMaterial({
          color: 0xb8e6ff,
          metalness: 0.18,
          roughness: 0.08,
          transparent: true,
          opacity: 0.82,
          emissive: new THREE.Color(0x1e6091),
          emissiveIntensity: 0.25,
          clearcoat: 1.0,
          ior: 1.31,
          iridescence: 0.7,
        });
      case 'gemstoneRuby':
        return new THREE.MeshPhysicalMaterial({
          color: 0xc2185b,
          metalness: 0.15,
          roughness: 0.06,
          clearcoat: 1.0,
          emissive: new THREE.Color(0x520525),
          emissiveIntensity: 0.28,
        });
      case 'gemstoneSapphire':
        return new THREE.MeshPhysicalMaterial({
          color: 0x1e88e5,
          metalness: 0.2,
          roughness: 0.06,
          clearcoat: 1.0,
          emissive: new THREE.Color(0x0b2545),
          emissiveIntensity: 0.25,
        });
      case 'silicone':
        return new THREE.MeshStandardMaterial({
          color: 0x262930,
          metalness: 0.0,
          roughness: 0.72,
        });
      case 'velvetBlack':
        return new THREE.MeshPhysicalMaterial({
          color: 0x18181d,
          metalness: 0.0,
          roughness: 0.88,
          sheen: 0.9,
          sheenRoughness: 0.65,
          sheenColor: new THREE.Color(0x454a54),
        });
      case 'velvetPink':
        return new THREE.MeshPhysicalMaterial({
          color: 0xe69bb0,
          metalness: 0.0,
          roughness: 0.82,
          sheen: 0.85,
          sheenRoughness: 0.6,
          sheenColor: new THREE.Color(0xffd6e2),
        });
      case 'softFurWhite':
        return new THREE.MeshPhysicalMaterial({
          color: 0xf1ece6,
          metalness: 0.0,
          roughness: 0.9,
          sheen: 1.0,
          sheenRoughness: 0.75,
          sheenColor: new THREE.Color(0xffffff),
        });
      case 'softFurDark':
        return new THREE.MeshPhysicalMaterial({
          color: 0x26272c,
          metalness: 0.0,
          roughness: 0.88,
          sheen: 0.9,
          sheenRoughness: 0.7,
          sheenColor: new THREE.Color(0x525662),
        });
      case 'softFurFox':
        return new THREE.MeshPhysicalMaterial({
          color: 0xc9662d,
          metalness: 0.0,
          roughness: 0.86,
          sheen: 0.95,
          sheenRoughness: 0.72,
          sheenColor: new THREE.Color(0xf4aa70),
        });
      case 'softFurBear':
        return new THREE.MeshPhysicalMaterial({
          color: 0x6c4832,
          metalness: 0.0,
          roughness: 0.89,
          sheen: 0.9,
          sheenRoughness: 0.74,
          sheenColor: new THREE.Color(0xa67c5c),
        });
      case 'holographic':
        return new THREE.MeshPhysicalMaterial({
          color: 0x8ef2ff,
          metalness: 0.78,
          roughness: 0.1,
          transparent: true,
          opacity: 0.76,
          iridescence: 1.0,
          iridescenceIOR: 1.65,
          iridescenceThicknessMinimum: 150,
          iridescenceThicknessMaximum: 550,
          clearcoat: 1.0,
          emissive: new THREE.Color(0x3a2066),
          emissiveIntensity: 0.25,
          side: THREE.DoubleSide,
        });
      case 'rosePetal':
        return new THREE.MeshPhysicalMaterial({
          color: 0xd9486b,
          metalness: 0.0,
          roughness: 0.56,
          sheen: 0.75,
          sheenRoughness: 0.55,
          sheenColor: new THREE.Color(0xffb3c6),
          side: THREE.DoubleSide,
        });
      case 'daisyPetal':
        return new THREE.MeshPhysicalMaterial({
          color: 0xf9f7f2,
          metalness: 0.0,
          roughness: 0.52,
          sheen: 0.55,
          sheenColor: new THREE.Color(0xffffff),
          side: THREE.DoubleSide,
        });
      case 'flowerCenter':
        return new THREE.MeshStandardMaterial({
          color: 0xebb938,
          metalness: 0.02,
          roughness: 0.68,
        });
      case 'leafGreen':
        return new THREE.MeshStandardMaterial({
          color: 0x456b48,
          metalness: 0.0,
          roughness: 0.58,
          side: THREE.DoubleSide,
        });
      case 'darkHorn':
        return new THREE.MeshPhysicalMaterial({
          color: 0x2b2421,
          metalness: 0.12,
          roughness: 0.44,
          clearcoat: 0.45,
          clearcoatRoughness: 0.35,
        });
      case 'crimsonHorn':
        return new THREE.MeshPhysicalMaterial({
          color: 0x7d1424,
          metalness: 0.18,
          roughness: 0.24,
          clearcoat: 0.9,
          clearcoatRoughness: 0.14,
          emissive: new THREE.Color(0x32060d),
          emissiveIntensity: 0.22,
        });
      case 'elfSkin':
        return new THREE.MeshStandardMaterial({
          color: 0xe6bfa6,
          metalness: 0.0,
          roughness: 0.62,
        });
      case 'fairyWing':
        return new THREE.MeshPhysicalMaterial({
          color: 0xcbeeff,
          metalness: 0.15,
          roughness: 0.12,
          transparent: true,
          opacity: 0.54,
          iridescence: 1.0,
          iridescenceIOR: 1.45,
          emissive: new THREE.Color(0x523c7d),
          emissiveIntensity: 0.22,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
      case 'butterflyWing':
        return new THREE.MeshPhysicalMaterial({
          color: 0xdca3ff,
          metalness: 0.2,
          roughness: 0.18,
          transparent: true,
          opacity: 0.85,
          iridescence: 0.95,
          side: THREE.DoubleSide,
        });
      case 'haloGlow':
        return new THREE.MeshPhysicalMaterial({
          color: 0xfff3c4,
          metalness: 0.85,
          roughness: 0.14,
          emissive: new THREE.Color(0xffdfa0),
          emissiveIntensity: 0.72,
          clearcoat: 0.8,
        });
      case 'neonCyan':
        return new THREE.MeshStandardMaterial({
          color: 0x00f0ff,
          emissive: new THREE.Color(0x00d9ff),
          emissiveIntensity: 1.05,
          metalness: 0.2,
          roughness: 0.2,
        });
      case 'neonMagenta':
        return new THREE.MeshStandardMaterial({
          color: 0xff3ab8,
          emissive: new THREE.Color(0xff2da6),
          emissiveIntensity: 1.05,
          metalness: 0.2,
          roughness: 0.2,
        });
      case 'capNavy':
        return new THREE.MeshPhysicalMaterial({
          color: 0x1b2433,
          metalness: 0.0,
          roughness: 0.86,
          sheen: 0.55,
          sheenColor: new THREE.Color(0x41526e),
        });
      case 'beanieCharcoal':
        return new THREE.MeshPhysicalMaterial({
          color: 0x2c3038,
          metalness: 0.0,
          roughness: 0.94,
          sheen: 0.8,
          sheenRoughness: 0.8,
          sheenColor: new THREE.Color(0x6c727e),
        });
      case 'headphoneLeather':
        return new THREE.MeshPhysicalMaterial({
          color: 0x191b20,
          metalness: 0.08,
          roughness: 0.42,
          clearcoat: 0.4,
          clearcoatRoughness: 0.35,
        });
      case 'depthOccluder':
        return new THREE.MeshBasicMaterial({
          colorWrite: false,
          depthWrite: true,
        });
    }
  }

  public dispose(): void {
    this.cache.forEach((m) => m.dispose());
    this.cache.clear();
    this.textures.forEach((t) => t.dispose());
    this.textures = [];
  }
}
