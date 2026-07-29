package controller

import (
	"archive/zip"
	"bytes"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
)

func openAgentArchive(t *testing.T, body []byte) *zip.Reader {
	t.Helper()

	reader, err := zip.NewReader(bytes.NewReader(body), int64(len(body)))
	if err != nil {
		t.Fatalf("failed to open zip: %v", err)
	}
	return reader
}

func unzipAgentArchive(t *testing.T, body []byte) map[string]string {
	t.Helper()

	reader := openAgentArchive(t, body)

	files := make(map[string]string, len(reader.File))
	for _, file := range reader.File {
		rc, err := file.Open()
		if err != nil {
			t.Fatalf("failed to open zip entry %s: %v", file.Name, err)
		}
		content, err := io.ReadAll(rc)
		_ = rc.Close()
		if err != nil {
			t.Fatalf("failed to read zip entry %s: %v", file.Name, err)
		}
		files[file.Name] = string(content)
	}
	return files
}

func TestDownloadAgentStarterPersonalizesAgentKey(t *testing.T) {
	db := setupTokenControllerTestDB(t)
	token := seedToken(t, db, 1, "starter-key", "agent-key-123")

	ctx, recorder := newAuthenticatedContext(
		t,
		http.MethodGet,
		"/api/agent/download?project=opencode&platform=windows-x64&model=kimi-k2.7-code&small_model=deepseek-v4-flash&token_id="+strconv.Itoa(token.Id),
		nil,
		1,
	)

	DownloadAgentStarter(ctx)

	if recorder.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", recorder.Code, recorder.Body.String())
	}

	files := unzipAgentArchive(t, recorder.Body.Bytes())
	config := files["thebestai-opencode-agent/agent-download.json"]
	if !strings.Contains(config, `"agentKey": "agent-key-123"`) {
		t.Fatalf("expected personalized agent key in archive config, got: %s", config)
	}
	readme := files["thebestai-opencode-agent/README.md"]
	if !strings.Contains(readme, "已经写入你当前选择的 thebestai API Key") {
		t.Fatalf("expected personalized README copy, got: %s", readme)
	}
	launcher := files["thebestai-opencode-agent/theBestAI启动器.cmd"]
	if !strings.Contains(launcher, "set \"THEBESTAI_AGENT_KEY=agent-key-123\"") {
		t.Fatalf("expected personalized launcher in archive, got: %s", launcher)
	}
}

func TestDownloadAgentStarterIncludesMacFallbackHelper(t *testing.T) {
	db := setupTokenControllerTestDB(t)
	token := seedToken(t, db, 1, "starter-key", "agent-key-123")

	ctx, recorder := newAuthenticatedContext(
		t,
		http.MethodGet,
		"/api/agent/download?project=opencode&platform=mac-arm64&model=kimi-k2.7-code&small_model=deepseek-v4-flash&token_id="+strconv.Itoa(token.Id),
		nil,
		1,
	)

	DownloadAgentStarter(ctx)

	if recorder.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", recorder.Code, recorder.Body.String())
	}

	files := unzipAgentArchive(t, recorder.Body.Bytes())
	readme := files["thebestai-opencode-agent/README.md"]
	if !strings.Contains(readme, "Mac 首次打开说明") {
		t.Fatalf("expected mac gatekeeper note in README, got: %s", readme)
	}
	helper := files["thebestai-opencode-agent/Mac-终端启动.sh"]
	if !strings.Contains(helper, `bash "$ROOT/scripts/install.sh"`) {
		t.Fatalf("expected mac terminal helper in archive, got: %s", helper)
	}
	launcher := files["thebestai-opencode-agent/theBestAI启动器.command"]
	if !strings.Contains(launcher, `opencode web --port 4096`) {
		t.Fatalf("expected mac launcher in archive, got: %s", launcher)
	}

	reader := openAgentArchive(t, recorder.Body.Bytes())
	modeByName := map[string]os.FileMode{}
	for _, file := range reader.File {
		modeByName[file.Name] = file.Mode()
	}
	if modeByName["thebestai-opencode-agent/theBestAI启动器.command"].Perm() != 0o755 {
		t.Fatalf("expected executable mac launcher mode, got: %v", modeByName["thebestai-opencode-agent/theBestAI启动器.command"])
	}
	if modeByName["thebestai-opencode-agent/Mac-终端启动.sh"].Perm() != 0o755 {
		t.Fatalf("expected executable mac helper mode, got: %v", modeByName["thebestai-opencode-agent/Mac-终端启动.sh"])
	}
}

