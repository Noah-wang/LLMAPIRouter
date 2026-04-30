import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import client from '../api/client'

export default function Login() {
  const [tab, setTab] = useState<'login' | 'register'>('login')
  const [form, setForm] = useState({ username: '', password: '', email: '', device_id: '' })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [settings, setSettings] = useState<{ allow_register?: boolean }>({})
  const navigate = useNavigate()

  useState(() => {
    client.get('/settings/public').then(r => setSettings(r.data)).catch(() => {})
  })

  const handle = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const endpoint = tab === 'login' ? '/auth/login' : '/auth/register'
      const payload = tab === 'login' ? { ...form, scope: 'user' } : form
      const { data } = await client.post(endpoint, payload)
      localStorage.setItem('token', data.token)
      localStorage.setItem('user', JSON.stringify(data.user))
      navigate('/home')
    } catch (err: any) {
      setError(err.response?.data?.error || '操作失败，请重试')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-indigo-500 via-purple-500 to-pink-500 flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-sm p-8">
        {/* Logo */}
        <div className="text-center mb-8">
          <div className="text-6xl mb-3">🦀</div>
          <h1 className="text-2xl font-bold text-gray-800">Claw API</h1>
          <p className="text-gray-400 text-sm mt-1">您的专属 AI 接口服务</p>
        </div>

        {/* Tabs */}
        <div className="flex bg-gray-100 rounded-xl p-1 mb-6">
          {(['login', 'register'] as const).map(t => (
            <button
              key={t}
              onClick={() => { setTab(t); setError('') }}
              className={`flex-1 py-2 rounded-lg text-sm font-medium transition-all ${
                tab === t ? 'bg-white text-indigo-600 shadow-sm' : 'text-gray-500'
              }`}
            >
              {t === 'login' ? '登录' : '注册'}
            </button>
          ))}
        </div>

        <form onSubmit={handle} className="space-y-4">
          <div>
            <label className="block text-sm text-gray-600 mb-1.5">用户名</label>
            <input
              type="text"
              required
              value={form.username}
              onChange={e => setForm(f => ({ ...f, username: e.target.value }))}
              className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-indigo-300 text-gray-800"
              placeholder="输入用户名"
            />
          </div>

          {tab === 'register' && (
            <div>
              <label className="block text-sm text-gray-600 mb-1.5">邮箱（选填）</label>
              <input
                type="email"
                value={form.email}
                onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
                className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-indigo-300 text-gray-800"
                placeholder="your@email.com"
              />
            </div>
          )}

          {tab === 'register' && (
            <div>
              <label className="block text-sm text-gray-600 mb-1.5">机器码（选填）</label>
              <input
                type="text"
                value={form.device_id}
                onChange={e => setForm(f => ({ ...f, device_id: e.target.value }))}
                className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-indigo-300 text-gray-800"
                placeholder="填写 OpenClaw 硬件码 / device_id"
              />
            </div>
          )}

          <div>
            <label className="block text-sm text-gray-600 mb-1.5">密码</label>
            <input
              type="password"
              required
              value={form.password}
              onChange={e => setForm(f => ({ ...f, password: e.target.value }))}
              className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-indigo-300 text-gray-800"
              placeholder={tab === 'register' ? '至少 6 位' : '输入密码'}
            />
          </div>

          {error && (
            <div className="bg-red-50 border border-red-200 text-red-600 text-sm px-4 py-3 rounded-xl">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-xl transition-colors disabled:opacity-60"
          >
            {loading ? '处理中…' : tab === 'login' ? '登录' : '注册账号'}
          </button>
        </form>

        {tab === 'register' && !settings.allow_register && (
          <p className="text-center text-sm text-gray-400 mt-4">当前暂未开放注册，请联系管理员</p>
        )}
      </div>
    </div>
  )
}
