import { formatMoney, sumCents } from './financial-math';

export const EXPENSE_CATEGORIES = [
  { id: 'alimentos', label: 'Alimentos', color: '#406a4e', icon: 'leaf' },
  { id: 'funcionarios', label: 'Funcionários', color: '#a1ad6c', icon: 'team' },
  { id: 'produtos', label: 'Produtos e limpeza', color: '#c58b64', icon: 'store' },
  { id: 'bebidas', label: 'Bebidas', color: '#749da0', icon: 'store' },
  { id: 'embalagens', label: 'Embalagens', color: '#b6a076', icon: 'receipt' },
  { id: 'contas', label: 'Contas e aluguel', color: '#8a82a0', icon: 'store' },
  { id: 'manutencao', label: 'Manutenção', color: '#8f9d8a', icon: 'store' },
  { id: 'impostos', label: 'Impostos e taxas', color: '#ad716d', icon: 'receipt' },
  { id: 'outros', label: 'Outros', color: '#939889', icon: 'receipt' },
] as const;
export type ExpenseCategory = string;
export type CategoryOption = { id: string; label: string; color: string; archived?: boolean };
export function categoryInfo(id: string, options: readonly CategoryOption[] = EXPENSE_CATEGORIES): CategoryOption {
  return options.find(item => item.id === id) || { id, label: 'Categoria não disponível', color: '#939889' };
}
export const PAYMENT_METHODS = [
  { id: 'not_informed', label: 'Não informado' }, { id: 'pix', label: 'Pix' },
  { id: 'cash', label: 'Dinheiro' }, { id: 'debit', label: 'Cartão de débito' },
  { id: 'credit', label: 'Cartão de crédito' }, { id: 'transfer', label: 'Transferência' },
  { id: 'boleto', label: 'Boleto' },
] as const;
export type PaymentMethod = typeof PAYMENT_METHODS[number]['id'];
export const paymentFilterLabel = (id?: string) => PAYMENT_METHODS.find(method => method.id === id)?.label ?? 'Todas';
export type ExpenseStatus = 'paid' | 'pending';
export const MAX_AMOUNT_CENTS = 9_999_999_999;
export const money = formatMoney;
export type DailyRevenue = { date: string; totalCents: number; mealsSold?: number | null; deliveryMeals?: number | null; dineInMeals?: number | null; orderCount?: number | null; isDemo?: boolean };
export type FinancePoint = {
  date: string; revenueCents: number | null; expenseCents: number; profitCents: number | null;
  recordedDays: number; periodDays: number;
};
export type FinanceComparison = {
  revenueCents: number; expenseCents: number; profitCents: number | null;
  recordedDays: number; periodDays: number; seriesInterval: 'day' | 'month' | 'year'; series: FinancePoint[];
};
export function todayInSaoPaulo() {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const part = (type: string) => parts.find(item => item.type === type)?.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}
export function displayDate(date: string) { return date.split('-').reverse().join('/'); }
export function addDays(date: string, days: number) {
  const value = new Date(`${date}T12:00:00Z`); value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}
export function daysBetween(start: string, end: string) {
  return Math.round((Date.parse(`${end}T12:00:00Z`) - Date.parse(`${start}T12:00:00Z`)) / 86400_000) + 1;
}
export function parseMoneyInput(value: string, allowZero = false): number | null {
  const input = value.trim().replace(/^R\$\s*/, '');
  if (!/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(input)) return null;
  const [whole, fraction = ''] = input.replaceAll('.', '').split(',');
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return Number.isSafeInteger(cents) && cents >= (allowZero ? 0 : 1) && cents <= MAX_AMOUNT_CENTS ? cents : null;
}
/**
 * Money mask for typing: digits fill the value from the cents, so the comma appears by itself
 * ("1" → "0,01", "1234" → "12,34", "123456" → "1.234,56"). Pasted text such as "R$ 1.250,90" keeps its value.
 * Erasing the last digit of "0,00" clears the field.
 */
