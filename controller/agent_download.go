package controller

import (
	"archive/zip"
	"bytes"
	"encoding/base64"
	"errors"
	"fmt"
	"io/fs"
	"net/http"
	"net/url"
	"sort"
	"strconv"
	"strings"
	"unicode/utf16"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	"github.com/gin-gonic/gin"

	"github.com/QuantumNous/new-api/setting/system_setting"
)

// OpenCode 启动器的默认模型。GreenToken 自有低碳模型作为主/小模型的默认值，
// 用户仍可在文档页选择其它模型覆盖。
const (
	defaultAgentModel      = "GreenToken-Qwen3-32B"
	defaultAgentSmallModel = "GreenToken-Qwen3-32B"
)

func DownloadAgentStarter(c *gin.Context) {
	project := cleanAgentParam(c.DefaultQuery("project", "opencode"), "opencode")
	platform := cleanAgentParam(c.DefaultQuery("platform", "mac-arm64"), "mac-arm64")
	model := cleanAgentParam(c.DefaultQuery("model", defaultAgentModel), defaultAgentModel)
	smallModel := cleanAgentParam(c.DefaultQuery("small_model", defaultAgentSmallModel), defaultAgentSmallModel)
	format := cleanAgentParam(c.DefaultQuery("format", "zip"), "zip")
	baseURL := strings.TrimRight(c.DefaultQuery("base_url", defaultAgentBaseURL()), "/")

	if project != "opencode" {
		c.JSON(http.StatusBadRequest, gin.H{
			"success": false,
			"message": "unsupported agent project",
		})
		return
	}

	agentKey, personalized, err := resolveAgentDownloadKey(c)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"success": false,
			"message": err.Error(),
		})
		return
	}

	if format == "launcher" {
		if !personalized || agentKey == "" {
			c.JSON(http.StatusBadRequest, gin.H{
				"success": false,
				"message": "launcher download requires a signed-in user with an active api key",
			})
			return
		}
		filename, contentType, content, err := buildOpenCodeLauncher(baseURL, platform, model, smallModel, agentKey)
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{
				"success": false,
				"message": err.Error(),
			})
			return
		}
		setAttachmentFilename(c, launcherFallbackFilename(platform), filename)
		c.Data(http.StatusOK, contentType, []byte(normalizeWindowsLineEndings(filename, content)))
		return
	}

	files := buildOpenCodeStarterFiles(baseURL, platform, model, smallModel, agentKey, personalized)
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)

	names := make([]string, 0, len(files))
	for name := range files {
		names = append(names, name)
	}
	sort.Strings(names)

	for _, name := range names {
		header := &zip.FileHeader{
			Name:   "thebestai-opencode-agent/" + name,
			Method: zip.Deflate,
		}
		header.SetMode(agentArchiveFileMode(name))

		w, err := zw.CreateHeader(header)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{
				"success": false,
				"message": "failed to create agent archive",
			})
			return
		}
		if _, err = w.Write([]byte(normalizeWindowsLineEndings(name, files[name]))); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{
				"success": false,
				"message": "failed to write agent archive",
			})
			return
		}
	}

	if err := zw.Close(); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"success": false,
			"message": "failed to finalize agent archive",
		})
		return
	}

	filename := fmt.Sprintf("thebestai-opencode-agent-%s.zip", platform)
	setAttachmentFilename(c, filename, filename)
	c.Data(http.StatusOK, "application/zip", buf.Bytes())
}

// windowsScriptSuffixes 列出必须使用 CRLF 换行的脚本类型。
// cmd.exe 解析纯 LF 的批处理时，多行括号块（if (...)、|| (...)）会解析错乱，
// 典型表现是 "The syntax of the command is incorrect." 或 ") was unexpected at this time."。
var windowsScriptSuffixes = []string{".cmd", ".bat", ".ps1"}

