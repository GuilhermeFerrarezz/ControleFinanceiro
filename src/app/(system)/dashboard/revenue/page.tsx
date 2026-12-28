import { sumCents } from '@/src/lib/financial-math';
import { redirect } from 'next/navigation';
import { currentUser } from '@/src/lib/auth';
import { expenseFilters } from '@/src/lib/expenses';
import { buildExpenseSeries, daysBetween, money, todayInSaoPaulo, type DailyRevenue } from '@/src/lib/expense-shared';
import { REVENUE_METRICS, revenueCountSeries } from '@/src/lib/revenue-series';
import { listRevenue } from '@/src/lib/revenue';
import { elapsedPeriod, previousPeriod, revenueInsights, weekdayAverages } from '@/src/lib/revenue-insights';
import { userRestaurants } from '@/src/lib/restaurants';
import { InputError } from '@/src/lib/validation';
import Header from '@/src/components/cabecalho/page';
import MonthFilter from '@/src/components/MonthFilter';
import PeriodFilters from '@/src/components/PeriodFilters';
import DateRangeFields from '@/src/components/DateRangeFields';
import { expenseBounds, expenseYears } from '@/src/models/Expense';
import { db } from '@/src/lib/db';
import FinanceNav from '@/src/components/FinanceNav';
import RevenueInsights, { WeekdayAverages } from '@/src/components/RevenueInsights';
import RevenueEditor from '@/src/components/RevenueEditor';
import MoneyTrendChart from '@/src/components/MoneyTrendChart';
import styles from '@/src/components/finance.module.css';
import RestaurantSwitcher from '../RestaurantSwitcher';

export const metadata = { title: 'Faturamento | Saldo da Casa' };
const path = '/dashboard/revenue';

export default async function RevenuePage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await currentUser();
  if (!user) redirect('/login');
  if (!user.empresaId) redirect('/home');
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) {
    if (typeof value === 'string') query.set(key, value);
  }
  let period;
  let error = '';
  try { period = expenseFilters(query); }
  catch (cause) {
    if (!(cause instanceof InputError)) throw cause;
    period = expenseFilters();
    error = cause.message;
  }
  const rows = await listRevenue(user.empresaId, period);
  const elapsed = elapsedPeriod(rows, period, todayInSaoPaulo());
  const previous = previousPeriod(elapsed);
  const insights = revenueInsights(rows, await listRevenue(user.empresaId, previous));
  const totalCents = sumCents(rows.map(row => row.totalCents));
  const trend = buildExpenseSeries(rows, period.start, period.end);
  const coverage = buildExpenseSeries(rows.map(row => ({ ...row, totalCents: 1 })), period.start, period.end);
  const series = trend.series.map((row, index) => ({
    ...row, totalCents: coverage.series[index].totalCents ? row.totalCents : null,
  }));
  const peak = rows.reduce<DailyRevenue | null>((best, row) =>
    !best || row.totalCents > best.totalCents ? row : best, null);
  const quantities = REVENUE_METRICS.map(metric => ({ ...metric, ...revenueCountSeries(rows, metric.key, period.start, period.end) }));
  const dates = new URLSearchParams({ start: period.start, end: period.end });
  const years = await expenseYears(user.empresaId, db);
  const available = await expenseBounds(user.empresaId, db);

  return <>
    <Header nome={user.empresaNome || 'Meu restaurante'} user={user} />
    <main className={styles.main}>
      <FinanceNav active="revenue" />
      <div className={styles.heading}>
        <div><h1>Faturamento</h1><p>Registre o faturamento, as refeições vendidas e os pedidos de cada dia.</p></div>
        <RestaurantSwitcher restaurants={await userRestaurants(user.id)} selected={user.empresaId} />
      </div>
      {error && <p className={styles.error} role="alert">{error}</p>}
      <PeriodFilters start={period.start} end={period.end} advancedLabel="Datas personalizadas"
        primary={<MonthFilter action={path} start={period.start} />}>
        <form key={period.start + period.end} method="get" action={path} className={styles.filters}>
          <DateRangeFields start={period.start} end={period.end} years={years} today={todayInSaoPaulo()} available={available} />
          <button type="submit" className="button">Aplicar período</button>
        </form>
      </PeriodFilters>
      <div className={styles.periodLine}>
        <span>{insights.openDays} {insights.openDays === 1 ? 'dia aberto' : 'dias abertos'} · Total informado: {money(totalCents)}</span>
        <a className={styles.textButton} href={`/api/v1/revenue?${dates}&expectedEmpresaId=${user.empresaId}`}>Exportar faturamento CSV</a>
      </div>
      <p className={styles.financeCoverage}>{insights.openDays} de {daysBetween(period.start, period.end)} dias com faturamento. Dias com faturamento zero contam como fechados; dias sem registro aparecem como lacunas no gráfico.</p>
      <div className={styles.periodLine}>
        {quantities.map(metric => <span key={metric.key}>{metric.label}: {metric.recordedDays ? metric.total.toLocaleString('pt-BR') : 'Não informado'} · {metric.openDays} {metric.openDays === 1 ? 'dia aberto informado' : 'dias abertos informados'}</span>)}
      </div>
      {rows.some(row => row.mealsSold != null) && <p className={styles.financeCoverage}>Os totais antigos sem divisão foram preservados na tabela. Preencha delivery e restaurante ao editar esses dias para incluí-los nos novos gráficos.</p>}
      <RevenueInsights insights={insights} previousPeriod={previous} />
      <MoneyTrendChart titleId="revenue-trend-title" title="O ritmo do faturamento" metric="Faturamento"
        emptyTitle="Seu gráfico começa no primeiro registro." peakLabel="Dia de maior faturamento" daysLabel="Dias com faturamento"
        series={series} interval={trend.seriesInterval} start={period.start} end={period.end}
        totalCents={totalCents} peak={peak} recordedDays={insights.openDays} hasRecords={rows.length > 0} showZeros
        className={`${styles.chartCard} ${styles.revenueTrend}`} />
      <WeekdayAverages weekdays={weekdayAverages(rows)} />
      <div className={styles.quantityCharts}>
        {quantities.map(metric => <MoneyTrendChart key={metric.key} titleId={`revenue-${metric.key}-title`}
          title={metric.title} metric={metric.label} valueFormat="count"
          emptyTitle="Informe as quantidades para começar." peakLabel="Dia com maior quantidade" daysLabel="Dias abertos com quantidade informada"
          series={metric.series} interval={metric.interval} start={period.start} end={period.end}
          totalCents={metric.total} peak={metric.peak} recordedDays={metric.openDays} hasRecords={metric.recordedDays > 0} showZeros
          className={`${styles.chartCard} ${styles.quantityTrend}`} />)}
      </div>
      <RevenueEditor key={user.empresaId} empresaId={user.empresaId} today={todayInSaoPaulo()} rows={rows} canEdit={user.role === 'owner'} />
    </main>
  </>;
}
