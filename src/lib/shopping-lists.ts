import 'server-only';
import { inTransaction } from './postgres';
import { InputError } from './validation';
import { parseQuantity } from './expense-items';
import { ITEM_UNITS, type ExpenseItem } from './expense-shared';
import { MAX_LIST_ITEMS, MAX_OPEN_LISTS, type ShoppingData } from './shopping-shared';
import { findMembership } from '../models/Membership';
import { listMerchants, listProducts } from '../models/Catalog';
import * as lists from '../models/ShoppingList';

// Shopping lists are planning notes: nothing here writes expenses or inventory.
export async function shoppingData(empresaId: string): Promise<ShoppingData> {
  return inTransaction(async client => ({ lists: await lists.listShoppingLists(empresaId, client) }), true);
}
function uuid(value: unknown, label: string) {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) throw new InputError(`${label} inválido. Atualize a página.`);
  return value.toLowerCase();
}
function optionalText(value: unknown, label: string, max: number) {
  if (value === undefined) return '';
  if (typeof value !== 'string' || value.includes('\0') || value.trim().length > max) throw new InputError(`${label} deve ter até ${max} caracteres.`);
  return value.trim().replace(/\s+/g, ' ');
}
function flag(value: unknown) {
  if (typeof value !== 'boolean') throw new InputError('Solicitação inválida. Atualize a página.');
  return value;
}
function itemInput(body: Record<string, unknown>) {
  const quantity = parseQuantity(String(body.quantity ?? ''));
  if (quantity === null) throw new InputError('Informe uma quantidade positiva, com até 3 casas decimais.');
  if (!ITEM_UNITS.includes(body.unit as ExpenseItem['unit'])) throw new InputError('Escolha uma unidade válida.');
  return { quantity, unit: body.unit as ExpenseItem['unit'], notes: optionalText(body.notes, 'A observação', 200) };
}

export async function shoppingCommand(actor: { id: string; empresaId: string }, body: Record<string, unknown>) {
  const { empresaId } = actor;
  return inTransaction(async client => {
    const membership = await findMembership(actor.id, empresaId, client, true);
    if (!membership) throw new InputError('Você não tem mais acesso a este restaurante.');
    const merchant = async () => {
      const id = uuid(body.merchantId, 'Local de compra');
      if (!(await listMerchants(empresaId, client)).some(item => item.id === id)) throw new InputError('Escolha um local de compra cadastrado.');
      return id;
    };
    if (body.action === 'create') {
      const merchantId = await merchant();
      const name = optionalText(body.name, 'O nome da lista', 120);
      if (await lists.countOpenLists(empresaId, client) >= MAX_OPEN_LISTS) throw new InputError(`Conclua ou exclua uma lista antes de criar outra. O limite é de ${MAX_OPEN_LISTS} listas abertas.`);
      return { id: await lists.insertShoppingList(empresaId, merchantId, name, actor.id, client) };
    }

    const listId = uuid(body.listId, 'Lista');
    const list = await lists.lockShoppingList(empresaId, listId, client);
    if (!list) throw new InputError('Lista não encontrada. Atualize a página.');
    if (body.action === 'archive') {
      await lists.archiveShoppingList(empresaId, listId, flag(body.archived), client);
      return { id: listId };
    }
    if (body.action === 'delete') {
      if (membership.role !== 'owner' && list.createdBy !== actor.id) throw new InputError('Só o dono ou quem criou a lista pode excluí-la.');
      await lists.deleteShoppingList(empresaId, listId, client);
      return { id: listId };
    }
    if (list.archived) throw new InputError('Esta lista já foi concluída. Reabra a lista para alterá-la.');
    if (body.action === 'edit') {
      await lists.updateShoppingList(empresaId, listId, await merchant(), optionalText(body.name, 'O nome da lista', 120), client);
      return { id: listId };
    }
    if (body.action === 'add-item') {
      const productId = uuid(body.productId, 'Produto');
      const item = itemInput(body);
      if (list.items >= MAX_LIST_ITEMS) throw new InputError(`Cada lista pode ter até ${MAX_LIST_ITEMS} produtos.`);
      if (!(await listProducts(empresaId, client)).some(product => product.id === productId && !product.archived)) throw new InputError('Escolha um produto cadastrado.');
      if (!await lists.insertShoppingItem(empresaId, listId, productId, item, client)) throw new InputError('Este produto já está na lista. Altere a quantidade dele.');
      return { id: listId };
    }

    const itemId = uuid(body.itemId, 'Item');
    if (body.action === 'remove-item') await lists.deleteShoppingItem(empresaId, listId, itemId, client);
    else if (body.action === 'check-item' || body.action === 'edit-item') {
      const found = body.action === 'check-item'
        ? await lists.checkShoppingItem(empresaId, listId, itemId, actor.id, flag(body.checked), client)
        : await lists.updateShoppingItem(empresaId, listId, itemId, itemInput(body), client);
      if (!found) throw new InputError('Este item não está mais na lista. Atualize a página.');
    } else throw new InputError('Ação inválida.');
    return { id: listId };
  });
}
