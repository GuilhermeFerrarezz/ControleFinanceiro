import { redirect } from 'next/navigation';
import { currentUser } from '@/src/lib/auth';
import { shoppingData } from '@/src/lib/shopping-lists';
import { listMerchants, listProducts } from '@/src/models/Catalog';
import Header from '@/src/components/cabecalho/page';
import FinanceNav from '@/src/components/FinanceNav';
import ShoppingPanel from '@/src/components/ShoppingPanel';
import styles from '@/src/components/finance.module.css';

export const metadata = { title: 'Listas de compras | Saldo da Casa' };
export default async function ShoppingPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await currentUser();
  if (!user) redirect('/login');
  if (!user.empresaId) redirect('/home');
  const { list } = await searchParams;
  const [data, merchants, products] = await Promise.all([
    shoppingData(user.empresaId), listMerchants(user.empresaId), listProducts(user.empresaId),
  ]);
  return <><Header nome={user.empresaNome || 'Restaurante'} user={user} /><main className={styles.main}>
    <FinanceNav active="shopping" />
    <ShoppingPanel key={user.empresaId} empresaId={user.empresaId} userId={user.id} owner={user.role === 'owner'} initialData={data}
      initialList={typeof list === 'string' ? list : null} merchants={merchants} products={products} />
  </main></>;
}
