import js from "@eslint/js";
import globals from "globals";

export default [
  {
    ignores: ["**/node_modules/**"],
  },
  {
    files: ["apps/**/*.js", "templates/**/*.js"],
    ...js.configs.recommended,
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
      globals: {
        ...globals.node,
      },
    },
  },
  {
    files: ["apps/frontend/**/*.js"],
    languageOptions: {
      globals: {
        ...globals.browser,
      },
    },
  },
];
