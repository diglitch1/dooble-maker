import { useState } from 'react';
import type { Processed } from '../lib/process';
import { drawFront, shapePath, type CardLayout } from '../lib/render';
import { backSlot, sheetLayout } from '../lib/paper';
import { sheetOptions } from '../lib/sheets';
import type { Settings } from '../types';
import { CanvasView } from './CanvasView';

type Tab = 'cards' | 'back' | 'cover' | 'sheet';

export function Preview({
  cards,
  pictures,
  settings,
  back,
  cover,
  rules,
  onReshuffle,
}: {
  cards: (CardLayout | null)[];
  pictures: (Processed | undefined)[];
  settings: Settings;
  back: HTMLCanvasElement | null;
  cover: HTMLCanvasElement | null;
  rules: HTMLCanvasElement | null;
  onReshuffle: (index: number) => void;
}) {
  const [tab, setTab] = useState<Tab>('cards');
  const [cardPx, setCardPx] = useState(170);
  const { front } = settings;

  const tabs: { id: Tab; label: string; show: boolean }[] = [
    { id: 'cards', label: `Cards (${cards.length})`, show: true },
    { id: 'back', label: 'Back', show: settings.back.enabled },
    { id: 'cover', label: 'Cover', show: settings.cover.enabled },
    { id: 'sheet', label: 'Print sheet', show: true },
  ];
  const active = tabs.find((t) => t.id === tab && t.show) ? tab : 'cards';

  const drawBack = (g: CanvasRenderingContext2D, x: number, y: number, size: number, rotate = false) => {
    if (!back) return;
    g.save();
    shapePath(g, front.shape, x, y, size);
    g.clip();
    if (rotate) {
      g.translate(x + size / 2, y + size / 2);
      g.rotate(Math.PI);
      g.translate(-(x + size / 2), -(y + size / 2));
    }
    g.drawImage(back, x, y, size, size);
    g.restore();
  };

  return (
    <div className="preview">
      <div className="tabs" role="tablist">
        {tabs
          .filter((t) => t.show)
          .map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={active === t.id} className={active === t.id ? 'is-active' : ''} onClick={() => setTab(t.id)}>
              {t.label}
            </button>
          ))}
        {active === 'cards' && (
          <label className="zoom">
            <span className="muted">Zoom</span>
            <input type="range" min={110} max={320} value={cardPx} onChange={(e) => setCardPx(Number(e.target.value))} />
          </label>
        )}
      </div>

      {active === 'cards' && (
        <div className="cards" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${cardPx}px, 1fr))` }}>
          {cards.map((card, i) => (
            <div key={i} className="card">
              {card ? (
                <CanvasView
                  width={cardPx}
                  height={cardPx}
                  className="card__canvas"
                  title="Click to reshuffle this card"
                  onClick={() => onReshuffle(i)}
                  draw={(g, w) => drawFront(g, 1, 1, w - 2, card, pictures, front)}
                />
              ) : (
                <div className="card__pending" style={{ width: cardPx, height: cardPx, borderRadius: front.shape === 'circle' ? '50%' : front.shape === 'rounded' ? '12%' : 0 }}>
                  <span className="spinner" />
                </div>
              )}
              <span className="card__num">{i + 1}</span>
            </div>
          ))}
        </div>
      )}

      {active === 'back' && back && (
        <div className="pair">
          <figure>
            <CanvasView width={300} height={300} draw={(g, w) => drawBack(g, 1, 1, w - 2)} />
            <figcaption>Back</figcaption>
          </figure>
          {cards[0] && (
            <figure>
              <CanvasView width={300} height={300} draw={(g, w) => drawFront(g, 1, 1, w - 2, cards[0]!, pictures, front)} />
              <figcaption>Front</figcaption>
            </figure>
          )}
        </div>
      )}

      {active === 'cover' && cover && (
        <div className="pair">
          <figure>
            <CanvasView width={300} height={(300 * cover.height) / cover.width} className="page" draw={(g, w, h) => g.drawImage(cover, 0, 0, w, h)} />
            <figcaption>Cover</figcaption>
          </figure>
          {rules && (
            <figure>
              <CanvasView width={300} height={(300 * rules.height) / rules.width} className="page" draw={(g, w, h) => g.drawImage(rules, 0, 0, w, h)} />
              <figcaption>Back of the cover</figcaption>
            </figure>
          )}
        </div>
      )}

      {active === 'sheet' && <SheetPreview settings={settings} cards={cards} pictures={pictures} drawBack={drawBack} />}
    </div>
  );
}

function SheetPreview({
  settings,
  cards,
  pictures,
  drawBack,
}: {
  settings: Settings;
  cards: (CardLayout | null)[];
  pictures: (Processed | undefined)[];
  drawBack: (g: CanvasRenderingContext2D, x: number, y: number, size: number, rotate?: boolean) => void;
}) {
  const o = sheetOptions(settings);
  const l = sheetLayout(o);
  const W = 300;
  const k = W / l.pageW;
  const H = l.pageH * k;
  if (l.perSheet === 0) return <p className="note note--error">The card does not fit on this paper.</p>;

  const page = (g: CanvasRenderingContext2D) => {
    g.fillStyle = '#fff';
    g.fillRect(0, 0, W, H);
  };
  return (
    <>
      <div className="pair">
        <figure>
          <CanvasView
            width={W}
            height={H}
            className="page"
            draw={(g) => {
              page(g);
              l.slots.forEach((sl, i) => {
                const c = cards[i];
                if (c) drawFront(g, sl.x * k, sl.y * k, o.cardMm * k, c, pictures, settings.front);
              });
            }}
          />
          <figcaption>Sheet 1, front</figcaption>
        </figure>
        {settings.back.enabled && (
          <figure>
            <CanvasView
              width={W}
              height={H}
              className="page"
              draw={(g) => {
                page(g);
                l.slots.forEach((sl, i) => {
                  if (!cards[i]) return;
                  const b = backSlot(sl, o);
                  drawBack(g, b.x * k, b.y * k, o.cardMm * k, b.rotate180);
                });
              }}
            />
            <figcaption>Sheet 1, back (as printed)</figcaption>
          </figure>
        )}
      </div>
      <p className="muted center">
        Print at <strong>100 % / actual size</strong>, never "fit to page".
        {settings.back.enabled && ` Double-sided, flip on the ${settings.print.flip} edge.`}
      </p>
    </>
  );
}
