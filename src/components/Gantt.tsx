import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { STATUSES, statusLabel, type Profile, type Task } from '../lib/types';
import { dayToDate, fromDay, isoWeek, toDay, today } from '../lib/dates';
import Avatar from './Avatar';

interface Props {
  tasks: Task[];
  profiles: Map<string, Profile>;
  onOpen: (task: Task) => void;
  onChangeDates: (id: string, start: string, due: string) => void;
}

type DragMode = 'move' | 'start' | 'end';
interface Drag {
  id: string;
  mode: DragMode;
  x0: number;
  s0: number;
  e0: number;
  delta: number;
  moved: boolean;
}

const ZOOMS = [
  { label: 'Tage', dayW: 36 },
  { label: 'Wochen', dayW: 16 },
  { label: 'Monate', dayW: 6 },
];
const ROW_H = 36;
const LABEL_W = 260;

export default function Gantt({ tasks, profiles, onOpen, onChangeDates }: Props) {
  const [dayW, setDayW] = useState(() => Number(localStorage.getItem('collabo:gantt-zoom')) || 36);
  const [groupByStatus, setGroupByStatus] = useState(false);
  const [hideDone, setHideDone] = useState(false);
  const [drag, setDrag] = useState<Drag | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const now = today();

  useEffect(() => {
    localStorage.setItem('collabo:gantt-zoom', String(dayW));
  }, [dayW]);

  const dated = useMemo(() => {
    const list = tasks.filter((t) => t.start_date && t.due_date && !(hideDone && t.status === 'done'));
    const statusIdx = (t: Task) => STATUSES.findIndex((s) => s.id === t.status);
    return list.sort(
      (a, b) =>
        (groupByStatus ? statusIdx(a) - statusIdx(b) : 0) ||
        a.start_date!.localeCompare(b.start_date!) ||
        a.due_date!.localeCompare(b.due_date!) ||
        a.position - b.position,
    );
  }, [tasks, groupByStatus, hideDone]);
  const undated = tasks.filter((t) => !t.start_date || !t.due_date);

  // Sichtbarer Zeitraum – während des Ziehens eingefroren, damit nichts springt
  const rangeRef = useRef<[number, number]>([now - 7, now + 42]);
  if (!drag) {
    let min = now;
    let max = now;
    for (const t of dated) {
      min = Math.min(min, toDay(t.start_date!));
      max = Math.max(max, toDay(t.due_date!));
    }
    min -= 7;
    max = Math.max(max + 14, min + 56);
    // auf Montag ausrichten
    min -= (dayToDate(min).getUTCDay() + 6) % 7;
    rangeRef.current = [min, max];
  }
  const [minDay, maxDay] = rangeRef.current;
  const days = maxDay - minDay + 1;
  const width = days * dayW;

  // Beim ersten Anzeigen / Zoomwechsel zu "heute" scrollen
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollLeft = Math.max(0, (now - minDay) * dayW - (el.clientWidth - LABEL_W) / 3);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dayW]);

  const months = useMemo(() => {
    const res: { label: string; left: number; width: number }[] = [];
    let d = minDay;
    while (d <= maxDay) {
      const date = dayToDate(d);
      const next = Math.round(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1) / 86_400_000);
      const end = Math.min(next, maxDay + 1);
      res.push({
        label: date.toLocaleDateString('de-DE', { month: dayW < 10 ? 'short' : 'long', year: 'numeric', timeZone: 'UTC' }),
        left: (d - minDay) * dayW,
        width: (end - d) * dayW,
      });
      d = end;
    }
    return res;
  }, [minDay, maxDay, dayW]);

  const dayCells = useMemo(
    () =>
      Array.from({ length: days }, (_, i) => {
        const day = minDay + i;
        const dow = dayToDate(day).getUTCDay();
        return { day, i, dom: dayToDate(day).getUTCDate(), weekend: dow === 0 || dow === 6, monday: dow === 1 };
      }),
    [minDay, days],
  );

  const spanOf = (t: Task): [number, number] => {
    const s = toDay(t.start_date!);
    const e = toDay(t.due_date!);
    if (!drag || drag.id !== t.id) return [s, e];
    const { mode, s0, e0, delta } = drag;
    if (mode === 'move') return [s0 + delta, e0 + delta];
    if (mode === 'start') return [Math.min(s0 + delta, e0), e0];
    return [s0, Math.max(e0 + delta, s0)];
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>, t: Task) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const mode = ((e.target as HTMLElement).dataset.handle as DragMode | undefined) ?? 'move';
    setDrag({ id: t.id, mode, x0: e.clientX, s0: toDay(t.start_date!), e0: toDay(t.due_date!), delta: 0, moved: false });
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!drag) return;
    const dx = e.clientX - drag.x0;
    const delta = Math.round(dx / dayW);
    const moved = drag.moved || Math.abs(dx) > 3;
    if (delta !== drag.delta || moved !== drag.moved) setDrag({ ...drag, delta, moved });
  };
  const onPointerUp = (t: Task) => {
    if (!drag) return;
    if (!drag.moved) onOpen(t);
    else if (drag.delta !== 0) {
      const [s, e] = spanOf(t);
      onChangeDates(t.id, fromDay(s), fromDay(e));
    }
    setDrag(null);
  };

  let lastStatus: string | null = null;

  return (
    <div className="gantt">
      <div className="toolbar">
        <div className="segmented">
          {ZOOMS.map((z) => (
            <button key={z.dayW} className={dayW === z.dayW ? 'active' : ''} onClick={() => setDayW(z.dayW)}>
              {z.label}
            </button>
          ))}
        </div>
        <label className="check">
          <input type="checkbox" checked={groupByStatus} onChange={(e) => setGroupByStatus(e.target.checked)} /> Nach
          Status gruppieren
        </label>
        <label className="check">
          <input type="checkbox" checked={hideDone} onChange={(e) => setHideDone(e.target.checked)} /> Erledigte
          ausblenden
        </label>
        <span className="muted small">Balken ziehen = verschieben, Ränder ziehen = Dauer ändern, Klick = bearbeiten</span>
      </div>

      <div className="gantt-scroll" ref={scrollRef}>
        <div className="gantt-inner" style={{ width: LABEL_W + width }}>
          {/* Kopfzeile */}
          <div className="gantt-head">
            <div className="gantt-label head" style={{ width: LABEL_W }}>
              Aufgabe
            </div>
            <div className="gantt-scale" style={{ width }}>
              <div className="months">
                {months.map((m) => (
                  <div key={m.left} style={{ left: m.left, width: m.width }}>
                    {m.label}
                  </div>
                ))}
              </div>
              <div className="days">
                {dayCells.map((d) =>
                  dayW >= 20 ? (
                    <div key={d.day} className={d.weekend ? 'weekend' : ''} style={{ left: d.i * dayW, width: dayW }}>
                      {d.dom}
                    </div>
                  ) : d.monday ? (
                    <div key={d.day} style={{ left: d.i * dayW, width: dayW * 7 }}>
                      {dayW >= 10 ? `KW ${isoWeek(d.day)}` : isoWeek(d.day)}
                    </div>
                  ) : null,
                )}
              </div>
            </div>
          </div>

          {/* Zeilen */}
          <div className="gantt-body" style={{ minHeight: Math.max(dated.length, 3) * ROW_H }}>
            <div className="gantt-grid" style={{ left: LABEL_W, width }}>
              {dayW >= 10 &&
                dayCells
                  .filter((d) => d.weekend)
                  .map((d) => <div key={d.day} className="weekend" style={{ left: d.i * dayW, width: dayW }} />)}
              {dayCells
                .filter((d) => d.monday)
                .map((d) => (
                  <div key={d.day} className="week-line" style={{ left: d.i * dayW }} />
                ))}
              {now >= minDay && now <= maxDay && (
                <div className="today-line" style={{ left: (now - minDay) * dayW + dayW / 2 }} title="Heute" />
              )}
            </div>

            {dated.length === 0 && (
              <div className="gantt-empty muted">
                Noch keine Karten mit Start- und Enddatum. Lege im Kanban-Board Daten fest oder klicke unten auf eine Karte.
              </div>
            )}

            {dated.map((t) => {
              const [s, e] = spanOf(t);
              const left = (s - minDay) * dayW;
              const barW = (e - s + 1) * dayW;
              const showHeader = groupByStatus && t.status !== lastStatus;
              lastStatus = t.status;
              const assignee = t.assignee_id ? profiles.get(t.assignee_id) : undefined;
              return (
                <div key={t.id} className={`gantt-row ${showHeader ? 'group-start' : ''}`} style={{ height: ROW_H }}>
                  <div className="gantt-label" style={{ width: LABEL_W }} onClick={() => onOpen(t)}>
                    <span className="dot" style={{ background: t.color }} />
                    <span className="title">
                      {showHeader && <span className="group-tag">{statusLabel(t.status)}</span>}
                      {t.title}
                    </span>
                    <Avatar profile={assignee} size={20} />
                  </div>
                  <div className="gantt-track" style={{ width }}>
                    <div
                      className={`bar ${t.status === 'done' ? 'done' : ''} ${drag?.id === t.id ? 'active' : ''}`}
                      style={{ left, width: barW, background: t.color }}
                      onPointerDown={(ev) => onPointerDown(ev, t)}
                      onPointerMove={onPointerMove}
                      onPointerUp={() => onPointerUp(t)}
                      onPointerCancel={() => setDrag(null)}
                      title={`${t.title}\n${t.start_date} – ${t.due_date} · ${t.progress} %`}
                    >
                      <div className="bar-progress" style={{ width: `${t.progress}%` }} />
                      <div className="handle left" data-handle="start" />
                      <span className="bar-label">{barW > 60 ? t.title : ''}</span>
                      <div className="handle right" data-handle="end" />
                    </div>
                    {barW <= 60 && (
                      <span className="bar-outside-label" style={{ left: left + barW + 6 }}>
                        {t.title}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {undated.length > 0 && (
        <div className="undated">
          <strong>Ohne Zeitraum ({undated.length}):</strong>
          {undated.map((t) => (
            <button
              key={t.id}
              className="chip"
              style={{ borderColor: t.color }}
              title="Zeitraum festlegen (heute + 7 Tage) – danach im Diagramm anpassen"
              onClick={() => {
                const s = t.start_date ? toDay(t.start_date) : t.due_date ? Math.min(now, toDay(t.due_date)) : now;
                const e = t.due_date ? toDay(t.due_date) : s + 6;
                onChangeDates(t.id, fromDay(s), fromDay(e));
              }}
            >
              <span className="dot" style={{ background: t.color }} />
              {t.title}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