// normalizeWindowsLineEndings 把 Windows 脚本的换行统一成 CRLF。
// 先把已有的 CRLF 折回 LF，避免重复转换产生 \r\r\n。
func normalizeWindowsLineEndings(name string, content string) string {
	isWindowsScript := false
	for _, suffix := range windowsScriptSuffixes {
		if strings.HasSuffix(name, suffix) {
			isWindowsScript = true
			break
		}
	}
	if !isWindowsScript {
		return content
	}
	return strings.ReplaceAll(strings.ReplaceAll(content, "\r\n", "\n"), "\n", "\r\n")
}

func agentArchiveFileMode(name string) fs.FileMode {
	switch {
	case strings.HasSuffix(name, ".command"),
		strings.HasSuffix(name, ".sh"),
		strings.HasSuffix(name, ".cmd"),
		strings.HasSuffix(name, ".ps1"):
		return 0o755
	default:
		return 0o644
	}
}

func resolveAgentDownloadKey(c *gin.Context) (string, bool, error) {
	userID := c.GetInt("id")
	if userID == 0 {
		return "", false, nil
	}

	tokenID := 0
	tokenIDRaw := strings.TrimSpace(c.Query("token_id"))
	if tokenIDRaw != "" {
		parsedID, err := strconv.Atoi(tokenIDRaw)
		if err != nil || parsedID <= 0 {
			return "", false, errors.New("invalid token_id")
		}
		tokenID = parsedID
	}

	token, err := pickAgentDownloadToken(userID, tokenID)
	if err != nil {
		return "", false, err
	}

	return token.GetFullKey(), true, nil
}

func pickAgentDownloadToken(userID int, tokenID int) (*model.Token, error) {
	if tokenID > 0 {
		token, err := model.GetTokenByIds(tokenID, userID)
		if err != nil {
			return nil, fmt.Errorf("failed to load selected api key: %w", err)
		}
		if token.Status != common.TokenStatusEnabled {
			return nil, errors.New("selected api key is disabled")
		}
		if token.ExpiredTime != -1 && token.ExpiredTime <= common.GetTimestamp() {
			return nil, errors.New("selected api key is expired")
		}
		return token, nil
	}

	tokens, err := model.GetAllUserTokens(userID, 0, 100)
	if err != nil {
		return nil, fmt.Errorf("failed to load user api keys: %w", err)
	}
	for _, token := range tokens {
		if token.Status != common.TokenStatusEnabled {
			continue
		}
		if token.ExpiredTime != -1 && token.ExpiredTime <= common.GetTimestamp() {
			continue
		}
		return token, nil
	}
	return nil, errors.New("no active api key found for current user")
}

func defaultAgentBaseURL() string {
	serverAddress := strings.TrimSpace(system_setting.ServerAddress)
	if serverAddress == "" {
		return "https://thebestai.net"
	}
	return serverAddress
}

func cleanAgentParam(value, fallback string) string {
	value = strings.TrimSpace(value)
	if value == "" {
		return fallback
	}
	if len(value) > 80 {
		return fallback
	}
	for _, r := range value {
		if (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') || r == '-' || r == '_' || r == '.' {
			continue
		}
		return fallback
	}
	return value
}

func setAttachmentFilename(c *gin.Context, asciiName string, displayName string) {
	c.Header(
		"Content-Disposition",
		fmt.Sprintf(`attachment; filename="%s"; filename*=UTF-8''%s`, asciiName, url.PathEscape(displayName)),
	)
}

func launcherFallbackFilename(platform string) string {
	switch platform {
	case "windows-x64":
		return "thebestai-launcher.cmd"
	default:
		return "thebestai-launcher.command"
	}
}

// openCodeModelEntries 渲染 models 段。
// 主模型与小模型可能是同一个（默认就都是 GreenToken 低碳模型），
// 此时必须去重，否则会生成重复的 JSON 键，严格解析器会直接报错。
func openCodeModelEntries(model, smallModel string) string {
	names := []string{model}
	if smallModel != model {
		names = append(names, smallModel)
	}

	entries := make([]string, 0, len(names))
	for _, name := range names {
		entries = append(entries, fmt.Sprintf(`        %q: { "name": %q }`, name, name))
	}
	return strings.Join(entries, ",\n")
}

