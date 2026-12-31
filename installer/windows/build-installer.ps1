$ErrorActionPreference = "Stop"

$RootDir = (Resolve-Path "$PSScriptRoot\..\..").Path
$StageDir = "$PSScriptRoot\stage"
$SidecarDir = "$StageDir\sidecar"
$NodeVersion = "24.14.1"

if (Test-Path $StageDir) { Remove-Item -Recurse -Force $StageDir }
New-Item -ItemType Directory -Path "$SidecarDir\web" -Force | Out-Null

Push-Location $RootDir
npm ci
if ($LASTEXITCODE -ne 0) { throw "npm ci failed" }
npm run build
if ($LASTEXITCODE -ne 0) { throw "npm run build failed" }
Pop-Location

Push-Location "$RootDir\desktop"
wails build -clean -platform windows/amd64 -skipbindings
if ($LASTEXITCODE -ne 0) { throw "wails build failed" }
Pop-Location

Copy-Item "$RootDir\desktop\build\bin\SapaWA.exe" "$StageDir\SapaWA.exe"
Copy-Item "$RootDir\installer\assets\sapawa.ico" "$StageDir\sapawa.ico"
Copy-Item "$RootDir\package.json" "$SidecarDir\package.json"
Copy-Item "$RootDir\package-lock.json" "$SidecarDir\package-lock.json"
Copy-Item "$RootDir\.env.example" "$SidecarDir\.env.example"
Copy-Item -Recurse "$RootDir\server" "$SidecarDir\server"
Copy-Item -Recurse "$RootDir\web\dist" "$SidecarDir\web\dist"

Push-Location $SidecarDir
npm ci --omit=dev
if ($LASTEXITCODE -ne 0) { throw "npm ci --omit=dev failed" }
Pop-Location

$NodeCmd = Get-Command node -ErrorAction SilentlyContinue
if ($NodeCmd) {
    Copy-Item $NodeCmd.Source "$SidecarDir\node.exe"
} else {
    $NodeZip = "$env:TEMP\node-v$NodeVersion-win-x64.zip"
    Invoke-WebRequest -Uri "https://nodejs.org/dist/v$NodeVersion/node-v$NodeVersion-win-x64.zip" -OutFile $NodeZip
    Expand-Archive -Path $NodeZip -DestinationPath "$env:TEMP\node_extract" -Force
    Copy-Item "$env:TEMP\node_extract\node-v$NodeVersion-win-x64\node.exe" "$SidecarDir\node.exe"
}

$Iscc = "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe"
if (-not (Test-Path $Iscc)) {
    throw "Inno Setup 6 (ISCC.exe) tidak ditemukan di $Iscc"
}
& $Iscc "$PSScriptRoot\sapawa.iss"
if ($LASTEXITCODE -ne 0) { throw "ISCC failed" }
Write-Host "Installer siap di: $PSScriptRoot\dist\SapaWA-Setup.exe"
