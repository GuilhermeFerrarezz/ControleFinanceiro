'use client';
import { formatPercent, ratioPercent, sumCents } from '@/src/lib/financial-math';
import { useState, type ReactNode } from 'react';
import { donutSlicePath } from '@/src/lib/donut-path';
import { categoryInfo, EXPENSE_CATEGORIES, money, type CategoryOption, type ExpenseDashboardData, type ExpenseCategory } from '@/src/lib/expense-shared';
import styles from './finance.module.css';

type Dimension = 'category' | 'product' | 'merchant';
const NOUNS: Record<Dimension, { noun: string; plural: string; the: string; all: string }> = {
  category: { noun: 'categoria', plural: 'categorias', the: 'da categoria', all: 'todas as categorias' },
  product: { noun: 'produto', plural: 'produtos', the: 'do produto', all: 'todos os produtos' },
  merchant: { noun: 'local', plural: 'locais', the: 'do local', all: 'todos os locais' },
};

export default function CategoryPie({ categories,total,count,options = EXPENSE_CATEGORIES, dimension = 'category', selectedKey, onSelect, scopeLabel, selectedAction, itemCount }: { categories:ExpenseDashboardData['categories']; total:number; count:number; options?: readonly CategoryOption[]; dimension?: Dimension; selectedKey?: string | null; onSelect?: (id: string | null) => void; scopeLabel?: string; selectedAction?: (id: string) => ReactNode; itemCount?: number }) {
  const [localSelected,setLocalSelected] = useState<ExpenseCategory | null>(null);
  const selectedId = selectedKey === undefined ? localSelected : selectedKey;
  function setSelectedId(id: string | null) { setLocalSelected(id); onSelect?.(id); }
  const { noun, plural } = NOUNS[dimension];
  const items = itemCount ?? categories.length;
  const scope = scopeLabel ?? (dimension === 'product' ? 'detalhados' : 'do período');
  const selected=categories.find(item=>item.category===selectedId);
  const selectedCategory=selected ? categoryInfo(selected.category, options) : undefined;
  const percent=(value:number)=>formatPercent(ratioPercent(value, total) ?? '0');
  return <>
    <div className={styles.interactiveDonut}><svg viewBox="0 0 220 220" role="group" aria-label={`Gráfico interativo de gastos por ${noun}`}>
      {categories.map((item,index)=>{
        const category=categoryInfo(item.category, options);
        const start=sumCents(categories.slice(0,index).map(row=>row.totalCents))/total;
        const choose=()=>setSelectedId(item.category);
        return <path key={item.category} d={donutSlicePath(start,item.totalCents/total)} fill={category.color} className={styles.donutSlice}
          role="button" tabIndex={0} aria-label={`Selecionar ${noun} ${category.label}`} aria-pressed={selected?.category===item.category}
          opacity={selected && selected.category!==item.category ? .4 : 1} onClick={choose}
          onKeyDown={event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();choose();}}}>
          <title>{`${category.label}: ${money(item.totalCents)} (${percent(item.totalCents)}%)`}</title>
        </path>;
      })}
    </svg><div className={styles.pieCenter} aria-hidden="true">{selected ? <><span>{selectedCategory?.label}</span><strong>{percent(selected.totalCents)}%</strong><small>{money(selected.totalCents)}</small></> : <><span>{dimension === 'product' ? 'Itens detalhados' : `${items} ${items === 1 ? noun : plural}`}</span><strong>{count}</strong><small>{dimension === 'product' ? 'produtos' : 'lançamentos'}</small></>}</div></div>
    <ul className={styles.interactiveLegend}>{categories.map(item=>{
      const category=categoryInfo(item.category, options);
      return <li key={item.category}><button type="button" aria-label={`Detalhar ${category.label}`} aria-pressed={selected?.category===item.category} onClick={()=>setSelectedId(item.category)}><i style={{background:category.color}}/><span>{category.label}<small>{percent(item.totalCents)}% do total</small></span><strong>{money(item.totalCents)}</strong></button></li>;
    })}</ul>
    <div className={styles.pieDetails}><p role="status">{selected ? `${selectedCategory?.label}: ${money(selected.totalCents)} · ${percent(selected.totalCents)}% dos gastos ${scope}.` : `Clique ou toque em uma fatia para ver o nome e o valor ${NOUNS[dimension].the}.`}</p>{selected && <div className={styles.pieActions}>{selectedAction?.(selected.category)}<button type="button" className={styles.textButton} onClick={()=>setSelectedId(null)}>Ver {NOUNS[dimension].all}</button></div>}</div>
  </>;
}
