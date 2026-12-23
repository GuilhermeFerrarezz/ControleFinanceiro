import type { ExpenseItem } from './expense-shared';

export const MAX_OPEN_LISTS = 100;
export const MAX_LIST_ITEMS = 200;
export type ShoppingItem = {
  id: string; productId: string; name: string; quantity: number; unit: ExpenseItem['unit'];
  notes: string; checked: boolean; checkedBy: string | null;
};
export type ShoppingList = {
  id: string; merchantId: string; merchant: string; name: string; archived: boolean;
  createdBy: string | null; authorName: string | null; createdAt: string; items: ShoppingItem[];
};
export type ShoppingData = { lists: ShoppingList[] };
