export const RARITY_META = {
  comun: { id: 'comun', label: 'COMÚN', color: '#94a3b8', weight: 1.0 },
  raro: { id: 'raro', label: 'RARO', color: '#38bdf8', weight: 0.9 },
  epico: { id: 'epico', label: 'ÉPICO', color: '#c084fc', weight: 0.72 },
  legendario: { id: 'legendario', label: 'LEGENDARIO', color: '#fbbf24', weight: 0.45 }
};

export const ARCHETYPE_DEFS = {
  penitent: {
    id: 'penitent',
    name: 'Penitente de Ceniza',
    tag: 'EQUILIBRIO SAGRADO',
    color: '#fbbf24',
    weaponStyle: 'ash_blade',
    subweapon: 'kunai',
    bonusHp: 0,
    bonusFlasks: 1,
    parryBonusDuration: 0.04,
    damageMultBonus: 0,
    postureBonusMultBonus: 0,
    moveSpeedBonus: 0,
    critBonus: 0,
    dashCooldownMult: 1.0,
    rerollDice: 2,
    desc: 'Versatilidad penitente: Sable + Kunai, +1 Frasco inicial, +40ms Parry Dorado y 2 Dados de Ceniza.'
  },
  executioner: {
    id: 'executioner',
    name: 'Verdugo del Crisol',
    tag: 'BRUTALIDAD IMPÍA',
    color: '#f43f5e',
    weaponStyle: 'crimson_scythe',
    subweapon: 'axe',
    bonusHp: 25,
    bonusFlasks: 0,
    parryBonusDuration: 0,
    damageMultBonus: 0.12,
    postureBonusMultBonus: 0.20,
    moveSpeedBonus: 0,
    critBonus: 0,
    dashCooldownMult: 1.0,
    rerollDice: 1,
    desc: 'Castigo implacable: Guadaña + Hacha, +25 HP Máx., +12% daño, +20% postura y 1 Dado de Ceniza.'
  },
  shadow: {
    id: 'shadow',
    name: 'Sombra de Azogue',
    tag: 'FRENESÍ Y CRÍTICO',
    color: '#2dd4bf',
    weaponStyle: 'quicksilver_daggers',
    subweapon: 'cross',
    bonusHp: 0,
    bonusFlasks: 0,
    parryBonusDuration: 0,
    damageMultBonus: 0,
    postureBonusMultBonus: 0,
    moveSpeedBonus: 0.12,
    critBonus: 0.10,
    dashCooldownMult: 0.80,
    rerollDice: 3,
    desc: 'Movilidad letal: Dagas Centella + Cruz, +12% velocidad, +10% crítico, -20% CD Dash y 3 Dados de Ceniza.'
  }
};

export const CURSED_VOW_DEFS = [
  {
    id: 'vow_untouchable',
    name: 'Voto Intocable',
    targetKills: 5,
    failOnDamage: true,
    hpPenalty: 0,
    rewardSouls: 220,
    rewardDice: 1,
    grantsRelic: true,
    color: '#e11d48',
    desc: 'Abate 5 enemigos sin recibir daño para reclamar una Reliquia rara/épica, +220 Almas y +1 Dado de Ceniza.'
  },
  {
    id: 'vow_blood_harvest',
    name: 'Voto del Verdugo',
    targetKills: 7,
    failOnDamage: false,
    hpPenalty: 15,
    rewardSouls: 260,
    rewardDice: 2,
    grantsRelic: true,
    color: '#fbbf24',
    desc: 'Sacrifica 15 HP Máx. ahora; abate 7 enemigos para ganar Reliquia extra, +260 Almas y +2 Dados de Ceniza.'
  }
];

export const FORGE_COSTS = [65, 110, 165, 230, 320];

export function getForgeCost(currentLevel = 0) {
  if (currentLevel >= FORGE_COSTS.length) return Infinity;
  return FORGE_COSTS[Math.max(0, currentLevel)] || 320;
}

