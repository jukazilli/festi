export interface FestiGiftList {
  readonly eventId: string;
  readonly publicToken: string;
  readonly title: string;
  readonly description: string;
  readonly isActive: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface FestiGiftItem {
  readonly id: string;
  readonly eventId: string;
  readonly name: string;
  readonly productUrl: string;
  readonly notes: string;
  readonly desiredQty: number;
  readonly reservedQty: number;
  readonly availableQty: number;
}

export interface FestiGiftReservation {
  readonly id: string;
  readonly giftItemId: string;
  readonly itemName: string;
  readonly reserverName: string;
  readonly qty: number;
  readonly status: 'active' | 'cancelled';
  readonly createdAt: string;
}

export interface PublicGiftListView {
  readonly title: string;
  readonly description: string;
  readonly isActive: boolean;
  readonly eventDate: string | null;
  readonly items: readonly Omit<FestiGiftItem, 'eventId'>[];
}
