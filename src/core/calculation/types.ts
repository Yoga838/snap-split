export type AdjustmentType = 'discount' | 'service' | 'tax' | 'rounding' | 'other';

export type CalculationType = 'percentage' | 'fixed';

export type AllocationMethod = 'proportional' | 'equal' | 'manual';

export interface Item {
  id: string;
  name: string;
  quantity: number;
  unitPrice: number; // integer rupiah
  totalPrice: number; // integer rupiah
  sortOrder: number;
}

export interface Participant {
  id: string;
  name: string;
  sortOrder: number;
  isHost: boolean;
}

export interface Assignment {
  receiptItemId: string;
  participantId: string;
  shareUnits: number;
}

export interface Adjustment {
  id: string;
  type: AdjustmentType;
  calculationType: CalculationType;
  allocationMethod: AllocationMethod;
  rateBps?: number; // for percentage, basis points (e.g. 5% = 500)
  amount?: number; // for fixed, integer rupiah
  basisAmount?: number; // custom basis override
  manualAllocations?: Record<string, number>;
}

export interface ReceiptInput {
  items: Item[];
  participants: Participant[];
  assignments: Assignment[];
  adjustments: Adjustment[];
  printedTotal?: number;
  priceIncludesTax: boolean;
}

export interface ParticipantTotal {
  participantId: string;
  participantName: string;
  itemTotal: number;
  discountTotal: number;
  serviceTotal: number;
  taxTotal: number;
  roundingTotal: number;
  otherTotal: number;
  total: number;
}

export interface AdjustmentTotal {
  adjustmentId: string;
  type: AdjustmentType;
  totalAmount: number;
  allocations: Record<string, number>; // participantId -> amount
}

export interface CalculationResult {
  subtotal: number;
  discountTotal: number;
  serviceTotal: number;
  taxTotal: number;
  roundingTotal: number;
  otherTotal: number;
  grandTotal: number;
  participantTotals: ParticipantTotal[];
  adjustmentTotals: AdjustmentTotal[];
  validation: {
    isValid: boolean;
    sumMatchesGrandTotal: boolean;
    sumMatchesPrintedTotal?: boolean;
    errors: string[];
  };
}