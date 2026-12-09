# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (c) 2026 qimeimeiqi

# Builds the downloadable Wanderly package distributed on Gumroad:
#   release/Wanderly-v<version>.zip
#     Wanderly/Wanderly.html, assets/, favicon.svg, README.txt, LICENSE.md, Manuals/*.pdf
#
# Usage (from the repo root):  powershell -ExecutionPolicy Bypass -File scripts/package-release.ps1
# Requires Microsoft Edge or Google Chrome (used headless to print the manuals to PDF).

$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot
Set-Location $repoRoot

$version = (Get-Content package.json -Raw | ConvertFrom-Json).version
$releaseDir = Join-Path $repoRoot 'release'
$packageDir = Join-Path $releaseDir 'Wanderly'
$manualsDir = Join-Path $packageDir 'Manuals'
$zipPath = Join-Path $releaseDir "Wanderly-v$version.zip"

Write-Host "Building offline bundle (v$version)..."
npm run build:offline
if ($LASTEXITCODE -ne 0) { throw 'build:offline failed' }

if (Test-Path $releaseDir) { Remove-Item -Recurse -Force $releaseDir }
New-Item -ItemType Directory -Force $manualsDir | Out-Null

Copy-Item -Recurse (Join-Path $repoRoot 'dist-offline\*') $packageDir
Rename-Item (Join-Path $packageDir 'index.html') 'Wanderly.html'
Copy-Item (Join-Path $repoRoot 'docs\release\README.txt') $packageDir
# PolyForm Noncommercial requires every recipient to get the license terms and Required Notice.
Copy-Item (Join-Path $repoRoot 'LICENSE.md') $packageDir

$browserCandidates = @(
  "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
  "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe",
  "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
  "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe"
)
$browser = $browserCandidates | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
if (-not $browser) { throw 'Microsoft Edge or Google Chrome is required to print the manuals.' }

$manuals = @(
  @{ Source = 'en.html'; Output = 'Wanderly-User-Guide-EN.pdf' },
  @{ Source = 'zh.html'; Output = 'Wanderly-使用说明书-中文.pdf' },
  @{ Source = 'ja.html'; Output = 'Wanderly-取扱説明書-日本語.pdf' }
)
foreach ($manual in $manuals) {
  $sourceUrl = ([System.Uri](Join-Path $repoRoot "docs\manual\$($manual.Source)")).AbsoluteUri
  $outputPath = Join-Path $manualsDir $manual.Output
  Write-Host "Printing $($manual.Output)..."
  $arguments = @('--headless', '--disable-gpu', '--no-pdf-header-footer', '--virtual-time-budget=5000',
    "--print-to-pdf=$outputPath", $sourceUrl)
  Start-Process -FilePath $browser -ArgumentList $arguments -Wait -NoNewWindow
  if (-not (Test-Path $outputPath)) { throw "Failed to print $($manual.Output)" }
}

Write-Host 'Zipping...'
Compress-Archive -Path $packageDir -DestinationPath $zipPath -Force
Write-Host "Done: $zipPath"
