import { z } from "zod";
import { poStatusKeys, poDeliveryStates } from "@/lib/status-vocabulary";

/**
 * Base64url-encoded cursor for PO line pagination.
 * Uses (poNumber, id) as the stable sort key to match the DB ordering.
 * Encoding: base64url(JSON.stringify({ poNumber: string; id: string }))
 */
export type PoLineCursor = { poNumber: string; id: string };

export function encodePoLineCursor(value: PoLineCursor): string {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
}

export function decodePoLineCursor(value: string): PoLineCursor | null {
  if (!value) return null;
  try {
    const parsed = z.object({ poNumber: z.string().max(200), id: z.string().uuid() }).parse(
      JSON.parse(Buffer.from(value, "base64url").toString("utf8"))
    );
    return parsed;
  } catch {
    return null;
  }
}

/** Query schema with cursor support for backward-compatible paging */
export const poListQueryWithCursorSchema = z.object({
  q: z.string().trim().max(120).default(""),
  unit: z.union([z.enum(["M", "PC", "SET", "EA"]), z.literal("")]).default(""),
  status: z.union([z.enum(poStatusKeys), z.literal("")]).default(""),
  delivery: z.union([z.enum(poDeliveryStates), z.literal("")]).default(""),
  order: z.string().trim().max(60).default(""),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  after: z.string().regex(/^[A-Za-z0-9_-]+$/).max(500).default(""),
  before: z.string().regex(/^[A-Za-z0-9_-]+$/).max(500).default(""),
});
export type PoListQueryWithCursor = z.infer<typeof poListQueryWithCursorSchema>;
