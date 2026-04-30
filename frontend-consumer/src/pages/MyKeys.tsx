import { useEffect, useState } from 'react'
import { Plus, Copy, Trash2, Eye, EyeOff, CheckCircle, ChevronDown, ChevronUp, Search, X } from 'lucide-react'
import client from '../api/client'
import { ProviderLogo } from '../components/ProviderLogo'

function maskKey(key: string) {
  return key.slice(0, 10) + '••••••••••••••••' + key.slice(-4)
}

interface ModelInfo {
  id: string
  name: string
  provider: string
  description: string
  context_window: number
  max_output: number
  input_price: number
  output_price: number
  tags: string[]
  available: boolean
}


const TAG_COLOR: Record<string, string> = {
  '推荐':      'bg-indigo-100 text-indigo-700',
  '旗舰':      'bg-purple-100 text-purple-700',
  '快速':      'bg-green-100 text-green-700',
  '经济':      'bg-yellow-100 text-yellow-700',
  '多模态':    'bg-blue-100 text-blue-700',
  '推理':      'bg-rose-100 text-rose-700',
  '编程':      'bg-cyan-100 text-cyan-700',
  '写作':      'bg-pink-100 text-pink-700',
  '国产':      'bg-red-100 text-red-700',
  '中文':      'bg-orange-100 text-orange-700',
  '长上下文':  'bg-teal-100 text-teal-700',
  '超长上下文':'bg-teal-100 text-teal-700',
  '嵌入':      'bg-gray-100 text-gray-600',
  '向量':      'bg-gray-100 text-gray-600',
  '数学':      'bg-amber-100 text-amber-700',
  '免费':      'bg-emerald-100 text-emerald-700',
}

function formatCtx(n: number) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000) return `${Math.round(n / 1_000)}K`
  return String(n)
}

function priceLabel(m: ModelInfo) {
  if (m.input_price === 0 && m.output_price === 0) return '免费'
  return `$${m.input_price} / $${m.output_price}`
}

const ALL_PROVIDERS = ['全部', 'OpenAI', 'Anthropic', 'Google', 'DeepSeek', '阿里云', '字节跳动', '智谱 AI']

