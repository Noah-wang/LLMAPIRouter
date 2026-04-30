# SUNDH Claw 硬件对接包

本包提供将 OpenClaw 设备接入 SUNDH Claw API 服务所需的全部脚本和说明。

---

## 文件说明

```
sundh-claw-hardware-kit/
├── README.md                        本文件
├── scripts/
│   ├── claw-init.sh                 设备初始化脚本（开机自动运行）
│   └── config.example               配置文件模板
└── docs/
    ├── 01-openclaw-api-setup.md     手动配置说明（已有 Key 时参考）
    └── 02-device-binding-auto-init.md  自动初始化完整流程说明
```

---

## 快速开始

### 场景一：已有 API Key，手动配置

参考 `docs/01-openclaw-api-setup.md`，直接修改 `~/.openclaw/openclaw.json`。

### 场景二：用户在网站注册后设备自动配置（推荐）

**1. 上传脚本到设备**

```bash
scp scripts/claw-init.sh root@设备IP:/usr/local/bin/claw-init
chmod +x /usr/local/bin/claw-init
```

**2. 创建配置文件**

```bash
mkdir -p /etc/claw
# 参考 scripts/config.example 创建 /etc/claw/config
# 至少填写 SERVER_URL
echo "SERVER_URL=http://43.143.142.232:18081" > /etc/claw/config
```

**3. 设置开机自启（systemd）**

```bash
cat > /etc/systemd/system/claw-init.service << 'EOF'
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
EOF

systemctl enable claw-init
systemctl start claw-init
```

**4. 用户操作**

用户开机后，屏幕/日志会显示设备的机器码，用户在网站注册时填入该码，设备 10 秒内自动完成配置。

---

## 服务器信息

| 项目 | 值 |
|------|----|
| API Base URL | `http://43.143.142.232:18081/v1` |
| 用户注册页 | `http://43.143.142.232:18081/user/` |
| Key 格式 | `sk-claw-xxxxxx` |
| 设备绑定接口 | `POST /api/device/auth` |

---

## 详细文档

| 文档 | 内容 |
|------|------|
| `docs/00-implementation-guide.md` | **主文档**，告诉你需要实现什么，从这里开始 |
| `docs/01-openclaw-api-setup.md` | 手动配置 OpenClaw 的具体步骤 |
| `docs/02-device-binding-auto-init.md` | 自动绑定流程的完整说明 |
