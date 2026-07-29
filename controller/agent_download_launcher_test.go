package controller

import (
	"encoding/base64"
	"encoding/json"
	"strings"
	"testing"
	"unicode/utf16"
)

// Windows 启动器必须用 CRLF 换行：cmd.exe 解析纯 LF 的批处理时，
// 多行括号块会解析错乱，报 "The syntax of the command is incorrect."
func TestWindowsLauncherUsesCRLF(t *testing.T) {
	_, _, content, err := buildOpenCodeLauncher(
		"https://example.com", "windows-x64", "model-a", "model-b", "sk-test")
	if err != nil {
		t.Fatalf("buildOpenCodeLauncher: %v", err)
	}

	normalized := normalizeWindowsLineEndings("launcher.cmd", content)

	if strings.Contains(normalized, "\r\r\n") {
		t.Error("found doubled carriage returns, normalization ran twice")
	}
	for i, line := range strings.Split(normalized, "\n") {
		if line == "" {
			continue
		}
		if !strings.HasSuffix(line, "\r") {
			t.Errorf("line %d is not CRLF terminated: %q", i+1, line)
		}
	}
}

// mac 启动器是 bash 脚本，必须保持 LF，不能被 Windows 规则误伤
func TestMacLauncherKeepsLF(t *testing.T) {
	_, _, content, err := buildOpenCodeLauncher(
		"https://example.com", "mac-arm64", "model-a", "model-b", "sk-test")
	if err != nil {
		t.Fatalf("buildOpenCodeLauncher: %v", err)
	}

	normalized := normalizeWindowsLineEndings("theBestAI启动器.command", content)
	if strings.Contains(normalized, "\r\n") {
		t.Error("mac launcher must not be converted to CRLF")
	}
}

// 主模型与小模型相同时不能生成重复的 JSON 键
func TestOpenCodeConfigHasNoDuplicateModelKeys(t *testing.T) {
	cases := []struct {
		name       string
		model      string
		smallModel string
		wantKeys   int
	}{
		{"两个模型相同", "GreenToken-Qwen3-32B", "GreenToken-Qwen3-32B", 1},
		{"两个模型不同", "GreenToken-Qwen3-32B", "deepseek-v4-flash", 2},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			raw := buildOpenCodeConfigJSON("https://example.com", tc.model, tc.smallModel)

			var parsed struct {
				Provider map[string]struct {
					Models map[string]struct {
						Name string `json:"name"`
					} `json:"models"`
				} `json:"provider"`
			}
			if err := json.Unmarshal([]byte(raw), &parsed); err != nil {
				t.Fatalf("generated opencode.json is not valid JSON: %v\n%s", err, raw)
			}

			models := parsed.Provider["thebestai"].Models
			if len(models) != tc.wantKeys {
				t.Errorf("got %d model entries, want %d", len(models), tc.wantKeys)
			}
			if _, ok := models[tc.model]; !ok {
				t.Errorf("main model %q missing from config", tc.model)
			}
			if _, ok := models[tc.smallModel]; !ok {
				t.Errorf("small model %q missing from config", tc.smallModel)
			}

			// 逐字符统计键出现次数，Unmarshal 会静默合并重复键，抓不到问题
			if count := strings.Count(raw, `"`+tc.model+`": {`); count > 1 {
				t.Errorf("model key %q appears %d times in raw JSON", tc.model, count)
			}
		})
	}
}

// 内嵌的 PowerShell 段同样必须是合法 JSON
func TestWindowsLauncherEmbeddedConfigIsValidJSON(t *testing.T) {
	_, _, content, err := buildOpenCodeLauncher(
		"https://example.com", "windows-x64",
		"GreenToken-Qwen3-32B", "GreenToken-Qwen3-32B", "sk-test")
	if err != nil {
		t.Fatalf("buildOpenCodeLauncher: %v", err)
	}

	marker := "-EncodedCommand "
	index := strings.Index(content, marker)
	if index < 0 {
		t.Fatal("encoded PowerShell command not found in launcher")
	}
	encoded := strings.Fields(content[index+len(marker):])[0]

	decoded, err := base64.StdEncoding.DecodeString(encoded)
	if err != nil {
		t.Fatalf("decode base64: %v", err)
	}

	// PowerShell -EncodedCommand 使用 UTF-16LE
	units := make([]uint16, 0, len(decoded)/2)
	for i := 0; i+1 < len(decoded); i += 2 {
		units = append(units, uint16(decoded[i])|uint16(decoded[i+1])<<8)
	}
	script := string(utf16.Decode(units))

	if !strings.Contains(script, "opencode.json") {
		t.Error("decoded PowerShell does not write opencode.json")
	}
	if strings.Count(script, `"GreenToken-Qwen3-32B": {`) > 1 {
		t.Error("embedded config still contains duplicate model keys")
	}
}

// 浏览器必须等服务起来再打开，否则用户先看到"无法连接"
func TestWindowsLauncherDelaysBrowserOpen(t *testing.T) {
	_, _, content, err := buildOpenCodeLauncher(
		"https://example.com", "windows-x64", "model-a", "model-b", "sk-test")
	if err != nil {
		t.Fatalf("buildOpenCodeLauncher: %v", err)
	}

	if !strings.Contains(content, "Start-Sleep") {
		t.Error("browser open is not delayed until the server is up")
	}
}
