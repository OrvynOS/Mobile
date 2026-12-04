/**
 * Calls on BNB Chain sent by the person's embedded wallet (Privy's EIP-1193 provider). The Orvyn
 * API builds every call (payments, escrow actions); the wallet only signs and sends them, in
 * order, each confirmed before the next (so an approval lands before the call that uses it).
 */
export interface UnsignedCall {
  to: string;
  data: string;
  /** Wei, decimal string. */
  value: string;
}

/** An EIP-1193 provider (what Privy's embedded wallet exposes). */
export interface Eip1193 {
  request(args: { method: string; params?: unknown[] }): Promise<unknown>;
}

const BSC_CHAIN_ID = "0x38";

export function walletError(error: unknown): Error {
  const message = error instanceof Error ? error.message : String(error);
  if (/insufficient funds|exceeds balance/i.test(message)) return new Error("Your wallet doesn't have enough BNB for this (it also pays network fees).");
  if (/reject|cancel|denied/i.test(message)) return new Error("Cancelled.");
  return error instanceof Error ? error : new Error(message);
}

async function waitForReceipt(provider: Eip1193, hash: string, timeoutMs = 120_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const receipt = (await provider.request({ method: "eth_getTransactionReceipt", params: [hash] }).catch(() => null)) as { status?: string } | null;
    if (receipt?.status) {
      if (receipt.status !== "0x1") throw new Error(`The transaction failed on chain (${hash}).`);
      return;
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error(`Still waiting for ${hash} to confirm.`);
}

/** Send calls in order from `from`, each confirmed by the person. Resolves to their hashes.
 * On BNB Chain unless another chain is named (Ethereum 1, Base 8453: money only). */
export async function sendCalls(provider: Eip1193, from: string, calls: UnsignedCall[], chainId?: number) {
  const chain = chainId ? `0x${chainId.toString(16)}` : BSC_CHAIN_ID;
  await provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: chain }] }).catch(() => undefined);
  const hashes: string[] = [];
  for (const call of calls) {
    try {
      const hash = (await provider.request({
        method: "eth_sendTransaction",
        params: [
          {
            from,
            to: call.to,
            ...(call.data && call.data !== "0x" ? { data: call.data } : {}),
            value: `0x${BigInt(call.value || "0").toString(16)}`,
            chainId: chain,
          },
        ],
      })) as string;
      await waitForReceipt(provider, hash);
      hashes.push(hash);
    } catch (error) {
      throw walletError(error);
    }
  }
  return hashes;
}

/** EIP-712 typed data, as Orvyn's API returns it (without the domain's own type). */
export interface TypedData {
  domain: { name?: string; version?: string; chainId?: number | string; verifyingContract?: string };
  types: Record<string, { name: string; type: string }[]>;
  primaryType: string;
  message: Record<string, unknown>;
}

/** Sign typed data (EIP-712) from `from`, on the chain its domain names (an Aster approval or withdrawal). */
export async function signTyped(provider: Eip1193, from: string, typed: TypedData) {
  const d = typed.domain;
  const domainType = [
    d.name !== undefined && { name: "name", type: "string" },
    d.version !== undefined && { name: "version", type: "string" },
    d.chainId !== undefined && { name: "chainId", type: "uint256" },
    d.verifyingContract !== undefined && { name: "verifyingContract", type: "address" },
  ].filter(Boolean);
  if (d.chainId !== undefined) await provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: `0x${Number(d.chainId).toString(16)}` }] }).catch(() => undefined);
  try {
    return (await provider.request({ method: "eth_signTypedData_v4", params: [from, JSON.stringify({ ...typed, types: { EIP712Domain: domainType, ...typed.types } })] })) as string;
  } catch (error) {
    throw walletError(error);
  }
}
