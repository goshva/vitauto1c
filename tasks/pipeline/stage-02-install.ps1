param([string]$WorkDir='C:\Bases1C\vitauto-standalone',[string]$LogDir='C:\Bases1C\vitauto1c\tasks\pipeline\run\stage-02',[string]$BunExe='bun',[string]$LockFile='C:\Bases1C\vitauto1c\bun.lock')
$ErrorActionPreference='Continue'
New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
$r = Join-Path $LogDir 'stage-02-result.json'
function J($s,$c,$d){ @{"stage"="02-install";"status"=$s;"exit_code"=$c;"detail"=$d;"timestamp"=(Get-Date -Format o)} | ConvertTo-Json -Depth 3 | Set-Content -LiteralPath $r -Encoding utf8 }
$nm = Join-Path $WorkDir 'node_modules'
$env:BUN_INSTALL_CACHE = Join-Path $root '.bun-install-cache'; if(-not (Test-Path $env:BUN_INSTALL_CACHE)){ New-Item -ItemType Directory -Force -Path $env:BUN_INSTALL_CACHE | Out-Null }
$prev = Join-Path $WorkDir 'node_modules.prev-isolated'
if(((Get-ChildItem $nm -Force -EA SilentlyContinue)|Measure-Object).Count -gt 0){ if(Test-Path $prev){ Remove-Item -Recurse -Force $prev -EA SilentlyContinue }; Move-Item -LiteralPath $nm -Destination $prev -Force }
J "RUNNING" 0 "isolated node_modules before install"
Push-Location $WorkDir
$env:BUN_INSTALL = Join-Path $root '.bun-install-root'
bun install --frozen-lockfile --no-cache 2>&1 | Out-File (Join-Path $LogDir 'buninstall.log') -Encoding utf8
$ie=$LASTEXITCODE
Pop-Location
$lockChanged = git -C $WorkDir status --porcelain -- bun.lock
if(-not [string]::IsNullOrWhiteSpace($lockChanged)){ J "FAIL" 22 "bun.lock changed after install"; exit 22 }
$drizzle = Test-Path (Join-Path $nm 'drizzle-orm\package.json')
$hono = Test-Path (Join-Path $nm 'hono\package.json')
$pg = Test-Path (Join-Path $nm 'pg\package.json')
if($ie -ne 0 -or -not ($drizzle -and $hono -and $pg)){ J "FAIL" 21 ("install exit="+$ie+" drizzle="+$drizzle+" hono="+$hono+" pg="+$pg); exit 21 }
$log = Get-Content (Join-Path $LogDir 'buninstall.log') -Raw -EA SilentlyContinue
$installed = ($log -match 'packages? installed')
J (if($ie -eq 0 -and $installed){'PASS'}else{'FAIL'}) $ie ("install_exit="+$ie+" lockfile_unchanged=True deps_resolve="+($drizzle -and $hono -and $pg)+" packages_installed="+$installed)
exit $ie