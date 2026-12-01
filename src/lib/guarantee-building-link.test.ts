import { beforeEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const state = vi.hoisted(() => ({ allowed: true, team: "team-a", select: vi.fn() }));
vi.mock("@/lib/access", () => ({ getAccessContext: async () => ({ allowed: state.allowed, subject: { userId: "owner", teamIds: ["team-a"], grants: [{ permission: "building.record.read", scope: "TEAM" }] } }) }));
vi.mock("@/db", () => ({ getDb: () => ({ select: state.select }) }));
import { readGuaranteeBuildingLink, resolveGuaranteeBuildingLink } from "./guarantee-building-link";
const id = "00000000-0000-4000-8000-000000000001";
beforeEach(() => {
  vi.stubEnv("DATABASE_URL", "fixture"); state.allowed = true; state.team = "team-a"; state.select.mockReset();
  const query = { from: () => query, where: () => query, limit: async () => [{ id, code: "A", nameTh: "อาคารทดสอบ", ownerTeamId: state.team }] };
  state.select.mockReturnValue(query);
});
it("denies a disabled module without querying and rejects another team's building", async () => {
  state.allowed = false; expect(await readGuaranteeBuildingLink(id)).toBeNull(); expect(state.select).not.toHaveBeenCalled();
  state.allowed = true; state.team = "team-b"; expect(await readGuaranteeBuildingLink(id)).toBeNull();
});
it("preserves omitted or unchanged links without granting new building access", async () => {
  state.allowed = false; const form = new FormData();
  expect(await resolveGuaranteeBuildingLink(form, id)).toEqual({ ok: true, id });
  form.set("buildingId", id); expect(await resolveGuaranteeBuildingLink(form, id)).toEqual({ ok: true, id });
  expect(state.select).not.toHaveBeenCalled();
});
it("validates newly selected links; clearing is explicit and invalid IDs never query", async () => {
  const form = new FormData(); form.set("buildingId", "invalid");
  expect((await resolveGuaranteeBuildingLink(form)).ok).toBe(false); expect(state.select).not.toHaveBeenCalled();
  form.set("buildingId", id); expect(await resolveGuaranteeBuildingLink(form)).toEqual({ ok: true, id });
  form.set("buildingId", ""); expect(await resolveGuaranteeBuildingLink(form, id)).toEqual({ ok: true, id: null });
});
