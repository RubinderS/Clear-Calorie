import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "public/sw.js",
    "test-results/**",
    "playwright-report/**",
    "blob-report/**",
    // Claude Code's worktrees are whole copies of the repo, build output and all.
    ".claude/**",
  ]),
  {
    // Playwright fixtures call `use()`, which isn't React's `use` hook.
    files: ["e2e/**/*.ts"],
    rules: {"react-hooks/rules-of-hooks": "off"},
  },
]);

export default eslintConfig;
