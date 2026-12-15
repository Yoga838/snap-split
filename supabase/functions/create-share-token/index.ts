// Creates a share token for a session owned by the caller (anonymous auth).
// Only the SHA-256 hash is stored; the plain token is returned once.
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { corsHeaders, jsonResponse, randomToken, sha256Hex } from '../_shared/cors.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  if (req.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405);

  const authHeader = req.headers.get('Authorization') ?? '';
  const userClient = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_ANON_KEY')!,
    { global: { headers: { Authorization: authHeader } } },
  );
  const { data: userData, error: userError } = await userClient.auth.getUser();
  if (userError || !userData.user) return jsonResponse({ error: 'Unauthorized' }, 401);

  const { sessionId, expiresInDays } = await req.json().catch(() => ({}));
  if (!sessionId) return jsonResponse({ error: 'sessionId wajib diisi' }, 400);

  // Verify ownership through RLS (anon client + user JWT)
  const { data: session, error: sErr } = await userClient
    .from('split_sessions').select('id').eq('id', sessionId).single();
  if (sErr || !session) return jsonResponse({ error: 'Sesi tidak ditemukan' }, 404);

  const days = Number.isFinite(expiresInDays) ? Math.min(90, Math.max(1, Math.floor(expiresInDays))) : 30;
  const token = randomToken();
  const tokenHash = await sha256Hex(token);
  const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { error } = await admin.from('session_shares').insert({
    session_id: sessionId, token_hash: tokenHash, expires_at: expiresAt,
  });
  if (error) return jsonResponse({ error: 'Gagal membuat token' }, 500);

  return jsonResponse({ token, expiresAt });
});
