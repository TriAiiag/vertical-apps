import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

/** Jayeone OS Governance Rules — enforced at commit time */
const JAYEONE_BANNED_PATTERNS = [
  {
    selector: "CallExpression[callee.name='alert']",
    message: "[Jayeone Gate] alert() is BANNED. Use react-hot-toast instead."
  },
  {
    selector: "CallExpression[callee.object.name='console'][callee.property.name='log']",
    message: "[Jayeone Gate] console.log() is BANNED in src/. Use console.warn/error or the Field Reporter FAB."
  }
];

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([".next/**", "out/**", "build/**", "coverage/**", "next-env.d.ts"]),
  {
    files: ["**/*.ts", "**/*.tsx"],
    ignores: [".next/**", "out/**", "build/**", "coverage/**", "next-env.d.ts"],
    rules: {
      "no-restricted-syntax": ["error", ...JAYEONE_BANNED_PATTERNS],
      "@typescript-eslint/no-explicit-any": "off",
      "@typescript-eslint/no-unused-vars": "off",
      "react-hooks/rules-of-hooks": "off",
      "react-hooks/exhaustive-deps": "off",
      "react/no-unescaped-entities": "off",
      "@next/next/no-img-element": "off",
      "react-hooks/set-state-in-effect": "off",
      "react-hooks/purity": "off",
      "react-hooks/immutability": "off",
      "no-debugger": "error",
      "prefer-const": "off",
      "jsx-a11y/alt-text": "off"
    }
  },
  {
    files: ["scripts/**/*.ts", "scripts/**/*.js", "scripts/**/*.cjs", "*.js", "*.mjs", "*.cjs"],
    rules: {
      "no-restricted-syntax": "off",
      "@typescript-eslint/no-require-imports": "off",
      "@typescript-eslint/no-unused-vars": "off"
    }
  }
]);

export default eslintConfig;
