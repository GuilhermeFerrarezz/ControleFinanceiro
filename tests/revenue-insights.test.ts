import { test } from 'node:test';
import assert from 'node:assert/strict';
import { averageCents } from '../src/lib/financial-math';
import { averageCount, averageTicket, elapsedPeriod, previousPeriod, revenueInsights, revenueTotals, sortRevenue, weekdayAverages } from '../src/lib/revenue-insights';

const range = (start: string, end: string) => ({ start, end });

test('totais e ticket ignoram dias sem pedidos informados', () => {
  const rows = [
    { date: '2026-11-02', totalCents: 1_500_000, orderCount: 300, deliveryMeals: 0 },
    { date: '2026-11-03', totalCents: 500_000, orderCount: null },
  ];
  const totals = revenueTotals(rows);
  assert.deepEqual([totals.totalCents, totals.orders, totals.deliveryMeals, totals.dineInMeals], [2_000_000, 300, 0, null]);
  const result = revenueInsights(rows, [{ date: '2026-10-05', totalCents: 1_600_000, orderCount: 400 }]);
  assert.equal(averageCount(100, 3), 33.3);
  assert.equal(result.ticketCents, 5000);
  assert.deepEqual([result.revenueChange, result.ordersChange, result.ticketChange], ['25', '-25', '25']);
});

test('indicadores ficam vazios sem registros, sem pedidos ou sem base anterior', () => {
  const empty = revenueInsights([], []);
  assert.deepEqual([empty.ticketCents, empty.revenueChange, empty.ordersChange, empty.ticketChange], [null, null, null, null]);
  assert.equal(revenueTotals([{ date: '2026-11-01', totalCents: 0, orderCount: 0 }]).ticketCents, null);
  assert.equal(averageTicket([{ date: '2026-11-01', totalCents: 1000 }]), null);
});

test('médias dividem só pelos dias abertos, sem contar faturamento zero ou ausente', () => {
  // 21 open days out of 30: 4 recorded as zero and 5 without a record.
  const rows = Array.from({ length: 25 }, (_, index) => ({
    date: `2026-11-${String(index + 1).padStart(2, '0')}`, totalCents: index < 21 ? 100_000 : 0, orderCount: index < 21 ? 40 : 0,
  }));
  const totals = revenueTotals(rows);
  assert.deepEqual([totals.recordedDays, totals.openDays], [25, 21]);
  assert.equal(averageCents(totals.totalCents, totals.openDays), 100_000);
  assert.equal(averageCount(totals.orders!, totals.openDays), 40);
  assert.equal(revenueTotals([{ date: '2026-11-01', totalCents: 0, orderCount: 3 }]).ticketCents, null);
});

test('dias futuros não reduzem a média, exceto quando já têm faturamento', () => {
  const month = range('2026-12-01', '2026-12-31');
  assert.deepEqual(elapsedPeriod([], month, '2026-12-26'), range('2026-12-01', '2026-12-26'));
  assert.deepEqual(elapsedPeriod([{ date: '2026-12-28', totalCents: 1 }], month, '2026-12-26'), range('2026-12-01', '2026-12-28'));
  assert.deepEqual(elapsedPeriod([], month, '2027-02-01'), month);
  assert.deepEqual(elapsedPeriod([], month, '2026-11-01'), range('2026-12-01', '2026-12-01'));
});

test('período anterior respeita meses, anos e intervalos livres', () => {
  const cases = [
    ['2026-12-01', '2026-12-26', '2026-11-01', '2026-11-26'],
    ['2026-02-01', '2026-02-28', '2026-01-01', '2026-01-31'],
    ['2026-03-01', '2026-03-30', '2026-02-01', '2026-02-28'],
    ['2026-01-01', '2026-01-10', '2025-12-01', '2025-12-10'],
    ['2026-01-01', '2026-12-26', '2025-01-01', '2025-12-26'],
    ['2028-01-01', '2028-02-29', '2027-01-01', '2027-02-28'],
    ['2026-11-10', '2026-11-16', '2026-11-03', '2026-11-09'],
  ];
  for (const [start, end, previousStart, previousEnd] of cases) assert.deepEqual(previousPeriod(range(start, end)), range(previousStart, previousEnd));
});

test('média por dia da semana usa só dias abertos e começa na segunda-feira', () => {
  const days = weekdayAverages([
    { date: '2026-11-02', totalCents: 10000, orderCount: 5 }, // Monday
    { date: '2026-11-09', totalCents: 20000 },
    { date: '2026-11-16', totalCents: 0, orderCount: 0 },
    { date: '2026-11-08', totalCents: 0, orderCount: 0 }, // Sunday
  ]);
  assert.deepEqual(days[0], { label: 'Segunda-feira', days: 2, closed: false, averageCents: 15000, averageOrders: 5 });
  assert.deepEqual(days[1], { label: 'Terça-feira', days: 0, closed: false, averageCents: null, averageOrders: null });
  assert.deepEqual(days[6], { label: 'Domingo', days: 0, closed: true, averageCents: null, averageOrders: null });
});

test('tabela ordena por qualquer métrica e deixa dias sem o dado no final', () => {
  const rows = [
    { date: '2026-11-01', totalCents: 9000, deliveryMeals: 5, orderCount: 9 },
    { date: '2026-11-02', totalCents: 5000, deliveryMeals: null, orderCount: 1 },
    { date: '2026-11-03', totalCents: 7000, deliveryMeals: 0, orderCount: 0 },
    { date: '2026-11-04', totalCents: 5000, deliveryMeals: 8 },
  ];
  const days = (key: Parameters<typeof sortRevenue>[1]['key'], descending: boolean) => sortRevenue(rows, { key, descending }).map(row => Number(row.date.slice(-2)));
  assert.deepEqual(days('date', true), [4, 3, 2, 1]);
  assert.deepEqual(days('date', false), [1, 2, 3, 4]);
  assert.deepEqual(days('totalCents', true), [1, 3, 4, 2]);
  assert.deepEqual(days('deliveryMeals', true), [4, 1, 3, 2]);
  assert.deepEqual(days('deliveryMeals', false), [3, 1, 4, 2]);
  assert.deepEqual(days('ticket', true), [2, 1, 4, 3]);
  assert.equal(rows[0].date, '2026-11-01');
});
