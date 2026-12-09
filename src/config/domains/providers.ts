/**
 * 提供商域：模型接口地址与凭据。
 *
 * 凭据只存在本域，不混进其他配置，便于将来换成系统级加密存储。
 * 能力标签决定提供商出现在哪些用途的选择列表里。
 */

import { z } from 'zod'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'

import { persistOptions } from '../persistence'

/**
 * 适配器标识。
 *
 * 放在配置层是为了守住依赖方向：适配器实现反过来引用这里的常量，
 * 配置层不必认识任何协议实现。
 */

/** OpenAI 兼容协议，也是自定义供应商的默认协议。 */
export const ADAPTER_OPENAI = 'openai-compat'

/** Anthropic Messages 协议。 */
export const ADAPTER_ANTHROPIC = 'anthropic'

/** Google Gemini generateContent 协议。 */
export const ADAPTER_GEMINI = 'gemini'

export const providerCapabilities = ['chat', 'speech', 'transcription'] as const

export type ProviderCapability = typeof providerCapabilities[number]

/** 用途分组的显示信息，列表页按它分页签。 */
export const providerTaskGroups: Array<{ id: ProviderCapability, label: string }> = [
  { id: 'chat', label: '对话' },
  { id: 'speech', label: '朗读' },
  { id: 'transcription', label: '转写' },
]

export const providerSchema = z.object({
  id: z.string().min(1, '缺少标识'),
  label: z.string().min(1, '请填写名称'),
  // 自定义供应商允许先留空，由详情页填写，因此这里只约束“填了就要合法”。
  baseUrl: z.union([z.literal(''), z.url('请填写合法的接口地址')]),
  apiKey: z.string(),
  capabilities: z.array(z.enum(providerCapabilities)).min(1, '至少选择一种用途'),
  /** 手动添加的供应商：接口地址可编辑。预置供应商没有这个标记。 */
  custom: z.boolean().optional(),
  /** 通信协议。缺省按 OpenAI 兼容处理，保证旧配置可用。 */
  adapter: z.string().optional(),
})

export type Provider = z.infer<typeof providerSchema>

/** 预置提供商：名称、接口地址、协议与支持的用途。地址由预置固定，界面不提供修改。 */
export interface ProviderPreset {
  id: string
  label: string
  description: string
  baseUrl: string
  capabilities: ProviderCapability[]
  adapter: string
}

export const providerPresets: ProviderPreset[] = [
  {
    id: 'preset-openai',
    label: 'OpenAI',
    description: '官方接口，对话、朗读与转写。',
    baseUrl: 'https://api.openai.com/v1',
    capabilities: ['chat', 'speech', 'transcription'],
    adapter: ADAPTER_OPENAI,
  },
  {
    id: 'preset-anthropic',
    label: 'Claude',
    description: 'Anthropic 官方协议，仅对话。',
    baseUrl: 'https://api.anthropic.com',
    capabilities: ['chat'],
    adapter: ADAPTER_ANTHROPIC,
  },
  {
    id: 'preset-gemini',
    label: 'Gemini',
    description: 'Google 官方协议，仅对话。',
    baseUrl: 'https://generativelanguage.googleapis.com',
    capabilities: ['chat'],
    adapter: ADAPTER_GEMINI,
  },
  {
    id: 'preset-deepseek',
    label: 'DeepSeek',
    description: '兼容接口，仅对话。',
    baseUrl: 'https://api.deepseek.com/v1',
    capabilities: ['chat'],
    adapter: ADAPTER_OPENAI,
  },
  {
    id: 'preset-dashscope',
    label: '阿里百炼',
    description: '兼容接口，对话、朗读与转写。',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    capabilities: ['chat', 'speech', 'transcription'],
    adapter: ADAPTER_OPENAI,
  },
  {
    id: 'preset-volcengine',
    label: '火山方舟',
    description: '兼容接口，对话与视觉。',
    baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
    capabilities: ['chat'],
    adapter: ADAPTER_OPENAI,
  },
  {
    id: 'preset-zhipu',
    label: '智谱清言',
    description: '兼容接口，仅对话。',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    capabilities: ['chat'],
    adapter: ADAPTER_OPENAI,
  },
  {
    id: 'preset-moonshot',
    label: '月之暗面',
    description: '兼容接口，仅对话。',
    baseUrl: 'https://api.moonshot.cn/v1',
    capabilities: ['chat'],
    adapter: ADAPTER_OPENAI,
  },
  {
    id: 'preset-siliconflow',
    label: '硅基流动',
    description: '兼容接口，对话与转写。',
    baseUrl: 'https://api.siliconflow.cn/v1',
    capabilities: ['chat', 'transcription'],
    adapter: ADAPTER_OPENAI,
  },
  {
    id: 'preset-ollama',
    label: 'Ollama',
    description: '本地服务，不需要 Key。',
    baseUrl: 'http://127.0.0.1:11434/v1',
    capabilities: ['chat'],
    adapter: ADAPTER_OPENAI,
  },
]

