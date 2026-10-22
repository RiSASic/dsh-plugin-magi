/** Chromium CDP smoke test, no npm dependencies. Run against an isolated stub host. */
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
const args = process.argv.slice(2)
const option = (name, fallback) => args.includes(name) ? args[args.indexOf(name) + 1] : fallback
const base = option('--base', 'http://127.0.0.1:18870')
const debug = option('--debug', 'http://127.0.0.1:18871')
const out = option('--out', 'docs/evidence')
const targets = await (await fetch(debug + '/json/list')).json()
const ws = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl)
await new Promise(r => ws.addEventListener('open', r, { once: true }))
let seq = 0; const pending = new Map(), errors = []
ws.onmessage = ({ data }) => {
  const msg = JSON.parse(data)
  if (msg.id) { pending.get(msg.id)?.(msg); pending.delete(msg.id) }
  else if (msg.method === 'Runtime.exceptionThrown') errors.push(msg.params.exceptionDetails.text)
}
const command = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++seq; pending.set(id, m => m.error ? reject(m.error) : resolve(m.result)); ws.send(JSON.stringify({ id, method, params }))
})
const evaluate = async expression => {
  const result = await command('Runtime.evaluate', { expression: '(async () => (' + expression + '))()', awaitPromise: true, returnByValue: true })
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text)
  return result.result.value
}
const pause = () => evaluate('new Promise(r => setTimeout(r, 400))')
const click = text => evaluate(`(() => { const button = [...document.querySelectorAll('button')].find(b => b.textContent === ${JSON.stringify(text)}); if (!button) throw new Error('Missing button'); button.click(); return true; })()`)
const check = async (expression, message) => { assert.ok(await evaluate(expression), message); console.log('PASS', message) }
try {
  await command('Page.enable'); await command('Runtime.enable')
  if (args.includes('--log')) {
    const log = await readFile(option('--log'), 'utf8')
    const url = log.match(/http:\/\/[^\s]+\?token=[^\s]+/)?.[0]
    if (!url) throw new Error('No private login URL in startup log')
    await command('Page.navigate', { url }); await pause()
  }
  await command('Page.navigate', { url: base + '/preview/live.html' })
  await evaluate('new Promise(r => setTimeout(r, 3000))')
  await check(`!!document.querySelector('.magi-panel')`, '原客户端真实 React 渲染')
  await check(`(await (await fetch('/magi/api/config')).json()).config.llmMode === 'stub'`, '隔离 stub 环境，无真实模型调用')
  await click('单元配置'); await pause()
  await check(`document.querySelectorAll('.magi-setting-card').length === 3`, '三张配置卡')
  const setValue = async (selector, value) => evaluate(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); Object.getOwnPropertyDescriptor(el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLSelectElement.prototype, 'value').set.call(el, ${JSON.stringify(value)}); el.dispatchEvent(new Event(el.tagName === 'TEXTAREA' ? 'input' : 'change', {bubbles:true})); })()`)
  await setValue('.magi-setting-card select', 'fixed'); await pause()
  await setValue('.magi-setting-card label:nth-child(3) select', 'deepseek-official'); await pause()
  await check(`document.querySelector('.magi-setting-card label:nth-child(4)').textContent.includes('deepseek-flash') && !document.querySelector('.magi-setting-card label:nth-child(4)').textContent.includes('glm-4.7')`, 'Provider 切换过滤 Model 并清空旧选项')
  await setValue('.magi-setting-card label:nth-child(4) select', 'deepseek-flash'); await pause()
  const prompt = 'MELCHIOR-1 浏览器独立人格验证。根据证据判断。'
  await setValue('.magi-setting-card textarea', prompt); await pause()
  await click('保存本单元'); await evaluate('new Promise(r => setTimeout(r, 900))')
  await check(`(await (await fetch('/magi/api/personas')).json()).units[0].prompt === ${JSON.stringify(prompt)}`, '浏览器人格保存成功')
  await check(`document.querySelector('.magi-setting-card').textContent.includes('已保存 · 下次投票生效')`, '保存状态明确')
  await click('恢复默认人格'); await evaluate('new Promise(r => setTimeout(r, 700))')
  await check(`(await (await fetch('/magi/api/personas')).json()).units[0].source === 'builtin'`, '恢复默认人格')
  await command('Emulation.setDeviceMetricsOverride', { width: 1380, height: 1100, deviceScaleFactor: 1, mobile: false })
  await pause()
  const screenshot = await command('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true })
  await writeFile(out + '/settings-browser.png', Buffer.from(screenshot.data, 'base64'))
  await command('Emulation.setDeviceMetricsOverride', { width: 420, height: 900, deviceScaleFactor: 1, mobile: false })
  await pause()
  await evaluate('new Promise(r => setTimeout(r, 500))')
  await check(`getComputedStyle(document.querySelector('.magi-settings')).gridTemplateColumns.split(' ').length === 1`, '窄屏配置卡单列')
  await command('Emulation.clearDeviceMetricsOverride')
  await click('← 返回表决'); await pause()
  await click('端末'); await pause()
  await check(`!!document.querySelector('.magi-term-svg')`, '端末模式三盾仍可渲染')
  await click('单元配置'); await pause(); await click('← 返回表决'); await pause()
  await check(`!!document.querySelector('.magi-term-svg')`, '从端末打开设置后保留原显示模式')
  await click('詳細'); await pause()
  await check(`!!document.querySelector('.magi-header')`, '詳細模式可返回')
  assert.deepEqual(errors, []); console.log('PASS 无 JavaScript 异常')
} finally { ws.close() }
