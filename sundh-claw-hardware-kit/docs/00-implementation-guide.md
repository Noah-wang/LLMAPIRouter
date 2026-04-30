# SUNDH Claw 硬件对接实现指南

本文档说明硬件端需要实现的两个功能，以及验收标准。

---

## 功能一：手动配置 API Key

**目标**：用户已有 API Key，在设备上配置后 OpenClaw 能正常调用 AI 模型。

### 需要实现

在设备的初始化/设置流程中，允许用户输入以下两项：

| 参数 | 说明 | 示例 |
|------|------|------|
| API Base URL | SUNDH Claw 服务器地址 | `http://43.143.142.232:18081/v1` |
| API Key | 用户的密钥 | `sk-claw-xxxxxx` |

拿到这两项后，将其写入 OpenClaw 配置文件 `~/.openclaw/openclaw.json`：

```json
{
  "auth": {
    "profiles": {
      "openai:clawapi": {
        "provider": "openai",
        "mode": "api_key",
        "apiKey": "<用户输入的 Key>",
        "baseUrl": "<用户输入的 URL>"
      }
    }
  },
  "agents": {
    "defaults": {
      "model": {
        "primary": "openai:clawapi/<模型ID>",
        "fallbacks": []
      }
    }
  }
}
```

模型 ID 通过以下接口查询，取返回列表的第一个：

```
GET <baseUrl>/models
Authorization: Bearer <apiKey>
```

### 验收标准

配置完成后，OpenClaw 发出的对话请求能得到 AI 回复，不报错。

可用以下命令验证：

```bash
curl -X POST <baseUrl>/chat/completions \
  -H "Authorization: Bearer <apiKey>" \
  -H "Content-Type: application/json" \
  -d '{"model":"<模型ID>","messages":[{"role":"user","content":"你好"}],"max_tokens":20}'
```

返回中包含 `choices[0].message.content` 即为成功。

---

## 功能二：设备码自动绑定

**目标**：用户在网站注册时填入设备码，设备开机后自动获取该用户的 API Key，无需手动配置。

### 流程概览

```
设备开机
  ↓
读取本机设备码（见下方规则）
  ↓
每隔 10 秒调用一次绑定查询接口
  ↓
  ├── 未绑定 → 继续等待，屏幕提示设备码供用户填写
  └── 已绑定且有密钥 → 自动写入 OpenClaw 配置，完成初始化
```

### 步骤一：确定设备码

设备码是设备的唯一标识，用于和用户账号绑定。推荐使用以下方式，按优先级选取：

1. 网卡 MAC 地址（去掉冒号），例如 `aabbccddeeff`
2. `/etc/machine-id` 文件内容（Linux 系统自带）
3. 首次运行时生成随机 UUID 并持久化保存

**关键要求**：设备码必须固定，重启后不变。

### 步骤二：展示设备码

设备开机后，在屏幕或日志中展示设备码，供用户在网站注册时填写：

```
请在网站注册时填入以下设备码：aabbccddeeff
网站地址：http://43.143.142.232:18081/user/
```

### 步骤三：轮询绑定查询接口

循环调用以下接口，直到返回成功：

```
POST http://43.143.142.232:18081/api/device/auth
Content-Type: application/json

{"device_id": "aabbccddeeff"}
```

**返回 404**（未绑定）：

```json
{"error": "设备未绑定或账号已禁用"}
```

→ 等待 10 秒后重试。

**返回 200**（已绑定）：

```json
{
  "user": {
    "display_name": "张三",
    "quota_usd": 5.00
  },
  "tokens": [
    {
      "name": "我的密钥",
      "key": "sk-claw-xxxxxx",
      "models": ""
    }
  ],
  "count": 1
}
```

→ 进入步骤四。

**注意**：`tokens` 可能为空（用户绑定了但还没建密钥），此时继续等待，不要退出。

### 步骤四：验证 Key 可用

拿到 Key 后，先验证能否正常调用，再写入配置：

```bash
curl -X POST http://43.143.142.232:18081/v1/chat/completions \
  -H "Authorization: Bearer sk-claw-xxxxxx" \
  -H "Content-Type: application/json" \
  -d '{"model":"<模型ID>","messages":[{"role":"user","content":"hi"}],"max_tokens":5}'
```

- 调用成功 → 进入步骤五
- 调用失败 → 打印错误，10 秒后重新轮询（Key 可能已失效，等待用户在网站重建）

### 步骤五：写入 OpenClaw 配置

将以下内容写入 `~/.openclaw/openclaw.json`（合并到现有配置，不覆盖全文件）：

```json
{
  "auth": {
    "profiles": {
      "openai:clawapi": {
        "provider": "openai",
        "mode": "api_key",
        "apiKey": "sk-claw-xxxxxx",
        "baseUrl": "http://43.143.142.232:18081/v1"
      }
    }
  },
  "agents": {
    "defaults": {
      "model": {
        "primary": "openai:clawapi/<第一个可用模型ID>",
        "fallbacks": []
      }
    }
  }
}
```

写入完成后通知用户设备已就绪，初始化流程结束。

### 验收标准

1. 设备开机，屏幕显示设备码
2. 在网站 `http://43.143.142.232:18081/user/` 注册，机器码填入设备码，注册后新建一个密钥
3. 设备 10 秒内自动检测到绑定，屏幕显示"初始化完成"
4. OpenClaw 发出对话请求能得到 AI 回复

---

## 测试方法（无硬件时）

在任意一台有 bash 和 curl 的 Linux/Mac 机器上运行以下命令，模拟设备行为：

```bash
bash test-device.sh <设备码>
```

脚本会持续轮询，直到检测到绑定成功并打印出密钥信息。

参考实现见 `scripts/claw-init.sh`，可直接在 Linux 设备上使用。

---

## 接口速查

| 接口 | 方法 | 用途 |
|------|------|------|
| `/api/device/auth` | POST | 查询设备绑定状态，获取用户密钥 |
| `/v1/models` | GET | 查询可用模型列表 |
| `/v1/chat/completions` | POST | 发送对话请求（验证 Key 可用） |

所有接口的 Base URL：`http://43.143.142.232:18081`
