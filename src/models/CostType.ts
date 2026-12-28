import { db } from '../lib/db';
import type { Queryable } from '../lib/postgres';
import type { CostType } from '../lib/revenue-share';

export async function listCostTypes(empresaId: string, client: Queryable = db): Promise<Record<string, CostType>> {
  const { rows } = await client.query<{ category: string; costType: CostType }>(
    'SELECT category,cost_type AS "costType" FROM category_cost_types WHERE empresa_id=$1', [empresaId]);
  return Object.fromEntries(rows.map(row => [row.category, row.costType]));
}

export async function saveCostType(empresaId: string, category: string, costType: CostType, client: Queryable) {
  await client.query(`INSERT INTO category_cost_types(empresa_id,category,cost_type) VALUES($1,$2,$3)
    ON CONFLICT (empresa_id,category) DO UPDATE SET cost_type=EXCLUDED.cost_type`, [empresaId, category, costType]);
}
