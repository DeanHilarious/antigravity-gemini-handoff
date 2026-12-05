$ErrorActionPreference = "Stop"

$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$PluginsDir = Join-Path $env:USERPROFILE ".gemini\config\plugins"
$TargetDir = Join-Path $PluginsDir "gemini-handoff"

New-Item -ItemType Directory -Force -Path $PluginsDir | Out-Null

if (Test-Path $TargetDir) {
  $item = Get-Item $TargetDir -Force
  if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) {
    cmd /c rmdir "$TargetDir"
  } else {
    Write-Error "Target exists and is not a junction/symlink: $TargetDir"
    exit 1
  }
}

cmd /c mklink /J "$TargetDir" "$RepoRoot" | Out-Null
Write-Host "Linked plugin: $TargetDir -> $RepoRoot"

if ($env:ANTIGRAVITY_CSRF_TOKEN) {
  $addr = if ($env:ANTIGRAVITY_LS_ADDRESS) { $env:ANTIGRAVITY_LS_ADDRESS } else { "localhost:5387" }
  try {
    Invoke-RestMethod `
      -Uri "http://$addr/exa.language_server_pb.LanguageServerService/RefreshMcpServers" `
      -Method Post `
      -Headers @{ "x-codeium-csrf-token" = $env:ANTIGRAVITY_CSRF_TOKEN } `
      -ContentType "application/json" `
      -Body '{"serverName": "gemini-handoff_handoff"}' | Out-Null
    Write-Host "Requested MCP server refresh for gemini-handoff_handoff"
  } catch {
    Write-Warning "Could not auto-refresh MCP server; restart it from Antigravity MCP Servers settings."
  }
}
