import { spawn, type ChildProcess } from "node:child_process";
import { homedir } from "node:os";
import postgres from "postgres";
import { createPublicClient, createWalletClient, http } from "viem";
import { foundry } from "viem/chains";
import { mnemonicToAccount } from "viem/accounts";
import {
  fundMeUpAbi,
  fundMeUpBytecode,
  studentIdentityAbi,
  studentIdentityBytecode,
  getDeployment,
} from "@fundmeup/shared";

/**
 * Real infrastructure, no mocks: a fresh anvil chain with the contracts deployed at
 * their deterministic addresses, and a fresh Postgres database.
 */
let anvil: ChildProcess;

export async function setup() {
  const dbUrl = process.env.TEST_DATABASE_URL ?? "postgres://postgres@127.0.0.1:54329/fundmeup_test";
  const admin = postgres(dbUrl.replace(/\/[^/]+$/, "/postgres"), { onnotice: () => {} });
  const name = new URL(dbUrl).pathname.slice(1);
  await admin.unsafe(`drop database if exists ${name} with (force)`);
  await admin.unsafe(`create database ${name}`);
  await admin.end();

  const bin = process.env.ANVIL_BIN ?? `${homedir()}/.foundry/bin/anvil`;
  anvil = spawn(bin, ["--port", "8555", "--silent"], { stdio: "ignore" });
  const transport = http("http://127.0.0.1:8555");
  const pub = createPublicClient({ chain: foundry, transport });
  for (let i = 0; i < 100; i++) {
    try {
      await pub.getBlockNumber();
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 100));
    }
  }

  const deployer = mnemonicToAccount("test test test test test test test test test test test junk");
  const wallet = createWalletClient({ account: deployer, chain: foundry, transport });
  const idHash = await wallet.deployContract({ abi: studentIdentityAbi, bytecode: studentIdentityBytecode, args: [deployer.address] });
  const idAddr = (await pub.waitForTransactionReceipt({ hash: idHash })).contractAddress!;
  const fmuHash = await wallet.deployContract({ abi: fundMeUpAbi, bytecode: fundMeUpBytecode, args: [deployer.address, idAddr] });
  const fmuAddr = (await pub.waitForTransactionReceipt({ hash: fmuHash })).contractAddress!;

  const expected = getDeployment(foundry.id);
  if (idAddr.toLowerCase() !== expected.identity.toLowerCase() || fmuAddr.toLowerCase() !== expected.fundMeUp.toLowerCase()) {
    throw new Error(`unexpected deploy addresses ${idAddr} ${fmuAddr}`);
  }
}

export async function teardown() {
  anvil?.kill();
}