export function maskMoneyInput(value: string, previous = ''): string {
  const digits = value.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 12);
  if (!digits || (/^0+$/.test(digits) && previous === '0,00' && value.length < previous.length)) return '';
  const padded = digits.padStart(3, '0');
  const whole = padded.slice(0, -2).replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${whole},${padded.slice(-2)}`;
}
/** Shows stored cents in the same format as the money mask, e.g. 125090 → "1.250,90". */
export function moneyInputValue(cents: number): string { return maskMoneyInput(String(Math.trunc(cents))); }
export function monthPeriod(today = todayInSaoPaulo()) { return { start: `${today.slice(0, 7)}-01`, end: today }; }
export function yearPeriod(year: number, today = todayInSaoPaulo()) {
  return { start: `${year}-01-01`, end: year === Number(today.slice(0, 4)) ? today : `${year}-12-31` };
}
export function selectedPeriodYear(period: { start: string; end: string }, today = todayInSaoPaulo()) {
  const year = Number(period.start.slice(0, 4));
  const expected = yearPeriod(year, today);
  return period.start === expected.start && period.end === expected.end ? String(year) : '';
}
export function buildExpenseSeries(daily:{date:string;totalCents:number}[],start:string,end:string) {
  daily = daily.filter(day => day.date >= start && day.date <= end);
  const duration=daysBetween(start,end);
  const seriesInterval:'day'|'month'|'year'=duration<=90?'day':duration<=366*5?'month':'year';
  const periodKey=(date:string)=>seriesInterval==='day'?date:seriesInterval==='month'?`${date.slice(0,7)}-01`:`${date.slice(0,4)}-01-01`;
  const byPeriod=new Map<string,number>();
  for(const day of daily){const key=periodKey(day.date);byPeriod.set(key,sumCents([byPeriod.get(key)||0, day.totalCents]));}
  const series=[];
  for(let date=periodKey(start);date<=end;){
    series.push({date,totalCents:byPeriod.get(date)||0});
    if(seriesInterval==='day')date=addDays(date,1);
    else {const next=new Date(`${date}T12:00:00Z`);if(seriesInterval==='month')next.setUTCMonth(next.getUTCMonth()+1);else next.setUTCFullYear(next.getUTCFullYear()+1);date=next.toISOString().slice(0,10);}
  }
  const positive=daily.filter(day=>day.totalCents>0);
  const peakDay=positive.reduce<(typeof daily)[number]|null>((peak,day)=>!peak||day.totalCents>peak.totalCents?day:peak,null);
  return {seriesInterval,series,peakDay,daysWithExpenses:positive.length};
}
export function newExpenseRequestId() {
  // getRandomValues works on LAN HTTP too; randomUUID requires a secure context.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64; bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
export const ITEM_UNITS = ["un", "kg", "g", "L", "ml", "pacote", "caixa"] as const;
export const CONTENT_UNITS = ["kg", "g", "L", "ml", "un"] as const;
export type PackageContent = { quantity: number; unit: typeof CONTENT_UNITS[number] };
export type IngredientDay = { productId: string; unit: string; date: string; quantity: string; totalCents: number };
export type IngredientPrice = { date: string; quantity: string; amountCents: number; priceCents: string };
export type ExpenseItem = { stock?: boolean; packageContent?: PackageContent; productId?: string; name: string; quantity: number; unit: typeof ITEM_UNITS[number]; amountCents: number };
export type ProductTotal = ExpenseItem & { purchases: number; quantityText?: string; averagePriceCents?: string; recentPrices?: IngredientPrice[] };
export type ExpenseInput = { items?: ExpenseItem[]; description: string; amountCents: number; date: string; category: ExpenseCategory; merchant: string; status: ExpenseStatus; paymentMethod: PaymentMethod; notes: string };
export type ExpenseRecord = ExpenseInput & { id: string; createdBy: string; authorName: string; version: number; createdAt: string; canManage: boolean; isDemo: boolean };
export type ExpenseFilters = { start: string; end: string; category: string; merchant?: string; status: string; paymentMethod?: string; q: string; page: number };
export type ExpenseDashboardData = {
  products?: ProductTotal[];
  ingredientDaily?: IngredientDay[];
  productDaily?: { date: string; productId: string; name: string; totalCents: number }[];
  finance?: FinanceComparison;
  categoryOptions?: CategoryOption[];
  merchantOptions?: import("./catalog-shared").MerchantOption[];
  filters: ExpenseFilters; expenses: ExpenseRecord[]; count: number; pages: number; pageSize: number; years: number[];
  summary: { totalCents: number; paidCents: number; pendingCents: number; count: number; averageDailyCents: number; previousTotalCents: number; changePercent: string | null };
  categories: { category: ExpenseCategory; totalCents: number; count: number }[];
  /** Totals per category and purchase place (merchant), for the purchase-place chart. */
  categoryMerchants?: { category: ExpenseCategory; merchant: string; totalCents: number; count: number }[];
  seriesInterval: 'day' | 'month' | 'year';
  peakDay: {date:string;totalCents:number} | null; daysWithExpenses:number; availablePeriod:{start:string;end:string}|null;
  series: { date: string; totalCents: number }[];
};

export function trendPeriodLabel(date:string,interval:'day'|'month'|'year',short=false) {
  if(interval==='year')return date.slice(0,4);
  if(interval==='day')return short?displayDate(date).slice(0,5):displayDate(date);
  return short?`${date.slice(5,7)}/${date.slice(2,4)}`:new Intl.DateTimeFormat('pt-BR',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(`${date}T12:00:00Z`));
}
