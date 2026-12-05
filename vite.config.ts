import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const buildId = Date.now().toString(36);

export default defineConfig({
  plugins: [react()],
  base: "./",
  define: {
    __BUILD_ID__: JSON.stringify(buildId),
  },
});
