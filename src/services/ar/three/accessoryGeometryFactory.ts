import * as THREE from 'three';
import { ARMaterialLibrary } from './materialLibrary';

export type ThreeDModelId =
  // Eyewear (10)
  | 'classic-black-acetate'
  | 'crystal-transparent'
  | 'thin-gold-wire'
  | 'silver-rimless'
  | 'tortoiseshell-cat-eye'
  | 'titanium-aviator'
  | 'round-vintage'
  | 'oversized-fashion'
  | 'chrome-futuristic'
  | 'holographic-cyber-visor'
  // Headwear (10)
  | 'realistic-rose-crown'
  | 'daisy-flower-crown'
  | 'pearl-headband'
  | 'crystal-royal-tiara'
  | 'gold-laurel-crown'
  | 'premium-black-headband'
  | 'realistic-bunny-ears'
  | 'realistic-cat-ears'
  | 'realistic-fox-ears'
  | 'realistic-bear-ears'
  // Fantasy / Animal (10)
  | 'deer-antlers'
  | 'dragon-horns'
  | 'fantasy-elf-ears'
  | 'realistic-angel-halo'
  | 'devil-horns'
  | 'fairy-wing-headpiece'
  | 'butterfly-headpiece'
  | 'crystal-ice-crown'
  | 'moon-goddess-crown'
  | 'celestial-star-crown'
  // Jewelry / Headgear (10)
  | 'gold-hoop-earrings'
  | 'silver-hoop-earrings'
  | 'pearl-drop-earrings'
  | 'crystal-earrings'
  | 'nose-ring'
  | 'septum-ring'
  | 'holographic-face-jewelry'
  | 'luxury-3d-headphones'
  | 'fashion-baseball-cap'
  | 'premium-3d-beanie';

export const ALL_3D_MODEL_IDS: readonly ThreeDModelId[] = [
  'classic-black-acetate',
  'crystal-transparent',
  'thin-gold-wire',
  'silver-rimless',
  'tortoiseshell-cat-eye',
  'titanium-aviator',
  'round-vintage',
  'oversized-fashion',
  'chrome-futuristic',
  'holographic-cyber-visor',
  'realistic-rose-crown',
  'daisy-flower-crown',
  'pearl-headband',
  'crystal-royal-tiara',
  'gold-laurel-crown',
  'premium-black-headband',
  'realistic-bunny-ears',
  'realistic-cat-ears',
  'realistic-fox-ears',
  'realistic-bear-ears',
  'deer-antlers',
  'dragon-horns',
  'fantasy-elf-ears',
  'realistic-angel-halo',
  'devil-horns',
  'fairy-wing-headpiece',
  'butterfly-headpiece',
  'crystal-ice-crown',
  'moon-goddess-crown',
  'celestial-star-crown',
  'gold-hoop-earrings',
  'silver-hoop-earrings',
  'pearl-drop-earrings',
  'crystal-earrings',
  'nose-ring',
  'septum-ring',
  'holographic-face-jewelry',
  'luxury-3d-headphones',
  'fashion-baseball-cap',
  'premium-3d-beanie',
] as const;

export interface BuiltAccessory {
  group: THREE.Group;
  occluder: THREE.Mesh;
  /** Optional subtle animation callback driven by scene elapsed seconds */
  animate?: (t: number) => void;
  /** Primary material descriptor used for automated validation */
  materialSignature: {
    hasMetal: boolean;
    hasGlass: boolean;
    hasOcclusion: boolean;
    hasTempleArms: boolean;
    partCount: number;
  };
}

function buildHeadOccluder(mats: ARMaterialLibrary): THREE.Mesh {
  // Ellipsoidal cranial occluder placed slightly behind the glasses front plane
  // so left/right temple arms naturally disappear behind the sides of the head.
  const geo = new THREE.SphereGeometry(1, 24, 18);
  const mesh = new THREE.Mesh(geo, mats.get('depthOccluder'));
  mesh.scale.set(0.98, 1.32, 0.92);
  mesh.position.set(0, 0.02, -0.78);
  mesh.renderOrder = -10;
  mesh.name = 'head-depth-occluder';
  return mesh;
}

function createRoundedLensShape(
  w: number,
  h: number,
  r: number,
  catEyeLift = 0,
  aviatorDrop = 0
): THREE.Shape {
  const s = new THREE.Shape();
  const hw = w / 2;
  const hh = h / 2;
  s.moveTo(-hw + r, hh + catEyeLift * 0.25);
  s.lineTo(hw - r, hh + catEyeLift);
  s.quadraticCurveTo(hw, hh + catEyeLift, hw, hh - r + catEyeLift * 0.4);
  s.lineTo(hw, -hh + r + aviatorDrop * 0.15);
  s.quadraticCurveTo(hw, -hh, hw - r - aviatorDrop * 0.18, -hh - aviatorDrop);
  s.lineTo(-hw + r, -hh - aviatorDrop * 0.35);
  s.quadraticCurveTo(-hw, -hh, -hw, -hh + r);
  s.lineTo(-hw, hh - r);
  s.quadraticCurveTo(-hw, hh, -hw + r, hh + catEyeLift * 0.25);
  return s;
}

function addTempleArm(
  group: THREE.Group,
  side: -1 | 1,
  startX: number,
  startY: number,
  startZ: number,
  mat: THREE.Material,
  thickness = 0.045,
  hingeMat?: THREE.Material
) {
  // Hinge barrel
  const hinge = new THREE.Mesh(
    new THREE.CylinderGeometry(thickness * 0.72, thickness * 0.72, thickness * 1.6, 10),
    hingeMat ?? mat
  );
  hinge.position.set(startX, startY, startZ - 0.02);
  hinge.rotation.z = Math.PI / 2;
  group.add(hinge);

  // Curved temple arm tapering over ear
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(startX, startY, startZ - 0.02),
    new THREE.Vector3(startX + side * 0.08, startY - 0.01, startZ - 0.55),
    new THREE.Vector3(startX + side * 0.09, startY - 0.03, startZ - 1.12),
    new THREE.Vector3(startX + side * 0.07, startY - 0.18, startZ - 1.42),
  ]);
  const armGeo = new THREE.TubeGeometry(curve, 16, thickness * 0.58, 8, false);
  const arm = new THREE.Mesh(armGeo, mat);
  group.add(arm);
}

