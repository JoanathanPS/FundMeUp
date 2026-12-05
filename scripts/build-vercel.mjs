// Builds the whole site in Vercel's Build Output API v3 format:
//   .vercel/output/static            the Vite web app
//   .vercel/output/functions/api.func  the Hono API bundled into one ESM file
// Doing the bundling here (instead of letting Vercel compile apps/api) keeps the
// workspace TypeScript imports and the function's contents fully under our control.
import { execSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { build } from "esbuild";

const out = ".vercel/output";
rmSync(out, { recursive: true, force: true });

execSync("npm run build -w @fundmeup/web", { stdio: "inherit" });
cpSync("apps/web/dist", `${out}/static`, { recursive: true });

const fn = `${out}/functions/api.func`;
mkdirSync(fn, { recursive: true });
await build({
  entryPoints: ["apps/api/src/vercel.ts"],
  outfile: `${fn}/index.mjs`,
  bundle: true,
  platform: "node",
  target: "node22",
  format: "esm",
  minify: true,
  legalComments: "none",
  define: { __SCHEMA_SQL__: JSON.stringify(readFileSync("apps/api/src/db/schema.sql", "utf8")) },
  // Some CommonJS deps call require(); give the ESM bundle one.
  banner: { js: "import{createRequire as __cr}from'node:module';const require=__cr(import.meta.url);" },
  logLevel: "info",
});
writeFileSync(`${fn}/package.json`, JSON.stringify({ type: "module" }));
writeFileSync(
  `${fn}/.vc-config.json`,
  JSON.stringify({ runtime: "nodejs22.x", handler: "index.mjs", launcherType: "Nodejs", shouldAddHelpers: false, maxDuration: 300 }, null, 2),
);

writeFileSync(
  `${out}/config.json`,
  JSON.stringify(
    {
      version: 3,
      routes: [
        { src: "^/assets/(.*)$", headers: { "cache-control": "public, max-age=31536000, immutable" }, continue: true },
        { handle: "filesystem" },
        { src: "^/api(?:/.*)?$", dest: "/api" },
        { src: "^/(.*)$", dest: "/index.html" },
      ],
      crons: [{ path: "/api/cron/sync", schedule: "17 3 * * *" }],
    },
    null,
    2,
  ),
);
console.log("Build output written to", out);
