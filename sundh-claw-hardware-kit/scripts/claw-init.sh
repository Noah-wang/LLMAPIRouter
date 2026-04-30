#!/bin/bash
# SUNDH CLAW 设备初始化脚本
# 持续轮询 LLMAPIRouter，直到设备被绑定，然后自动写入 OpenClaw 配置

CONFIG_FILE="${HOME}/.openclaw/openclaw.json"
CLAW_ENV="/etc/claw/config"
POLL_INTERVAL=10   # 未绑定时每隔几秒重试

# ── 读取配置 ──────────────────────────────────────────────────────────────────
if [ -f "$CLAW_ENV" ]; then
  source "$CLAW_ENV"
fi

SERVER_URL="${SERVER_URL:-http://43.143.142.232:18081}"

# ── 自动生成或读取 device_id ──────────────────────────────────────────────────
get_device_id() {
  # 优先读取固定配置
  if [ -n "$DEVICE_ID" ]; then
    echo "$DEVICE_ID"
    return
  fi
  # 其次用 MAC 地址（去掉冒号）
  local mac
  mac=$(cat /sys/class/net/eth0/address 2>/dev/null | tr -d ':')
  if [ -n "$mac" ] && [ "$mac" != "000000000000" ]; then
    echo "$mac"
    return
  fi
  # 最后用 /etc/machine-id（Linux 通用）
  if [ -f /etc/machine-id ]; then
    head -c 32 /etc/machine-id
    return
  fi
  # 生成随机 ID 并持久化
  local id_file="/etc/claw/device_id"
  if [ -f "$id_file" ]; then
    cat "$id_file"
  else
    local new_id
    new_id=$(cat /proc/sys/kernel/random/uuid 2>/dev/null || python3 -c "import uuid; print(str(uuid.uuid4()))")
    mkdir -p /etc/claw && echo "$new_id" > "$id_file"
    echo "$new_id"
  fi
}

DEVICE_ID=$(get_device_id)

echo "╔══════════════════════════════════════════╗"
echo "║        SUNDH CLAW 设备初始化             ║"
echo "╠══════════════════════════════════════════╣"
echo "║ 设备号：$DEVICE_ID"
echo "║ 服务器：$SERVER_URL"
echo "╚══════════════════════════════════════════╝"
echo ""
echo "请在网站注册时填入上方设备号，等待绑定..."
echo ""

