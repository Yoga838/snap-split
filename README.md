# SnapSplit

Snap. Split. Done.

Mobile-first PWA for splitting a restaurant bill from a photo of the receipt.

## Stack

- Vue 3, TypeScript, Vite, Tailwind CSS
- Pinia, Vue Router, Vite PWA Plugin
- Tesseract.js (browser OCR, no server upload)
- Supabase (PostgreSQL, Anonymous Auth, RLS, Edge Functions)

## Quick start

```bash
npm install
npm run dev
```

## Test calculation engine

```bash
npm run test:run
```

The calculation engine lives in `src/core/calculation/` and includes the
PRD §5.8 reference test (Andi 38.133 / Budi 53.734 / Citra 64.133).

## Environment variables

See `.env.example`.

## License

MIT — see `LICENSE`.