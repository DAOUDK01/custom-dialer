import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Vite 8 transforms TSX itself (tsconfig "jsx": "react-jsx"), so no React
// plugin is needed for component tests.
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./vitest.setup.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
  },
});