export const RELIC_POOL = [
  {
    id: 'crimson_edge',
    name: 'Filo Carmesí',
    tag: 'HOJA',
    rarity: 'epico',
    color: '#ef4444',
    desc: 'Tus tajos infligen +25% daño y desatan hemorragia cada 3.º impacto.'
  },
  {
    id: 'ember_parry',
    name: 'Contraataque Solar',
    tag: 'PARRY',
    rarity: 'epico',
    color: '#fbbf24',
    desc: 'Todo Parry Dorado libera una onda ígnea de 45 pts y recupera +18 Energía.'
  },
  {
    id: 'storm_dash',
    name: 'Paso Tormentoso',
    tag: 'MOVILIDAD',
    rarity: 'raro',
    color: '#38bdf8',
    desc: 'Atravesar enemigos con Dash descarga 28 de daño eléctrico y reduce cooldown 25%.'
  },
  {
    id: 'shadow_echo',
    name: 'Eco Cortante',
    tag: 'HOJA',
    rarity: 'raro',
    color: '#c084fc',
    desc: 'El 3.º golpe del combo proyecta una cuchilla sombría hacia delante.'
  },
  {
    id: 'blood_fang',
    name: 'Colmillo de Ceniza',
    tag: 'SUPERVIVENCIA',
    rarity: 'comun',
    color: '#fb7185',
    desc: 'Derrotar enemigos restaura +5 HP y aumenta tu Energía en +10.'
  },
  {
    id: 'arcane_twin',
    name: 'Lanza Gemela',
    tag: 'ARCANA',
    rarity: 'epico',
    color: '#a855f7',
    desc: 'Tu disparo arcano lanza dos proyectiles perforantes con +30% potencia.'
  },
  {
    id: 'iron_ward',
    name: 'Égida de Obsidiana',
    tag: 'DEFENSA',
    rarity: 'raro',
    color: '#94a3b8',
    desc: 'Mitiga un 20% el daño recibido y duplica el daño de ruptura de postura.'
  },
  {
    id: 'ember_orb',
    name: 'Sol Cautivo',
    tag: 'ORBITAL',
    rarity: 'legendario',
    color: '#f97316',
    desc: 'Una brasa orbitante quema a enemigos cercanos e intercepta proyectiles.'
  },
  {
    id: 'quicksilver',
    name: 'Pulso Mercurial',
    tag: 'VELOCIDAD',
    rarity: 'comun',
    color: '#2dd4bf',
    desc: '+18% velocidad de ataque y +12% velocidad de desplazamiento.'
  },
  {
    id: 'executioner',
    name: 'Sello del Verdugo',
    tag: 'CRÍTICO',
    rarity: 'legendario',
    color: '#facc15',
    desc: '+45% daño contra enemigos aturdidos o por debajo del 40% de Salud.'
  },
  {
    id: 'seraph_feather',
    name: 'Pluma de Serafín',
    tag: 'MOVILIDAD',
    rarity: 'raro',
    color: '#e0f2fe',
    desc: '+1 Salto aéreo adicional y +10% impulso vertical.'
  },
  {
    id: 'magma_heart',
    name: 'Corazón de Magma',
    tag: 'OFENSIVA',
    rarity: 'epico',
    color: '#fb923c',
    desc: 'Tus tajos aplican quemadura continua y otorgan +15% daño de arma.'
  },
  {
    id: 'pilgrim_ring',
    name: 'Anillo del Peregrino',
    tag: 'EXPLORACIÓN',
    rarity: 'comun',
    color: '#34d399',
    desc: '+20% Alcance del gancho, +20% Almas obtenidas y +1 Frasco máx. al equipar.',
    onEquip(player) {
      player.maxFlasks += 1;
      player.flasks = Math.min(player.maxFlasks, player.flasks + 1);
    }
  },
  {
    id: 'lunar_fang',
    name: 'Colmillo Lunar',
    tag: 'CRÍTICO',
    rarity: 'comun',
    color: '#818cf8',
    desc: '+12% Prob. Crítico y +22% de daño en ataques aéreos y Pogo.'
  },
  {
    id: 'iron_bastion',
    name: 'Bastión de Hierro',
    tag: 'POSTURA',
    rarity: 'comun',
    color: '#cbd5e1',
    desc: '+35% ruptura de postura enemiga y +12% mitigación de daño recibido.'
  },
  {
    id: 'abyss_compass',
    name: 'Brújula del Abismo',
    tag: 'ARCANO',
    rarity: 'raro',
    color: '#f472b6',
    desc: 'Regenera +2 Energía Arcana por segundo y +20% potencia de Subarmas.'
  },
  {
    id: 'thorn_crown',
    name: 'Corona de Espinas',
    tag: 'CONTRAATAQUE',
    rarity: 'epico',
    color: '#e11d48',
    desc: 'Mitiga 10% daño y devuelve 45 de daño y 35 de postura al atacante o al hacer Parry.'
  },
  {
    id: 'mercury_mirror',
    name: 'Espejo de Azogue',
    tag: 'ESQUIVE',
    rarity: 'raro',
    color: '#38bdf8',
    desc: 'Tu Backdash deja un espejismo etéreo que estalla infligiendo 38 de daño arcano.'
  },
  {
    id: 'eclipse_chalice',
    name: 'Cáliz del Eclipse',
    tag: 'CRÍTICO',
    rarity: 'legendario',
    color: '#f59e0b',
    desc: 'Cada impacto crítico restaura +6 Energía Arcana y reduce 0.4s tu Arte de Sangre.'
  },
  {
    id: 'bronze_bell',
    name: 'Campana de Bronce',
    tag: 'RESONANCIA',
    rarity: 'raro',
    color: '#fbbf24',
    desc: 'Cada 4.º golpe de arma desata una onda sonora de 32 de daño y revela puentes fantasma.'
  }
];

