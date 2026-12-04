// Edge Function: leitet neue Einträge aus `public.notifications` an Telegram weiter.
//
// Einrichtung (siehe README, Abschnitt "Telegram-Bot"):
//   supabase secrets set TELEGRAM_BOT_TOKEN=... WEBHOOK_SECRET=... APP_URL=https://...
//   supabase functions deploy telegram-notify --no-verify-jwt
//   Dashboard → Database → Webhooks: INSERT auf public.notifications → diese Function,
//   HTTP-Header `x-webhook-secret: <WEBHOOK_SECRET>`
import { createClient } from 'npm:@supabase/supabase-js@2';

interface NotificationRow {
  id: number;
  recipient_id: string;
  kind: string;
  body: string;
}

interface WebhookPayload {
  type: 'INSERT' | 'UPDATE' | 'DELETE';
  table: string;
  record: NotificationRow | null;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

Deno.serve(async (req) => {
  const secret = Deno.env.get('WEBHOOK_SECRET');
  if (!secret || req.headers.get('x-webhook-secret') !== secret) {
    return json({ error: 'unauthorized' }, 401);
  }

  const payload = (await req.json()) as WebhookPayload;
  if (payload.type !== 'INSERT' || payload.table !== 'notifications' || !payload.record) {
    return json({ skipped: 'not a notification insert' });
  }
  const n = payload.record;

  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: profile, error } = await supabase
    .from('profiles')
    .select('telegram_chat_id')
    .eq('id', n.recipient_id)
    .single();
  if (error) return json({ error: error.message }, 500);
  if (!profile?.telegram_chat_id) return json({ skipped: 'recipient has no telegram_chat_id' });

  const appUrl = Deno.env.get('APP_URL');
  const text = appUrl ? `${n.body}\n\n${appUrl}` : n.body;

  const res = await fetch(`https://api.telegram.org/bot${Deno.env.get('TELEGRAM_BOT_TOKEN')}/sendMessage`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chat_id: profile.telegram_chat_id, text, disable_web_page_preview: true }),
  });
  if (!res.ok) return json({ error: 'telegram', detail: await res.text() }, 502);

  await supabase.from('notifications').update({ telegram_sent_at: new Date().toISOString() }).eq('id', n.id);
  return json({ sent: true });
});
