import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist", "coverage", "node_modules"] },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.browser,
    },
    plugins: {
      "react-hooks": reactHooks,
      "react-refresh": reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "react-refresh/only-export-components": ["warn", { allowConstantExport: true }],
      // Existing `any`s are typed gradually; `npm run lint` caps the warning count so it only goes down.
      "@typescript-eslint/no-explicit-any": "warn",
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
    },
  },
  {
    // Screens are composed only from the Healing Ark component library (src/ui-new/ds) and
    // shadcn parts. Raw HTML tags and inline styles belong inside a library component.
    files: ["src/ui-new/screens/**/*.tsx"],
    ignores: ["**/*.test.tsx"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: "JSXOpeningElement[name.type='JSXIdentifier'][name.name=/^[a-z]/]",
          message: "Use a component from @/ui-new/ds (or a shadcn part) instead of a raw HTML tag in a screen.",
        },
        {
          selector: "JSXAttribute[name.name='style']",
          message: "No inline styles in screens: give the component a prop or add a variant in @/ui-new/ds.",
        },
      ],
    },
  }
);
