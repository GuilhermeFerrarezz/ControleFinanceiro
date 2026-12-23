'use client';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { api, errorMessage } from '@/src/lib/api';
import { displayDate, ITEM_UNITS, type ExpenseItem } from '@/src/lib/expense-shared';
import { normalizeCatalogName, type MerchantOption, type ProductOption } from '@/src/lib/catalog-shared';
import type { ShoppingData, ShoppingItem, ShoppingList } from '@/src/lib/shopping-shared';
import MerchantInput from './MerchantInput';
import ProductInput from './ProductInput';
import Icon from './Icon';
import finance from './finance.module.css';
import base from './inventory.module.css';
import styles from './shopping.module.css';

type Send = (body: Record<string, unknown>) => Promise<ShoppingData & { id: string }>;
const quantityText = (value: number) => value.toLocaleString('pt-BR', { maximumFractionDigits: 3 });
const progress = (list: ShoppingList) => ({ done: list.items.filter(item => item.checked).length, total: list.items.length });

function ListDialog({ list, empresaId, merchants, onMerchant, onSend, onClose, onSaved }: {
  list?: ShoppingList; empresaId: string; merchants: MerchantOption[]; onMerchant: (merchant: MerchantOption) => void;
  onSend: Send; onClose: () => void; onSaved: (id: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [merchant, setMerchant] = useState(list?.merchant ?? '');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => { const element = dialog.current; element?.showModal(); element?.querySelector('input')?.focus(); return () => element?.close(); }, []);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy) return;
    const name = new FormData(event.currentTarget).get('name');
    const selected = merchants.find(item => normalizeCatalogName(item.name) === normalizeCatalogName(merchant));
    if (!selected) { setMessage('Escolha um local da lista ou use “Cadastrar” para adicionar um novo.'); return; }
    setBusy(true); setMessage('');
    try { onSaved((await onSend({ action: list ? 'edit' : 'create', listId: list?.id, merchantId: selected.id, name })).id); }
    catch (error) { setMessage(errorMessage(error)); setBusy(false); }
  }
  return <dialog ref={dialog} className={`${base.dialog} ${styles.listDialog}`} aria-labelledby="shopping-dialog-title" onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <form onSubmit={submit} className={base.form} aria-busy={busy}>
      <div className={base.dialogHeading}><h2 id="shopping-dialog-title">{list ? 'Editar lista' : 'Nova lista de compras'}</h2><button type="button" onClick={onClose} disabled={busy} aria-label="Fechar">×</button></div>
      <MerchantInput value={merchant} onChange={value => { setMerchant(value); setMessage(''); }} merchants={merchants} onCreated={onMerchant} onBusyChange={setBusy} empresaId={empresaId} disabled={busy} hint="Escolha um local cadastrado ou use “Cadastrar” para adicionar um novo." />
      <label>Nome da lista (opcional)<input name="name" maxLength={120} defaultValue={list?.name} placeholder="Ex.: Compra da semana" disabled={busy} /></label>
      {message && <p className={base.error} role="alert">{message}</p>}
      <div className={base.actions}><button type="button" className="button button-outline" disabled={busy} onClick={onClose}>Cancelar</button><button className="button" disabled={busy}>{busy ? 'Salvando…' : list ? 'Salvar' : 'Criar lista'}</button></div>
    </form>
  </dialog>;
}

function DeleteDialog({ list, onSend, onClose, onDeleted }: { list: ShoppingList; onSend: Send; onClose: () => void; onDeleted: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => { const element = dialog.current; element?.showModal(); return () => element?.close(); }, []);
  async function remove() {
    if (busy) return;
    setBusy(true); setMessage('');
    try { await onSend({ action: 'delete', listId: list.id }); onDeleted(); }
    catch (error) { setMessage(errorMessage(error)); setBusy(false); }
  }
  return <dialog ref={dialog} className={base.dialog} aria-labelledby="shopping-delete-title" onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <div className={base.form}>
      <div className={base.dialogHeading}><h2 id="shopping-delete-title">Excluir esta lista?</h2></div>
      <p>A lista de {list.merchant}{list.name && ` (${list.name})`} e seus itens serão excluídos definitivamente. Gastos e estoque não mudam.</p>
      {message && <p className={base.error} role="alert">{message}</p>}
      <div className={base.actions}><button type="button" className="button button-outline" disabled={busy} onClick={onClose}>Cancelar</button><button type="button" className="button" disabled={busy} onClick={remove}>{busy ? 'Excluindo…' : 'Excluir lista'}</button></div>
    </div>
  </dialog>;
}

