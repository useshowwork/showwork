import { build } from "esbuild";

await build({
  entryPoints: ["workers/ai/run.ts"],
  bundle: true, platform: "node", target: "node22", format: "cjs",
  packages: "external", outfile: "dist-ai-worker/run.cjs", tsconfig: "tsconfig.json",
});
console.log("AI_WORKER_BUILD_OK");

// Importable by the functions worker host. Importing never starts a process.
await build({
  entryPoints: ["lib/occasions/worker.ts"],
  bundle: true, platform: "node", target: "node22", format: "cjs",
  packages: "external", outfile: "dist-ai-worker/occasion-refresh.cjs", tsconfig: "tsconfig.json",
});
