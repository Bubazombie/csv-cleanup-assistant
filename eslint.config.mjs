import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import prettier from "eslint-config-prettier/flat";
import jsxA11y from "eslint-plugin-jsx-a11y";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // eslint-config-next already registers the jsx-a11y plugin, so only its rules are added here.
    name: "project/jsx-a11y-strict",
    rules: {
      ...jsxA11y.flatConfigs.strict.rules,
      // Keeps eslint-config-next's mapping so next/image is checked like <img>.
      "jsx-a11y/alt-text": ["error", { img: ["Image"] }],
      // A scrolling area that holds no control is a named region that takes focus, so
      // keyboard users can scroll it (axe: scrollable-region-focusable).
      "jsx-a11y/no-noninteractive-tabindex": [
        "error",
        {
          tags: [],
          roles: ["tabpanel", "region"],
          allowExpressionValues: true,
        },
      ],
    },
  },
  {
    name: "project/typescript",
    files: ["**/*.{ts,tsx,mts,cts}"],
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-non-null-assertion": "error",
      "@typescript-eslint/ban-ts-comment": "error",
      "@typescript-eslint/consistent-type-imports": "error",
    },
  },
  {
    // Enforces the dependency rule from the agent guidelines between src folders.
    name: "project/architecture",
    files: ["src/**/*.{ts,tsx}"],
    rules: {
      "import/no-restricted-paths": [
        "error",
        {
          zones: [
            {
              target: "./src/core",
              from: "./src",
              except: ["./core", "./lib"],
              message: "src/core may import only from src/lib.",
            },
            {
              target: "./src/lib",
              from: "./src",
              except: ["./lib"],
              message: "src/lib may not import from other src folders.",
            },
            {
              target: ["./src/features", "./src/components"],
              from: "./src/server",
              message:
                "Client code may not import server-only code from src/server.",
            },
          ],
        },
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Test reports:
    "coverage/**",
    "playwright-report/**",
    "test-results/**",
    "blob-report/**",
  ]),
  prettier,
]);

export default eslintConfig;
