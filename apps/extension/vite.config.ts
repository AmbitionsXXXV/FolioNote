import { readdir, readFile } from "node:fs/promises"
import { createRequire } from "node:module"
import path from "node:path"

import tailwindcss from "@tailwindcss/vite"
import viteReact from "@vitejs/plugin-react"
import type { Plugin } from "vite-plus"
import { defineConfig } from "vite-plus"

const PRODUCTION_SERVER_URL = "https://api.folionote.xyz"
/** Set VITE_SERVER_URL=http://localhost:3000 to build against a local server. */
const serverUrl = process.env.VITE_SERVER_URL ?? PRODUCTION_SERVER_URL

/**
 * The public key pins the extension id (eomlcaejmnajhdnkbpofnaajbjhaagap), which the Mac
 * helper's native messaging manifest has to name. It is not a secret.
 */
const EXTENSION_KEY =
  "MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA4a+J0xkk3yjbtCSiTjJqotmJCw9Lnr1uvUBNXvh6cmu2Vv/8Vb+23chZ852P2bOjfq7n+gPihzH3dcdr8+2jfBHdGpqG+NxpK3spwFZ+vcYD/xrIk2iQyTmHR9KAvzfUNceGiYQDcUNHjDwQT5CBtL6HDamwUMyXETEHO9dfog7yfPPD0SkBz4HafmovdjO8mxQkyMY+J3GUw28v99gQ5fvMQ+OpfBeXsA0pOtnmV/SuvdFj5jCPTLyLwgTQ2gwOqVwUUCSrGvR45phpfQDP9WM5PcXmZ1MZFCuS9A9ajiqSrBInCI+QIogKpfn1dDs9K5ScAMAbwIlOibW5RSlndwIDAQAB"

/** Drawn by design/brand/generate-icons.py. */
const iconFiles = (sizes: number[]) =>
  Object.fromEntries(sizes.map((size) => [size, `icons/icon-${size}.png`]))

const manifest = {
  manifest_version: 3,
  name: "FolioNote 听读",
  version: "0.1.0",
  key: EXTENSION_KEY,
  minimum_chrome_version: "116",
  icons: iconFiles([16, 32, 48, 128]),
  action: {
    default_title: "FolioNote 听读",
    default_icon: iconFiles([16, 32])
  },
  background: { service_worker: "background.js", type: "module" },
  permissions: [
    "declarativeNetRequestWithHostAccess",
    "nativeMessaging",
    "scripting",
    "sidePanel",
    "storage"
  ],
  host_permissions: [
    "https://oneokrock-pf.com/*",
    `${serverUrl}/*`,
    // Used only once the reader picks one of these in the settings.
    "https://generativelanguage.googleapis.com/*",
    "https://api.openai.com/*",
    "http://localhost/*",
    "http://127.0.0.1/*"
  ]
}

/** Emits manifest.json and the kuromoji dictionary next to the built panel. */
function extensionFiles(): Plugin {
  return {
    name: "extension-files",
    apply: "build",
    async generateBundle() {
      this.emitFile({
        type: "asset",
        fileName: "manifest.json",
        source: JSON.stringify(manifest, null, 2)
      })
      for (const fileName of Object.values(manifest.icons)) {
        this.emitFile({
          type: "asset",
          fileName,
          source: await readFile(path.join(import.meta.dirname, fileName))
        })
      }
      const require = createRequire(import.meta.url)
      // The package exports only build/index.mjs; dict/ sits beside build/.
      const entry = require.resolve("@patdx/kuromoji")
      const dictDir = path.join(path.dirname(entry), "..", "dict")
      for (const name of await readdir(dictDir)) {
        if (!name.endsWith(".dat.gz")) continue
        this.emitFile({
          type: "asset",
          fileName: `dict/${name}`,
          source: await readFile(path.join(dictDir, name))
        })
      }
    }
  }
}

export default defineConfig(({ mode }) => {
  const define = {
    "import.meta.env.VITE_SERVER_URL": JSON.stringify(serverUrl)
  }
  // chrome.scripting runs content.js as a classic script, so it is built on
  // its own as one file without imports.
  if (mode === "content") {
    return {
      define,
      build: {
        emptyOutDir: false,
        lib: {
          entry: "src/content.ts",
          fileName: () => "content.js",
          formats: ["iife" as const],
          name: "folionoteListen"
        }
      }
    }
  }
  return {
    define,
    base: "./",
    plugins: [tailwindcss(), viteReact(), extensionFiles()],
    worker: { format: "es" as const },
    build: {
      reportCompressedSize: false,
      rollupOptions: {
        input: { panel: "panel.html", background: "src/background.ts" },
        output: { entryFileNames: "[name].js" }
      }
    },
    test: {
      name: "extension",
      globals: true,
      environment: "node",
      include: ["__tests__/**/*.test.ts"]
    }
  }
})
