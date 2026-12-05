# Change password in account settings — design

**Size:** small change. **Status:** approved 2026-12-05.

## Intent
A logged-in user can set a new password from their account settings (ProfileModal), without logging out or using an email reset.

## Goals / non-goals
- Goal: change own password from within the app.
- Non-goal: entering the current password (explicitly not wanted).
- Non-goal: forgot-password / email reset flow, changing email address.

## Constraints
- Auth is Supabase email + password; signup enforces min length 6.
- Client-side only: `supabase.auth.updateUser({ password })`. No migration, no edge function.
- UI text in German, matching existing components.

## Approaches
1. **`updateUser` with new password only** — chosen. Simplest; matches the user's decision.
2. Re-verify current password via `signInWithPassword` first — rejected by the user (no current-password field).
3. Email reset-link flow — heavier, needs mail delivery; not needed.

## Design
- New section "Passwort ändern" in `src/components/ProfileModal.tsx`, below the profile form, with its own submit button (separate from "Speichern").
- Fields: new password, repeat new password (`type="password"`, `autoComplete="new-password"`).
- Validation: min length 6, both entries equal. Errors shown inline.
- On submit: `supabase.auth.updateUser({ password })`. Success → clear fields, show "Passwort geändert". Error → show Supabase message inline.

## Left to the builder
- Exact markup/CSS reuse (existing `.form`, `.error`, `.info` classes).
- If the Supabase project has "Secure password change" enabled, `updateUser` may fail for old sessions with a reauthentication error; surface the message as-is.
