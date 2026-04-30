import { Outlet, useNavigate, useLocation } from 'react-router-dom'
import { Home, Layers, Key, BarChart2, User, Zap, CreditCard } from 'lucide-react'

const navItems = [
  { path: '/home',       icon: Home,     label: '首页'   },
  { path: '/playground', icon: Zap,      label: '测试'   },
  { path: '/models',     icon: Layers,   label: '模型'   },
  { path: '/keys',       icon: Key,      label: '密钥'   },
  { path: '/topup',      icon: CreditCard, label: '充值'  },
  { path: '/usage',      icon: BarChart2, label: '记录'  },
  { path: '/profile',    icon: User,     label: '我的'   },
]

export default function Layout() {
  const navigate = useNavigate()
  const { pathname } = useLocation()

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col">
      {/* Header */}
      <header className="bg-white border-b border-gray-100 px-6 py-3 flex items-center justify-between sticky top-0 z-10">
        <div className="flex items-center gap-2 cursor-pointer" onClick={() => navigate('/home')}>
          <span className="text-2xl">🦀</span>
          <span className="font-bold text-gray-800 text-lg">Claw API</span>
        </div>

        {/* Desktop nav */}
        <nav className="hidden md:flex items-center gap-1">
          {navItems.map(({ path, icon: Icon, label }) => {
            const active = pathname === path
            return (
              <button key={path} onClick={() => navigate(path)}
                className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-medium transition-colors ${
                  active ? 'bg-indigo-50 text-indigo-600' : 'text-gray-500 hover:text-gray-700 hover:bg-gray-50'
                }`}>
                <Icon size={16} strokeWidth={active ? 2.5 : 1.8} />
                {label}
              </button>
            )
          })}
        </nav>

        <button onClick={() => { localStorage.clear(); navigate('/login') }}
          className="text-sm text-gray-400 hover:text-gray-600 transition-colors hidden md:block">
          退出
        </button>
      </header>

      {/* Content */}
      <main className="flex-1 pb-20 md:pb-0">
        <div className={`w-full mx-auto px-4 md:px-8 py-6 ${pathname === '/playground' ? 'max-w-7xl' : 'max-w-5xl'}`}>
          <Outlet />
        </div>
      </main>

      {/* Mobile bottom nav */}
      <nav className="fixed bottom-0 left-0 right-0 bg-white border-t border-gray-100 md:hidden z-10">
        <div className="flex">
          {navItems.map(({ path, icon: Icon, label }) => {
            const active = pathname === path
            return (
              <button key={path} onClick={() => navigate(path)}
                className={`flex-1 flex flex-col items-center py-2 gap-0.5 transition-colors ${
                  active ? 'text-indigo-600' : 'text-gray-400 hover:text-gray-600'
                }`}>
                <Icon size={20} strokeWidth={active ? 2.5 : 1.8} />
                <span className="text-xs font-medium">{label}</span>
              </button>
            )
          })}
        </div>
      </nav>
    </div>
  )
}
