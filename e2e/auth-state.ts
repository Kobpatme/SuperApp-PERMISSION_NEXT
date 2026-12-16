import type { BrowserContext, Page } from "@playwright/test";
import fs from "node:fs/promises";

type FixtureState = { cookies: Parameters<BrowserContext["addCookies"]>[0] };
const states = new Map<string, Promise<FixtureState>>();

async function readState(email: string): Promise<FixtureState> {
  const key = email.split("@")[0];
  const state = states.get(key) ?? fs.readFile(`.data/e2e-auth/${key}.json`, "utf8").then(raw => JSON.parse(raw) as FixtureState);
  states.set(key, state);
  return state;
}

/** Install a pre-seeded fixture session; it never logs in through the app. */
export async function fixtureSession(page: Page, email: string) {
  await page.context().clearCookies();
  const state = await readState(email);
  await page.context().addCookies(state.cookies);
  await page.goto(email === "temporary@example.test" ? "/change-password" : "/");
  if (email !== "temporary@example.test" && new URL(page.url()).pathname === "/login") {
    await page.locator("input[name=email]").fill(email);
    await page.locator("input[name=password]").fill("FixturePassword123!");
    await page.getByRole("button", { name: "เข้าสู่ระบบ", exact: true }).click();
    await page.waitForURL(url => url.pathname !== "/login");
  }
}