function buildEyewearFrame(
  mats: ARMaterialLibrary,
  opts: {
    frameMatId: Parameters<ARMaterialLibrary['get']>[0];
    lensMatId: Parameters<ARMaterialLibrary['get']>[0];
    hingeMatId?: Parameters<ARMaterialLibrary['get']>[0];
    lensW: number;
    lensH: number;
    lensR: number;
    gap: number;
    rimThickness: number;
    rimDepth: number;
    round?: boolean;
    catEyeLift?: number;
    aviatorDrop?: number;
    rimless?: boolean;
    doubleBridge?: boolean;
    visorMode?: boolean;
    armThickness?: number;
  }
): { group: THREE.Group; hasTempleArms: boolean; hasGlass: boolean; hasMetal: boolean } {
  const group = new THREE.Group();
  const frameMat = mats.get(opts.frameMatId);
  const lensMat = mats.get(opts.lensMatId);
  const hingeMat = opts.hingeMatId ? mats.get(opts.hingeMatId) : frameMat;
  const frontZ = 0.28;
  const xOffset = opts.gap / 2 + opts.lensW / 2;

  if (opts.visorMode) {
    // Curved panoramic futuristic visor wrapping around face
    const geo = new THREE.CylinderGeometry(
      1.18,
      1.14,
      0.56,
      36,
      1,
      true,
      -Math.PI * 0.36,
      Math.PI * 0.72
    );
    const visor = new THREE.Mesh(geo, lensMat);
    visor.position.set(0, 0.03, -0.78);
    visor.rotation.y = Math.PI;
    group.add(visor);

    // Top sculpted brow bar
    const browGeo = new THREE.TorusGeometry(1.16, 0.045, 10, 32, Math.PI * 0.74);
    const brow = new THREE.Mesh(browGeo, frameMat);
    brow.position.set(0, 0.31, -0.78);
    brow.rotation.x = Math.PI / 2;
    brow.rotation.z = -Math.PI * 0.87;
    group.add(brow);

    // Bottom edge trim
    const bot = new THREE.Mesh(
      new THREE.TorusGeometry(1.13, 0.025, 8, 32, Math.PI * 0.7),
      frameMat
    );
    bot.position.set(0, -0.25, -0.78);
    bot.rotation.x = Math.PI / 2;
    bot.rotation.z = -Math.PI * 0.85;
    group.add(bot);

    addTempleArm(group, -1, -1.03, 0.14, -0.18, frameMat, 0.055, hingeMat);
    addTempleArm(group, 1, 1.03, 0.14, -0.18, frameMat, 0.055, hingeMat);
    return {
      group,
      hasTempleArms: true,
      hasGlass: true,
      hasMetal: opts.frameMatId.includes('chrome') || opts.frameMatId.includes('Gold') || opts.frameMatId.includes('Silver'),
    };
  }

  for (const side of [-1, 1] as const) {
    const cx = side * xOffset;
    if (opts.round) {
      const r = opts.lensW / 2;
      const lens = new THREE.Mesh(new THREE.CircleGeometry(r * 0.96, 28), lensMat);
      lens.position.set(cx, 0, frontZ);
      group.add(lens);

      if (!opts.rimless) {
        const rim = new THREE.Mesh(
          new THREE.TorusGeometry(r, opts.rimThickness, 10, 32),
          frameMat
        );
        rim.position.set(cx, 0, frontZ);
        group.add(rim);
      } else {
        const rimLine = new THREE.Mesh(
          new THREE.TorusGeometry(r, 0.011, 8, 32),
          frameMat
        );
        rimLine.position.set(cx, 0, frontZ);
        group.add(rimLine);
      }
    } else {
      const shape = createRoundedLensShape(
        opts.lensW,
        opts.lensH,
        opts.lensR,
        side * (opts.catEyeLift ?? 0) * side,
        opts.aviatorDrop ?? 0
      );
      if (side === -1 && opts.catEyeLift) {
        // Mirror cat-eye wing for viewer's left side
        const mirrored = new THREE.Shape();
        const pts = shape.getPoints(20);
        pts.forEach((p, idx) => {
          if (idx === 0) mirrored.moveTo(-p.x, p.y);
          else mirrored.lineTo(-p.x, p.y);
        });
        const lensGeo = new THREE.ShapeGeometry(mirrored);
        const lens = new THREE.Mesh(lensGeo, lensMat);
        lens.position.set(cx, 0, frontZ);
        group.add(lens);

        if (!opts.rimless) {
          const outer = createRoundedLensShape(
            opts.lensW + opts.rimThickness * 2.1,
            opts.lensH + opts.rimThickness * 2.1,
            opts.lensR + opts.rimThickness * 0.5,
            opts.catEyeLift,
            opts.aviatorDrop ?? 0
          );
          const mOuter = new THREE.Shape();
          outer.getPoints(24).forEach((p, i) => {
            if (i === 0) mOuter.moveTo(-p.x, p.y);
            else mOuter.lineTo(-p.x, p.y);
          });
          const hole = new THREE.Path();
          mirrored.getPoints(24).forEach((p, i) => {
            if (i === 0) hole.moveTo(p.x, p.y);
            else hole.lineTo(p.x, p.y);
          });
          mOuter.holes.push(hole);
          const rimGeo = new THREE.ExtrudeGeometry(mOuter, {
            depth: opts.rimDepth,
            bevelEnabled: true,
            bevelThickness: 0.015,
            bevelSize: 0.012,
            bevelSegments: 2,
          });
          const rim = new THREE.Mesh(rimGeo, frameMat);
          rim.position.set(cx, 0, frontZ - opts.rimDepth * 0.5);
          group.add(rim);
        }
      } else {
        const lensGeo = new THREE.ShapeGeometry(shape);
        const lens = new THREE.Mesh(lensGeo, lensMat);
        lens.position.set(cx, 0, frontZ);
        group.add(lens);

        if (!opts.rimless) {
          const outer = createRoundedLensShape(
            opts.lensW + opts.rimThickness * 2.1,
            opts.lensH + opts.rimThickness * 2.1,
            opts.lensR + opts.rimThickness * 0.5,
            opts.catEyeLift ?? 0,
            opts.aviatorDrop ?? 0
          );
          const hole = new THREE.Path();
          shape.getPoints(24).forEach((p, i) => {
            if (i === 0) hole.moveTo(p.x, p.y);
            else hole.lineTo(p.x, p.y);
          });
          outer.holes.push(hole);
          const rimGeo = new THREE.ExtrudeGeometry(outer, {
            depth: opts.rimDepth,
            bevelEnabled: true,
            bevelThickness: 0.015,
            bevelSize: 0.012,
            bevelSegments: 2,
          });
          const rim = new THREE.Mesh(rimGeo, frameMat);
          rim.position.set(cx, 0, frontZ - opts.rimDepth * 0.5);
          group.add(rim);
        }
      }
    }

    // Subtle specular nose pad on inner side of bridge
    const pad = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.018, 0.055, 4, 8),
      mats.get('silicone')
    );
    pad.position.set(side * (opts.gap * 0.5 + 0.025), -0.08, frontZ - 0.09);
    pad.rotation.z = side * 0.35;
    group.add(pad);

    // Temple arms connected via metallic hinge barrels
    const hingeX = side * (xOffset + opts.lensW * 0.52 + (opts.rimless ? 0.01 : opts.rimThickness * 0.7));
    addTempleArm(
      group,
      side,
      hingeX,
      opts.lensH * 0.16,
      frontZ,
      frameMat,
      opts.armThickness ?? Math.max(0.022, opts.rimThickness * 0.65),
      hingeMat
    );
  }

  // Sculpted nose bridge
  const bridgeCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-opts.gap * 0.56, 0.07, frontZ),
    new THREE.Vector3(0, 0.115, frontZ + 0.045),
    new THREE.Vector3(opts.gap * 0.56, 0.07, frontZ),
  ]);
  const bridge = new THREE.Mesh(
    new THREE.TubeGeometry(bridgeCurve, 12, Math.max(0.014, opts.rimThickness * 0.52), 8, false),
    opts.rimless ? hingeMat : frameMat
  );
  group.add(bridge);

  if (opts.doubleBridge) {
    const topBridge = new THREE.Mesh(
      new THREE.CylinderGeometry(0.016, 0.016, opts.gap + opts.lensW * 0.45, 8),
      frameMat
    );
    topBridge.rotation.z = Math.PI / 2;
    topBridge.position.set(0, opts.lensH * 0.46, frontZ + 0.015);
    group.add(topBridge);
  }

  const isMetal =
    opts.frameMatId.includes('Gold') ||
    opts.frameMatId.includes('Silver') ||
    opts.frameMatId.includes('Titanium') ||
    opts.frameMatId === 'chrome';

  return { group, hasTempleArms: true, hasGlass: true, hasMetal: isMetal };
}

