import {createHash, randomBytes} from 'node:crypto';
import {z} from 'zod';

/** Every token starts with this, so a leaked one is easy to recognise. */
export const TOKEN_PREFIX = 'cc_';

/** Most tokens one user can hold. */
export const MAX_API_TOKENS = 10;

/** Characters of the token kept to tell tokens apart, prefix included. */
const DISPLAY_CHARS = TOKEN_PREFIX.length + 6;

/** What a token may do besides reading; each is off unless the user ticks it. */
export const TOKEN_PERMISSIONS = ['canAddFoods', 'canLogFood', 'canEditPlan'] as const;
export type TokenPermission = (typeof TOKEN_PERMISSIONS)[number];
export type TokenPermissions = Record<TokenPermission, boolean>;

/** A stored token's permissions; one from before a permission existed lacks it. */
export function permissionsOf(
  token: Record<TokenPermission, boolean | null>,
): TokenPermissions {
  return {
    canAddFoods: token.canAddFoods === true,
    canLogFood: token.canLogFood === true,
    canEditPlan: token.canEditPlan === true,
  };
}

export const newApiTokenSchema = z.object({
  name: z.string().trim().min(1).max(50),
  canAddFoods: z.boolean().default(false),
  canLogFood: z.boolean().default(false),
  canEditPlan: z.boolean().default(false),
});

/** A new random token: 32 bytes, URL-safe. Shown to the user once. */
export function generateApiToken(): string {
  return TOKEN_PREFIX + randomBytes(32).toString('base64url');
}

/**
 * What is stored instead of the token. The token is random, not a password,
 * so a fast hash is enough to keep a database leak from exposing it.
 */
export function hashApiToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** The start of a token, shown in the token list. */
export function tokenDisplayPrefix(token: string): string {
  return token.slice(0, DISPLAY_CHARS);
}

/** The token in an `Authorization: Bearer …` header, or null. */
export function bearerToken(header: string | null): string | null {
  const match = /^Bearer\s+(\S+)\s*$/i.exec(header ?? '');
  const token = match?.[1];
  return token?.startsWith(TOKEN_PREFIX) ? token : null;
}
