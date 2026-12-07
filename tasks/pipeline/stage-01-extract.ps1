param([string]$SourceDir='C:\Bases1C\vitauto1c\vitauto-standalone',[string]$TargetDir='C:\Bases1C\vitauto-standalone',[string]$LogDir='C:\Bases1C\vitauto1c\tasks\pipeline\run\stage-01',[string]$ExtractSha='')
$ErrorActionPreference='Continue'
New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
$r = Join-Path $LogDir 'stage-01-result.json'
function J($s,$c,$d){ @{"stage"="01-extract";"status"=$s;"exit_code"=$c;"detail"=$d;"timestamp"=(Get-Date -Format o)} | ConvertTo-Json -Depth 3 | Set-Content -LiteralPath $r -Encoding utf8 }
function NormP([string]$p){ [System.IO.Path]::GetFullPath($p) }
$srcFull = NormP $SourceDir; $tgtFull = NormP $TargetDir
if($srcFull -eq $tgtFull){ J "FAIL" 14 "target path equals source after normalization (no substitution of target by source path)"; exit 14 }
if(-not (Test-Path -LiteralPath $srcFull)){ J "FAIL" 11 "source absent"; exit 11 }
if(-not (Test-Path -LiteralPath (Join-Path $srcFull '.git'))){ J "FAIL" 12 "source has no own .git"; exit 12 }
if(Test-Path -LiteralPath $tgtFull){
  if(-not (Test-Path -LiteralPath (Join-Path $tgtFull '.git'))){ J "FAIL" 14 "target exists without own .git - refusing to overwrite foreign"; exit 14 }
  $bs = git -C $srcFull rev-parse HEAD 2>&1; $at = git -C $tgtFull rev-parse HEAD 2>&1
  if($bs -ne $at){ J "FAIL" 17 "extraction sha differs between source and target"; exit 17 }
  if((git -C $tgtFull rev-parse --show-toplevel) -ne $tgtFull){ J "FAIL" 18 "target not own git root"; exit 18 }
  J "SKIP_MOVED_ALREADY_CORRECT" 0 ("already moved; sha preserved "+$at); exit 0 }
if(-not (Test-Path -LiteralPath 'C:\Bases1C\vitauto-standalone')){
  try { Move-Item -LiteralPath $srcFull -Destination $tgtFull -ErrorAction Stop; J "PASS" 0 "moved source -> target; target dir NOT created before Move-Item"; exit 0 }
  catch { $msg=$_.Exception.Message; J "BLOCKED_ENV" 31 ("target write blocked (sandbox/foreign; no target path substitution, target dir NOT created before move): "+$msg); exit 31 }
  J "FAIL" 32 ("move refused: "+$msg); exit 32 }
J "FAIL" 33 "target full normalization/collision unresolved"; exit 33