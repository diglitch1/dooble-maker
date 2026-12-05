import { sheetLayout, type SheetOptions } from './paper';
import type { Settings } from '../types';

/** Kept apart from pdf.ts so the UI can use it without loading pdf-lib. */
export function sheetOptions(s: Settings): SheetOptions {
  return { ...s.print, cardMm: s.front.cardMm };
}

export function pdfPageCount(s: Settings, cards: number): number {
  const l = sheetLayout(sheetOptions(s));
  const duplex = s.back.enabled;
  const sheets = l.perSheet > 0 ? Math.ceil(cards / l.perSheet) : 0;
  const perSheet = duplex ? (s.print.pages === 'all' ? 2 : 1) : 1;
  let pages = sheets * perSheet;
  if (s.cover.enabled) pages += duplex ? perSheet : s.cover.rules ? 2 : 1;
  if (duplex && s.print.alignmentSheet) pages += perSheet;
  return pages;
}
