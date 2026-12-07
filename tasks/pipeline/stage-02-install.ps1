param([string]$WorkDir='C:\Bases1C\vitauto-standalone',[string]$LogDir='C:\Bases1C\vitauto1c\tasks\pipeline\run\stage-02',[string]$BunExe='bun',[string]$LockFile='C:\Bases1C\vitauto1c\bun.lock',[string]$TargetDirActual='',[string]$RunId='',[string]$ExtractSha='',[hashtable]$RunContext=@{})
$ErrorActionPreference='Continue'
if(-not $script:UseBun){ $script:UseBun=$BunExe }
function EnsureBunToken($prefer){ $t=$prefer; if([string]::IsNullOrWhiteSpace($t) -or -not (Test-Path -LiteralPath $t)){ $g=Get-Command 'bun.cmd' -EA SilentlyContinue; if($g){$t=$g.Source} }; if([string]::IsNullOrWhiteSpace($t) -or -not (Test-Path -LiteralPath $t)){ $g=Get-Command 'bun' -EA SilentlyContinue; if($g){$t=$g.Source} }; if([string]::IsNullOrWhiteSpace($t)){ $t='bun.cmd' }; return $t }
$script:UseBun=EnsureBunToken $script:UseBun
New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
$r=Join-Path $LogDir 'stage-02-result.json'
$nm=Join-Path $WorkDir 'node_modules'
function J($s,$c,$d){
  $ctxWorkDir=''; $ctxRunId=''
  if($RunContext -and $RunContext.work_dir){ $ctxWorkDir=[string]$RunContext.work_dir }
  if($RunContext -and $RunContext.run_id){ $ctxRunId=[string]$RunContext.run_id }
  $body=@{"stage"="02-install";"run_id"=$RunId;"extract_sha"=$ExtractSha;"target_dir_actual"=$TargetDirActual;"status"=$s;"exit_code"=$c;"detail"=$d;"timestamp"=(Get-Date -Format o);"received_params"=("WorkDir="+$WorkDir+" LogDir="+$LogDir+" BunExe="+$BunExe+" TargetDirActual="+$TargetDirActual+" RunId="+$RunId+" ExtractSha="+$ExtractSha);"context_work_dir"=$ctxWorkDir;"context_run_id"=$ctxRunId;"isolated_node_modules_prev"=$true;"lockfile_unchanged"=$false;"deps_resolve"=$false}
  $body|ConvertTo-Json -Depth 3|Set-Content -LiteralPath $r -Encoding utf8 }
if([string]::IsNullOrWhiteSpace($RunId) -and $RunContext.run_id){ $RunId=[string]$RunContext.run_id }
if([string]::IsNullOrWhiteSpace($ExtractSha) -and $RunContext.extraction_sha){ $ExtractSha=[string]$RunContext.extraction_sha }
if([string]::IsNullOrWhiteSpace($WorkDir) -and $RunContext.work_dir){ $WorkDir=[string]$RunContext.work_dir }
$env:BUN_INSTALL_CACHE = Join-Path (Split-Path -Parent $WorkDir) '.bun-install-cache'
$env:BUN_INSTALL = Join-Path (Split-Path -Parent $WorkDir) '.bun-install-root'
if(-not (Test-Path $env:BUN_INSTALL_CACHE)){ New-Item -ItemType Directory -Force -Path $env:BUN_INSTALL_CACHE | Out-Null }
if(((Get-ChildItem $nm -Force -EA SilentlyContinue)|Measure-Object).Count -gt 0){ if(Test-Path (Join-Path $WorkDir 'node_modules.prev-isolated')){ Remove-Item -Recurse -Force (Join-Path $WorkDir 'node_modules.prev-isolated') -EA SilentlyContinue }; Move-Item -LiteralPath $nm -Destination (Join-Path $WorkDir 'node_modules.prev-isolated') -Force }
J "RUNNING" 0 ("isolated node_modules before install; target_dir_actual="+$TargetDirActual+" received BunExe="+$BunExe+" received RunId="+$RunId+" ExtractSha="+$ExtractSha+" work_dir="+$WorkDir+" RunContext.work_dir="+$ctxWorkDir)
Push-Location $WorkDir
if(-not [string]::IsNullOrWhiteSpace($BunExe) -and (Test-Path -LiteralPath $BunExe)){ & $script:UseBun install --frozen-lockfile --no-cache 2>&1 | Out-File (Join-Path $LogDir 'buninstall.log') -Encoding utf8 } else { if(-not $script:UseBun){$script:UseBun=(Get-Command bun.cmd -EA SilentlyContinue).Source}; & $script:UseBun install --frozen-lockfile --no-cache 2>&1 | Out-File (Join-Path $LogDir 'buninstall.log') -Encoding utf8 }
$ie=$LASTEXITCODE
Pop-Location
$lk=git -C $WorkDir status --porcelain -- bun.lock
$drizzle=(Test-Path -LiteralPath (Join-Path $nm 'drizzle-orm\package.json')); $hono=(Test-Path -LiteralPath (Join-Path $nm 'hono\package.json'))
if($ie -ne 0 -or -not ($drizzle -and $hono)){ J "FAIL" 21 ("install exit="+$ie+" drizzle="+$drizzle+" hono="+$hono+" target="+$TargetDirActual+" received RunId="+$RunId+" ExtractSha="+$ExtractSha+" received_work_dir="+$WorkDir); exit 21 }
if(-not [string]::IsNullOrWhiteSpace($lk)){ J "FAIL" 22 ("bun.lock changed after install "+$lk+" received RunId="+$RunId+" ExtractSha="+$ExtractSha); exit 22 }
$finalStatus=if($ie -eq 0){"PASS"}else{"FAIL"}
J $finalStatus $ie ("install_exit="+$ie+" lockfile_unchanged=True deps_resolve="+($drizzle -and $hono)+" target_dir_actual="+$TargetDirActual+" run_id="+$RunId+" extract_sha="+$ExtractSha+" received_work_dir="+$WorkDir+" received_bun_exe="+$BunExe)
exit $ie
