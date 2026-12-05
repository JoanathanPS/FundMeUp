import type { Context, MiddlewareHandler } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { SignJWT, jwtVerify } from "jose";
import { generateSiweNonce, parseSiweMessage, verifySiweMessage } from "viem/siwe";
import type { Address } from "viem";
import { sql } from "../db/client";
import { env } from "../env";
import { publicClient, contracts } from "./chain";
import { HttpError } from "./storage";

const COOKIE = "fmu_session";
const key = new TextEncoder().encode(env.SESSION_SECRET);

export async function issueNonce() {
  const nonce = generateSiweNonce();
  await sql`delete from siwe_nonces where expires_at < now()`;
  await sql`insert into siwe_nonces (nonce, expires_at) values (${nonce}, now() + interval '10 minutes')`;
  return nonce;
}

/**
 * Sign-In with Ethereum (EIP-4361). Verifies the signature with viem, which also
 * handles smart-contract wallets (ERC-1271 / ERC-6492). Nonces are single-use.
 */
export async function verifySignIn(c: Context, message: string, signature: `0x${string}`) {
  const parsed = parseSiweMessage(message);
  if (!parsed.nonce || !parsed.address) throw new HttpError(400, "Malformed SIWE message");
  const used = await sql`delete from siwe_nonces where nonce = ${parsed.nonce} and expires_at > now() returning 1`;
  if (!used.length) throw new HttpError(401, "Nonce expired or already used");

  const host = new URL(c.req.url).host;
  const ok = await verifySiweMessage(publicClient, {
    message,
    signature,
    domain: parsed.domain === host ? host : undefined,
  });
  if (!ok || parsed.chainId !== env.CHAIN_ID) throw new HttpError(401, "Invalid signature");

  const address = parsed.address.toLowerCase() as Address;
  const token = await new SignJWT({ sub: address })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(key);
  setCookie(c, COOKIE, token, {
    httpOnly: true,
    sameSite: "Lax",
    secure: env.NODE_ENV === "production",
    path: "/",
    maxAge: 7 * 24 * 3600,
  });
  return address;
}

export const signOut = (c: Context) => deleteCookie(c, COOKIE, { path: "/" });

export async function sessionAddress(c: Context): Promise<Address | null> {
  const token = getCookie(c, COOKIE);
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key);
    return (payload.sub as Address) ?? null;
  } catch {
    return null;
  }
}

/** Roles come from the chain, not the DB: whatever the contract says is the truth. */
export async function rolesOf(address: Address) {
  const [isVerifier, isStudent] = await Promise.all([
    publicClient.readContract({
      ...contracts.fundMeUp,
      functionName: "hasRole",
      args: [await verifierRole(), address],
    }),
    publicClient.readContract({ ...contracts.identity, functionName: "isVerified", args: [address] }),
  ]);
  return { isVerifier, isStudent };
}

let roleCache: `0x${string}` | null = null;
async function verifierRole() {
  roleCache ??= await publicClient.readContract({ ...contracts.fundMeUp, functionName: "VERIFIER_ROLE" });
  return roleCache;
}

export const requireAuth: MiddlewareHandler<{ Variables: { address: Address } }> = async (c, next) => {
  const address = await sessionAddress(c);
  if (!address) throw new HttpError(401, "Sign in with your wallet first");
  c.set("address", address);
  await next();
};

export const requireVerifier: MiddlewareHandler<{ Variables: { address: Address } }> = async (c, next) => {
  const { isVerifier } = await rolesOf(c.get("address"));
  if (!isVerifier) throw new HttpError(403, "Verifier role required");
  await next();
};
