param([string]$WorkDir='C:\Bases1C\vitauto-standalone',[string]$LogDir='C:\Bases1C\vitauto1c\tasks\pipeline\run\stage-02',[string]$BunExe='bun',[string]$LockFile='C:\Bases1C\vitauto1c\bun.lock',[string]$TargetDirActual='',[string]$RunId='',[string]$ExtractSha='')
$ErrorActionPreference='Continue'
New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
$r=Join-Path $LogDir 'stage-02-result.json'
$prevI=Join-Path $WorkDir 'node_modules.prev-isolated'; $nm=Join-Path $WorkDir 'node_modules'
function J($s,$c,$d){ @{"stage"="02-install";"run_id"=$RunId;"extract_sha"=$ExtractSha;"target_dir_actual"=$TargetDirActual;"status"=$s;"exit_code"=$c;"detail"=$d;"timestamp"=(Get-Date -Format o);"isolated_node_modules_prev"=$true;"lockfile_unchanged"=$false;"deps_resolve"=$false} | ConvertTo-Json -Depth 3 | Set-Content -LiteralPath $r -Encoding utf8 }
$env:BUN_INSTALL_CACHE = Join-Path (Split-Path -Parent $WorkDir) '.bun-install-cache'
$env:BUN_INSTALL = Join-Path (Split-Path -Parent $WorkDir) '.bun-install-root'
if(-not (Test-Path $env:BUN_INSTALL_CACHE)){ New-Item -ItemType Directory -Force -Path $env:BUN_INSTALL_CACHE | Out-Null }
if(((Get-ChildItem $nm -Force -EA SilentlyContinue)|Measure-Object).Count -gt 0){ if(Test-Path $prevI){ Remove-Item -Recurse -Force $prevI -EA SilentlyContinue }; Move-Item -LiteralPath $nm -Destination $prevI -Force }
J "RUNNING" 0 "isolated node_modules before install; target_dir_actual="+$TargetDirActual
Push-Location $WorkDir
if(-not [string]::IsNullOrWhiteSpace($BunExe) -and (Test-Path -LiteralPath $BunExe)){ & $BunExe install --frozen-lockfile --no-cache 2>&1 | Out-File (Join-Path $LogDir 'buninstall.log') -Encoding utf8 } else { bun install --frozen-lockfile --no-cache 2>&1 | Out-File (Join-Path $LogDir 'buninstall.log') -Encoding utf8 }
$ie=$LASTEXITCODE; Pop-Location
$lk=git -C $WorkDir status --porcelain -- bun.lock
$drizzle=(Test-Path -LiteralPath (Join-Path $nm 'drizzle-orm\package.json')); $hono=(Test-Path -LiteralPath (Join-Path $nm 'hono\package.json'))
if($ie -ne 0 -or -not ($drizzle -and $hono)){ J "FAIL" 21 ("install exit="+$ie+" drizzle="+$drizzle+" hono="+$hono+" target="+$TargetDirActual); exit 21 }
if(-not [string]::IsNullOrWhiteSpace($lk)){ J "FAIL" 22 ("bun.lock changed after install "+$lk); exit 22 }
J (if($ie -eq 0){"PASS"}else{"FAIL"}) $ie ("install_exit="+$ie+" lockfile_unchanged=True deps_resolve="+($drizzle -and $hono)+" target_dir_actual="+$TargetDirActual+" run_id="+$RunId+" extract_sha="+$ExtractSha)
exit $ie