export default function MyKeys() {
  const [keys, setKeys] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [showModal, setShowModal] = useState(false)
  const [newName, setNewName] = useState('')
  const [selectedModels, setSelectedModels] = useState<string[]>([])
  const [allModels, setAllModels] = useState<ModelInfo[]>([])
  const [modelsLoading, setModelsLoading] = useState(false)
  const [creating, setCreating] = useState(false)
  const [visibleIds, setVisibleIds] = useState<Set<number>>(new Set())
  const [copiedId, setCopiedId] = useState<number | null>(null)
  const [deleteId, setDeleteId] = useState<number | null>(null)
  const [expandedId, setExpandedId] = useState<number | null>(null)
  const [modelSearch, setModelSearch] = useState('')
  const [providerFilter, setProviderFilter] = useState('全部')
  const [onlyAvailable, setOnlyAvailable] = useState(false)

  const fetchKeys = () => {
    setLoading(true)
    client.get('/user/tokens').then(r => setKeys(r.data.data || [])).finally(() => setLoading(false))
  }

  const fetchModels = () => {
    setModelsLoading(true)
    client.get('/user/models').then(r => setAllModels(r.data.data || [])).finally(() => setModelsLoading(false))
  }

  useEffect(() => { fetchKeys() }, [])

  const openModal = () => {
    setNewName('')
    setSelectedModels([])
    setModelSearch('')
    setProviderFilter('全部')
    setOnlyAvailable(false)
    setShowModal(true)
    fetchModels()
  }

  const handleCreate = async () => {
    setCreating(true)
    try {
      await client.post('/user/tokens', {
        name: newName || '我的密钥',
        models: selectedModels.length > 0 ? selectedModels.join(',') : '',
      })
      setShowModal(false)
      fetchKeys()
    } finally {
      setCreating(false)
    }
  }

  const handleCopy = (key: any) => {
    navigator.clipboard.writeText(key.key)
    setCopiedId(key.id)
    setTimeout(() => setCopiedId(null), 2000)
  }

  const handleDelete = async (id: number) => {
    await client.delete(`/user/tokens/${id}`)
    setDeleteId(null)
    fetchKeys()
  }

  const toggleVisible = (id: number) => {
    setVisibleIds(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n })
  }

  const toggleModel = (id: string) => {
    setSelectedModels(prev => prev.includes(id) ? prev.filter(m => m !== id) : [...prev, id])
  }

  const selectAllModels = () => {
    setSelectedModels(Array.from(new Set(allModels.map(m => m.id))))
  }

  const filteredModels = allModels.filter(m => {
    if (onlyAvailable && !m.available) return false
    if (providerFilter !== '全部' && m.provider !== providerFilter) return false
    if (modelSearch && !m.id.toLowerCase().includes(modelSearch.toLowerCase()) &&
        !m.name.toLowerCase().includes(modelSearch.toLowerCase())) return false
    return true
  })

  const availableCount = allModels.filter(m => m.available).length

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-gray-800">我的密钥</h2>
          <p className="text-sm text-gray-400 mt-0.5">用密钥在支持 OpenAI 格式的应用中调用 AI</p>
        </div>
        <button
          onClick={openModal}
          className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-5 py-2.5 rounded-xl text-sm font-medium transition-colors shadow-sm"
        >
          <Plus size={16} /> 新建密钥
        </button>
      </div>

      {/* Key cards */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2].map(i => <div key={i} className="h-44 bg-gray-100 rounded-2xl animate-pulse" />)}
        </div>
      ) : keys.length === 0 ? (
        <div className="text-center py-24 bg-white rounded-2xl shadow-sm">
          <div className="text-5xl mb-3">🔑</div>
          <p className="text-gray-500 font-medium text-lg">还没有密钥</p>
          <p className="text-gray-400 text-sm mt-1">点击「新建密钥」开始使用</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {keys.map(key => (
            <div key={key.id} className="bg-white rounded-2xl shadow-sm overflow-hidden hover:shadow-md transition-shadow">
              <div className="p-5">
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-2">
                    <div className={`w-2 h-2 rounded-full ${key.status === 1 ? 'bg-green-400' : 'bg-gray-300'}`} />
                    <span className="font-semibold text-gray-800">{key.name}</span>
                  </div>
                  <span className={`text-xs px-2 py-1 rounded-full ${key.status === 1 ? 'bg-green-50 text-green-600' : 'bg-gray-100 text-gray-400'}`}>
                    {key.status === 1 ? '使用中' : '已停用'}
                  </span>
                </div>
                <div className="bg-gray-50 rounded-xl px-3 py-2.5 flex items-center gap-2 mb-4">
                  <code className="flex-1 text-xs text-gray-600 break-all font-mono leading-relaxed">
                    {visibleIds.has(key.id) ? key.key : maskKey(key.key)}
                  </code>
                  <button onClick={() => toggleVisible(key.id)} className="text-gray-400 hover:text-gray-600 flex-shrink-0">
                    {visibleIds.has(key.id) ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
                <div className="mb-4">
                  <div className="flex justify-between text-xs text-gray-400 mb-1.5">
                    <span>已使用</span>
                    <span>${(key.used_quota / 1_000_000).toFixed(4)}{key.quota > 0 ? ` / $${(key.quota / 1_000_000).toFixed(4)}` : '（不限）'}</span>
                  </div>
                  {key.quota > 0 && (
                    <div className="bg-gray-100 rounded-full h-1.5">
                      <div className="bg-indigo-500 h-1.5 rounded-full" style={{ width: `${Math.min(100, (key.used_quota / key.quota) * 100)}%` }} />
                    </div>
                  )}
                </div>
                {key.models ? (
                  <div className="mb-4">
                    <button onClick={() => setExpandedId(expandedId === key.id ? null : key.id)}
                      className="flex items-center gap-1 text-xs text-gray-400 hover:text-gray-600 mb-1.5">
                      {expandedId === key.id ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                      可用模型（{key.models.split(',').length} 个）
                    </button>
                    {expandedId === key.id && (
                      <div className="flex flex-wrap gap-1.5">
                        {key.models.split(',').map((m: string) => (
                          <span key={m} className="text-xs bg-indigo-50 text-indigo-600 px-2 py-0.5 rounded-full">{m.trim()}</span>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-gray-400 mb-4">可用模型：全部</p>
                )}
                <div className="flex gap-2">
                  <button onClick={() => handleCopy(key)}
                    className={`flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-sm font-medium transition-all ${
                      copiedId === key.id ? 'bg-green-50 text-green-600' : 'bg-indigo-50 text-indigo-600 hover:bg-indigo-100'
                    }`}>
                    {copiedId === key.id ? <><CheckCircle size={15} /> 已复制</> : <><Copy size={15} /> 复制密钥</>}
                  </button>
                  <button onClick={() => setDeleteId(key.id)}
                    className="px-4 py-2.5 rounded-xl text-sm text-red-400 bg-red-50 hover:bg-red-100 transition-colors">
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ── Create modal ── */}
      {showModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={() => setShowModal(false)}>
          <div className="bg-white w-full max-w-2xl rounded-2xl shadow-2xl max-h-[90vh] flex flex-col" onClick={e => e.stopPropagation()}>

            {/* Modal header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
              <div>
                <h3 className="text-lg font-bold text-gray-800">新建密钥</h3>
                <p className="text-xs text-gray-400 mt-0.5">
                  {selectedModels.length === 0 ? '未选择模型 = 不限，可使用全部模型' : `已选 ${selectedModels.length} 个模型`}
                </p>
              </div>
              <button onClick={() => setShowModal(false)} className="text-gray-400 hover:text-gray-600">
                <X size={20} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto">
              {/* Key name */}
              <div className="px-6 py-4 border-b border-gray-50">
                <label className="block text-sm font-medium text-gray-600 mb-2">密钥名称</label>
                <input
                  autoFocus
                  value={newName}
                  onChange={e => setNewName(e.target.value)}
                  placeholder="例：我的项目"
                  className="w-full px-4 py-2.5 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-indigo-300 text-sm"
                />
              </div>

              {/* Filter bar */}
              <div className="px-6 py-3 border-b border-gray-50 space-y-3">
                <div className="flex items-center gap-3">
                  {/* Search */}
                  <div className="relative flex-1">
                    <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input
                      value={modelSearch}
                      onChange={e => setModelSearch(e.target.value)}
                      placeholder="搜索模型…"
                      className="w-full pl-9 pr-3 py-2 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300"
                    />
                  </div>
                  {/* Available toggle */}
                  <button
                    onClick={() => setOnlyAvailable(!onlyAvailable)}
                    className={`flex-shrink-0 px-3 py-2 rounded-xl text-xs font-medium border transition-colors ${
                      onlyAvailable ? 'bg-green-50 text-green-600 border-green-200' : 'text-gray-500 border-gray-200 hover:bg-gray-50'
                    }`}
                  >
                    仅可用（{availableCount}）
                  </button>
                  <button
                    onClick={selectAllModels}
                    disabled={modelsLoading || allModels.length === 0 || selectedModels.length === allModels.length}
                    className="flex-shrink-0 px-3 py-2 rounded-xl text-xs font-medium border border-indigo-200 text-indigo-600 hover:bg-indigo-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  >
                    全选模型
                  </button>
                  {/* Clear */}
                  {selectedModels.length > 0 && (
                    <button onClick={() => setSelectedModels([])} className="text-xs text-indigo-500 hover:text-indigo-700 flex-shrink-0">
                      清除全部
                    </button>
                  )}
                </div>

                {/* Provider tabs */}
                <div className="flex gap-1.5 overflow-x-auto pb-0.5">
                  {ALL_PROVIDERS.map(p => (
                    <button
                      key={p}
                      onClick={() => setProviderFilter(p)}
                      className={`flex-shrink-0 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                        providerFilter === p ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                      }`}
                    >
                      {p !== '全部' && <ProviderLogo provider={p} size={16} className="mr-1 inline-flex align-middle" />}
                      {p}
                    </button>
                  ))}
                </div>
              </div>

              {/* Model grid */}
              <div className="px-6 py-4">
                {modelsLoading ? (
                  <div className="text-center py-10 text-gray-400 text-sm">加载模型列表中…</div>
                ) : filteredModels.length === 0 ? (
                  <div className="text-center py-10 text-gray-400 text-sm">没有找到匹配的模型</div>
                ) : (
                  <div className="space-y-2">
                    {filteredModels.map(m => {
                      const checked = selectedModels.includes(m.id)
                      return (
                        <div
                          key={m.id}
                          onClick={() => toggleModel(m.id)}
                          className={`flex items-start gap-3 p-3 rounded-xl cursor-pointer transition-all border ${
                            checked
                              ? 'bg-indigo-50 border-indigo-200'
                              : m.available
                              ? 'border-transparent hover:bg-gray-50 hover:border-gray-200'
                              : 'border-transparent opacity-50 hover:bg-gray-50'
                          }`}
                        >
                          {/* Checkbox */}
                          <div className={`mt-0.5 w-4 h-4 rounded flex items-center justify-center flex-shrink-0 border-2 transition-colors ${
                            checked ? 'bg-indigo-600 border-indigo-600' : 'border-gray-300'
                          }`}>
                            {checked && (
                              <svg className="w-2.5 h-2.5 text-white" fill="none" viewBox="0 0 10 8">
                                <path d="M1 4l3 3 5-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                              </svg>
                            )}
                          </div>

                          {/* Provider icon */}
                          <ProviderLogo provider={m.provider} size={28} className="flex-shrink-0 mt-0.5" />

                          {/* Info */}
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap mb-1">
                              <span className="text-sm font-semibold text-gray-800">{m.name}</span>
                              {m.available
                                ? <span className="text-xs bg-green-50 text-green-600 px-1.5 py-0.5 rounded-full">可用</span>
                                : <span className="text-xs bg-gray-100 text-gray-400 px-1.5 py-0.5 rounded-full">未配置</span>
                              }
                              {m.tags?.slice(0, 3).map(tag => (
                                <span key={tag} className={`text-xs px-1.5 py-0.5 rounded-full ${TAG_COLOR[tag] || 'bg-gray-100 text-gray-500'}`}>
                                  {tag}
                                </span>
                              ))}
                            </div>
                            <p className="text-xs text-gray-400 mb-1.5 leading-relaxed">{m.description}</p>
                            <div className="flex items-center gap-3 text-xs text-gray-400">
                              <span>上下文 {formatCtx(m.context_window)}</span>
                              <span>·</span>
                              <span>{priceLabel(m)} / 百万 token</span>
                            </div>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Footer */}
            <div className="px-6 py-4 border-t border-gray-100 flex gap-3 items-center">
              <span className="text-sm text-gray-400 flex-1">
                {selectedModels.length === 0 ? '不限模型（全部可用）' : `已选 ${selectedModels.length} 个模型`}
              </span>
              <button onClick={() => setShowModal(false)}
                className="px-5 py-2.5 rounded-xl border border-gray-200 text-gray-600 text-sm font-medium hover:bg-gray-50 transition-colors">
                取消
              </button>
              <button onClick={handleCreate} disabled={creating}
                className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium disabled:opacity-60 transition-colors">
                {creating ? '创建中…' : '创建密钥'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete confirm */}
      {deleteId && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl p-6 w-full max-w-sm shadow-2xl">
            <h3 className="text-lg font-bold text-gray-800 mb-2">确认删除？</h3>
            <p className="text-gray-500 text-sm mb-6">删除后此密钥立即失效，无法恢复。</p>
            <div className="flex gap-3">
              <button onClick={() => setDeleteId(null)}
                className="flex-1 py-3 rounded-xl border border-gray-200 text-gray-600 font-medium">取消</button>
              <button onClick={() => handleDelete(deleteId)}
                className="flex-1 py-3 rounded-xl bg-red-500 hover:bg-red-600 text-white font-medium">确认删除</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
