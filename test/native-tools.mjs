import { ToolRuntime } from '@deepseek-ai/dsh-tools'
import { apply as installRegistry } from '@deepseek-ai/dsh-tool-registry-native'

export function nativeTools(ctx) {
  const tools = new ToolRuntime(ctx)
  installRegistry(ctx)
  return tools
}
