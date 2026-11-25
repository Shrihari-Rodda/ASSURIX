import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// The demo backend allows http://127.0.0.1:5173 in FIXED mode, so the dev
// server must be opened at that exact origin (not "localhost").
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    host: "127.0.0.1",
    strictPort: true,
  },
});
