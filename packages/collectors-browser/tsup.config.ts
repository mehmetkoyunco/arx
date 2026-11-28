import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/index.ts"],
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
