# Supabase setup — SnapSplit (Phase 3)

Backend: Supabase (PostgreSQL + Anonymous Auth + RLS + Edge Functions).
Foto struk **tidak** pernah disimpan. Hanya data yang dikonfirmasi host yang disimpan.

## 1. Buat project

1. Buka https://supabase.com → New project (Free tier cukup untuk MVP).
2. Dashboard → Settings → API: catat `Project URL` dan `anon`/`publishable key`.

## 2. Jalankan migration

Dashboard → SQL Editor → tempel isi `migrations/20261211000000_init.sql` → Run.
Atau via CLI lokal:

```bash
supabase link --project-ref YOUR_REF
supabase db push
```

Migration membuat: `split_sessions`, `receipts`, `receipt_items`, `participants`,
`item_assignments`, `bill_adjustments`, `adjustment_allocations`, `payment_methods`,
`session_shares`, semua RLS policy (owner-only via `auth.uid()`), dan fungsi
`cleanup_expired_sessions()`.

## 3. Aktifkan retensi otomatis (pg_cron)

Dashboard → Database → Extensions → enable **pg_cron**, lalu jalankan sekali:

```sql
select cron.schedule('cleanup-expired-sessions', '0 3 * * *', $$ select public.cleanup_expired_sessions(); $$);
```

Aturan retensi (PRD §6.5): link kedaluwarsa/dicabut → data dihapus 7 hari kemudian;
draft yang tidak pernah dibagikan dihapus 30 hari setelah terakhir diubah.
Jika pg_cron belum aktif, `cron.schedule` akan error — jalankan setelah extension aktif.

## 4. Aktifkan Anonymous Auth

Dashboard → Authentication → Providers → **Anonymous** → Enable.

> Batasan (PRD §6.4): bila host menghapus data browser / ganti perangkat, ia kehilangan
> akses ke sesi (termasuk untuk mencabut link). Link tetap aktif sampai kedaluwarsa.
> Frontend menampilkan peringatan ini saat membuat link.

## 5. Deploy Edge Functions

```bash
supabase functions deploy create-share-token get-shared-session revoke-share-token
```

Ketiga function terdaftar di `supabase/config.toml` (guest endpoint publik, host endpoint
memeriksa JWT dari Anonymous Auth sendiri).

`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` tersedia otomatis di
Edge Functions. **`service_role` key tidak pernah ada di frontend.**

## 6. Frontend env

Salin `.env.example` menjadi `.env.local`:

```env
VITE_SUPABASE_URL=https://YOUR_REF.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=your-publishable-or-anon-key
```

Tanpa env ini, aplikasi tetap berjalan dalam **mode lokal** (draft + share disimpan di
browser, link hanya terbuka di browser yang sama) — berguna untuk pengembangan UI.

## 7. Keamanan (PRD §6.4, §8)

- Guest hanya dapat mengakses data lewat `get-shared-session` (validasi hash token,
  cek `revoked_at`/`expires_at`). Tidak ada `SELECT` publik ke tabel sesi.
- Token adalah 32 byte acak kriptografis; hanya hash SHA-256 yang disimpan.
- Semua tabel sensitif memakai RLS berbasis `owner_id = auth.uid()`.
- Halaman share tidak diindeks mesin pencari (`meta robots` di route guest).

## 8. Verifikasi cepat

1. `npm run dev` → selesaikan alur → Summary → **Buat link hasil**.
2. Buka link di browser privat/incognito → halaman "Kamu yang mana?" tampil.
3. Cabut link di Summary → buka lagi link lama → tampil "Tautan telah dicabut".
4. Coba buka dengan **session ID** (bukan token) di URL → tidak valid (token adalah satu-satunya kunci).
