import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { LogOut, ExternalLink, Gift, Cpu, Link, Unlink } from 'lucide-react'
import client from '../api/client'

export default function Profile() {
  const [user, setUser] = useState<any>(JSON.parse(localStorage.getItem('user') || '{}'))
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState({ display_name: '', email: '', old_password: '', password: '' })
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState('')
  const navigate = useNavigate()

  // Device binding
  const [deviceInput, setDeviceInput] = useState('')
  const [deviceMsg, setDeviceMsg] = useState<{ text: string; ok: boolean } | null>(null)
  const [deviceLoading, setDeviceLoading] = useState(false)

  useEffect(() => {
    client.get('/user/profile').then(r => {
      setUser(r.data)
      setForm(f => ({ ...f, display_name: r.data.display_name || '', email: r.data.email || '' }))
    })
  }, [])

  const refreshUser = async () => {
    const r = await client.get('/user/profile')
    setUser(r.data)
    localStorage.setItem('user', JSON.stringify(r.data))
  }

  const handleBind = async () => {
    if (!deviceInput.trim()) return
    setDeviceLoading(true)
    setDeviceMsg(null)
    try {
      await client.post('/user/device/bind', { device_id: deviceInput.trim() })
      setDeviceMsg({ text: '绑定成功', ok: true })
      setDeviceInput('')
      await refreshUser()
    } catch (e: any) {
      setDeviceMsg({ text: e.response?.data?.error || '绑定失败', ok: false })
    } finally {
      setDeviceLoading(false)
    }
  }

  const handleUnbind = async () => {
    setDeviceLoading(true)
    setDeviceMsg(null)
    try {
      await client.delete('/user/device/bind')
      setDeviceMsg({ text: '已解绑', ok: true })
      await refreshUser()
    } catch (e: any) {
      setDeviceMsg({ text: e.response?.data?.error || '解绑失败', ok: false })
    } finally {
      setDeviceLoading(false)
    }
  }

  const handleSave = async () => {
    setSaving(true)
    setMsg('')
    try {
      await client.put('/user/profile', form)
      setMsg('保存成功')
      setEditing(false)
      await refreshUser()
    } catch (e: any) {
      setMsg(e.response?.data?.error || '保存失败')
    } finally {
      setSaving(false)
    }
  }

  const logout = () => {
    localStorage.clear()
    navigate('/login')
  }

  const quotaLeft = (user.quota || 0) - (user.used_quota || 0)

  return (
    <div className="p-4 space-y-4">
      {/* Avatar section */}
      <div className="bg-gradient-to-br from-indigo-500 to-purple-600 rounded-3xl p-6 text-white text-center">
        <div className="w-16 h-16 bg-white/20 rounded-2xl flex items-center justify-center text-3xl mx-auto mb-3">
          {(user.display_name || user.username || '?')[0].toUpperCase()}
        </div>
        <p className="text-lg font-bold">{user.display_name || user.username}</p>
        <p className="text-indigo-200 text-sm">@{user.username}</p>
        <div className="mt-3 inline-block bg-white/20 rounded-full px-3 py-1 text-xs">
          剩余余额 ${(quotaLeft / 1_000_000).toFixed(4)}
        </div>
      </div>

      {/* Info / Edit */}
      <div className="bg-white rounded-2xl shadow-sm overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-50">
          <span className="text-sm font-semibold text-gray-700">个人信息</span>
          <button onClick={() => setEditing(!editing)} className="text-indigo-500 text-sm">
            {editing ? '取消' : '编辑'}
          </button>
        </div>

        {editing ? (
          <div className="p-4 space-y-3">
            <div>
              <label className="text-xs text-gray-400 block mb-1">昵称</label>
              <input value={form.display_name} onChange={e => setForm(f => ({ ...f, display_name: e.target.value }))}
                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300" />
            </div>
            <div>
              <label className="text-xs text-gray-400 block mb-1">邮箱</label>
              <input type="email" value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300" />
            </div>
            <div className="border-t border-gray-100 pt-3">
              <p className="text-xs text-gray-400 mb-2">修改密码（不改留空）</p>
              <input type="password" placeholder="原密码" value={form.old_password}
                onChange={e => setForm(f => ({ ...f, old_password: e.target.value }))}
                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm mb-2 focus:outline-none focus:ring-2 focus:ring-indigo-300" />
              <input type="password" placeholder="新密码" value={form.password}
                onChange={e => setForm(f => ({ ...f, password: e.target.value }))}
                className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300" />
            </div>
            {msg && <p className={`text-sm text-center ${msg.includes('成功') ? 'text-green-600' : 'text-red-500'}`}>{msg}</p>}
            <button onClick={handleSave} disabled={saving}
              className="w-full py-3 bg-indigo-600 text-white rounded-xl font-medium disabled:opacity-60">
              {saving ? '保存中…' : '保存修改'}
            </button>
          </div>
        ) : (
          <div className="divide-y divide-gray-50">
            {[
              { label: '用户名', value: user.username },
              { label: '昵称', value: user.display_name || '-' },
              { label: '邮箱', value: user.email || '-' },
              { label: '账号类型', value: user.role >= 10 ? '管理员' : '普通用户' },
            ].map(({ label, value }) => (
              <div key={label} className="flex items-center justify-between px-4 py-3">
                <span className="text-sm text-gray-500">{label}</span>
                <span className="text-sm text-gray-800 font-medium">{value}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* OpenClaw Device Binding */}
      <div className="bg-white rounded-2xl shadow-sm overflow-hidden">
        <div className="flex items-center gap-2 px-4 py-3 border-b border-gray-50">
          <Cpu size={16} className="text-indigo-500" />
          <span className="text-sm font-semibold text-gray-700">OpenClaw 设备绑定</span>
          {user.device_id && (
            <span className="ml-auto text-xs bg-green-50 text-green-600 px-2 py-0.5 rounded-full font-medium">已绑定</span>
          )}
        </div>

        {user.device_id ? (
          <div className="px-4 py-4 space-y-3">
            <div className="flex items-center justify-between bg-gray-50 rounded-xl px-3 py-2.5">
              <div>
                <p className="text-xs text-gray-400 mb-0.5">当前绑定设备</p>
                <p className="text-sm font-mono font-medium text-gray-800">{user.device_id}</p>
              </div>
              <Cpu size={20} className="text-indigo-400" />
            </div>
            {deviceMsg && (
              <p className={`text-xs text-center ${deviceMsg.ok ? 'text-green-600' : 'text-red-500'}`}>{deviceMsg.text}</p>
            )}
            <button
              onClick={handleUnbind}
              disabled={deviceLoading}
              className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl border border-red-200 text-red-500 text-sm font-medium hover:bg-red-50 disabled:opacity-50 transition-colors"
            >
              <Unlink size={14} />
              {deviceLoading ? '处理中…' : '解除绑定'}
            </button>
          </div>
        ) : (
          <div className="px-4 py-4 space-y-3">
            <p className="text-xs text-gray-400">输入 OpenClaw 设备背面的唯一 ID 进行绑定</p>
            <input
              value={deviceInput}
              onChange={e => setDeviceInput(e.target.value)}
              placeholder="例：OC-XXXXXXXXXXXXXXXX"
              className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-indigo-300"
              onKeyDown={e => e.key === 'Enter' && handleBind()}
            />
            {deviceMsg && (
              <p className={`text-xs text-center ${deviceMsg.ok ? 'text-green-600' : 'text-red-500'}`}>{deviceMsg.text}</p>
            )}
            <button
              onClick={handleBind}
              disabled={deviceLoading || !deviceInput.trim()}
              className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-50 transition-colors"
            >
              <Link size={14} />
              {deviceLoading ? '绑定中…' : '绑定设备'}
            </button>
          </div>
        )}
      </div>

      {/* Admin entry (if admin) */}
      {user.role >= 10 && (
        <a href="http://localhost:5174" target="_blank" rel="noreferrer"
          className="flex items-center justify-between bg-purple-50 rounded-2xl px-4 py-3.5">
          <div>
            <p className="text-sm font-semibold text-purple-700">管理控制台</p>
            <p className="text-xs text-purple-400">切换到专业管理界面</p>
          </div>
          <ExternalLink size={16} className="text-purple-400" />
        </a>
      )}

      {/* Logout */}
      <button onClick={logout}
        className="w-full flex items-center justify-center gap-2 py-3.5 bg-white rounded-2xl shadow-sm text-red-500 font-medium active:scale-95 transition-transform">
        <LogOut size={18} />
        退出登录
      </button>

      <p className="text-center text-xs text-gray-300 pb-2">Claw API · Powered by SUN DH</p>
    </div>
  )
}