func TestDownloadAgentStarterFallsBackToGenericTemplate(t *testing.T) {
	gin.SetMode(gin.TestMode)
	recorder := httptest.NewRecorder()
	ctx, _ := gin.CreateTestContext(recorder)
	ctx.Request = httptest.NewRequest(
		http.MethodGet,
		"/api/agent/download?project=opencode&platform=mac-arm64",
		nil,
	)

	DownloadAgentStarter(ctx)

	if recorder.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", recorder.Code, recorder.Body.String())
	}

	files := unzipAgentArchive(t, recorder.Body.Bytes())
	config := files["thebestai-opencode-agent/agent-download.json"]
	if !strings.Contains(config, `"agentKey": ""`) {
		t.Fatalf("expected generic template agent key placeholder, got: %s", config)
	}
	if !strings.Contains(config, `"bootstrapToken": "PASTE_BOOTSTRAP_TOKEN_HERE"`) {
		t.Fatalf("expected bootstrap placeholder, got: %s", config)
	}
	if _, ok := files["thebestai-opencode-agent/theBestAI启动器.command"]; ok {
		t.Fatalf("did not expect personalized launcher in generic archive")
	}
}

func TestDownloadAgentLauncherPersonalizesMac(t *testing.T) {
	db := setupTokenControllerTestDB(t)
	token := seedToken(t, db, 1, "starter-key", "agent-key-123")

	ctx, recorder := newAuthenticatedContext(
		t,
		http.MethodGet,
		"/api/agent/download?project=opencode&platform=mac-arm64&model=kimi-k2.7-code&small_model=deepseek-v4-flash&format=launcher&token_id="+strconv.Itoa(token.Id),
		nil,
		1,
	)

	DownloadAgentStarter(ctx)

	if recorder.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", recorder.Code, recorder.Body.String())
	}

	body := recorder.Body.String()
	if !strings.Contains(recorder.Header().Get("Content-Disposition"), ".command") {
		t.Fatalf("expected .command attachment, got: %s", recorder.Header().Get("Content-Disposition"))
	}
	if !strings.Contains(body, "npm install -g opencode-ai@latest --registry=\"$NPM_REGISTRY\"") {
		t.Fatalf("expected China-friendly npm install in launcher, got: %s", body)
	}
	if !strings.Contains(body, "node-v20.20.2-darwin-arm64.tar.gz") {
		t.Fatalf("expected bundled Node bootstrap in mac launcher, got: %s", body)
	}
	if !strings.Contains(body, "Downloading portable Node.js from npmmirror") {
		t.Fatalf("expected portable Node bootstrap copy in mac launcher, got: %s", body)
	}
	if strings.Contains(body, "opencode.ai/install") {
		t.Fatalf("launcher should not depend on opencode.ai install script, got: %s", body)
	}
	if !strings.Contains(body, `"THEBESTAI_AGENT_KEY": "agent-key-123"`) {
		t.Fatalf("expected personalized agent key in launcher, got: %s", body)
	}
}

func TestDownloadAgentLauncherPersonalizesWindows(t *testing.T) {
	db := setupTokenControllerTestDB(t)
	token := seedToken(t, db, 1, "starter-key", "agent-key-123")

	ctx, recorder := newAuthenticatedContext(
		t,
		http.MethodGet,
		"/api/agent/download?project=opencode&platform=windows-x64&model=kimi-k2.7-code&small_model=deepseek-v4-flash&format=launcher&token_id="+strconv.Itoa(token.Id),
		nil,
		1,
	)

	DownloadAgentStarter(ctx)

	if recorder.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", recorder.Code, recorder.Body.String())
	}

	body := recorder.Body.String()
	if !strings.Contains(recorder.Header().Get("Content-Disposition"), ".cmd") {
		t.Fatalf("expected .cmd attachment, got: %s", recorder.Header().Get("Content-Disposition"))
	}
	if !strings.Contains(body, "npm install -g opencode-ai@latest --registry=%NPM_REGISTRY%") {
		t.Fatalf("expected China-friendly npm install in windows launcher, got: %s", body)
	}
	if !strings.Contains(body, "node-v20.20.2-win-x64.zip") {
		t.Fatalf("expected bundled Node bootstrap in windows launcher, got: %s", body)
	}
	if !strings.Contains(body, "Expand-Archive -LiteralPath $env:NODE_ARCHIVE") {
		t.Fatalf("expected powershell archive extraction in windows launcher, got: %s", body)
	}
	if !strings.Contains(body, "powershell -NoProfile -ExecutionPolicy Bypass -EncodedCommand") {
		t.Fatalf("expected encoded powershell launcher, got: %s", body)
	}
	if !strings.Contains(body, "set \"THEBESTAI_AGENT_KEY=agent-key-123\"") {
		t.Fatalf("expected personalized agent key in windows launcher, got: %s", body)
	}
}

