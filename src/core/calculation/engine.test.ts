import { describe, test, expect } from 'vitest';
import { calculateSplit } from './engine';
import { Item, Participant, Assignment, Adjustment } from './types';

/**
 * PRD §5.8 reference example:
 *
 * Items:
 * - Nasi Goreng Rp30.000 → Andi (solo)
 * - Chicken Katsu Rp45.000 → Budi (solo)
 * - Beef Steak Rp55.000 → Citra (solo)
 * - Kentang Rp20.000 → shared by Andi, Budi, Citra (1 each)
 *
 * Adjustments:
 * - Discount Rp15.000 (fixed)
 * - Service 5% (percentage of subtotal-after-discount)
 * - Tax 10% (percentage of subtotal-after-discount+service)
 * - Rounding Rp75 (fixed)
 *
 * Expected participant totals:
 * Andi 38.133 / Budi 53.734 / Citra 64.133 / total 156.000
 */

function makeReferenceInput() {
  const items: Item[] = [
    { id: 'i1', name: 'Nasi Goreng', quantity: 1, unitPrice: 30000, totalPrice: 30000, sortOrder: 0 },
    { id: 'i2', name: 'Chicken Katsu', quantity: 1, unitPrice: 45000, totalPrice: 45000, sortOrder: 1 },
    { id: 'i3', name: 'Beef Steak', quantity: 1, unitPrice: 55000, totalPrice: 55000, sortOrder: 2 },
    { id: 'i4', name: 'Kentang', quantity: 1, unitPrice: 20000, totalPrice: 20000, sortOrder: 3 },
  ];

  const participants: Participant[] = [
    { id: 'andi', name: 'Andi', sortOrder: 0, isHost: true },
    { id: 'budi', name: 'Budi', sortOrder: 1, isHost: false },
    { id: 'citra', name: 'Citra', sortOrder: 2, isHost: false },
  ];

  const assignments: Assignment[] = [
    { receiptItemId: 'i1', participantId: 'andi', shareUnits: 1 },
    { receiptItemId: 'i2', participantId: 'budi', shareUnits: 1 },
    { receiptItemId: 'i3', participantId: 'citra', shareUnits: 1 },
    { receiptItemId: 'i4', participantId: 'andi', shareUnits: 1 },
    { receiptItemId: 'i4', participantId: 'budi', shareUnits: 1 },
    { receiptItemId: 'i4', participantId: 'citra', shareUnits: 1 },
  ];

  const adjustments: Adjustment[] = [
    { id: 'd1', type: 'discount', calculationType: 'fixed', allocationMethod: 'proportional', amount: 15000 },
    { id: 's1', type: 'service', calculationType: 'percentage', allocationMethod: 'proportional', rateBps: 500 },
    { id: 't1', type: 'tax', calculationType: 'percentage', allocationMethod: 'proportional', rateBps: 1000 },
    { id: 'r1', type: 'rounding', calculationType: 'fixed', allocationMethod: 'proportional', amount: 75 },
  ];

  return { items, participants, assignments, adjustments, printedTotal: 156000, priceIncludesTax: false };
}

