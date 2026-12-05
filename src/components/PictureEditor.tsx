import { useEffect, useState } from 'react';
import { FONTS, type FontKey, type SymbolSource } from '../types';
import type { ProcEntry } from '../App';
import { CanvasView, drawContain } from './CanvasView';
import { Color, Select, Slider, Toggle } from './ui';

function checker(g: CanvasRenderingContext2D, w: number, h: number) {
  const s = 10;
  for (let y = 0; y < h; y += s)
    for (let x = 0; x < w; x += s) {
      g.fillStyle = ((x + y) / s) % 2 ? '#e9ecef' : '#ffffff';
      g.fillRect(x, y, s, s);
    }
}

export function PictureEditor({
  symbol,
  entry,
  onChange,
  onDelete,
  onClose,
  onPrev,
  onNext,
}: {
  symbol: SymbolSource;
  entry: ProcEntry | undefined;
  onChange: (next: SymbolSource) => void;
  onDelete: () => void;
  onClose: () => void;
  onPrev: () => void;
  onNext: () => void;
}) {
  const [showOriginal, setShowOriginal] = useState(false);
  const [origUrl, setOrigUrl] = useState<string | null>(null);
  const set = <K extends keyof SymbolSource>(k: K, v: SymbolSource[K]) => onChange({ ...symbol, [k]: v });

  useEffect(() => {
    if (!symbol.blob) return;
    const u = URL.createObjectURL(symbol.blob);
    setOrigUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [symbol.blob]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Arrow keys belong to sliders, fields and selects when one has focus.
      const tag = (e.target as HTMLElement)?.tagName;
      if (e.key !== 'Escape' && (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA')) return;
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft') onPrev();
      if (e.key === 'ArrowRight') onNext();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, onPrev, onNext]);

  const isImage = symbol.kind === 'image';
  const cropSlider = (side: keyof SymbolSource['crop'], label: string) => (
    <Slider label={label} value={symbol.crop[side]} min={0} max={45} unit=" %" onChange={(v) => set('crop', { ...symbol.crop, [side]: v })} />
  );

  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label={`Adjust ${symbol.name}`} onClick={onClose}>
      <div className="modal__box" onClick={(e) => e.stopPropagation()}>
        <div className="modal__head">
          <button type="button" className="btn btn--ghost" onClick={onPrev} aria-label="Previous picture">
            Prev
          </button>
          <input className="modal__name" value={symbol.name} onChange={(e) => set('name', e.target.value)} aria-label="Name" />
          <button type="button" className="btn btn--ghost" onClick={onNext} aria-label="Next picture">
            Next
          </button>
          <button type="button" className="btn" onClick={onClose}>
            Done
          </button>
        </div>
        <div className="modal__body">
          <div className="editor__preview">
            {showOriginal && origUrl ? (
              <img src={origUrl} alt="Original" />
            ) : entry?.result ? (
              <CanvasView
                width={320}
                height={320}
                draw={(g, w, h) => {
                  checker(g, w, h);
                  drawContain(g, entry.result!.canvas, w, h, 12);
                }}
              />
            ) : entry?.error ? (
              <p className="note note--error">{entry.error}</p>
            ) : (
              <span className="spinner" />
            )}
            {isImage && (
              <label className="toggle">
                <input type="checkbox" checked={showOriginal} onChange={(e) => setShowOriginal(e.target.checked)} />
                <span>Show original</span>
              </label>
            )}
            <p className="field__hint">The checkerboard shows what gets cut away. Only the kept part is used for sizing.</p>
          </div>
          <div className="editor__controls">
            <Toggle label="Use in the deck" checked={symbol.enabled} onChange={(v) => set('enabled', v)} />
            {isImage ? (
              <>
                <Toggle
                  label="Remove background"
                  hint="Cuts away the plain background around the picture, starting from its edges."
                  checked={symbol.removeBg}
                  onChange={(v) => set('removeBg', v)}
                />
                {symbol.removeBg && (
                  <>
                    <Slider
                      label="Strength"
                      hint="Higher removes more shades similar to the background. Lower it if parts of the picture vanish."
                      value={symbol.tolerance}
                      min={0}
                      max={60}
                      onChange={(v) => set('tolerance', v)}
                    />
                    <Toggle
                      label="Also clear enclosed gaps"
                      hint="Removes background colour inside the picture too, like the hole in a donut."
                      checked={symbol.clearHoles}
                      onChange={(v) => set('clearHoles', v)}
                    />
                  </>
                )}
                <details className="sub">
                  <summary>Crop and rotate</summary>
                  {cropSlider('top', 'Cut from top')}
                  {cropSlider('bottom', 'Cut from bottom')}
                  {cropSlider('left', 'Cut from left')}
                  {cropSlider('right', 'Cut from right')}
                  <div className="row">
                    <button type="button" className="btn" onClick={() => set('quarterTurns', (symbol.quarterTurns + 3) % 4)}>
                      Turn left
                    </button>
                    <button type="button" className="btn" onClick={() => set('quarterTurns', (symbol.quarterTurns + 1) % 4)}>
                      Turn right
                    </button>
                  </div>
                </details>
              </>
            ) : (
              <>
                <label className="field">
                  <span className="field__label">Word</span>
                  <input type="text" maxLength={24} value={symbol.text ?? ''} onChange={(e) => onChange({ ...symbol, text: e.target.value, name: e.target.value })} />
                </label>
                <Color label="Text colour" value={symbol.textColor ?? '#000000'} onChange={(v) => set('textColor', v)} />
                <Select
                  label="Font"
                  value={symbol.textFont ?? 'fredoka'}
                  options={(Object.keys(FONTS) as FontKey[]).map((k) => ({ value: k, label: FONTS[k].label }))}
                  onChange={(v) => set('textFont', v)}
                />
              </>
            )}
            <Slider
              label="Size on cards"
              hint="Relative to the other pictures. Sizes are already balanced by how much ink each picture has."
              value={symbol.weight}
              min={0.6}
              max={1.5}
              step={0.05}
              format={(v) => `${Math.round(v * 100)} %`}
              onChange={(v) => set('weight', v)}
            />
            <button
              type="button"
              className="link link--danger"
              onClick={() => {
                if (confirm(`Remove "${symbol.name}" from the project?`)) onDelete();
              }}
            >
              Remove this picture
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
