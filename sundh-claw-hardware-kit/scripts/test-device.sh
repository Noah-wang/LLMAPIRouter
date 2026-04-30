#!/bin/bash
# 模拟设备脚本 —— 检测到绑定后直接写入 openclaw.json
# 用法：bash test-device.sh [设备码]

DEVICE_ID="${1:-test-device-001}"
SERVER_URL="${SERVER_URL:-http://localhost:8080}"
CONFIG_FILE="${HOME}/.openclaw/openclaw.json"
POLL_INTERVAL=3

echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "  模拟设备启动"
echo "  设备码：$DEVICE_ID"
echo "  服务器：$SERVER_URL"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo ""
echo "现在去网站注册，机器码填：$DEVICE_ID"
echo "等待绑定..."
echo ""

while true; do
  HTTP_CODE=$(curl -s -o /tmp/test_device_resp.json -w "%{http_code}" \
    -X POST "$SERVER_URL/api/device/auth" \
    -H "Content-Type: application/json" \
    -d "{\"device_id\": \"$DEVICE_ID\"}" 2>/dev/null)

  if [ "$HTTP_CODE" = "200" ]; then
    API_KEY=$(python3 -c "
import json
d = json.load(open('/tmp/test_device_resp.json'))
tokens = d.get('tokens', [])
if tokens: print(tokens[0]['key'])
" 2>/dev/null)

    USER_NAME=$(python3 -c "
import json
d = json.load(open('/tmp/test_device_resp.json'))
print(d.get('user', {}).get('display_name', 'unknown'))
" 2>/dev/null)

    if [ -z "$API_KEY" ]; then
      echo "[$(date '+%H:%M:%S')] 账号 $USER_NAME 已绑定，暂无密钥，继续等待..."
      sleep $POLL_INTERVAL
      continue
    fi

    echo "[$(date '+%H:%M:%S')] ✓ 绑定成功！用户：$USER_NAME"

    # 拿第一个可用模型
    FIRST_MODEL=$(python3 -c "
import json
d = json.load(open('/tmp/test_device_resp.json'))
tokens = d.get('tokens', [])
if tokens:
    models = tokens[0].get('models', '')
    if models: print(models.split(',')[0].strip())
" 2>/dev/null)

    if [ -z "$FIRST_MODEL" ]; then
      FIRST_MODEL=$(curl -sf "$SERVER_URL/v1/models" \
        -H "Authorization: Bearer $API_KEY" 2>/dev/null \
        | python3 -c "import sys,json; d=json.load(sys.stdin); print(d['data'][0]['id'] if d.get('data') else '')" 2>/dev/null)
    fi

    echo "[$(date '+%H:%M:%S')] 可用模型：${FIRST_MODEL:-（未知）}"
    echo "[$(date '+%H:%M:%S')] 验证 Key..."

    # 验证 key 能调通
    if [ -n "$FIRST_MODEL" ]; then
      TEST=$(curl -sf -X POST "$SERVER_URL/v1/chat/completions" \
        -H "Authorization: Bearer $API_KEY" \
        -H "Content-Type: application/json" \
        -d "{\"model\":\"$FIRST_MODEL\",\"messages\":[{\"role\":\"user\",\"content\":\"hi\"}],\"max_tokens\":20}" 2>/dev/null)
      if ! echo "$TEST" | python3 -c "import sys,json; exit(0 if json.load(sys.stdin).get('choices') else 1)" 2>/dev/null; then
        ERR=$(echo "$TEST" | python3 -c "import sys,json; print(json.load(sys.stdin).get('error',{}).get('message',''))" 2>/dev/null)
        echo "[$(date '+%H:%M:%S')] ✗ Key 验证失败：$ERR，继续等待..."
        sleep $POLL_INTERVAL
        continue
      fi
      echo "[$(date '+%H:%M:%S')] ✓ Key 验证通过"
    fi

    # 写入 openclaw.json
    echo "[$(date '+%H:%M:%S')] 写入 openclaw.json..."
    python3 - "$CONFIG_FILE" "$API_KEY" "$SERVER_URL" "$FIRST_MODEL" << 'PYEOF'
import sys, json, os, shutil

config_path = sys.argv[1]
api_key     = sys.argv[2]
server_url  = sys.argv[3].rstrip('/')
first_model = sys.argv[4] if len(sys.argv) > 4 else ''

with open(config_path, 'r') as f:
    config = json.load(f)

config.setdefault('auth', {}).setdefault('profiles', {})
config['auth']['profiles']['openai:clawapi'] = {
    "provider": "openai",
    "mode": "api_key",
    "apiKey": api_key,
    "baseUrl": f"{server_url}/v1"
}

if first_model:
    model_key = f"openai:clawapi/{first_model}"
    config.setdefault('agents', {}).setdefault('defaults', {})
    config['agents']['defaults']['model'] = {
        "primary": model_key,
        "fallbacks": []
    }
    config['agents']['defaults'].setdefault('models', {})[model_key] = {"alias": "Claw Default"}

shutil.copy2(config_path, config_path + '.bak')
with open(config_path, 'w') as f:
    json.dump(config, f, indent=2, ensure_ascii=False)
PYEOF

    echo ""
    echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
    echo "  ✓ 初始化完成，openclaw.json 已更新"
    echo "  Key: $API_KEY"
    echo "  模型: $FIRST_MODEL"
    echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
    rm -f /tmp/test_device_resp.json
    exit 0

  elif [ "$HTTP_CODE" = "404" ]; then
    echo "[$(date '+%H:%M:%S')] 等待中... (未绑定)"
  else
    echo "[$(date '+%H:%M:%S')] 服务器无响应 (HTTP $HTTP_CODE)"
  fi

  sleep $POLL_INTERVAL
done
