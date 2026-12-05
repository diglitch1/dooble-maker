import type { BackSettings, Settings, SymbolSource } from './types';

export const DEFAULT_RULES = `Every two cards share exactly one picture. Be the fastest to spot it and say it out loud.

THE TOWER
Deal one card face down to each player and put the rest face up in the middle. Everyone flips their card. Spot the match between your card and the middle card, call it, and take the middle card onto your pile. The new top card is your card now. Most cards when the middle runs out wins.

THE WELL
Deal all cards except one, which goes face up in the middle. Spot the match between your top card and the middle card, call it, and put your card on the middle. First to empty their pile wins.

HOT POTATO
Each round, every player gets one card in their hand. Flip at the same time. Spot a match with another player's card, call it, and hand them your card. The last one holding all the cards loses the round.

THE POISONED GIFT
Each player gets one card face down, the rest form a pile in the middle. Flip. Spot the match between another player's card and the middle card, call it, and put the middle card on their pile. Fewest cards wins.`;

export function simpleBack(): BackSettings {
  return {
    enabled: true,
    mode: 'design',
    pictureZoom: 1,
    bg: '#3b5bdb',
    accent: '#ffd43b',
    pattern: 'dots',
    rim: false,
    rimColor: '#ffffff',
    rimWidth: 0.07,
    ring: true,
    imageId: null,
    imageScale: 0.5,
    imageY: 0,
    imageFill: false,
    imageCutout: true,
    halo: false,
    haloColor: '#ffffff',
    edgeSymbols: false,
    edgeCount: 12,
    sparkles: false,
    sparkleColor: '#ffffff',
    text: 'dooble maker',
    textColor: '#ffffff',
    font: 'fredoka',
    textSize: 0.13,
    textY: 0,
    textStroke: false,
    textStrokeColor: '#ffffff',
    textStrokeWidth: 0.12,
    subtitle: '',
    subtitleColor: '#ffffff',
    subtitle2: '',
    subtitle2Color: '#1a1d21',
  };
}

/** The look of a personalised party deck: white rim, centre portrait, pictures around it. */
export function partyBack(current: BackSettings): BackSettings {
  return {
    ...current,
    enabled: true,
    mode: 'design',
    bg: '#f2a7c3',
    accent: '#f7c3d7',
    pattern: 'none',
    rim: true,
    rimColor: '#ffffff',
    rimWidth: 0.07,
    ring: false,
    imageScale: 0.46,
    imageY: -0.1,
    imageFill: false,
    halo: true,
    haloColor: '#ffffff',
    edgeSymbols: true,
    edgeCount: 12,
    sparkles: true,
    sparkleColor: '#ffffff',
    font: 'chunky',
    textColor: '#111111',
    textSize: 0.17,
    textY: 0.14,
    textStroke: true,
    textStrokeColor: '#ffffff',
    textStrokeWidth: 0.14,
    subtitle: current.subtitle || 'ALL ABOUT',
    subtitleColor: '#ffffff',
    subtitle2: current.subtitle2 || 'YOUR NAME',
    subtitle2Color: '#111111',
  };
}

export function defaultSettings(): Settings {
  return {
    deck: {
      perCard: 6,
      maxCards: null,
      seed: 1,
      rotation: 'free',
      variety: 0.55,
      spacingMm: 1.2,
      marginMm: 3,
    },
    front: {
      shape: 'circle',
      cardMm: 85,
      bg: '#ffffff',
      border: false,
      borderColor: '#2b2d42',
      borderMm: 1.5,
      sticker: 'none',
      stickerColor: '#ffffff',
    },
    back: simpleBack(),
    cover: {
      enabled: false,
      title: 'dooble maker',
      subtitle: 'Spot the match!',
      bg: '#3b5bdb',
      ink: '#ffffff',
      font: 'fredoka',
      collage: true,
      rules: true,
      rulesText: DEFAULT_RULES,
    },
    print: {
      paper: 'a4',
      marginMm: 8,
      gapMm: 4,
      bleedMm: 1.5,
      flip: 'long',
      backShiftXMm: 0,
      backShiftYMm: 0,
      cutLines: 'front',
      alignmentSheet: false,
      pages: 'all',
    },
    cardSalt: {},
  };
}

export function newImageSymbol(file: File): SymbolSource {
  return {
    id: crypto.randomUUID(),
    name: file.name.replace(/\.[^.]+$/, ''),
    kind: 'image',
    blob: file,
    enabled: true,
    removeBg: true,
    tolerance: 18,
    clearHoles: false,
    crop: { top: 0, right: 0, bottom: 0, left: 0 },
    quarterTurns: 0,
    weight: 1,
  };
}

export function newTextSymbol(text: string): SymbolSource {
  return {
    id: crypto.randomUUID(),
    name: text,
    kind: 'text',
    text,
    textColor: '#2b2d42',
    textFont: 'fredoka',
    enabled: true,
    removeBg: false,
    tolerance: 0,
    clearHoles: false,
    crop: { top: 0, right: 0, bottom: 0, left: 0 },
    quarterTurns: 0,
    weight: 1,
  };
}

/** Fill in fields added in later versions so old saved projects keep loading. */
export function mergeSettings(saved: Partial<Settings> | null): Settings {
  const d = defaultSettings();
  if (!saved) return d;
  return {
    deck: { ...d.deck, ...saved.deck },
    front: { ...d.front, ...saved.front },
    back: { ...d.back, ...saved.back },
    cover: { ...d.cover, ...saved.cover },
    print: { ...d.print, ...saved.print },
    cardSalt: { ...(saved.cardSalt ?? {}) },
  };
}
