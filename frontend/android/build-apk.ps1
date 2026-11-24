$ErrorActionPreference = "Stop"

$manifestUrl = "https://infinux-nexux.vercel.app/manifest.webmanifest"
$projectDirectory = Join-Path $PSScriptRoot "project"
$twaManifestPath = Join-Path $projectDirectory "twa-manifest.json"

$webManifest = Invoke-WebRequest -Uri $manifestUrl -TimeoutSec 30
if ($webManifest.StatusCode -ne 200) {
  throw "The production web manifest is not available at $manifestUrl. Deploy the latest frontend first."
}

New-Item -ItemType Directory -Force -Path $projectDirectory | Out-Null
Push-Location $projectDirectory
try {
  if (-not (Test-Path -LiteralPath $twaManifestPath)) {
    npx --yes @bubblewrap/cli init "--manifest=$manifestUrl" "--directory=$projectDirectory"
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
