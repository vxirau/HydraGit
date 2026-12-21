import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: {
    // Local only: the dev server must not be reachable from the network.
    host: "127.0.0.1",
    port: 4317,
    strictPort: true,
    watch: { ignored: ["**/src-tauri/**"] },
  },
});
