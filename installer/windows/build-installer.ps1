$ErrorActionPreference = "Stop"

$RootDir = (Resolve-Path "$PSScriptRoot\..\..").Path
$StageDir = "$PSScriptRoot\stage"
$NodeVersion = "24.14.1"
$NssmUrl = "https://nssm.cc/release/nssm-2.24.zip"

if (Test-Path $StageDir) { Remove-Item -Recurse -Force $StageDir }
New-Item -ItemType Directory -Path $StageDir | Out-Null

Push-Location $RootDir
npm ci
if ($LASTEXITCODE -ne 0) { throw "npm ci failed" }
npm run build
if ($LASTEXITCODE -ne 0) { throw "npm run build failed" }
Pop-Location

Copy-Item "$RootDir\package.json" "$StageDir\package.json"
Copy-Item "$RootDir\package-lock.json" "$StageDir\package-lock.json"
Copy-Item "$RootDir\.env.example" "$StageDir\.env.example"
Copy-Item "$RootDir\installer\assets\sapawa.ico" "$StageDir\sapawa.ico"
Copy-Item -Recurse "$RootDir\server" "$StageDir\server"
New-Item -ItemType Directory -Path "$StageDir\web" | Out-Null
Copy-Item -Recurse "$RootDir\web\dist" "$StageDir\web\dist"

Push-Location $StageDir
npm ci --omit=dev
if ($LASTEXITCODE -ne 0) { throw "npm ci --omit=dev failed" }
Pop-Location

$NodeCmd = Get-Command node -ErrorAction SilentlyContinue
if ($NodeCmd) {
    Copy-Item $NodeCmd.Source "$StageDir\node.exe"
} else {
    $NodeZip = "$env:TEMP\node-v$NodeVersion-win-x64.zip"
    Invoke-WebRequest -Uri "https://nodejs.org/dist/v$NodeVersion/node-v$NodeVersion-win-x64.zip" -OutFile $NodeZip
    Expand-Archive -Path $NodeZip -DestinationPath "$env:TEMP\node_extract" -Force
    Copy-Item "$env:TEMP\node_extract\node-v$NodeVersion-win-x64\node.exe" "$StageDir\node.exe"
}

$NssmCmd = Get-Command nssm -ErrorAction SilentlyContinue
if ($NssmCmd) {
    Copy-Item $NssmCmd.Source "$StageDir\nssm.exe"
} else {
    $NssmZip = "$env:TEMP\nssm.zip"
    Invoke-WebRequest -Uri $NssmUrl -OutFile $NssmZip
    Expand-Archive -Path $NssmZip -DestinationPath "$env:TEMP\nssm_extract" -Force
    Copy-Item "$env:TEMP\nssm_extract\nssm-2.24\win64\nssm.exe" "$StageDir\nssm.exe"
}

$Iscc = "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe"
if (-not (Test-Path $Iscc)) {
    throw "Inno Setup 6 (ISCC.exe) tidak ditemukan di $Iscc"
}
& $Iscc "$PSScriptRoot\sapawa.iss"
if ($LASTEXITCODE -ne 0) { throw "ISCC failed" }
Write-Host "Installer siap di: $PSScriptRoot\dist\SapaWA-Setup.exe"
