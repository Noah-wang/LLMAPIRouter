# 设备绑定与自动初始化说明

本文档说明用户在网站注册时绑定机器码后，设备端如何自动获取用户配置（API Key、余额、可用模型）并完成初始化。

---

## 整体流程

```
用户在网站注册，填入设备的机器码
            ↓
设备开机运行 claw-init.sh，持续轮询服务器
            ↓
服务器检测到该机器码已被绑定
            ↓
返回用户的 API Key 列表 + 余额信息
            ↓
脚本验证 Key 可用，自动写入 openclaw.json
            ↓
设备就绪，OpenClaw 使用该 Key 调用模型
```

---

## 一、机器码规则

机器码是设备的唯一标识，脚本按以下优先级自动获取：

| 优先级 | 来源 | 说明 |
|--------|------|------|
| 1 | `/etc/claw/config` 中的 `DEVICE_ID` | 手动指定，优先级最高 |
| 2 | 网卡 MAC 地址（`eth0`） | 自动读取，格式如 `aabbccddeeff` |
| 3 | `/etc/machine-id` | Linux 系统自带，全局唯一 |
| 4 | 随机生成并保存到 `/etc/claw/device_id` | 首次运行时生成，后续不变 |

**推荐方案**：NanoPi 设备使用 MAC 地址，无需任何配置，设备号固定不变。

查看本机机器码：

```bash
# MAC 地址方式
cat /sys/class/net/eth0/address | tr -d ':'
# 输出示例：aabbccddeeff
```

---

## 二、服务器接口说明

设备端调用的是公开接口，**无需登录**，只需提供机器码：

```
POST http://<服务器IP>:18081/api/device/auth
Content-Type: application/json

{"device_id": "aabbccddeeff"}
```

**已绑定时的返回示例：**

```json
{
  "user": {
    "id": 2,
    "username": "noahwang",
    "display_name": "noahwang",
    "quota_remaining": 872000,
    "quota_usd": 0.872
  },
  "tokens": [
    {
      "id": 3,
      "name": "我的密钥",
      "key": "sk-claw-xxxxxx",
      "quota": -1,
      "used_quota": 128000,
      "models": "",
      "expired_at": null
    }
  ],
  "count": 1
}
```

**未绑定时返回：**

```json
{"error": "设备未绑定或账号已禁用"}
// HTTP 404
```

---

## 三、部署初始化脚本

### 3.1 上传脚本

将 `claw-init.sh` 放到设备上：

```bash
scp claw-init.sh root@设备IP:/usr/local/bin/claw-init
chmod +x /usr/local/bin/claw-init
```

### 3.2 创建配置文件

在设备上创建 `/etc/claw/config`：

```bash
mkdir -p /etc/claw
cat > /etc/claw/config << EOF
# 服务器地址（必填）
SERVER_URL=http://43.143.142.232:18081

# 机器码（可选，不填则自动用 MAC 地址）
# DEVICE_ID=my-custom-id
EOF
```

### 3.3 设置开机自启

**方式一：systemd（推荐）**

创建 `/etc/systemd/system/claw-init.service`：

```ini
[Unit]
Description=SUNDH Claw Device Init
After=network-online.target
Wants=network-online.target

[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=/usr/local/bin/claw-init
StandardOutput=journal
StandardError=journal

[Install]
WantedBy=multi-user.target
```

启用：

```bash
systemctl enable claw-init
systemctl start claw-init
```

**方式二：cron**

```bash
echo "@reboot /usr/local/bin/claw-init >> /var/log/claw-init.log 2>&1" | crontab -
```

---

## 四、脚本运行逻辑

脚本启动后屏幕输出如下：

```
╔══════════════════════════════════════════╗
║        SUNDH CLAW 设备初始化             ║
╠══════════════════════════════════════════╣
║ 设备号：aabbccddeeff
║ 服务器：http://43.143.142.232:18081
╚══════════════════════════════════════════╝

请在网站注册时填入上方设备号，等待绑定...

[08:00:01] 等待绑定中... (设备号: aabbccddeeff)
[08:00:11] 等待绑定中... (设备号: aabbccddeeff)
[08:00:21] ✓ 绑定成功！用户：noahwang
[08:00:21] 可用模型：~openai/gpt-mini-latest
[08:00:21] 正在验证 key 可用性...
[08:00:22] ✓ Key 验证通过，服务可用
[08:00:22] 正在写入 OpenClaw 配置...
[08:00:22] 初始化完成 ✓ 设备已就绪
```

**各状态说明：**

| 输出 | 含义 |
|------|------|
| `等待绑定中` | 机器码尚未在网站注册，每 10 秒重试 |
| `账号已绑定，但暂无有效密钥` | 已绑定但用户未创建 Key，继续等待 |
| `Key 验证失败` | Key 无法调通上游模型，打印原因后重试 |
| `初始化完成 ✓` | 一切就绪，脚本退出 |

---

## 五、用户操作步骤（给最终用户）

1. 开机，等待屏幕/日志显示设备号（如 `aabbccddeeff`）
2. 打开网站 `http://43.143.142.232:18081/user/`
3. 点击「注册」，在「机器码」一栏填入设备号
4. 注册成功后，进入「我的密钥」新建一个密钥
5. 设备自动检测到绑定，10 秒内完成配置，OpenClaw 即可使用

---

## 六、重新绑定 / 换绑

如需更换绑定账号：

1. 在网站「个人资料」页点击「解绑设备」
2. 用新账号登录，在「个人资料」重新绑定同一设备号
3. 设备上重新运行 `claw-init`（或重启设备）

> 同一设备号同一时间只能绑定一个账号。
