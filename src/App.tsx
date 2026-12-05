import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { mergeSettings, newImageSymbol, newTextSymbol, partyBack, simpleBack } from './defaults';
import { findBadPair, planDeck } from './lib/plane';
import { PackClient } from './lib/packClient';
import type { PackTask } from './lib/pack.worker';
import type { PackOptions, Placement } from './lib/packer';
import { processKey, processSymbol, type Processed, type ProcessOptions } from './lib/process';
import { dilateMask, type Mask } from './lib/cutout';
import { backExclusions, renderBack, renderCover, renderRules, type CardLayout, type EdgeSymbols } from './lib/render';
import type { EncodedImage } from './lib/pdf';
import { pdfPageCount, sheetOptions } from './lib/sheets';
import { sheetLayout, PAPERS } from './lib/paper';
import { hashSeed, makeShuffle, mulberry32 } from './lib/rng';
import { loadAsset, loadSettings, loadSymbols, saveAsset, saveSettings, saveSymbols } from './lib/storage';
import { FONTS, type Settings, type SymbolSource } from './types';
import { PictureLibrary } from './components/PictureLibrary';
import { PictureEditor } from './components/PictureEditor';
import { BackPanel, bestPerCard, CoverPanel, deckMessage, DeckPanel, FrontPanel, PrintPanel } from './components/Panels';
import { Preview } from './components/Preview';
import { Section } from './components/ui';

export interface ProcEntry {
  key: string;
  result?: Processed;
  error?: string;
}

const BACK_ASSET = 'back-image';

async function canvasBytes(c: HTMLCanvasElement, type: 'image/png' | 'image/jpeg', quality?: number): Promise<Uint8Array> {
  const blob = await new Promise<Blob | null>((res) => c.toBlob(res, type, quality));
  if (!blob) throw new Error('Could not encode an image for the PDF.');
  return new Uint8Array(await blob.arrayBuffer());
}

async function loadFonts() {
  try {
    await Promise.all(Object.values(FONTS).map((f) => document.fonts.load(`700 40px ${f.css}`)));
    await document.fonts.load(`500 40px ${FONTS.fredoka.css}`);
  } catch {
    /* fall back to system fonts */
  }
}

