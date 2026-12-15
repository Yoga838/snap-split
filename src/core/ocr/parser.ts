import type { AdjustmentType } from '@core/calculation/types';

export interface ParsedItem {
  name: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  suspect: boolean;
}

export interface ParsedAdjustment {
  type: Extract<AdjustmentType, 'discount' | 'service' | 'tax' | 'rounding'>;
  amount: number;
}

export interface ParsedReceipt {
  merchantName: string;
  items: ParsedItem[];
  adjustments: ParsedAdjustment[];
  printedTotal?: number;
}

/**
 * Parses Indonesian receipt price strings into integer rupiah.
 * Handles `38.000,00` -> 38000, `34,546` -> 34546, `Rp 12.000` -> 12000.
 */
export function parseReceiptAmount(raw: string): number {
  let s = raw.replace(/rp\.?/gi, '').trim();
  // Strip trailing decimal cents: `,00` or `.00`
  s = s.replace(/[.,]\s*00$/, '');
  // Strip all remaining separators (thousand dots/commas) and non-digits
  const digits = s.replace(/[^0-9]/g, '');
  if (!digits) return 0;
  const val = parseInt(digits, 10);
  return Number.isFinite(val) ? val : 0;
}

const SKIP_LINE_RE = /^(jl\.|jln\.|jalan|telp|phone|hp|wa|email|ig|@|npwp|invoice|inv|no\.|nota|receipt|struk|tanggal|tgl|date|waktu|jam|cashier|kasir|customer|dine\s*in|take\s*away|meja|table|bayar|tunai|cash|kembali|kembalian|change|qris|debit|credit|kredit|kartu|edc|bca|mandiri|bri|bni|ovo|gopay|dana|shopeepay|terima\s*kasih|thank|link|http|www\.|items?\s*:)/i;
const SUBTOTAL_RE = /\bsub\s*-?\s*total\b/i;
const DISCOUNT_RE = /\b(diskon|discount|disc|potongan|promo|voucher)\b/i;
const SERVICE_RE = /\b(service|servis|svc|biaya\s*layanan)\b/i;
const TAX_RE = /\b(ppn|pb1|pbl|pb\s*1|pajak|tax|vat)\b/i;
const ROUNDING_RE = /\b(rounding|pembulatan|bulat)\b/i;
const TOTAL_RE = /\b(grand\s*total|total\s*bayar|total\s*tagihan|total)\b/i;

// Price token at end or inside line: e.g. `12.000`, `38.000,00`, `34,546`, `Rp 15.000`
const PRICE_TOKEN_RE = /(?:rp\.?\s*)?\d{1,3}(?:[.,]\d{3})+(?:[.,]\s*00)?|(?:rp\.?\s*)?\d{4,}(?:[.,]\s*00)?/gi;

function extractPrices(line: string): Array<{ value: number; index: number; raw: string }> {
  const matches: Array<{ value: number; index: number; raw: string }> = [];
  for (const m of line.matchAll(PRICE_TOKEN_RE)) {
    const raw = m[0];
    const value = parseReceiptAmount(raw);
    if (value >= 100) {
      matches.push({ value, index: m.index ?? 0, raw });
    }
  }
  return matches;
}

