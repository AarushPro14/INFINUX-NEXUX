param(
  [string]$Serial
)

$ErrorActionPreference = "Stop"

$sdkRoot = $env:ANDROID_SDK_ROOT
if (-not $sdkRoot) { $sdkRoot = $env:ANDROID_HOME }
if (-not $sdkRoot) { $sdkRoot = Join-Path $env:LOCALAPPDATA "Android\Sdk" }

$adb = Join-Path $sdkRoot "platform-tools\adb.exe"
$apk = Join-Path $PSScriptRoot "app\build\outputs\apk\debug\app-debug.apk"

if (-not (Test-Path -LiteralPath $adb)) {
  throw "ADB was not found at '$adb'. Install Android SDK Platform-Tools or set ANDROID_SDK_ROOT."
}
if (-not (Test-Path -LiteralPath $apk)) {
  throw "Debug APK not found. Run .\build-debug.ps1 first."
}

$probeOutput = Join-Path $env:TEMP ("nexux-adb-devices-" + [guid]::NewGuid().ToString("N") + ".txt")
$probeError = Join-Path $env:TEMP ("nexux-adb-errors-" + [guid]::NewGuid().ToString("N") + ".txt")
$probeArgs = '"devices"'
$probe = Start-Process -FilePath $adb -ArgumentList $probeArgs -Wait -PassThru -NoNewWindow -RedirectStandardOutput $probeOutput -RedirectStandardError $probeError
$deviceOutput = @(Get-Content -LiteralPath $probeOutput -ErrorAction SilentlyContinue)
Remove-Item -LiteralPath $probeOutput, $probeError -Force -ErrorAction SilentlyContinue
$deviceLines = @($deviceOutput | Select-Object -Skip 1 | Where-Object { $_ -match "\S+\s+device$" })
if ($Serial) {
  if (-not ($deviceLines | Where-Object { $_ -match "^$([regex]::Escape($Serial))\s+device$" })) {
    throw "Android device '$Serial' is not connected and authorized. Enable USB debugging and accept the RSA prompt on the phone."
  }
  $installArgs = '"-s" "' + $Serial + '" "install" "-r" "' + $apk + '"'
} else {
  if ($deviceLines.Count -eq 0) {
    throw "No authorized Android phone found. Connect it by USB, enable Developer options > USB debugging, accept the RSA prompt, then run this script again."
  }
  if ($deviceLines.Count -gt 1) {
    throw "More than one phone is connected. Run .\install-debug.ps1 -Serial <device-serial>."
  }
  $deviceSerial = ($deviceLines[0] -split "\s+")[0]
  $installArgs = '"-s" "' + $deviceSerial + '" "install" "-r" "' + $apk + '"'
}

$installOutput = Join-Path $env:TEMP ("nexux-adb-install-" + [guid]::NewGuid().ToString("N") + ".txt")
$installError = Join-Path $env:TEMP ("nexux-adb-errors-" + [guid]::NewGuid().ToString("N") + ".txt")
$install = Start-Process -FilePath $adb -ArgumentList $installArgs -Wait -PassThru -NoNewWindow -RedirectStandardOutput $installOutput -RedirectStandardError $installError
Get-Content -LiteralPath $installOutput -ErrorAction SilentlyContinue
Get-Content -LiteralPath $installError -ErrorAction SilentlyContinue
Remove-Item -LiteralPath $installOutput, $installError -Force -ErrorAction SilentlyContinue
if ($install.ExitCode -ne 0) { throw "APK installation failed. Check the Android device output above." }
Write-Output "Installed INFINUX NEXUX on the connected phone. Open the app and sign in."