function AddItem({ list, empresaId, products, onProduct, onSend }: {
  list: ShoppingList; empresaId: string; products: ProductOption[]; onProduct: (product: ProductOption) => void; onSend: Send;
}) {
  const form = useRef<HTMLFormElement>(null);
  const [name, setName] = useState('');
  const [unit, setUnit] = useState<ExpenseItem['unit']>('un');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy) return;
    const element = event.currentTarget;
    const fields = new FormData(element);
    const product = products.find(item => normalizeCatalogName(item.name) === normalizeCatalogName(name));
    if (!product) { setMessage('Escolha um produto da lista ou use “Cadastrar” para adicionar um novo.'); return; }
    setBusy(true); setMessage('');
    try {
      await onSend({ action: 'add-item', listId: list.id, productId: product.id, quantity: fields.get('quantity'), unit, notes: fields.get('notes') });
      element.reset(); setName(''); setUnit('un');
      setTimeout(() => form.current?.querySelector('input')?.focus(), 0);
    } catch (error) { setMessage(errorMessage(error)); }
    finally { setBusy(false); }
  }
  return <form ref={form} onSubmit={submit} className={styles.addItem} aria-label="Adicionar produto à lista" aria-busy={busy}>
    <ProductInput openOnFocus={false} value={name} products={products} unit={unit} empresaId={empresaId} disabled={busy} onBusyChange={setBusy} onCreated={onProduct}
      onChange={(value, product) => {
        setName(value); setMessage('');
        const match = product ?? products.find(item => normalizeCatalogName(item.name) === normalizeCatalogName(value));
        if (match) setUnit(match.defaultUnit);
      }} />
    <label>Quantidade<input name="quantity" inputMode="decimal" defaultValue="1" maxLength={11} required disabled={busy} /></label>
    <label>Unidade<select value={unit} disabled={busy} onChange={event => setUnit(event.target.value as ExpenseItem['unit'])}>{ITEM_UNITS.map(item => <option key={item}>{item}</option>)}</select></label>
    <label className={styles.notes}>Observação (opcional)<input name="notes" maxLength={200} placeholder="Ex.: marca ou tipo" disabled={busy} /></label>
    <button className="button" disabled={busy}><Icon name="plus" size={17} />Adicionar</button>
    {message && <p className={base.error} role="alert">{message}</p>}
  </form>;
}

