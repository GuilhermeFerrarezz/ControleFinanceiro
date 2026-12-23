import { assertStockBalances } from './inventory';
import { resolveExpenseProducts } from './expense-product-catalog';
import { isDeepStrictEqual } from 'node:util';
import { validateExpenseItems } from './expense-items';
import { averageCents, changePercent, subtractCents, sumCents } from './financial-math';
import { expenseIngredientDaily, expenseProductDaily, expenseProducts, deleteExpensesInPeriod, expenseBounds, expenseYears, expenseCategories, expenseCategoryMerchants, expenseDaily, expenseDailyByCategory, expenseTotals, findExpense, insertExpense, insertExpenseAudit, listExpenses, updateExpense, type IExpense } from '../models/Expense';
import { inTransaction } from './postgres';
import { financeComparison, financeDays } from './revenue';
import { InputError } from './validation';
import { findMembership } from '../models/Membership';
import { requireCurrentCredentials, type Reauthentication } from './reauthentication';
import { listCategories, listMerchants, lockCatalog } from '../models/Catalog';
import { addDays, buildExpenseSeries, categoryInfo, daysBetween, EXPENSE_CATEGORIES, MAX_AMOUNT_CENTS, monthPeriod, yearPeriod, todayInSaoPaulo, PAYMENT_METHODS, type ExpenseDashboardData, type ExpenseFilters, type ExpenseInput, type ExpenseRecord } from './expense-shared';

