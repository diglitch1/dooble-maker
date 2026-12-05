import type { Settings, SymbolSource } from './types';

export const DEFAULT_RULES = `Every two cards share exactly one picture. Be the fastest to spot it and say it out loud.

THE TOWER
Deal one card face down to each player and put the rest face up in the middle. Everyone flips their card. Spot the match between your card and the middle card, call it, and take the middle card onto your pile. The new top card is your card now. Most cards when the middle runs out wins.

THE WELL
Deal all cards except one, which goes face up in the middle. Spot the match between your top card and the middle card, call it, and put your card on the middle. First to empty their pile wins.

HOT POTATO
Each round, every player gets one card in their hand. Flip at the same time. Spot a match with another player's card, call it, and hand them your card. The last one holding all the cards loses the round.

THE POISONED GIFT
Each player gets one card face down, the rest form a pile in the middle. Flip. Spot the match between another player's card and the middle card, call it, and put the middle card on their pile. Fewest cards wins.`;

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
    back: {
      enabled: true,
      bg: '#3b5bdb',
      accent: '#ffd43b',
      pattern: 'dots',
      imageId: null,
      imageScale: 0.5,
      imageFill: false,
      text: 'Dobby Dooble',
      textColor: '#ffffff',
      font: 'fredoka',
      textSize: 0.13,
      textPos: 'center',
      ring: true,
    },
    cover: {
      enabled: false,
      title: 'Dobby Dooble',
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
