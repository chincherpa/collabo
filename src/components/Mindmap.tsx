import { useEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent } from 'react';
import { supabase } from '../lib/supabase';
import { useLiveTable } from '../lib/useLiveTable';
import { CATEGORY_COLOR, NOTE_COLORS, type Board, type BoardItem, type TaskDraft } from '../lib/types';

interface Props {
  projectId: string;
  onError: (msg: string) => void;
  onInfo: (msg: string) => void;
  onCreateTask: (draft: TaskDraft) => void;
}

type DragState = { id: string; kind: 'note' | 'category' };
type DropTarget =
  | { kind: 'note'; parentId: string; overId: string | null; after: boolean }
  | { kind: 'category'; overId: string; after: boolean };
/** Neue, noch nicht gespeicherte Karte: parentId = Kategorie der Notiz, null = neue Kategorie */
type Draft = { parentId: string | null; seq: number };

const ZOOM_KEY = 'collabo:mindmap-zoom';
const ZOOM_LEVELS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3];
const clampZoom = (z: number) => Math.min(ZOOM_LEVELS.at(-1)!, Math.max(ZOOM_LEVELS[0], z));

/** Sortierposition zwischen zwei Nachbarn */
function between(prev?: number, next?: number) {
  if (prev === undefined && next === undefined) return 1000;
  if (prev === undefined) return next! - 1000;
  if (next === undefined) return prev + 1000;
  return (prev + next) / 2;
}

/** Leichte, stabile „Schieflage“ pro Notiz – wie angepinnt */
function tilt(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return ((Math.abs(h) % 7) - 3) * 0.35;
}

