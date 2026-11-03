// Accessibility lane config (r223 hardening, #103).
//
// The default eslint.config.mjs deliberately keeps jsx-a11y permissive — the
// a11y LANE is where the rules are enforced at error severity. This config
// spreads the base and appends an override block; in flat config, later
// objects win, so these rules cannot be silently demoted by the base.
//
// Run: npx eslint --config eslint.a11y.config.mjs src/ --max-warnings=0
// (Used by .github/workflows/a11y.yml — fail-closed, no `|| true`.)
import baseConfig from "./eslint.config.mjs";

export default [
  ...baseConfig,
  {
    files: ["src/**/*.ts", "src/**/*.tsx"],
    rules: {
      "jsx-a11y/alt-text": "error",
      "jsx-a11y/aria-props": "error",
      "jsx-a11y/aria-unsupported-elements": "error",
      "jsx-a11y/heading-has-content": "error",
      "jsx-a11y/html-has-lang": "error",
      "jsx-a11y/iframe-has-title": "error",
      "jsx-a11y/interactive-supports-focus": "error",
      "jsx-a11y/label-has-associated-control": "error",
      "jsx-a11y/no-access-key": "error",
      "jsx-a11y/role-supports-aria-props": "error",
      "jsx-a11y/tabindex-no-positive": "error",
      "jsx-a11y/img-redundant-alt": "warn",
      "jsx-a11y/no-redundant-roles": "warn",
    },
  },
];
