// Validates a share token and returns a scoped, guest-safe view of the split.
// Uses service_role internally; NEVER trusts a client-supplied session id.
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { corsHeaders, jsonResponse, sha256Hex } from '../_shared/cors.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  if (req.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405);

  const { token } = await req.json().catch(() => ({}));
  if (!token || typeof token !== 'string') return jsonResponse({ error: 'Token wajib diisi' }, 400);

  const tokenHash = await sha256Hex(token);
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  const { data: share } = await admin
    .from('session_shares')
    .select('session_id, expires_at, revoked_at')
    .eq('token_hash', tokenHash)
    .maybeSingle();
  if (!share) return jsonResponse({ error: 'Tautan tidak ditemukan' }, 404);
  if (share.revoked_at) return jsonResponse({ error: 'Tautan telah dicabut' }, 410);
  if (new Date(share.expires_at as string).getTime() < Date.now()) {
    return jsonResponse({ error: 'Tautan telah kedaluwarsa' }, 410);
  }

  const sessionId = share.session_id as string;
  const { data: session } = await admin
    .from('split_sessions').select('id, title, payer_participant_id, expires_at')
    .eq('id', sessionId).single();
  if (!session) return jsonResponse({ error: 'Sesi tidak ditemukan' }, 404);

  const { data: receipt } = await admin
    .from('receipts').select('*').eq('session_id', sessionId).order('created_at', { ascending: true }).limit(1).maybeSingle();
  if (!receipt) return jsonResponse({ error: 'Data struk tidak ditemukan' }, 404);

  const [{ data: participants }, { data: items }, { data: adjustments }, { data: payment }] = await Promise.all([
    admin.from('participants').select('id, name, is_host, sort_order').eq('session_id', sessionId).order('sort_order'),
    admin.from('receipt_items').select('id, name, quantity, unit_price, total_price, sort_order').eq('receipt_id', receipt.id).order('sort_order'),
    admin.from('bill_adjustments').select('id, type, calculation_type, allocation_method, rate, amount').eq('receipt_id', receipt.id),
    admin.from('payment_methods').select('type, provider, account_name, account_value').eq('session_id', sessionId).limit(1).maybeSingle(),
  ]);

  const itemList = items ?? [];
  const { data: assignments } = itemList.length
    ? await admin
        .from('item_assignments')
        .select('receipt_item_id, participant_id, share_units')
        .in('receipt_item_id', itemList.map((i) => i.id))
    : { data: [] };

  return jsonResponse({
    merchantName: receipt.merchant_name ?? session.title ?? '',
    grandTotal: Number(receipt.grand_total),
    subtotal: Number(receipt.subtotal),
    discountTotal: Number(receipt.discount_total),
    serviceTotal: Number(receipt.service_total),
    taxTotal: Number(receipt.tax_total),
    roundingTotal: Number(receipt.rounding_total),
    otherTotal: Number(receipt.other_total),
    priceIncludesTax: Boolean(receipt.price_includes_tax),
    payerName: (participants ?? []).find((p) => p.id === session.payer_participant_id)?.name ?? '',
    payerParticipantId: session.payer_participant_id ?? '',
    expiresAt: share.expires_at,
    participants: participants ?? [],
    items: itemList,
    assignments: assignments ?? [],
    adjustments: adjustments ?? [],
    paymentInfo: payment ?? null,
  });
});
