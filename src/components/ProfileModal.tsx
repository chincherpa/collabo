import { useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import { CARD_COLORS, type Profile } from '../lib/types';
import Modal from './Modal';

interface Props {
  profile: Profile;
  onClose: () => void;
  onSaved: (p: Profile) => void;
  onError: (msg: string) => void;
}

export default function ProfileModal({ profile, onClose, onSaved, onError }: Props) {
  const [name, setName] = useState(profile.display_name);
  const [color, setColor] = useState(profile.color);
  const [telegram, setTelegram] = useState(profile.telegram_chat_id ?? '');
  const [busy, setBusy] = useState(false);
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [pwBusy, setPwBusy] = useState(false);
  const [pwMsg, setPwMsg] = useState<{ type: 'error' | 'info'; text: string } | null>(null);

  const changePassword = async (e: FormEvent) => {
    e.preventDefault();
    if (pw.length < 6) return setPwMsg({ type: 'error', text: 'Das Passwort muss mindestens 6 Zeichen lang sein.' });
    if (pw !== pw2) return setPwMsg({ type: 'error', text: 'Die Passwörter stimmen nicht überein.' });
    setPwBusy(true);
    setPwMsg(null);
    const { error } = await supabase.auth.updateUser({ password: pw });
    setPwBusy(false);
    if (error) return setPwMsg({ type: 'error', text: `Passwort ändern fehlgeschlagen: ${error.message}` });
    setPw('');
    setPw2('');
    setPwMsg({ type: 'info', text: 'Passwort geändert.' });
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const { data, error } = await supabase
      .from('profiles')
      .update({ display_name: name.trim(), color, telegram_chat_id: telegram.trim() || null })
      .eq('id', profile.id)
      .select()
      .single();
    setBusy(false);
    if (error) return onError(`Profil speichern fehlgeschlagen: ${error.message}`);
    onSaved(data as Profile);
    onClose();
  };

  return (
    <Modal title="Profil" onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <label>
          Anzeigename
          <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={50} />
        </label>
        <div className="field">
          <span>Farbe</span>
          <div className="swatches">
            {CARD_COLORS.map((c) => (
              <button
                type="button"
                key={c.value}
                className={color === c.value ? 'swatch active' : 'swatch'}
                style={{ background: c.value }}
                title={c.name}
                onClick={() => setColor(c.value)}
              />
            ))}
          </div>
        </div>
        <label>
          Telegram Chat-ID <span className="muted small">(optional, für Benachrichtigungen per Telegram-Bot)</span>
          <input value={telegram} onChange={(e) => setTelegram(e.target.value)} placeholder="z.B. 123456789" />
        </label>
        <div className="modal-actions">
          <button type="button" className="danger" onClick={() => void supabase.auth.signOut()}>
            Abmelden
          </button>
          <span className="spacer" />
          <button type="button" onClick={onClose}>
            Abbrechen
          </button>
          <button className="primary" disabled={busy}>
            Speichern
          </button>
        </div>
      </form>
      <form className="form form-section" onSubmit={changePassword}>
        <h3>Passwort ändern</h3>
        <label>
          Neues Passwort
          <input
            type="password"
            value={pw}
            onChange={(e) => setPw(e.target.value)}
            required
            minLength={6}
            autoComplete="new-password"
          />
        </label>
        <label>
          Neues Passwort wiederholen
          <input
            type="password"
            value={pw2}
            onChange={(e) => setPw2(e.target.value)}
            required
            minLength={6}
            autoComplete="new-password"
          />
        </label>
        {pwMsg && <p className={pwMsg.type === 'error' ? 'error' : 'info'}>{pwMsg.text}</p>}
        <div className="modal-actions">
          <span className="spacer" />
          <button className="primary" disabled={pwBusy}>
            {pwBusy ? '…' : 'Passwort ändern'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
