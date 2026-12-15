import {
  ReceiptInput,
  CalculationResult,
  ParticipantTotal,
  Adjustment,
} from './types';
import { calculateItemTotals, largestRemainder } from './rounding';

/**
 * Compute total amount (rupiah integer) for a single adjustment.
 *
 * Order defined by PRD §5.7:
 *   1. subtotal = Σ item.totalPrice
 *   2. discount cut first: base = subtotal − discount
 *   3. service = % × (subtotal − discount)
 *   4. tax = % × (subtotal − discount + service)
 *   5. rounding + other appended
 *
 * Percentage uses basis points (5% → 500 bps, tax 10% → 1000 bps).
 * Rounding of the percentage amount is half-up to nearest rupiah.
 *
 * @param adj - the adjustment
 * @param baseForCalc - amount this adjustment is calculated on
 */
function computeAdjustmentAmount(adj: Adjustment, baseForCalc: number): number {
  if (adj.calculationType === 'percentage') {
    return Math.round((baseForCalc * (adj.rateBps ?? 0)) / 10000);
  }
  return adj.amount ?? 0;
}

/**
 * Allocate `totalAmount` to participants proportionally to their subtotal.
 * Falls back to equal split if all subtotals are 0.
 */
function allocateProportional(
  participants: { id: string; sortOrder: number }[],
  participantSubtotals: number[],
  totalAmount: number
): Record<string, number> {
  if (participants.length === 0) return {};
  const sortOrders = participants.map((p) => p.sortOrder);
  const subtotalSum = participantSubtotals.reduce((a, b) => a + b, 0);

  if (subtotalSum === 0) {
    const per = Math.floor(totalAmount / participants.length);
    const exactValues = participants.map(() => per);
    const result = largestRemainder(exactValues, totalAmount, sortOrders);
    const out: Record<string, number> = {};
    participants.forEach((p, i) => {
      out[p.id] = result[i];
    });
    return out;
  }

  const exactValues = participantSubtotals.map((sub) => (totalAmount * sub) / subtotalSum);
  const rounded = largestRemainder(exactValues, totalAmount, sortOrders);

  const out: Record<string, number> = {};
  participants.forEach((p, i) => {
    out[p.id] = rounded[i];
  });
  return out;
}

/**
 * SnapSplit calculation engine (PRD §5.8).
 *
 * - Integer rupiah only.
 * - Percentage expressed in basis points.
 * - Chained adjustment bases per §5.7.
 * - Largest remainder rounding with sortOrder tie-breaking.
 * - `priceIncludesTax`: tax is not added again to grand total.
 *   The printed item prices already contain the tax; it is only shown
 *   for information and allocated for display but not added.
 *
 * Deterministic: same input → same output.
 */
