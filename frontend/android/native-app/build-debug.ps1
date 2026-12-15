param()

$ErrorActionPreference = "Stop"

$sdkRoot = $env:ANDROID_SDK_ROOT
if (-not $sdkRoot) { $sdkRoot = $env:ANDROID_HOME }
if (-not $sdkRoot) {
  $sdkRoot = Join-Path $env:LOCALAPPDATA "Android\Sdk"
}
if (-not (Test-Path -LiteralPath $sdkRoot)) {
  throw "Android SDK was not found. Install it with Android Studio or set ANDROID_HOME."
}

$env:ANDROID_HOME = $sdkRoot
$env:ANDROID_SDK_ROOT = $sdkRoot
$env:GRADLE_USER_HOME = Join-Path $PSScriptRoot ".gradle-user-home"
Push-Location $PSScriptRoot
try {
  & .\gradlew.bat assembleDebug
  if ($LASTEXITCODE -ne 0) { throw "The native Android debug build failed." }
  Write-Output "Debug APK created: $(Join-Path $PSScriptRoot 'app\build\outputs\apk\debug\app-debug.apk')"
} finally {
  Pop-Location
}
