import type { CardShape, RotationMode } from './lib/packer';
import type { FlipEdge, PaperSize } from './lib/paper';

export type FontKey = 'fredoka' | 'sans' | 'serif' | 'mono';

export const FONTS: Record<FontKey, { label: string; css: string }> = {
  fredoka: { label: 'Rounded', css: '"Fredoka", ui-rounded, system-ui, sans-serif' },
  sans: { label: 'Clean', css: 'system-ui, "Segoe UI", Roboto, Helvetica, Arial, sans-serif' },
  serif: { label: 'Classic', css: 'Georgia, "Times New Roman", serif' },
  mono: { label: 'Typewriter', css: 'ui-monospace, "Cascadia Mono", Menlo, Consolas, monospace' },
};

export interface Crop {
  /** percent cut from each side, 0..45 */
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface SymbolSource {
  id: string;
  name: string;
  kind: 'image' | 'text';
  blob?: Blob;
  text?: string;
  textColor?: string;
  textFont?: FontKey;
  enabled: boolean;
  removeBg: boolean;
  /** 0..100 */
  tolerance: number;
  clearHoles: boolean;
  crop: Crop;
  /** quarter turns applied before anything else */
  quarterTurns: number;
  /** size preference, 1 = normal */
  weight: number;
}

export type StickerEdge = 'none' | 'thin' | 'thick';

export interface DeckSettings {
  perCard: number;
  /** null = as many as possible */
  maxCards: number | null;
  seed: number;
  rotation: RotationMode;
  /** 0..1 */
  variety: number;
  spacingMm: number;
  marginMm: number;
}

export interface FrontSettings {
  shape: CardShape;
  cardMm: number;
  bg: string;
  border: boolean;
  borderColor: string;
  borderMm: number;
  sticker: StickerEdge;
  stickerColor: string;
}

export type BackPattern = 'none' | 'dots' | 'stripes' | 'checker' | 'rings' | 'sunburst' | 'symbols';

export interface BackSettings {
  enabled: boolean;
  bg: string;
  accent: string;
  pattern: BackPattern;
  /** id of an uploaded picture in the asset store */
  imageId: string | null;
  /** share of the card width, 0.1..1 */
  imageScale: number;
  imageFill: boolean;
  text: string;
  textColor: string;
  font: FontKey;
  /** share of the card width */
  textSize: number;
  textPos: 'center' | 'top' | 'bottom';
  ring: boolean;
}

export interface CoverSettings {
  enabled: boolean;
  title: string;
  subtitle: string;
  bg: string;
  ink: string;
  font: FontKey;
  collage: boolean;
  rules: boolean;
  rulesText: string;
}

export type PageSelection = 'all' | 'fronts' | 'backs';
export type CutLines = 'front' | 'both' | 'none';

export interface PrintSettings {
  paper: PaperSize;
  marginMm: number;
  gapMm: number;
  bleedMm: number;
  flip: FlipEdge;
  backShiftXMm: number;
  backShiftYMm: number;
  cutLines: CutLines;
  alignmentSheet: boolean;
  pages: PageSelection;
}

export interface Settings {
  deck: DeckSettings;
  front: FrontSettings;
  back: BackSettings;
  cover: CoverSettings;
  print: PrintSettings;
  /** per-card reshuffle counters, keyed by card index */
  cardSalt: Record<number, number>;
}