function buildHeadbandBase(
  mats: ARMaterialLibrary,
  matId: Parameters<ARMaterialLibrary['get']>[0],
  radius = 1.06,
  tube = 0.055
): THREE.Mesh {
  const geo = new THREE.TorusGeometry(radius, tube, 12, 38, Math.PI * 1.08);
  const band = new THREE.Mesh(geo, mats.get(matId));
  band.position.set(0, 0.24, -0.45);
  band.rotation.z = -Math.PI * 0.04;
  band.rotation.x = -0.32;
  return band;
}

function buildRoseMesh(mats: ARMaterialLibrary, scale = 1): THREE.Group {
  const g = new THREE.Group();
  const petalMat = mats.get('rosePetal');
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.08 * scale, 10, 10), petalMat);
  g.add(core);
  for (let ring = 0; ring < 2; ring++) {
    const count = ring === 0 ? 5 : 7;
    const rad = (ring === 0 ? 0.085 : 0.145) * scale;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + ring * 0.45;
      const petal = new THREE.Mesh(
        new THREE.SphereGeometry(0.085 * scale, 10, 8),
        petalMat
      );
      petal.scale.set(1.05, 0.42, 0.72);
      petal.position.set(Math.cos(a) * rad, Math.sin(a) * rad * 0.25 + 0.02 * scale, Math.sin(a) * rad);
      petal.rotation.set(0.4 + ring * 0.3, -a, 0.2);
      g.add(petal);
    }
  }
  const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.065 * scale, 0.18 * scale, 6), mats.get('leafGreen'));
  leaf.position.set(0.18 * scale, -0.02 * scale, 0);
  leaf.rotation.z = -Math.PI * 0.42;
  g.add(leaf);
  return g;
}

function buildDaisyMesh(mats: ARMaterialLibrary, scale = 1): THREE.Group {
  const g = new THREE.Group();
  const center = new THREE.Mesh(
    new THREE.SphereGeometry(0.065 * scale, 10, 8),
    mats.get('flowerCenter')
  );
  center.scale.set(1, 0.55, 1);
  g.add(center);
  const pMat = mats.get('daisyPetal');
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const p = new THREE.Mesh(new THREE.SphereGeometry(0.052 * scale, 8, 6), pMat);
    p.scale.set(0.55, 0.22, 1.55);
    p.position.set(Math.cos(a) * 0.12 * scale, 0, Math.sin(a) * 0.12 * scale);
    p.rotation.y = -a + Math.PI / 2;
    g.add(p);
  }
  return g;
}

