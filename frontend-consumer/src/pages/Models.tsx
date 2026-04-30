import { useEffect, useState } from 'react'
import { Search } from 'lucide-react'
import client from '../api/client'
import { ProviderLogo } from '../components/ProviderLogo'

interface ModelInfo {
  id: string
  name: string
  provider: string
  description: string
  context_window: number
  input_price: number
  output_price: number
  tags: string[]
  released: number  // YYYYMM
  available: boolean
}

const TAG_COLOR: Record<string, string> = {
  '推荐': 'bg-indigo-100 text-indigo-700',
  '旗舰': 'bg-purple-100 text-purple-700',
  '快速': 'bg-green-100 text-green-700',
  '经济': 'bg-yellow-100 text-yellow-700',
  '多模态': 'bg-blue-100 text-blue-700',
  '推理': 'bg-rose-100 text-rose-700',
  '编程': 'bg-cyan-100 text-cyan-700',
  '写作': 'bg-pink-100 text-pink-700',
  '国产': 'bg-red-100 text-red-700',
  '中文': 'bg-orange-100 text-orange-700',
  '长上下文': 'bg-teal-100 text-teal-700',
  '超长上下文': 'bg-teal-100 text-teal-700',
  '嵌入': 'bg-gray-100 text-gray-600',
  '数学': 'bg-amber-100 text-amber-700',
  '免费': 'bg-emerald-100 text-emerald-700',
}

function formatCtx(n: number) {
  if (!n) return '-'
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000) return `${Math.round(n / 1_000)}K`
  return String(n)
}

// context_window > 0 means we have registry data; otherwise prices are also unknown
function formatPrice(price: number, hasData: boolean) {
  if (!hasData) return { text: '-', cls: 'text-gray-400' }
  if (price === 0) return { text: '免费', cls: 'text-emerald-600' }
  return { text: `$${price}`, cls: 'text-gray-700' }
}

const ALL_PROVIDERS = ['全部', 'OpenAI', 'Anthropic', 'Google', 'DeepSeek', 'Meta', 'Mistral', '阿里云', '字节跳动', '智谱 AI', '月之暗面', '其他']

