import mongoose, { type ClientSession } from "mongoose";

export function isDuplicateKeyError(err: unknown): boolean {
  return !!err && typeof err === "object" && "code" in err && err.code === 11000;
}

// A standalone MongoDB (local dev) has no transactions; Atlas and any replica set do.
// The driver reports it in several shapes (code 20 "IllegalOperation", sometimes wrapped as
// "does not support retryable writes"), so all of them are recognised.
function isTransactionUnsupported(err: unknown): boolean {
  const e = err as { code?: number; message?: string; originalError?: { code?: number } } | null;
  if (!e) return false;
  return (
    e.code === 20 ||
    e.originalError?.code === 20 ||
    /Transaction numbers are only allowed|replica set member or mongos|does not support retryable writes/i.test(e.message ?? "")
  );
}

// Runs multi-collection writes all-or-nothing when the database supports transactions, so a
// failure half-way through a cascade delete can't leave orphans. Operations inside `work`
// must run one after another (a session can't be used in parallel) and pass `{ session }`.
export async function runAtomic(work: (session: ClientSession | undefined) => Promise<void>): Promise<void> {
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(() => work(session));
  } catch (err) {
    if (!isTransactionUnsupported(err)) throw err;
    // The very first write failed with "unsupported", so nothing ran yet: run it plainly.
    await work(undefined);
  } finally {
    await session.endSession();
  }
}

const LOGICAL = new Set(["$or", "$and", "$nor"]);

function isOperatorObject(value: unknown): value is Record<string, unknown> {
  return (
    !!value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    !(value instanceof Date) &&
    !(value instanceof mongoose.Types.ObjectId) &&
    Object.keys(value).some((k) => k.startsWith("$"))
  );
}

// The connection runs with `sanitizeFilter`, which turns any `{ $op: … }` value into a literal
// `$eq` match (so an injected operator can't widen a query). Mongoose checks the "trusted" mark
// on each field's value — not on the whole filter — so filters built by the server must mark
// every operator value. This does that, for both shapes:
//   trustedFilter({ $in: ids })                         -> the operator object itself
//   trustedFilter({ createdAt: { $lt: d }, $or: [...] }) -> each operator value, recursively in $or/$and
export function trustedFilter<T extends object>(filter: T): T {
  // A bare operator object ({ $in: … }) has only $-keys, none of them $or/$and/$nor.
  const keys = Object.keys(filter);
  if (keys.length > 0 && keys.every((k) => k.startsWith("$") && !LOGICAL.has(k))) {
    return mongoose.trusted(filter) as T;
  }
  for (const [key, value] of Object.entries(filter)) {
    if (LOGICAL.has(key) && Array.isArray(value)) {
      for (const sub of value) if (sub && typeof sub === "object") trustedFilter(sub as object);
    } else if (isOperatorObject(value)) {
      mongoose.trusted(value);
    }
  }
  return filter;
}
