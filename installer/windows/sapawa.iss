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
PrivilegesRequired=lowest
WizardStyle=modern
SetupIconFile=..\assets\sapawa.ico
UninstallDisplayIcon={app}\sapawa.ico

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Files]
Source: "stage\SapaWA.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "stage\sapawa.ico"; DestDir: "{app}"; Flags: ignoreversion
Source: "stage\sidecar\*"; DestDir: "{app}\sidecar"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\SapaWA"; Filename: "{app}\SapaWA.exe"; IconFilename: "{app}\sapawa.ico"
Name: "{autodesktop}\SapaWA"; Filename: "{app}\SapaWA.exe"; IconFilename: "{app}\sapawa.ico"

[Run]
Filename: "{app}\SapaWA.exe"; Description: "Jalankan SapaWA"; Flags: postinstall skipifsilent nowait
