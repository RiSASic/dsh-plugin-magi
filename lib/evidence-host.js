/** Collect only through the native ToolRuntime and the caller's real Agent scope. */
import { randomUUID } from 'node:crypto'
import { fields } from './routes.js'
import { text } from './v3-state.js'
import { executeSingleTool, hostService } from './runtime-compat.js'

export function hostEvidenceCollectors(ctx) {
  return { workspace: async (request, { exec, signal }) => {
    fields(request, ['sourceType', 'sourceId', 'filePath', 'offset', 'limit'], '宿主文件证据请求')
    const tools=hostService(ctx,'tools')
    if (!exec?.agent || typeof tools?.execute !== 'function' || !tools.get('read', exec.agent)) throw new Error('当前宿主会话没有已授权的 read 工具；请提交材料或使用传统模式')
    const filePath = text(request.filePath, 'filePath', 2000), offset = request.offset ?? 1, limit = request.limit ?? 100
    if (!Number.isSafeInteger(offset) || offset < 1 || !Number.isSafeInteger(limit) || limit < 1 || limit > 500) throw new Error('读取范围无效')
    const result = await executeSingleTool(tools, { name: 'read', arguments: { file_path: filePath, offset, limit }, agent: exec.agent, signal: signal ?? exec.signal, callId: 'magi-evidence-' + randomUUID() })
    if (result.isError) throw new Error('宿主拒绝或无法读取证据；未绕过原生工具权限')
    const meta = result.meta
    if (!meta || typeof meta.path !== 'string' || !Array.isArray(meta.lines) || !Number.isSafeInteger(meta.totalLines) || meta.lines.some((line, i) => typeof line.text !== 'string' || !Number.isSafeInteger(line.number) || line.number < offset || (i > 0 && line.number <= meta.lines[i - 1].number))) throw new Error('宿主 read 元数据契约不可用；不能伪造文件定位')
    const start = meta.lines[0]?.number, end = meta.lines.at(-1)?.number
    return [{ sourceId: request.sourceId, sourceType: 'workspace', title: meta.path, filePath: meta.path,
      locator: meta.path + (start ? `#L${start}-L${end}` : ''), retrievedAt: new Date().toISOString(),
      content: meta.lines.map(line => line.text).join('\n'), ...(start ? { lineStart: start, lineEnd: end } : {}),
      scope: `宿主 read 返回的行窗口；共 ${meta.totalLines} 行；非完整文件/仓库版本证明。` }]
  } }
}
