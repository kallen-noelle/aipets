/**
 * 图像生成。
 *
 * 是否支持画图由协议适配器决定，调用方只关心拿到可直接显示的图片地址。
 */

import { useImageStore } from '@/config/domains/image'
import { resolveProvider } from '@/config/provider-access'
import { adapterFor } from '@/llm/adapters'

export async function generateImage(prompt: string): Promise<string> {
  const provider = resolveProvider()
  const adapter = adapterFor(provider)
  if (!adapter.generateImage)
    throw new Error(`「${provider.label}」的协议不支持画图`)

  const { model, size } = useImageStore.getState()
  return adapter.generateImage({ provider, prompt, model, size })
}
