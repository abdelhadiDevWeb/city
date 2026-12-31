import { env } from "../config/env";
import { AccesRevoque } from "../models/AccesRevoque";

// An access key lives a few minutes on its own. When an account is deleted, or its password is
// changed or reset, the keys already handed out must stop at once, so the moment is kept here
// until the last of them has expired. Kept in memory because it is asked on every request, and
// in the database so that a restart does not bring old keys back.
const revoques = new Map<string, number>();
const ecouteurs: ((accountId: string) => void)[] = [];

const dureeMs = () => env.jwt.accessTtlSeconds * 1000;

export function estRevoque(accountId: string, emisLe: number): boolean {
  const le = revoques.get(accountId);
  return le !== undefined && emisLe <= le;
}

// The live connections of the account are closed by the socket server, which listens here.
export function quandRevoque(fn: (accountId: string) => void): void {
  ecouteurs.push(fn);
}

export async function revoquerAcces(accountIds: string[]): Promise<void> {
  if (accountIds.length === 0) return;
  const le = Date.now();
  for (const [id, quand] of revoques) if (le - quand > dureeMs()) revoques.delete(id);
  for (const id of accountIds) {
    revoques.set(id, le);
    for (const fn of ecouteurs) fn(id);
  }
  const expireLe = new Date(le + dureeMs());
  await AccesRevoque.bulkWrite(
    accountIds.map((id) => ({ updateOne: { filter: { _id: id }, update: { $set: { le: new Date(le), expireLe } }, upsert: true } })),
  );
}

export async function chargerRevocations(): Promise<void> {
  for (const r of await AccesRevoque.find()) revoques.set(r._id, r.le.getTime());
}
