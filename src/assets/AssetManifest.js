/**
 * Registro curado de assets verificados (dimensiones y dirección nativa medidas por píxel).
 * Garantiza proporción uniforme y anclaje exacto al suelo sobre el lienzo lógico 640x360.
 */

export const PLAYER_CLIPS = {
  idle: { path: 'assets/player/_Idle.png', fw: 120, fh: 80, count: 10, fps: 10, loop: true },
  run: { path: 'assets/player/_Run.png', fw: 120, fh: 80, count: 10, fps: 14, loop: true },
  jump: { path: 'assets/player/_Jump.png', fw: 120, fh: 80, count: 3, fps: 12, loop: false },
  jumpFall: { path: 'assets/player/_JumpFallInbetween.png', fw: 120, fh: 80, count: 2, fps: 12, loop: false },
  fall: { path: 'assets/player/_Fall.png', fw: 120, fh: 80, count: 3, fps: 12, loop: true },
  dash: { path: 'assets/player/_Dash.png', fw: 120, fh: 80, count: 2, fps: 16, loop: true },
  roll: { path: 'assets/player/_Roll.png', fw: 120, fh: 80, count: 12, fps: 18, loop: false },
  attack1: { path: 'assets/player/_AttackNoMovement.png', fw: 120, fh: 80, count: 4, fps: 18, loop: false },
  attack2: { path: 'assets/player/_Attack2NoMovement.png', fw: 120, fh: 80, count: 6, fps: 22, loop: false },
  attack3: { path: 'assets/player/_AttackComboNoMovement.png', fw: 120, fh: 80, count: 10, fps: 24, loop: false },
  hurt: { path: 'assets/player/_Hit.png', fw: 120, fh: 80, count: 1, fps: 8, loop: false },
  death: { path: 'assets/player/_DeathNoMovement.png', fw: 120, fh: 80, count: 10, fps: 10, loop: false },
  wallSlide: { path: 'assets/player/_WallClimbNoMovement.png', fw: 120, fh: 80, count: 7, fps: 12, loop: true },
  crouch: { path: 'assets/player/_Crouch.png', fw: 120, fh: 80, count: 1, fps: 8, loop: true }
};

export const PLAYER_ANCHOR = { anchorX: 54, anchorY: 80, nativeFacing: 1, scale: 1 };

