import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from './supabase';

type Row = { id: string | number };

interface Options<T> {
  orderBy?: string;
  ascending?: boolean;
  limit?: number;
  /**
   * Einfacher Gleichheitsfilter. Gilt serverseitig für die Abfrage; Realtime-Events werden clientseitig
   * gefiltert, weil sich DELETE-Events nicht filtern lassen und Zeilen den Filter per UPDATE verlassen können.
   */
  eq?: [column: string, value: string];
  onInsert?: (row: T) => void;
  /** Bei jedem Realtime-Event (auch DELETE) */
  onChange?: () => void;
  /** false → nichts laden/abonnieren (z. B. solange noch kein Projekt gewählt ist) */
  enabled?: boolean;
}

/**
 * Lädt eine Tabelle und hält sie per Supabase Realtime synchron.
 * Die Daten werden erst nach erfolgreichem Abo geladen (und nach jedem Reconnect erneut),
 * damit zwischen Laden und Abo keine Änderungen verloren gehen.
 */
export function useLiveTable<T extends Row>(table: string, opts: Options<T> = {}) {
  const { orderBy, ascending = true, limit, eq, enabled = true } = opts;
  const [eqCol, eqVal] = eq ?? [];
  const [rows, setRows] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const onInsertRef = useRef(opts.onInsert);
  const onChangeRef = useRef(opts.onChange);
  const loadRef = useRef<(() => Promise<void>) | null>(null);
  useEffect(() => {
    onInsertRef.current = opts.onInsert;
    onChangeRef.current = opts.onChange;
  });

  useEffect(() => {
    setRows([]);
    setLoading(enabled);
    loadRef.current = null;
    if (!enabled) return;
    let active = true;

    const load = async () => {
      let q = supabase.from(table).select('*');
      if (eqCol && eqVal) q = q.eq(eqCol, eqVal);
      if (orderBy) q = q.order(orderBy, { ascending });
      if (limit) q = q.limit(limit);
      const { data, error } = await q;
      if (!active) return;
      if (error) setError(error.message);
      else {
        setRows((data ?? []) as T[]);
        setError(null);
      }
      setLoading(false);
    };
    loadRef.current = load;

    const channel = supabase
      .channel(`live:${table}:${eqVal ?? 'all'}:${Math.random().toString(36).slice(2, 8)}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table },
        (payload) => {
          onChangeRef.current?.();
          if (payload.eventType === 'DELETE') {
            const id = (payload.old as Partial<T>).id;
            setRows((prev) => prev.filter((r) => r.id !== id));
            return;
          }
          const rec = payload.new as T;
          if (eqCol && eqVal && (rec as Record<string, unknown>)[eqCol] !== eqVal) {
            // Gehört (nicht mehr) zum Filter → ggf. entfernen
            setRows((prev) => prev.filter((r) => r.id !== rec.id));
            return;
          }
          setRows((prev) => upsertInto(prev, rec));
          if (payload.eventType === 'INSERT') onInsertRef.current?.(rec);
        },
      )
      .subscribe((status) => {
        // Bei Fehlern trotzdem laden, damit die App ohne Realtime zumindest statisch funktioniert.
        if (status === 'SUBSCRIBED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') void load();
      });

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [table, eqCol, eqVal, orderBy, ascending, limit, enabled]);

  const upsert = useCallback((row: T) => setRows((prev) => upsertInto(prev, row)), []);
  const patch = useCallback(
    (id: T['id'], changes: Partial<T>) =>
      setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...changes } : r))),
    [],
  );
  const remove = useCallback((id: T['id']) => setRows((prev) => prev.filter((r) => r.id !== id)), []);
  /** Neu laden, ohne die aktuellen Zeilen vorher zu leeren (z. B. wenn sich Zugriffsrechte geändert haben) */
  const reload = useCallback(() => void loadRef.current?.(), []);

  return { rows, loading, error, upsert, patch, remove, setRows, reload };
}

function upsertInto<T extends Row>(rows: T[], row: T): T[] {
  const i = rows.findIndex((r) => r.id === row.id);
  if (i === -1) return [...rows, row];
  const next = rows.slice();
  next[i] = row;
  return next;
}