export default function App() {
  const [settings, setSettings] = useState<Settings>(() => mergeSettings(loadSettings()));
  const [symbols, setSymbols] = useState<SymbolSource[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [fontsReady, setFontsReady] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [backBlob, setBackBlob] = useState<Blob | null>(null);
  const [backImage, setBackImage] = useState<HTMLCanvasElement | ImageBitmap | null>(null);
  const [backMask, setBackMask] = useState<Mask | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState<string | null>(null);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);

  // Processed pictures and packed layouts live in refs; a counter re-renders on change.
  const proc = useRef(new Map<string, ProcEntry>());
  const layouts = useRef(new Map<string, Placement[]>());
  const [, setTick] = useState(0);
  const rerender = useCallback(() => setTick((t) => t + 1), []);
  const packer = useRef(new PackClient());

  // ---- load saved project -------------------------------------------------
  useEffect(() => {
    loadFonts().then(() => setFontsReady(true));
    (async () => {
      try {
        const saved = await loadSymbols();
        // Keep anything dropped in while the saved project was still loading.
        setSymbols((prev) => [...saved, ...prev.filter((p) => !saved.some((s) => s.id === p.id))]);
        setLoaded(true);
      } catch {
        // Never save over a project we could not read.
        setError('Could not open the saved project in this browser storage. Changes will not be saved this time.');
        return;
      }
      try {
        const blob = await loadAsset(BACK_ASSET);
        if (blob) setBackBlob(blob);
      } catch {
        /* back picture missing or unreadable: just start without it */
      }
    })();
  }, []);

  useEffect(() => {
    if (!loaded) return;
    const t = setTimeout(() => saveSymbols(symbols).catch(() => setError('Could not save pictures in this browser. They will be gone after a reload.')), 400);
    return () => clearTimeout(t);
  }, [symbols, loaded]);

  useEffect(() => {
    const t = setTimeout(() => saveSettings(settings), 300);
    return () => clearTimeout(t);
  }, [settings]);

  // ---- centre picture of the back: cut out, or used as is ---------------------
  const backCutout = settings.back.mode === 'design' && settings.back.imageCutout && !settings.back.imageFill;
  useEffect(() => {
    if (!backBlob) {
      setBackImage(null);
      setBackMask(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        let img: HTMLCanvasElement | ImageBitmap;
        let mask: Mask | null = null;
        if (backCutout) {
          const src = { ...newImageSymbol(new File([backBlob], 'back')), id: 'back' };
          const r = await processSymbol(src, { sticker: 'none', stickerColor: '#ffffff' });
          img = r.canvas;
          mask = dilateMask(r.mask, 2);
        } else img = await createImageBitmap(backBlob);
        if (!cancelled) {
          setBackImage(img);
          setBackMask(mask);
        }
      } catch {
        if (!cancelled) setError('That back picture could not be read.');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [backBlob, backCutout]);

  // ---- process pictures (one at a time, the one being edited first) ----------
  const procOpts: ProcessOptions = useMemo(
    () => ({ sticker: settings.front.sticker, stickerColor: settings.front.stickerColor }),
    [settings.front.sticker, settings.front.stickerColor],
  );

  useEffect(() => {
    if (!fontsReady) return;
    let cancelled = false;
    const queue = [...symbols].sort((a, b) => (a.id === editing ? -1 : b.id === editing ? 1 : 0));
    (async () => {
      for (const s of queue) {
        if (cancelled) return;
        const key = processKey(s, procOpts);
        if (proc.current.get(s.id)?.key === key) continue;
        let entry: ProcEntry;
        try {
          entry = { key, result: await processSymbol(s, procOpts) };
        } catch (e) {
          entry = { key, error: e instanceof Error ? e.message : 'Could not process this picture.' };
        }
        if (cancelled) return;
        proc.current.set(s.id, entry);
        rerender();
        await new Promise((r) => setTimeout(r, 0));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [symbols, procOpts, editing, fontsReady, rerender]);

  // Forget processed results of deleted pictures.
  useEffect(() => {
    const ids = new Set(symbols.map((s) => s.id));
    for (const id of proc.current.keys()) if (!ids.has(id)) proc.current.delete(id);
  }, [symbols]);

  // ---- plan the deck ---------------------------------------------------------
  const enabled = symbols.filter((s) => s.enabled);
  const pendingCount = enabled.filter((s) => proc.current.get(s.id)?.key !== processKey(s, procOpts)).length;
  // Pictures that have never been processed yet (fresh imports). Re-processing ones keep
  // their previous result on screen until the new one is ready, so the preview never blinks.
  const fresh = enabled.filter((s) => !proc.current.has(s.id)).length;
  const withResult = enabled.filter((s) => proc.current.get(s.id)?.result);
  const withResultKey = withResult.map((s) => proc.current.get(s.id)!.key + s.weight).join('|');
  const { deck, front } = settings;

  const lastPlan = useRef<{ plan: ReturnType<typeof planDeck>; ready: SymbolSource[] } | null>(null);
  const planState = useMemo(() => {
    // While a batch of new pictures is coming in, keep showing the previous deck.
    if (fresh > 0) return lastPlan.current;
    if (withResult.length === 0) return null;
    const shuffle = makeShuffle(mulberry32(hashSeed(deck.seed, 7)));
    const p = planDeck(deck.perCard, withResult.length, deck.maxCards, shuffle);
    return p.cards.length >= 2 ? { plan: p, ready: withResult } : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [withResultKey, fresh > 0, deck.perCard, deck.maxCards, deck.seed]);
  lastPlan.current = planState;
  const plan = planState?.plan ?? null;
  const ready = planState?.ready ?? withResult;
  const readyKey = ready.map((s) => (proc.current.get(s.id)?.key ?? '') + s.weight).join('|');

  const packOpts: PackOptions = useMemo(
    () => ({
      shape: front.shape,
      margin: deck.marginMm / front.cardMm,
      spacing: deck.spacingMm / front.cardMm,
      rotation: deck.rotation,
      variety: deck.variety,
    }),
    [front.shape, front.cardMm, deck.marginMm, deck.spacingMm, deck.rotation, deck.variety],
  );

  const tasks: PackTask[] = useMemo(() => {
    if (!plan) return [];
    return plan.cards.map((symIdx, i) => {
      const items = symIdx.map((k) => {
        const r = proc.current.get(ready[k].id)?.result;
        if (!r) return { mask: { w: 1, h: 1, data: new Uint8Array(1) }, aspect: 1, coverage: 1, weight: 1 };
        return { mask: r.mask, aspect: r.aspect, coverage: r.coverage, weight: ready[k].weight };
      });
      const salt = settings.cardSalt[i] ?? 0;
      const seed = hashSeed(deck.seed, i, salt);
      const key = JSON.stringify([symIdx.map((k) => (proc.current.get(ready[k].id)?.key ?? '') + ready[k].weight), packOpts, seed]);
      return { key, items, seed, opts: packOpts };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan, readyKey, packOpts, settings.cardSalt, deck.seed]);

  const collageTask: PackTask | null = useMemo(() => {
    if (!settings.cover.enabled || !settings.cover.collage || ready.length === 0) return null;
    const pick = ready.filter((s) => proc.current.get(s.id)?.result).slice(0, 24);
    const items = pick.map((s) => {
      const r = proc.current.get(s.id)!.result!;
      return { mask: r.mask, aspect: r.aspect, coverage: r.coverage, weight: s.weight };
    });
    const opts: PackOptions = { shape: 'circle', margin: 0.03, spacing: 0.01, rotation: deck.rotation, variety: 0.35, grid: 200 };
    return { key: 'cover:' + JSON.stringify([pick.map((s) => proc.current.get(s.id)!.key + s.weight), opts, deck.seed]), items, seed: deck.seed, opts };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.cover.enabled, settings.cover.collage, readyKey, deck.rotation, deck.seed]);

  const { back } = settings;
  const edgeTask: PackTask | null = useMemo(() => {
    if (!back.enabled || back.mode !== 'design' || !back.edgeSymbols || !plan || !fontsReady) return null;
    const used = [...new Set(plan.cards.flat())].map((k) => ready[k]).filter((s) => proc.current.get(s.id)?.result);
    const pick = makeShuffle(mulberry32(hashSeed(deck.seed, 99)))(used).slice(0, back.edgeCount);
    if (!pick.length) return null;
    const items = pick.map((s) => {
      const r = proc.current.get(s.id)!.result!;
      return { mask: r.mask, aspect: r.aspect, coverage: r.coverage, weight: s.weight };
    });
    const centre = backBlob && backImage ? { aspect: backImage.width / backImage.height, mask: backMask } : null;
    const opts: PackOptions = {
      shape: front.shape,
      margin: (back.rim ? back.rimWidth : 0) + 0.03,
      spacing: 0.018,
      rotation: deck.rotation,
      variety: 0.35,
      grid: 160,
      exclude: backExclusions(back, front.shape, centre),
    };
    return { key: 'edge:' + JSON.stringify([pick.map((s) => proc.current.get(s.id)!.key + s.weight), opts, deck.seed]), items, seed: hashSeed(deck.seed, 98), opts, ids: pick.map((s) => s.id) } as PackTask & { ids: string[] };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [back, plan, readyKey, front.shape, deck.rotation, deck.seed, backImage, backMask, backBlob, fontsReady]);

  // ---- pack in the worker, only what is not cached ---------------------------
  useEffect(() => {
    const all = [...tasks, ...(collageTask ? [collageTask] : []), ...(edgeTask ? [edgeTask] : [])];
    // Keep the cache bounded: drop layouts no current card uses.
    if (layouts.current.size > 600) {
      const keep = new Set(all.map((t) => t.key));
      for (const k of [...layouts.current.keys()]) if (!keep.has(k)) layouts.current.delete(k);
    }
    const missing = all.filter((t) => !layouts.current.has(t.key));
    if (!missing.length) return;
    const t = setTimeout(() => {
      packer.current
        .run(missing, (key, placements) => {
          layouts.current.set(key, placements);
          rerender();
        })
        .catch((e) => setError(e.message));
    }, 150);
    return () => clearTimeout(t);
  }, [tasks, collageTask, edgeTask, rerender]);

  const cards: (CardLayout | null)[] = plan
    ? plan.cards.map((symbols, i) => {
        const pl = layouts.current.get(tasks[i]?.key);
        return pl ? { symbols, placements: pl } : null;
      })
    : [];
  const pictures: (Processed | undefined)[] = ready.map((s) => proc.current.get(s.id)?.result);
  const packed = cards.filter(Boolean).length;
  const collageReady = !collageTask || layouts.current.has(collageTask.key);
  const edgeReady = !edgeTask || layouts.current.has(edgeTask.key);
  const allPacked = plan != null && packed === plan.cards.length && collageReady && edgeReady && pendingCount === 0;
  const verified = useMemo(() => (plan ? findBadPair(plan.cards) === null : false), [plan]);
  const usedIds = useMemo(() => new Set(plan ? plan.cards.flat().map((k) => ready[k]?.id) : []), [plan, readyKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- back and cover previews ----------------------------------------------
  const usedPictures = useMemo(
    () => [...usedIds].map((id) => proc.current.get(id)?.result).filter(Boolean) as Processed[],
    [usedIds],
  );
  const edgePlacements = edgeTask ? layouts.current.get(edgeTask.key) ?? null : null;
  const edge: EdgeSymbols | null = useMemo(() => {
    if (!edgeTask || !edgePlacements) return null;
    const ids = (edgeTask as PackTask & { ids: string[] }).ids;
    return { placements: edgePlacements, pictures: ids.map((id) => proc.current.get(id)!.result!) };
  }, [edgeTask, edgePlacements]);
  const backPreview = useMemo(
    () => (settings.back.enabled && fontsReady ? renderBack(420, 0, settings.back, front.shape, backBlob ? backImage : null, usedPictures, edge) : null),
    [settings.back, front.shape, backImage, backBlob, usedPictures, fontsReady, edge],
  );
  const collage = collageTask ? layouts.current.get(collageTask.key) ?? null : null;
  const collagePictures = useMemo(() => ready.map((s) => proc.current.get(s.id)?.result).filter(Boolean).slice(0, 24) as Processed[], [readyKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const coverInfo = { cards: plan?.cards.length ?? 0, perCard: deck.perCard, collage, collagePictures };
  const coverPreview = useMemo(() => {
    if (!settings.cover.enabled || !fontsReady) return null;
    const p = PAPERS[settings.print.paper];
    return renderCover(600, (600 * p.h) / p.w, settings.cover, coverInfo);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.cover, settings.print.paper, collage, collagePictures, plan, fontsReady]);
  const rulesPreview = useMemo(() => {
    if (!settings.cover.enabled || !settings.cover.rules || !fontsReady) return null;
    const p = PAPERS[settings.print.paper];
    return renderRules(600, (600 * p.h) / p.w, settings.cover);
  }, [settings.cover, settings.print.paper, fontsReady]);

  // ---- actions -----------------------------------------------------------------
  const update =
    <K extends keyof Settings>(k: K) =>
    (patch: Partial<Settings[K]>) =>
      setSettings((s) => ({ ...s, [k]: { ...(s[k] as object), ...patch } }));

  const addFiles = (files: File[]) => {
    setSymbols((prev) => {
      const next = [...prev, ...files.map(newImageSymbol)];
      // First import: pick the deck size that fits the pictures.
      if (prev.length === 0) setSettings((s) => ({ ...s, deck: { ...s.deck, perCard: bestPerCard(next.length) } }));
      return next;
    });
  };

  const setBack = async (file: File | null) => {
    try {
      if (file) await createImageBitmap(file); // validate before keeping it
      setBackBlob(file);
      await saveAsset(BACK_ASSET, file);
    } catch {
      setError('That back picture could not be read.');
    }
  };

  const applyBackPreset = (preset: 'simple' | 'party') =>
    setSettings((st) => {
      const keep = { text: st.back.text, subtitle: st.back.subtitle, subtitle2: st.back.subtitle2, enabled: true };
      return { ...st, back: preset === 'party' ? partyBack(st.back) : { ...simpleBack(), ...keep } };
    });

  const reshuffle = (i: number) => setSettings((s) => ({ ...s, cardSalt: { ...s.cardSalt, [i]: (s.cardSalt[i] ?? 0) + 1 } }));

  useEffect(() => () => void (pdfUrl && URL.revokeObjectURL(pdfUrl)), [pdfUrl]);

  const exportPdf = async () => {
    if (!plan || !allPacked) return;
    setError(null);
    setExporting('Preparing pictures');
    try {
      const encoded: (EncodedImage | null)[] = [];
      const used = new Set(plan.cards.flat());
      for (let i = 0; i < pictures.length; i++) {
        const p = pictures[i];
        if (!p || !used.has(i)) {
          encoded.push(null);
          continue;
        }
        encoded.push(p.hasAlpha ? { bytes: await canvasBytes(p.canvas, 'image/png'), kind: 'png' } : { bytes: await canvasBytes(p.canvas, 'image/jpeg', 0.92), kind: 'jpg' });
        setExporting(`Preparing pictures ${i + 1}/${pictures.length}`);
      }
      const { print } = settings;
      let back: EncodedImage | null = null;
      if (settings.back.enabled) {
        const px = Math.round((front.cardMm / 25.4) * 300);
        const cv = renderBack(px, print.bleedMm / front.cardMm, settings.back, front.shape, backBlob ? backImage : null, usedPictures, edge);
        back = { bytes: await canvasBytes(cv, 'image/jpeg', 0.92), kind: 'jpg' };
      }
      let cover: EncodedImage | null = null;
      let rules: EncodedImage | null = null;
      if (settings.cover.enabled) {
        const p = PAPERS[print.paper];
        const w = Math.round((p.w / 25.4) * 200);
        const h = Math.round((p.h / 25.4) * 200);
        cover = { bytes: await canvasBytes(renderCover(w, h, settings.cover, coverInfo), 'image/jpeg', 0.9), kind: 'jpg' };
        if (settings.cover.rules) rules = { bytes: await canvasBytes(renderRules(w, h, settings.cover), 'image/jpeg', 0.92), kind: 'jpg' };
      }
      setExporting('Building PDF');
      const { buildPdf } = await import('./lib/pdf');
      const bytes = await buildPdf({ cards: cards as CardLayout[], pictures: encoded, settings, back, cover, rules }, (d, t) =>
        setExporting(`Building PDF, sheet ${d}/${t}`),
      );
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/pdf' }));
      setPdfUrl(url);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${(settings.cover.title || settings.back.text || 'dooble-maker').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'dooble-maker'}.pdf`;
      a.click();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not build the PDF.');
    } finally {
      setExporting(null);
    }
  };

  // ---- view --------------------------------------------------------------------
  const msg = deckMessage(deck.perCard, ready.length || enabled.length, deck.maxCards);
  const layout = sheetLayout(sheetOptions(settings));
  const pages = plan ? pdfPageCount(settings, plan.cards.length) : 0;
  const editIndex = symbols.findIndex((s) => s.id === editing);
  const editSymbol = editIndex >= 0 ? symbols[editIndex] : null;
  const step = (d: number) => symbols.length && setEditing(symbols[(editIndex + d + symbols.length) % symbols.length].id);

  return (
    <div className="app">
      <header className="app__header">
        <h1>dooble maker</h1>
        <p className="app__tagline">Your own spot-the-match card game: every two cards share exactly one picture. Everything stays in your browser.</p>
      </header>

      <div className="workspace">
        <aside className="panel">
          <Section title="1. Pictures" hint={symbols.length ? `${enabled.length} selected` : undefined} open>
            <PictureLibrary
              symbols={symbols}
              proc={proc.current}
              usedIds={usedIds}
              onAddFiles={addFiles}
              onAddWord={(t) => setSymbols((p) => [...p, newTextSymbol(t)])}
              onToggle={(id, on) => setSymbols((p) => p.map((s) => (s.id === id ? { ...s, enabled: on } : s)))}
              onEdit={setEditing}
              onClear={() => setSymbols([])}
            />
          </Section>
          <Section title="2. Deck" hint={`${deck.perCard} per card`} open>
            <p className={`note note--${msg.kind}`}>{msg.text}</p>
            <DeckPanel s={deck} update={update('deck')} count={enabled.length} />
          </Section>
          <Section title="3. Card front" hint={`${front.shape === 'circle' ? 'round' : front.shape}, ${front.cardMm} mm`}>
            <FrontPanel s={front} update={update('front')} />
          </Section>
          <Section title="4. Card back" hint={settings.back.enabled ? 'on' : 'off'}>
            <BackPanel s={settings.back} update={update('back')} hasImage={!!backBlob} onImage={setBack} onPreset={applyBackPreset} />
          </Section>
          <Section title="5. Cover" hint={settings.cover.enabled ? 'on' : 'off'}>
            <CoverPanel s={settings.cover} update={update('cover')} />
          </Section>
          <Section title="6. Print" hint={PAPERS[settings.print.paper].label.split(' ')[0]}>
            <PrintPanel settings={settings} update={update('print')} />
          </Section>
        </aside>

        <main className="stage">
          <div className="stage__bar">
            <div className="stage__info">
              {plan ? (
                <>
                  <strong>
                    {plan.cards.length} cards, {deck.perCard} pictures each
                  </strong>
                  <span className="muted">
                    {layout.perSheet > 0 ? `${Math.ceil(plan.cards.length / layout.perSheet)} sheets, ${pages} PDF pages` : 'does not fit the paper'}
                    {verified && ' · every pair checked'}
                  </span>
                </>
              ) : pendingCount > 0 ? (
                <span className="muted">Preparing pictures, {enabled.length - pendingCount} of {enabled.length} done</span>
              ) : (
                <span className="muted">Add at least 7 pictures (or words) to make a deck.</span>
              )}
            </div>
            <div className="row">
              {pdfUrl && !exporting && (
                <a className="link" href={pdfUrl} target="_blank" rel="noreferrer">
                  Open last PDF
                </a>
              )}
              <button type="button" className="btn btn--primary" disabled={!allPacked || !!exporting || layout.perSheet === 0} onClick={exportPdf}>
                {exporting ??
                  (!plan || allPacked
                    ? 'Download PDF'
                    : pendingCount > 0
                      ? `Updating pictures, ${pendingCount} left`
                      : packed < plan.cards.length
                        ? `Arranging cards ${packed}/${plan.cards.length}`
                        : 'Arranging cover')}
              </button>
            </div>
          </div>
          {error && (
            <p className="note note--error" role="alert">
              {error}{' '}
              <button type="button" className="link" onClick={() => setError(null)}>
                Dismiss
              </button>
            </p>
          )}
          {plan ? (
            <Preview cards={cards} pictures={pictures} settings={settings} back={backPreview} cover={coverPreview} rules={rulesPreview} onReshuffle={reshuffle} />
          ) : (
            <div className="empty">
              <p>Your cards show up here.</p>
              <p className="muted">Tip: 6 pictures per card needs 31 pictures, 8 per card needs 57. Words work as pictures too.</p>
            </div>
          )}
        </main>
      </div>

      {editSymbol && (
        <PictureEditor
          key={editSymbol.id}
          symbol={editSymbol}
          entry={proc.current.get(editSymbol.id)}
          onChange={(next) => setSymbols((p) => p.map((s) => (s.id === next.id ? next : s)))}
          onDelete={() => {
            setSymbols((p) => p.filter((s) => s.id !== editSymbol.id));
            setEditing(null);
          }}
          onClose={() => setEditing(null)}
          onPrev={() => step(-1)}
          onNext={() => step(1)}
        />
      )}
      <footer className="app__footer">dooble maker. Free, and your pictures never leave this browser.</footer>
    </div>
  );
}
