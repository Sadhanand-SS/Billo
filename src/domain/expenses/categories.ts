/**
 * Fixed expense categories in v1 (A-5).
 */
export const EXPENSE_CATEGORIES = [
  'FOOD_AND_DRINKS',
  'GROCERIES',
  'TRANSPORT',
  'TRAVEL',
  'STAY',
  'RENT',
  'UTILITIES',
  'ENTERTAINMENT',
  'SHOPPING',
  'HEALTH',
  'GIFTS',
  'OTHER',
] as const;

export type ExpenseCategoryValue = (typeof EXPENSE_CATEGORIES)[number];

export const EXPENSE_CATEGORY_LABELS: Record<ExpenseCategoryValue, string> = {
  FOOD_AND_DRINKS: 'Food & drinks',
  GROCERIES: 'Groceries',
  TRANSPORT: 'Transport',
  TRAVEL: 'Travel',
  STAY: 'Stay',
  RENT: 'Rent',
  UTILITIES: 'Utilities',
  ENTERTAINMENT: 'Entertainment',
  SHOPPING: 'Shopping',
  HEALTH: 'Health',
  GIFTS: 'Gifts',
  OTHER: 'Other',
};