export default function Models() {
  const [models, setModels] = useState<ModelInfo[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [provider, setProvider] = useState('全部')
  const [view, setView] = useState<'table' | 'card'>('table')

  useEffect(() => {
    client.get('/user/models').then(r => setModels(r.data.data || [])).finally(() => setLoading(false))
  }, [])

  const filtered = models
    .filter(m => {
      if (provider !== '全部' && m.provider !== provider) return false
      if (search && !m.name.toLowerCase().includes(search.toLowerCase()) &&
          !m.id.toLowerCase().includes(search.toLowerCase())) return false
      return true
    })
    .sort((a, b) => (b.released || 0) - (a.released || 0))

  // Group by provider for table view (order preserved from sort above)
  const grouped = filtered.reduce<Record<string, ModelInfo[]>>((acc, m) => {
    if (!acc[m.provider]) acc[m.provider] = []
    acc[m.provider].push(m)
    return acc
  }, {})

  return (
    <div className="space-y-5">
      {/* Header */}
      <div>
        <h2 className="text-2xl font-bold text-gray-800">模型列表</h2>
        <p className="text-sm text-gray-400 mt-0.5">
          共 {models.length} 个模型
        </p>
      </div>

      {/* Filter bar */}
      <div className="bg-white rounded-2xl shadow-sm p-4 space-y-3">
        <div className="flex gap-3 items-center">
          {/* Search */}
          <div className="relative flex-1">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="搜索模型名称…"
              className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300"
            />
          </div>
          {/* View toggle */}
          <div className="hidden md:flex border border-gray-200 rounded-xl overflow-hidden flex-shrink-0">
            {(['table', 'card'] as const).map(v => (
              <button key={v} onClick={() => setView(v)}
                className={`px-3 py-2 text-sm font-medium transition-colors ${
                  view === v ? 'bg-indigo-600 text-white' : 'text-gray-500 hover:bg-gray-50'
                }`}>
                {v === 'table' ? '表格' : '卡片'}
              </button>
            ))}
          </div>
        </div>

        {/* Provider tabs */}
        <div className="flex gap-1.5 overflow-x-auto pb-0.5">
          {ALL_PROVIDERS.map(p => (
            <button key={p} onClick={() => setProvider(p)}
              className={`flex-shrink-0 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                provider === p ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              }`}>
              {p !== '全部' && <ProviderLogo provider={p} size={16} className="mr-1 inline-flex align-middle" />}
              {p}
            </button>
          ))}
        </div>
      </div>

      {/* Content */}
      {loading ? (
        <div className="space-y-2">
          {[1,2,3,4].map(i => <div key={i} className="h-14 bg-gray-100 rounded-xl animate-pulse" />)}
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-20 bg-white rounded-2xl shadow-sm">
          <p className="text-gray-400">没有找到匹配的模型</p>
        </div>
      ) : view === 'table' ? (
        /* ── Table view ── */
        <div className="space-y-6">
          {Object.entries(grouped).map(([prov, list]) => (
            <div key={prov} className="bg-white rounded-2xl shadow-sm overflow-hidden">
              {/* Provider header */}
              <div className="flex items-center gap-2 px-5 py-3 border-b border-gray-50 bg-gray-50/50">
                <ProviderLogo provider={prov} size={22} />
                <span className="font-semibold text-gray-700">{prov}</span>
                <span className="text-xs text-gray-400 ml-1">{list.length} 个模型</span>
              </div>

              {/* Table header (desktop) */}
              <div className="hidden md:grid grid-cols-[2fr_1fr_1.2fr_1.2fr_100px] gap-4 px-5 py-2.5 text-xs font-medium text-gray-400 border-b border-gray-50">
                <span>模型</span>
                <span>上下文</span>
                <span>输入价格 / 百万 token</span>
                <span>输出价格 / 百万 token</span>
                <span>状态</span>
              </div>

              {/* Rows */}
              {list.map((m, i) => (
                <div key={m.id}
                  className={`flex flex-col md:grid md:grid-cols-[2fr_1fr_1.2fr_1.2fr_100px] gap-2 md:gap-4 px-5 py-4 ${
                    i < list.length - 1 ? 'border-b border-gray-50' : ''
                  }`}>

                  {/* Name + tags */}
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-gray-800 text-sm">{m.name}</span>
                      {m.tags?.slice(0, 2).map(tag => (
                        <span key={tag} className={`text-xs px-1.5 py-0.5 rounded-full ${TAG_COLOR[tag] || 'bg-gray-100 text-gray-500'}`}>
                          {tag}
                        </span>
                      ))}
                    </div>
                    <p className="text-xs text-gray-400 mt-0.5 hidden md:block">{m.description}</p>
                    <code className="text-xs text-gray-300 mt-0.5 hidden md:block">{m.id}</code>
                  </div>

                  {/* Context */}
                  <div className="flex md:block items-center gap-2">
                    <span className="text-xs text-gray-400 md:hidden">上下文：</span>
                    <span className="text-sm font-medium text-gray-700">{formatCtx(m.context_window)}</span>
                  </div>

                  {/* Input price */}
                  <div className="flex md:block items-center gap-2">
                    <span className="text-xs text-gray-400 md:hidden">输入：</span>
                    {(() => { const p = formatPrice(m.input_price, m.context_window > 0); return <span className={`text-sm font-medium ${p.cls}`}>{p.text}</span> })()}
                  </div>

                  {/* Output price */}
                  <div className="flex md:block items-center gap-2">
                    <span className="text-xs text-gray-400 md:hidden">输出：</span>
                    {(() => { const p = formatPrice(m.output_price, m.context_window > 0); return <span className={`text-sm font-medium ${p.cls}`}>{p.text}</span> })()}
                  </div>

                  {/* Status */}
                  <div>
                    {m.available
                      ? <span className="inline-flex items-center gap-1 text-xs bg-green-50 text-green-600 px-2.5 py-1 rounded-full font-medium">
                          <span className="w-1.5 h-1.5 rounded-full bg-green-500 inline-block" /> 可用
                        </span>
                      : <span className="inline-flex items-center gap-1 text-xs bg-gray-100 text-gray-400 px-2.5 py-1 rounded-full">
                          <span className="w-1.5 h-1.5 rounded-full bg-gray-300 inline-block" /> 未配置
                        </span>
                    }
                  </div>
                </div>
              ))}
            </div>
          ))}
        </div>
      ) : (
        /* ── Card view ── */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map(m => (
            <div key={m.id} className={`bg-white rounded-2xl shadow-sm p-5 hover:shadow-md transition-shadow border-2 ${
              m.available ? 'border-transparent' : 'border-transparent opacity-70'
            }`}>
              <div className="flex items-start justify-between mb-3">
                <div className="flex items-center gap-2">
                  <ProviderLogo provider={m.provider} size={32} />
                  <div>
                    <p className="font-semibold text-gray-800 text-sm">{m.name}</p>
                    <p className="text-xs text-gray-400">{m.provider}</p>
                  </div>
                </div>
                {m.available
                  ? <span className="text-xs bg-green-50 text-green-600 px-2 py-0.5 rounded-full">可用</span>
                  : <span className="text-xs bg-gray-100 text-gray-400 px-2 py-0.5 rounded-full">未配置</span>
                }
              </div>

              <p className="text-xs text-gray-500 mb-3 leading-relaxed line-clamp-2">{m.description}</p>

              <div className="flex flex-wrap gap-1.5 mb-3">
                {m.tags?.map(tag => (
                  <span key={tag} className={`text-xs px-1.5 py-0.5 rounded-full ${TAG_COLOR[tag] || 'bg-gray-100 text-gray-500'}`}>
                    {tag}
                  </span>
                ))}
              </div>

              <div className="grid grid-cols-3 gap-2 pt-3 border-t border-gray-50 text-center">
                <div>
                  <p className="text-xs text-gray-400">上下文</p>
                  <p className="text-sm font-semibold text-gray-700 mt-0.5">{formatCtx(m.context_window)}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-400">输入</p>
                  {(() => { const p = formatPrice(m.input_price, m.context_window > 0); return <p className={`text-sm font-semibold mt-0.5 ${p.cls}`}>{p.text}</p> })()}
                </div>
                <div>
                  <p className="text-xs text-gray-400">输出</p>
                  {(() => { const p = formatPrice(m.output_price, m.context_window > 0); return <p className={`text-sm font-semibold mt-0.5 ${p.cls}`}>{p.text}</p> })()}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
