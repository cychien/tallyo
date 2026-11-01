import { defineConfig } from "@parlor/config";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  app: {
    id: "com.example.tallyo",
    name: "Tallyo",
  },
  vite: {
    plugins: [tailwindcss()],
  },
});