export const defaultProviders: Provider[] = [
  {
    id: 'openai',
    label: 'OpenAI 兼容',
    baseUrl: 'https://api.openai.com/v1',
    apiKey: '',
    capabilities: ['chat', 'speech', 'transcription'],
    adapter: ADAPTER_OPENAI,
  },
]

/** 新建自定义供应商：地址与 Key 留给详情页填写。 */
export function createCustomProvider(capability: ProviderCapability): Provider {
  return {
    id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    label: '自定义供应商',
    baseUrl: '',
    apiKey: '',
    capabilities: [capability],
    custom: true,
    adapter: ADAPTER_OPENAI,
  }
}

/**
 * 接口地址是否可用。
 *
 * 自定义供应商允许先留空再慢慢填，所以空地址在 schema 里合法，
 * 但在真正发请求之前必须补上，这里单独把关。
 */
export function providerAddressValid(provider: Provider): boolean {
  return provider.baseUrl !== ''
    && providerSchema.shape.baseUrl.safeParse(provider.baseUrl).success
}

/**
 * 是否已经配置到可以对话。
 *
 * 预置供应商还需要用户填 Key；自定义供应商由用户自己声明用途，
 * 常见用法是本地服务免 Key，所以地址填好就算可用。
 */
export function providerReady(provider: Provider): boolean {
  return providerAddressValid(provider) && (provider.apiKey !== '' || provider.custom === true)
}

interface ProvidersState {
  items: Provider[]
  /** 对话使用的提供商。 */
  activeId: string | null
  /** 朗读使用的提供商，空字符串表示跟随对话。 */
  speechId: string
  /** 转写使用的提供商，空字符串表示跟随对话。 */
  transcriptionId: string
  upsert: (provider: Provider) => void
  remove: (id: string) => void
  setActive: (id: string | null) => void
  setSpeech: (id: string) => void
  setTranscription: (id: string) => void
  reset: () => void
}

/**
 * 合并已存配置。
 *
 * 旧版本没有能力标签、协议与按用途的激活项，补齐默认值再交给界面。
 */
function mergeStored(persisted: unknown, current: ProvidersState): ProvidersState {
  const saved = (persisted ?? {}) as Partial<ProvidersState>
  const items = (saved.items ?? current.items).map(item => ({
    ...item,
    capabilities: item.capabilities?.length ? item.capabilities : ['chat'] as ProviderCapability[],
    // 旧配置没有协议字段，一律按 OpenAI 兼容处理，行为与之前一致。
    adapter: item.adapter ?? ADAPTER_OPENAI,
  }))

  return {
    ...current,
    ...saved,
    items,
    activeId: saved.activeId ?? null,
    speechId: saved.speechId ?? '',
    transcriptionId: saved.transcriptionId ?? '',
  }
}

export const useProvidersStore = create<ProvidersState>()(
  persist(
    set => ({
      items: defaultProviders,
      activeId: null,
      speechId: '',
      transcriptionId: '',
      upsert: provider => set((state) => {
        const others = state.items.filter(item => item.id !== provider.id)
        // 还没填好地址的供应商不抢占当前选择，避免对话切到用不了的项。
        const activeId = state.activeId ?? (providerReady(provider) ? provider.id : null)
        return { items: [...others, provider], activeId }
      }),
      remove: id => set(state => ({
        items: state.items.filter(item => item.id !== id),
        activeId: state.activeId === id ? null : state.activeId,
        speechId: state.speechId === id ? '' : state.speechId,
        transcriptionId: state.transcriptionId === id ? '' : state.transcriptionId,
      })),
      setActive: id => set({ activeId: id }),
      setSpeech: id => set({ speechId: id }),
      setTranscription: id => set({ transcriptionId: id }),
      reset: () => set({
        items: defaultProviders,
        activeId: null,
        speechId: '',
        transcriptionId: '',
      }),
    }),
    persistOptions<ProvidersState>('providers', 1, mergeStored),
  ),
)

/** 当前激活的对话提供商，没有时返回 null。 */
export function activeProvider(): Provider | null {
  const { items, activeId } = useProvidersStore.getState()
  return items.find(item => item.id === activeId) ?? null
}

/** 某个用途可选的提供商。 */
export function providersWith(capability: ProviderCapability): Provider[] {
  return useProvidersStore.getState().items
    .filter(item => item.capabilities.includes(capability))
}

/**
 * 按用途取提供商。
 *
 * 先取单独指定的提供商，再取第一个支持该用途的提供商，
 * 最后退回对话提供商。这样对话提供商不支持语音时不会误用它。
 */
function providerForTask(capability: ProviderCapability, id: string): Provider | null {
  const items = useProvidersStore.getState().items
  return items.find(item => item.id === id)
    ?? items.find(item => item.capabilities.includes(capability))
    ?? activeProvider()
}

/** 朗读提供商，未单独指定时取第一个支持朗读的提供商。 */
export function speechProvider(): Provider | null {
  return providerForTask('speech', useProvidersStore.getState().speechId)
}

/** 转写提供商，未单独指定时取第一个支持转写的提供商。 */
export function transcriptionProvider(): Provider | null {
  return providerForTask('transcription', useProvidersStore.getState().transcriptionId)
}
