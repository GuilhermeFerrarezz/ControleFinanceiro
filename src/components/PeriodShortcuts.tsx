'use client';

import { addDays, monthPeriod, todayInSaoPaulo } from '@/src/lib/expense-shared';
import styles from './finance.module.css';

export type Period = { start: string; end: string };

export default function PeriodShortcuts({ available, disabled, onSelect }: {
  available: Period | null; disabled?: boolean; onSelect: (period: Period, button: HTMLButtonElement) => void;
}) {
  const shortcuts: { label: string; period: (today: string) => Period }[] = [
    { label: 'Todo o período', period: today => available ?? monthPeriod(today) },
    { label: 'Mês atual', period: today => monthPeriod(today) },
    { label: 'Mês anterior', period: today => {
      const end = addDays(`${today.slice(0, 7)}-01`, -1);
      return { start: `${end.slice(0, 7)}-01`, end };
    } },
    { label: 'Últimos 7 dias', period: today => ({ start: addDays(today, -6), end: today }) },
  ];
  return <div className={styles.periodShortcuts}><div>
    {shortcuts.map(({ label, period }) => <button key={label} type="button" disabled={disabled}
      onClick={event => onSelect(period(todayInSaoPaulo()), event.currentTarget)}>{label}</button>)}
  </div></div>;
}
