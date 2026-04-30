import { useEffect, useState } from 'react'
import { Card, Form, Input, Switch, InputNumber, Button, Typography, message, Divider } from 'antd'
import { SaveOutlined } from '@ant-design/icons'
import client from '../api/client'

const { Title, Text } = Typography

export default function Settings() {
  const [form] = Form.useForm()
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    client.get('/admin/settings').then(r => {
      const s = r.data
      form.setFieldsValue({
        site_name: s.site_name,
        allow_register: s.allow_register !== 'false',
        default_user_quota: Math.round(parseInt(s.default_user_quota || '1000000') / 10000) / 100,
      })
    }).finally(() => setLoading(false))
  }, [])

  const handleSave = async () => {
    const values = await form.validateFields()
    setSaving(true)
    try {
      await client.put('/admin/settings', {
        site_name: values.site_name,
        allow_register: values.allow_register ? 'true' : 'false',
        default_user_quota: String(Math.round(values.default_user_quota * 1_000_000)),
      })
      message.success('设置已保存')
    } catch {
      message.error('保存失败')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div>
      <Title level={4} style={{ marginBottom: 24 }}>系统设置</Title>

      <Card loading={loading} style={{ maxWidth: 600 }}>
        <Form form={form} layout="vertical" requiredMark={false}>
          <Divider orientation="left" orientationMargin={0}>
            <Text type="secondary" style={{ fontSize: 12 }}>基本信息</Text>
          </Divider>

          <Form.Item name="site_name" label="站点名称"
            rules={[{ required: true, message: '请输入站点名称' }]}>
            <Input placeholder="Claw API" />
          </Form.Item>

          <Divider orientation="left" orientationMargin={0}>
            <Text type="secondary" style={{ fontSize: 12 }}>注册 & 配额</Text>
          </Divider>

          <Form.Item name="allow_register" label="开放注册" valuePropName="checked">
            <Switch checkedChildren="开启" unCheckedChildren="关闭" />
          </Form.Item>

          <Form.Item
            name="default_user_quota"
            label="新用户默认额度 (USD)"
            rules={[{ required: true, type: 'number', min: 0 }]}
            extra="新注册用户自动获得的初始余额">
            <InputNumber
              min={0}
              step={0.01}
              precision={2}
              prefix="$"
              style={{ width: 200 }}
            />
          </Form.Item>

          <Form.Item style={{ marginBottom: 0, marginTop: 8 }}>
            <Button type="primary" icon={<SaveOutlined />} loading={saving} onClick={handleSave}>
              保存设置
            </Button>
          </Form.Item>
        </Form>
      </Card>
    </div>
  )
}
