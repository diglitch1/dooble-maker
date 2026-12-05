import { useRef } from 'react';
import { DECK_OPTIONS, cardsAvailable } from '../lib/plane';
import { PAPERS, sheetLayout, type PaperSize } from '../lib/paper';
import { sheetOptions } from '../lib/sheets';
import { DEFAULT_RULES } from '../defaults';
import { FONTS, type BackPattern, type FontKey, type Settings } from '../types';
import { Color, Field, NumberInput, Segmented, Select, Slider, Toggle } from './ui';

type Update<K extends keyof Settings> = (patch: Partial<Settings[K]>) => void;

const fontOptions = (Object.keys(FONTS) as FontKey[]).map((k) => ({ value: k, label: FONTS[k].label }));

/** Largest deck the pictures can fill completely, or the smallest one if there are few. */
export function bestPerCard(count: number): number {
  const full = DECK_OPTIONS.filter((o) => o.symbols <= count);
  return (full.length ? full[full.length - 1] : DECK_OPTIONS[0]).perCard;
}

export function DeckPanel({ s, update, count }: { s: Settings['deck']; update: Update<'deck'>; count: number }) {
  return (
    <>
      <Select
        label="Pictures per card"
        hint="Every option guarantees that any two cards share exactly one picture."
        value={String(s.perCard)}
        options={DECK_OPTIONS.map((o) => ({
          value: String(o.perCard),
          label: `${o.perCard} per card: needs ${o.symbols} pictures, makes ${o.cards} cards`,
        }))}
        onChange={(v) => update({ perCard: Number(v) })}
      />
      {count > 0 && (
        <div className="row">
          <button type="button" className="chip" onClick={() => update({ perCard: bestPerCard(count) })}>
            Best fit for my {count} pictures
          </button>
        </div>
      )}
      <NumberInput
        label="Limit number of cards"
        hint="0 means as many as possible. Fewer cards still all match each other."
        value={s.maxCards ?? 0}
        min={0}
        max={133}
        onChange={(v) => update({ maxCards: v > 0 ? v : null })}
      />
      <Segmented
        label="Picture rotation"
        value={s.rotation}
        options={[
          { value: 'free', label: 'Any angle' },
          { value: 'tilt', label: 'Slight tilt' },
          { value: 'none', label: 'Upright' },
        ]}
        onChange={(v) => update({ rotation: v })}
      />
      <Slider
        label="Size differences"
        hint="How much bigger the largest picture on a card is than the smallest. More makes the game harder."
        value={s.variety}
        min={0}
        max={1}
        step={0.05}
        format={(v) => (v < 0.15 ? 'none' : v < 0.45 ? 'small' : v < 0.75 ? 'medium' : 'big')}
        onChange={(v) => update({ variety: v })}
      />
      <Slider label="Space between pictures" value={s.spacingMm} min={0.3} max={5} step={0.1} unit=" mm" onChange={(v) => update({ spacingMm: v })} />
      <Slider label="Space to the card edge" value={s.marginMm} min={0} max={10} step={0.5} unit=" mm" onChange={(v) => update({ marginMm: v })} />
      <div className="row">
        <button type="button" className="btn" onClick={() => update({ seed: (s.seed % 1_000_000) + 1 })}>
          Shuffle everything
        </button>
        <span className="muted">Click a single card in the preview to reshuffle just that one.</span>
      </div>
    </>
  );
}

export function deckMessage(perCard: number, count: number, maxCards: number | null): { kind: 'ok' | 'warn' | 'error'; text: string } {
  const o = DECK_OPTIONS.find((d) => d.perCard === perCard)!;
  if (count === 0) return { kind: 'warn', text: `Add pictures to start. ${perCard} per card needs ${o.symbols} pictures.` };
  const cap = (n: number) => (maxCards ? Math.min(maxCards, n) : n);
  if (count < o.symbols) {
    const avail = cardsAvailable(perCard, count);
    if (avail < 2)
      return { kind: 'error', text: `${count} pictures are too few for ${perCard} per card (needs ${o.symbols}). Pick fewer per card or add pictures.` };
    return {
      kind: 'warn',
      text: `${o.symbols - count} picture${o.symbols - count > 1 ? 's' : ''} short of a full deck, so you get ${cap(avail)} cards instead of ${cap(o.cards)}. Add more pictures or words to complete it.`,
    };
  }
  if (count > o.symbols)
    return {
      kind: 'ok',
      text: `${cap(o.cards)} cards. ${count - o.symbols} picture${count - o.symbols > 1 ? 's are' : ' is'} spare (marked in the list). Untick pictures to choose which ones are left out.`,
    };
  return { kind: 'ok', text: `Perfect fit: ${cap(o.cards)} cards, every picture used.` };
}

