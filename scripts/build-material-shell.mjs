import { build } from "vite";
import { minify } from "rolldown/utils";
import { fileURLToPath } from "node:url";
import { readFile, writeFile } from "node:fs/promises";

const site = fileURLToPath(new URL("../site/", import.meta.url));
const result = await build({
  root: site,
  configFile: false,
  logLevel: "error",
  resolve: { alias: { "@": site } },
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  build: {
    target: "es2022",
    lib: { entry: site + "app/material-controls.ts", formats: ["es"] },
    license: { fileName: "licenses.md" },
    minify: "oxc",
    write: false,
  },
});
const { output } = Array.isArray(result) ? result[0] : result;
const runtime = site + "runtime/material-shell";
const arc = await readFile(site + "registry/ARC-UI-LICENSE", "utf8");
for (const file of output) {
  if (file.type === "chunk") await writeFile(runtime + ".js", (await minify("material-shell.js", file.code)).code.replace(/^[ \t]+$/gm, "") + "\n");
  else if (file.fileName.endsWith(".css")) await writeFile(runtime + ".css", String(file.source).trimEnd() + "\n");
  else if (file.fileName === "licenses.md") await writeFile(runtime + "-LICENSE.txt", (arc + "\n" + file.source).replace(/[ \t]+(?=\r?$)/gm, "").replaceAll("\r\n", "\n").trimEnd() + "\n");
}
