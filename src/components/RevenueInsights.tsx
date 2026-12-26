import { displayDate, money } from '@/src/lib/expense-shared';
import { formatPercent } from '@/src/lib/financial-math';
import type { revenueInsights, weekdayAverages } from '@/src/lib/revenue-insights';
import Icon from './Icon';
import styles from './finance.module.css';

const count = (value: number) => value.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
const plural = (value: number, one: string, many: string) => `${count(value)} ${value === 1 ? one : many}`;
function change(value: string | null) {
  if (value === null) return 'sem base para comparar';
  if (value === '0') return 'sem variação';
  return `${formatPercent(value.replace('-', ''))}% ${value.startsWith('-') ? 'a menos' : 'a mais'}`;
}

function ChangeCard({ icon, label, value, before }: { icon: 'chart' | 'receipt'; label: string; value: string | null; before: string }) {
  const sign = value && value !== '0' && !value.startsWith('-') ? '+' : '';
  return <article className={styles.stat}><span><Icon name={icon} size={18} />{label}</span>
    <strong>{value === null ? '—' : `${sign}${formatPercent(value)}%`}</strong><small>{before}</small></article>;
}

export default function RevenueInsights({ insights, previousPeriod }: {
  insights: ReturnType<typeof revenueInsights>; previousPeriod: { start: string; end: string };
}) {
  const { previous } = insights;
  const dates = `${displayDate(previousPeriod.start)} a ${displayDate(previousPeriod.end)}`;
  return <section className={`${styles.stats} ${styles.revenueStats}`} aria-label="Ticket médio e comparação com o período anterior">
    <article className={styles.stat}><span><Icon name="store" size={18} />Ticket médio</span>
      <strong>{insights.ticketCents === null ? '—' : money(insights.ticketCents)}</strong>
      <small>{insights.ticketCents === null ? 'Informe o número de pedidos para calcular' : `Valor médio por pedido · ${change(insights.ticketChange)}`}</small></article>
    <ChangeCard icon="chart" label="Faturamento comparado ao anterior" value={insights.revenueChange}
      before={previous.recordedDays ? `Antes: ${money(previous.totalCents)}, ${dates} (${plural(previous.recordedDays, 'dia registrado', 'dias registrados')})` : `Sem faturamento de ${dates}`} />
    <ChangeCard icon="receipt" label="Pedidos comparados ao anterior" value={insights.ordersChange}
      before={previous.orderDays ? `Antes: ${plural(previous.orders, 'pedido', 'pedidos')}, ${dates} (${plural(previous.orderDays, 'dia informado', 'dias informados')})` : `Sem pedidos informados de ${dates}`} />
  </section>;
}

export function WeekdayAverages({ weekdays }: { weekdays: ReturnType<typeof weekdayAverages> }) {
  const averages = weekdays.flatMap(day => day.averageCents === null ? [] : [day.averageCents]);
  const highest = Math.max(0, ...averages), lowest = Math.min(...averages);
  if (!averages.length) return null;
  return <section className={`${styles.chartCard} ${styles.revenueTrend}`} aria-labelledby="revenue-weekdays-title">
    <div className={styles.cardHeading}><div><h2 id="revenue-weekdays-title">Média por dia da semana</h2>
      <p>Considera só os dias com faturamento registrado.</p></div></div>
    <ul className={styles.weekdays}>{weekdays.map(day => <li key={day.label}>
      <span>{day.label}{averages.length > 1 && highest !== lowest && day.averageCents === highest && <small>Maior média</small>}
        {averages.length > 1 && highest !== lowest && day.averageCents === lowest && <small>Menor média</small>}</span>
      <i aria-hidden="true"><b style={{ width: `${highest && day.averageCents ? day.averageCents / highest * 100 : 0}%` }} /></i>
      <strong>{day.averageCents === null ? 'Sem registro' : money(day.averageCents)}</strong>
      <small>{day.days > 0 && plural(day.days, 'dia', 'dias')}{day.averageOrders !== null && ` · ${plural(day.averageOrders, 'pedido', 'pedidos')} por dia`}</small>
    </li>)}</ul>
  </section>;
}
