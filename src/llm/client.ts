/**
 * 模型实例构建。
 *
 * 配置读取都发生在这里：界面层不直接拼装模型参数，
 * 具体协议由适配器决定，换协议不动调用方。
 */

import type { BaseChatModel } from '@langchain/core/language_models/chat_models'

import { useChatConfigStore } from '@/config/domains/chat'
import { useModelsStore } from '@/config/domains/models'
import { activeProvider, useProvidersStore } from '@/config/domains/providers'

import { adapterFor } from './adapters'

export class MissingConfigError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'MissingConfigError'
  }
}

export interface ChatModelOptions {
  /** 覆盖全局模型。 */
  model?: string
  /** 覆盖激活提供商。 */
  providerId?: string
}

/** 按当前配置创建聊天模型，缺配置时抛出可读错误。 */
export function createChatModel(options: ChatModelOptions = {}): BaseChatModel {
  const provider = options.providerId
    ? useProvidersStore.getState().items.find(item => item.id === options.providerId) ?? activeProvider()
    : activeProvider()
  if (!provider)
    throw new MissingConfigError('尚未选择模型提供商')

  if (!provider.baseUrl)
    throw new MissingConfigError('提供商缺少接口地址')

  const model = options.model?.trim() || useModelsStore.getState().selected
  if (!model)
    throw new MissingConfigError('尚未选择模型')

  const { temperature, topP, temperatureEnabled, topPEnabled } = useChatConfigStore.getState()

  return adapterFor(provider).createChatModel({
    provider,
    model,
    // 未开启的采样参数不发送，避免不支持该参数的模型报错。
    ...(temperatureEnabled ? { temperature } : {}),
    ...(topPEnabled ? { topP } : {}),
  })
}
