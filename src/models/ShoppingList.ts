import { db } from '../lib/db';
import type { Queryable } from '../lib/postgres';
import type { ExpenseItem } from '../lib/expense-shared';
import type { ShoppingItem, ShoppingList } from '../lib/shopping-shared';

const ARCHIVED_LIMIT = 30;

export async function listShoppingLists(empresaId: string, client: Queryable = db): Promise<ShoppingList[]> {
  const columns = `l.id,l.merchant_id AS "merchantId",m.name AS merchant,l.name,(l.archived_at IS NOT NULL) AS archived,
    l.created_by AS "createdBy",u.nome AS "authorName",l.created_at AS "createdAt",m.normalized_name,l.archived_at`;
  const joins = `FROM shopping_lists l JOIN restaurant_catalog m ON m.empresa_id=l.empresa_id AND m.id=l.merchant_id
    LEFT JOIN usuarios u ON u.id=l.created_by`;
  const { rows } = await client.query<Omit<ShoppingList, 'items' | 'createdAt'> & { createdAt: Date }>(`
    SELECT id,"merchantId",merchant,name,archived,"createdBy","authorName","createdAt" FROM (
      (SELECT ${columns} ${joins} WHERE l.empresa_id=$1 AND l.archived_at IS NULL)
      UNION ALL
      (SELECT ${columns} ${joins} WHERE l.empresa_id=$1 AND l.archived_at IS NOT NULL ORDER BY l.archived_at DESC,l.id LIMIT ${ARCHIVED_LIMIT})
    ) lists ORDER BY archived,archived_at DESC,normalized_name,"createdAt" DESC,id`, [empresaId]);
  const items = (await client.query<ShoppingItem & { listId: string }>(`
    SELECT i.id,i.list_id AS "listId",i.product_id AS "productId",p.name,i.quantity::float8 AS quantity,i.unit,i.notes,
      (i.checked_at IS NOT NULL) AS checked,u.nome AS "checkedBy"
    FROM shopping_list_items i JOIN restaurant_catalog p ON p.empresa_id=i.empresa_id AND p.id=i.product_id
    LEFT JOIN usuarios u ON u.id=i.checked_by
    WHERE i.empresa_id=$1 AND i.list_id=ANY($2::uuid[]) ORDER BY i.created_at,i.id`, [empresaId, rows.map(row => row.id)])).rows;
  const byList = new Map<string, ShoppingItem[]>();
  for (const { listId, ...item } of items) byList.set(listId, [...(byList.get(listId) ?? []), item]);
  return rows.map(row => ({ ...row, createdAt: row.createdAt.toISOString(), items: byList.get(row.id) ?? [] }));
}
export async function countOpenLists(empresaId: string, client: Queryable) {
  return (await client.query<{ count: number }>('SELECT count(*)::integer AS count FROM shopping_lists WHERE empresa_id=$1 AND archived_at IS NULL', [empresaId])).rows[0].count;
}
export async function lockShoppingList(empresaId: string, id: string, client: Queryable) {
  return (await client.query<{ createdBy: string | null; archived: boolean; items: number }>(`
    SELECT created_by AS "createdBy",(archived_at IS NOT NULL) AS archived,
      (SELECT count(*)::integer FROM shopping_list_items i WHERE i.list_id=l.id) AS items
    FROM shopping_lists l WHERE l.empresa_id=$1 AND l.id=$2 FOR UPDATE`, [empresaId, id])).rows[0] ?? null;
}
export async function insertShoppingList(empresaId: string, merchantId: string, name: string, userId: string, client: Queryable) {
  return (await client.query<{ id: string }>('INSERT INTO shopping_lists(empresa_id,merchant_id,name,created_by) VALUES ($1,$2,$3,$4) RETURNING id', [empresaId, merchantId, name, userId])).rows[0].id;
}
export async function updateShoppingList(empresaId: string, id: string, merchantId: string, name: string, client: Queryable) {
  await client.query('UPDATE shopping_lists SET merchant_id=$3,name=$4,updated_at=CURRENT_TIMESTAMP WHERE empresa_id=$1 AND id=$2', [empresaId, id, merchantId, name]);
}
export async function archiveShoppingList(empresaId: string, id: string, archived: boolean, client: Queryable) {
  await client.query(`UPDATE shopping_lists SET archived_at=CASE WHEN $3 THEN COALESCE(archived_at,CURRENT_TIMESTAMP) END,updated_at=CURRENT_TIMESTAMP
    WHERE empresa_id=$1 AND id=$2`, [empresaId, id, archived]);
}
export async function deleteShoppingList(empresaId: string, id: string, client: Queryable) {
  await client.query('DELETE FROM shopping_lists WHERE empresa_id=$1 AND id=$2', [empresaId, id]);
}
type ItemInput = { quantity: number; unit: ExpenseItem['unit']; notes: string };
export async function insertShoppingItem(empresaId: string, listId: string, productId: string, item: ItemInput, client: Queryable) {
  return (await client.query(`INSERT INTO shopping_list_items(empresa_id,list_id,product_id,quantity,unit,notes) VALUES ($1,$2,$3,$4,$5,$6)
    ON CONFLICT (list_id,product_id) DO NOTHING`, [empresaId, listId, productId, item.quantity, item.unit, item.notes])).rowCount === 1;
}
export async function updateShoppingItem(empresaId: string, listId: string, id: string, item: ItemInput, client: Queryable) {
  return (await client.query('UPDATE shopping_list_items SET quantity=$4,unit=$5,notes=$6 WHERE empresa_id=$1 AND list_id=$2 AND id=$3', [empresaId, listId, id, item.quantity, item.unit, item.notes])).rowCount === 1;
}
export async function checkShoppingItem(empresaId: string, listId: string, id: string, userId: string, checked: boolean, client: Queryable) {
  // Repeating the same state keeps who checked the item first.
  return (await client.query(`UPDATE shopping_list_items SET
      checked_by=CASE WHEN $5 THEN CASE WHEN checked_at IS NULL THEN $4::uuid ELSE checked_by END END,
      checked_at=CASE WHEN $5 THEN COALESCE(checked_at,CURRENT_TIMESTAMP) END
    WHERE empresa_id=$1 AND list_id=$2 AND id=$3`, [empresaId, listId, id, userId, checked])).rowCount === 1;
}
export async function deleteShoppingItem(empresaId: string, listId: string, id: string, client: Queryable) {
  await client.query('DELETE FROM shopping_list_items WHERE empresa_id=$1 AND list_id=$2 AND id=$3', [empresaId, listId, id]);
}
