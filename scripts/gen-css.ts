import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

export type Tokens = Record<string, string>

export const fillPlaceholders = (css: string, tokens: Tokens): string =>
  css.replace(/\{\{([\w-]+)\}\}/g, (_match, name: string) => {
    const value = tokens[name]
    if (value === undefined) {
      throw new Error(`Unknown token {{${name}}} in stylesheet`)
    }
    return value
  })

const readIfExists = (path: string): string => (existsSync(path) ? readFileSync(path, "utf8") : "")

const main = (): void => {
  const root = fileURLToPath(new URL("../../", import.meta.url))
  const tokens = JSON.parse(readFileSync(join(root, "src/tokens.json"), "utf8")) as Tokens
  try {
    const out = join(root, "dist/src/extension/stylesheet.css")
    mkdirSync(dirname(out), { recursive: true })
    writeFileSync(out, fillPlaceholders(readIfExists(join(root, "src/extension/stylesheet.base.css")), tokens))
  } catch (error) {
    process.stderr.write(`gen-css: ${error instanceof Error ? error.message : String(error)}\n`)
    process.exit(1)
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main()
}