function buildAnimalEar(
  mats: ARMaterialLibrary,
  outerMatId: Parameters<ARMaterialLibrary['get']>[0],
  innerMatId: Parameters<ARMaterialLibrary['get']>[0],
  opts: { height: number; width: number; rounded?: boolean; tilt?: number }
): THREE.Group {
  const g = new THREE.Group();
  const outerMat = mats.get(outerMatId);
  const innerMat = mats.get(innerMatId);
  if (opts.rounded) {
    const outer = new THREE.Mesh(new THREE.SphereGeometry(opts.width, 16, 14), outerMat);
    outer.scale.set(1, opts.height / opts.width, 0.45);
    g.add(outer);
    const inner = new THREE.Mesh(new THREE.SphereGeometry(opts.width * 0.62, 12, 10), innerMat);
    inner.scale.set(1, (opts.height / opts.width) * 0.85, 0.35);
    inner.position.set(0, -0.02, opts.width * 0.34);
    g.add(inner);
  } else {
    const outer = new THREE.Mesh(
      new THREE.ConeGeometry(opts.width, opts.height, 14),
      outerMat
    );
    outer.scale.set(1, 1, 0.48);
    g.add(outer);
    const inner = new THREE.Mesh(
      new THREE.ConeGeometry(opts.width * 0.6, opts.height * 0.72, 12),
      innerMat
    );
    inner.scale.set(1, 1, 0.32);
    inner.position.set(0, -opts.height * 0.08, opts.width * 0.25);
    g.add(inner);
  }
  if (opts.tilt) g.rotation.z = opts.tilt;
  return g;
}

function buildHoopEarring(
  mats: ARMaterialLibrary,
  matId: Parameters<ARMaterialLibrary['get']>[0],
  radius: number,
  tube: number
): THREE.Group {
  const g = new THREE.Group();
  const hoop = new THREE.Mesh(new THREE.TorusGeometry(radius, tube, 10, 28), mats.get(matId));
  hoop.rotation.y = Math.PI / 2;
  g.add(hoop);
  const clasp = new THREE.Mesh(new THREE.SphereGeometry(tube * 1.45, 8, 8), mats.get(matId));
  clasp.position.set(0, radius, 0);
  g.add(clasp);
  return g;
}

function buildStarMesh(mats: ARMaterialLibrary, matId: Parameters<ARMaterialLibrary['get']>[0], r: number): THREE.Mesh {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? r : r * 0.44;
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    if (i === 0) s.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
    else s.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
  }
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth: r * 0.22, bevelEnabled: true, bevelThickness: r * 0.06, bevelSize: r * 0.04, bevelSegments: 1 });
  geo.center();
  return new THREE.Mesh(geo, mats.get(matId));
}