export const ENEMY_SHEETS = {
  skeleton: {
    nativeFacing: 1,
    anchorX: 0.44,
    anchorY: 1.0,
    scale: 1,
    clips: {
      idle: { type: 'strip', path: 'assets/sprites/Skeleton Idle.png', fw: 24, fh: 32, count: 11, fps: 10, loop: true },
      walk: { type: 'strip', path: 'assets/sprites/Skeleton Walk.png', fw: 22, fh: 33, count: 13, fps: 13, loop: true },
      attack: { type: 'strip', path: 'assets/sprites/Skeleton Attack.png', fw: 43, fh: 37, count: 18, fps: 18, loop: false, anchorX: 0.28 },
      hurt: { type: 'strip', path: 'assets/sprites/Skeleton Hit.png', fw: 30, fh: 32, count: 8, fps: 16, loop: false, anchorX: 0.55 },
      death: { type: 'strip', path: 'assets/sprites/Skeleton Dead.png', fw: 33, fh: 32, count: 15, fps: 13, loop: false, anchorX: 0.52 }
    }
  },
  ghoul: {
    nativeFacing: -1,
    anchorX: 0.43,
    anchorY: 1.0,
    scale: 1,
    clips: {
      idle: {
        type: 'files',
        paths: Array.from({ length: 8 }, (_, i) => `assets/sprites/burning_ghoul/burning-ghoul-${i + 1}.png`),
        fps: 10,
        loop: true
      }
    }
  },
  hound: {
    nativeFacing: -1,
    anchorX: 0.5,
    anchorY: 1.0,
    scale: 0.88,
    clips: {
      idle: {
        type: 'files',
        paths: Array.from({ length: 4 }, (_, i) => `assets/sprites/hell_hound/hell-gato-${i + 1}.png`),
        fps: 11,
        loop: true
      }
    }
  },
  goblin: {
    nativeFacing: 1,
    anchorX: 0.5,
    anchorY: 0.673, // pies medidos en y=101 de 150px
    scale: 1,
    clips: {
      idle: { type: 'strip', path: 'assets/sprites/goblin/Idle.png', fw: 150, fh: 150, count: 4, fps: 8, loop: true },
      walk: { type: 'strip', path: 'assets/sprites/goblin/Run.png', fw: 150, fh: 150, count: 8, fps: 13, loop: true },
      hurt: { type: 'strip', path: 'assets/sprites/goblin/Take Hit.png', fw: 150, fh: 150, count: 4, fps: 12, loop: false },
      death: { type: 'strip', path: 'assets/sprites/goblin/Death.png', fw: 150, fh: 150, count: 4, fps: 10, loop: false }
    }
  },
  mushroom: {
    nativeFacing: 1,
    anchorX: 0.5,
    anchorY: 0.673,
    scale: 1,
    clips: {
      idle: { type: 'strip', path: 'assets/sprites/mushroom/Idle.png', fw: 150, fh: 150, count: 4, fps: 8, loop: true },
      walk: { type: 'strip', path: 'assets/sprites/mushroom/Run.png', fw: 150, fh: 150, count: 8, fps: 11, loop: true },
      attack: { type: 'strip', path: 'assets/sprites/mushroom/Attack1.png', fw: 150, fh: 150, count: 8, fps: 13, loop: false },
      hurt: { type: 'strip', path: 'assets/sprites/mushroom/Take Hit.png', fw: 150, fh: 150, count: 4, fps: 12, loop: false },
      death: { type: 'strip', path: 'assets/sprites/mushroom/Death.png', fw: 150, fh: 150, count: 4, fps: 10, loop: false }
    }
  },
  flyingEye: {
    nativeFacing: 1,
    anchorX: 0.51,
    anchorY: 0.56,
    scale: 0.9,
    clips: {
      idle: { type: 'strip', path: 'assets/sprites/flying_eye/Flight.png', fw: 150, fh: 150, count: 8, fps: 12, loop: true },
      hurt: { type: 'strip', path: 'assets/sprites/flying_eye/Take Hit.png', fw: 150, fh: 150, count: 4, fps: 12, loop: false },
      death: { type: 'strip', path: 'assets/sprites/flying_eye/Death.png', fw: 150, fh: 150, count: 4, fps: 10, loop: false }
    }
  },
  ghost: {
    nativeFacing: 1,
    anchorX: 0.48,
    anchorY: 0.94,
    scale: 0.95,
    clips: {
      idle: {
        type: 'files',
        paths: Array.from({ length: 4 }, (_, i) => `assets/sprites/ghost/ghost-${i + 1}.png`),
        fps: 8,
        loop: true
      },
      attack: {
        type: 'files',
        paths: Array.from({ length: 4 }, (_, i) => `assets/sprites/ghost/ghost-halo-${i + 1}.png`),
        fps: 10,
        loop: true
      }
    }
  },
  necromancer: {
    nativeFacing: 1,
    anchorX: 0.51,
    anchorY: 0.898, // pies medidos en y=115 de 128px
    scale: 1,
    clips: {
      idle: { type: 'grid', path: 'assets/sprites/necromancer/Necromancer.png', fw: 160, fh: 128, row: 0, count: 8, fps: 9, loop: true },
      walk: { type: 'grid', path: 'assets/sprites/necromancer/Necromancer.png', fw: 160, fh: 128, row: 1, count: 8, fps: 10, loop: true },
      attack: { type: 'grid', path: 'assets/sprites/necromancer/Necromancer.png', fw: 160, fh: 128, row: 3, count: 13, fps: 14, loop: false },
      hurt: { type: 'grid', path: 'assets/sprites/necromancer/Necromancer.png', fw: 160, fh: 128, row: 5, count: 5, fps: 14, loop: false },
      death: { type: 'grid', path: 'assets/sprites/necromancer/Necromancer.png', fw: 160, fh: 128, row: 6, count: 9, fps: 10, loop: false }
    }
  },
  nightborne: {
    nativeFacing: 1,
    anchorX: 0.45,
    anchorY: 0.80, // pies medidos en y=64 de 80px
    scale: 1.35,
    clips: {
      idle: { type: 'grid', path: 'assets/sprites/nightborne/NightBorne.png', fw: 80, fh: 80, row: 0, count: 9, fps: 10, loop: true },
      walk: { type: 'grid', path: 'assets/sprites/nightborne/NightBorne.png', fw: 80, fh: 80, row: 1, count: 6, fps: 12, loop: true },
      attack: { type: 'grid', path: 'assets/sprites/nightborne/NightBorne.png', fw: 80, fh: 80, row: 2, count: 12, fps: 16, loop: false },
      hurt: { type: 'grid', path: 'assets/sprites/nightborne/NightBorne.png', fw: 80, fh: 80, row: 3, count: 5, fps: 14, loop: false },
      death: { type: 'grid', path: 'assets/sprites/nightborne/NightBorne.png', fw: 80, fh: 80, row: 4, count: 23, fps: 16, loop: false }
    }
  },
  angel: {
    nativeFacing: -1,
    anchorX: 0.5,
    anchorY: 0.90,
    scale: 0.82,
    clips: {
      idle: {
        type: 'files',
        paths: Array.from({ length: 8 }, (_, i) => `assets/sprites/angel/angel${i + 1}.png`),
        fps: 10,
        loop: true
      },
      attack: {
        type: 'files',
        paths: Array.from({ length: 3 }, (_, i) => `assets/sprites/angel/angel-attack-${i + 1}.png`),
        fps: 10,
        loop: false
      }
    }
  },
  bloodFiend: {
    nativeFacing: 1,
    anchorX: 0.515,
    anchorY: 0.57,
    scale: 1.45,
    clips: {
      idle: { type: 'strip', path: 'assets/sprites/blood_fiend/blood-idle.png', fw: 100, fh: 100, count: 6, fps: 10, loop: true },
      walk: { type: 'strip', path: 'assets/sprites/blood_fiend/blood-walk.png', fw: 100, fh: 100, count: 8, fps: 12, loop: true },
      attack: { type: 'strip', path: 'assets/sprites/blood_fiend/blood-attack.png', fw: 100, fh: 100, count: 8, fps: 16, loop: false },
      hurt: { type: 'strip', path: 'assets/sprites/blood_fiend/blood-hurt.png', fw: 100, fh: 100, count: 4, fps: 14, loop: false },
      death: { type: 'strip', path: 'assets/sprites/blood_fiend/blood-death.png', fw: 100, fh: 100, count: 4, fps: 10, loop: false }
    }
  },
  demon: {
    nativeFacing: 1,
    anchorX: 0.525,
    anchorY: 0.59,
    scale: 1.55,
    clips: {
      idle: { type: 'strip', path: 'assets/sprites/demon/demon-idle.png', fw: 100, fh: 100, count: 6, fps: 9, loop: true },
      walk: { type: 'strip', path: 'assets/sprites/demon/demon-walk.png', fw: 100, fh: 100, count: 8, fps: 11, loop: true },
      attack: { type: 'strip', path: 'assets/sprites/demon/demon-attack.png', fw: 100, fh: 100, count: 7, fps: 15, loop: false },
      hurt: { type: 'strip', path: 'assets/sprites/demon/demon-hurt.png', fw: 100, fh: 100, count: 4, fps: 14, loop: false },
      death: { type: 'strip', path: 'assets/sprites/demon/demon-death.png', fw: 100, fh: 100, count: 4, fps: 10, loop: false }
    }
  },
  merchant: {
    nativeFacing: 1,
    anchorX: 0.504,
    anchorY: 0.729,
    scale: 1.0,
    clips: {
      idle: { type: 'grid', path: 'assets/sprites/red_hood/red_hood_sheet.png', fw: 112, fh: 133, row: 3, count: 6, fps: 8, loop: true }
    }
  }
};