func buildOpenCodeConfigJSON(baseURL, model, smallModel string) string {
	return fmt.Sprintf(`{
  "provider": {
    "thebestai": {
      "npm": "@ai-sdk/openai-compatible",
      "name": "thebestai Agent Relay",
      "options": {
        "baseURL": "%s",
        "apiKey": "{env:THEBESTAI_AGENT_KEY}"
      },
      "models": {
%s
      }
    }
  },
  "model": "thebestai/%s",
  "small_model": "thebestai/%s"
}
`, strings.TrimRight(baseURL, "/")+"/v1", openCodeModelEntries(model, smallModel), model, smallModel)
}

func buildAgentEnvJSON(agentKey, model, smallModel string) string {
	return fmt.Sprintf(`{
  "THEBESTAI_AGENT_KEY": %q,
  "THEBESTAI_AGENT_MODEL": %q,
  "THEBESTAI_AGENT_SMALL_MODEL": %q
}
`, agentKey, model, smallModel)
}

func utf16LEBase64(value string) string {
	encoded := utf16.Encode([]rune(value))
	buf := make([]byte, 0, len(encoded)*2)
	for _, r := range encoded {
		buf = append(buf, byte(r), byte(r>>8))
	}
	return base64.StdEncoding.EncodeToString(buf)
}

func bundledNodePackage(platform string) (dirName string, archiveName string, downloadURL string, err error) {
	const nodeVersion = "v20.20.2"
	const nodeMirrorBase = "https://npmmirror.com/mirrors/node/" + nodeVersion + "/"

	switch platform {
	case "mac-arm64":
		archiveName = "node-v20.20.2-darwin-arm64.tar.gz"
	case "mac-x64":
		archiveName = "node-v20.20.2-darwin-x64.tar.gz"
	case "windows-x64":
		archiveName = "node-v20.20.2-win-x64.zip"
	default:
		return "", "", "", errors.New("unsupported launcher platform")
	}

	dirName = strings.TrimSuffix(archiveName, ".tar.gz")
	dirName = strings.TrimSuffix(dirName, ".zip")
	return dirName, archiveName, nodeMirrorBase + archiveName, nil
}

