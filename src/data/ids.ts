import { CryptoDigestAlgorithm, digestStringAsync } from 'expo-crypto';

/** Stable UUID-shaped id derived from a string, for imported rows that have no UUID of their own. */
export async function stableId(key: string): Promise<string> {
  const h = await digestStringAsync(CryptoDigestAlgorithm.SHA256, key);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
