/**
 * 协议适配器的接口定义。
 *
 * 适配器只关心“怎么和这个协议说话”，不读配置、不碰界面：
 * 提供商对象由调用方解析好之后传进来。
 */

import type { BaseChatModel } from '@langchain/core/language_models/chat_models'

import type { Provider } from '@/config/domains/providers'

export interface ChatModelRequest {
  provider: Provider
  model: string
  temperature?: number
  topP?: number
}

export interface SpeechRequest {
  provider: Provider
  text: string
  model: string
  voice: string
}

export interface TranscribeRequest {
  provider: Provider
  audio: Blob
  model: string
}

export interface ImageRequest {
  provider: Provider
  prompt: string
  model: string
  size: string
}

/**
 * 一种接口协议对应一个适配器。
 *
 * 对话与模型列表是必须的；语音、转写、画图按协议能力可选实现，
 * 没实现的能力由调用方给出可读错误，而不是发出一个注定失败的请求。
 */
export interface ProviderAdapter {
  id: string
  label: string
  createChatModel: (request: ChatModelRequest) => BaseChatModel
  listModels: (provider: Provider) => Promise<string[]>
  synthesize?: (request: SpeechRequest) => Promise<Blob>
  transcribe?: (request: TranscribeRequest) => Promise<string>
  /** 用支持音频的对话模型转写，个别协议没有这种玩法。 */
  transcribeViaChat?: (request: TranscribeRequest) => Promise<string>
  generateImage?: (request: ImageRequest) => Promise<string>
}
