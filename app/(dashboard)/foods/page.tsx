import {getServerSession} from 'next-auth/next';
import {redirect} from 'next/navigation';
import {authOptions} from '@/lib/auth-options';
import {isAiEnabled} from '@/lib/ai';
import {listSavedFood} from '@/lib/data/saved-items';
import {FoodsManager} from '@/components/foods-manager';

export default async function FoodsPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect('/login');

  const foods = await listSavedFood(session.user.id);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="hidden text-3xl font-bold md:block">Foods</h1>
        <p className="text-muted-foreground">
          The foods you eat often, ready to log by weight or serve
        </p>
      </div>

      <FoodsManager initialFoods={foods} aiEnabled={isAiEnabled()} />
    </div>
  );
}