export default function Mindmap({ projectId, onError, onInfo, onCreateTask }: Props) {
  const STORAGE_KEY = `collabo:board:${projectId}`;
  const boardsTable = useLiveTable<Board>('boards', { orderBy: 'created_at', eq: ['project_id', projectId] });
  // Alle Einträge laden und clientseitig filtern: Realtime-DELETE-Events lassen sich nicht filtern.
  const itemsTable = useLiveTable<BoardItem>('board_items', { orderBy: 'position' });

  const [boardId, setBoardId] = useState<string | null>(() => localStorage.getItem(STORAGE_KEY));
  const board = boardsTable.rows.find((b) => b.id === boardId) ?? boardsTable.rows[0];
  useEffect(() => {
    if (board) localStorage.setItem(STORAGE_KEY, board.id);
  }, [board, STORAGE_KEY]);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);

  // ------------------------------------------------------------ Zoom
  const [zoom, setZoom] = useState(() => clampZoom(Number(localStorage.getItem(ZOOM_KEY)) || 1));
  const canvasRef = useRef<HTMLDivElement>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    localStorage.setItem(ZOOM_KEY, String(zoom));
  }, [zoom]);
  const zoomStep = (dir: 1 | -1) =>
    setZoom((z) =>
      dir > 0 ? (ZOOM_LEVELS.find((l) => l > z + 0.001) ?? z) : ([...ZOOM_LEVELS].reverse().find((l) => l < z - 0.001) ?? z),
    );
  const zoomFit = () => {
    const c = canvasRef.current;
    const b = boardRef.current;
    if (!c || !b) return;
    // getBoundingClientRect liefert die gezoomte Größe → durch den aktuellen Zoom teilen
    const r = b.getBoundingClientRect();
    const w = r.width / zoom;
    const h = r.height / zoom;
    setZoom(clampZoom(Math.floor(Math.min((c.clientWidth - 2) / w, (c.clientHeight - 2) / h) * 100) / 100));
  };
  // Strg/Cmd + Mausrad (bzw. Pinch auf dem Trackpad) zoomt stufenlos
  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      setZoom((z) => clampZoom(Math.round(z * Math.exp(-e.deltaY * 0.002) * 100) / 100));
    };
    c.addEventListener('wheel', onWheel, { passive: false });
    return () => c.removeEventListener('wheel', onWheel);
  });
  const [drop, setDrop] = useState<DropTarget | null>(null);

  const { categories, notesBy } = useMemo(() => {
    const own = board ? itemsTable.rows.filter((i) => i.board_id === board.id) : [];
    const byPos = (a: BoardItem, b: BoardItem) => a.position - b.position;
    const categories = own.filter((i) => !i.parent_id).sort(byPos);
    const notesBy = new Map<string, BoardItem[]>(categories.map((c) => [c.id, []]));
    for (const i of own) if (i.parent_id) notesBy.get(i.parent_id)?.push(i);
    for (const list of notesBy.values()) list.sort(byPos);
    return { categories, notesBy };
  }, [itemsTable.rows, board]);

  // ------------------------------------------------------------ Datenzugriff
  const report = (what: string) => (res: { error: { message: string } | null }) => {
    if (res.error) onError(`${what} fehlgeschlagen: ${res.error.message}`);
  };

  const createBoard = async () => {
    const { data, error } = await supabase.from('boards').insert({ title: 'Neue Pinnwand', project_id: projectId }).select().single();
    if (error) return onError(`Anlegen fehlgeschlagen: ${error.message}`);
    boardsTable.upsert(data as Board);
    setBoardId((data as Board).id);
    setEditingTitle(true);
  };

  const updateBoard = (id: string, changes: Partial<Board>) => {
    boardsTable.patch(id, changes);
    void supabase.from('boards').update(changes).eq('id', id).then(report('Speichern'));
  };

  const deleteBoard = (b: Board) => {
    if (!confirm(`Pinnwand „${b.title}“ mit allen Karten löschen?`)) return;
    boardsTable.remove(b.id);
    itemsTable.setRows((rows) => rows.filter((i) => i.board_id !== b.id));
    void supabase.from('boards').delete().eq('id', b.id).then(report('Löschen'));
  };

  const createItem = async (fields: Pick<BoardItem, 'parent_id' | 'text' | 'color' | 'position'>) => {
    if (!board) return;
    const { data, error } = await supabase
      .from('board_items')
      .insert({ ...fields, board_id: board.id })
      .select()
      .single();
    if (error) onError(`Anlegen fehlgeschlagen: ${error.message}`);
    else itemsTable.upsert(data as BoardItem);
  };

  const updateItem = (id: string, changes: Partial<BoardItem>) => {
    itemsTable.patch(id, changes);
    void supabase.from('board_items').update(changes).eq('id', id).then(report('Speichern'));
  };

  const deleteItem = (item: BoardItem) => {
    const children = notesBy.get(item.id)?.length ?? 0;
    if (children && !confirm(`Kategorie „${item.text}“ mit ${children} Notiz(en) löschen?`)) return;
    itemsTable.setRows((rows) => rows.filter((i) => i.id !== item.id && i.parent_id !== item.id));
    void supabase.from('board_items').delete().eq('id', item.id).then(report('Löschen'));
  };

  const toKanban = (text: string, category?: BoardItem) => {
    if (!text) return;
    const [first, ...rest] = text.split('\n');
    const title = first.replace(/^[-–•\s]+/, '').trim().slice(0, 200) || 'Notiz';
    const origin = [board?.title, category?.text].filter(Boolean).join(' › ');
    onCreateTask({
      title,
      status: 'backlog',
      description: [rest.join('\n').trim(), origin && `Aus der Mindmap: ${origin}`].filter(Boolean).join('\n\n'),
    });
    onInfo(`„${title}“ im Kanban-Backlog angelegt`);
  };

  // ------------------------------------------------------------ Drag & Drop
  const endDrag = () => {
    setDrag(null);
    setDrop(null);
  };

  const handleDrop = (e: DragEvent) => {
    e.preventDefault();
    if (!drag || !drop || drop.overId === drag.id) return endDrag();
    if (drag.kind === 'note' && drop.kind === 'note') {
      const list = (notesBy.get(drop.parentId) ?? []).filter((n) => n.id !== drag.id);
      let idx = drop.overId ? list.findIndex((n) => n.id === drop.overId) : list.length;
      if (idx === -1) idx = list.length;
      else if (drop.overId && drop.after) idx += 1;
      updateItem(drag.id, { parent_id: drop.parentId, position: between(list[idx - 1]?.position, list[idx]?.position) });
    } else if (drag.kind === 'category' && drop.kind === 'category') {
      const list = categories.filter((c) => c.id !== drag.id);
      let idx = list.findIndex((c) => c.id === drop.overId);
      if (idx === -1) idx = list.length;
      else if (drop.after) idx += 1;
      updateItem(drag.id, { position: between(list[idx - 1]?.position, list[idx]?.position) });
    }
    endDrag();
  };

  const dragProps = (item: BoardItem, kind: DragState['kind']) => ({
    draggable: editingId !== item.id,
    onDragStart: (e: DragEvent) => {
      e.stopPropagation();
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', item.text);
      setDrag({ id: item.id, kind });
    },
    onDragEnd: endDrag,
  });

  // ------------------------------------------------------------ Rendering
  if (boardsTable.loading) return <div className="center-page muted">Lade …</div>;

  if (!board) {
    return (
      <div className="center-page">
        <div className="panel narrow mindmap-empty">
          <h2>Mindmap</h2>
          <p className="muted">
            Eine Pinnwand mit Kategorien (Zeilen) und Notizzetteln – zum gemeinsamen Sammeln und Strukturieren von Ideen.
          </p>
          <button className="primary" onClick={() => void createBoard()}>
            Erste Pinnwand anlegen
          </button>
        </div>
      </div>
    );
  }

  const nextCategoryPos = between(categories.at(-1)?.position);

  return (
    <div className="mindmap">
      <div className="toolbar">
        <select value={board.id} onChange={(e) => setBoardId(e.target.value)} title="Pinnwand wählen">
          {boardsTable.rows.map((b) => (
            <option key={b.id} value={b.id}>
              {b.title}
            </option>
          ))}
        </select>
        <button onClick={() => void createBoard()}>+ Neue Pinnwand</button>
        <button className="danger" onClick={() => deleteBoard(board)}>
          Pinnwand löschen
        </button>
        <span className="muted small mindmap-hint">
          Klick auf einen Zettel zum Bearbeiten · Enter speichert, Shift+Enter = neue Zeile · Zettel und Kategorien per
          Drag &amp; Drop verschieben
        </span>
        {itemsTable.error && <span className="error">{itemsTable.error}</span>}
        <div className="zoom-controls" title="Zoom (auch Strg + Mausrad)">
          <button className="icon-btn small" onClick={() => zoomStep(-1)} disabled={zoom <= ZOOM_LEVELS[0]} aria-label="Verkleinern">
            −
          </button>
          <select value={zoom} onChange={(e) => setZoom(Number(e.target.value))} aria-label="Zoomstufe">
            {!ZOOM_LEVELS.includes(zoom) && <option value={zoom}>{Math.round(zoom * 100)} %</option>}
            {ZOOM_LEVELS.map((l) => (
              <option key={l} value={l}>
                {Math.round(l * 100)} %
              </option>
            ))}
          </select>
          <button
            className="icon-btn small"
            onClick={() => zoomStep(1)}
            disabled={zoom >= ZOOM_LEVELS.at(-1)!}
            aria-label="Vergrößern"
          >
            +
          </button>
          <button onClick={zoomFit}>Einpassen</button>
          <button onClick={() => setZoom(1)}>100 %</button>
        </div>
      </div>

      <div className="pin-canvas" ref={canvasRef}>
        <div className="pin-board" ref={boardRef} style={{ zoom }}>
          <TitleCard
            board={board}
            editing={editingTitle}
            onEdit={() => setEditingTitle(true)}
            onSave={(title, subtitle) => {
              setEditingTitle(false);
              if (title && (title !== board.title || subtitle !== board.subtitle)) updateBoard(board.id, { title, subtitle });
            }}
          />

          {categories.map((cat) => {
            const notes = notesBy.get(cat.id) ?? [];
            const rowDrop = drop?.kind === 'category' && drop.overId === cat.id && drag?.id !== cat.id;
            const endTarget = drop?.kind === 'note' && drop.parentId === cat.id && drop.overId === null;
            return (
              <div
                key={cat.id}
                className={`pin-row ${rowDrop ? (drop.after ? 'drop-below' : 'drop-above') : ''} ${
                  drag?.id === cat.id ? 'dragging' : ''
                }`}
                onDragOver={(e) => {
                  if (!drag) return;
                  e.preventDefault();
                  if (drag.kind === 'category') {
                    const r = e.currentTarget.getBoundingClientRect();
                    const after = e.clientY > r.top + r.height / 2;
                    if (drop?.overId !== cat.id || drop.after !== after) setDrop({ kind: 'category', overId: cat.id, after });
                  } else if (!(drop?.kind === 'note' && drop.parentId === cat.id && drop.overId === null)) {
                    setDrop({ kind: 'note', parentId: cat.id, overId: null, after: false });
                  }
                }}
                onDrop={handleDrop}
              >
                {editingId === cat.id ? (
                  <CardEditor
                    className="pin-category"
                    text={cat.text}
                    color={cat.color}
                    onSave={(text, color) => {
                      setEditingId(null);
                      if (text && (text !== cat.text || color !== cat.color)) updateItem(cat.id, { text, color });
                    }}
                    onCancel={() => setEditingId(null)}
                    onDelete={() => {
                      setEditingId(null);
                      deleteItem(cat);
                    }}
                  />
                ) : (
                  <div
                    className="pin-category"
                    style={{ '--c': cat.color } as CSSProperties}
                    {...dragProps(cat, 'category')}
                    onClick={() => setEditingId(cat.id)}
                    title="Klicken zum Bearbeiten, ziehen zum Umsortieren"
                  >
                    {cat.text}
                  </div>
                )}

                {notes.map((n) => {
                  const dropCls =
                    drop?.kind === 'note' && drop.overId === n.id && drag?.id !== n.id
                      ? drop.after
                        ? 'drop-after'
                        : 'drop-before'
                      : '';
                  if (editingId === n.id) {
                    return (
                      <CardEditor
                        key={n.id}
                        className="pin-note"
                        text={n.text}
                        color={n.color}
                        onSave={(text, color) => {
                          setEditingId(null);
                          if (text && (text !== n.text || color !== n.color)) updateItem(n.id, { text, color });
                        }}
                        onCancel={() => setEditingId(null)}
                        onDelete={() => {
                          setEditingId(null);
                          deleteItem(n);
                        }}
                        onToKanban={(text) => toKanban(text, cat)}
                      />
                    );
                  }
                  return (
                    <div
                      key={n.id}
                      className={`pin-note ${drag?.id === n.id ? 'dragging' : ''} ${dropCls}`}
                      style={{ '--c': n.color, '--tilt': `${tilt(n.id)}deg` } as CSSProperties}
                      {...dragProps(n, 'note')}
                      onDragOver={(e) => {
                        if (drag?.kind !== 'note') return;
                        e.preventDefault();
                        e.stopPropagation();
                        const r = e.currentTarget.getBoundingClientRect();
                        const after = e.clientX > r.left + r.width / 2;
                        if (drop?.overId !== n.id || drop.after !== after)
                          setDrop({ kind: 'note', parentId: cat.id, overId: n.id, after });
                      }}
                      onDrop={handleDrop}
                      onClick={() => setEditingId(n.id)}
                    >
                      {n.text}
                    </div>
                  );
                })}

                {endTarget && <div className="pin-placeholder" />}

                {draft?.parentId === cat.id ? (
                  <CardEditor
                    key={draft.seq}
                    className="pin-note"
                    text=""
                    color={notes.at(-1)?.color ?? NOTE_COLORS[0].value}
                    placeholder="Neue Notiz …"
                    onSave={(text, color, next) => {
                      setDraft(next && text ? { parentId: cat.id, seq: Date.now() } : null);
                      if (text) void createItem({ parent_id: cat.id, text, color, position: between(notes.at(-1)?.position) });
                    }}
                    onCancel={() => setDraft(null)}
                  />
                ) : (
                  <button
                    className="pin-add"
                    title="Notiz hinzufügen"
                    onClick={() => {
                      setEditingId(null);
                      setDraft({ parentId: cat.id, seq: Date.now() });
                    }}
                  >
                    +
                  </button>
                )}
              </div>
            );
          })}

          <div className="pin-row">
            {draft?.parentId === null ? (
              <CardEditor
                className="pin-category"
                text=""
                color={CATEGORY_COLOR}
                placeholder="Neue Kategorie …"
                onSave={(text, color) => {
                  setDraft(null);
                  if (text) void createItem({ parent_id: null, text, color, position: nextCategoryPos });
                }}
                onCancel={() => setDraft(null)}
              />
            ) : (
              <button
                className="pin-add pin-add-category"
                onClick={() => {
                  setEditingId(null);
                  setDraft({ parentId: null, seq: Date.now() });
                }}
              >
                + Kategorie
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------ Titelkarte

function TitleCard({
  board,
  editing,
  onEdit,
  onSave,
}: {
  board: Board;
  editing: boolean;
  onEdit: () => void;
  onSave: (title: string, subtitle: string) => void;
}) {
  const [title, setTitle] = useState(board.title);
  const [subtitle, setSubtitle] = useState(board.subtitle);
  useEffect(() => {
    if (editing) {
      setTitle(board.title);
      setSubtitle(board.subtitle);
    }
  }, [editing, board.title, board.subtitle]);

  if (!editing) {
    return (
      <div className="pin-title" onClick={onEdit} title="Klicken zum Bearbeiten">
        <div className="pin-title-main">{board.title}</div>
        {board.subtitle && <div className="pin-title-sub">{board.subtitle}</div>}
      </div>
    );
  }

  const save = () => onSave(title.trim(), subtitle.trim());
  return (
    <form
      className="pin-title editing"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) save();
      }}
      onKeyDown={(e) => e.key === 'Escape' && onSave(board.title, board.subtitle)}
    >
      <input autoFocus value={title} maxLength={200} placeholder="Titel" onChange={(e) => setTitle(e.target.value)} />
      <input value={subtitle} maxLength={200} placeholder="Untertitel (optional)" onChange={(e) => setSubtitle(e.target.value)} />
      <button type="submit" hidden />
    </form>
  );
}

