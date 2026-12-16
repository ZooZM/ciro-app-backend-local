import { ClientSession, Connection } from 'mongoose';

/**
 * Runs `fn` in one MongoDB transaction (needs a replica set). `fn` must write
 * only through `session` and have no side effects: `withTransaction` retries
 * it on transient errors.
 */
export async function runInTransaction<T>(
  connection: Connection,
  fn: (session: ClientSession) => Promise<T>,
): Promise<T> {
  const session = await connection.startSession();
  try {
    let result!: T;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}
