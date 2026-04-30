import { useState } from 'react'
import { Outlet, useNavigate, useLocation } from 'react-router-dom'
import { Layout, Menu, Avatar, Dropdown, Typography, Space, theme } from 'antd'
import {
  DashboardOutlined, ApiOutlined, KeyOutlined, UserOutlined,
  FileTextOutlined, GiftOutlined, LogoutOutlined, MenuFoldOutlined,
  MenuUnfoldOutlined, SettingOutlined,
} from '@ant-design/icons'

const { Sider, Header, Content } = Layout
const { Text } = Typography

const navItems = [
  { key: '/dashboard', icon: <DashboardOutlined />, label: '仪表盘' },
  { key: '/channels',  icon: <ApiOutlined />,       label: '渠道管理' },
  { key: '/tokens',    icon: <KeyOutlined />,        label: 'API 密钥' },
  { key: '/users',     icon: <UserOutlined />,       label: '用户管理' },
  { key: '/logs',      icon: <FileTextOutlined />,   label: '请求日志' },
  { key: '/redeem',    icon: <GiftOutlined />,        label: '兑换码' },
  { key: '/settings',  icon: <SettingOutlined />,     label: '系统设置' },
]

export default function AdminLayout() {
  const [collapsed, setCollapsed] = useState(false)
  const navigate = useNavigate()
  const location = useLocation()
  const { token } = theme.useToken()

  const user = JSON.parse(localStorage.getItem('user') || '{}')

  const logout = () => {
    localStorage.clear()
    navigate('/login')
  }

  const userMenu = {
    items: [{ key: 'logout', icon: <LogoutOutlined />, label: '退出登录', danger: true }],
    onClick: () => logout(),
  }

  return (
    <Layout style={{ minHeight: '100vh' }}>
      <Sider
        collapsible collapsed={collapsed}
        trigger={null}
        style={{ background: token.colorBgContainer, borderRight: `1px solid ${token.colorBorderSecondary}` }}
      >
        <div style={{ padding: '16px', textAlign: 'center', borderBottom: `1px solid ${token.colorBorderSecondary}` }}>
          <span style={{ fontSize: 20 }}>🦀</span>
          {!collapsed && (
            <Text strong style={{ marginLeft: 8, fontSize: 15 }}>Claw API</Text>
          )}
        </div>
        <Menu
          mode="inline"
          selectedKeys={[location.pathname]}
          items={navItems}
          onClick={({ key }) => navigate(key)}
          style={{ borderRight: 0, marginTop: 8 }}
        />
      </Sider>

      <Layout>
        <Header style={{
          background: token.colorBgContainer,
          borderBottom: `1px solid ${token.colorBorderSecondary}`,
          padding: '0 24px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}>
          <span
            style={{ cursor: 'pointer', fontSize: 18 }}
            onClick={() => setCollapsed(!collapsed)}
          >
            {collapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />}
          </span>

          <Dropdown menu={userMenu} placement="bottomRight">
            <Space style={{ cursor: 'pointer' }}>
              <Avatar style={{ backgroundColor: '#6366f1' }} icon={<UserOutlined />} />
              <Text>{user.display_name || user.username}</Text>
            </Space>
          </Dropdown>
        </Header>

        <Content style={{ margin: 24, minHeight: 280 }}>
          <Outlet />
        </Content>
      </Layout>
    </Layout>
  )
}
