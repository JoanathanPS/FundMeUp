import { baseSepolia, foundry } from "viem/chains";
import type { Address, Chain } from "viem";

export type Deployment = {
  chain: Chain;
  fundMeUp: Address;
  identity: Address;
  startBlock: bigint;
  explorer?: string;
};

/** Filled in by the deploy step. Local anvil addresses are deterministic. */
export const deployments: Record<number, Deployment> = {
  [foundry.id]: {
    chain: foundry,
    identity: "0x5FbDB2315678afecb367f032d93F642f64180aa3",
    fundMeUp: "0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512",
    startBlock: 0n,
  },
  [baseSepolia.id]: {
    chain: baseSepolia,
    identity: "0xd5a12f4670c7D7817fA0505200A396b2a0BB3870",
    fundMeUp: "0xcAa57442E2281bcfcc59b22FD00EF2e977346260",
    startBlock: 67774019n,
    explorer: "https://sepolia.basescan.org",
  },
};

export const getDeployment = (chainId: number): Deployment => {
  const d = deployments[chainId];
  if (!d) throw new Error(`No FundMeUp deployment for chain ${chainId}`);
  return d;
};
