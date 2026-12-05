import { serve } from "@hono/node-server";
import app from "./app";
import { migrate } from "./db/migrate";
import { syncToHead } from "./indexer/sync";

await migrate();
const port = Number(process.env.PORT ?? 8787);
serve({ fetch: app.fetch, port }, () => console.log(`api on http://localhost:${port}/api`));

// Long-running mode: also poll the chain in the background.
setInterval(() => void syncToHead(10, false).catch((e) => console.error("[indexer]", e.message)), 3000);
