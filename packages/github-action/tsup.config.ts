import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/index.ts", "src/bin.ts"],
  format: ["esm"],
  dts: {
    compilerOptions: {
      customConditions: [],
    },
  },
  clean: true,
  sourcemap: true,
  target: "node20",
});
