import { describe, expect, test } from 'vitest';
import { parseReceiptAmount, parseReceiptText } from './parser';

describe('parseReceiptAmount', () => {
  test('parses Indonesian dot-thousands with ,00 decimals', () => {
    expect(parseReceiptAmount('Rp 38.000,00')).toBe(38000);
    expect(parseReceiptAmount('11.800,00')).toBe(11800);
  });

  test('parses comma-thousands and plain Rp', () => {
    expect(parseReceiptAmount('34,546')).toBe(34546);
    expect(parseReceiptAmount('Rp 12.000')).toBe(12000);
    expect(parseReceiptAmount('150,000')).toBe(150000);
  });
});

describe('parseReceiptText', () => {
  test('parses 2-line Indonesian receipt (Phase 0 sample 1)', () => {
    const text = `Berkaa Shop
Jl. Medayu Utara 50, Surabaya
Nasi Ayam Geprek
1X 12.000 Rp 12.000
Nasi Ayam Kremes
1X 15.000 Rp 15.000
Nasi Goreng Spesial
1X 20.000 Rp 20.000
Sub Total 47.000
Total 47.000
Bayar (Cash) 47.000`;

    const res = parseReceiptText(text);
    expect(res.merchantName).toBe('Berkaa Shop');
    expect(res.items).toHaveLength(3);
    expect(res.items[0]).toMatchObject({ name: 'Nasi Ayam Geprek', quantity: 1, unitPrice: 12000, totalPrice: 12000, suspect: false });
    expect(res.items[2]).toMatchObject({ name: 'Nasi Goreng Spesial', quantity: 1, unitPrice: 20000, totalPrice: 20000 });
    expect(res.printedTotal).toBe(47000);
  });

  test('parses single-line receipt with ,00 decimals & PPN (Phase 0 sample 2)', () => {
    const text = `Soto Kuin Banjarmasin
Goreng Deskripsi 1 38.000,00
Sop Kuah Deskripsi 1 35.000,00
Sate Kambing 1 45.000,00
Subtotal Rp 118.000,00
Total Diskon (Rp 0,00)
PPN Rp 11.800,00
Total Rp 129.800,00`;

    const res = parseReceiptText(text);
    expect(res.merchantName).toBe('Soto Kuin Banjarmasin');
    expect(res.items).toHaveLength(3);
    expect(res.items[0].totalPrice).toBe(38000);
    expect(res.adjustments).toEqual([{ type: 'tax', amount: 11800 }]);
    expect(res.printedTotal).toBe(129800);
  });

  test('handles noisy OCR quantities & PB1 (Phase 0 sample 5)', () => {
    const text = `Yasi Chicken Bulgogi il 34,546
Nasi Bistik Sapi 1 44,546
cs Teh Manis ! 8,183
Pb1 10% 41.004
Total 150,000`;

    const res = parseReceiptText(text);
    expect(res.items).toHaveLength(3);
    expect(res.items[0]).toMatchObject({ name: 'Yasi Chicken Bulgogi', quantity: 1, totalPrice: 34546 });
    expect(res.items[2]).toMatchObject({ name: 'cs Teh Manis', quantity: 1, totalPrice: 8183 });
    expect(res.adjustments).toEqual([{ type: 'tax', amount: 41004 }]);
    expect(res.printedTotal).toBe(150000);
  });

  test('returns empty items safely on blank/unreadable text', () => {
    const res = parseReceiptText('   \n  \n  ');
    expect(res.merchantName).toBe('');
    expect(res.items).toEqual([]);
    expect(res.adjustments).toEqual([]);
    expect(res.printedTotal).toBeUndefined();
  });
});
