// Shapes of the Up Bank API (https://developer.up.com.au) that this app reads.
// Only the fields we use are typed; the raw JSON is stored alongside for anything else.

export interface MoneyObject {
  currencyCode: string;
  value: string;
  /** Cents (or the currency's smallest unit). Always use this, never `value`. */
  valueInBaseUnits: number;
}

interface Relationship {
  data: { type: string; id: string } | null;
}

export interface UpAccount {
  type: "accounts";
  id: string;
  attributes: {
    displayName: string;
    accountType: "SAVER" | "TRANSACTIONAL" | "HOME_LOAN" | string;
    ownershipType: "INDIVIDUAL" | "JOINT" | string;
    balance: MoneyObject;
    createdAt: string;
  };
}

export interface UpCategory {
  type: "categories";
  id: string;
  attributes: { name: string };
  relationships: { parent: Relationship };
}

export interface UpTransaction {
  type: "transactions";
  id: string;
  attributes: {
    status: "HELD" | "SETTLED";
    rawText: string | null;
    description: string;
    message: string | null;
    isCategorizable: boolean;
    amount: MoneyObject;
    foreignAmount: MoneyObject | null;
    roundUp: { amount: MoneyObject; boostPortion: MoneyObject | null } | null;
    cashback: { description: string; amount: MoneyObject } | null;
    cardPurchaseMethod: { method: string; cardNumberSuffix: string | null } | null;
    /** e.g. "Purchase", "Transfer", "Round Up", "Interest"; not formally documented, may be null. */
    transactionType?: string | null;
    settledAt: string | null;
    createdAt: string;
  };
  relationships: {
    account: Relationship;
    transferAccount: Relationship;
    category: Relationship;
    parentCategory: Relationship;
  };
}

export interface Page<T> {
  data: T[];
  links?: { prev: string | null; next: string | null };
}