func TestWindowsLauncherScriptRunsWithStubbedInstall(t *testing.T) {
	if runtime.GOOS != "windows" {
		t.Skip("windows-only smoke test")
	}

	_, _, launcher, err := buildOpenCodeLauncher(
		"https://thebestai.net",
		"windows-x64",
		"kimi-k2.7-code",
		"deepseek-v4-flash",
		"agent-key-123",
	)
	if err != nil {
		t.Fatalf("failed to build launcher: %v", err)
	}

	tempDir := t.TempDir()
	homeDir := filepath.Join(tempDir, "home")
	binDir := filepath.Join(tempDir, "bin")
	if err := os.MkdirAll(homeDir, 0o755); err != nil {
		t.Fatalf("failed to create home dir: %v", err)
	}
	if err := os.MkdirAll(binDir, 0o755); err != nil {
		t.Fatalf("failed to create bin dir: %v", err)
	}

	npmStub := `@echo off
if "%1"=="prefix" (
  echo %FAKE_PREFIX%
  exit /b 0
)
if "%1"=="install" (
  > "%FAKE_PREFIX%\opencode.cmd" echo @echo off
  >> "%FAKE_PREFIX%\opencode.cmd" echo echo %%* ^> "%%FAKE_PREFIX%%\opencode-ran.txt"
  >> "%FAKE_PREFIX%\opencode.cmd" echo exit /b 0
  exit /b 0
)
exit /b 0
`
	if err := os.WriteFile(filepath.Join(binDir, "npm.cmd"), []byte(npmStub), 0o755); err != nil {
		t.Fatalf("failed to write npm stub: %v", err)
	}
	if err := os.WriteFile(filepath.Join(binDir, "node.cmd"), []byte("@echo off\r\necho v20.20.2\r\n"), 0o755); err != nil {
		t.Fatalf("failed to write node stub: %v", err)
	}

	launcherPath := filepath.Join(tempDir, "theBestAI启动器.cmd")
	if err := os.WriteFile(launcherPath, []byte(launcher), 0o755); err != nil {
		t.Fatalf("failed to write launcher: %v", err)
	}

	cmd := exec.Command("cmd", "/c", launcherPath)
	cmd.Dir = tempDir
	cmd.Env = append(os.Environ(),
		"FAKE_PREFIX="+binDir,
		"HOME="+homeDir,
		"USERPROFILE="+homeDir,
		"HOMEDRIVE="+filepath.VolumeName(homeDir),
		"HOMEPATH="+strings.TrimPrefix(homeDir, filepath.VolumeName(homeDir)),
		"PATH="+binDir+";"+os.Getenv("PATH"),
	)
	output, err := cmd.CombinedOutput()
	if err != nil {
		t.Fatalf("launcher execution failed: %v\n%s", err, string(output))
	}

	opencodeArgs, err := os.ReadFile(filepath.Join(binDir, "opencode-ran.txt"))
	if err != nil {
		t.Fatalf("expected stub opencode execution: %v\n%s", err, string(output))
	}
	if !strings.Contains(string(opencodeArgs), "web --port 4096") {
		t.Fatalf("expected launcher to start opencode web, got: %s", string(opencodeArgs))
	}

	configBody, err := os.ReadFile(filepath.Join(homeDir, ".config", "opencode", "opencode.json"))
	if err != nil {
		t.Fatalf("expected opencode config to be written: %v\n%s", err, string(output))
	}
	if !strings.Contains(string(configBody), `"model": "thebestai/kimi-k2.7-code"`) {
		t.Fatalf("unexpected opencode config: %s", string(configBody))
	}

	envBody, err := os.ReadFile(filepath.Join(homeDir, ".config", "thebestai-agent", "env.json"))
	if err != nil {
		t.Fatalf("expected agent env to be written: %v\n%s", err, string(output))
	}
	if !strings.Contains(string(envBody), `"THEBESTAI_AGENT_KEY": "agent-key-123"`) {
		t.Fatalf("unexpected agent env file: %s", string(envBody))
	}
}
