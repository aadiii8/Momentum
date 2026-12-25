param([switch]$CompileOnly)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot)
function Invoke-ReleaseStep {
    $command = $args[0]
    $parameters = @($args[1..($args.Length - 1)])
    & $command @parameters
    if ($LASTEXITCODE) { throw "Release step failed ($LASTEXITCODE)" }
}
$env:CARGO_PROFILE_RELEASE_OPT_LEVEL="2"
$env:CARGO_PROFILE_RELEASE_STRIP="symbols"
$env:CARGO_PROFILE_RELEASE_CODEGEN_UNITS="16"
$paths = @((Get-Location).Path,$env:USERPROFILE)
$flags = foreach($path in $paths) {
    "--remap-path-prefix=$path=/local"
    "--remap-path-prefix=$($path.Replace('\','/'))=/local"
}
$env:CARGO_ENCODED_RUSTFLAGS = $flags -join [char]31
$env:MOMENTUM_BROWSER_ID = node -e "const k=require('fs').readFileSync('extensions/browser/release-key.txt','utf8'); console.log(require('crypto').createHash('sha256').update(Buffer.from(k,'base64')).digest('hex').slice(0,32).replace(/./g,d=>String.fromCharCode(97+parseInt(d,16))))"
if ($env:MOMENTUM_BROWSER_ID -notmatch '^[a-p]{32}$') { throw 'Missing browser key' }
if (!$CompileOnly) {
    Invoke-ReleaseStep npm run build
    Invoke-ReleaseStep node extensions/browser/build.mjs --release --desktop
    Invoke-ReleaseStep node extensions/browser/build.mjs --release --desktop --store
}
Invoke-ReleaseStep cargo build --release --locked --manifest-path src-tauri/Cargo.toml -j 3
if ($CompileOnly) { return }
$dir = New-Item -Force -ItemType Directory release/Momentum
Copy-Item src-tauri/target/release/momentum.exe "$dir/Momentum.exe"
Copy-Item src-tauri/target/release/bridge.exe "$dir/bridge.exe"
Set-Content -LiteralPath "$dir/brave-id.txt" -Encoding ascii -Value $env:MOMENTUM_BROWSER_ID
Invoke-ReleaseStep node src-tauri/notices.mjs
npm exec --yes --package=@tauri-apps/cli@2 -- tauri bundle -b nsis -c src-tauri/installer.json
if ($LASTEXITCODE) { throw 'NSIS bundle failed' }
$version=(Get-Content -Raw src-tauri/tauri.conf.json | ConvertFrom-Json).version
Copy-Item "src-tauri/target/release/bundle/nsis/Momentum_${version}_x64-setup.exe" release/Momentum-Setup.exe
foreach ($name in 'Momentum-Brave','Momentum-ChromeStore') {
    Compress-Archive -Path "release/$name/*",release/Momentum/THIRD-PARTY-NOTICES.txt -DestinationPath "release/$name.zip" -Force
}
