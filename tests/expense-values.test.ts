import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, daysBetween, monthPeriod, yearPeriod, selectedPeriodYear, buildExpenseSeries, newExpenseRequestId, parseMoneyInput, maskMoneyInput, moneyInputValue } from '../src/lib/expense-shared';
import { dateValue, expenseFilters, validateExpense } from '../src/lib/expenses';

test('valores em reais são convertidos para centavos sem arredondamento binário', () => {
  for (const [value, expected] of [['0,01', 1], ['10,10', 1010], ['125,9', 12590], ['1.234,56', 123456], ['R$ 1.250,00', 125000], ['99999999,99', 9999999999]] as const) assert.equal(parseMoneyInput(value), expected);
  for (const value of ['0', '-1,00', '10,999', '12.34', '1e3', 'Infinity', '', '100000000,00', '1,234.56']) assert.equal(parseMoneyInput(value), null);
});
test('máscara de valor coloca a vírgula sozinha e continua aceita pela validação', () => {
  for (const [typed, expected] of [['1', '0,01'], ['12', '0,12'], ['123', '1,23'], ['1234', '12,34'], ['123456', '1.234,56'], ['999999999999', '9.999.999.999,99'],
    ['R$ 1.250,90', '1.250,90'], ['45,9', '4,59'], ['0', '0,00'], ['0,001', '0,01'], ['abc', ''], ['', '']] as const) assert.equal(maskMoneyInput(typed), expected, typed);
  assert.equal(maskMoneyInput('12,3', '12,34'), '1,23'); // apagar um dígito
  assert.equal(maskMoneyInput('0,0', '0,00'), ''); // apagar o último dígito limpa o campo
  assert.equal(maskMoneyInput('0,000', '0,00'), '0,00');
  for (const cents of [1, 99, 100, 12590, 123456, 9999999999]) assert.equal(parseMoneyInput(moneyInputValue(cents)), cents);
  assert.equal(parseMoneyInput(moneyInputValue(0), true), 0);
});
test('datas de calendário, anos bissextos e período anterior são consistentes', () => {
  assert.equal(dateValue('2024-02-29'), '2024-02-29');
  for (const value of ['2026-02-29', '2026-02-30', '2026-13-01', '30/10/2026', '2026-01-01T00:00:00Z']) assert.throws(() => dateValue(value));
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
  assert.equal(daysBetween('2024-01-01', '2024-12-31'), 366);
  assert.deepEqual(monthPeriod('2026-10-30'), { start: '2026-10-01', end: '2026-10-30' });
  assert.throws(() => expenseFilters(new URLSearchParams('start=2026-10-30&end=2026-10-01')));
  assert.equal(expenseFilters(new URLSearchParams('start=2024-01-01&end=2026-01-01')).start,'2024-01-01');
});
test('validação rejeita valores fracionários em centavos e categorias arbitrárias', () => {
  const body = { description: 'Compra', amountCents: 12345, date: '2026-10-01', category: 'alimentos' };
  assert.equal(validateExpense(body).amountCents, 12345);
  for (const value of [0, -1, 1.5, NaN, Infinity, '100']) assert.throws(() => validateExpense({ ...body, amountCents: value }));
  assert.throws(() => validateExpense({ ...body, category: 'inventada' }));
  assert.throws(() => validateExpense({ ...body, status: 'inventado' }));
});
test('a proteção contra duplicidade pode gerar identificadores fora de contexto HTTPS', () => {
  const first = newExpenseRequestId(); const second = newExpenseRequestId();
  assert.match(first, /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
  assert.notEqual(first, second);
});

test('períodos anuais abrangem o ano completo e limitam o ano atual a hoje', () => {
  assert.deepEqual(yearPeriod(2025,'2026-10-30'),{start:'2025-01-01',end:'2025-12-31'});
  assert.deepEqual(yearPeriod(2026,'2026-10-30'),{start:'2026-01-01',end:'2026-10-30'});
  assert.equal(selectedPeriodYear(yearPeriod(2025,'2026-10-30'),'2026-10-30'),'2025');
  assert.equal(selectedPeriodYear({start:'2025-02-01',end:'2025-12-31'},'2026-10-30'),'');
  const leap=expenseFilters(new URLSearchParams('year=2024'));
  assert.equal(daysBetween(leap.start,leap.end),366);
  for(const year of ['abc',"2025 OR 1=1",'2025.5','1999','2101','']) assert.throws(()=>expenseFilters(new URLSearchParams({year})));
});

test('o gráfico anual agrupa por mês preservando centavos e dias sem gasto',()=>{
  const daily=Array.from({length:366},(_,index)=>({date:addDays('2024-01-01',index),totalCents:index===0?101:index===59?250:0}));
  const result=buildExpenseSeries(daily,'2024-01-01','2024-12-31');
  assert.equal(result.seriesInterval,'month');assert.equal(result.series.length,12);
  assert.equal(result.series[0].totalCents,101);assert.equal(result.series[1].totalCents,250);
  assert.equal(result.series[2].totalCents,0);
  assert.equal(result.series.reduce((sum,row)=>sum+row.totalCents,0),351);
  assert.equal(buildExpenseSeries(daily.slice(0,30),'2024-01-01','2024-01-30').seriesInterval,'day');
});

test('intervalos extensos usam pontos anuais sem perder totais ou inflar dias com gastos',()=>{
  const result=buildExpenseSeries([{date:'2025-03-10',totalCents:101},{date:'2030-12-01',totalCents:999}], '2000-01-01','2100-12-31');
  assert.equal(result.seriesInterval,'year');assert.equal(result.series.length,101);
  assert.equal(result.series.reduce((sum,row)=>sum+row.totalCents,0),1100);
  assert.equal(result.daysWithExpenses,2);assert.equal(result.peakDay?.date,'2030-12-01');
});


test('produtos opcionais aceitam quantidades fracionadas e detalhamento parcial sem duplicar o total', () => {
  const base = { description: 'Mercado BH', amountCents: 10000, date: '2026-11-11', category: 'alimentos' };
  const item = { name: ' Carne  bovina ', quantity: 1.125, unit: 'kg', amountCents: 4500 };
  assert.equal(validateExpense(base).items, undefined);
  assert.deepEqual(validateExpense({ ...base, items: [] }).items, undefined);
  const detailed = validateExpense({ ...base, items: [item] });
  assert.equal(detailed.amountCents, 10000);
  assert.equal(detailed.items![0].name, 'Carne bovina');
  assert.equal(detailed.items![0].quantity, 1.125);
  for (const patch of [{ name: '' }, { name: 'x'.repeat(121) }, { name: 'a\0b' }, { quantity: 0 }, { quantity: -1 }, { quantity: 1.1234 }, { quantity: '2' }, { quantity: Infinity }, { unit: 'inválida' }, { amountCents: 1.5 }, { amountCents: 0 }]) {
    assert.throws(() => validateExpense({ ...base, items: [{ ...item, ...patch }] }));
  }
  for (const items of [null, {}, [null], Array(51).fill(item), [{ ...item, amountCents: 10001 }], [item, item, item]]) {
    assert.throws(() => validateExpense({ ...base, items }));
  }
});


test('buscas com caracteres nulos são rejeitadas antes de consultar PostgreSQL', () => {
  assert.throws(() => expenseFilters(new URLSearchParams({ q: 'arroz\0' })), /Filtros inválidos/);
});
