import { defineTool } from '@deepseek-ai/dsh-tools'

/** Omit absent optional object fields before the native lossless-JSON boundary.
 * Invalid authored values still fail; never turn NaN, BigInt or cycles into data.
 */
export function toolJson(value) {
  const ancestors = new WeakSet()
  const visit = (node, path) => {
    if (node === null || typeof node === 'string' || typeof node === 'boolean') return node
    if (typeof node === 'number' && Number.isFinite(node) && !Object.is(node, -0)) return node
    if (!node || typeof node !== 'object' || ancestors.has(node)) throw new TypeError('Invalid tool JSON at ' + path)
    const array = Array.isArray(node), prototype = Object.getPrototypeOf(node)
    if (!array && prototype !== Object.prototype && prototype !== null) throw new TypeError('Non-plain tool JSON at ' + path)
    if (Object.getOwnPropertySymbols(node).length) throw new TypeError('Symbol tool JSON at ' + path)
    ancestors.add(node)
    let result
    if (array) {
      result = Array.from({ length: node.length }, (_, i) => {
        if (!Object.hasOwn(node, i)) throw new TypeError('Sparse tool JSON at ' + path)
        return visit(node[i], path + '[' + i + ']')
      })
    } else {
      result = {}
      for (const [key, entry] of Object.entries(Object.getOwnPropertyDescriptors(node))) {
        if (!entry.enumerable) continue
        if (!('value' in entry)) throw new TypeError('Accessor tool JSON at ' + path)
        if (entry.value !== undefined) Object.defineProperty(result, key, { value: visit(entry.value, path + '.' + key), enumerable: true, writable: true, configurable: true })
      }
    }
    ancestors.delete(node)
    return result
  }
  return visit(value, 'result')
}

export function defineJsonTool(definition) {
  return defineTool({ ...definition, async execute(args, exec) {
    return toolJson(await definition.execute(args, exec))
  } })
}
