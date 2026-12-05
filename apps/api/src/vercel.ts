// Vercel entry: the same Hono app, exposed as a Node (req, res) listener.
// Bundled into .vercel/output by scripts/build-vercel.mjs.
import { getRequestListener } from "@hono/node-server";
import app from "./app";

export default getRequestListener(app.fetch);
