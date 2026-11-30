import { mkdirSync, copyFileSync } from "node:fs";
mkdirSync("public/solver", { recursive: true });
for (const name of ["highs.mjs", "highs.wasm"]) copyFileSync(`node_modules/highs/build/${name}`, `public/solver/${name}`);
