import { useRef, useState, type DragEvent } from 'react';
import type { SymbolSource } from '../types';
import type { ProcEntry } from '../App';
import { CanvasView, drawContain } from './CanvasView';

const ACCEPT = 'image/png,image/jpeg,image/webp,image/gif,image/avif,image/bmp';

function isImage(f: File) {
  return f.type.startsWith('image/') && f.type !== 'image/svg+xml';
}

export function PictureLibrary({
  symbols,
  proc,
  usedIds,
  onAddFiles,
  onAddWord,
  onToggle,
  onEdit,
  onClear,
}: {
  symbols: SymbolSource[];
  proc: Map<string, ProcEntry>;
  usedIds: Set<string>;
  onAddFiles: (files: File[]) => void;
  onAddWord: (text: string) => void;
  onToggle: (id: string, enabled: boolean) => void;
  onEdit: (id: string) => void;
  onClear: () => void;
}) {
  const [drag, setDrag] = useState(false);
  const [word, setWord] = useState('');
  const [skipped, setSkipped] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const dirRef = useRef<HTMLInputElement>(null);

  const take = (list: FileList | File[] | null) => {
    const files = [...(list ?? [])];
    const ok = files.filter(isImage);
    setSkipped(files.length - ok.length);
    if (ok.length) onAddFiles(ok.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })));
  };

  /** Folders dropped from a file manager: walk them for pictures. */
  const onDrop = async (e: DragEvent) => {
    e.preventDefault();
    setDrag(false);
    const items = [...e.dataTransfer.items];
    const entries = items.map((i) => i.webkitGetAsEntry?.()).filter(Boolean) as FileSystemEntry[];
    if (!entries.some((en) => en.isDirectory)) return take(e.dataTransfer.files);
    const out: File[] = [];
    const walk = async (en: FileSystemEntry): Promise<void> => {
      if (en.isFile) {
        out.push(await new Promise<File>((res, rej) => (en as FileSystemFileEntry).file(res, rej)));
      } else if (en.isDirectory) {
        const reader = (en as FileSystemDirectoryEntry).createReader();
        let batch: FileSystemEntry[];
        do {
          batch = await new Promise<FileSystemEntry[]>((res, rej) => reader.readEntries(res, rej));
          for (const b of batch) await walk(b);
        } while (batch.length);
      }
    };
    for (const en of entries) await walk(en);
    take(out);
  };

  const enabled = symbols.filter((s) => s.enabled).length;

  return (
    <div className="library">
      <div
        className={`dropzone${drag ? ' dropzone--active' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={onDrop}
      >
        <p className="dropzone__title">Drop pictures or a whole folder here</p>
        <p className="dropzone__hint">PNG, JPG, WebP. White or plain backgrounds are cut away automatically.</p>
        <div className="row">
          <button type="button" className="btn" onClick={() => fileRef.current?.click()}>
            Choose pictures
          </button>
          <button type="button" className="btn" onClick={() => dirRef.current?.click()}>
            Choose folder
          </button>
        </div>
        <input ref={fileRef} type="file" accept={ACCEPT} multiple hidden onChange={(e) => (take(e.target.files), (e.target.value = ''))} />
        <input
          ref={dirRef}
          type="file"
          multiple
          hidden
          {...({ webkitdirectory: '' } as Record<string, string>)}
          onChange={(e) => (take(e.target.files), (e.target.value = ''))}
        />
      </div>
      {skipped > 0 && <p className="note note--warn">Skipped {skipped} file{skipped > 1 ? 's' : ''} that {skipped > 1 ? 'are' : 'is'} not a picture.</p>}

      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          if (word.trim()) onAddWord(word.trim());
          setWord('');
        }}
      >
        <input className="grow" type="text" value={word} maxLength={24} placeholder="Or add a word as a symbol, e.g. a name" onChange={(e) => setWord(e.target.value)} />
        <button type="submit" className="btn" disabled={!word.trim()}>
          Add word
        </button>
      </form>

      {symbols.length > 0 && (
        <>
          <div className="row row--between">
            <span className="muted">
              {enabled} of {symbols.length} selected. Click a picture to adjust it.
            </span>
            <button
              type="button"
              className="link"
              onClick={() => {
                if (confirm('Remove all pictures from this project?')) onClear();
              }}
            >
              Remove all
            </button>
          </div>
          <ul className="tiles">
            {symbols.map((s) => {
              const p = proc.get(s.id);
              const unused = s.enabled && p?.result && !usedIds.has(s.id);
              return (
                <li key={s.id} className={`tile${s.enabled ? '' : ' tile--off'}`}>
                  <button type="button" className="tile__img" onClick={() => onEdit(s.id)} title={`Adjust ${s.name}`}>
                    {p?.result ? (
                      <CanvasView width={76} height={76} draw={(g, w, h) => drawContain(g, p.result!.canvas, w, h, 4)} />
                    ) : p?.error ? (
                      <span className="tile__err">!</span>
                    ) : (
                      <span className="spinner" aria-label="Processing" />
                    )}
                  </button>
                  <label className="tile__check" title={s.enabled ? 'Use this picture' : 'Not used'}>
                    <input type="checkbox" checked={s.enabled} onChange={(e) => onToggle(s.id, e.target.checked)} />
                  </label>
                  {unused && <span className="tile__badge">spare</span>}
                  {p?.error && <span className="tile__badge tile__badge--err">error</span>}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}
