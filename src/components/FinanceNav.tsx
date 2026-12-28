import Link from 'next/link';
import Icon from './Icon';
import styles from './finance.module.css';
export default function FinanceNav({ active }: { active: 'overview' | 'profit' | 'simulator' | 'expenses' | 'sheet' | 'revenue' | 'team' | 'restaurant' | 'catalog' | 'help' | 'inventory' }) {
  return <nav className={styles.navigation} aria-label="Áreas do restaurante">
    <Link href="/dashboard" aria-current={active === 'overview' ? 'page' : undefined}><Icon name="chart" size={18} />Visão geral</Link>
    <Link href="/dashboard/expenses" aria-current={active === 'expenses' ? 'page' : undefined}><Icon name="receipt" size={18} />Lançamentos</Link>
    <Link href="/dashboard/revenue" aria-current={active === 'revenue' ? 'page' : undefined}><Icon name="chart" size={18} />Faturamento</Link>
    <Link href="/dashboard/profit" aria-current={active === 'profit' ? 'page' : undefined}><Icon name="chart" size={18} />Lucro</Link>
    <Link href="/dashboard/simulator" aria-current={active === 'simulator' ? 'page' : undefined}><Icon name="percent" size={18} />Simulador</Link>
    <Link href="/dashboard/sheet" aria-current={active === 'sheet' ? 'page' : undefined}><Icon name="receipt" size={18} />Planilha</Link>
    <Link href="/dashboard/inventory" aria-current={active === 'inventory' ? 'page' : undefined}><Icon name="store" size={18} />Estoque</Link>
    <Link href="/dashboard/catalog" aria-current={active === 'catalog' ? 'page' : undefined}><Icon name="store" size={18} />Cadastros</Link>
    <Link href="/dashboard/team" aria-current={active === 'team' ? 'page' : undefined}><Icon name="team" size={18} />Equipe</Link>
    <Link href="/dashboard/restaurant" aria-current={active === 'restaurant' ? 'page' : undefined}><Icon name="store" size={18} />Restaurante</Link>
    <Link href="/dashboard/help" aria-current={active === 'help' ? 'page' : undefined}><Icon name="help" size={18} />Ajuda</Link>
  </nav>;
}