export const MINOR_PASSIVE_POOL = [
  {
    id: 'vital_essence',
    name: 'Esencia Vital',
    tag: 'PASIVA · VIDA',
    color: '#4ade80',
    desc: '+22 Salud Máxima permanente durante toda la run y cura +22 HP.',
    apply(player) {
      player.maxHp += 22;
      player.hp = Math.min(player.maxHp, player.hp + 22);
    }
  },
  {
    id: 'tempered_edge',
    name: 'Filo Templado',
    tag: 'PASIVA · HOJA',
    color: '#f87171',
    desc: '+14% Daño de arma permanente en esta Ascensión.',
    apply(player) {
      player.damageMult += 0.14;
    }
  },
  {
    id: 'ether_crystal',
    name: 'Cristal Etéreo',
    tag: 'PASIVA · ARCANO',
    color: '#38bdf8',
    desc: '+22 Energía Máxima y +16% potencia de Subarmas durante toda la run.',
    apply(player) {
      player.maxMana += 22;
      player.mana = Math.min(player.maxMana, player.mana + 22);
      player.arcaneMult += 0.16;
    }
  },
  {
    id: 'golden_eye',
    name: 'Ojo Áureo',
    tag: 'PASIVA · CRÍTICO',
    color: '#fbbf24',
    desc: '+9% Prob. Crítico y +35ms de ventana de Parry Dorado.',
    apply(player) {
      player.critChance += 0.09;
      player.parryBonusDuration = (player.parryBonusDuration || 0) + 0.035;
    }
  },
  {
    id: 'wind_sole',
    name: 'Suela del Viento',
    tag: 'PASIVA · AGILIDAD',
    color: '#2dd4bf',
    desc: '+9% Velocidad de movimiento y +10% Velocidad de ataque en toda la run.',
    apply(player) {
      player.moveSpeedBonus = (player.moveSpeedBonus || 0) + 0.09;
      player.attackSpeedBonus = (player.attackSpeedBonus || 0) + 0.10;
    }
  },
  {
    id: 'blood_vial',
    name: 'Vial Consagrado',
    tag: 'PASIVA · FRASCO',
    color: '#fb7185',
    desc: '+1 Frasco de Sangre máximo (y recarga inmediata) para esta run.',
    apply(player) {
      player.maxFlasks += 1;
      player.flasks = Math.min(player.maxFlasks, player.flasks + 1);
    }
  },
  {
    id: 'gargoyle_skin',
    name: 'Piel de Gárgola',
    tag: 'PASIVA · DEFENSA',
    color: '#94a3b8',
    desc: '+6% Mitigación acumulable de todo el daño recibido en la run (máx. 45%).',
    apply(player) {
      player.damageReduction = Math.min(0.45, (player.damageReduction || 0) + 0.06);
    }
  },
  {
    id: 'ash_fervor',
    name: 'Fervor de Ceniza',
    tag: 'PASIVA · POSTURA',
    color: '#f97316',
    desc: '+12% Ruptura de postura enemiga y +15 Energía Arcana máxima en la run.',
    apply(player) {
      player.postureBonusMult = (player.postureBonusMult || 1) + 0.12;
      player.maxMana += 15;
      player.mana = Math.min(player.maxMana, player.mana + 15);
    }
  }
];

