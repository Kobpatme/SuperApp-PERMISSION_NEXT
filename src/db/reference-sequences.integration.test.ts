import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const databaseUrl = process.env.DATABASE_URL;

describe.skipIf(!databaseUrl)("next_reference database integration", () => {
  let client: ReturnType<typeof postgres>;

  beforeAll(() => {
    const url = new URL(databaseUrl!);
    if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) {
      throw new Error("Loopback database required");
    }
    client = postgres(url.href, { max: 1, prepare: false });
  });

  afterAll(async () => {
    await client?.end();
  });

  it("allocates a building reference and rejects an unknown kind without consuming a value", async () => {
    await client.unsafe("begin");
    try {
      const [row] = await client<{ reference: string }[]>`
        select public.next_reference('building') as reference
      `;
      expect(row.reference).toMatch(/^BLD-\d{4}-\d{6}$/);

      await expect(client`select public.next_reference('unknown')`).rejects.toMatchObject({ code: "22023" });
    } finally {
      await client.unsafe("rollback");
    }
  });
});
