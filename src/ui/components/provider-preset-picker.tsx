/**
 * 预置提供商卡片。
 *
 * 只显示支持当前用途的预置，点击即添加并进入详情页补 Key。
 * 已经保存过的预置显示「已配置」，点开已有的提供商。
 * 末尾固定一张「自定义」卡片，用来接入预置之外的服务。
 */

import {
  providerPresets,
  providerReady,
  type Provider,
  type ProviderCapability,
  type ProviderPreset,
} from '@/config/domains/providers'

interface ProviderPresetPickerProps {
  capability: ProviderCapability
  providers: Provider[]
  onOpen: (preset: ProviderPreset) => void
  /** 新建一个支持当前用途的自定义供应商。 */
  onCustom: () => void
}

export function ProviderPresetPicker(props: ProviderPresetPickerProps) {
  const presets = providerPresets.filter(preset => preset.capabilities.includes(props.capability))

  /** 预置已保存过时，用它的地址判断。 */
  const saved = (preset: ProviderPreset) => props.providers.find(item => item.baseUrl === preset.baseUrl)

  return (
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      {presets.map((preset) => {
        const existing = saved(preset)

        return (
          <button
            key={preset.id}
            type="button"
            onClick={() => props.onOpen(preset)}
            className="flex flex-col gap-1 rounded-lg border p-3 text-left transition hover:bg-muted"
          >
            <span className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{existing?.label ?? preset.label}</span>
              {existing && providerReady(existing)
                ? (
                    <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] text-emerald-600">
                      已配置
                    </span>
                  )
                : null}
            </span>
            <span className="text-xs text-muted-foreground">{preset.description}</span>
            <span className="truncate text-xs text-muted-foreground">{preset.baseUrl}</span>
          </button>
        )
      })}

      {/* 预置覆盖不到的服务走这里，地址由用户自己填。 */}
      <button
        type="button"
        onClick={props.onCustom}
        className="flex flex-col gap-1 rounded-lg border border-dashed p-3 text-left transition hover:bg-muted"
      >
        <span className="font-medium">自定义供应商</span>
        <span className="text-xs text-muted-foreground">预置之外的服务，手动填写接口地址。</span>
      </button>
    </div>
  )
}
