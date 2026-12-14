# Collabo

Kleine Kollaborations-Web-App für Software-Projekte zu zweit:

- **Mehrere Projekte** – Umschalter oben links; jedes Projekt hat eigenes Kanban, Gantt, eigene Pinnwände und eigenen Chat. Projekte anlegen, umbenennen, einfärben und (samt Inhalt) löschen. Ungelesene Benachrichtigungen werden pro Projekt angezeigt
- **Projektzugriff** – jedes Projekt hat eigene Mitglieder. Der Admin legt unter ⚙ *Einstellungen* per Haken fest, wer welches Projekt sieht; Nicht-Mitglieder sehen weder Karten noch Pinnwände, Chat oder Benachrichtigungen des Projekts (per Row Level Security in der Datenbank erzwungen)
- **Kanban-Board** – Spalten Backlog / To Do / In Arbeit / Review / Erledigt, Drag & Drop, farbige Karten, Filter nach Person, Farbe und Text
- **Gantt-Diagramm** – aus Start-/Enddatum der Karten; Balken per Maus verschieben bzw. an den Rändern verlängern, Zoom Tage/Wochen/Monate, Heute-Linie
- **Mindmap / Pinnwand** – mehrere Pinnwände mit Titelkarte, Kategorien (Zeilen) und farbigen Notizzetteln; inline bearbeiten, per Drag & Drop umsortieren, Notiz mit einem Klick als Kanban-Karte ins Backlog übernehmen
- **Chat** – mit Tages-Trennern, Links und Löschen eigener Nachrichten
- **Benachrichtigungen** – die jeweils andere Person bekommt bei neuen Karten, Statuswechseln, Zuweisungen, Löschungen und Chat-Nachrichten einen Eintrag (Glocke, Toast, optional Desktop-Benachrichtigung). Vorbereitet für einen **Telegram-Bot**.
- Alles live synchronisiert über **Supabase Realtime**, Login per E-Mail/Passwort

Stack: Vite + React + TypeScript, `@supabase/supabase-js`, Paketmanager **pnpm**. Keine weiteren Laufzeit-Abhängigkeiten.

## Projektstruktur

```
src/
  components/      Kanban, Gantt, Chat, TaskModal, NotificationBell, …
  lib/
    supabase.ts    Client (liest VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY)
    useLiveTable.ts  generischer Hook: Tabelle laden + per Realtime synchron halten
    types.ts       Datentypen, Status-Spalten, Kartenfarben
supabase/
  migrations/      Datenbankschema inkl. RLS, Trigger, Realtime
  functions/telegram-notify/   Edge Function für Telegram (später)
```

## Einrichtung

### 1. Supabase-Projekt

1. Projekt auf <https://supabase.com> anlegen.
2. Im **SQL Editor** die Dateien aus `supabase/migrations/` der Reihe nach ausführen
   (oder mit der CLI: `supabase link --project-ref <ref>` und `supabase db push`).
   *Für das Projekt `yxlhqshjhsvayoaclmuv` ist das bereits erledigt.*
3. Unter **Authentication → Sign In / Providers → Email** ggf. „Confirm email“ deaktivieren, wenn ihr keine Bestätigungsmail wollt.

### 2. Frontend

```bash
cp .env.example .env      # URL und anon/publishable Key eintragen (Project Settings → API)
pnpm install
pnpm dev                  # http://localhost:5173
```

### 3. Beide registrieren – dann Registrierung schließen

Beide Personen registrieren sich über die App. **Danach** unter
**Authentication → Sign In / Providers → „Allow new users to sign up“** deaktivieren.
Fremde sähen zwar ohne Projektmitgliedschaft keine Projektinhalte, könnten aber eigene Projekte anlegen
und die Profilnamen sehen – offene Registrierung ist daher nicht empfehlenswert.

### 4. Admin festlegen

Admins sehen alle Projekte, verwalten unter ⚙ *Einstellungen* die Projektmitglieder und dürfen Projekte löschen.
Admin-Rechte werden nur per SQL vergeben (Nutzer können sich nicht selbst dazu machen):

```sql
update public.profiles set is_admin = true where display_name = '<Name>';
```

Wer ein Projekt anlegt, wird automatisch Mitglied. Neu registrierte Personen sehen zunächst kein Projekt,
bis der Admin sie hinzufügt.

### 5. Deployment

Es gibt keinen automatischen Deploy-Workflow. Der statische Build (`pnpm build` → `dist/`) läuft
auf jedem statischen Hoster (z. B. Vercel, Netlify, Cloudflare Pages). Supabase-URL und Publishable Key
für den Production-Build stehen in `.env.production` – beide sind für den Browser gedacht und öffentlich;
geschützt werden die Daten durch Login + Row Level Security.

In Supabase unter **Authentication → URL Configuration** die Adresse der App als Site URL bzw.
Redirect URL eintragen (für lokale Entwicklung auch `http://localhost:5173/`).

## Datenmodell

| Tabelle         | Zweck |
|-----------------|-------|
| `profiles`      | Anzeigename, Farbe, `telegram_chat_id`, `is_admin`; wird beim Signup automatisch angelegt |
| `projects`      | Projekte: Name, Beschreibung, Farbe. Löschen entfernt alle zugehörigen Karten, Pinnwände und Nachrichten (Kaskade) |
| `project_members` | Wer welches Projekt sieht. Nur Admins dürfen Einträge anlegen/löschen; neue Projekte per RPC `create_project()` (Ersteller wird Mitglied) |
| `tasks`         | Karten (je Projekt): Titel, Beschreibung, Status, Farbe, Position, Zuständig, Start/Ende, Fortschritt |
| `messages`      | Chat (je Projekt) |
| `boards` / `board_items` | Pinnwände (je Projekt) mit Kategorien und Notizen |
| `notifications` | Wird ausschließlich per Trigger befüllt (für alle außer dem Auslöser), Text mit `[Projektname]`-Präfix. Client darf nur `read_at` setzen. |

Reine Positionsänderungen (Umsortieren innerhalb einer Spalte) erzeugen bewusst keine Benachrichtigung.

## Telegram-Bot (später)

Die Benachrichtigungen landen bereits in `public.notifications`. Für Telegram fehlt nur noch die Weiterleitung:

1. Bei [@BotFather](https://t.me/BotFather) einen Bot anlegen → Token.
2. Jede Person schreibt dem Bot einmal eine Nachricht und holt sich ihre Chat-ID
   (`https://api.telegram.org/bot<TOKEN>/getUpdates` → `message.chat.id`) und trägt sie im App-Profil (Avatar oben rechts) ein.
3. Edge Function deployen:
   ```bash
   supabase secrets set TELEGRAM_BOT_TOKEN=<token> WEBHOOK_SECRET=<zufälliger-string> APP_URL=<url-der-app>
   supabase functions deploy telegram-notify --no-verify-jwt
   ```
4. Im Dashboard unter **Database → Webhooks** einen Webhook anlegen:
   Tabelle `notifications`, Event `INSERT`, Typ „Supabase Edge Functions“ → `telegram-notify`,
   HTTP-Header `x-webhook-secret: <WEBHOOK_SECRET>`.

Erfolgreich versendete Benachrichtigungen bekommen `telegram_sent_at` gesetzt.

## Ideen für später

- Abhängigkeiten zwischen Aufgaben (Pfeile im Gantt), Meilensteine
- Kommentare an Karten, Labels/Tags, Anhänge (Supabase Storage)
- Karten zwischen Projekten verschieben
- Rollen pro Projekt (z. B. nur lesen)
- Telegram-Bot mit Befehlen (z.B. `/neu Titel` legt eine Karte an)
