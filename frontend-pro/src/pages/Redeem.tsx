import { useEffect, useState } from 'react'
import {
  Table, Button, Modal, Form, InputNumber, Tag,
  Space, Popconfirm, message, Typography, Card, Input, Tooltip,
} from 'antd'
import { PlusOutlined, CopyOutlined, DeleteOutlined } from '@ant-design/icons'
import dayjs from 'dayjs'
import client from '../api/client'

const { Title } = Typography

export default function Redeem() {
  const [data, setData] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [modalOpen, setModalOpen] = useState(false)
  const [form] = Form.useForm()

  const fetchData = () => {
    setLoading(true)
    client.get('/admin/redeem').then(r => setData(r.data.data || [])).finally(() => setLoading(false))
  }

  useEffect(() => { fetchData() }, [])

  const handleGenerate = async () => {
    const values = await form.validateFields()
    try {
      const { data: res } = await client.post('/admin/redeem', values)
      message.success(`成功生成 ${res.total} 个兑换码`)
      setModalOpen(false)
      form.resetFields()
      fetchData()
    } catch (e: any) {
      message.error(e.response?.data?.error || '生成失败')
    }
  }

  const handleDelete = async (id: number) => {
    await client.delete(`/admin/redeem/${id}`)
    message.success('已删除')
    fetchData()
  }

  const copy = (text: string) => {
    navigator.clipboard.writeText(text)
    message.success('已复制')
  }

  const copyAll = () => {
    const available = data.filter(d => d.status === 1).map(d => d.code).join('\n')
    navigator.clipboard.writeText(available)
    message.success(`已复制 ${data.filter(d => d.status === 1).length} 个可用兑换码`)
  }

  const columns = [
    { title: 'ID', dataIndex: 'id', width: 60 },
    {
      title: '兑换码', dataIndex: 'code',
      render: (code: string) => (
        <Space>
          <Input.Password value={code} readOnly style={{ width: 200, fontSize: 12 }} />
          <Tooltip title="复制"><Button size="small" icon={<CopyOutlined />} onClick={() => copy(code)} /></Tooltip>
        </Space>
      ),
    },
    {
      title: '面值', dataIndex: 'quota',
      render: (q: number) => <Tag color="gold">${(q / 1_000_000).toFixed(2)}</Tag>,
    },
    {
      title: '状态', dataIndex: 'status',
      render: (s: number) => s === 1
        ? <Tag color="green">可用</Tag>
        : <Tag color="default">已使用</Tag>,
    },
    {
      title: '使用时间', dataIndex: 'redeemed_at',
      render: (v: string) => v ? dayjs(v).format('YYYY-MM-DD HH:mm') : '-',
    },
    {
      title: '操作',
      render: (_: any, r: any) => (
        <Popconfirm title="确认删除？" onConfirm={() => handleDelete(r.id)}>
          <Button size="small" danger icon={<DeleteOutlined />}>删除</Button>
        </Popconfirm>
      ),
    },
  ]

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16 }}>
        <Title level={4} style={{ margin: 0 }}>兑换码管理</Title>
        <Space>
          <Button onClick={copyAll}>复制全部可用码</Button>
          <Button type="primary" icon={<PlusOutlined />} onClick={() => { form.resetFields(); setModalOpen(true) }}>
            批量生成
          </Button>
        </Space>
      </div>

      <Card>
        <Table rowKey="id" columns={columns} dataSource={data} loading={loading}
          pagination={{ pageSize: 20 }} />
      </Card>

      <Modal title="批量生成兑换码" open={modalOpen} onOk={handleGenerate}
        onCancel={() => setModalOpen(false)} okText="生成" cancelText="取消">
        <Form form={form} layout="vertical" style={{ marginTop: 16 }}>
          <Form.Item name="count" label="生成数量" rules={[{ required: true }]}>
            <InputNumber min={1} max={1000} style={{ width: '100%' }} placeholder="例：10" />
          </Form.Item>
          <Form.Item
            name="quota"
            label="每张面值（quota 积分，1,000,000 ≈ $1）"
            rules={[{ required: true }]}
          >
            <InputNumber min={1} style={{ width: '100%' }} placeholder="例：1000000" />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  )
}
