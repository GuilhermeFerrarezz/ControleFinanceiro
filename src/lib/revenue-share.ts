import { normalizeCatalogName } from './catalog-shared';
import { ratioPercent, sumCents } from './financial-math';

export type CategoryShare = { id: string; label: string; color: string; totalCents: number };

export type CostType = 'labor' | 'material' | 'other';
export const COST_TYPES: { id: CostType; label: string }[] = [{ id: 'labor', label: 'Mão de obra' }, { id: 'material', label: 'Material' }, { id: 'other', label: 'Outros gastos' }];
export const isCostType = (value: unknown): value is CostType => COST_TYPES.some(type => type.id === value);

// Checked in this order, so "Manutenção da moto" is not labor and "Extra cozinha" is not material.
const DEFAULT_TYPES: [CostType, RegExp][] = [
  ['other', /\b(manutencao|conserto|gasolina|combustivel|aluguel|contas?|impostos?|taxas?|seguro|marketing)\b/],
  ['labor', /\b(mao de obra|funcionari[oa]s?|salarios?|folha|equipe|pessoal|pessoas?|extras?|diarias?|diaristas?|freelancers?|freelas?|motos?|motoboys?|motoqueiros?|entregador(es)?|cozinheir[oa]s?|garcom|garcons|ajudantes?)\b/],
  ['material', /\b(materia(l|is)|acougue|carnes?|frangos?|peixes?|peixaria|hortifruti|verduras?|legumes|frutas?|alho|gas|mercado|supermercado|atacado|queijos?|laticinios|frios|padaria|paes|pao|alimentos?|bebidas?|embalage(m|ns)|descartaveis|insumos?|ingredientes?|temperos?|produtos?|limpeza)\b/],
];

/** Starting cost type suggested by the category name; the team can change it. */
export function defaultCostType(label: string): CostType {
  const name = normalizeCatalogName(label);
  return DEFAULT_TYPES.find(([, words]) => words.test(name))?.[0] ?? 'other';
}

/** Labor, material and, last, everything else. Every category appears exactly once. */
export function groupByCostType(categories: CategoryShare[], types: Record<string, CostType>) {
  return COST_TYPES.map(group => {
    const items = categories.filter(category => (types[category.id] ?? 'other') === group.id);
    return { ...group, items, totalCents: sumCents(items.map(item => item.totalCents)) };
  });
}

/** Revenue after raising or lowering it by a whole percentage. */
export const adjustedRevenue = (cents: number, percent: number) => Math.round(cents * (100 + percent) / 100);

/** How far a simulated revenue is from the real one, as a whole percentage. */
export const adjustmentPercent = (simulated: number, actual: number) => actual > 0 ? Math.round((simulated - actual) / actual * 100) : 0;

/** Difference in percentage points between two shares, as displayed with one decimal place. */
export function pointsDifference(totalCents: number, simulated: number, actual: number): number | null {
  const next = ratioPercent(totalCents, simulated), current = ratioPercent(totalCents, actual);
  return next === null || current === null ? null : Math.round((Number(next) - Number(current)) * 10) / 10;
}
