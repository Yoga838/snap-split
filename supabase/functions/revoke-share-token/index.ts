// Revokes a share token. Only the session owner (anonymous auth) may revoke.
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { corsHeaders, jsonResponse, sha256Hex } from '../_shared/cors.ts';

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

  const { token } = await req.json().catch(() => ({}));
  if (!token) return jsonResponse({ error: 'Token wajib diisi' }, 400);

  const tokenHash = await sha256Hex(token);
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  const { data: share } = await admin
    .from('session_shares').select('id, session_id').eq('token_hash', tokenHash).maybeSingle();
  if (!share) return jsonResponse({ error: 'Token tidak ditemukan' }, 404);

  // Ownership check via RLS-scoped client
  const { data: owned } = await userClient
    .from('split_sessions').select('id').eq('id', share.session_id).maybeSingle();
  if (!owned) return jsonResponse({ error: 'Forbidden' }, 403);

  const { error } = await admin
    .from('session_shares').update({ revoked_at: new Date().toISOString() }).eq('id', share.id);
  if (error) return jsonResponse({ error: 'Gagal mencabut token' }, 500);

  return jsonResponse({ ok: true });
});
