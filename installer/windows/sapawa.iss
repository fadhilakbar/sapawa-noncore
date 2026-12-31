[Setup]
AppId={{8E2D4C9A-4F31-4B8E-9C1A-5B3F9E7D2011}
AppName=SapaWA
AppVersion=1.0.0
AppPublisher=SapaWA
DefaultDirName={autopf}\SapaWA
DefaultGroupName=SapaWA
OutputDir=dist
OutputBaseFilename=SapaWA-Setup
Compression=lzma2/normal
SolidCompression=yes
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
PrivilegesRequired=admin
WizardStyle=modern
SetupIconFile=..\assets\sapawa.ico
UninstallDisplayIcon={app}\sapawa.ico

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Dirs]
Name: "{app}\data"
Name: "{app}\auth_session"
Name: "{app}\logs"

[Files]
Source: "stage\sapawa.ico"; DestDir: "{app}"; Flags: ignoreversion
Source: "stage\node.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "stage\nssm.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "stage\package.json"; DestDir: "{app}"; Flags: ignoreversion
Source: "stage\.env.example"; DestDir: "{app}"; DestName: ".env"; Flags: onlyifdoesntexist
Source: "stage\server\*"; DestDir: "{app}\server"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "stage\web\dist\*"; DestDir: "{app}\web\dist"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "stage\node_modules\*"; DestDir: "{app}\node_modules"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\Buka SapaWA"; Filename: "http://localhost:8977"; IconFilename: "{app}\sapawa.ico"
Name: "{autodesktop}\SapaWA"; Filename: "http://localhost:8977"; IconFilename: "{app}\sapawa.ico"

[Run]
Filename: "{app}\nssm.exe"; Parameters: "stop SapaWA"; Flags: runhidden; StatusMsg: "Memperbarui layanan SapaWA..."
Filename: "{app}\nssm.exe"; Parameters: "remove SapaWA confirm"; Flags: runhidden
Filename: "{app}\nssm.exe"; Parameters: "install SapaWA ""{app}\node.exe"" ""{app}\server\index.js"""; Flags: runhidden; StatusMsg: "Memasang layanan Windows SapaWA..."
Filename: "{app}\nssm.exe"; Parameters: "set SapaWA AppDirectory ""{app}"""; Flags: runhidden
Filename: "{app}\nssm.exe"; Parameters: "set SapaWA DisplayName ""SapaWA Broadcast Gateway"""; Flags: runhidden
Filename: "{app}\nssm.exe"; Parameters: "set SapaWA Start SERVICE_AUTO_START"; Flags: runhidden
Filename: "{app}\nssm.exe"; Parameters: "set SapaWA AppStdout ""{app}\logs\sapawa.log"""; Flags: runhidden
Filename: "{app}\nssm.exe"; Parameters: "set SapaWA AppStderr ""{app}\logs\sapawa-error.log"""; Flags: runhidden
Filename: "{app}\nssm.exe"; Parameters: "start SapaWA"; Flags: runhidden; StatusMsg: "Menjalankan layanan SapaWA..."
Filename: "http://localhost:8977"; Description: "Buka SapaWA di Browser"; Flags: shellexec postinstall skipifsilent nowait

[UninstallRun]
Filename: "{app}\nssm.exe"; Parameters: "stop SapaWA"; Flags: runhidden; RunOnceId: "StopSapaWA"
Filename: "{app}\nssm.exe"; Parameters: "remove SapaWA confirm"; Flags: runhidden; RunOnceId: "RemoveSapaWA"
