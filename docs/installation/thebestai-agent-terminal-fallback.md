# thebestai Agent Terminal Fallback

Use this fallback when the downloaded launcher is blocked by the operating system, opens in an editor, or does not open the browser automatically.

## Before you start

1. Extract the downloaded `zip` bundle first.
2. Open a terminal in the extracted `thebestai-opencode-agent` folder.
3. Run the command for your platform.

## macOS

```bash
cd ~/Downloads/thebestai-opencode-agent
bash "./Mac-终端启动.sh"
```

If macOS blocks the `.command` launcher with Gatekeeper, this terminal command is the most reliable fallback.

## Windows

Command Prompt:

```bat
cd /d "%USERPROFILE%\Downloads\thebestai-opencode-agent"
theBestAI启动器.cmd
```

PowerShell:

```powershell
Set-Location "$env:USERPROFILE\Downloads\thebestai-opencode-agent"
cmd /c .\theBestAI启动器.cmd
```

## Expected result

When the launcher starts successfully, your browser should open:

```text
http://127.0.0.1:4096
```

If the page opens but looks empty, that usually means OpenCode Web started correctly and is just not focused on a project directory yet.
