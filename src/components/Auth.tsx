import { useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';

export default function Auth() {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ type: 'error' | 'info'; text: string } | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    if (mode === 'login') {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) setMsg({ type: 'error', text: error.message });
    } else {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { data: { display_name: name.trim() }, emailRedirectTo: window.location.href },
      });
      if (error) setMsg({ type: 'error', text: error.message });
      else if (!data.session) setMsg({ type: 'info', text: 'Fast geschafft – bitte bestätige deine E-Mail-Adresse.' });
    }
    setBusy(false);
  };

  return (
    <div className="center-page">
      <form className="panel narrow auth" onSubmit={submit}>
        <h1>Collabo</h1>
        <div className="segmented">
          <button type="button" className={mode === 'login' ? 'active' : ''} onClick={() => setMode('login')}>
            Anmelden
          </button>
          <button type="button" className={mode === 'signup' ? 'active' : ''} onClick={() => setMode('signup')}>
            Registrieren
          </button>
        </div>
        {mode === 'signup' && (
          <label>
            Anzeigename
            <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={50} />
          </label>
        )}
        <label>
          E-Mail
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
        </label>
        <label>
          Passwort
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={6}
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
          />
        </label>
        {msg && <p className={msg.type === 'error' ? 'error' : 'info'}>{msg.text}</p>}
        <button className="primary" disabled={busy}>
          {busy ? '…' : mode === 'login' ? 'Anmelden' : 'Konto erstellen'}
        </button>
      </form>
    </div>
  );
}