describe('Calculation Engine — PRD §5.8 reference', () => {
  test('reference example: totals and grand total', () => {
    const result = calculateSplit(makeReferenceInput());

    expect(result.subtotal).toBe(150000);
    expect(result.discountTotal).toBe(15000);
    // service = 5% × (150000 − 15000) = 5% × 135000 = 6750
    expect(result.serviceTotal).toBe(6750);
    // tax = 10% × (135000 + 6750) = 10% × 141750 = 14175
    expect(result.taxTotal).toBe(14175);
    expect(result.roundingTotal).toBe(75);
    expect(result.otherTotal).toBe(0);
    expect(result.grandTotal).toBe(156000);
  });

  test('reference example: per-participant totals', () => {
    const result = calculateSplit(makeReferenceInput());
    const byId = Object.fromEntries(result.participantTotals.map((p) => [p.participantId, p]));

    expect(byId.andi.total).toBe(38133);
    expect(byId.budi.total).toBe(53734);
    expect(byId.citra.total).toBe(64133);

    const sum = result.participantTotals.reduce((s, p) => s + p.total, 0);
    expect(sum).toBe(156000);
  });

  test('reference example: kentang split 6667/6667/6666 via largest remainder', () => {
    const result = calculateSplit(makeReferenceInput());
    const byId = Object.fromEntries(result.participantTotals.map((p) => [p.participantId, p]));

    // Andi: Nasi Goreng 30000 solo + kentang share
    // Budi: 45000 solo + kentang share
    // Citra: 55000 solo + kentang share
    // Subtotals should be proportional to reference table
    expect(byId.andi.itemTotal).toBe(30000 + 6667);
    expect(byId.budi.itemTotal).toBe(45000 + 6667);
    expect(byId.citra.itemTotal).toBe(55000 + 6666);
  });

  test('reference example: adjustment allocations', () => {
    const result = calculateSplit(makeReferenceInput());
    const byId = Object.fromEntries(result.participantTotals.map((p) => [p.participantId, p]));

    // Discount −3667 / −5167 / −6166 (from PRD table)
    expect(byId.andi.discountTotal).toBe(3667);
    expect(byId.budi.discountTotal).toBe(5167);
    expect(byId.citra.discountTotal).toBe(6166);

    // Service 1650 / 2325 / 2775
    expect(byId.andi.serviceTotal).toBe(1650);
    expect(byId.budi.serviceTotal).toBe(2325);
    expect(byId.citra.serviceTotal).toBe(2775);

    // Tax 3465 / 4883 / 5827
    expect(byId.andi.taxTotal).toBe(3465);
    expect(byId.budi.taxTotal).toBe(4883);
    expect(byId.citra.taxTotal).toBe(5827);

    // Rounding 18 / 26 / 31
    expect(byId.andi.roundingTotal).toBe(18);
    expect(byId.budi.roundingTotal).toBe(26);
    expect(byId.citra.roundingTotal).toBe(31);
  });

  test('reference example: validation passes against printed total', () => {
    const result = calculateSplit(makeReferenceInput());
    expect(result.validation.isValid).toBe(true);
    expect(result.validation.sumMatchesGrandTotal).toBe(true);
    expect(result.validation.sumMatchesPrintedTotal).toBe(true);
    expect(result.validation.errors).toEqual([]);
  });
});