export const BOSS_SHEETS = {
  demon_slime: {
    nativeFacing: -1,
    anchorX: 0.503, // centro x=145 de 288
    anchorY: 0.99,  // pies y=158 de 160
    scale: 1,
    clips: {
      idle: { type: 'files', paths: Array.from({ length: 6 }, (_, i) => `assets/bosses/demon_slime/idle/frame_${i + 1}.png`), fps: 8, loop: true },
      walk: { type: 'files', paths: Array.from({ length: 12 }, (_, i) => `assets/bosses/demon_slime/walk/frame_${i + 1}.png`), fps: 11, loop: true },
      attack: { type: 'files', paths: Array.from({ length: 15 }, (_, i) => `assets/bosses/demon_slime/attack/frame_${i + 1}.png`), fps: 15, loop: false },
      hurt: { type: 'files', paths: Array.from({ length: 5 }, (_, i) => `assets/bosses/demon_slime/hurt/frame_${i + 1}.png`), fps: 14, loop: false },
      death: { type: 'files', paths: Array.from({ length: 22 }, (_, i) => `assets/bosses/demon_slime/death/frame_${i + 1}.png`), fps: 12, loop: false }
    }
  },
  gollux: {
    nativeFacing: -1,
    anchorX: 0.5,
    anchorY: 0.99,
    scale: 1,
    clips: {
      idle: { type: 'strip', path: 'assets/bosses/gollux/gollux_idle.png', fw: 128, fh: 128, count: 5, fps: 8, loop: true },
      walk: { type: 'strip', path: 'assets/bosses/gollux/gollux_move.png', fw: 272, fh: 128, count: 8, fps: 10, loop: true },
      attackA: { type: 'strip', path: 'assets/bosses/gollux/gollux_attack_A.png', fw: 272, fh: 128, count: 17, fps: 15, loop: false },
      attackB: { type: 'strip', path: 'assets/bosses/gollux/gollux_attack_B.png', fw: 272, fh: 128, count: 19, fps: 15, loop: false },
      hurt: { type: 'strip', path: 'assets/bosses/gollux/gollux_hit.png', fw: 272, fh: 128, count: 4, fps: 12, loop: false }
    }
  },
  bringer: {
    nativeFacing: -1,
    anchorX: 0.757, // cuerpo en x=106 de 140
    anchorY: 0.989, // pies y=92 de 93
    scale: 1.25,
    clips: {
      idle: { type: 'grid', path: 'assets/sprites/bringer_of_death/Bringer-of-Death.png', fw: 140, fh: 93, row: 0, count: 8, fps: 9, loop: true },
      walk: { type: 'grid', path: 'assets/sprites/bringer_of_death/Bringer-of-Death.png', fw: 140, fh: 93, row: 1, count: 8, fps: 11, loop: true },
      attack: { type: 'grid', path: 'assets/sprites/bringer_of_death/Bringer-of-Death.png', fw: 140, fh: 93, row: 2, count: 8, fps: 14, loop: false },
      cast: { type: 'grid', path: 'assets/sprites/bringer_of_death/Bringer-of-Death.png', fw: 140, fh: 93, row: 4, count: 8, fps: 12, loop: false },
      hurt: { type: 'grid', path: 'assets/sprites/bringer_of_death/Bringer-of-Death.png', fw: 140, fh: 93, row: 6, count: 4, fps: 12, loop: false },
      death: { type: 'grid', path: 'assets/sprites/bringer_of_death/Bringer-of-Death.png', fw: 140, fh: 93, row: 7, count: 8, fps: 10, loop: false }
    }
  },
  frost_guardian: {
    nativeFacing: 1,
    anchorX: 0.495,
    anchorY: 0.859, // pies y=110 de 128
    scale: 1,
    clips: {
      idle: { type: 'files', paths: Array.from({ length: 6 }, (_, i) => `assets/bosses/frost_guardian/idle/frame_${i + 1}.png`), fps: 8, loop: true },
      walk: { type: 'files', paths: Array.from({ length: 10 }, (_, i) => `assets/bosses/frost_guardian/walk/frame_${i + 1}.png`), fps: 10, loop: true },
      attack: { type: 'files', paths: Array.from({ length: 14 }, (_, i) => `assets/bosses/frost_guardian/attack/frame_${i + 1}.png`), fps: 14, loop: false },
      hurt: { type: 'files', paths: Array.from({ length: 7 }, (_, i) => `assets/bosses/frost_guardian/hurt/frame_${i + 1}.png`), fps: 14, loop: false },
      death: { type: 'files', paths: Array.from({ length: 16 }, (_, i) => `assets/bosses/frost_guardian/death/frame_${i + 1}.png`), fps: 12, loop: false }
    }
  },
  minotaur: {
    nativeFacing: 1,
    anchorX: 0.535, // pies y=144 de 160, centro x=154 de 288
    anchorY: 0.90,
    scale: 1,
    clips: {
      idle: { type: 'files', paths: Array.from({ length: 16 }, (_, i) => `assets/bosses/minotaur/idle/frame_${i + 1}.png`), fps: 12, loop: true },
      walk: { type: 'files', paths: Array.from({ length: 12 }, (_, i) => `assets/bosses/minotaur/walk/frame_${i + 1}.png`), fps: 12, loop: true },
      attack: { type: 'files', paths: Array.from({ length: 16 }, (_, i) => `assets/bosses/minotaur/attack/frame_${i + 1}.png`), fps: 16, loop: false }
    }
  },
  eclipse_archon: {
    nativeFacing: -1,
    anchorX: 0.757,
    anchorY: 0.989,
    scale: 1.45,
    clips: {
      idle: { type: 'grid', path: 'assets/sprites/bringer_of_death/Bringer-of-Death.png', fw: 140, fh: 93, row: 0, count: 8, fps: 10, loop: true },
      walk: { type: 'grid', path: 'assets/sprites/bringer_of_death/Bringer-of-Death.png', fw: 140, fh: 93, row: 1, count: 8, fps: 12, loop: true },
      attack: { type: 'grid', path: 'assets/sprites/bringer_of_death/Bringer-of-Death.png', fw: 140, fh: 93, row: 2, count: 8, fps: 16, loop: false },
      cast: { type: 'grid', path: 'assets/sprites/bringer_of_death/Bringer-of-Death.png', fw: 140, fh: 93, row: 4, count: 8, fps: 14, loop: false },
      hurt: { type: 'grid', path: 'assets/sprites/bringer_of_death/Bringer-of-Death.png', fw: 140, fh: 93, row: 6, count: 4, fps: 12, loop: false },
      death: { type: 'grid', path: 'assets/sprites/bringer_of_death/Bringer-of-Death.png', fw: 140, fh: 93, row: 7, count: 8, fps: 10, loop: false }
    }
  }
};

