import { migrate } from "../db/migrate";
import { sql } from "../db/client";
import { syncToHead } from "../indexer/sync";

await migrate();
console.log("applied events:", await syncToHead(1000));
await sql.end();
