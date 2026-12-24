import {db} from '@/lib/db';
import type {TokenPermission} from '@/lib/api-tokens';
import {toPlain, toPlainAll} from './plain';
import type {ApiToken} from './types';

/** How stale lastUsedAt may get before a request updates it. */
const LAST_USED_RESOLUTION_MS = 60_000;

export async function createApiToken(
  data: Pick<ApiToken, 'userId' | 'name' | 'tokenHash' | 'prefix' | TokenPermission>,
): Promise<ApiToken> {
  const {ApiToken} = await db();
  const doc = await ApiToken.create(data);
  return toPlain(ApiToken, doc.toObject());
}

/** Oldest first. */
export async function listApiTokens(userId: string): Promise<ApiToken[]> {
  const {ApiToken} = await db();
  const docs = await ApiToken.find({userId}).sort({createdAt: 1}).lean();
  return toPlainAll(ApiToken, docs);
}

export async function countApiTokens(userId: string): Promise<number> {
  const {ApiToken} = await db();
  return ApiToken.countDocuments({userId});
}

/** False when the user has no such token. */
export async function deleteApiToken(userId: string, id: string): Promise<boolean> {
  const {ApiToken} = await db();
  const {deletedCount} = await ApiToken.deleteOne({_id: id, userId});
  return deletedCount > 0;
}

/** The token with this hash, marking it used. */
export async function findApiTokenByHash(tokenHash: string): Promise<ApiToken | null> {
  const {ApiToken} = await db();
  const doc = await ApiToken.findOne({tokenHash}).lean();
  if (!doc) return null;
  const now = new Date();
  if (!doc.lastUsedAt || now.getTime() - doc.lastUsedAt.getTime() > LAST_USED_RESOLUTION_MS) {
    await ApiToken.updateOne({_id: doc._id}, {$set: {lastUsedAt: now}});
  }
  return toPlain(ApiToken, doc);
}
