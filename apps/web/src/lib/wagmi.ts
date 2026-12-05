import { createConfig, http } from "wagmi";
import { baseSepolia, foundry } from "wagmi/chains";
import { injected } from "wagmi/connectors";

export const CHAIN_ID = Number(import.meta.env.VITE_CHAIN_ID ?? 31337);
export const activeChain = CHAIN_ID === baseSepolia.id ? baseSepolia : foundry;

export const wagmiConfig = createConfig({
  chains: [activeChain],
  connectors: [injected()],
  transports: {
    [baseSepolia.id]: http(),
    [foundry.id]: http("http://127.0.0.1:8545"),
  } as Record<number, ReturnType<typeof http>>,
});
