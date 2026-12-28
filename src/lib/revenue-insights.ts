import { averageCents, changePercent, sumCents } from './financial-math';
import { addDays, daysBetween, type DailyRevenue } from './expense-shared';

type Period = { start: string; end: string };
const lastDayOfMonth = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);

/** Zero revenue, like a missing record, means the restaurant did not open. Averages use only open days. */
export const openDays = (rows: DailyRevenue[]) => rows.filter(row => row.totalCents > 0);

/** Ignores days that have not happened yet, unless they already have revenue. */
export function elapsedPeriod(rows: DailyRevenue[], { start, end }: Period, today: string): Period {
  const reached = rows.reduce((last, row) => row.date > last ? row.date : last, today < start ? start : today);
  return { start, end: reached < end ? reached : end };
}

/**
 * A period within one month compares with the same days of the previous month, and one that starts in
 * January compares with the same dates of the previous year. Any other uses the same number of days just before it.
 */
export function previousPeriod({ start, end }: Period): Period {
  const year = Number(start.slice(0, 4)), month = Number(start.slice(5, 7));
  if (start.endsWith('-01') && start.slice(0, 7) === end.slice(0, 7)) {
    const last = lastDayOfMonth(year, month - 1);
    const sameDay = `${last.slice(0, 7)}-${end.slice(8)}`;
    return { start: `${last.slice(0, 7)}-01`, end: end === lastDayOfMonth(year, month) || sameDay > last ? last : sameDay };
  }
  if (start.endsWith('-01-01') && start.slice(0, 4) === end.slice(0, 4)) {
    const last = lastDayOfMonth(year - 1, Number(end.slice(5, 7)));
    const sameDay = `${year - 1}${end.slice(4)}`;
    return { start: `${year - 1}-01-01`, end: end === lastDayOfMonth(year, Number(end.slice(5, 7))) || sameDay > last ? last : sameDay };
  }
  const previousEnd = addDays(start, -1);
  return { start: addDays(previousEnd, 1 - daysBetween(start, end)), end: previousEnd };
}

/** Average with one decimal place, for quantities. */
export const averageCount = (total: number, days: number) => averageCents(total * 10, days) / 10;

export function averageTicket(rows: DailyRevenue[]): number | null {
  // Revenue from days without an order count would inflate the ticket.
  const counted = openDays(rows).filter(row => row.orderCount != null);
  const orders = sumCents(counted.map(row => row.orderCount!));
  return orders ? averageCents(sumCents(counted.map(row => row.totalCents)), orders) : null;
}

/** Quantities are null when no day in the period informed them, which differs from zero. */
export function revenueTotals(rows: DailyRevenue[]) {
  const quantity = (key: 'orderCount' | 'deliveryMeals' | 'dineInMeals' | 'mealsSold') => {
    const values = rows.flatMap(row => row[key] == null ? [] : [row[key]]);
    return values.length ? sumCents(values) : null;
  };
  return {
    totalCents: sumCents(rows.map(row => row.totalCents)), recordedDays: rows.length, openDays: openDays(rows).length, orders: quantity('orderCount'),
    orderDays: rows.filter(row => row.orderCount != null).length, ticketCents: averageTicket(rows),
    deliveryMeals: quantity('deliveryMeals'), dineInMeals: quantity('dineInMeals'), mealsSold: quantity('mealsSold'),
  };
}

export function revenueInsights(rows: DailyRevenue[], previousRows: DailyRevenue[]) {
  const current = revenueTotals(rows), previous = revenueTotals(previousRows);
  return {
    openDays: current.openDays, ticketCents: current.ticketCents,
    previous: { ...previous, orders: previous.orders ?? 0 },
    revenueChange: current.recordedDays ? changePercent(current.totalCents, previous.totalCents) : null,
    ordersChange: current.orders === null ? null : changePercent(current.orders, previous.orders ?? 0),
    ticketChange: current.ticketCents !== null && previous.ticketCents ? changePercent(current.ticketCents, previous.ticketCents) : null,
  };
}

const WEEKDAYS = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];

/** Monday to Sunday. Averages use only open days. */
export function weekdayAverages(rows: DailyRevenue[]) {
  return [1, 2, 3, 4, 5, 6, 0].map(weekday => {
    const recorded = rows.filter(row => new Date(`${row.date}T12:00:00Z`).getUTCDay() === weekday);
    const { totalCents, openDays: days, orders, orderDays } = revenueTotals(openDays(recorded));
    return {
      label: WEEKDAYS[weekday], days, closed: !days && recorded.length > 0,
      averageCents: days ? averageCents(totalCents, days) : null,
      averageOrders: orders !== null ? averageCount(orders, orderDays) : null,
    };
  });
}

export type RevenueSort = { key: 'date' | 'totalCents' | 'deliveryMeals' | 'dineInMeals' | 'mealsSold' | 'orderCount' | 'ticket'; descending: boolean };

/** Days without the chosen value always go last; ties show the most recent day first. */
export function sortRevenue(rows: DailyRevenue[], { key, descending }: RevenueSort): DailyRevenue[] {
  const direction = descending ? -1 : 1;
  const value = (row: DailyRevenue) => key === 'ticket' ? averageTicket([row]) : key === 'date' ? null : row[key] ?? null;
  return [...rows].sort((a, b) => {
    if (key === 'date') return a.date.localeCompare(b.date) * direction;
    const left = value(a), right = value(b);
    if (left === null || right === null) return Number(left === null) - Number(right === null) || b.date.localeCompare(a.date);
    return (left - right) * direction || b.date.localeCompare(a.date);
  });
}
