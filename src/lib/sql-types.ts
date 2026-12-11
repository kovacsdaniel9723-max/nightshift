export type Sql = <T = Record<string, unknown>>(text: string, params?: unknown[]) => Promise<T[]>;

export type Db = {
  sql: Sql;
  transaction: <T>(fn: (sql: Sql) => Promise<T>) => Promise<T>;
};
