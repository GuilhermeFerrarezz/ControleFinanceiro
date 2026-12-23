import { NextResponse } from 'next/server';
import { currentUser, jsonError, matchesRestaurantContext, trustedOrigin } from '@/src/lib/auth';
import { InputError, readBody } from '@/src/lib/validation';
import { shoppingCommand, shoppingData } from '@/src/lib/shopping-lists';

export async function GET(request: Request) {
  try {
    const user = await currentUser();
    if (!user) return jsonError('Entre na sua conta para continuar.', 401);
    if (!user.empresaId) return jsonError('Selecione um restaurante.', 403);
    if (!matchesRestaurantContext(request, user.empresaId)) return jsonError('O restaurante ativo mudou. Atualize a página.', 409);
    return NextResponse.json(await shoppingData(user.empresaId), { headers: { 'Cache-Control': 'no-store' } });
  } catch { return jsonError('Não foi possível carregar as listas de compras.', 500); }
}
export async function POST(request: Request) {
  if (!trustedOrigin(request)) return jsonError('Origem não permitida.', 403);
  try {
    const user = await currentUser();
    if (!user) return jsonError('Entre na sua conta para continuar.', 401);
    if (!user.empresaId) return jsonError('Selecione um restaurante.', 403);
    const body = await readBody(request);
    if (body.empresaId !== user.empresaId) return jsonError('O restaurante ativo mudou. Atualize a página.', 409);
    const result = await shoppingCommand({ id: user.id, empresaId: user.empresaId }, body);
    return NextResponse.json({ ...result, ...await shoppingData(user.empresaId) });
  } catch (error) {
    return jsonError(error instanceof InputError ? error.message : 'Não foi possível salvar a lista de compras.', error instanceof InputError ? 400 : 500);
  }
}
