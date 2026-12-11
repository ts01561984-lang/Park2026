import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  base: "/Park2026/",
  plugins: [react()],
  resolve: { alias: { "@": new URL("./src", import.meta.url).pathname } }
});
