import {NextResponse} from 'next/server';
import {bearerToken, hashApiToken, permissionsOf} from '@/lib/api-tokens';
import {findApiTokenByHash} from '@/lib/data/api-tokens';
import {findUserById} from '@/lib/data/users';
import {ERROR, handleMcpBody, rpcError} from '@/lib/mcp/protocol';
import {createMcpServer} from '@/lib/mcp/server';
import {mcpRateLimit, rateLimitByKey} from '@/lib/rate-limit';
import {DEFAULT_TIMEZONE} from '@/lib/timezone';

// MCP over Streamable HTTP, stateless: every POST carries its own bearer
// token and gets a JSON reply. GET (a server-sent event stream) and DELETE
// (ending a session) aren't offered, so Next answers them with 405.

function unauthorized() {
  return NextResponse.json(
    {error: 'Unauthorized'},
    {status: 401, headers: {'WWW-Authenticate': 'Bearer realm="ClearCalorie"'}},
  );
}

/** Browsers send Origin; MCP clients don't. Only this app's own pages may. */
function isAllowedOrigin(request: Request) {
  const origin = request.headers.get('origin');
  if (!origin) return true;
  const allowed = [new URL(request.url).origin];
  if (process.env.NEXTAUTH_URL) allowed.push(new URL(process.env.NEXTAUTH_URL).origin);
  return allowed.includes(origin);
}

export async function POST(request: Request) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json({error: 'Forbidden'}, {status: 403});
  }

  const token = bearerToken(request.headers.get('authorization'));
  const apiToken = token && (await findApiTokenByHash(hashApiToken(token)));
  const user = apiToken && (await findUserById(apiToken.userId));
  if (!user) return unauthorized();

  const rateLimit = await rateLimitByKey(`user:${user.id}`, mcpRateLimit);
  if (!rateLimit.success) {
    return NextResponse.json(
      {error: 'Too many requests. Please try again later.'},
      {status: 429, headers: rateLimit.headers},
    );
  }

  const body = await request.json().catch(() => undefined);
  if (body === undefined) {
    return NextResponse.json(rpcError(null, ERROR.parse, 'Parse error'), {status: 400});
  }

  const server = createMcpServer(
    user.id,
    user.timeZone ?? DEFAULT_TIMEZONE,
    permissionsOf(apiToken),
  );
  const response = await handleMcpBody(body, server);
  return response ? NextResponse.json(response) : new Response(null, {status: 202});
}
