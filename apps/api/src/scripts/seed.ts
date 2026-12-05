import { sql } from "../db/client";
import { seedDemo } from "../lib/seed";

// CLI: npm run seed -w @fundmeup/api [-- --force]
await seedDemo({ force: process.argv.includes("--force") });
await sql.end();