export function FrontPanel({ s, update }: { s: Settings['front']; update: Update<'front'> }) {
  return (
    <>
      <Segmented
        label="Card shape"
        value={s.shape}
        options={[
          { value: 'circle', label: 'Round' },
          { value: 'rounded', label: 'Rounded square' },
          { value: 'square', label: 'Square' },
        ]}
        onChange={(v) => update({ shape: v })}
      />
      <Slider
        label={s.shape === 'circle' ? 'Card diameter' : 'Card width'}
        value={s.cardMm}
        min={40}
        max={140}
        unit=" mm"
        onChange={(v) => update({ cardMm: v })}
      />
      <div className="row">
        <Color label="Card colour" value={s.bg} onChange={(v) => update({ bg: v })} />
      </div>
      <Toggle label="Border" checked={s.border} onChange={(v) => update({ border: v })} />
      {s.border && (
        <div className="row">
          <Color label="Border colour" value={s.borderColor} onChange={(v) => update({ borderColor: v })} />
          <Slider label="Width" value={s.borderMm} min={0.3} max={5} step={0.1} unit=" mm" onChange={(v) => update({ borderMm: v })} />
        </div>
      )}
      <Segmented
        label="Sticker edge"
        hint="An outline around every picture. Looks great on coloured cards."
        value={s.sticker}
        options={[
          { value: 'none', label: 'None' },
          { value: 'thin', label: 'Thin' },
          { value: 'thick', label: 'Thick' },
        ]}
        onChange={(v) => update({ sticker: v })}
      />
      {s.sticker !== 'none' && <Color label="Edge colour" value={s.stickerColor} onChange={(v) => update({ stickerColor: v })} />}
    </>
  );
}

export function BackPanel({
  s,
  update,
  hasImage,
  onImage,
}: {
  s: Settings['back'];
  update: Update<'back'>;
  hasImage: boolean;
  onImage: (file: File | null) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const patterns: { value: BackPattern; label: string }[] = [
    { value: 'none', label: 'Plain' },
    { value: 'dots', label: 'Dots' },
    { value: 'stripes', label: 'Stripes' },
    { value: 'checker', label: 'Checker' },
    { value: 'rings', label: 'Rings' },
    { value: 'sunburst', label: 'Sunburst' },
    { value: 'symbols', label: 'Your pictures' },
  ];
  return (
    <>
      <Toggle label="Print a back side" hint="Adds a back page after every sheet, for double-sided printing." checked={s.enabled} onChange={(v) => update({ enabled: v })} />
      {s.enabled && (
        <>
          <div className="row">
            <Color label="Background" value={s.bg} onChange={(v) => update({ bg: v })} />
            <Color label="Pattern" value={s.accent} onChange={(v) => update({ accent: v })} />
          </div>
          <Select label="Pattern" value={s.pattern} options={patterns} onChange={(v) => update({ pattern: v })} />
          <Toggle label="Inner ring" checked={s.ring} onChange={(v) => update({ ring: v })} />
          <Field label="Picture or logo">
            <div className="row">
              <button type="button" className="btn" onClick={() => fileRef.current?.click()}>
                {hasImage ? 'Replace picture' : 'Upload picture'}
              </button>
              {hasImage && (
                <button type="button" className="link" onClick={() => onImage(null)}>
                  Remove
                </button>
              )}
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onImage(f);
                e.target.value = '';
              }}
            />
          </Field>
          {hasImage && (
            <>
              <Toggle label="Fill the whole back" checked={s.imageFill} onChange={(v) => update({ imageFill: v })} />
              {!s.imageFill && (
                <Slider label="Picture size" value={s.imageScale} min={0.1} max={1} step={0.05} format={(v) => `${Math.round(v * 100)} %`} onChange={(v) => update({ imageScale: v })} />
              )}
            </>
          )}
          <Field label="Text">
            <input type="text" value={s.text} maxLength={40} placeholder="e.g. the name of your deck" onChange={(e) => update({ text: e.target.value })} />
          </Field>
          {s.text.trim() && (
            <>
              <div className="row">
                <Color label="Text colour" value={s.textColor} onChange={(v) => update({ textColor: v })} />
                <Select label="Font" value={s.font} options={fontOptions} onChange={(v) => update({ font: v })} />
              </div>
              <Slider label="Text size" value={s.textSize} min={0.05} max={0.3} step={0.01} format={(v) => `${Math.round(v * 100)} %`} onChange={(v) => update({ textSize: v })} />
              <Segmented
                label="Text position"
                value={s.textPos}
                options={[
                  { value: 'top', label: 'Top' },
                  { value: 'center', label: 'Middle' },
                  { value: 'bottom', label: 'Bottom' },
                ]}
                onChange={(v) => update({ textPos: v })}
              />
            </>
          )}
        </>
      )}
    </>
  );
}

