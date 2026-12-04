import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from './supabase';

type Row = { id: string | number };

interface Options<T> {
  orderBy?: string;
  ascending?: boolean;
  limit?: number;
  /** Einfacher Gleichheitsfilter, gilt für Abfrage und Realtime-Abo */
  eq?: [column: string, value: string];
  onInsert?: (row: T) => void;
}

/**
 * Lädt eine Tabelle und hält sie per Supabase Realtime synchron.
 * Die Daten werden erst nach erfolgreichem Abo geladen (und nach jedem Reconnect erneut),
 * damit zwischen Laden und Abo keine Änderungen verloren gehen.
 */
export function useLiveTable<T extends Row>(table: string, opts: Options<T> = {}) {
  const { orderBy, ascending = true, limit, eq } = opts;
  const [eqCol, eqVal] = eq ?? [];
  const [rows, setRows] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const onInsertRef = useRef(opts.onInsert);
  useEffect(() => {
    onInsertRef.current = opts.onInsert;
  });

  useEffect(() => {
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

    const channel = supabase
      .channel(`live:${table}:${eqVal ?? 'all'}:${Math.random().toString(36).slice(2, 8)}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table, ...(eqCol && eqVal ? { filter: `${eqCol}=eq.${eqVal}` } : {}) },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            const id = (payload.old as Partial<T>).id;
            setRows((prev) => prev.filter((r) => r.id !== id));
            return;
          }
          const rec = payload.new as T;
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
  }, [table, eqCol, eqVal, orderBy, ascending, limit]);

  const upsert = useCallback((row: T) => setRows((prev) => upsertInto(prev, row)), []);
  const patch = useCallback(
    (id: T['id'], changes: Partial<T>) =>
      setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...changes } : r))),
    [],
  );
  const remove = useCallback((id: T['id']) => setRows((prev) => prev.filter((r) => r.id !== id)), []);

  return { rows, loading, error, upsert, patch, remove, setRows };
}

function upsertInto<T extends Row>(rows: T[], row: T): T[] {
  const i = rows.findIndex((r) => r.id === row.id);
  if (i === -1) return [...rows, row];
  const next = rows.slice();
  next[i] = row;
  return next;
}
