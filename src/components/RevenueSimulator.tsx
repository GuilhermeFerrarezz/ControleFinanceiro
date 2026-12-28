'use client';

import { useRouter } from 'next/navigation';
import { Fragment, useState, type ReactNode } from 'react';
import { api, errorMessage } from '@/src/lib/api';
import { maskMoneyInput, money, moneyInputValue, parseMoneyInput } from '@/src/lib/expense-shared';
import { formatPercent, ratioPercent, subtractCents, sumCents } from '@/src/lib/financial-math';
import { adjustedRevenue, adjustmentPercent, COST_TYPES, groupByCostType, pointsDifference, type CategoryShare, type CostType } from '@/src/lib/revenue-share';
import styles from './finance.module.css';

const MIN = -90, MAX = 200;
const percent = (value: number, revenue: number) => {
  const share = ratioPercent(value, revenue);
  return share === null ? '—' : `${formatPercent(share)}%`;
};

export default function RevenueSimulator({ empresaId, revenueCents, categories, classifiable, initialTypes }: {
  empresaId: string; revenueCents: number; categories: CategoryShare[];
  classifiable: { id: string; label: string }[]; initialTypes: Record<string, CostType>;
}) {
  const router = useRouter();
  const [types, setTypes] = useState(initialTypes);
  const [saving, setSaving] = useState('');
  const [error, setError] = useState('');
  const [input, setInput] = useState(revenueCents ? moneyInputValue(revenueCents) : '');
  // The real total may exceed what can be typed, so an untouched field keeps it exactly.
  const [simulated, setSimulated] = useState(revenueCents);
  const groups = groupByCostType(categories, types);
  const classified = groups.some(group => group.id !== 'other' && group.items.length > 0);
  const expenseCents = sumCents(categories.map(category => category.totalCents));
  const result = subtractCents(simulated, expenseCents);
  const adjustment = adjustmentPercent(simulated, revenueCents);
  const changed = simulated !== revenueCents;

  function apply(cents: number) { setSimulated(cents); setInput(cents ? moneyInputValue(cents) : ''); }
  function adjust(value: number) { apply(adjustedRevenue(revenueCents, Math.min(MAX, Math.max(MIN, value)))); }
  function type(value: string) {
    const next = maskMoneyInput(value, input);
    setInput(next);
    setSimulated(parseMoneyInput(next, true) ?? 0);
  }
  async function classify(category: string, costType: CostType) {
    setSaving(category); setError('');
    try {
      await api.post('/cost-types', { empresaId, category, costType });
      setTypes(current => ({ ...current, [category]: costType }));
      router.refresh();
    } catch (cause) { setError(errorMessage(cause)); }
    finally { setSaving(''); }
  }
  const difference = (cents: number) => {
    const points = pointsDifference(cents, simulated, revenueCents);
    if (points === null) return '—';
    return points === 0 ? '0 p.p.' : `${points > 0 ? '+' : ''}${points.toLocaleString('pt-BR')} p.p.`;
  };
  const row = (label: ReactNode, cents: number) => <>
    <th scope="row">{label}</th><td>{percent(cents, revenueCents)}</td><td><strong>{percent(cents, simulated)}</strong></td><td>{difference(cents)}</td></>;

  return <>
    <section className={`${styles.filtersCard} ${styles.simulator}`} aria-labelledby="simulator-title">
      <h2 id="simulator-title">E se o faturamento fosse outro?</h2>
      <p>Mude o valor para cima ou para baixo. Os gastos continuam iguais e nada é salvo: é só uma simulação.</p>
      <div className={styles.simulatorControls}>
        <label className={styles.filterField}>Faturamento simulado (R$)
          <input inputMode="numeric" value={input} placeholder="Ex.: 40.000,00" onChange={event => type(event.target.value)} /></label>
        <div className={styles.simulatorSlider}>
          <button type="button" aria-label="Diminuir 1%" disabled={!revenueCents || adjustment <= MIN} onClick={() => adjust(adjustment - 1)}>−</button>
          <input type="range" min={MIN} max={MAX} step="1" value={Math.min(MAX, Math.max(MIN, adjustment))} disabled={!revenueCents}
            aria-label="Variação do faturamento" aria-valuetext={`${adjustment}% em relação ao faturamento real`} onChange={event => adjust(Number(event.target.value))} />
          <button type="button" aria-label="Aumentar 1%" disabled={!revenueCents || adjustment >= MAX} onClick={() => adjust(adjustment + 1)}>+</button>
          <output>{revenueCents ? `${adjustment > 0 ? '+' : ''}${adjustment}%` : '—'}</output>
        </div>
        <button type="button" className="button button-outline" disabled={!changed} onClick={() => apply(revenueCents)}>Voltar ao real</button>
      </div>
      <p className={styles.financeCoverage}>{revenueCents ? `Faturamento real do período: ${money(revenueCents)}` : 'Nenhum faturamento no período. Digite um valor para simular.'}</p>
    </section>
    <section className={styles.stats} aria-label="Resumo da simulação" aria-live="polite">
      {groups.filter(group => group.id !== 'other').map(group => <article key={group.id} className={styles.stat}><span>Custo de {group.label.toLowerCase()}</span>
        <strong>{group.items.length ? percent(group.totalCents, simulated) : '—'}</strong>
        <small>{group.items.length ? `${money(group.totalCents)}${changed ? ` · Real: ${percent(group.totalCents, revenueCents)}` : ''}` : 'Escolha as categorias abaixo'}</small></article>)}
      <article className={styles.stat}><span>Total de gastos</span><strong>{percent(expenseCents, simulated)}</strong><small>{money(expenseCents)}{changed && ` · Real: ${percent(expenseCents, revenueCents)}`}</small></article>
      <article className={styles.stat}><span>{result < 0 ? 'Prejuízo' : 'Sobra'}</span><strong>{money(result)}</strong><small>{simulated > 0 ? `${percent(result, simulated)} do faturamento` : 'Sem faturamento para comparar'}</small></article>
    </section>
    <details className={`${styles.filtersCard} ${styles.costTypes}`}>
      <summary>Definir o que é mão de obra e o que é material</summary>
      <p>Sugerimos o tipo pelo nome da categoria. Confira e mude o que precisar: a escolha fica salva para toda a equipe e vale para qualquer período.</p>
      <div>{classifiable.map(category => <label key={category.id}><span>{category.label}</span>
        <select value={types[category.id] ?? 'other'} disabled={saving !== ''} onChange={event => void classify(category.id, event.target.value as CostType)}>
          {COST_TYPES.map(type => <option key={type.id} value={type.id}>{type.label}</option>)}
        </select></label>)}</div>
      {error && <p className={styles.error} role="alert">{error}</p>}
    </details>
    <div className={styles.sheetScroll}>
      <table className={`${styles.sheetTable} ${styles.shareTable}`}>
        <caption className={styles.sheetCaption}>Quanto cada categoria representa do faturamento</caption>
        <thead><tr><th scope="col">Categoria</th><th scope="col">Real</th><th scope="col">Simulado</th><th scope="col">Diferença</th></tr></thead>
        <tbody>{groups.filter(group => group.items.length > 0).map(group => <Fragment key={group.id}>
          {classified && <tr className={styles.shareGroup}>{row(<>{group.label}<small>{money(group.totalCents)}</small></>, group.totalCents)}</tr>}
          {group.items.map(category => <tr key={category.id}>
            {row(<><i aria-hidden="true" style={{ background: category.color }} />{category.label}<small>{money(category.totalCents)}</small></>, category.totalCents)}
          </tr>)}
        </Fragment>)}</tbody>
        {categories.length > 0 && <tfoot><tr>{row(<>Total de gastos<small>{money(expenseCents)}</small></>, expenseCents)}</tr></tfoot>}
      </table>
      {!categories.length && <p className={styles.sheetCaption}>Nenhum gasto registrado neste período.</p>}
    </div>
    {categories.length > 0 && <p className={styles.financeCoverage}>p.p. = pontos percentuais: de 20% para 16% são −4 p.p. As porcentagens são arredondadas, então a soma pode diferir em 0,1.</p>}
  </>;
}
