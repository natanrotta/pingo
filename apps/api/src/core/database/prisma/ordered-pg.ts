import { PrismaPg } from "@prisma/adapter-pg";

// Prisma may fan out relation queries inside a transaction. Each transaction
// owns one pg connection, which accepts one command at a time.
export class OrderedPg extends PrismaPg {
  override async connect(): ReturnType<PrismaPg["connect"]> {
    const adapter = await super.connect();
    const start = adapter.startTransaction.bind(adapter);
    adapter.startTransaction = async (isolation) => {
      const tx = await start(isolation);
      let ready = Promise.resolve();
      const enqueue = <T>(command: () => Promise<T>) => {
        const result = ready.then(command);
        ready = result.then(
          () => undefined,
          () => undefined,
        );
        return result;
      };
      const query = tx.queryRaw.bind(tx);
      const execute = tx.executeRaw.bind(tx);
      const commit = tx.commit.bind(tx);
      const rollback = tx.rollback.bind(tx);
      tx.queryRaw = (sql) => enqueue(() => query(sql));
      tx.executeRaw = (sql) => enqueue(() => execute(sql));
      tx.commit = () => enqueue(commit);
      tx.rollback = () => enqueue(rollback);
      return tx;
    };
    return adapter;
  }
}
