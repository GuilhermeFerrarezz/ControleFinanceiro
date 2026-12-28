'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, errorMessage } from '@/src/lib/api';
import { decodeCsv } from '@/src/lib/csv-encoding';
import { displayDate, maskMoneyInput, money, moneyInputValue, parseMoneyInput, type DailyRevenue } from '@/src/lib/expense-shared';
import { averageCents } from '@/src/lib/financial-math';
import { averageCount, averageTicket, revenueTotals, sortRevenue, type RevenueSort } from '@/src/lib/revenue-insights';
import styles from './finance.module.css';
import { MAX_REVENUE_COUNT } from '@/src/lib/revenue-counts';

const PAGE_SIZE = 31;

export default function RevenueEditor({ empresaId, today, rows, canEdit }: {
  empresaId: string; today: string; rows: DailyRevenue[]; canEdit: boolean;
}) {
  const router = useRouter();
  const [date, setDate] = useState(today);
  const [expected, setExpected] = useState<DailyRevenue | null>(() => rows.find(row => row.date === today) ?? null);
  const totals = revenueTotals(rows);
  const [sort, setSort] = useState<RevenueSort>({ key: 'date', descending: true });
  const [paging, setPaging] = useState({ period: '', page: 1 });
  // A page chosen for another period does not apply to this one.
  const periodKey = `${rows[0]?.date}/${rows.at(-1)?.date}`;
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const page = paging.period === periodKey ? Math.min(paging.page, pages) : 1;
  const visibleRows = sortRevenue(rows, sort).slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const hasLegacyMeals = rows.some(row => row.mealsSold != null);
  const [amount, setAmount] = useState(() => {
    const existing = rows.find(row => row.date === today);
    return existing ? moneyInputValue(existing.totalCents) : '';
  });
  const [deliveryMeals, setDeliveryMeals] = useState(() => String(rows.find(row => row.date === today)?.deliveryMeals ?? ''));
  const [dineInMeals, setDineInMeals] = useState(() => String(rows.find(row => row.date === today)?.dineInMeals ?? ''));
  const [orderCount, setOrderCount] = useState(() => String(rows.find(row => row.date === today)?.orderCount ?? ''));
  const amountInput = useRef<HTMLInputElement>(null);
  const [csv, setCsv] = useState('');
  const [preview, setPreview] = useState<{ count: number; rows: DailyRevenue[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState<DailyRevenue | null>(null);
  const [deleteError, setDeleteError] = useState('');
  const deleteDialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (deleting) deleteDialog.current?.showModal();
    else deleteDialog.current?.close();
  }, [deleting]);

  async function removeRevenue() {
    if (!deleting || busy) return;
    setBusy(true); setDeleteError(''); setError(''); setNotice('');
    try {
      await api.delete('/revenue', { data: { empresaId, ...deleting, confirm: true } });
      if (date === deleting.date) { setExpected(null); setAmount(''); setDeliveryMeals(''); setDineInMeals(''); setOrderCount(''); }
      setDeleting(null);
      setNotice(`Faturamento de ${displayDate(deleting.date)} excluído.`);
      router.refresh();
    } catch (cause) {
      setDeleteError(errorMessage(cause));
      router.refresh();
    } finally { setBusy(false); }
  }

  function chooseDate(value: string) {
    setDate(value);
    const existing = rows.find(row => row.date === value);
    setExpected(existing ?? null);
    setAmount(existing ? moneyInputValue(existing.totalCents) : '');
    setDeliveryMeals(String(existing?.deliveryMeals ?? ''));
    setDineInMeals(String(existing?.dineInMeals ?? ''));
    setOrderCount(String(existing?.orderCount ?? ''));
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const totalCents = parseMoneyInput(amount, true);
    if (totalCents === null) { setError('Informe um valor válido, como 1.250,90 ou 0,00.'); return; }
    setBusy(true); setError(''); setNotice('');
    try {
      const next = { date, totalCents,
        mealsSold: expected?.mealsSold ?? null,
        deliveryMeals: deliveryMeals === '' ? null : Number(deliveryMeals),
        dineInMeals: dineInMeals === '' ? null : Number(dineInMeals),
        orderCount: orderCount === '' ? null : Number(orderCount) };
      await api.post('/revenue', { mode: 'save', empresaId, ...next, expected });
      setExpected(next);
      setNotice(`Faturamento de ${displayDate(date)} salvo.`);
      router.refresh();
    } catch (cause) { setError(errorMessage(cause)); router.refresh(); }
    finally { setBusy(false); }
  }
  async function reviewFile(file?: File) {
    setCsv(''); setPreview(null); setError(''); setNotice('');
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) { setError('Selecione um CSV de até 2 MB.'); return; }
    setBusy(true);
    try {
      const content = decodeCsv(await file.arrayBuffer());
      const { data } = await api.post<{ count: number; rows: DailyRevenue[] }>('/revenue',
        { mode: 'preview', empresaId, csv: content }, { timeout: 30000 });
      setCsv(content); setPreview(data);
    } catch (cause) { setError(errorMessage(cause)); }
    finally { setBusy(false); }
  }
  async function importFile() {
    if (!preview || busy) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const { data } = await api.post<{ saved: number; skipped: number }>('/revenue',
        { mode: 'import', empresaId, csv }, { timeout: 30000 });
      setNotice(`Dias importados: ${data.saved}. Dias já cadastrados e preservados: ${data.skipped}.`);
      setCsv(''); setPreview(null); router.refresh();
    } catch (cause) { setError(errorMessage(cause)); }
    finally { setBusy(false); }
  }

  const sortHeader = (key: RevenueSort['key'], label: string) => {
    const active = sort.key === key;
    // The first click on a column shows its largest values, or the most recent days.
    const descending = active ? !sort.descending : true;
    const order = key === 'date' ? (descending ? 'mais recente primeiro' : 'mais antiga primeiro') : (descending ? 'maior primeiro' : 'menor primeiro');
    return <th scope="col" aria-sort={active ? (sort.descending ? 'descending' : 'ascending') : undefined}>
      <button type="button" className={styles.sortButton} data-active={active} title={`Ordenar: ${order}`}
        onClick={() => { setSort({ key, descending }); setPaging({ period: periodKey, page: 1 }); }}>
        {label}<span aria-hidden="true">{active ? (sort.descending ? '↓' : '↑') : '↕'}</span>
      </button></th>;
  };
  const quantity = (value: number | null) => value?.toLocaleString('pt-BR') ?? 'Não informado';
  const ticket = (row: DailyRevenue) => { const cents = averageTicket([row]); return cents === null ? '—' : money(cents); };
  const daily = (value: number | null) => value === null ? 'Não informado' : totals.openDays ? quantity(averageCount(value, totals.openDays)) : '—';

  return <>
    {canEdit && <section className={styles.filtersCard} aria-label="Registrar faturamento diário">
      <h2>Registrar o total do dia</h2>
      <p>Informe o faturamento, os marmitex de delivery, as refeições consumidas no restaurante e o número de pedidos. Um pedido pode conter várias refeições. Salvar novamente na mesma data atualiza os dados daquele dia.</p>
      <form className={styles.filters} onSubmit={submit}>
        <label className={styles.filterField}>Data<input type="date" min="2000-01-01" max="2100-12-31" value={date} onChange={event => chooseDate(event.target.value)} required /></label>
        <label className={styles.filterField}>Faturamento (R$)<input ref={amountInput} inputMode="numeric" value={amount} onChange={event => setAmount(maskMoneyInput(event.target.value, amount))} placeholder="Ex.: 1.250,90" required /></label>
        <label className={styles.filterField}>Marmitex delivery<input type="number" inputMode="numeric" min="0" max={MAX_REVENUE_COUNT} step="1" value={deliveryMeals} onChange={event => setDeliveryMeals(event.target.value)} placeholder="Opcional. Ex.: 80" /></label>
        <label className={styles.filterField}>Refeições no restaurante<input type="number" inputMode="numeric" min="0" max={MAX_REVENUE_COUNT} step="1" value={dineInMeals} onChange={event => setDineInMeals(event.target.value)} placeholder="Opcional. Ex.: 40" /></label>
        <label className={styles.filterField}>Número de pedidos<input type="number" inputMode="numeric" min="0" max={MAX_REVENUE_COUNT} step="1" value={orderCount} onChange={event => setOrderCount(event.target.value)} placeholder="Opcional. Ex.: 45" /></label>
        <button type="submit" className="button" disabled={busy}>Salvar faturamento</button>
      </form>
      <details className={styles.revenueImport}>
        <summary>Importar faturamento CSV</summary>
        <p>Use uma linha por dia, com as colunas Data e Faturamento. As colunas Marmitex delivery, Refeições no restaurante e Número de pedidos são opcionais. Dias já cadastrados serão preservados.</p>
        <a className={styles.textButton} href={`/api/v1/revenue?format=template&expectedEmpresaId=${empresaId}`}>Baixar modelo CSV</a>
        <label className={styles.filterField}>Arquivo CSV<input type="file" accept=".csv,text/csv" disabled={busy}
          onChange={event => { void reviewFile(event.target.files?.[0]); event.target.value = ''; }} /></label>
        {preview && <div className={styles.importReview}>
          <strong>{preview.count} dias no arquivo</strong>
          <ul>{preview.rows.map(row => <li key={row.date}>{displayDate(row.date)} · {money(row.totalCents)} · Delivery: {row.deliveryMeals ?? 'Não informado'} · Restaurante: {row.dineInMeals ?? 'Não informado'}{row.mealsSold != null && <> · Total antigo sem divisão: {row.mealsSold}</>} · Pedidos: {row.orderCount ?? 'Não informado'}</li>)}</ul>
          <button className="button" type="button" disabled={busy} onClick={() => void importFile()}>Confirmar importação</button>
        </div>}
      </details>
      {notice && <p className={styles.notice} role="status">{notice}</p>}
      {error && <p className={styles.error} role="alert">{error}</p>}
    </section>}
    <div className={styles.sheetScroll}>
      <table className={styles.sheetTable}>
        <caption className={styles.sheetCaption}>Faturamento registrado</caption>
        <thead><tr>{sortHeader('date', 'Data')}{sortHeader('totalCents', 'Faturamento')}{sortHeader('deliveryMeals', 'Marmitex delivery')}{sortHeader('dineInMeals', 'Refeições no restaurante')}{hasLegacyMeals && sortHeader('mealsSold', 'Total antigo sem divisão')}{sortHeader('orderCount', 'Pedidos')}{sortHeader('ticket', 'Ticket médio')}{canEdit && <th scope="col">Ações</th>}</tr></thead>
        <tbody>{visibleRows.map(row => <tr key={row.date}>
          <th scope="row">{displayDate(row.date)}{row.isDemo && <small className={styles.demoBadge}>Contém exemplos</small>}</th><td>{money(row.totalCents)}</td>
          <td>{row.deliveryMeals?.toLocaleString('pt-BR') ?? 'Não informado'}</td><td>{row.dineInMeals?.toLocaleString('pt-BR') ?? 'Não informado'}</td>{hasLegacyMeals && <td>{row.mealsSold?.toLocaleString('pt-BR') ?? '—'}</td>}<td>{row.orderCount?.toLocaleString('pt-BR') ?? 'Não informado'}</td><td>{ticket(row)}</td>
          {canEdit && <td><div className={styles.rowActions}>
            <button className={styles.textButton} type="button" disabled={busy} onClick={() => { chooseDate(row.date); amountInput.current?.focus(); }}>Editar</button>
            <button className={styles.textButton} type="button" disabled={busy} aria-label={`Excluir faturamento de ${displayDate(row.date)}`}
              onClick={() => { setDeleteError(''); setDeleting(row); }}>Excluir</button>
          </div></td>}
        </tr>)}</tbody>
        {rows.length > 0 && <tfoot>
          <tr><th scope="row">Total do período</th><td>{money(totals.totalCents)}</td>
            <td>{quantity(totals.deliveryMeals)}</td><td>{quantity(totals.dineInMeals)}</td>{hasLegacyMeals && <td>{quantity(totals.mealsSold)}</td>}
            <td>{quantity(totals.orders)}</td><td>{totals.ticketCents === null ? '—' : money(totals.ticketCents)}</td>{canEdit && <td />}</tr>
          <tr><th scope="row">Média por dia<small>{totals.openDays ? `Total ÷ ${totals.openDays} ${totals.openDays === 1 ? 'dia aberto' : 'dias abertos'}` : 'Nenhum dia aberto'}</small></th><td>{totals.openDays ? money(averageCents(totals.totalCents, totals.openDays)) : '—'}</td>
            <td>{daily(totals.deliveryMeals)}</td><td>{daily(totals.dineInMeals)}</td>{hasLegacyMeals && <td>{daily(totals.mealsSold)}</td>}
            <td>{daily(totals.orders)}</td><td>—</td>{canEdit && <td />}</tr>
        </tfoot>}
      </table>
      {!rows.length && <p className={styles.sheetCaption}>Nenhum dia registrado neste período.</p>}
    </div>
    {rows.length > 0 && <p className={styles.financeCoverage}>O total e a média consideram todo o período, não só os dias desta página. Dias com faturamento zero ou sem registro contam como fechados e não entram na média.</p>}
    {pages > 1 && <nav className={styles.pagination} aria-label="Páginas do faturamento">
      <span>Página {page} de {pages}</span>
      <div>
        <button type="button" disabled={page === 1} onClick={() => setPaging({ period: periodKey, page: page - 1 })}>Anterior</button>
        <button type="button" disabled={page === pages} onClick={() => setPaging({ period: periodKey, page: page + 1 })}>Próxima</button>
      </div>
    </nav>}
    {canEdit && <dialog ref={deleteDialog} className={`${styles.dialog} ${styles.confirmDialog}`} aria-labelledby="delete-revenue-title"
      onCancel={event => { event.preventDefault(); if (!busy) setDeleting(null); }}>
      {deleting && <div className={styles.dialogInner}>
        <h2 id="delete-revenue-title">Excluir faturamento?</h2>
        <p>O registro de {money(deleting.totalCents)} em {displayDate(deleting.date)} será excluído. O dia ficará sem faturamento informado.</p>
        {deleteError && <p className={styles.error} role="alert">{deleteError}</p>}
        <div className={styles.formActions}>
          <button className="button button-outline" type="button" autoFocus disabled={busy} onClick={() => setDeleting(null)}>Cancelar</button>
          <button className={styles.dangerButton} type="button" disabled={busy} onClick={() => void removeRevenue()}>
            {busy ? 'Excluindo...' : 'Excluir faturamento'}
          </button>
        </div>
      </div>}
    </dialog>}
  </>;
}