describe('Calculation Engine — edge cases', () => {
  test('single item, single participant, no adjustments', () => {
    const result = calculateSplit({
      items: [{ id: 'i1', name: 'Solo', quantity: 1, unitPrice: 10000, totalPrice: 10000, sortOrder: 0 }],
      participants: [{ id: 'p1', name: 'P1', sortOrder: 0, isHost: true }],
      assignments: [{ receiptItemId: 'i1', participantId: 'p1', shareUnits: 1 }],
      adjustments: [],
      priceIncludesTax: false,
    });

    expect(result.grandTotal).toBe(10000);
    expect(result.participantTotals[0].total).toBe(10000);
    expect(result.validation.isValid).toBe(true);
  });

  test('priceIncludesTax=true: tax not added to grand total', () => {
    const input = makeReferenceInput();
    const result = calculateSplit({ ...input, priceIncludesTax: true });

    // grand total = 150000 − 15000 + 6750 + 0 + 75 = 141825
    expect(result.grandTotal).toBe(141825);
    expect(result.participantTotals.every((p) => p.taxTotal === 0)).toBe(true);
    // sum still matches grand total
    const sum = result.participantTotals.reduce((s, p) => s + p.total, 0);
    expect(sum).toBe(result.grandTotal);
  });

  test('custom share: 2:1:1 ratio on Rp40.000 shared item', () => {
    const result = calculateSplit({
      items: [{ id: 'i1', name: 'Shared', quantity: 1, unitPrice: 40000, totalPrice: 40000, sortOrder: 0 }],
      participants: [
        { id: 'a', name: 'A', sortOrder: 0, isHost: true },
        { id: 'b', name: 'B', sortOrder: 1, isHost: false },
        { id: 'c', name: 'C', sortOrder: 2, isHost: false },
      ],
      assignments: [
        { receiptItemId: 'i1', participantId: 'a', shareUnits: 2 },
        { receiptItemId: 'i1', participantId: 'b', shareUnits: 1 },
        { receiptItemId: 'i1', participantId: 'c', shareUnits: 1 },
      ],
      adjustments: [],
      priceIncludesTax: false,
    });

    expect(result.participantTotals.map((p) => p.total)).toEqual([20000, 10000, 10000]);
  });

  test('unassigned item produces validation error', () => {
    const result = calculateSplit({
      items: [{ id: 'i1', name: 'Orphan', quantity: 1, unitPrice: 5000, totalPrice: 5000, sortOrder: 0 }],
      participants: [{ id: 'p1', name: 'P1', sortOrder: 0, isHost: true }],
      assignments: [],
      adjustments: [],
      priceIncludesTax: false,
    });

    expect(result.validation.isValid).toBe(false);
    expect(result.validation.errors.some((e) => e.includes('belum di-assign'))).toBe(true);
  });

  test('printed total mismatch produces validation error', () => {
    const input = makeReferenceInput();
    const result = calculateSplit({ ...input, printedTotal: 999999 });
    expect(result.validation.sumMatchesPrintedTotal).toBe(false);
    expect(result.validation.errors.some((e) => e.includes('tidak cocok dengan total struk'))).toBe(true);
  });

  test('negative rounding (e.g. -25) reduces grand total', () => {
    const result = calculateSplit({
      items: [{ id: 'i1', name: 'Item', quantity: 1, unitPrice: 10025, totalPrice: 10025, sortOrder: 0 }],
      participants: [{ id: 'p1', name: 'P1', sortOrder: 0, isHost: true }],
      assignments: [{ receiptItemId: 'i1', participantId: 'p1', shareUnits: 1 }],
      adjustments: [
        { id: 'r1', type: 'rounding', calculationType: 'fixed', allocationMethod: 'proportional', amount: -25 },
      ],
      priceIncludesTax: false,
    });

    expect(result.grandTotal).toBe(10000);
    expect(result.participantTotals[0].total).toBe(10000);
  });

  test('discount exceeding subtotal produces validation error', () => {
    const result = calculateSplit({
      items: [{ id: 'i1', name: 'Item', quantity: 1, unitPrice: 10000, totalPrice: 10000, sortOrder: 0 }],
      participants: [{ id: 'p1', name: 'P1', sortOrder: 0, isHost: true }],
      assignments: [{ receiptItemId: 'i1', participantId: 'p1', shareUnits: 1 }],
      adjustments: [
        { id: 'd1', type: 'discount', calculationType: 'fixed', allocationMethod: 'proportional', amount: 15000 },
      ],
      priceIncludesTax: false,
    });

    expect(result.validation.errors.some((e) => e.includes('Diskon melebihi'))).toBe(true);
  });

  test('deterministic: same input produces same output', () => {
    const a = calculateSplit(makeReferenceInput());
    const b = calculateSplit(makeReferenceInput());
    expect(a).toEqual(b);
  });

  test('empty participants with adjustments does not throw', () => {
    const result = calculateSplit({
      items: [{ id: 'i1', name: 'Kopi', quantity: 1, unitPrice: 25000, totalPrice: 25000, sortOrder: 0 }],
      participants: [],
      assignments: [],
      adjustments: [
        { id: 'd1', type: 'discount', calculationType: 'fixed', allocationMethod: 'proportional', amount: 2000 },
        { id: 's1', type: 'service', calculationType: 'percentage', allocationMethod: 'proportional', rateBps: 500 },
        { id: 't1', type: 'tax', calculationType: 'percentage', allocationMethod: 'proportional', rateBps: 1000 },
        { id: 'r1', type: 'rounding', calculationType: 'fixed', allocationMethod: 'proportional', amount: 50 },
      ],
      priceIncludesTax: false,
    });
    expect(result.subtotal).toBe(25000);
    expect(result.grandTotal).toBe(26615);
    expect(result.participantTotals).toEqual([]);
  });
});