function cleanName(raw: string): string {
  return raw
    .replace(/^[^a-zA-Z0-9]+/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseReceiptText(text: string): ParsedReceipt {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  let merchantName = '';
  const items: ParsedItem[] = [];
  const adjustments: ParsedAdjustment[] = [];
  let printedTotal: number | undefined;
  let pendingName = '';

  for (const line of lines) {
    const prices = extractPrices(line);
    const lastPrice = prices.length ? prices[prices.length - 1].value : 0;

    // 1. Merchant candidate: first clean line without prices/items/meta
    if (!merchantName && items.length === 0 && prices.length === 0 && !SKIP_LINE_RE.test(line) && !/\d{4,}/.test(line)) {
      const candidate = cleanName(line);
      if (candidate.length >= 3 && /[a-zA-Z]{2,}/.test(candidate)) {
        merchantName = candidate;
        continue;
      }
    }

    // 2. Summary / adjustment lines (take precedence over item parsing)
    if (SUBTOTAL_RE.test(line)) {
      pendingName = '';
      continue;
    }
    if (DISCOUNT_RE.test(line)) {
      pendingName = '';
      if (lastPrice > 0) adjustments.push({ type: 'discount', amount: lastPrice });
      continue;
    }
    if (SERVICE_RE.test(line)) {
      pendingName = '';
      if (lastPrice > 0) adjustments.push({ type: 'service', amount: lastPrice });
      continue;
    }
    if (TAX_RE.test(line)) {
      pendingName = '';
      if (lastPrice > 0) adjustments.push({ type: 'tax', amount: lastPrice });
      continue;
    }
    if (ROUNDING_RE.test(line)) {
      pendingName = '';
      if (lastPrice > 0 && lastPrice <= 5000) adjustments.push({ type: 'rounding', amount: lastPrice });
      continue;
    }
    if (TOTAL_RE.test(line)) {
      pendingName = '';
      if (lastPrice > 0) printedTotal = lastPrice;
      continue;
    }
    if (SKIP_LINE_RE.test(line)) {
      pendingName = '';
      continue;
    }

    // 3. Two-line item format: line 2 looks like `1X 12.000 Rp 12.000` or `2 x 15.000 30.000`
    const qtyLine = line.match(/^(\d{1,2})\s*[xX×]\s*(.+)$/);
    if (qtyLine && prices.length > 0 && pendingName) {
      const quantity = Math.max(1, parseInt(qtyLine[1], 10));
      const totalPrice = prices[prices.length - 1].value;
      const unitPrice = prices.length >= 2 ? prices[0].value : Math.round(totalPrice / quantity);
      items.push({
        name: pendingName,
        quantity,
        unitPrice,
        totalPrice,
        suspect: unitPrice <= 0 || quantity * unitPrice !== totalPrice,
      });
      pendingName = '';
      continue;
    }

    // 4. Single-line item with trailing price(s): `Nasi Goreng 1 38.000` or `Es Teh 8,183`
    if (prices.length > 0) {
      const firstPriceIdx = prices[0].index;
      let left = line.slice(0, firstPriceIdx).trim();
      let quantity = 1;

      // Trailing qty token before price: `Nasi Bistik Sapi 1` or `Item 2x`
      const qtyTrail = left.match(/^(.+?)\s+(\d{1,2})\s*[xX×]?$/);
      if (qtyTrail) {
        left = qtyTrail[1].trim();
        quantity = Math.max(1, parseInt(qtyTrail[2], 10));
      } else {
        // Common OCR misread for `1` at end of item name (`il`, `!`, `l`, `|`)
        const ocrQty = left.match(/^(.+?)\s+(?:il|!|\||l|I)$/);
        if (ocrQty) {
          left = ocrQty[1].trim();
        }
      }

      const name = cleanName(left) || pendingName;
      pendingName = '';

      if (name.length >= 2 && /[a-zA-Z]{2,}/.test(name)) {
        const totalPrice = prices[prices.length - 1].value;
        const unitPrice = prices.length >= 2 ? prices[0].value : Math.round(totalPrice / quantity);
        items.push({
          name,
          quantity,
          unitPrice,
          totalPrice,
          suspect: unitPrice <= 0 || quantity * unitPrice !== totalPrice,
        });
      }
      continue;
    }

    // 5. Text-only line: remember as candidate name for next qty/price line
    const candidate = cleanName(line);
    if (candidate.length >= 2 && /[a-zA-Z]{2,}/.test(candidate) && !/\d{5,}/.test(candidate)) {
      pendingName = candidate;
    }
  }

  return { merchantName, items, adjustments, printedTotal };
}