export const RUN_ABILITY_DEFS = {
  abyss_key: {
    id: 'abyss_key',
    name: 'Llave de Basalto',
    color: '#f59e0b',
    desc: 'Abre portones sellados del Foso de Basalto y pasajes subterráneos.'
  },
  seismic_break: {
    id: 'seismic_break',
    name: 'Impacto del Crisol',
    color: '#ef4444',
    desc: 'Refuerza el Picado Sísmico ([Abajo]+[Shift]) y abre sellos rúnicos pesados.'
  },
  crimson_seal: {
    id: 'crimson_seal',
    name: 'Sello Carmesí',
    color: '#e11d48',
    desc: 'Reliquia clave de la Ciudadela: disuelve barreras de sangre en las Catacumbas y la Cumbre.'
  },
  ethereal_wings: {
    id: 'ethereal_wings',
    name: 'Alas Etéreas',
    color: '#38bdf8',
    desc: '+1 Salto aéreo adicional permanente en la run y mayor alcance de Gancho.'
  },
  dawn_crest: {
    id: 'dawn_crest',
    name: 'Emblema del Alba',
    color: '#fde047',
    desc: 'Abre el Sagrario del Alba en las Agujas Glaciares.'
  }
};

export const BLOOD_PACTS = [
  {
    id: 'pact_glass_cannon',
    name: 'Juramento de Sangre',
    costDesc: '-20 HP Máximo',
    boonDesc: '+35% Daño total permanente en la run',
    apply(player) {
      player.maxHp = Math.max(40, player.maxHp - 20);
      player.hp = Math.min(player.hp, player.maxHp);
      player.damageMult += 0.35;
    }
  },
  {
    id: 'pact_fervor',
    name: 'Cáliz de Acero',
    costDesc: '-1 Frasco de Sangre actual',
    boonDesc: '+25 Energía Máx. y +15% Prob. Crítico',
    apply(player) {
      player.flasks = Math.max(0, player.flasks - 1);
      player.maxMana += 25;
      player.mana = player.maxMana;
      player.critChance += 0.15;
    }
  },
  {
    id: 'pact_amber',
    name: 'Ceniza Ardiente',
    costDesc: 'Sacrifica 30% de tu HP actual',
    boonDesc: '+1 Reliquia aleatoria extra + 80 Almas',
    apply(player, game) {
      player.hp = Math.max(15, Math.floor(player.hp * 0.7));
      if (game) game.grantRandomRelicOrSouls(80);
    }
  }
];

export const WEAPON_ORDER = ['ash_blade', 'crimson_scythe', 'quicksilver_daggers', 'eclipse_greatsword'];

export const WEAPON_STYLES = {
  ash_blade: {
    id: 'ash_blade',
    name: 'Sable Penitente',
    tag: 'EQUILIBRIO Y EJECUCIÓN',
    color: '#fbbf24',
    damageMult: 1.0,
    speedMult: 1.0,
    reachBonus: 2,
    critBonus: 0.04,
    postureMult: 1.1,
    lifestealEvery: 0,
    artName: 'Corte del Juicio',
    artDesc: 'Arremetida con invulnerabilidad y onda dorada perforante.',
    desc: 'Espada penitente versátil: equilibrio letal, onda carmesí en el 3.º golpe y Arte [G]: Corte del Juicio.'
  },
  crimson_scythe: {
    id: 'crimson_scythe',
    name: 'Guadaña del Crisol',
    tag: 'PESO Y FUEGO SAGRADO',
    color: '#f43f5e',
    damageMult: 1.24,
    speedMult: 0.85,
    reachBonus: 14,
    critBonus: 0.06,
    postureMult: 1.7,
    lifestealEvery: 4,
    artName: 'Espiral Carmesí',
    artDesc: 'Barrido circular ígneo que destruye proyectiles y drena Salud.',
    desc: 'Gran alcance (+14px) y +70% ruptura de postura. Enciende su filo con Arcano y Arte [G]: Espiral Carmesí.'
  },
  quicksilver_daggers: {
    id: 'quicksilver_daggers',
    name: 'Dagas Centella',
    tag: 'FRENESÍ Y RELÁMPAGO',
    color: '#2dd4bf',
    damageMult: 0.86,
    speedMult: 1.32,
    reachBonus: 0,
    critBonus: 0.16,
    postureMult: 0.9,
    lifestealEvery: 0,
    artName: 'Tormenta de Azogue',
    artDesc: 'Descarga eléctrica encadenada sobre múltiples amenazas con crítico.',
    desc: 'Cadencia extrema (+32% vel.) y relámpagos cada 3 golpes. Arte [G]: Tormenta de Azogue.'
  },
  eclipse_greatsword: {
    id: 'eclipse_greatsword',
    name: 'Mandoble del Eclipse',
    tag: 'COLOSO Y PILAR SOLAR',
    color: '#f59e0b',
    damageMult: 1.38,
    speedMult: 0.78,
    reachBonus: 18,
    critBonus: 0.08,
    postureMult: 2.0,
    lifestealEvery: 0,
    artName: 'Quebrantamundos',
    artDesc: 'Estallido sísmico solar que quiebra posturas y muros secretos.',
    desc: 'Mandoble colosal (+18px alcance, x2 postura) con pilar solar en el 3.º tajo. Arte [G]: Quebrantamundos.'
  }
};

