import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ratioPercent } from '../src/lib/financial-math';
import { adjustedRevenue, adjustmentPercent, defaultCostType, groupByCostType, pointsDifference } from '../src/lib/revenue-share';

test('participação dos gastos acompanha o faturamento simulado', () => {
  const produce = 800_000, revenue = 4_000_000; // R$ 8.000,00 of R$ 40.000,00
  assert.equal(ratioPercent(produce, revenue), '20');
  const higher = adjustedRevenue(revenue, 25), lower = adjustedRevenue(revenue, -50);
  assert.deepEqual([higher, lower], [5_000_000, 2_000_000]);
  assert.deepEqual([ratioPercent(produce, higher), ratioPercent(produce, lower)], ['16', '40']);
  assert.deepEqual([pointsDifference(produce, higher, revenue), pointsDifference(produce, lower, revenue)], [-4, 20]);
});

test('variação do faturamento lida com valores livres e faturamento ausente', () => {
  assert.equal(adjustmentPercent(4_500_000, 4_000_000), 13);
  assert.equal(adjustmentPercent(4_000_000, 4_000_000), 0);
  assert.equal(adjustmentPercent(1_000, 0), 0);
  assert.equal(pointsDifference(1_000, 2_000, 0), null);
  assert.equal(pointsDifference(1_000, 0, 2_000), null);
  for (let percent = -90; percent <= 200; percent++) assert.equal(adjustmentPercent(adjustedRevenue(1_234_567, percent), 1_234_567), percent);
});

test('tipo de custo padrão é sugerido pelo nome da categoria', () => {
  const expected = {
    labor: ['Funcionários', 'Moto 1', 'moto 2', 'Extra Pessoas', 'Salários', 'Motoboy'],
    material: ['Açougue', 'Alho/gás', 'GÁS', 'Hortifruti', 'Mercado', 'Queijo', 'Material', 'Embalagens', 'Alimentos', 'Bebidas', 'Produtos e limpeza'],
    other: ['Fixos', 'Outros', 'Nando', 'Contas e aluguel', 'Manutenção da moto', 'Impostos e taxas', 'Gasolina', 'Marketing'],
  };
  for (const [type, labels] of Object.entries(expected)) for (const label of labels) assert.equal(defaultCostType(label), type, label);
});

test('categorias são somadas em mão de obra, material e outros sem repetir nenhuma', () => {
  const category = (id: string, totalCents: number) => ({ id, label: id, color: '#000', totalCents });
  const groups = groupByCostType([category('acougue', 500), category('funcionarios', 300), category('aluguel', 200), category('gas', 100)],
    { acougue: 'material', gas: 'material', funcionarios: 'labor' });
  assert.deepEqual(groups.map(group => [group.id, group.totalCents, group.items.map(item => item.id)]),
    [['labor', 300, ['funcionarios']], ['material', 600, ['acougue', 'gas']], ['other', 200, ['aluguel']]]);
});
