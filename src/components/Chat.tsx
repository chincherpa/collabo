import { Fragment, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import { useLiveTable } from '../lib/useLiveTable';
import { fmtDayHeading, fmtTime } from '../lib/dates';
import type { Message, Profile } from '../lib/types';
import Avatar from './Avatar';

interface Props {
  projectId: string;
  userId: string;
  profiles: Map<string, Profile>;
  onError: (msg: string) => void;
}

const URL_RE = /(https?:\/\/[^\s]+)/g;

function linkify(text: string) {
  return text.split(URL_RE).map((part, i) =>
    i % 2 === 1 ? (
      <a key={i} href={part} target="_blank" rel="noreferrer noopener">
        {part}
      </a>
    ) : (
      part
    ),
  );
}

export default function Chat({ projectId, userId, profiles, onError }: Props) {
  const { rows, loading, upsert, remove } = useLiveTable<Message>('messages', {
    eq: ['project_id', projectId],
    orderBy: 'created_at',
    ascending: false,
    limit: 300,
  });
  const messages = useMemo(() => [...rows].sort((a, b) => a.id - b.id), [rows]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [messages.length]);

  const send = async (e?: FormEvent) => {
    e?.preventDefault();
    const content = text.trim();
    if (!content || sending) return;
    setSending(true);
    setText('');
    const { data, error } = await supabase.from('messages').insert({ content, project_id: projectId }).select().single();
    setSending(false);
    if (error) {
      setText(content);
      onError(`Senden fehlgeschlagen: ${error.message}`);
    } else upsert(data as Message);
  };

  const del = async (m: Message) => {
    if (!confirm('Nachricht löschen?')) return;
    remove(m.id);
    const { error } = await supabase.from('messages').delete().eq('id', m.id);
    if (error) onError(`Löschen fehlgeschlagen: ${error.message}`);
  };

  return (
    <div className="chat">
      <div className="chat-log">
        {loading && <div className="muted center">Lade …</div>}
        {!loading && messages.length === 0 && <div className="muted center">Noch keine Nachrichten. Sag hallo!</div>}
        {messages.map((m, i) => {
          const prev = messages[i - 1];
          const newDay = !prev || new Date(prev.created_at).toDateString() !== new Date(m.created_at).toDateString();
          const grouped =
            !newDay && prev.user_id === m.user_id && Date.parse(m.created_at) - Date.parse(prev.created_at) < 5 * 60_000;
          const mine = m.user_id === userId;
          const author = m.user_id ? profiles.get(m.user_id) : undefined;
          return (
            <Fragment key={m.id}>
              {newDay && <div className="day-sep">{fmtDayHeading(m.created_at)}</div>}
              <div className={`msg ${mine ? 'mine' : ''} ${grouped ? 'grouped' : ''}`}>
                <div className="msg-avatar">{!grouped && !mine && <Avatar profile={author} size={30} />}</div>
                <div className="bubble">
                  {!grouped && !mine && <div className="author">{author?.display_name ?? 'Unbekannt'}</div>}
                  <div className="content">{linkify(m.content)}</div>
                  <div className="meta">
                    {fmtTime(m.created_at)}
                    {mine && (
                      <button className="link" onClick={() => void del(m)} title="Löschen">
                        löschen
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </Fragment>
          );
        })}
        <div ref={endRef} />
      </div>
      <form className="chat-input" onSubmit={send}>
        <textarea
          rows={2}
          placeholder="Nachricht schreiben … (Enter = senden, Shift+Enter = neue Zeile)"
          value={text}
          maxLength={4000}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void send();
            }
          }}
        />
        <button className="primary" disabled={!text.trim() || sending}>
          Senden
        </button>
      </form>
    </div>
  );
}
