/** Keep the build-free Client bundle synchronized with checked-in locale resources. */
import { readFile, writeFile } from 'node:fs/promises'
const languages = ['zh-CN', 'en', 'ja']
const entries = await Promise.all(languages.map(async language => {
  const text = await readFile(new URL('../locale/' + language + '.json', import.meta.url), 'utf8')
  return [language, JSON.parse(text)]
}))
const resources = Object.fromEntries(entries)
const path = new URL('../lib/client.js', import.meta.url)
const source = await readFile(path, 'utf8')
const startToken = 'const MAGI_LOCALES = ', endToken = ';\n        function currentDshLanguage()'
const start = source.indexOf(startToken) + startToken.length, end = source.indexOf(endToken, start)
if (start < startToken.length || end < start) throw new Error('Client locale markers missing')
const meta=JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8'))
const next = (source.slice(0, start) + JSON.stringify(resources) + source.slice(end)).replace(/const MAGI_CLIENT_VERSION = '[^']*'/,"const MAGI_CLIENT_VERSION = '"+meta.version+"'")
if (process.argv.includes('--check')) { if (source !== next) throw new Error('Run node tools/sync-client-locales.mjs to refresh embedded locales') }
else if (source !== next) await writeFile(path, next)