func buildOpenCodeLauncher(baseURL, platform, model, smallModel, agentKey string) (string, string, string, error) {
	opencodeConfig := buildOpenCodeConfigJSON(baseURL, model, smallModel)
	agentEnv := buildAgentEnvJSON(agentKey, model, smallModel)
	nodeDirName, nodeArchiveName, nodeURL, err := bundledNodePackage(platform)
	if err != nil {
		return "", "", "", err
	}

	switch platform {
	case "mac-arm64", "mac-x64":
		content := fmt.Sprintf(`#!/usr/bin/env bash
set -euo pipefail

NPM_REGISTRY='https://registry.npmmirror.com'
AGENT_KEY=%q
NODE_URL=%q
NODE_DIR_NAME=%q
NODE_ARCHIVE_NAME=%q
AGENT_DIR="$HOME/.config/thebestai-agent"
RUNTIME_DIR="$AGENT_DIR/runtime"
NODE_ROOT="$RUNTIME_DIR/$NODE_DIR_NAME"
NODE_BIN_DIR="$NODE_ROOT/bin"

ensure_node() {
  if command -v node >/dev/null 2>&1 && command -v npm >/dev/null 2>&1; then
    return
  fi

  mkdir -p "$RUNTIME_DIR"
  if [ ! -x "$NODE_BIN_DIR/node" ] || [ ! -x "$NODE_BIN_DIR/npm" ]; then
    TMP_DIR="$(mktemp -d)"
    ARCHIVE_PATH="$TMP_DIR/$NODE_ARCHIVE_NAME"
    echo "Downloading portable Node.js from npmmirror..."
    if command -v curl >/dev/null 2>&1; then
      curl -fL --retry 3 --connect-timeout 15 "$NODE_URL" -o "$ARCHIVE_PATH"
    elif command -v wget >/dev/null 2>&1; then
      wget -O "$ARCHIVE_PATH" "$NODE_URL"
    else
      echo "curl or wget is required before theBestAI can self-install Node.js."
      echo "China mirror: https://npmmirror.com/mirrors/node/"
      exit 1
    fi
    rm -rf "$NODE_ROOT"
    tar -xzf "$ARCHIVE_PATH" -C "$RUNTIME_DIR"
    rm -rf "$TMP_DIR"
  fi

  export PATH="$NODE_BIN_DIR:$PATH"
  if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
    echo "Portable Node.js bootstrap failed."
    exit 1
  fi
}

ensure_node

export npm_config_registry="$NPM_REGISTRY"
NPM_PREFIX="$(npm prefix -g 2>/dev/null || true)"
if [ -n "$NPM_PREFIX" ]; then
  export PATH="$NPM_PREFIX/bin:$PATH"
fi

if ! command -v opencode >/dev/null 2>&1; then
  echo "Installing OpenCode from npmmirror..."
  npm install -g opencode-ai@latest --registry="$NPM_REGISTRY"
  NPM_PREFIX="$(npm prefix -g 2>/dev/null || true)"
  if [ -n "$NPM_PREFIX" ]; then
    export PATH="$NPM_PREFIX/bin:$PATH"
  fi
fi

if ! command -v opencode >/dev/null 2>&1; then
  echo "OpenCode install failed."
  exit 1
fi

OPENCODE_DIR="$HOME/.config/opencode"
mkdir -p "$OPENCODE_DIR" "$AGENT_DIR"

cat > "$OPENCODE_DIR/opencode.json" <<'JSON'
%s
JSON

cat > "$AGENT_DIR/env.json" <<'JSON'
%s
JSON

export THEBESTAI_AGENT_KEY="$AGENT_KEY"
( sleep 2; command -v open >/dev/null 2>&1 && open "http://127.0.0.1:4096" >/dev/null 2>&1 || true ) &
echo "Starting theBestAI launcher at http://127.0.0.1:4096"
opencode web --port 4096
`, agentKey, nodeURL, nodeDirName, nodeArchiveName, opencodeConfig, agentEnv)
		return "theBestAI启动器.command", "text/plain; charset=utf-8", content, nil
	case "windows-x64":
		powerShellScript := fmt.Sprintf(`$ErrorActionPreference = 'Stop'
$opencodeDir = Join-Path $HOME '.config\opencode'
$agentDir = Join-Path $HOME '.config\thebestai-agent'
New-Item -ItemType Directory -Force -Path $opencodeDir | Out-Null
New-Item -ItemType Directory -Force -Path $agentDir | Out-Null
@'
%s
'@ | Set-Content -Path (Join-Path $opencodeDir 'opencode.json') -Encoding UTF8
@'
%s
'@ | Set-Content -Path (Join-Path $agentDir 'env.json') -Encoding UTF8
Write-Host 'Configured theBestAI launcher for %s'
`, opencodeConfig, agentEnv, model)
		content := fmt.Sprintf(`@echo off
setlocal
set "NPM_REGISTRY=https://registry.npmmirror.com"
set "THEBESTAI_AGENT_KEY=%s"
set "AGENT_DIR=%%USERPROFILE%%\.config\thebestai-agent"
set "RUNTIME_DIR=%%AGENT_DIR%%\runtime"
set "NODE_DIR=%%RUNTIME_DIR%%\%s"
set "NODE_URL=%s"
set "NODE_ARCHIVE=%%TEMP%%\%s"

set "NEED_NODE="
where node >nul 2>nul || set "NEED_NODE=1"
where npm >nul 2>nul || set "NEED_NODE=1"

if defined NEED_NODE (
  if not exist "%%NODE_DIR%%\node.exe" (
    echo Downloading portable Node.js from npmmirror...
    powershell -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue'; New-Item -ItemType Directory -Force -Path $env:RUNTIME_DIR | Out-Null; Invoke-WebRequest -Uri $env:NODE_URL -OutFile $env:NODE_ARCHIVE; if (Test-Path $env:NODE_DIR) { Remove-Item -Recurse -Force $env:NODE_DIR }; Expand-Archive -LiteralPath $env:NODE_ARCHIVE -DestinationPath $env:RUNTIME_DIR -Force"
    if errorlevel 1 (
      echo Portable Node.js download failed.
      pause
      exit /b 1
    )
    del /f /q "%%NODE_ARCHIVE%%" >nul 2>nul
  )
  if exist "%%NODE_DIR%%\node.exe" set "PATH=%%NODE_DIR%%;%%PATH%%"
)

where node >nul 2>nul || (
  echo Portable Node.js bootstrap failed.
  pause
  exit /b 1
)

where npm >nul 2>nul || (
  echo npm is still unavailable after bootstrap.
  pause
  exit /b 1
)

set "npm_config_registry=%%NPM_REGISTRY%%"
for /f "usebackq delims=" %%%%i in (`+"`"+`npm prefix -g 2^>nul`+"`"+`) do set "NPM_PREFIX=%%%%i"
if defined NPM_PREFIX set "PATH=%%NPM_PREFIX%%;%%PATH%%"

where opencode >nul 2>nul || (
  echo Installing OpenCode from npmmirror...
  call npm install -g opencode-ai@latest --registry=%%NPM_REGISTRY%%
  if errorlevel 1 (
    echo OpenCode install failed.
    pause
    exit /b 1
  )
)

for /f "usebackq delims=" %%%%i in (`+"`"+`npm prefix -g 2^>nul`+"`"+`) do set "NPM_PREFIX=%%%%i"
if defined NPM_PREFIX set "PATH=%%NPM_PREFIX%%;%%PATH%%"

where opencode >nul 2>nul || (
  echo OpenCode install failed.
  pause
  exit /b 1
)

powershell -NoProfile -ExecutionPolicy Bypass -EncodedCommand %s
if errorlevel 1 (
  echo Failed to write theBestAI config.
  pause
  exit /b 1
)

rem 延迟到服务起来之后再开浏览器，否则会先撞一个"无法连接"页面
start "" /min powershell -NoProfile -Command "Start-Sleep -Seconds 3; Start-Process 'http://127.0.0.1:4096'" >nul 2>nul
echo Starting theBestAI launcher at http://127.0.0.1:4096
opencode web --port 4096
`, agentKey, nodeDirName, nodeURL, nodeArchiveName, utf16LEBase64(powerShellScript))
		return "theBestAI启动器.cmd", "text/plain; charset=utf-8", content, nil
	default:
		return "", "", "", errors.New("unsupported launcher platform")
	}
}

