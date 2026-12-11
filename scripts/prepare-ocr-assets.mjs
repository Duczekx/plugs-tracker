import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { mkdir, copyFile, readdir } from "node:fs/promises";
const require = createRequire(import.meta.url);
const target = join(process.cwd(), "public/ocr");
await mkdir(join(target, "core"), { recursive: true });
const engine = dirname(require.resolve("tesseract.js-core/package.json"));
const library = dirname(require.resolve("tesseract.js/package.json"));
const language = dirname(require.resolve("@tesseract.js-data/eng/package.json"));
await copyFile(join(library, "dist/worker.min.js"), join(target, "worker.min.js"));
for (const name of await readdir(engine)) {
  if (name.endsWith("-lstm.wasm.js")) await copyFile(join(engine, name), join(target, "core", name));
}
await copyFile(join(language, "4.0.0_best_int/eng.traineddata.gz"), join(target, "eng.traineddata.gz"));
await copyFile(join(engine, "LICENSE"), join(target, "LICENSE-core.txt"));
await copyFile(join(library, "LICENSE.md"), join(target, "LICENSE-tesseract.txt"));
console.log("Local OCR assets ready; photographs are processed on the device.");
