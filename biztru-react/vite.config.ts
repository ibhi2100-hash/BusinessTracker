
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
    optimizeDeps: {
        // Required by SQLite WASM for correct Vite integration.
        exclude: ["@sqlite.org/sqlite-wasm"],
    },

    plugins: [
        react(),
        tailwindcss(),

        VitePWA({
            registerType: "autoUpdate",
            injectRegister: false,

            manifest: {
                name: "BizTru",
                short_name: "BizTru",
                description:
                    "Financial control for growing businesses",
                start_url: "/",
                scope: "/",
                display: "standalone",
                background_color: "#ffffff",
                theme_color: "#0F766E",

                icons: [
                    {
                        src: "/icons/icon-192.png",
                        sizes: "192x192",
                        type: "image/png",
                    },
                    {
                        src: "/icons/icon-512.png",
                        sizes: "512x512",
                        type: "image/png",
                    },
                ],
            },

            workbox: {
                cleanupOutdatedCaches: true,

                globPatterns: [
                    "**/*.{js,mjs,css,html,ico,png,svg,woff,woff2,wasm,data,json}",
                ],

                maximumFileSizeToCacheInBytes:
                    500 * 1024 * 1024,

                navigateFallback: "/index.html",

                navigateFallbackDenylist: [
                    /^\/api\//,
                ],

                skipWaiting: true,
                clientsClaim: true,

                runtimeCaching: [
                    {
                        urlPattern: ({ request }) =>
                            request.destination === "image",

                        handler: "CacheFirst",

                        options: {
                            cacheName: "biztru-images",

                            expiration: {
                                maxEntries: 100,
                                maxAgeSeconds:
                                    60 * 60 * 24 * 30,
                            },

                            cacheableResponse: {
                                statuses: [0, 200],
                            },
                        },
                    },
                ],
            },

            devOptions: {
                enabled: false,
            },
        }),
    ],

    server: {
        headers: {
            "Cross-Origin-Opener-Policy": "same-origin",
            "Cross-Origin-Embedder-Policy": "require-corp",
        },

        watch: {
            ignored: [
                "!**/packages/**",
            ],
        },
    },

    preview: {
        headers: {
            "Cross-Origin-Opener-Policy": "same-origin",
            "Cross-Origin-Embedder-Policy": "require-corp",
        },
    },
});