export function calculateSplit(input: ReceiptInput): CalculationResult {
  const { items, participants, assignments, adjustments } = input;

  // 1. Subtotal = Σ totalPrice of all items
  const subtotal = items.reduce((sum, i) => sum + i.totalPrice, 0);

  // 2. Item distribution per participant
  const itemTotals = calculateItemTotals(items, assignments, participants);
  const participantSubtotals = [...itemTotals];

  // 3. Adjustments - computed in chained order.
  // Determine discount first (its own basis is subtotal), then service, then tax.
  // Multiple adjustments of same type (e.g. two "other" fees) are each computed
  // on the proper base:
  //   - discount: % × subtotal
  //   - service:  % × (subtotal − discount)
  //   - tax:      % × (subtotal − discount + service)
  //   - rounding/other: fixed only (or % × grand subtotal, treated as of subtotal)
  const discountAdjs = adjustments.filter((a) => a.type === 'discount');
  const serviceAdjs = adjustments.filter((a) => a.type === 'service');
  const taxAdjs = adjustments.filter((a) => a.type === 'tax');
  const roundingAdjs = adjustments.filter((a) => a.type === 'rounding');
  const otherAdjs = adjustments.filter((a) => a.type === 'other');

  const discountTotalByAdj: Record<string, number> = {};
  let discountTotal = 0;
  for (const adj of discountAdjs) {
    const amount = computeAdjustmentAmount(adj, subtotal);
    discountTotalByAdj[adj.id] = amount;
    discountTotal += amount;
  }

  const baseAfterDiscount = subtotal - discountTotal;

  const serviceTotalByAdj: Record<string, number> = {};
  let serviceTotal = 0;
  for (const adj of serviceAdjs) {
    const amount = computeAdjustmentAmount(adj, baseAfterDiscount);
    serviceTotalByAdj[adj.id] = amount;
    serviceTotal += amount;
  }

  const baseAfterService = baseAfterDiscount + serviceTotal;

  const taxTotalByAdj: Record<string, number> = {};
  let taxTotal = 0;
  for (const adj of taxAdjs) {
    const amount = input.priceIncludesTax
      ? computeAdjustmentAmount(adj, baseAfterService)
      : computeAdjustmentAmount(adj, baseAfterService);
    taxTotalByAdj[adj.id] = amount;
    taxTotal += amount;
  }

  const roundingTotalByAdj: Record<string, number> = {};
  let roundingTotal = 0;
  for (const adj of roundingAdjs) {
    const amount = computeAdjustmentAmount(adj, baseAfterService);
    roundingTotalByAdj[adj.id] = amount;
    roundingTotal += amount;
  }

  const otherTotalByAdj: Record<string, number> = {};
  let otherTotal = 0;
  for (const adj of otherAdjs) {
    const amount = computeAdjustmentAmount(adj, baseAfterService);
    otherTotalByAdj[adj.id] = amount;
    otherTotal += amount;
  }

  // Grand total per §5.7, substituting tax when price-includes-tax
  const grandTotal =
    subtotal -
    discountTotal +
    serviceTotal +
    (input.priceIncludesTax ? 0 : taxTotal) +
    roundingTotal +
    otherTotal;

  // 4. Per-adjustment allocations (proportional to participant subtotal)
  const adjById: Record<string, number> = {
    ...discountTotalByAdj,
    ...serviceTotalByAdj,
    ...taxTotalByAdj,
    ...roundingTotalByAdj,
    ...otherTotalByAdj,
  };

  const adjustmentTotals: CalculationResult['adjustmentTotals'] = adjustments.map((adj) => {
    const totalAmount = adjById[adj.id] ?? 0;
    const allocations = allocateProportional(participants, participantSubtotals, totalAmount);
    return {
      adjustmentId: adj.id,
      type: adj.type,
      totalAmount,
      allocations,
    };
  });

  // 5. Participant totals
  const participantTotals: ParticipantTotal[] = participants.map((p, idx) => {
    const itemTotal = itemTotals[idx];

    const getAlloc = (type: Adjustment['type']) =>
      adjustmentTotals
        .filter((a) => a.type === type)
        .reduce((sum, a) => sum + (a.allocations[p.id] ?? 0), 0);

    const disc = getAlloc('discount');
    const serv = getAlloc('service');
    const tax = input.priceIncludesTax ? 0 : getAlloc('tax');
    const round = getAlloc('rounding');
    const oth = getAlloc('other');

    const total = itemTotal - disc + serv + tax + round + oth;

    return {
      participantId: p.id,
      participantName: p.name,
      itemTotal,
      discountTotal: disc,
      serviceTotal: serv,
      taxTotal: tax,
      roundingTotal: round,
      otherTotal: oth,
      total,
    };
  });

  // 6. Validation
  const errors: string[] = [];

  const sumOfParticipants = participantTotals.reduce((s, p) => s + p.total, 0);
  const sumMatchesGrandTotal = sumOfParticipants === grandTotal;
  const sumMatchesPrintedTotal =
    input.printedTotal !== undefined ? grandTotal === input.printedTotal : undefined;

  if (!sumMatchesGrandTotal) {
    errors.push(
      `Total peserta (${sumOfParticipants}) tidak sama dengan grand total (${grandTotal})`
    );
  }
  if (input.printedTotal !== undefined && sumMatchesPrintedTotal === false) {
    errors.push(
      `Grand total (${grandTotal}) tidak cocok dengan total struk (${input.printedTotal}). Selisih: ${grandTotal - input.printedTotal}`
    );
  }
  const assignedItemIds = new Set(assignments.map((a) => a.receiptItemId));
  const unassigned = items.filter((i) => !assignedItemIds.has(i.id));
  if (unassigned.length > 0) {
    errors.push(
      `${unassigned.length} item belum di-assign: ${unassigned.map((i) => i.name).join(', ')}`
    );
  }
  const negative = participantTotals.filter((p) => p.total < 0);
  if (negative.length > 0) {
    errors.push(
      `Peserta dengan total negatif: ${negative.map((p) => p.participantName).join(', ')}`
    );
  }
  if (discountTotal > subtotal) {
    errors.push('Diskon melebihi subtotal');
  }

  return {
    subtotal,
    discountTotal,
    serviceTotal,
    // taxTotal reflects the tax amount computed; when priceIncludesTax it's informational
    taxTotal,
    roundingTotal,
    otherTotal,
    grandTotal,
    participantTotals,
    adjustmentTotals,
    validation: {
      isValid: errors.length === 0,
      sumMatchesGrandTotal,
      sumMatchesPrintedTotal,
      errors,
    },
  };
}