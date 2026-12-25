import { describe, it, expect } from "vitest";
import { testDatabase } from "./db";

describe("migraciones", () => {
  it("se aplican y siembran el catálogo", async () => {
    const db = await testDatabase();
    const r = await db.asSystem((sql) => sql.query<{ n: number }>("select count(*)::int as n from public.recipes where is_curated"));
    expect(r.rows[0]!.n).toBe(16);
    const a = await db.asSystem((sql) => sql.query<{ n: number }>("select count(*)::int as n from public.allergens"));
    expect(a.rows[0]!.n).toBe(14);
    const ri = await db.asSystem((sql) => sql.query<{ n: number }>("select count(*)::int as n from public.recipe_ingredients"));
    expect(ri.rows[0]!.n).toBeGreaterThan(70);
    await db.close();
  });
});
