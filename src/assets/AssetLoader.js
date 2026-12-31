import { BOSS_SHEETS, ENEMY_SHEETS, ENV_PATHS, PLAYER_ANCHOR, PLAYER_CLIPS } from './AssetManifest.js';

function loadImage(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => {
      console.warn(`[AssetLoader] No se pudo cargar ${src}`);
      resolve(null);
    };
    img.src = src;
  });
}

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  return { canvas: c, ctx };
}

function sliceHorizontal(img, fw, fh, count, row = 0) {
  if (!img) return [];
  const frames = [];
  for (let i = 0; i < count; i++) {
    const { canvas, ctx } = makeCanvas(fw, fh);
    ctx.drawImage(img, i * fw, row * fh, fw, fh, 0, 0, fw, fh);
    frames.push(canvas);
  }
  return frames;
}

/**
 * Carga, corta y normaliza todos los assets curados de `assets/`.
 */
export class AssetLoader {
  constructor() {
    this.images = new Map();
    this.player = {};
    this.enemies = {};
    this.bosses = {};
    this.env = {};
    this.fx = {};
    this.biomes = {};
    this.loaded = false;
  }

  async getImg(path) {
    if (this.images.has(path)) return this.images.get(path);
    const img = await loadImage(path);
    this.images.set(path, img);
    return img;
  }

  async loadClip(spec) {
    if (spec.type === 'files') {
      const imgs = await Promise.all(spec.paths.map((p) => this.getImg(p)));
      const valid = imgs.filter(Boolean);
      return {
        frames: valid,
        fw: valid[0]?.naturalWidth || valid[0]?.width || 32,
        fh: valid[0]?.naturalHeight || valid[0]?.height || 32,
        fps: spec.fps,
        loop: spec.loop
      };
    }
    const img = await this.getImg(spec.path);
    const row = spec.row || 0;
    const frames = sliceHorizontal(img, spec.fw, spec.fh, spec.count, row);
    return { frames, fw: spec.fw, fh: spec.fh, fps: spec.fps, loop: spec.loop };
  }

  async loadAll(onProgress = null) {
    const report = (pct, label) => {
      if (onProgress) onProgress(pct, label);
    };

    report(10, 'Forjando sprites de Kael...');
    for (const [name, spec] of Object.entries(PLAYER_CLIPS)) {
      const img = await this.getImg(spec.path);
      this.player[name] = {
        frames: sliceHorizontal(img, spec.fw, spec.fh, spec.count, 0),
        fw: spec.fw,
        fh: spec.fh,
        anchorX: PLAYER_ANCHOR.anchorX,
        anchorY: PLAYER_ANCHOR.anchorY,
        nativeFacing: PLAYER_ANCHOR.nativeFacing,
        scale: PLAYER_ANCHOR.scale,
        fps: spec.fps,
        loop: spec.loop
      };
    }

    report(35, 'Invocando criaturas del Averno...');
    for (const [enemyId, def] of Object.entries(ENEMY_SHEETS)) {
      const clips = {};
      for (const [clipName, spec] of Object.entries(def.clips)) {
        const loaded = await this.loadClip(spec);
        clips[clipName] = {
          ...loaded,
          anchorX: Math.round(loaded.fw * (spec.anchorX ?? def.anchorX)),
          anchorY: Math.round(loaded.fh * (spec.anchorY ?? def.anchorY)),
          nativeFacing: def.nativeFacing,
          scale: def.scale
        };
      }
      this.enemies[enemyId] = clips;
    }

    report(60, 'Despertando a los Guardianes...');
    for (const [bossId, def] of Object.entries(BOSS_SHEETS)) {
      const clips = {};
      for (const [clipName, spec] of Object.entries(def.clips)) {
        const loaded = await this.loadClip(spec);
        clips[clipName] = {
          ...loaded,
          anchorX: Math.round(loaded.fw * (spec.anchorX ?? def.anchorX)),
          anchorY: Math.round(loaded.fh * (spec.anchorY ?? def.anchorY)),
          nativeFacing: def.nativeFacing,
          scale: def.scale
        };
      }
      this.bosses[bossId] = clips;
    }

    report(80, 'Construyendo cámaras de piedra y fuego...');
    for (const [key, entry] of Object.entries(ENV_PATHS)) {
      if (Array.isArray(entry)) {
        this.env[key] = (await Promise.all(entry.map((p) => this.getImg(p)))).filter(Boolean);
      } else {
        this.env[key] = await this.getImg(entry);
      }
    }

    // FX sprite slices
    const hitSheet = this.env.fxHit;
    this.fx.hitFrames = [];
    if (hitSheet) {
      for (let r = 0; r < 7; r++) {
        const { canvas, ctx } = makeCanvas(128, 128);
        ctx.drawImage(hitSheet, 0, r * 128, 128, 128, 0, 0, 128, 128);
        this.fx.hitFrames.push(canvas);
      }
    }
    this.fx.energyBall = this.env.fxEnergyBall ? sliceHorizontal(this.env.fxEnergyBall, 128, 128, 9, 0) : [];

    this.buildBiomeTileStamps();
    this.loaded = true;
    report(100, 'Listo.');
  }

