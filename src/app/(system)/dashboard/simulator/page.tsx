import { redirect } from 'next/navigation';
import { currentUser } from '@/src/lib/auth';
import { expenseFilters } from '@/src/lib/expenses';
import { inTransaction } from '@/src/lib/postgres';
import { sumCents } from '@/src/lib/financial-math';
import { listRevenue } from '@/src/lib/revenue';
import { userRestaurants } from '@/src/lib/restaurants';
import { categoryInfo, daysBetween, todayInSaoPaulo } from '@/src/lib/expense-shared';
import { InputError } from '@/src/lib/validation';
import { defaultCostType } from '@/src/lib/revenue-share';
import { listCategories } from '@/src/models/Catalog';
import { listCostTypes } from '@/src/models/CostType';
import { expenseBounds, expenseCategories, expenseYears } from '@/src/models/Expense';
import Header from '@/src/components/cabecalho/page';
import MonthFilter from '@/src/components/MonthFilter';
import PeriodFilters from '@/src/components/PeriodFilters';
import DateRangeFields from '@/src/components/DateRangeFields';
import FinanceNav from '@/src/components/FinanceNav';
import RevenueSimulator from '@/src/components/RevenueSimulator';
import styles from '@/src/components/finance.module.css';
import RestaurantSwitcher from '../RestaurantSwitcher';

export const metadata = { title: 'Simulador | Saldo da Casa' };
const path = '/dashboard/simulator';

export default async function SimulatorPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await currentUser();
  if (!user) redirect('/login');
  if (!user.empresaId) redirect('/home');
  const empresaId = user.empresaId;

  const params = await searchParams;
  const query = new URLSearchParams();
  for (const field of ['start', 'end', 'year', 'month', 'monthYear'] as const) {
    const value = params[field];
    if (typeof value === 'string') query.set(field, value);
  }
  let period;
  let error = '';
  try { period = expenseFilters(query); }
  catch (cause) {
    if (!(cause instanceof InputError)) throw cause;
    period = expenseFilters();
    error = cause.message;
  }
  const { totals, options, costTypes, revenue, years, available } = await inTransaction(async client => ({
    totals: await expenseCategories(empresaId, period, client),
    options: await listCategories(empresaId, client),
    costTypes: await listCostTypes(empresaId, client),
    revenue: await listRevenue(empresaId, period, client),
    years: await expenseYears(empresaId, client),
    available: await expenseBounds(empresaId, client),
  }), true);
  const revenueCents = sumCents(revenue.map(row => row.totalCents));
  const categories = totals.map(({ category, totalCents }) => {
    const { label, color } = categoryInfo(category, options);
    return { id: category, label, color, totalCents };
  });
  // Archived categories stay available while the period still has expenses in them.
  const classifiable = options.filter(option => !option.archived || totals.some(total => total.category === option.id))
    .map(({ id, label }) => ({ id, label })).sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'));
  const types = { ...Object.fromEntries(options.map(({ id, label }) => [id, defaultCostType(label)])), ...costTypes };
  const periodDays = daysBetween(period.start, period.end);

  return <>
    <Header nome={user.empresaNome || 'Meu restaurante'} user={user} />
    <main className={styles.main}>
      <FinanceNav active="simulator" />
      <div className={styles.heading}>
        <div><h1>Gastos sobre o faturamento</h1><p>Veja quanto cada categoria representa do que você faturou e simule outros valores.</p></div>
        <RestaurantSwitcher restaurants={await userRestaurants(user.id)} selected={empresaId} />
      </div>
      {error && <p className={styles.error} role="alert">{error}</p>}
      <PeriodFilters start={period.start} end={period.end} advancedLabel="Datas personalizadas"
        primary={<MonthFilter action={path} start={period.start} />}>
        <form key={period.start + period.end} method="get" action={path} className={styles.filters}>
          <DateRangeFields start={period.start} end={period.end} years={years} today={todayInSaoPaulo()} available={available} />
          <button type="submit" className="button">Aplicar período</button>
        </form>
      </PeriodFilters>
      <p className={styles.periodLine}>Faturamento registrado em {revenue.length} de {periodDays} dias. Inclui todos os gastos do período, pagos e a pagar.
        {revenue.length > 0 && revenue.length < periodDays && ' Se faltar lançar algum dia de venda, as porcentagens ficam maiores do que as reais.'}</p>
      <RevenueSimulator key={`${empresaId}-${period.start}-${period.end}-${revenueCents}`} empresaId={empresaId} revenueCents={revenueCents} categories={categories}
        classifiable={classifiable} initialTypes={types} />
    </main>
  </>;
}
