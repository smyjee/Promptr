import type { Bucket } from "./schema";

/** The only way a count enters analytics: as one of four coarse buckets. */
export function toBucket(n: number): Bucket {
  if (!Number.isFinite(n) || n <= 0) return "0";
  if (n <= 2) return "1-2";
  if (n <= 5) return "3-5";
  return "6+";
}