export type ExpenseActor = { id: string; empresaId: string; role?: string };
export class ExpenseError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}
export function dateValue(value: unknown) {
  if (typeof value !== 'string' || !/^(20\d{2}|2100)-\d{2}-\d{2}$/.test(value)) throw new InputError('Informe uma data válida.');
  const parsed = new Date(`${value}T12:00:00Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) throw new InputError('Informe uma data válida.');
  return value;
}
function text(value: unknown, label: string, max: number, required = false) {
  if (value === undefined && !required) return '';
  if (typeof value !== 'string' || value.includes('\0') || value.trim().length > max || (required && value.trim().length < 2)) throw new InputError(`${label}: ${required ? 'informe pelo menos 2 caracteres e ' : 'use '}no máximo ${max} caracteres, sem caracteres nulos.`);
  return value.trim();
}
export function validateExpense(body: Record<string, unknown>): ExpenseInput {
  if (!Number.isSafeInteger(body.amountCents) || Number(body.amountCents) <= 0 || Number(body.amountCents) > MAX_AMOUNT_CENTS) throw new InputError('Informe um valor válido maior que zero, com até duas casas decimais.');
  if (!validCategoryKey(body.category)) throw new InputError('Escolha uma categoria válida.');
  const status = body.status ?? 'paid';
  const paymentMethod = body.paymentMethod ?? 'not_informed';
  if (status !== 'paid' && status !== 'pending') throw new InputError('Escolha uma situação de pagamento válida.');
  if (!PAYMENT_METHODS.some(method => method.id === paymentMethod)) throw new InputError('Escolha uma forma de pagamento válida.');
  const items = validateExpenseItems(body.items, Number(body.amountCents));
  return { ...(items.length ? { items } : {}), description: text(body.description, 'Descrição', 120, true), merchant: text(body.merchant, 'Local ou favorecido', 120),
    notes: text(body.notes, 'Observações', 1000), amountCents: body.amountCents as number, date: dateValue(body.date),
    category: body.category as ExpenseInput['category'], status, paymentMethod: paymentMethod as ExpenseInput['paymentMethod'] };
}
function validCategoryKey(value: unknown) {
  return typeof value === 'string' && (EXPENSE_CATEGORIES.some(category => category.id === value) || /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value));
}
async function requireCategory(empresaId: string, category: string, client: import('./postgres').Queryable) {
  await lockCatalog(empresaId, client);
  if (!(await listCategories(empresaId, client)).some(item => item.id === category && !item.archived)) throw new InputError('Categoria não cadastrada ou excluída neste restaurante.');
}
export function uuidValue(value: unknown) {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) throw new InputError('Identificador inválido.');
  return value;
}
export function versionValue(value: unknown) {
  if (!Number.isSafeInteger(value) || Number(value) < 1) throw new InputError('Versão do lançamento inválida. Atualize a página.');
  return value as number;
}
export function expenseFilters(params = new URLSearchParams()): ExpenseFilters {
  const year = params.get('year');
  if (year !== null && !/^(20[0-9]{2}|2100)$/.test(year)) throw new InputError('Escolha um ano válido.');
  const month = params.get('month');
  const monthYear = params.get('monthYear');
  if (month !== null && (!monthYear || !/^(20\d{2}|2100)$/.test(monthYear) || !/^(0[1-9]|1[0-2])$/.test(month))) {
    throw new InputError('Selecione um mês e um ano entre 2000 e 2100.');
  }
  const defaults = year === null ? monthPeriod() : yearPeriod(Number(year));
  const start = dateValue(month !== null ? `${monthYear}-${month}-01`
    : (year === null ? params.get('start') : null) || defaults.start);
  const end = dateValue(month !== null ? new Date(Date.UTC(Number(monthYear), Number(month), 0)).toISOString().slice(0, 10)
    : (year === null ? params.get('end') : null) || defaults.end);
  if (start > end) throw new InputError('A data inicial deve ser anterior ou igual à data final.');
  const category = params.get('category') || '';
  const status = params.get('status') || '';
  const paymentMethod = params.get('paymentMethod') || '';
  const merchant = text(params.get('merchant') ?? undefined, 'Local', 120);
  const q = (params.get('q') || '').trim();
  const page = Number(params.get('page') || 1);
  if (category && !validCategoryKey(category)) throw new InputError('Categoria de filtro inválida.');
  if (status && !['paid', 'pending'].includes(status)) throw new InputError('Situação de filtro inválida.');
  if (paymentMethod && !PAYMENT_METHODS.some(method => method.id === paymentMethod)) throw new InputError('Forma de pagamento de filtro inválida.');
  if (q.includes('\0') || q.length > 120 || !Number.isSafeInteger(page) || page < 1 || page > 100000) throw new InputError('Filtros inválidos.');
  return { start, end, category, merchant, status, paymentMethod, q, page };
}
const inputSnapshot = (expense: IExpense) => Object.fromEntries(['description','amountCents','date','category','merchant','status','paymentMethod','notes','items','version','deletedAt'].map(field => [field, expense[field as keyof IExpense]]));
export async function createExpense(actor: ExpenseActor, input: ExpenseInput, requestId: string) {
  return inTransaction(async client => {
    if (!await findMembership(actor.id,actor.empresaId,client,true)) throw new ExpenseError('Você não tem mais acesso a este restaurante.',403);
    await requireCategory(actor.empresaId, input.category, client);
    input = await resolveExpenseProducts(actor.empresaId, input, client);
    const { expense, created } = await insertExpense(actor.empresaId,actor.id,requestId,input,client);
    if (!created) {
      const matches = expense.createdBy === actor.id && !expense.deletedAt && isDeepStrictEqual(expense.items || [], input.items || []) && Object.entries(input).every(([field,value]) => (field === 'items' ? isDeepStrictEqual(expense.items || [], value) : expense[field as keyof IExpense] === value));
      if (!matches) throw new ExpenseError('Este envio já foi utilizado. Atualize a página antes de tentar novamente.',409);
      return { id: expense.id, replayed: true };
    }
    await insertExpenseAudit(expense,actor.id,'created',null,inputSnapshot(expense),client);
    return { id: expense.id, replayed: false };
  });
}
export async function changeExpense(actor: ExpenseActor,id: string,version: number,input: ExpenseInput | null) {
  await inTransaction(async client => {
    const membership = await findMembership(actor.id,actor.empresaId,client,true);
    if (!membership) throw new ExpenseError('Você não tem mais acesso a este restaurante.',403);
    await lockCatalog(actor.empresaId, client);
    const expense = await findExpense(id,actor.empresaId,client);
    if (!expense) throw new ExpenseError('Lançamento não encontrado.',404);
    if (input && input.category !== expense.category) await requireCategory(actor.empresaId, input.category, client);
    if (membership.role !== 'owner' && expense.createdBy !== actor.id) throw new ExpenseError('Você pode alterar apenas os seus próprios lançamentos.',403);
    if (expense.version !== version) throw new ExpenseError('Este lançamento foi alterado por outra pessoa. Atualize a lista e tente novamente.',409);
    if (input) input = await resolveExpenseProducts(actor.empresaId, input, client, expense);
    const updated = await updateExpense(id,actor.empresaId,actor.id,input,client);
    await assertStockBalances(actor.empresaId, client);
    await insertExpenseAudit(updated,actor.id,input ? 'updated' : 'deleted',inputSnapshot(expense),inputSnapshot(updated),client);
  });
}
export async function deleteExpensePeriod(actor: ExpenseActor, body: Record<string, unknown>, proof: Reauthentication) {
  const start = dateValue(body.start);
  const end = dateValue(body.end);
  if (start > end) throw new InputError('A data inicial deve ser anterior ou igual à data final.');
  if (body.confirm !== true) throw new InputError('Confirme a exclusão dos lançamentos do período.');
  if (body.empresaId !== actor.empresaId) throw new ExpenseError('O restaurante ativo mudou. Atualize a página.', 409);
  return inTransaction(async client => {
    if (proof.userId !== actor.id) throw new ExpenseError('Credenciais inválidas.', 401);
    await requireCurrentCredentials(proof, client);
    const membership = await findMembership(actor.id, actor.empresaId, client, true);
    if (membership?.role !== 'owner') throw new ExpenseError('Somente o admin pode excluir os lançamentos de um período.', 403);
    await lockCatalog(actor.empresaId, client);
    const deleted = await deleteExpensesInPeriod(actor.empresaId, actor.id, start, end, client);
    await assertStockBalances(actor.empresaId, client);
    return { deleted };
  });
}
function toRecord(row: IExpense,actor: ExpenseActor): ExpenseRecord {
  // Keep persistence metadata out of the API response.
  return { id:row.id,description:row.description,amountCents:row.amountCents,date:row.date,category:row.category,merchant:row.merchant,
    status:row.status,paymentMethod:row.paymentMethod,notes:row.notes,items:row.items || [],createdBy:row.createdBy,authorName:row.authorName,
    version:row.version,createdAt:row.createdAt,isDemo:row.isDemo,canManage:actor.role === 'owner' || row.createdBy === actor.id };
}
export async function expenseDashboard(actor: ExpenseActor,requested: ExpenseFilters): Promise<ExpenseDashboardData> {
  return inTransaction(async client => {
    const { categoryOptions, merchantOptions, filters } = await catalogFilters(actor.empresaId, requested, client);
    const totals = await expenseTotals(actor.empresaId,filters,client);
    const years = Array.from(new Set([Number(todayInSaoPaulo().slice(0,4)), ...await expenseYears(actor.empresaId,client)])).sort((a,b)=>b-a);
    const pageSize=15, pages=Math.max(1,Math.ceil(totals.count/pageSize)), page=Math.min(filters.page,pages);
    const expenses = await listExpenses(actor.empresaId,filters,pageSize,(page-1)*pageSize,client);
    const categories = await expenseCategories(actor.empresaId,filters,client);
    const categoryMerchants = await expenseCategoryMerchants(actor.empresaId,filters,client);
    const daily = await expenseDaily(actor.empresaId,filters,client);
    const isFiltered = filters.category || filters.merchant || filters.status || filters.paymentMethod || filters.q;
    const { expenses: allDaily, revenue } = await financeDays(actor.empresaId, filters, client, isFiltered ? undefined : daily);
    const finance = financeComparison(allDaily, revenue, filters);
    const duration=daysBetween(filters.start,filters.end), previousEnd=addDays(filters.start,-1);
    const previous = await expenseTotals(actor.empresaId,{...filters,start:addDays(previousEnd,-(duration-1)),end:previousEnd},client);
    const trend=buildExpenseSeries(daily,filters.start,filters.end);
    const availablePeriod=await expenseBounds(actor.empresaId,client);
    const products = await expenseProducts(actor.empresaId, filters, client);
    const productDaily = await expenseProductDaily(actor.empresaId, filters, client);
    const ingredientDaily = await expenseIngredientDaily(actor.empresaId, filters, client);
    return { ingredientDaily, productDaily, products, categoryOptions, merchantOptions, finance, filters:{...filters,page},expenses:expenses.map(row=>toRecord(row,actor)),count:totals.count,pages,pageSize,years,
      summary:{...totals,averageDailyCents:averageCents(totals.totalCents,duration),previousTotalCents:previous.totalCents,
        changePercent:changePercent(totals.totalCents,previous.totalCents)},categories,categoryMerchants,...trend,availablePeriod };
  },true);
}
async function catalogFilters(empresaId: string, requested: ExpenseFilters, client: import('./postgres').Queryable) {
  const categoryOptions = await listCategories(empresaId, client);
  const merchantOptions = await listMerchants(empresaId, client);
  const filters = {
    ...requested,
    category: categoryOptions.some(item => !item.archived && item.id === requested.category) ? requested.category : '',
    merchant: merchantOptions.some(item => item.name === requested.merchant) ? requested.merchant : '',
  };
  return { categoryOptions, merchantOptions, filters };
}

export type ExpenseSheetOrder = 'manual' | 'name-asc' | 'name-desc' | 'highest' | 'lowest';
export function expenseSheetOrder(value: string | null): ExpenseSheetOrder {
  if (value === 'name-asc' || value === 'name-desc' || value === 'highest' || value === 'lowest') return value;
  return 'manual';
}

export async function expenseSheet(actor: ExpenseActor, requested: ExpenseFilters, order: ExpenseSheetOrder,
  options?: { detail?: { date: string; category: string; page: number }; exportColumnIds?: string[] }) {
  return inTransaction(async client => {
    const catalog = await catalogFilters(actor.empresaId, requested, client);
    const { filters, categoryOptions } = catalog;
    const daysPerPage = 31;
    const pages = Math.ceil(daysBetween(filters.start, filters.end) / daysPerPage);
    const page = Math.min(filters.page, pages);
    const exporting = options?.exportColumnIds !== undefined;
    const start = exporting ? filters.start : addDays(filters.start, (page - 1) * daysPerPage);
    const end = !exporting && daysBetween(start, filters.end) > daysPerPage
      ? addDays(start, daysPerPage - 1) : filters.end;
    const financialDays = await financeDays(actor.empresaId, filters, client);
    const finance = financeComparison(financialDays.expenses, financialDays.revenue, filters);
    const revenueByDate = new Map(financialDays.revenue.map(item => [item.date, item.totalCents]));
    const costsByDate = new Map(financialDays.expenses.map(item => [item.date, item.totalCents]));
    const categoriesWithExpenses = await expenseCategories(actor.empresaId, filters, client);
    const active = categoryOptions.filter(item => !item.archived && (!filters.category || item.id === filters.category));
    const activeIds = new Set(active.map(item => item.id));
    const historical = categoriesWithExpenses.filter(item => !activeIds.has(item.category))
      .map(item => categoryInfo(item.category, categoryOptions));
    const periodTotals = new Map(categoriesWithExpenses.map(item => [item.category, item.totalCents]));
    const names = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' });
    const positions = new Map(options?.exportColumnIds?.map((id, index) => [id, index]));
    const columns = [...active, ...historical].map(item => ({
      ...item, totalCents: periodTotals.get(item.id) ?? 0,
    })).sort((a, b) => {
      const byName = names.compare(a.label, b.label);
      if (exporting) {
        const position = (positions.get(a.id) ?? Infinity) - (positions.get(b.id) ?? Infinity);
        if (position) return position;
      }
      if (order === 'name-desc') return -byName;
      if (order === 'highest') return b.totalCents - a.totalCents || byName;
      if (order === 'lowest') return a.totalCents - b.totalCents || byName;
      return byName;
    });
    const dayCount = daysBetween(start, end);
    if (exporting && (columns.length + 4 > 16384 || dayCount * (columns.length + 4) > 250000)) {
      throw new InputError('A planilha está muito grande. Reduza o período ou filtre por categoria.');
    }
    const totals = await expenseDailyByCategory(actor.empresaId, { ...filters, start, end }, client);
    const cells = new Map(totals.map(row => [`${row.date}/${row.category}`, row.totalCents]));
    const totalCents = sumCents(columns.map(item => item.totalCents));
    const rows = Array.from({ length: dayCount }, (_, index) => {
      const date = addDays(start, index);
      const revenueCents = revenueByDate.get(date) ?? null;
      const profitCents = revenueCents === null ? null : subtractCents(revenueCents, costsByDate.get(date) ?? 0);
      return { date, revenueCents, profitCents, amounts: columns.map(item => cells.get(`${date}/${item.id}`) ?? 0) };
    });
    let details = null;
    const detail = options?.detail;
    if (detail && rows.some(row => row.date === detail.date) && columns.some(item => item.id === detail.category)) {
      const detailFilters = { ...filters, start: detail.date, end: detail.date, category: detail.category };
      const limit = 20;
      const detailRows = await listExpenses(actor.empresaId, detailFilters, limit + 1, (detail.page - 1) * limit, client);
      details = { ...detail, expenses: detailRows.slice(0, limit).map(row => toRecord(row, actor)), hasNext: detailRows.length > limit };
    }
    return { ...catalog, filters: { ...filters, page }, columns, rows, pages, totalCents, details, finance };
  }, true);
}

export async function expensesForExport(actor: ExpenseActor,filters: ExpenseFilters, client?: import('./postgres').Queryable) {
  const rows=await listExpenses(actor.empresaId,filters,10001,0,client);
  if(rows.length>10000) throw new InputError('A exportação permite até 10 mil gastos. Reduza o período ou use mais filtros.');
  return rows;
}

export async function expenseExportData(actor: ExpenseActor, filters: ExpenseFilters) {
  return inTransaction(async client => ({
    rows: await expensesForExport(actor, filters, client),
    categories: await listCategories(actor.empresaId, client),
    financial: await financeDays(actor.empresaId, filters, client),
  }), true);
}