function ItemRow({ item, list, onSend, onError }: { item: ShoppingItem; list: ShoppingList; onSend: Send; onError: (message: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  async function run(body: Record<string, unknown>) {
    if (busy) return;
    setBusy(true); onError('');
    try { await onSend({ listId: list.id, itemId: item.id, ...body }); setEditing(false); }
    catch (error) { onError(errorMessage(error)); }
    finally { setBusy(false); }
  }
  if (editing && !list.archived) return <li className={styles.item}>
    <form className={styles.editItem} aria-label={`Editar ${item.name}`} onSubmit={event => {
      event.preventDefault(); const fields = new FormData(event.currentTarget);
      void run({ action: 'edit-item', quantity: fields.get('quantity'), unit: fields.get('unit'), notes: fields.get('notes') });
    }}>
      <strong>{item.name}</strong>
      <label>Quantidade<input name="quantity" inputMode="decimal" defaultValue={String(item.quantity).replace('.', ',')} maxLength={11} required autoFocus /></label>
      <label>Unidade<select name="unit" defaultValue={item.unit}>{ITEM_UNITS.map(unit => <option key={unit}>{unit}</option>)}</select></label>
      <label className={styles.notes}>Observação<input name="notes" defaultValue={item.notes} maxLength={200} /></label>
      <div className={base.actions}><button className="button" disabled={busy}>Salvar</button><button type="button" className="button button-outline" disabled={busy} onClick={() => setEditing(false)}>Cancelar</button></div>
    </form>
  </li>;
  return <li className={`${styles.item} ${item.checked ? styles.checked : ''}`}>
    <label className={styles.check}>
      <input type="checkbox" checked={item.checked} disabled={busy || list.archived} onChange={event => void run({ action: 'check-item', checked: event.target.checked })} />
      <span><strong>{item.name}</strong>{item.notes && <small>{item.notes}</small>}{item.checked && item.checkedBy && <small>Marcado por {item.checkedBy}</small>}</span>
      <b>{quantityText(item.quantity)} {item.unit}</b>
    </label>
    {!list.archived && <div className={styles.itemActions}>
      <button type="button" disabled={busy} aria-label={`Editar ${item.name}`} onClick={() => setEditing(true)}><Icon name="edit" size={17} /></button>
      <button type="button" disabled={busy} aria-label={`Remover ${item.name}`} onClick={() => void run({ action: 'remove-item' })}><Icon name="trash" size={17} /></button>
    </div>}
  </li>;
}

export default function ShoppingPanel({ empresaId, userId, owner, initialData, initialList, merchants: initialMerchants, products: initialProducts }: {
  empresaId: string; userId: string; owner: boolean; initialData: ShoppingData; initialList: string | null;
  merchants: MerchantOption[]; products: ProductOption[];
}) {
  const [lists, setLists] = useState(initialData.lists);
  const [selectedId, setSelectedId] = useState(initialList);
  const [archived, setArchived] = useState(false);
  const [place, setPlace] = useState('');
  const [merchants, setMerchants] = useState(initialMerchants);
  const [products, setProducts] = useState(initialProducts);
  const [dialog, setDialog] = useState<'new' | 'edit' | 'delete' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // Quick ticks are sent one at a time, so each response includes the previous one.
  // The serial discards a slow refresh that started before a newer change.
  const serial = useRef(0);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const send: Send = useCallback(body => {
    const request = queue.current.then(async () => {
      const current = ++serial.current;
      const { data } = await api.post<ShoppingData & { id: string }>('/shopping-lists', { ...body, empresaId });
      if (current === serial.current) setLists(data.lists);
      return data;
    });
    queue.current = request.catch(() => undefined);
    return request;
  }, [empresaId]);
  useEffect(() => {
    // Teammates may be ticking the same list on another phone.
    async function refresh() {
      if (document.visibilityState !== 'visible') return;
      const current = ++serial.current;
      try {
        const { data } = await api.get<ShoppingData>('/shopping-lists', { params: { expectedEmpresaId: empresaId } });
        if (current === serial.current) setLists(data.lists);
      } catch { /* The next action reports connection problems. */ }
    }
    document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
  }, [empresaId]);

  function open(id: string | null) {
    setSelectedId(id); setError(''); setDialog(null);
    window.history.replaceState(null, '', id ? `/dashboard/shopping?list=${id}` : '/dashboard/shopping');
    window.scrollTo({ top: 0 });
  }
  const selected = lists.find(list => list.id === selectedId);
  const byState = lists.filter(list => list.archived === archived);
  const places = Array.from(new Map(byState.map(list => [list.merchantId, list.merchant])));
  const activePlace = places.some(([id]) => id === place) ? place : '';
  const groups = places.filter(([id]) => !activePlace || id === activePlace)
    .map(([id, name]) => ({ id, name, lists: byState.filter(list => list.merchantId === id) }));

  async function toggleArchive(list: ShoppingList) {
    if (busy) return;
    setBusy(true); setError('');
    try { await send({ action: 'archive', listId: list.id, archived: !list.archived }); if (!list.archived) open(null); }
    catch (cause) { setError(errorMessage(cause)); }
    finally { setBusy(false); }
  }
  const dialogs = <>
    {(dialog === 'new' || (dialog === 'edit' && selected)) && <ListDialog list={dialog === 'edit' ? selected : undefined} empresaId={empresaId} merchants={merchants}
      onMerchant={merchant => setMerchants(current => [...current.filter(item => item.id !== merchant.id), merchant])} onSend={send} onClose={() => setDialog(null)} onSaved={open} />}
    {dialog === 'delete' && selected && <DeleteDialog list={selected} onSend={send} onClose={() => setDialog(null)} onDeleted={() => open(null)} />}
  </>;

  if (selected) {
    const { done, total } = progress(selected);
    const pending = selected.items.filter(item => !item.checked);
    const checked = selected.items.filter(item => item.checked);
    return <>
      <button type="button" className={styles.back} onClick={() => open(null)}>← Todas as listas</button>
      <div className={`${base.heading} ${styles.detailHeading}`}>
        <div><h1>{selected.merchant}</h1><p>{selected.name && <>{selected.name} · </>}Criada em {displayDate(new Date(selected.createdAt).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }))}{selected.authorName && ` por ${selected.authorName}`}</p></div>
        <div className={base.actions}>
          {!selected.archived && <button type="button" className="button button-outline" disabled={busy} onClick={() => setDialog('edit')}>Editar</button>}
          {(owner || selected.createdBy === userId) && <button type="button" className="button button-outline" disabled={busy} onClick={() => setDialog('delete')}>Excluir</button>}
          <button type="button" className="button" disabled={busy} onClick={() => void toggleArchive(selected)}>{selected.archived ? 'Reabrir lista' : 'Concluir lista'}</button>
        </div>
      </div>
      {error && <p className={base.error} role="alert">{error}</p>}
      <section className={styles.panel} aria-label="Itens da lista">
        {!selected.archived && <AddItem key={selected.id} list={selected} empresaId={empresaId} products={products.filter(product => !product.archived)}
          onProduct={product => setProducts(current => [...current.filter(item => item.id !== product.id), product])} onSend={send} />}
        {total === 0 ? <div className={base.empty}><h3>A lista está vazia.</h3><p>{selected.archived ? 'Ela foi concluída sem produtos.' : 'Adicione o primeiro produto acima.'}</p></div> : <>
          <div className={styles.progress}><progress max={total} value={done} aria-label="Itens marcados" /><span role="status">{done} de {total} {total === 1 ? 'item marcado' : 'itens marcados'}</span></div>
          {pending.length > 0 && <><h2 className={styles.groupTitle}>Falta comprar</h2><ul className={styles.items}>{pending.map(item => <ItemRow key={item.id} item={item} list={selected} onSend={send} onError={setError} />)}</ul></>}
          {checked.length > 0 && <><h2 className={styles.groupTitle}>Já marcados</h2><ul className={styles.items}>{checked.map(item => <ItemRow key={item.id} item={item} list={selected} onSend={send} onError={setError} />)}</ul></>}
        </>}
      </section>
      {dialogs}
    </>;
  }

  return <>
    <div className={base.heading}>
      <div><span className="eyebrow">Tudo pronto antes de sair</span><h1>Listas de compras <span className={finance.betaTag}>Beta</span></h1><p>Organize o que comprar em cada local. As listas não alteram os gastos nem o estoque.</p><p>Esta área está em versão beta e ainda pode mudar.</p></div>
      <div className={base.actions}><button type="button" className="button" onClick={() => setDialog('new')}><Icon name="plus" size={18} />Nova lista</button></div>
    </div>
    {error && <p className={base.error} role="alert">{error}</p>}
    <div className={styles.toolbar}>
      <div className={finance.viewToggle} role="group" aria-label="Situação das listas">
        <button type="button" aria-pressed={!archived} onClick={() => setArchived(false)}>Abertas</button>
        <button type="button" aria-pressed={archived} onClick={() => setArchived(true)}>Concluídas</button>
      </div>
      {places.length > 1 && <label>Local de compra<select value={activePlace} onChange={event => setPlace(event.target.value)}><option value="">Todos os locais</option>{places.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>}
    </div>
    {groups.length === 0 ? <div className={`${styles.panel} ${base.empty}`}><h3>{archived ? 'Nenhuma lista concluída.' : 'Nenhuma lista aberta.'}</h3><p>{archived ? 'As listas concluídas aparecem aqui e podem ser reabertas.' : 'Crie uma lista para cada local e marque os produtos conforme for comprando.'}</p>{!archived && <button type="button" className="button" onClick={() => setDialog('new')}>Criar lista</button>}</div>
      : groups.map(group => <section key={group.id} className={styles.place} aria-labelledby={`place-${group.id}`}>
        <h2 id={`place-${group.id}`}><Icon name="store" size={19} />{group.name}</h2>
        <div className={styles.cards}>{group.lists.map(list => {
          const { done, total } = progress(list);
          const preview = [...list.items.filter(item => !item.checked), ...list.items.filter(item => item.checked)].slice(0, 4);
          return <button type="button" key={list.id} className={styles.card} onClick={() => open(list.id)}>
            <strong>{list.name || 'Lista de compras'}</strong>
            <span>{total === 0 ? 'Lista vazia' : `${done} de ${total} ${total === 1 ? 'item marcado' : 'itens marcados'}`}</span>
            {total > 0 && <progress max={total} value={done} aria-hidden="true" />}
            {preview.length > 0 && <small>{preview.map(item => item.name).join(', ')}{total > preview.length && ` e mais ${total - preview.length}`}</small>}
          </button>;
        })}</div>
      </section>)}
    {dialogs}
  </>;
}
