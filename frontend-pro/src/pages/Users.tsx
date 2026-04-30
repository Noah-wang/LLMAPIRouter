import { useEffect, useState } from 'react'
import {
  Table, Button, Modal, Form, Input, InputNumber, Select,
  Tag, Space, Popconfirm, message, Typography, Card, Tooltip,
} from 'antd'
import { PlusOutlined, EditOutlined, DeleteOutlined, WalletOutlined, DisconnectOutlined, ApiOutlined } from '@ant-design/icons'
import client from '../api/client'

const { Title, Text } = Typography

export default function Users() {
  const [data, setData] = useState<any[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [page, setPage] = useState(1)
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<any>(null)
  const [form] = Form.useForm()

  // Recharge state
  const [rechargeTarget, setRechargeTarget] = useState<any>(null)
  const [rechargeAmt, setRechargeAmt] = useState<number>(1)
  const [recharging, setRecharging] = useState(false)

  const fetchData = (p = page) => {
    setLoading(true)
    client.get('/admin/users', { params: { page: p, page_size: 20 } })
      .then(r => { setData(r.data.data); setTotal(r.data.total) })
      .finally(() => setLoading(false))
  }

  useEffect(() => { fetchData() }, [page])

  const openCreate = () => {
    setEditing(null)
    form.resetFields()
    form.setFieldsValue({ role: 1, quota: 1000000 })
    setModalOpen(true)
  }

  const openEdit = (record: any) => {
    setEditing(record)
    form.setFieldsValue({ ...record, password: '' })
    setModalOpen(true)
  }

  const handleSave = async () => {
    const values = await form.validateFields()
    try {
      if (editing) {
        await client.put(`/admin/users/${editing.id}`, values)
        message.success('更新成功')
      } else {
        await client.post('/admin/users', values)
        message.success('创建成功')
      }
      setModalOpen(false)
      fetchData()
    } catch (e: any) {
      message.error(e.response?.data?.error || '操作失败')
    }
  }

  const handleDelete = async (id: number) => {
    await client.delete(`/admin/users/${id}`)
    message.success('已删除')
    fetchData()
  }

  const handleUnbindDevice = async (id: number, username: string) => {
    try {
      await client.put(`/admin/users/${id}`, { device_id: '' })
      message.success(`已解除 ${username} 的设备绑定`)
      fetchData()
    } catch (e: any) {
      message.error(e.response?.data?.error || '解绑失败')
    }
  }

  const handleRecharge = async () => {
    if (!rechargeTarget || !rechargeAmt) return
    setRecharging(true)
    try {
      const quota = Math.round(rechargeAmt * 1_000_000)
      await client.post(`/admin/users/${rechargeTarget.id}/recharge`, { quota })
      message.success(`已为 ${rechargeTarget.username} 充值 $${rechargeAmt.toFixed(2)}`)
      setRechargeTarget(null)
      fetchData()
    } catch (e: any) {
      message.error(e.response?.data?.error || '充值失败')
    } finally {
      setRecharging(false)
    }
  }

  const columns = [
    { title: 'ID', dataIndex: 'id', width: 60 },
    {
      title: '用户名', dataIndex: 'username',
      render: (name: string, r: any) => (
        <Space>
          <span>{name}</span>
          {r.role >= 10 && <Tag color="purple">管理员</Tag>}
          {r.status === 0 && <Tag color="red">已禁用</Tag>}
        </Space>
      ),
    },
    { title: '显示名', dataIndex: 'display_name' },
    { title: '邮箱', dataIndex: 'email', render: (v: string) => v || '-' },
    {
      title: 'OpenClaw 设备',
      dataIndex: 'device_id',
      render: (deviceId: string, r: any) => deviceId ? (
        <Space>
          <Tag icon={<ApiOutlined />} color="blue" style={{ fontFamily: 'monospace', fontSize: 11 }}>
            {deviceId}
          </Tag>
          <Tooltip title="解除绑定">
            <Button
              size="small" danger type="text" icon={<DisconnectOutlined />}
              onClick={() => handleUnbindDevice(r.id, r.username)}
            />
          </Tooltip>
        </Space>
      ) : <Text type="secondary" style={{ fontSize: 12 }}>未绑定</Text>,
    },
    {
      title: '额度',
      render: (_: any, r: any) => (
        <span>
          <Text>${(r.quota / 1_000_000).toFixed(4)}</Text>
          <Text type="secondary" style={{ fontSize: 12 }}> / 已用 ${(r.used_quota / 1_000_000).toFixed(4)}</Text>
        </span>
      ),
    },
    {
      title: '操作',
      render: (_: any, r: any) => (
        <Space>
          <Button size="small" icon={<WalletOutlined />} onClick={() => { setRechargeTarget(r); setRechargeAmt(1) }}>充值</Button>
          <Button size="small" icon={<EditOutlined />} onClick={() => openEdit(r)}>编辑</Button>
          <Popconfirm title="确认删除该用户？" onConfirm={() => handleDelete(r.id)}>
            <Button size="small" danger icon={<DeleteOutlined />}>删除</Button>
          </Popconfirm>
        </Space>
      ),
    },
  ]

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16 }}>
        <Title level={4} style={{ margin: 0 }}>用户管理</Title>
        <Button type="primary" icon={<PlusOutlined />} onClick={openCreate}>新建用户</Button>
      </div>

      <Card>
        <Table rowKey="id" columns={columns} dataSource={data} loading={loading}
          pagination={{ current: page, total, pageSize: 20, onChange: setPage }} />
      </Card>

      {/* Edit / Create Modal */}
      <Modal title={editing ? '编辑用户' : '新建用户'} open={modalOpen}
        onOk={handleSave} onCancel={() => setModalOpen(false)} okText="保存" cancelText="取消">
        <Form form={form} layout="vertical" style={{ marginTop: 16 }}>
          {!editing && (
            <Form.Item name="username" label="用户名" rules={[{ required: true }]}>
              <Input />
            </Form.Item>
          )}
          <Form.Item name="password" label={editing ? '新密码（留空不修改）' : '密码'}
            rules={editing ? [] : [{ required: true, min: 6 }]}>
            <Input.Password />
          </Form.Item>
          <Form.Item name="display_name" label="显示名">
            <Input />
          </Form.Item>
          <Form.Item name="email" label="邮箱">
            <Input />
          </Form.Item>
          <Form.Item name="quota" label="额度（quota 积分，1,000,000 ≈ $1）">
            <InputNumber min={0} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="role" label="角色">
            <Select options={[{ value: 1, label: '普通用户' }, { value: 10, label: '管理员' }]} />
          </Form.Item>
          <Form.Item name="status" label="状态">
            <Select options={[{ value: 1, label: '正常' }, { value: 0, label: '禁用' }]} />
          </Form.Item>
        </Form>
      </Modal>

      {/* Recharge Modal */}
      <Modal
        title={`充值 — ${rechargeTarget?.username}`}
        open={!!rechargeTarget}
        onOk={handleRecharge}
        onCancel={() => setRechargeTarget(null)}
        okText="确认充值"
        cancelText="取消"
        confirmLoading={recharging}
      >
        <div style={{ padding: '16px 0' }}>
          <Text type="secondary" style={{ display: 'block', marginBottom: 12 }}>
            当前余额：${((rechargeTarget?.quota - rechargeTarget?.used_quota) / 1_000_000 || 0).toFixed(4)}
          </Text>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Text>充值金额 (USD)</Text>
            <InputNumber
              prefix="$"
              min={0.01}
              step={1}
              precision={2}
              value={rechargeAmt}
              onChange={v => setRechargeAmt(v || 0)}
              style={{ flex: 1 }}
            />
          </div>
        </div>
      </Modal>
    </div>
  )
}
