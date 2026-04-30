# OpenClaw 对接 SUNDH Claw API 配置说明

本文档说明如何在硬件设备上配置 OpenClaw，使其通过 SUNDH Claw API 服务器调用 AI 模型。

---

## 前提条件

- 设备已安装 OpenClaw，配置文件位于 `~/.openclaw/openclaw.json`
- 设备可以访问 SUNDH Claw API 服务器（局域网或公网均可）
- 已从服务器获取到一个有效的 API Key（格式：`sk-claw-xxxxxx`）

---

## 第一步：确认服务器地址

SUNDH Claw API 的 OpenAI 兼容接口地址为：

```
http://<服务器IP>:18081/v1
```

例如：`http://43.143.142.232:18081/v1`

可以用以下命令验证服务器是否可达：

```bash
curl http://43.143.142.232:18081/v1/models \
  -H "Authorization: Bearer sk-claw-你的密钥"
```

返回 JSON 列表即为正常。

---

## 第二步：修改 openclaw.json

打开 `~/.openclaw/openclaw.json`，在 `auth.profiles` 下添加一个新的 provider profile：

```json
{
  "auth": {
    "profiles": {
      "openai:clawapi": {
        "provider": "openai",
        "mode": "api_key",
        "apiKey": "sk-claw-你的密钥",
        "baseUrl": "http://43.143.142.232:18081/v1"
      }
    }
  }
}
```

> **注意**：`openai:clawapi` 是自定义的 profile 名称，冒号前是 provider 类型（固定为 `openai`），冒号后可自定义。

---

## 第三步：配置默认模型

在 `agents.defaults` 下，将主模型设置为 `openai:clawapi/<模型ID>`。

模型 ID 可通过以下命令查询：

```bash
curl http://43.143.142.232:18081/v1/models \
  -H "Authorization: Bearer sk-claw-你的密钥" \
  | python3 -c "import sys,json; [print(m['id']) for m in json.load(sys.stdin)['data']]"
```

配置示例（使用 `~openai/gpt-mini-latest` 模型）：

```json
{
  "agents": {
    "defaults": {
      "model": {
        "primary": "openai:clawapi/~openai/gpt-mini-latest",
        "fallbacks": []
      },
      "models": {
        "openai:clawapi/~openai/gpt-mini-latest": {
          "alias": "Claw Default"
        }
      }
    }
  }
}
```

---

## 第四步：验证配置

重启 OpenClaw 后，发送一条测试消息，观察是否正常返回 AI 回复。

也可以用命令行直接测试 key 是否可用：

```bash
curl -X POST http://43.143.142.232:18081/v1/chat/completions \
  -H "Authorization: Bearer sk-claw-你的密钥" \
  -H "Content-Type: application/json" \
  -d '{
    "model": "~openai/gpt-mini-latest",
    "messages": [{"role": "user", "content": "你好"}],
    "max_tokens": 20
  }'
```

返回中出现 `choices[0].message.content` 即为成功。

---

## 常见问题

| 现象 | 原因 | 处理方式 |
|------|------|----------|
| curl 返回 `401` | API Key 无效或已删除 | 在网站重新生成密钥 |
| curl 返回 `403` | Key 无权使用该模型 | 检查密钥的模型权限设置 |
| curl 超时无响应 | 服务器地址不可达 | 检查网络和防火墙，端口 18081 是否开放 |
| OpenClaw 不走新 profile | 默认模型未切换 | 检查 `agents.defaults.model.primary` 是否已更新 |