export const SUBWEAPON_ORDER = ['kunai', 'axe', 'holy_fire', 'cross', 'chrono_watch'];

export const SUBWEAPON_DEFS = {
  kunai: {
    id: 'kunai',
    name: 'Kunai Sombrío',
    tag: 'RÁPIDO',
    cost: 8,
    color: '#38bdf8',
    damage: 24,
    desc: 'Hoja arrojadiza ultraveloz (8 Arcano). Destruye proyectiles enemigos en vuelo al impactar.'
  },
  axe: {
    id: 'axe',
    name: 'Hacha de Verdugo',
    tag: 'ARCO ALTO',
    cost: 16,
    color: '#fb7185',
    damage: 44,
    desc: 'Hacha giratoria en arco elevado (16 Arcano). Perforante y letal contra amenazas aéreas.'
  },
  holy_fire: {
    id: 'holy_fire',
    name: 'Fuego de Incienso',
    tag: 'ÁREA ÍGNEA',
    cost: 18,
    color: '#f97316',
    damage: 18,
    desc: 'Ampolla consagrada (18 Arcano) que estalla al tocar el suelo dejando brasas ardientes durante 2.6s.'
  },
  cross: {
    id: 'cross',
    name: 'Cruz Bumerán',
    tag: 'IDA Y VUELTA',
    cost: 22,
    color: '#fbbf24',
    damage: 34,
    desc: 'Cruz sagrada giratoria (22 Arcano) que perfora enemigos al avanzar y regresa golpeando una segunda vez.'
  },
  chrono_watch: {
    id: 'chrono_watch',
    name: 'Cronómetro Sagrado',
    tag: 'TIEMPO ASTRAL',
    cost: 24,
    color: '#38bdf8',
    damage: 22,
    desc: 'Reliquia horológica (24 Arcano) que ralentiza un 55% a enemigos, jefes y proyectiles cercanos durante 3.2s.'
  }
};

export const RELIC_SYNERGIES = [
  {
    id: 'blood_frenzy',
    name: 'Frenesí Carmesí',
    requires: ['crimson_edge', 'blood_fang'],
    color: '#fb7185',
    desc: '+20% daño cuerpo a cuerpo y +4 HP extra al abatir enemigos.'
  },
  {
    id: 'solar_supernova',
    name: 'Supernova Solar',
    requires: ['ember_parry', 'ember_orb'],
    color: '#fbbf24',
    desc: 'Cada Parry Dorado cura +6 HP y amplifica el alcance de la onda ígnea.'
  },
  {
    id: 'arcane_tempest',
    name: 'Tempestad Arcana',
    requires: ['arcane_twin', 'quicksilver'],
    color: '#c084fc',
    desc: 'Reduce 4 el coste de Energía arcana e incrementa un 25% el daño de hechizos.'
  },
  {
    id: 'immortal_bulwark',
    name: 'Baluarte Implacable',
    requires: ['iron_ward', 'executioner'],
    color: '#38bdf8',
    desc: '+15% mitigación adicional y +30% ruptura de postura enemiga.'
  },
  {
    id: 'sky_seraph',
    name: 'Ascenso Seráfico',
    requires: ['seraph_feather', 'lunar_fang'],
    color: '#e0f2fe',
    desc: '+25% daño en ataques aéreos/pogo y cada salto aéreo recarga energía.'
  },
  {
    id: 'ember_tempest',
    name: 'Crisol Eterno',
    requires: ['magma_heart', 'ember_orb'],
    color: '#f97316',
    desc: 'Las quemaduras arden más fuerte y +15% daño total contra enemigos quemados.'
  },
  {
    id: 'arcane_pilgrim',
    name: 'Grimorio del Peregrino',
    requires: ['pilgrim_ring', 'abyss_compass'],
    color: '#34d399',
    desc: '+25% regeneración arcana y +20% daño de Subarmas en todo momento.'
  },
  {
    id: 'mirror_storm',
    name: 'Tormenta Especular',
    requires: ['storm_dash', 'mercury_mirror'],
    color: '#38bdf8',
    desc: 'Dash y Backdash descargan relámpagos dobles con +35% daño arcano.'
  },
  {
    id: 'penitent_martyr',
    name: 'Mártir Penitente',
    requires: ['thorn_crown', 'iron_bastion'],
    color: '#e11d48',
    desc: 'Duplica el reflejo de espinas y aumenta un +20% el daño de Parry Dorado.'
  },
  {
    id: 'solar_harmony',
    name: 'Armonía Solar',
    requires: ['eclipse_chalice', 'bronze_bell'],
    color: '#fbbf24',
    desc: 'Las ondas de Campana pueden asestar golpe crítico y curan +3 HP.'
  }
];

