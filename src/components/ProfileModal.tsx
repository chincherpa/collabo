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
    </Modal>
  );
}
