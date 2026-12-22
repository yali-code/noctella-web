// Disposable SQLite multi-process test only. Receives a synthetic file path from its parent.
const Database = require('better-sqlite3');
const { drizzle } = require('drizzle-orm/better-sqlite3');
const schema = require('../../src/db/schema.sqlite.ts');
const { allocateCategorySkuInTransaction } = require('../../src/repositories/product-write/categorySku.ts');
const sqlite = new Database(process.argv[2]);
sqlite.pragma('busy_timeout = 10000');
const db = drizzle(sqlite, { schema });
process.send({ ready: true });
process.once('message', () => {
  try {
    const sku = db.transaction(tx => {
      const sku = allocateCategorySkuInTransaction(tx, schema, 'synchronous', 'dig');
      tx.insert(schema.products).values({ id: sku, sku, title: sku, slug: sku, categoryId: 'dig', type: 'unique_item', status: 'draft', stockQuantity: 1 }).run();
      return sku;
    }, { behavior: 'immediate' });
    process.send({ sku });
  } catch (error) { process.send({ error: String(error) }); process.exitCode = 1; }
  finally { sqlite.close(); process.disconnect(); }
});
