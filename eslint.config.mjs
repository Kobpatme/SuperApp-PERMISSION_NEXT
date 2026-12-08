import { defineConfig, globalIgnores } from "eslint/config";
import nextCoreWebVitals from "eslint-config-next/core-web-vitals";

export default defineConfig([
  ...nextCoreWebVitals,
  {
    files: ["src/app/(platform)/**/*.tsx", "src/modules/**/workspace.tsx"],
    rules: {
      "no-restricted-syntax": ["error", {
        selector: "JSXElement[openingElement.name.name='main']",
        message: "AppShell owns the document's only <main>; use a div or labelled section in platform workspaces.",
      }],
    },
  },
  globalIgnores([".next/**", ".worktrees/**", "scratch/**", ".data/**", "out/**", "build/**", "_discovery_sources/**", "**/.obsidian/**", "next-env.d.ts"]),
]);