export function getActiveSynergies(relicIds) {
  const owned = new Set(Array.isArray(relicIds) ? relicIds : [...(relicIds || [])]);
  return RELIC_SYNERGIES.filter((syn) => syn.requires.every((r) => owned.has(r)));
}

export const ACHIEVEMENT_DEFS = [
  {
    id: 'first_boss',
    name: 'Matagigantes',
    rewardSouls: 120,
    desc: 'Derrota a un Guardián mayor del Averno.'
  },
  {
    id: 'flawless_boss',
    name: 'Sombra Intocable',
    rewardSouls: 250,
    desc: 'Derrota a un Jefe sin recibir daño durante su combate.'
  },
  {
    id: 'minotaur_slayer',
    name: 'Domador del Crisol',
    rewardSouls: 200,
    desc: 'Derrota al Minotauro en la Cámara de Desafío.'
  },
  {
    id: 'parry_master',
    name: 'Reflejo Dorado',
    rewardSouls: 120,
    desc: 'Ejecuta 3 Parries Dorados en una misma ascensión.'
  },
  {
    id: 'style_infernal',
    name: 'Rango Infernal',
    rewardSouls: 150,
    desc: 'Alcanza el rango de estilo INFERNAL en combate.'
  },
  {
    id: 'synergy_weaver',
    name: 'Resonancia Antigua',
    rewardSouls: 130,
    desc: 'Activa al menos una Sinergia oculta de Reliquias en una run.'
  },
  {
    id: 'pact_victor',
    name: 'Campeón del Pacto',
    rewardSouls: 280,
    desc: 'Corona la Cumbre Celestial con algún Pacto del Averno activo.'
  },
  {
    id: 'bestiary_hunter',
    name: 'Erudito del Abismo',
    rewardSouls: 180,
    desc: 'Registra al menos 8 tipos de enemigos en el Códice.'
  },
  {
    id: 'relic_hoarder',
    name: 'Portador de Reliquias',
    rewardSouls: 160,
    desc: 'Acumula al menos 5 Reliquias activas simultáneamente en una misma Ascensión.'
  },
  {
    id: 'backtrack_seeker',
    name: 'Rompedor de Sellos',
    rewardSouls: 200,
    desc: 'Desbloquea un portón o cámara secreta mediante backtracking con llaves del Averno.'
  },
  {
    id: 'quest_master',
    name: 'Cumplidor de Juramentos',
    rewardSouls: 240,
    desc: 'Completa al menos 3 Misiones del Averno durante una misma Ascensión.'
  },
  {
    id: 'elite_hunter',
    name: 'Cazador de Campeones',
    rewardSouls: 180,
    desc: 'Derrota al menos 5 Campeones Élite durante una misma Ascensión.'
  },
  {
    id: 'trial_conqueror',
    name: 'Señor de los Obeliscos',
    rewardSouls: 200,
    desc: 'Supera un Obelisco de Penitencia y reclama su Relicario.'
  },
  {
    id: 'cartographer',
    name: 'Cartógrafo del Averno',
    rewardSouls: 220,
    desc: 'Explora al menos 24 cámaras conectadas en una misma Ascensión.'
  },
  {
    id: 'eclipse_slayer',
    name: 'Conquistador del Eclipse',
    rewardSouls: 400,
    desc: 'Derrota a Seraphiel, Arconte del Eclipse, en el Trono del Sol Negro.'
  }
];
