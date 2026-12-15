import { Item, Participant, Assignment } from './types';

/**
 * Largest Remainder (Hare quota) rounding for integer distribution.
 * Distributes `totalAmount` whole units among `exactValues` by floor,
 * then gives leftover units to largest remainders.
 * Ties are broken by ascending sortOrder.
 *
 * @param exactValues - exact fractional shares per participant
 * @param totalAmount - total whole units to distribute (e.g. item total price)
 * @param sortOrder - participant sort orders for tie-breaking
 * @returns array of rounded whole amounts summing exactly to totalAmount
 */
export function largestRemainder(
  exactValues: number[],
  totalAmount: number,
  sortOrder: number[]
): number[] {
  const n = exactValues.length;
  if (n === 0) return [];
  const floors = exactValues.map((v) => Math.floor(v));
  const remainders = exactValues.map((v, i) => v - floors[i]);

  const sumOfFloors = floors.reduce((acc, v) => acc + v, 0);
  const remaining = totalAmount - sumOfFloors;

  const indexed = Array.from({ length: n }, (_, i) => ({
    index: i,
    value: floors[i],
    remainder: remainders[i],
    sortOrder: sortOrder[i],
  }));

  // Sort by remainder descending, then sortOrder ascending
  indexed.sort((a, b) => {
    if (a.remainder !== b.remainder) {
      return b.remainder - a.remainder;
    }
    return a.sortOrder - b.sortOrder;
  });

  const result = [...floors];
  for (let i = 0; i < remaining; i++) {
    result[indexed[i].index] += 1;
  }

  return result;
}

/**
 * Distribute an item's totalPrice across assigned participants using largest remainder.
 *
 * @param items - all receipt items
 * @param assignments - mapping receiptItemId -> participant with shareUnits
 * @param participants - all participants
 * @returns array of item totals per participant (aligned to participants order)
 */
export function calculateItemTotals(
  items: Item[],
  assignments: Assignment[],
  participants: Participant[]
): number[] {
  const participantTotals = new Array<number>(participants.length).fill(0);
  const participantIndex = new Map<string, number>();

  participants.forEach((p, i) => {
    participantIndex.set(p.id, i);
  });

  // Group assignments by item id
  const byItem = new Map<string, Assignment[]>();
  assignments.forEach((a) => {
    const list = byItem.get(a.receiptItemId) ?? [];
    list.push(a);
    byItem.set(a.receiptItemId, list);
  });

  byItem.forEach((assignsForItem) => {
    const item = items.find((i) => i.id === assignsForItem[0].receiptItemId);
    if (!item) return;

    const totalUnits = assignsForItem.reduce((acc, a) => acc + a.shareUnits, 0);
    if (totalUnits === 0) return;

    const exactValues = assignsForItem.map(
      (a) => (item.totalPrice * a.shareUnits) / totalUnits
    );

    const sortOrders = assignsForItem.map(
      (a) => participants.find((p) => p.id === a.participantId)?.sortOrder ?? 0
    );

    const rounded = largestRemainder(exactValues, item.totalPrice, sortOrders);

    assignsForItem.forEach((a, idx) => {
      const pi = participantIndex.get(a.participantId);
      if (pi !== undefined) {
        participantTotals[pi] += rounded[idx];
      }
    });
  });

  return participantTotals;
}