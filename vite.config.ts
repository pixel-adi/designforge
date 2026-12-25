import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "path";
import runtimeErrorOverlay from "@replit/vite-plugin-runtime-error-modal";
import { metaImagesPlugin } from "./vite-plugin-meta-images";

export default defineConfig({
  plugins: [
    react(),
    runtimeErrorOverlay(),
    tailwindcss(),
    metaImagesPlugin(),
    ...(process.env.NODE_ENV !== "production" &&
    process.env.REPL_ID !== undefined
      ? [
          await import("@replit/vite-plugin-cartographer").then((m) =>
            m.cartographer(),
          ),
          await import("@replit/vite-plugin-dev-banner").then((m) =>
            m.devBanner(),
          ),
        ]
      : []),
  ],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "client", "src"),
      "@assets": path.resolve(import.meta.dirname, "attached_assets"),
    },
  },
  css: {
    postcss: {
      plugins: [],
    },
  },
  build: {
    outDir: path.resolve(import.meta.dirname, "dist"),
    emptyOutDir: true,
    // Strip console.* and debugger statements in production
    esbuild: {
      drop: process.env.NODE_ENV === "production" ? ["console", "debugger"] : [],
    },
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (
            id.includes("\0commonjsHelpers") ||
            id.includes("commonjsHelpers.js") ||
            id.includes("preload-helper")
          ) {
            return "vendor-react";
          }
          if (!id.includes("node_modules")) return undefined;

          if (
            /node_modules\/(react|react-dom|scheduler|clsx|tailwind-merge|class-variance-authority)\//.test(id)
          ) {
            return "vendor-react";
          }
          if (id.includes("node_modules/@radix-ui/")) {
            return "vendor-ui";
          }
          if (id.includes("node_modules/lucide-react/")) {
            return "vendor-lucide";
          }
          if (id.includes("node_modules/@supabase/")) {
            return "vendor-supabase";
          }
          if (id.includes("node_modules/gsap/")) {
            return "vendor-gsap";
          }
          if (/node_modules\/(react-hook-form|@hookform|zod)\//.test(id)) {
            return "vendor-form";
          }
          if (/node_modules\/(react-quill-new|quill)\//.test(id)) {
            return "vendor-editor";
          }
          if (/node_modules\/(recharts|recharts-scale|react-smooth|victory-vendor|d3-[^/]+)\//.test(id)) {
            return "vendor-charts";
          }
          if (/node_modules\/(jspdf|jspdf-autotable|xlsx)\//.test(id)) {
            return "vendor-export";
          }
          return undefined;
        },
      },
    },
  },
  server: {
    host: "0.0.0.0",
    allowedHosts: true,
    fs: {
      strict: true,
      deny: ["**/.*"],
    },
  },
});
