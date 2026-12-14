/** Apply db/schema.sql (idempotent). The app also does this automatically on first query. */
import { getDb, usingEmbeddedDb } from "../src/lib/db";

getDb()
  .then(() => {
    console.log(`Schema applied (${usingEmbeddedDb() ? "embedded PGlite in .data/pglite" : "DATABASE_URL"}).`);
    process.exit(0);
  })
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
