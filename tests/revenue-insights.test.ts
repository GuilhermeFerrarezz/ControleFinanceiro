import { test } from 'node:test';
import assert from 'node:assert/strict';
import { averageCents } from '../src/lib/financial-math';
import { averageCount, averageTicket, elapsedPeriod, previousPeriod, revenueInsights, revenueTotals, sortRevenue, weekdayAverages } from '../src/lib/revenue-insights';

const range = (start: string, end: string) => ({ start, end });

test('totais e médias dividem pelo período e o ticket ignora dias sem pedidos', () => {
  const rows = [
    { date: '2026-11-02', totalCents: 1_500_000, orderCount: 300, deliveryMeals: 0 },
    { date: '2026-11-03', totalCents: 500_000, orderCount: null },
  ];
  const totals = revenueTotals(rows);
  assert.deepEqual([totals.totalCents, totals.orders, totals.deliveryMeals, totals.dineInMeals], [2_000_000, 300, 0, null]);
  const result = revenueInsights(rows, [{ date: '2026-10-05', totalCents: 1_600_000, orderCount: 400 }], range('2026-11-01', '2026-11-30'));
  assert.equal(averageCents(totals.totalCents, result.days), 66_667); // R$ 20.000,00 / 30
  assert.equal(averageCount(totals.orders!, result.days), 10);
  assert.equal(averageCount(100, 3), 33.3);
  assert.equal(result.ticketCents, 5000);
  assert.deepEqual([result.revenueChange, result.ordersChange, result.ticketChange], ['25', '-25', '25']);
});

test('indicadores ficam vazios sem registros, sem pedidos ou sem base anterior', () => {
  const empty = revenueInsights([], [], range('2026-11-01', '2026-11-30'));
  assert.deepEqual([empty.ticketCents, empty.revenueChange, empty.ordersChange, empty.ticketChange], [null, null, null, null]);
  assert.equal(revenueTotals([{ date: '2026-11-01', totalCents: 0, orderCount: 0 }]).ticketCents, null);
  assert.equal(averageTicket([{ date: '2026-11-01', totalCents: 1000 }]), null);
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

test('média por dia da semana usa só dias registrados e começa na segunda-feira', () => {
  const days = weekdayAverages([
    { date: '2026-11-02', totalCents: 10000, orderCount: 5 }, // Monday
    { date: '2026-11-09', totalCents: 20000 },
    { date: '2026-11-08', totalCents: 0, orderCount: 0 }, // Sunday
  ]);
  assert.deepEqual(days[0], { label: 'Segunda-feira', days: 2, averageCents: 15000, averageOrders: 5 });
  assert.deepEqual(days[1], { label: 'Terça-feira', days: 0, averageCents: null, averageOrders: null });
  assert.deepEqual(days[6], { label: 'Domingo', days: 1, averageCents: 0, averageOrders: 0 });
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
