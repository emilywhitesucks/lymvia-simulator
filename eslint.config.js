import js from "@eslint/js";
import globals from "globals";

export default [
  { ignores: ["docs/", "node_modules/"] },
  js.configs.recommended,
  {
    files: ["src/**/*.js", "test/**/*.js", "*.mjs"],
    languageOptions: { globals: { ...globals.browser, ...globals.nodeBuiltin, fflate: "readonly", IMPORTER_VERSION: "readonly", SCENE_VERSION: "readonly" } },
    rules: { "no-unused-vars": ["error", { args: "none" }], "no-useless-assignment": "off" },
  },
];