export function CoverPanel({ s, update }: { s: Settings['cover']; update: Update<'cover'> }) {
  return (
    <>
      <Toggle label="Add a cover page" hint="A full page at the start of the PDF, with title and a collage of your pictures." checked={s.enabled} onChange={(v) => update({ enabled: v })} />
      {s.enabled && (
        <>
          <Field label="Title">
            <input type="text" value={s.title} maxLength={40} onChange={(e) => update({ title: e.target.value })} />
          </Field>
          <Field label="Subtitle">
            <input type="text" value={s.subtitle} maxLength={60} onChange={(e) => update({ subtitle: e.target.value })} />
          </Field>
          <div className="row">
            <Color label="Background" value={s.bg} onChange={(v) => update({ bg: v })} />
            <Color label="Text" value={s.ink} onChange={(v) => update({ ink: v })} />
            <Select label="Font" value={s.font} options={fontOptions} onChange={(v) => update({ font: v })} />
          </div>
          <Toggle label="Picture collage" checked={s.collage} onChange={(v) => update({ collage: v })} />
          <Toggle label="Rules on the back of the cover" checked={s.rules} onChange={(v) => update({ rules: v })} />
          {s.rules && (
            <Field label="Rules text" hint="Lines in CAPITALS become headings.">
              <textarea rows={8} value={s.rulesText} onChange={(e) => update({ rulesText: e.target.value })} />
              <button type="button" className="link" onClick={() => update({ rulesText: DEFAULT_RULES })}>
                Reset to the default rules
              </button>
            </Field>
          )}
        </>
      )}
    </>
  );
}

export function PrintPanel({ settings, update }: { settings: Settings; update: Update<'print'> }) {
  const s = settings.print;
  const l = sheetLayout(sheetOptions(settings));
  const duplex = settings.back.enabled;
  return (
    <>
      <Select
        label="Paper"
        value={s.paper}
        options={(Object.keys(PAPERS) as PaperSize[]).map((k) => ({ value: k, label: PAPERS[k].label }))}
        onChange={(v) => update({ paper: v })}
      />
      <p className={`note${l.perSheet === 0 ? ' note--error' : ''}`}>
        {l.perSheet === 0 ? 'The card does not fit on this paper.' : `${l.perSheet} cards per sheet (${l.cols} x ${l.rows}).`}
      </p>
      <div className="grid2">
        <NumberInput label="Page margin" value={s.marginMm} min={0} max={30} step={0.5} unit="mm" onChange={(v) => update({ marginMm: v })} />
        <NumberInput label="Gap between cards" value={s.gapMm} min={0} max={30} step={0.5} unit="mm" onChange={(v) => update({ gapMm: v })} />
      </div>
      <Select
        label="Cut lines"
        value={s.cutLines}
        options={[
          { value: 'front', label: 'On the fronts' },
          { value: 'both', label: 'On fronts and backs' },
          { value: 'none', label: 'None' },
        ]}
        onChange={(v) => update({ cutLines: v })}
      />
      {duplex && (
        <>
          <Segmented
            label="Double-sided: flip on"
            hint="Match your printer's duplex setting. Long edge is the usual default."
            value={s.flip}
            options={[
              { value: 'long', label: 'Long edge' },
              { value: 'short', label: 'Short edge' },
            ]}
            onChange={(v) => update({ flip: v })}
          />
          <Slider
            label="Bleed"
            hint="The back is printed this much larger than the card, so a slightly off printer leaves no white rim."
            value={s.bleedMm}
            min={0}
            max={4}
            step={0.5}
            unit=" mm"
            onChange={(v) => update({ bleedMm: v })}
          />
          <Toggle
            label="Add an alignment test sheet"
            hint="Print it first: it shows how far your printer shifts the back side."
            checked={s.alignmentSheet}
            onChange={(v) => update({ alignmentSheet: v })}
          />
          <Field label="Back shows up shifted" hint="Seen from the front, read off the test sheet. Right and down are positive.">
            <div className="grid2">
              <NumberInput label="Right" value={s.backShiftXMm} min={-15} max={15} step={0.5} unit="mm" onChange={(v) => update({ backShiftXMm: v })} />
              <NumberInput label="Down" value={s.backShiftYMm} min={-15} max={15} step={0.5} unit="mm" onChange={(v) => update({ backShiftYMm: v })} />
            </div>
          </Field>
          <Select
            label="Pages in the PDF"
            hint="No duplex printer? Print the fronts, put the stack back in, then print the backs."
            value={s.pages}
            options={[
              { value: 'all', label: 'Fronts and backs (double-sided)' },
              { value: 'fronts', label: 'Fronts only' },
              { value: 'backs', label: 'Backs only' },
            ]}
            onChange={(v) => update({ pages: v })}
          />
        </>
      )}
    </>
  );
}
