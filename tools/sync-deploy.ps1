param(
    [Parameter(Mandatory = $true)][string]$Target,
    [switch]$Clean
)

# 把「运行需要的文件」同步到部署目录（不是整个仓库）。
#   .\tools\sync-deploy.ps1 -Target D:\CPR\APP\VPBoardBetter
#   .\tools\sync-deploy.ps1 -Target D:\CPR\APP\VPBoardBetter -Clean   # 顺手删掉开发用文件
$root = Split-Path -Parent $PSScriptRoot
if (-not (Test-Path $Target)) { New-Item -ItemType Directory -Path $Target | Out-Null }

$runtime = @(
    'index.html',
    'assets',
    'server.js',
    'qoj-cdp.js',
    'stop.bat',
    'README.md',
    'LICENSE',
    'fixtures',
    'VPBoardBetter.exe',
    'Microsoft.Web.WebView2.Core.dll',
    'Microsoft.Web.WebView2.WinForms.dll',
    'WebView2Loader.dll',
    'runtime',
    'tools\stop-server.ps1',
    'tools\hide-edge-window.ps1',
    'tools\kill-qoj-browser.ps1',
    'tools\prune-profile.ps1'
)

$copied = 0
$missing = @()
foreach ($item in $runtime) {
    $src = Join-Path $root $item
    if (-not (Test-Path $src)) { $missing += $item; continue }
    $dst = Join-Path $Target $item
    $parent = Split-Path -Parent $dst
    if ($parent -and -not (Test-Path $parent)) { New-Item -ItemType Directory -Path $parent | Out-Null }
    if (Test-Path $src -PathType Container) {
        # 目录：拷内容，避免 Copy-Item 在目标已有同名目录时套成 assets\assets
        if (-not (Test-Path $dst)) { New-Item -ItemType Directory -Path $dst | Out-Null }
        Copy-Item -Path (Join-Path $src '*') -Destination $dst -Recurse -Force
    } else {
        Copy-Item -Path $src -Destination $dst -Force
    }
    $copied++
}

if ($Clean) {
    $devOnly = @('docs', 'package.json', 'tools\build-exe.ps1', 'tools\collect.js', 'tools\launcher',
                 'tools\test-core.js', 'tools\test-curve.js', 'tools\test-ui.js',
                 'tools\test-app.js', 'tools\test-data.js', 'tools\test-records.js',
                 'tools\test-static.js', 'tools\test-all.js', 'tools\sync-deploy.ps1')
    foreach ($item in $devOnly) {
        $path = Join-Path $Target $item
        if (Test-Path $path) { Remove-Item -Path $path -Recurse -Force }
    }
}

Write-Output ("同步 " + $copied + " 项 -> " + $Target)
if ($missing.Count -gt 0) { Write-Output ("仓库里缺：" + ($missing -join ', ')) }
$total = (Get-ChildItem -Path $Target -Recurse -File).Count
Write-Output ("部署目录现有 " + $total + " 个文件")