// ------------------------------------------------------------ Karten-Editor

function CardEditor({
  className,
  text: initialText,
  color: initialColor,
  placeholder,
  onSave,
  onCancel,
  onDelete,
  onToKanban,
}: {
  className: string;
  text: string;
  color: string;
  placeholder?: string;
  /** next = mit Enter abgeschlossen (für Serien-Eingabe neuer Notizen) */
  onSave: (text: string, color: string, next: boolean) => void;
  onCancel: () => void;
  onDelete?: () => void;
  onToKanban?: (text: string) => void;
}) {
  const [text, setText] = useState(initialText);
  const [color, setColor] = useState(initialColor);
  const ref = useRef<HTMLTextAreaElement>(null);
  const done = useRef(false);

  useEffect(() => {
    const t = ref.current;
    if (!t) return;
    t.focus();
    t.setSelectionRange(t.value.length, t.value.length);
  }, []);

  const finish = (fn: () => void) => {
    if (done.current) return;
    done.current = true;
    fn();
  };
  const save = (next = false) => finish(() => onSave(text.trim(), color, next));

  return (
    <div className={`${className} editing`} style={{ '--c': color } as CSSProperties}>
      <textarea
        ref={ref}
        value={text}
        maxLength={1000}
        placeholder={placeholder}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => save()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            finish(onCancel);
          } else if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            save(true);
          }
        }}
      />
      {/* mousedown verhindern, damit die Textarea den Fokus behält und kein Blur-Speichern auslöst */}
      <div className="pin-tools" onMouseDown={(e) => e.preventDefault()}>
        {NOTE_COLORS.map((c) => (
          <button
            key={c.value}
            type="button"
            className={`swatch ${c.value === color ? 'active' : ''}`}
            style={{ background: c.value }}
            title={c.name}
            onClick={() => setColor(c.value)}
          />
        ))}
        <span className="spacer" />
        {onToKanban && (
          <button type="button" className="icon-btn small" title="Als Kanban-Karte anlegen" onClick={() => onToKanban(text.trim())}>
            ▦
          </button>
        )}
        {onDelete && (
          <button type="button" className="icon-btn small danger" title="Löschen" onClick={() => finish(onDelete)}>
            🗑
          </button>
        )}
      </div>
    </div>
  );
}
