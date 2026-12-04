export default function SetupHint() {
  return (
    <div className="center-page">
      <div className="panel narrow">
        <h1>Collabo – Setup fehlt</h1>
        <p>Es ist noch keine Supabase-Verbindung konfiguriert.</p>
        <ol>
          <li>Supabase-Projekt anlegen und die Migration <code>supabase/migrations/*_init.sql</code> ausführen.</li>
          <li>
            <code>.env.example</code> nach <code>.env</code> kopieren und <code>VITE_SUPABASE_URL</code> sowie{' '}
            <code>VITE_SUPABASE_ANON_KEY</code> eintragen.
          </li>
          <li>Dev-Server neu starten.</li>
        </ol>
        <p className="muted">Details stehen in der README.</p>
      </div>
    </div>
  );
}
