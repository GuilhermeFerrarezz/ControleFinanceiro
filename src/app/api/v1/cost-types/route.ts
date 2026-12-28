import { NextResponse } from 'next/server';
import { currentUser, jsonError, trustedOrigin } from '@/src/lib/auth';
import { inTransaction } from '@/src/lib/postgres';
import { isCostType } from '@/src/lib/revenue-share';
import { InputError, readBody } from '@/src/lib/validation';
import { listCategories } from '@/src/models/Catalog';
import { saveCostType } from '@/src/models/CostType';
import { findMembership } from '@/src/models/Membership';

export async function POST(request: Request) {
  if (!trustedOrigin(request)) return jsonError('Origem não permitida.', 403);
  try {
    const user = await currentUser();
    if (!user) return jsonError('Entre na sua conta para continuar.', 401);
    if (!user.empresaId) return jsonError('Selecione um restaurante.', 403);
    const empresaId = user.empresaId;
    const body = await readBody(request);
    if (body.empresaId !== empresaId) return jsonError('O restaurante ativo mudou. Atualize a página.', 409);
    const { category, costType } = body;
    if (!isCostType(costType)) throw new InputError('Escolha mão de obra, material ou outros gastos.');
    return await inTransaction(async client => {
      if (!await findMembership(user.id, empresaId, client, true)) return jsonError('Você não tem mais acesso a este restaurante.', 403);
      const found = (await listCategories(empresaId, client)).find(item => item.id === category);
      if (!found) throw new InputError('Categoria não cadastrada neste restaurante.');
      await saveCostType(empresaId, found.id, costType, client);
      return NextResponse.json({ category: found.id, costType });
    });
  } catch (error) {
    return jsonError(error instanceof InputError ? error.message : 'Não foi possível salvar o tipo de custo.', error instanceof InputError ? 400 : 500);
  }
}
