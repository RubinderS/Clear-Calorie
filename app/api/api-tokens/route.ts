import {NextResponse} from 'next/server';
import {getServerSession} from 'next-auth/next';
import {authOptions} from '@/lib/auth-options';
import {
  MAX_API_TOKENS,
  generateApiToken,
  hashApiToken,
  newApiTokenSchema,
  tokenDisplayPrefix,
} from '@/lib/api-tokens';
import {countApiTokens, createApiToken, deleteApiToken} from '@/lib/data/api-tokens';

/** Creates a token for the MCP endpoint. The token is in this reply only. */
export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({error: 'Unauthorized'}, {status: 401});
  }
  const userId = session.user.id;

  const parsed = newApiTokenSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({error: 'Invalid input'}, {status: 400});
  }

  if ((await countApiTokens(userId)) >= MAX_API_TOKENS) {
    return NextResponse.json(
      {error: `You can have up to ${MAX_API_TOKENS} tokens. Revoke one first.`},
      {status: 409},
    );
  }

  const {name, ...permissions} = parsed.data;
  const token = generateApiToken();
  const created = await createApiToken({
    userId,
    name,
    tokenHash: hashApiToken(token),
    prefix: tokenDisplayPrefix(token),
    ...permissions,
  });

  return NextResponse.json(
    {id: created.id, name: created.name, prefix: created.prefix, token},
    {status: 201},
  );
}

export async function DELETE(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({error: 'Unauthorized'}, {status: 401});
  }

  const id = new URL(request.url).searchParams.get('id');
  if (!id) {
    return NextResponse.json({error: 'Token ID is required'}, {status: 400});
  }

  if (!(await deleteApiToken(session.user.id, id))) {
    return NextResponse.json({error: 'Token not found'}, {status: 404});
  }

  return new NextResponse(null, {status: 204});
}
