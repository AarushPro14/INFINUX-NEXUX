param(
  [string]$ManifestUrl = "https://infinux-nexux.vercel.app/manifest.webmanifest"
)

$ErrorActionPreference = "Stop"

if (-not (Get-Command java -ErrorAction SilentlyContinue)) {
  throw "Java was not found. Install JDK 17 and add its bin directory to PATH."
}

if (-not ($env:ANDROID_HOME -or $env:ANDROID_SDK_ROOT)) {
  throw "Android SDK was not found. Set ANDROID_HOME or ANDROID_SDK_ROOT after installing Android command-line tools."
}

if (-not (Get-Command npx -ErrorAction SilentlyContinue)) {
  throw "npx was not found. Install Node.js 18 or later."
}

$projectDirectory = Join-Path $PSScriptRoot "project"
$twaManifestPath = Join-Path $projectDirectory "twa-manifest.json"

try {
  $webManifest = Invoke-WebRequest -Uri $ManifestUrl -TimeoutSec 30
} catch {
  throw "The web manifest is not available at $ManifestUrl. Deploy the frontend or pass a reachable manifest URL."
}
if ($webManifest.StatusCode -ne 200) {
  throw "The web manifest is not available at $ManifestUrl. Deploy the frontend or pass a reachable manifest URL."
}

New-Item -ItemType Directory -Force -Path $projectDirectory | Out-Null
Push-Location $projectDirectory
try {
  if (-not (Test-Path -LiteralPath $twaManifestPath)) {
    npx --yes @bubblewrap/cli init "--manifest=$ManifestUrl" "--directory=$projectDirectory"
    if ($LASTEXITCODE -ne 0) { throw "Bubblewrap project initialization failed." }
  }

  npx --yes @bubblewrap/cli build --manifest="$twaManifestPath"
  if ($LASTEXITCODE -ne 0) { throw "The Android APK build failed." }

  $apkPath = Join-Path $projectDirectory "app-release-signed.apk"
  if (Test-Path -LiteralPath $apkPath) {
    Write-Output "Signed APK created: $apkPath"
  } else {
    throw "Bubblewrap completed without creating app-release-signed.apk."
  }
} finally {
  Pop-Location
}
