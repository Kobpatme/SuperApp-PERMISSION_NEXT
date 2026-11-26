import type { Metadata } from "next";
import AdminPage from "../page";

export const metadata: Metadata = { title: "โมดูล" };

export default async function AdminModulesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;

  return AdminPage({
    searchParams: Promise.resolve({
      ...params,
      adminModulesOnly: "true",
    }),
  });
}
