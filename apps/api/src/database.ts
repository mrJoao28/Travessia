import { Prisma, PrismaClient } from '@prisma/client';
export const db = new PrismaClient({ log: [] });
export type Tx = Prisma.TransactionClient;

// PostgreSQL serialization/deadlock retries only; never wraps an external provider call.
export async function serial<T>(client: PrismaClient, operation: (tx: Tx) => Promise<T>): Promise<T> {
  // A serializable transaction avoids races in operations like submitting or
  // reserving a generation. Only serialization conflicts are retried; other
  // failures are returned to the caller without hiding the cause.
  for (let attempt = 0; ; attempt++) {
    try { return await client.$transaction(operation, { isolationLevel: 'Serializable', timeout: 10000 }); }
    catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2034' || attempt >= 3) throw error;
    }
  }
}