export function buildThreeDAccessory(
  modelId: ThreeDModelId,
  mats: ARMaterialLibrary
): BuiltAccessory {
  const occluder = buildHeadOccluder(mats);
  const group = new THREE.Group();
  group.name = `ar-3d-${modelId}`;
  let hasMetal = false;
  let hasGlass = false;
  let hasTempleArms = false;
  let animate: ((t: number) => void) | undefined;

  switch (modelId) {
    // ===== EYEWEAR (10) =====
    case 'classic-black-acetate': {
      const res = buildEyewearFrame(mats, {
        frameMatId: 'blackAcetate',
        lensMatId: 'clearGlass',
        hingeMatId: 'polishedSilver',
        lensW: 0.72,
        lensH: 0.56,
        lensR: 0.14,
        gap: 0.22,
        rimThickness: 0.055,
        rimDepth: 0.075,
      });
      group.add(res.group);
      hasGlass = res.hasGlass;
      hasTempleArms = res.hasTempleArms;
      hasMetal = true; // hinges
      break;
    }
    case 'crystal-transparent': {
      const res = buildEyewearFrame(mats, {
        frameMatId: 'transparentAcetate',
        lensMatId: 'opticalGlass',
        hingeMatId: 'polishedSilver',
        lensW: 0.74,
        lensH: 0.58,
        lensR: 0.16,
        gap: 0.21,
        rimThickness: 0.058,
        rimDepth: 0.08,
      });
      group.add(res.group);
      hasGlass = true;
      hasTempleArms = true;
      hasMetal = true;
      break;
    }
    case 'thin-gold-wire': {
      const res = buildEyewearFrame(mats, {
        frameMatId: 'polishedGold',
        lensMatId: 'opticalGlass',
        lensW: 0.72,
        lensH: 0.58,
        lensR: 0.18,
        gap: 0.22,
        rimThickness: 0.022,
        rimDepth: 0.032,
        armThickness: 0.02,
      });
      group.add(res.group);
      hasGlass = true;
      hasTempleArms = true;
      hasMetal = true;
      break;
    }
    case 'silver-rimless': {
      const res = buildEyewearFrame(mats, {
        frameMatId: 'polishedSilver',
        lensMatId: 'clearGlass',
        hingeMatId: 'polishedSilver',
        lensW: 0.7,
        lensH: 0.48,
        lensR: 0.14,
        gap: 0.23,
        rimThickness: 0.012,
        rimDepth: 0.02,
        rimless: true,
        armThickness: 0.018,
      });
      group.add(res.group);
      hasGlass = true;
      hasTempleArms = true;
      hasMetal = true;
      break;
    }
    case 'tortoiseshell-cat-eye': {
      const res = buildEyewearFrame(mats, {
        frameMatId: 'tortoiseshellAcetate',
        lensMatId: 'tintedSunglass',
        hingeMatId: 'polishedGold',
        lensW: 0.76,
        lensH: 0.54,
        lensR: 0.15,
        gap: 0.2,
        rimThickness: 0.056,
        rimDepth: 0.072,
        catEyeLift: 0.14,
      });
      group.add(res.group);
      hasGlass = true;
      hasTempleArms = true;
      hasMetal = true;
      break;
    }
    case 'titanium-aviator': {
      const res = buildEyewearFrame(mats, {
        frameMatId: 'brushedTitanium',
        lensMatId: 'tintedSunglass',
        lensW: 0.78,
        lensH: 0.64,
        lensR: 0.24,
        gap: 0.18,
        rimThickness: 0.026,
        rimDepth: 0.036,
        aviatorDrop: 0.08,
        doubleBridge: true,
      });
      group.add(res.group);
      hasGlass = true;
      hasTempleArms = true;
      hasMetal = true;
      break;
    }
    case 'round-vintage': {
      const res = buildEyewearFrame(mats, {
        frameMatId: 'brushedGold',
        lensMatId: 'clearGlass',
        lensW: 0.68,
        lensH: 0.68,
        lensR: 0.34,
        gap: 0.24,
        rimThickness: 0.032,
        rimDepth: 0.04,
        round: true,
      });
      group.add(res.group);
      hasGlass = true;
      hasTempleArms = true;
      hasMetal = true;
      break;
    }
    case 'oversized-fashion': {
      const res = buildEyewearFrame(mats, {
        frameMatId: 'blackAcetate',
        lensMatId: 'tintedSunglass',
        hingeMatId: 'polishedGold',
        lensW: 0.9,
        lensH: 0.72,
        lensR: 0.2,
        gap: 0.16,
        rimThickness: 0.068,
        rimDepth: 0.085,
      });
      group.add(res.group);
      hasGlass = true;
      hasTempleArms = true;
      hasMetal = true;
      break;
    }
    case 'chrome-futuristic': {
      const res = buildEyewearFrame(mats, {
        frameMatId: 'chrome',
        lensMatId: 'tintedSunglass',
        lensW: 1.5,
        lensH: 0.45,
        lensR: 0.1,
        gap: 0.1,
        rimThickness: 0.04,
        rimDepth: 0.05,
        visorMode: true,
      });
      group.add(res.group);
      hasGlass = true;
      hasTempleArms = true;
      hasMetal = true;
      break;
    }
    case 'holographic-cyber-visor': {
      const res = buildEyewearFrame(mats, {
        frameMatId: 'neonCyan',
        lensMatId: 'holographic',
        hingeMatId: 'chrome',
        lensW: 1.5,
        lensH: 0.5,
        lensR: 0.1,
        gap: 0.1,
        rimThickness: 0.04,
        rimDepth: 0.05,
        visorMode: true,
      });
      group.add(res.group);
      hasGlass = true;
      hasTempleArms = true;
      hasMetal = true;
      animate = (t) => {
        res.group.position.y = Math.sin(t * 2.2) * 0.008;
      };
      break;
    }

    // ===== HEADWEAR (10) =====
    case 'realistic-rose-crown': {
      group.add(buildHeadbandBase(mats, 'leafGreen', 1.05, 0.032));
      for (let i = -3; i <= 3; i++) {
        const a = i * 0.34;
        const rose = buildRoseMesh(mats, i === 0 ? 1.15 : 0.92 - Math.abs(i) * 0.06);
        rose.position.set(Math.sin(a) * 1.04, 0.72 + Math.cos(a) * 0.34, Math.cos(a) * 0.45 - 0.18);
        rose.lookAt(Math.sin(a) * 2.4, 0.95, Math.cos(a) * 2.0);
        group.add(rose);
      }
      break;
    }
    case 'daisy-flower-crown': {
      group.add(buildHeadbandBase(mats, 'leafGreen', 1.04, 0.026));
      for (let i = -4; i <= 4; i++) {
        const a = i * 0.28;
        const d = buildDaisyMesh(mats, i % 2 === 0 ? 1.05 : 0.85);
        d.position.set(Math.sin(a) * 1.04, 0.76 + Math.cos(a) * 0.3, Math.cos(a) * 0.45 - 0.2);
        d.rotation.set(0.45, a, 0);
        group.add(d);
      }
      break;
    }
    case 'pearl-headband': {
      group.add(buildHeadbandBase(mats, 'polishedGold', 1.05, 0.022));
      hasMetal = true;
      for (let i = -6; i <= 6; i++) {
        const a = i * 0.2;
        const sz = 0.088 - Math.abs(i) * 0.005;
        const pearl = new THREE.Mesh(new THREE.SphereGeometry(sz, 16, 14), mats.get('pearl'));
        pearl.position.set(Math.sin(a) * 1.07, 0.52 + Math.cos(a) * 0.72, Math.cos(a) * 0.16 - 0.34);
        group.add(pearl);
      }
      break;
    }
    case 'crystal-royal-tiara': {
      hasMetal = true;
      hasGlass = true;
      const band = buildHeadbandBase(mats, 'polishedSilver', 1.03, 0.03);
      band.position.y = 0.36;
      group.add(band);
      for (let i = -3; i <= 3; i++) {
        const h = 0.48 - Math.abs(i) * 0.085;
        const spike = new THREE.Mesh(new THREE.OctahedronGeometry(0.08 + (i === 0 ? 0.05 : 0), 0), mats.get('crystal'));
        spike.scale.set(0.75, h * 3.1, 0.5);
        const a = i * 0.26;
        spike.position.set(Math.sin(a) * 0.94, 0.95 + Math.cos(a) * 0.18 + h * 0.15, Math.cos(a) * 0.42 - 0.16);
        spike.rotation.z = -a * 0.4;
        group.add(spike);
      }
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), mats.get('gemstoneSapphire'));
      gem.scale.set(0.85, 1.25, 0.6);
      gem.position.set(0, 1.02, 0.32);
      group.add(gem);
      break;
    }
    case 'gold-laurel-crown': {
      hasMetal = true;
      const band = buildHeadbandBase(mats, 'polishedGold', 1.06, 0.024);
      group.add(band);
      for (const side of [-1, 1] as const) {
        for (let i = 0; i < 7; i++) {
          const a = (i * 0.22 + 0.16) * side;
          const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), mats.get('polishedGold'));
          leaf.scale.set(0.45, 0.16, 1.25);
          leaf.position.set(Math.sin(a) * 1.08, 0.72 + Math.cos(a) * 0.32, Math.cos(a) * 0.38 - 0.2);
          leaf.rotation.set(0.35, -a + side * 0.55, side * 0.35);
          group.add(leaf);
        }
      }
      break;
    }
    case 'premium-black-headband': {
      const band = buildHeadbandBase(mats, 'velvetBlack', 1.08, 0.12);
      band.scale.set(1, 1, 0.72);
      group.add(band);
      const clasp = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 0.06), mats.get('polishedGold'));
      clasp.position.set(0, 1.28, -0.05);
      group.add(clasp);
      hasMetal = true;
      break;
    }
    case 'realistic-bunny-ears': {
      group.add(buildHeadbandBase(mats, 'velvetPink', 1.05, 0.04));
      for (const side of [-1, 1] as const) {
        const ear = buildAnimalEar(mats, 'softFurWhite', 'velvetPink', {
          height: 1.48,
          width: 0.25,
          rounded: true,
          tilt: side * -0.18,
        });
        ear.position.set(side * 0.48, 1.56, -0.15);
        group.add(ear);
      }
      break;
    }
    case 'realistic-cat-ears': {
      group.add(buildHeadbandBase(mats, 'velvetBlack', 1.04, 0.036));
      for (const side of [-1, 1] as const) {
        const ear = buildAnimalEar(mats, 'softFurDark', 'velvetPink', {
          height: 0.76,
          width: 0.32,
          tilt: side * -0.24,
        });
        ear.position.set(side * 0.66, 1.24, -0.16);
        group.add(ear);
      }
      break;
    }
    case 'realistic-fox-ears': {
      group.add(buildHeadbandBase(mats, 'softFurDark', 1.04, 0.032));
      for (const side of [-1, 1] as const) {
        const ear = buildAnimalEar(mats, 'softFurFox', 'softFurWhite', {
          height: 0.94,
          width: 0.36,
          tilt: side * -0.32,
        });
        ear.position.set(side * 0.74, 1.28, -0.16);
        group.add(ear);
      }
      break;
    }
    case 'realistic-bear-ears': {
      group.add(buildHeadbandBase(mats, 'softFurBear', 1.04, 0.042));
      for (const side of [-1, 1] as const) {
        const ear = buildAnimalEar(mats, 'softFurBear', 'velvetPink', {
          height: 0.44,
          width: 0.34,
          rounded: true,
          tilt: side * -0.12,
        });
        ear.position.set(side * 0.76, 1.18, -0.16);
        group.add(ear);
      }
      break;
    }

    // ===== FANTASY / ANIMAL (10) =====
    case 'deer-antlers': {
      for (const side of [-1, 1] as const) {
        const mainCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(side * 0.46, 0.96, -0.22),
          new THREE.Vector3(side * 0.78, 1.48, -0.32),
          new THREE.Vector3(side * 1.16, 1.98, -0.28),
          new THREE.Vector3(side * 1.04, 2.38, -0.12),
        ]);
        group.add(new THREE.Mesh(new THREE.TubeGeometry(mainCurve, 18, 0.055, 8, false), mats.get('darkHorn')));
        const branch1 = new THREE.CatmullRomCurve3([
          new THREE.Vector3(side * 0.75, 1.42, -0.3),
          new THREE.Vector3(side * 0.48, 1.82, -0.05),
        ]);
        group.add(new THREE.Mesh(new THREE.TubeGeometry(branch1, 10, 0.036, 7, false), mats.get('darkHorn')));
        const branch2 = new THREE.CatmullRomCurve3([
          new THREE.Vector3(side * 1.06, 1.82, -0.28),
          new THREE.Vector3(side * 1.46, 2.04, -0.08),
        ]);
        group.add(new THREE.Mesh(new THREE.TubeGeometry(branch2, 10, 0.032, 7, false), mats.get('darkHorn')));
      }
      break;
    }
    case 'dragon-horns': {
      for (const side of [-1, 1] as const) {
        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(side * 0.56, 0.92, -0.1),
          new THREE.Vector3(side * 0.88, 1.28, -0.34),
          new THREE.Vector3(side * 1.02, 1.72, -0.58),
          new THREE.Vector3(side * 0.84, 2.02, -0.78),
        ]);
        group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 20, 0.095, 10, false), mats.get('darkHorn')));
        for (let i = 0; i < 4; i++) {
          const p = curve.getPoint(0.2 + i * 0.2);
          const ring = new THREE.Mesh(
            new THREE.TorusGeometry(0.105 - i * 0.012, 0.02, 6, 12),
            mats.get('brushedGold')
          );
          ring.position.copy(p);
          ring.rotation.x = 0.8;
          group.add(ring);
        }
      }
      hasMetal = true;
      break;
    }
    case 'fantasy-elf-ears': {
      for (const side of [-1, 1] as const) {
        const ear = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.92, 12), mats.get('elfSkin'));
        ear.scale.set(0.65, 1, 0.35);
        ear.position.set(side * 1.26, 0.04, -0.74);
        ear.rotation.z = side * -1.24;
        ear.rotation.y = side * -0.22;
        group.add(ear);
        const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.02, 8, 16), mats.get('polishedGold'));
        cuff.position.set(side * 1.38, 0.14, -0.7);
        cuff.rotation.y = Math.PI / 2;
        group.add(cuff);
      }
      hasMetal = true;
      break;
    }
    case 'realistic-angel-halo': {
      hasMetal = true;
      const halo = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.055, 16, 48), mats.get('haloGlow'));
      halo.position.set(0, 1.56, -0.28);
      halo.rotation.x = Math.PI / 2 + 0.1;
      group.add(halo);
      animate = (t) => {
        halo.position.y = 1.56 + Math.sin(t * 2.0) * 0.045;
      };
      break;
    }
    case 'devil-horns': {
      for (const side of [-1, 1] as const) {
        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(side * 0.5, 0.96, 0.06),
          new THREE.Vector3(side * 0.64, 1.34, 0.1),
          new THREE.Vector3(side * 0.56, 1.62, -0.02),
        ]);
        const horn = new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.095, 12, false), mats.get('crimsonHorn'));
        group.add(horn);
        const tip = new THREE.Mesh(new THREE.ConeGeometry(0.088, 0.24, 12), mats.get('crimsonHorn'));
        tip.position.set(side * 0.55, 1.7, -0.05);
        tip.rotation.z = side * 0.2;
        group.add(tip);
      }
      break;
    }
    case 'fairy-wing-headpiece': {
      hasGlass = true;
      group.add(buildHeadbandBase(mats, 'polishedGold', 1.04, 0.02));
      const wings: THREE.Mesh[] = [];
      for (const side of [-1, 1] as const) {
        const wingShape = new THREE.Shape();
        wingShape.moveTo(0, 0);
        wingShape.bezierCurveTo(side * 0.4, 0.65, side * 1.15, 0.58, side * 0.95, 0.08);
        wingShape.bezierCurveTo(side * 0.68, -0.22, side * 0.2, -0.1, 0, 0);
        const wing = new THREE.Mesh(new THREE.ShapeGeometry(wingShape, 18), mats.get('fairyWing'));
        wing.position.set(side * 0.85, 0.45, -0.45);
        wing.rotation.y = side * -0.42;
        group.add(wing);
        wings.push(wing);
      }
      animate = (t) => {
        const flap = Math.sin(t * 3.8) * 0.12;
        wings[0].rotation.y = 0.42 + flap;
        wings[1].rotation.y = -0.42 - flap;
      };
      hasMetal = true;
      break;
    }
    case 'butterfly-headpiece': {
      group.add(buildHeadbandBase(mats, 'polishedGold', 1.04, 0.018));
      const butterflies: THREE.Group[] = [];
      for (let i = -2; i <= 2; i++) {
        const bf = new THREE.Group();
        const a = i * 0.38;
        for (const s of [-1, 1] as const) {
          const w = new THREE.Mesh(new THREE.CircleGeometry(0.14, 12), mats.get('butterflyWing'));
          w.scale.set(1.2, 0.85, 1);
          w.position.set(s * 0.11, 0.02, 0);
          w.rotation.y = s * 0.35;
          bf.add(w);
        }
        bf.position.set(Math.sin(a) * 1.05, 0.82 + Math.cos(a) * 0.38, Math.cos(a) * 0.22 - 0.12);
        bf.rotation.z = -a * 0.5;
        group.add(bf);
        butterflies.push(bf);
      }
      animate = (t) => {
        butterflies.forEach((bf, idx) => {
          bf.position.y += Math.sin(t * 3.1 + idx) * 0.002;
        });
      };
      hasMetal = true;
      break;
    }
    case 'crystal-ice-crown': {
      hasGlass = true;
      group.add(buildHeadbandBase(mats, 'polishedSilver', 1.04, 0.028));
      for (let i = -4; i <= 4; i++) {
        const h = 0.72 - Math.abs(i) * 0.11;
        const shard = new THREE.Mesh(new THREE.ConeGeometry(0.085, h, 5), mats.get('iceCrystal'));
        const a = i * 0.24;
        shard.position.set(Math.sin(a) * 0.96, 1.0 + Math.cos(a) * 0.12 + h * 0.24, Math.cos(a) * 0.4 - 0.2);
        shard.rotation.z = -a * 0.45;
        group.add(shard);
      }
      hasMetal = true;
      break;
    }
    case 'moon-goddess-crown': {
      hasMetal = true;
      group.add(buildHeadbandBase(mats, 'polishedGold', 1.05, 0.024));
      const moonOuter = new THREE.Mesh(
        new THREE.TorusGeometry(0.28, 0.055, 10, 28, Math.PI * 1.35),
        mats.get('polishedGold')
      );
      moonOuter.position.set(0, 1.24, 0.2);
      moonOuter.rotation.z = Math.PI * 0.82;
      group.add(moonOuter);
      const gem = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 12), mats.get('pearl'));
      gem.position.set(0, 1.18, 0.24);
      group.add(gem);
      break;
    }
    case 'celestial-star-crown': {
      hasMetal = true;
      group.add(buildHeadbandBase(mats, 'polishedGold', 1.04, 0.022));
      for (let i = -3; i <= 3; i++) {
        const a = i * 0.28;
        const star = buildStarMesh(mats, i === 0 ? 'haloGlow' : 'polishedGold', i === 0 ? 0.2 : 0.13);
        star.position.set(Math.sin(a) * 0.98, 1.04 + Math.cos(a) * 0.28, Math.cos(a) * 0.35 - 0.18);
        group.add(star);
      }
      break;
    }

    // ===== JEWELRY / HEADGEAR (10) =====
    case 'gold-hoop-earrings': {
      hasMetal = true;
      for (const side of [-1, 1] as const) {
        const hoop = buildHoopEarring(mats, 'polishedGold', 0.22, 0.028);
        hoop.position.set(side * 1.14, -0.52, -0.74);
        group.add(hoop);
      }
      break;
    }
    case 'silver-hoop-earrings': {
      hasMetal = true;
      for (const side of [-1, 1] as const) {
        const hoop = buildHoopEarring(mats, 'polishedSilver', 0.2, 0.026);
        hoop.position.set(side * 1.14, -0.5, -0.74);
        group.add(hoop);
      }
      break;
    }
    case 'pearl-drop-earrings': {
      hasMetal = true;
      for (const side of [-1, 1] as const) {
        const pin = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 10), mats.get('polishedGold'));
        pin.position.set(side * 1.14, -0.32, -0.74);
        group.add(pin);
        const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.26, 6), mats.get('polishedGold'));
        wire.position.set(side * 1.14, -0.46, -0.74);
        group.add(wire);
        const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.095, 16, 14), mats.get('pearl'));
        pearl.scale.set(0.92, 1.18, 0.92);
        pearl.position.set(side * 1.14, -0.62, -0.74);
        group.add(pearl);
      }
      break;
    }
    case 'crystal-earrings': {
      hasMetal = true;
      hasGlass = true;
      for (const side of [-1, 1] as const) {
        const stud = new THREE.Mesh(new THREE.OctahedronGeometry(0.055, 0), mats.get('crystal'));
        stud.position.set(side * 1.14, -0.34, -0.72);
        group.add(stud);
        const drop = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), mats.get('crystal'));
        drop.scale.set(0.75, 1.45, 0.6);
        drop.position.set(side * 1.14, -0.58, -0.72);
        group.add(drop);
      }
      break;
    }
    case 'nose-ring': {
      hasMetal = true;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.011, 8, 22), mats.get('polishedGold'));
      ring.position.set(0.155, -0.42, 0.56);
      ring.rotation.y = Math.PI * 0.42;
      group.add(ring);
      break;
    }
    case 'septum-ring': {
      hasMetal = true;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.072, 0.013, 8, 22, Math.PI * 1.35), mats.get('polishedSilver'));
      ring.position.set(0, -0.49, 0.56);
      ring.rotation.z = Math.PI * 0.82;
      group.add(ring);
      for (const s of [-1, 1] as const) {
        const bead = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 8), mats.get('polishedSilver'));
        bead.position.set(s * 0.062, -0.47, 0.56);
        group.add(bead);
      }
      break;
    }
    case 'holographic-face-jewelry': {
      hasGlass = true;
      // Forehead centerpiece jewel + under-eye micro crystal drops
      const center = new THREE.Mesh(new THREE.OctahedronGeometry(0.075, 0), mats.get('holographic'));
      center.scale.set(0.85, 1.2, 0.45);
      center.position.set(0, 0.56, 0.34);
      group.add(center);
      for (const side of [-1, 1] as const) {
        for (let i = 0; i < 4; i++) {
          const dot = new THREE.Mesh(new THREE.OctahedronGeometry(0.032 - i * 0.004, 0), mats.get('holographic'));
          dot.position.set(side * (0.34 + i * 0.14), -0.18 - i * 0.025, 0.33 - i * 0.06);
          group.add(dot);
        }
      }
      break;
    }
    case 'luxury-3d-headphones': {
      hasMetal = true;
      const arch = buildHeadbandBase(mats, 'headphoneLeather', 1.22, 0.095);
      arch.position.set(0, 0.18, -0.68);
      arch.rotation.x = 0;
      group.add(arch);
      for (const side of [-1, 1] as const) {
        const slider = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.36, 0.09), mats.get('brushedTitanium'));
        slider.position.set(side * 1.18, 0.24, -0.68);
        group.add(slider);
        const cushion = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.11, 12, 24), mats.get('headphoneLeather'));
        cushion.position.set(side * 1.15, -0.06, -0.68);
        cushion.rotation.y = Math.PI / 2;
        group.add(cushion);
        const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.36, 0.18, 22), mats.get('brushedTitanium'));
        cup.position.set(side * 1.28, -0.06, -0.68);
        cup.rotation.z = Math.PI / 2;
        group.add(cup);
      }
      break;
    }
    case 'fashion-baseball-cap': {
      const crown = new THREE.Mesh(
        new THREE.SphereGeometry(1.16, 26, 18, 0, Math.PI * 2, 0, Math.PI * 0.56),
        mats.get('capNavy')
      );
      crown.scale.set(1.0, 0.94, 1.08);
      crown.position.set(0, 0.42, -0.58);
      crown.rotation.x = -0.14;
      group.add(crown);
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(1.02, 1.08, 0.075, 24, 1, false, -Math.PI * 0.42, Math.PI * 0.84), mats.get('capNavy'));
      brim.scale.set(1.0, 1, 1.25);
      brim.position.set(0, 0.68, 0.38);
      brim.rotation.x = 0.24;
      group.add(brim);
      const button = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), mats.get('polishedGold'));
      button.position.set(0, 1.48, -0.72);
      group.add(button);
      hasMetal = true;
      break;
    }
    case 'premium-3d-beanie': {
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(1.16, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.58),
        mats.get('beanieCharcoal')
      );
      dome.scale.set(1.0, 1.04, 1.08);
      dome.position.set(0, 0.48, -0.6);
      group.add(dome);
      const cuff = new THREE.Mesh(new THREE.TorusGeometry(1.12, 0.22, 12, 32), mats.get('beanieCharcoal'));
      cuff.position.set(0, 0.64, -0.56);
      cuff.rotation.x = Math.PI / 2 - 0.16;
      group.add(cuff);
      const patch = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.06), mats.get('velvetBlack'));
      patch.position.set(0.46, 0.68, 0.5);
      patch.rotation.y = 0.35;
      group.add(patch);
      break;
    }
  }

  let partCount = 0;
  group.traverse((child) => {
    if (child instanceof THREE.Mesh) partCount += 1;
  });

  return {
    group,
    occluder,
    animate,
    materialSignature: {
      hasMetal,
      hasGlass,
      hasOcclusion: true,
      hasTempleArms,
      partCount,
    },
  };
}
