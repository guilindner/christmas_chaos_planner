// Adapter that wraps Cloudflare Durable Object SQLite storage (`ctx.storage`)
// to expose the synchronous `node:sqlite` DatabaseSync subset used by server/*.js.

export function createDoSqliteAdapter(storage) {
  const sqlApi = storage.sql;

  return {
    exec(sql) {
      sqlApi.exec(sql);
    },

    prepare(sql) {
      return {
        get(...params) {
          const cursor = sqlApi.exec(sql, ...params);
          const rows = cursor.toArray();
          return rows.length > 0 ? rows[0] : undefined;
        },
        all(...params) {
          const cursor = sqlApi.exec(sql, ...params);
          return cursor.toArray();
        },
        run(...params) {
          const cursor = sqlApi.exec(sql, ...params);
          return { changes: cursor.rowsWritten ?? 0 };
        },
      };
    },

    transactionSync(fn) {
      if (typeof storage.transactionSync === 'function') {
        return storage.transactionSync(fn);
      }
      return fn();
    },
  };
}
