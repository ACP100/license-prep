import { defineConfig } from "vite";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";

// Served from the custom domain root (public/CNAME).
export default defineConfig({
  base: "/",
  plugins: [tailwindcss(), react()],
  build: {
    outDir: "dist",
  },
});