export const ENV_PATHS = {
  castleGround: 'assets/castle/ground.png',
  castleTerrain: 'assets/castle/terrain.png',
  castleWalls: 'assets/castle/walls.png',
  castleBg: 'assets/castle/background.png',
  castleWood: 'assets/castle/wood_env.png',
  castleEnvObjects: 'assets/castle/env_objects.png',
  cavesTiles: 'assets/caves/mainlev_build.png',
  cavesProps1: 'assets/caves/props1.png',
  surfaceTilesA: 'assets/surface/main_lev_buildA.png',
  churchColumn: 'assets/structures/church_column.png',
  churchTileset: 'assets/structures/church_tileset.png',
  door: 'assets/structures/door.png',
  window: 'assets/structures/window.png',
  banner: 'assets/structures/banner.png',
  flag: 'assets/structures/flag.png',
  statue: 'assets/structures/cemetery_props/statue.png',
  stone1: 'assets/structures/cemetery_props/stone-1.png',
  stone2: 'assets/structures/cemetery_props/stone-2.png',
  tree1: 'assets/structures/cemetery_props/tree-1.png',
  fxHit: 'assets/fx/hit_effect.png',
  fxEnergyBall: 'assets/fx/energy_ball.png',
  torchA: [1, 2, 3, 4].map((n) => `assets/surface/anim/torchA${n}.png`),
  torchB: [1, 2, 3, 4].map((n) => `assets/surface/anim/torchB${n}.png`),
  torchC: [1, 2, 3, 4].map((n) => `assets/surface/anim/torchC${n}.png`),
  diamond: [1, 2, 3, 4, 5].map((n) => `assets/surface/anim/diamond${n}.png`),
  cavesBg: ['background1', 'background2', 'background3', 'background4a'].map((n) => `assets/caves/${n}.png`),
  abyssBg: [1, 2, 3, 4, 5, 6].map((n) => `assets/background/background${n}.png`),
  surfaceBg: [1, 2, 3, 4, 5, 6].map((n) => `assets/surface/background${n}.png`)
};