  /**
   * Extrae piezas 16x16 verificadas de los tilesets reales y genera stamps nítidos por bioma
   * para asegurar cohesión visual total entre arquitectura, props y personajes.
   */
  buildBiomeTileStamps() {
    const cg = this.env.castleGround;
    const ct = this.env.castleTerrain;
    const cw = this.env.castleWalls;
    const caves = this.env.cavesTiles;
    const surf = this.env.surfaceTilesA;

    const cut = (img, sx, sy, sw = 16, sh = 16, tint = null, tintAlpha = 0) => {
      const { canvas, ctx } = makeCanvas(sw, sh);
      if (img) ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
      if (tint && tintAlpha > 0) {
        ctx.save();
        ctx.globalCompositeOperation = 'source-atop';
        ctx.globalAlpha = tintAlpha;
        ctx.fillStyle = tint;
        ctx.fillRect(0, 0, sw, sh);
        ctx.restore();
      }
      return canvas;
    };

    const makeWoodBridge = (tint = null, alpha = 0) => {
      if (cg) {
        const base = cut(cg, 192, 16, 16, 16, tint, alpha);
        const { canvas, ctx } = makeCanvas(16, 16);
        ctx.drawImage(base, 0, 0, 16, 7, 0, 0, 16, 7);
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.fillRect(0, 7, 16, 2);
        ctx.fillStyle = 'rgba(255,215,170,0.22)';
        ctx.fillRect(0, 0, 16, 1);
        return canvas;
      }
      const { canvas, ctx } = makeCanvas(16, 16);
      ctx.fillStyle = '#5c3c28';
      ctx.fillRect(0, 0, 16, 5);
      return canvas;
    };

    const makeBiome = (cfg) => ({
      topMid: cfg.topCoords.map(([x, y]) => cut(cfg.sheet, x, y, 16, 16, cfg.tint, cfg.tintAlpha)),
      topLeft: cut(cfg.sheet, cfg.topLeft[0], cfg.topLeft[1], 16, 16, cfg.tint, cfg.tintAlpha),
      topRight: cut(cfg.sheet, cfg.topRight[0], cfg.topRight[1], 16, 16, cfg.tint, cfg.tintAlpha),
      fill: cfg.fillCoords.map(([x, y]) => cut(cfg.fillSheet || cfg.sheet, x, y, 16, 16, cfg.tint, cfg.tintAlpha)),
      leftEdge: cut(cfg.sheet, cfg.leftEdge[0], cfg.leftEdge[1], 16, 16, cfg.tint, cfg.tintAlpha),
      rightEdge: cut(cfg.sheet, cfg.rightEdge[0], cfg.rightEdge[1], 16, 16, cfg.tint, cfg.tintAlpha),
      backWall: cut(cw || cfg.sheet, 16, 224, 32, 32, cfg.wallTint, cfg.wallTintAlpha),
      oneWay: makeWoodBridge(cfg.tint, cfg.tintAlpha * 0.6),
      rimColor: cfg.rimColor,
      spikeColor: cfg.spikeColor,
      ambientLight: cfg.ambientLight,
      fogColor: cfg.fogColor
    });

    this.biomes = {
      sanctuary: makeBiome({
        sheet: cg,
        fillSheet: cg,
        topCoords: [[16, 16], [32, 16], [48, 16]],
        topLeft: [0, 16],
        topRight: [64, 16],
        fillCoords: [[16, 64], [32, 64], [64, 64]],
        leftEdge: [0, 32],
        rightEdge: [64, 32],
        tint: '#241528',
        tintAlpha: 0.25,
        wallTint: '#160d1b',
        wallTintAlpha: 0.45,
        rimColor: '#9b8378',
        spikeColor: '#c084fc',
        ambientLight: 'rgba(10, 6, 18, 0.38)',
        fogColor: '#130c1c'
      }),
      abyss: makeBiome({
        sheet: caves || cg,
        fillSheet: caves || cg,
        topCoords: caves ? [[224, 736], [256, 736], [288, 736]] : [[16, 16], [32, 16], [48, 16]],
        topLeft: caves ? [224, 736] : [0, 16],
        topRight: caves ? [288, 736] : [64, 16],
        fillCoords: caves ? [[224, 768], [256, 768], [288, 768]] : [[16, 64], [32, 64], [64, 64]],
        leftEdge: caves ? [224, 768] : [0, 32],
        rightEdge: caves ? [288, 768] : [64, 32],
        tint: '#4a1814',
        tintAlpha: 0.34,
        wallTint: '#1c080a',
        wallTintAlpha: 0.5,
        rimColor: '#c85a38',
        spikeColor: '#fb7185',
        ambientLight: 'rgba(16, 5, 8, 0.44)',
        fogColor: '#1a0608'
      }),
      necropolis: makeBiome({
        sheet: ct || cg,
        fillSheet: ct || cg,
        topCoords: ct ? [[16, 128], [32, 128], [48, 128]] : [[16, 16], [32, 16], [48, 16]],
        topLeft: ct ? [16, 128] : [0, 16],
        topRight: ct ? [64, 128] : [64, 16],
        fillCoords: ct ? [[16, 144], [32, 144], [48, 144]] : [[16, 64], [32, 64], [64, 64]],
        leftEdge: ct ? [0, 144] : [0, 32],
        rightEdge: ct ? [80, 144] : [64, 32],
        tint: '#0d2624',
        tintAlpha: 0.32,
        wallTint: '#08171a',
        wallTintAlpha: 0.5,
        rimColor: '#4e8a77',
        spikeColor: '#94a3b8',
        ambientLight: 'rgba(6, 14, 18, 0.44)',
        fogColor: '#091519'
      }),
      citadel: makeBiome({
        sheet: cg,
        fillSheet: cg,
        topCoords: [[16, 16], [32, 16], [48, 16]],
        topLeft: [0, 16],
        topRight: [64, 16],
        fillCoords: [[16, 64], [32, 64], [64, 64]],
        leftEdge: [0, 32],
        rightEdge: [64, 32],
        tint: '#1a1432',
        tintAlpha: 0.32,
        wallTint: '#100c20',
        wallTintAlpha: 0.45,
        rimColor: '#8d7ca8',
        spikeColor: '#cbd5e1',
        ambientLight: 'rgba(10, 8, 22, 0.42)',
        fogColor: '#0e0b1a'
      }),
      summit: makeBiome({
        sheet: surf || cg,
        fillSheet: cg,
        topCoords: surf ? [[96, 64], [128, 64], [160, 64]] : [[16, 16], [32, 16], [48, 16]],
        topLeft: surf ? [96, 64] : [0, 16],
        topRight: surf ? [192, 64] : [64, 16],
        fillCoords: [[16, 64], [32, 64], [64, 64]],
        leftEdge: [0, 32],
        rightEdge: [64, 32],
        tint: '#1e3a5f',
        tintAlpha: 0.38,
        wallTint: '#0f172a',
        wallTintAlpha: 0.42,
        rimColor: '#bae6fd',
        spikeColor: '#7dd3fc',
        ambientLight: 'rgba(10, 18, 36, 0.30)',
        fogColor: '#0c1a2e'
      }),
      eclipse: makeBiome({
        sheet: cg,
        fillSheet: cg,
        topCoords: [[16, 16], [32, 16], [48, 16]],
        topLeft: [0, 16],
        topRight: [64, 16],
        fillCoords: [[16, 64], [32, 64], [64, 64]],
        leftEdge: [0, 32],
        rightEdge: [64, 32],
        tint: '#3b150e',
        tintAlpha: 0.35,
        wallTint: '#1a090c',
        wallTintAlpha: 0.52,
        rimColor: '#f59e0b',
        spikeColor: '#fbbf24',
        ambientLight: 'rgba(18, 8, 12, 0.36)',
        fogColor: '#12080a'
      })
    };
  }
}