func buildOpenCodeStarterFiles(baseURL, platform, model, smallModel, agentKey string, personalized bool) map[string]string {
	bootstrapURL := baseURL + "/api/agent/bootstrap"
	keyComment := `  "agentKey": "",`
	readmeUsage := `下载后先把你的 thebestai API Key 写入环境变量，或者在 agent-download.json 里填入 agentKey。`
	primaryLaunchStep := `先安装 Node.js 20+，然后按下面的脚本方式启动。`
	macGatekeeperNote := ""
	safetyNote := `下载包里不应该保存真实供应商 API Key。生产环境应在 agent-download.json 写入一次性 bootstrapToken，首次启动后换取 thebestai Agent Key。`
	if personalized && agentKey != "" {
		keyComment = fmt.Sprintf(`  "agentKey": %q,`, agentKey)
		readmeUsage = `这个下载包已经写入你当前选择的 thebestai API Key 和模型。`
		safetyNote = `这个安装包已经包含你的 thebestai 中转站 API Key，仅供你本人使用。不要转发给其他人，也不要上传到公开位置。`
		switch platform {
		case "windows-x64":
			primaryLaunchStep = `解压后优先双击根目录里的 theBestAI启动器.cmd。浏览器、企业微信、钉钉之类环境对 zip 更稳定，解压后再启动。`
		default:
			primaryLaunchStep = `解压后优先双击根目录里的 theBestAI启动器.command。第一次如果系统拦截，请右键打开一次，后续就可以直接双击。`
			macGatekeeperNote = `
## Mac 首次打开说明

如果 macOS 提示 “Apple could not verify ... is free of malware” 或 “Not Opened”，这是 Gatekeeper 在拦截未公证脚本，不是启动器逻辑出错。

优先按下面顺序处理：

1. 在 Finder 里右键 ` + "`theBestAI启动器.command`" + ` -> 打开
2. 如果还是拦截，打开“系统设置 -> 隐私与安全性”，在页面底部点“仍要打开”
3. 如果你更想用终端方式，直接运行：

       bash "./Mac-终端启动.sh"
`
		}
	}

	readme := fmt.Sprintf(`# thebestai OpenCode Agent

这个包会把 OpenCode 配置到 thebestai 中转站。

%s

## 推荐启动方式

%s

%s

## Mac / Linux

    cd thebestai-opencode-agent
    chmod +x scripts/install.sh
    ./scripts/install.sh

## Windows PowerShell

    cd thebestai-opencode-agent
    powershell -ExecutionPolicy Bypass -File .\scripts\install.ps1

## 模型

- 主模型：%s
- 小模型：%s

## 安全说明

%s
`, readmeUsage, primaryLaunchStep, macGatekeeperNote, model, smallModel, safetyNote)

	agentConfig := fmt.Sprintf(`{
  "relayBaseUrl": "%s",
  "bootstrapUrl": "%s",
%s
  "bootstrapToken": "PASTE_BOOTSTRAP_TOKEN_HERE",
  "platform": "%s",
  "model": "%s",
  "smallModel": "%s"
}
`, baseURL, bootstrapURL, keyComment, platform, model, smallModel)

	configure := `import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const configPath = process.argv[2] || "agent-download.json";
const input = JSON.parse(fs.readFileSync(configPath, "utf8"));
const home = os.homedir();
const opencodeDir = path.join(home, ".config", "opencode");
const agentDir = path.join(home, ".config", "thebestai-agent");
fs.mkdirSync(opencodeDir, { recursive: true });
fs.mkdirSync(agentDir, { recursive: true });

let agentKey = process.env.THEBESTAI_AGENT_KEY || input.agentKey || "";
if (!agentKey && input.bootstrapToken && !input.bootstrapToken.includes("PASTE_")) {
  const res = await fetch(input.bootstrapUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      bootstrapToken: input.bootstrapToken,
      deviceName: os.hostname(),
      platform: input.platform,
    }),
  });
  if (!res.ok) {
    throw new Error("bootstrap failed: " + res.status + " " + await res.text());
  }
  const data = await res.json();
  agentKey = data.agentKey || data.agent_key || "";
}

if (!agentKey) {
  console.error("Missing THEBESTAI_AGENT_KEY. Set it before running install, or provide a real bootstrapToken.");
  process.exit(1);
}

const opencodeConfig = {
  provider: {
    thebestai: {
      npm: "@ai-sdk/openai-compatible",
      name: "thebestai Agent Relay",
      options: {
        baseURL: input.relayBaseUrl.replace(/\/$/, "") + "/v1",
        apiKey: "{env:THEBESTAI_AGENT_KEY}",
      },
      models: {
        [input.model]: { name: input.model },
        [input.smallModel]: { name: input.smallModel },
      },
    },
  },
  model: "thebestai/" + input.model,
  small_model: "thebestai/" + input.smallModel,
};

fs.writeFileSync(path.join(opencodeDir, "opencode.json"), JSON.stringify(opencodeConfig, null, 2));
fs.writeFileSync(path.join(agentDir, "env.json"), JSON.stringify({
  THEBESTAI_AGENT_KEY: agentKey,
  THEBESTAI_AGENT_MODEL: input.model,
  THEBESTAI_AGENT_SMALL_MODEL: input.smallModel,
}, null, 2));
console.log("Configured OpenCode for", input.model);
`

	readEnv := `import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const key = process.argv[2];
const envPath = path.join(os.homedir(), ".config", "thebestai-agent", "env.json");
const env = JSON.parse(fs.readFileSync(envPath, "utf8"));
process.stdout.write(String(env[key] || ""));
`

	installSh := `#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js 20+ is required. Install from a China mirror if needed: https://npmmirror.com/mirrors/node/"
  exit 1
fi

if ! command -v npm >/dev/null 2>&1; then
  echo "npm is required before theBestAI can start."
  exit 1
fi

if ! command -v opencode >/dev/null 2>&1; then
  export npm_config_registry="https://registry.npmmirror.com"
  NPM_PREFIX="$(npm prefix -g 2>/dev/null || true)"
  if [ -n "$NPM_PREFIX" ]; then
    export PATH="$NPM_PREFIX/bin:$PATH"
  fi
  npm install -g opencode-ai@latest --registry="https://registry.npmmirror.com"
  NPM_PREFIX="$(npm prefix -g 2>/dev/null || true)"
  if [ -n "$NPM_PREFIX" ]; then
    export PATH="$NPM_PREFIX/bin:$PATH"
  fi
fi

node "$ROOT/scripts/configure.mjs" "$ROOT/agent-download.json"

export THEBESTAI_AGENT_KEY="$(node "$ROOT/scripts/read-env.mjs" THEBESTAI_AGENT_KEY)"

echo "Starting OpenCode Web at http://127.0.0.1:4096"
opencode web --port 4096
`

	installPs1 := `$Root = Split-Path -Parent $PSScriptRoot

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Host "Node.js 20+ is required. China mirror: https://npmmirror.com/mirrors/node/"
  exit 1
}

if (-not (Get-Command npm -ErrorAction SilentlyContinue)) {
  Write-Host "npm is required before theBestAI can start."
  exit 1
}

if (-not (Get-Command opencode -ErrorAction SilentlyContinue)) {
  $env:npm_config_registry = "https://registry.npmmirror.com"
  npm i -g opencode-ai@latest --registry=https://registry.npmmirror.com
}

node "$Root\scripts\configure.mjs" "$Root\agent-download.json"

$env:THEBESTAI_AGENT_KEY = node "$Root\scripts\read-env.mjs" THEBESTAI_AGENT_KEY

Write-Host "Starting OpenCode Web at http://127.0.0.1:4096"
opencode web --port 4096
`

	runDemoSh := `#!/usr/bin/env bash
set -euo pipefail

DEMO_DIR="${HOME}/thebestai-agent-demo"
mkdir -p "$DEMO_DIR"
cd "$DEMO_DIR"

cat > README.md <<'EOF'
# thebestai Agent Demo

Ask the agent to create a tiny health-check page or script in this folder.
EOF

opencode run "请阅读当前 demo 项目，创建一个简单健康检查脚本，并说明如何运行。"
`

	runDemoPs1 := `$DemoDir = Join-Path $HOME "thebestai-agent-demo"
New-Item -ItemType Directory -Force -Path $DemoDir | Out-Null
Set-Location $DemoDir

@"
# thebestai Agent Demo

Ask the agent to create a tiny health-check page or script in this folder.
"@ | Set-Content -Encoding UTF8 README.md

opencode run "请阅读当前 demo 项目，创建一个简单健康检查脚本，并说明如何运行。"
`

	macTerminalStart := `#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
bash "$ROOT/scripts/install.sh"
`

	files := map[string]string{
		"README.md":               readme,
		"agent-download.json":     agentConfig,
		"scripts/configure.mjs":   configure,
		"scripts/install.ps1":     installPs1,
		"scripts/install.sh":      installSh,
		"scripts/read-env.mjs":    readEnv,
		"scripts/run-demo.ps1":    runDemoPs1,
		"scripts/run-demo.sh":     runDemoSh,
		"templates/opencode.json": buildOpenCodeConfigJSON(baseURL, model, smallModel),
	}

	if platform == "mac-arm64" || platform == "mac-x64" {
		files["Mac-终端启动.sh"] = macTerminalStart
	}

	if personalized && agentKey != "" {
		launcherName, _, launcherContent, err := buildOpenCodeLauncher(baseURL, platform, model, smallModel, agentKey)
		if err == nil {
			files[launcherName] = launcherContent
		}
	}

	return files
}
