import type { Metadata } from "next";
import AdminPage from "../page";

export const metadata: Metadata = { title: "ตำแหน่งและทีม" };

export default async function PositionsTeamsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const section = params.tab === "teams" ? "teams" : "positions";

  return AdminPage({
    searchParams: Promise.resolve({
      ...params,
      section,
      positionsTeamsOnly: "true",
    }),
  });
}
