$ErrorActionPreference = 'Stop'
$exe = (Resolve-Path (Join-Path $PSScriptRoot '../portable/Momentum.exe')).Path
$shell = New-Object -ComObject WScript.Shell
foreach ($folder in @('DesktopDirectory', 'Programs')) {
    $path = Join-Path ([Environment]::GetFolderPath($folder)) 'Momentum.lnk'
    $link = $shell.CreateShortcut($path)
    $link.TargetPath = $exe
    $link.Arguments = '--show'
    $link.WorkingDirectory = Split-Path $exe
    $link.IconLocation = "$exe,0"
    $link.Description = 'Momentum Desktop'
    $link.Save()
    if ($shell.CreateShortcut($path).TargetPath -ne $exe) { throw "Invalid shortcut $path" }
    Write-Output $path
}
