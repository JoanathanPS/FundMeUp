import { sql } from "../db/client";
import { env } from "../env";
import { cidV1Raw, toUri } from "./cid";

export const MAX_UPLOAD = 4 * 1024 * 1024; // Vercel function body limit is 4.5MB
export const ALLOWED_MIME = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
  "application/json",
  "text/plain",
]);

export async function putBlob(bytes: Uint8Array, mime: string, uploader?: string) {
  if (bytes.byteLength > MAX_UPLOAD) throw new HttpError(413, "File is larger than 4 MB");
  if (!ALLOWED_MIME.has(mime)) throw new HttpError(415, `Unsupported file type ${mime}`);
  const cid = cidV1Raw(bytes);
  const [row] = await sql<{ inserted: boolean }[]>`
    insert into blobs (cid, mime, size, bytes, uploader)
    values (${cid}, ${mime}, ${bytes.byteLength}, ${Buffer.from(bytes)}, ${uploader ?? null})
    on conflict (cid) do update set cid = excluded.cid
    returning (xmax = 0) as inserted`;
  if (env.PINATA_JWT && row?.inserted) void pin(cid, bytes, mime);
  return { cid, uri: toUri(cid), isNew: !!row?.inserted };
}

export async function getBlob(cid: string) {
  const [row] = await sql<{ mime: string; bytes: Buffer }[]>`
    select mime, bytes from blobs where cid = ${cid}`;
  return row ?? null;
}

/** Best effort; the local CID is authoritative either way. */
async function pin(cid: string, bytes: Uint8Array, mime: string) {
  try {
    const form = new FormData();
    form.append("file", new Blob([Buffer.from(bytes)], { type: mime }), cid);
    form.append("network", "public");
    const res = await fetch("https://uploads.pinata.cloud/v3/files", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.PINATA_JWT}` },
      body: form,
    });
    if (res.ok) await sql`update blobs set pinned = true where cid = ${cid}`;
  } catch {
    /* pinning is optional */
  }
}

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