# ── 轮询直到绑定成功 ──────────────────────────────────────────────────────────
while true; do
  HTTP_CODE=$(curl -s -o /tmp/claw_auth_resp.json -w "%{http_code}" \
    -X POST "$SERVER_URL/api/device/auth" \
    -H "Content-Type: application/json" \
    -d "{\"device_id\": \"$DEVICE_ID\"}" 2>/dev/null)

  if [ "$HTTP_CODE" = "200" ]; then
    # 绑定成功
    API_KEY=$(python3 -c "
import json
d = json.load(open('/tmp/claw_auth_resp.json'))
tokens = d.get('tokens', [])
if tokens:
    print(tokens[0]['key'])
" 2>/dev/null)

    USER_NAME=$(python3 -c "
import json
d = json.load(open('/tmp/claw_auth_resp.json'))
print(d.get('user', {}).get('display_name', 'unknown'))
" 2>/dev/null)

    if [ -z "$API_KEY" ]; then
      echo "[$(date '+%H:%M:%S')] 账号 $USER_NAME 已绑定，但暂无有效密钥，${POLL_INTERVAL}s 后重试..."
      sleep $POLL_INTERVAL
      continue
    fi

    # 从 token 的 models 字段拿第一个可用模型，用于默认模型和验证
    FIRST_MODEL=$(python3 -c "
import json
d = json.load(open('/tmp/claw_auth_resp.json'))
tokens = d.get('tokens', [])
if tokens:
    models = tokens[0].get('models', '')
    if models:
        print(models.split(',')[0].strip())
    else:
        print('')  # 空 = 不限，后面会用 /v1/models 查第一个
" 2>/dev/null)

    # 如果 token 不限制模型，从服务器拉模型列表取第一个
    if [ -z "$FIRST_MODEL" ]; then
      FIRST_MODEL=$(curl -sf "$SERVER_URL/v1/models" \
        -H "Authorization: Bearer $API_KEY" 2>/dev/null \
        | python3 -c "import sys,json; d=json.load(sys.stdin); print(d['data'][0]['id'] if d.get('data') else '')" 2>/dev/null)
    fi

    echo "[$(date '+%H:%M:%S')] ✓ 绑定成功！用户：$USER_NAME"
    echo "[$(date '+%H:%M:%S')] 可用模型：${FIRST_MODEL:-（未知）}"

    # ── 验证 key 能实际调通 ───────────────────────────────────────────────────
    if [ -n "$FIRST_MODEL" ]; then
      echo "[$(date '+%H:%M:%S')] 正在验证 key 可用性..."
      TEST_RESP=$(curl -sf -X POST "$SERVER_URL/v1/chat/completions" \
        -H "Authorization: Bearer $API_KEY" \
        -H "Content-Type: application/json" \
        -d "{\"model\":\"$FIRST_MODEL\",\"messages\":[{\"role\":\"user\",\"content\":\"hi\"}],\"max_tokens\":5}" \
        2>/dev/null)
      if echo "$TEST_RESP" | python3 -c "import sys,json; d=json.load(sys.stdin); exit(0 if d.get('choices') else 1)" 2>/dev/null; then
        echo "[$(date '+%H:%M:%S')] ✓ Key 验证通过，服务可用"
      else
        ERR=$(echo "$TEST_RESP" | python3 -c "import sys,json; print(json.load(sys.stdin).get('error',{}).get('message','未知错误'))" 2>/dev/null)
        echo "[$(date '+%H:%M:%S')] ✗ Key 验证失败：$ERR"
        echo "[$(date '+%H:%M:%S')] 检查服务器渠道配置，${POLL_INTERVAL}s 后重试..."
        sleep $POLL_INTERVAL
        continue
      fi
    fi

    echo "[$(date '+%H:%M:%S')] 正在写入 OpenClaw 配置..."

    # 写入 openclaw.json：auth profile + 默认模型
    python3 - "$CONFIG_FILE" "$API_KEY" "$SERVER_URL" "$FIRST_MODEL" <<'PYEOF'
import sys, json, os, shutil

config_path  = sys.argv[1]
api_key      = sys.argv[2]
server_url   = sys.argv[3].rstrip('/')
first_model  = sys.argv[4] if len(sys.argv) > 4 else ''

with open(config_path, 'r') as f:
    config = json.load(f)

# 写入 auth profile
config.setdefault('auth', {}).setdefault('profiles', {})
config['auth']['profiles']['openai:clawapi'] = {
    "provider": "openai",
    "mode": "api_key",
    "apiKey": api_key,
    "baseUrl": f"{server_url}/v1"
}

# 把默认模型切到我们的服务器
if first_model:
    model_key = f"openai:clawapi/{first_model}"
    config.setdefault('agents', {}).setdefault('defaults', {}).setdefault('models', {})
    config['agents']['defaults']['models'][model_key] = {"alias": "claw-default"}
    config['agents']['defaults']['model'] = {
        "primary": model_key,
        "fallbacks": []
    }
    print(f"[claw-init] 默认模型已设置为：{model_key}")

backup = config_path + '.bak'
shutil.copy2(config_path, backup)

with open(config_path, 'w') as f:
    json.dump(config, f, indent=2, ensure_ascii=False)

print(f"[claw-init] 配置已写入：{config_path}")
PYEOF

    echo "[$(date '+%H:%M:%S')] 初始化完成 ✓ 设备已就绪"
    rm -f /tmp/claw_auth_resp.json
    exit 0

  elif [ "$HTTP_CODE" = "404" ]; then
    echo "[$(date '+%H:%M:%S')] 等待绑定中... (设备号: $DEVICE_ID)"
  else
    echo "[$(date '+%H:%M:%S')] 服务器无响应 (HTTP $HTTP_CODE)，${POLL_INTERVAL}s 后重试..."
  fi

  sleep $POLL_INTERVAL
done
