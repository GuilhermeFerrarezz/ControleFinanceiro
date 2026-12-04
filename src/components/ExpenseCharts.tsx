'use client';
import { useState } from 'react';
import { categoryInfo, type CategoryOption, type ExpenseDashboardData } from '@/src/lib/expense-shared';
import { sumCents } from '@/src/lib/financial-math';
import { PRODUCT_COLORS } from '@/src/lib/product-analysis';
import Icon from './Icon';
import CategoryPie from './CategoryPie';
import MoneyTrendChart from './MoneyTrendChart';
import styles from './finance.module.css';

export function ExpenseTrend({ data, className }: { data: ExpenseDashboardData; className?: string }) {
  return <MoneyTrendChart className={className} titleId="trend-title" title="O ritmo dos gastos" metric="Gastos"
      emptyTitle="Seu gráfico começa no primeiro gasto." peakLabel="Dia de maior gasto" daysLabel="Dias com lançamentos"
      series={data.series} interval={data.seriesInterval} start={data.filters.start} end={data.filters.end}
      totalCents={data.summary.totalCents} peak={data.peakDay} recordedDays={data.daysWithExpenses} hasRecords={data.count > 0} />;
}
const OTHER_PLACES = 'm:__others';
const NO_PLACE_COLOR = '#c9cebd';
/** Groups purchase places (ignoring case/spaces), optionally inside one category: top 7 plus "Demais locais". */
export function merchantSlices(rows: NonNullable<ExpenseDashboardData['categoryMerchants']>, category: string | null) {
  const byPlace = new Map<string, { id: string; label: string; cents: number[]; count: number }>();
  for (const row of rows) {
    if (category && row.category !== category) continue;
    const name = row.merchant.trim();
    const id = `m:${name.toLocaleLowerCase('pt-BR')}`;
    const place = byPlace.get(id) ?? { id, label: name || 'Sem local informado', cents: [], count: 0 };
    place.cents.push(row.totalCents); place.count += row.count;
    byPlace.set(id, place);
  }
  const places = [...byPlace.values()].map(item => ({ id: item.id, label: item.label, totalCents: sumCents(item.cents), count: item.count }))
    .sort((a, b) => b.totalCents - a.totalCents || a.label.localeCompare(b.label, 'pt-BR'));
  const top = places.slice(0, 7), rest = places.slice(7);
  const slices = rest.length ? [...top, { id: OTHER_PLACES, label: `Demais locais (${rest.length})`, totalCents: sumCents(rest.map(item => item.totalCents)), count: rest.reduce((total, item) => total + item.count, 0) }] : top;
  let color = 0;
  const options: CategoryOption[] = slices.map(item => ({ id: item.id, label: item.label,
    color: item.id === OTHER_PLACES || item.id === 'm:' ? NO_PLACE_COLOR : PRODUCT_COLORS[color++ % PRODUCT_COLORS.length] }));
  return { slices, options, placeCount: places.length, totalCents: sumCents(slices.map(item => item.totalCents)), count: slices.reduce((total, item) => total + item.count, 0) };
}

export default function ExpenseCharts({ data }: { data: ExpenseDashboardData }) {
  const [view, setView] = useState<'category' | 'merchant'>('category');
  const [category, setCategory] = useState<string | null>(null);
  const categoryLabel = category ? categoryInfo(category, data.categoryOptions).label : '';
  const places = merchantSlices(data.categoryMerchants ?? [], category);
  const placeCategories = data.categories.filter(item => item.totalCents > 0);
  const empty = data.count === 0;
  return <div className={styles.charts}>
    <ExpenseTrend data={data} />
    <section className={styles.chartCard} aria-labelledby="categories-title">
      <div className={styles.cardHeading}>
        <div><h2 id="categories-title">{view === 'category' ? 'Para onde vai o dinheiro' : 'Onde você compra'}</h2>
          <p>{view === 'category' ? 'Distribuição por categoria' : category ? `Locais de compra em ${categoryLabel}` : 'Distribuição por local de compra'}</p></div>
        {!empty && <div className={styles.viewToggle} role="group" aria-label="Agrupar gastos por">
          <button type="button" aria-pressed={view === 'category'} onClick={() => setView('category')}>Categorias</button>
          <button type="button" aria-pressed={view === 'merchant'} onClick={() => setView('merchant')}>Locais</button>
        </div>}
        {!empty && view === 'merchant' && <label className={styles.pieScope}>Mostrar locais de
          <select value={category ?? ''} onChange={event => setCategory(event.target.value || null)}>
            <option value="">Todas as categorias</option>
            {placeCategories.map(item => <option key={item.category} value={item.category}>{categoryInfo(item.category, data.categoryOptions).label}</option>)}
          </select></label>}
      </div>
      {empty ? <div className={styles.chartEmpty}><Icon name="leaf" size={36} /><strong>Cada categoria terá seu espaço.</strong><p>Adicione gastos para ver a distribuição.</p></div>
        : view === 'category'
          ? <CategoryPie categories={data.categories} total={data.summary.totalCents} count={data.count} options={data.categoryOptions}
              selectedKey={category} onSelect={setCategory}
              selectedAction={id => <button type="button" className={styles.textButton} onClick={() => { setCategory(id); setView('merchant'); }}>Ver locais de compra de {categoryInfo(id, data.categoryOptions).label} →</button>} />
          : places.slices.length === 0
            ? <div className={styles.chartEmpty}><Icon name="leaf" size={36} /><strong>Nenhum gasto em {categoryLabel || 'este período'}.</strong><p>Escolha outra categoria para ver os locais de compra.</p></div>
            : <CategoryPie key={category ?? 'all'} dimension="merchant" categories={places.slices.map(item => ({ category: item.id, totalCents: item.totalCents, count: item.count }))}
                total={places.totalCents} count={places.count} itemCount={places.placeCount} options={places.options} scopeLabel={category ? `em ${categoryLabel}` : 'do período'}
                selectedAction={category ? () => <button type="button" className={styles.textButton} onClick={() => setCategory(null)}>Ver locais de todas as categorias</button> : undefined} />}
    </section>
  </div>;
}
