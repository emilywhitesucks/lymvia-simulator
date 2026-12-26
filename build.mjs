/** Bundle src/ into docs/, which GitHub Pages serves. Run with `npm run build`. */
import { createHash } from "node:crypto";
import { copyFileSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const at = (path) => new URL(path, import.meta.url);
const root = fileURLToPath(at("."));
const hash = (data) => createHash("sha256").update(data).digest("hex").slice(0, 12);
const importer = hash(readFileSync(at("docs/importer.js")));

const common = { absWorkingDir: root, bundle: true, minify: true, format: "iife", target: "es2022", write: false, charset: "utf8" };
// The 3D code is its own file. The page shows text and controls first, then loads it.
const scene = (await build({ ...common, entryPoints: ["src/scene/index.js"], globalName: "LymviaScene", legalComments: "none" })).outputFiles[0].contents;
writeFileSync(at("docs/scene.min.js"), scene);
const font = "atkinson-hyperlegible-next";
copyFileSync(at(`node_modules/@fontsource-variable/${font}/files/${font}-latin-wght-normal.woff2`), at(`docs/vendor/${font}.woff2`));
copyFileSync(at(`node_modules/@fontsource-variable/${font}/LICENSE`), at("docs/vendor/font-license.txt"));
copyFileSync(at("node_modules/three/LICENSE"), at("docs/vendor/three-license.txt"));

const js = await build({
  ...common, entryPoints: ["src/ui/main.js"],
  define: { IMPORTER_VERSION: JSON.stringify(importer), SCENE_VERSION: JSON.stringify(hash(scene)) },
});
const css = await build({ entryPoints: ["src/style.css"], absWorkingDir: root, bundle: true, external: ["*.woff2"], minify: true, write: false });
const app = js.outputFiles[0].contents, style = css.outputFiles[0].contents;
writeFileSync(at("docs/app.min.js"), app);
writeFileSync(at("docs/style.css"), style);
// Content hashes in the links make browsers fetch the new files after a release.
writeFileSync(
  at("docs/index.html"),
  readFileSync(at("src/index.html"), "utf8")
    .replace('href="style.css"', `href="style.css?v=${hash(style)}"`)
    .replace('src="app.min.js"', `src="app.min.js?v=${hash(app)}"`),
);
console.log(`docs/ built. app ${(app.length / 1024).toFixed(0)} KB, 3D ${(scene.length / 1024).toFixed(0)} KB, style ${(style.length / 1024).toFixed(0)} KB.`);
