import { cpSync, mkdirSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const root = fileURLToPath(new URL("../../", import.meta.url))
const extDir = join(root, "dist/src/extension")

mkdirSync(extDir, { recursive: true })
cpSync(join(root, "src/extension/metadata.json"), join(extDir, "metadata.json"))
// Extension code imports ../core/*.js: deploy.sh ships dist/src/extension and dist/src/core side by side
// inside each build-<epoch>/ folder, so the core needs no copy here.
