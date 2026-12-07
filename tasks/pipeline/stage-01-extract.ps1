param([string]$SourceDir='C:\Bases1C\vitauto1c\vitauto-standalone',[string]$TargetDir='C:\Bases1C\vitauto-standalone',[string]$LogDir='C:\Bases1C\vitauto1c\tasks\pipeline\run\stage-01',[string]$ExtractSha='',[string]$RunId='',[hashtable]$RunContext=@{})
$ErrorActionPreference='Continue'
New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
$r=Join-Path $LogDir 'stage-01-result.json'
function J($s,$c,$d){ @{"stage"="01-extract";"run_id"=$RunId;"extract_sha"=$ExtractSha;"target_dir_actual"=$TargetDir;"status"=$s;"exit_code"=$c;"detail"=$d;"timestamp"=(Get-Date -Format o);"received_params"="SourceDir=$SourceDir TargetDir=$TargetDir LogDir=$LogDir ExtractSha=$ExtractSha RunId=$RunId";"context_work_dir"=$RunContext.work_dir;"context_run_id"=$RunContext.run_id} | ConvertTo-Json -Depth 3 | Set-Content -LiteralPath $r -Encoding utf8 }
function NormP([string]$p){ try{ return [System.IO.Path]::GetFullPath($p) }catch{ return $p } }
if([string]::IsNullOrWhiteSpace($RunId) -and $RunContext.run_id){ $RunId=[string]$RunContext.run_id }
if([string]::IsNullOrWhiteSpace($ExtractSha) -and $RunContext.extraction_sha){ $ExtractSha=[string]$RunContext.extraction_sha }
if([string]::IsNullOrWhiteSpace($TargetDir) -and $RunContext.work_dir){ $TargetDir=[string]$RunContext.work_dir }
$srcFull=NormP $SourceDir; $tgtFull=NormP $TargetDir
if($tgtFull -eq $srcFull){ J "FAIL" 14 "target equals source after normalization (no substitution)"; exit 14 }
if(-not (Test-Path -LiteralPath $srcFull)){ J "FAIL" 11 "source absent"; exit 11 }
if(-not (Test-Path -LiteralPath (Join-Path $srcFull '.git'))){ J "FAIL" 12 "source has no own .git"; exit 12 }
if(Test-Path -LiteralPath $tgtFull){
  if(-not (Test-Path -LiteralPath (Join-Path $tgtFull '.git'))){ J "FAIL" 14 "target exists without own .git - refusing"; exit 14 }
  $bs=git -C $srcFull rev-parse HEAD 2>&1; $at=git -C $tgtFull rev-parse HEAD 2>&1
  if($bs -ne $at){ J "FAIL" 17 "extraction sha differs between source and target"; exit 17 }
  if((git -C $tgtFull rev-parse --show-toplevel) -ne $tgtFull){ J "FAIL" 18 "target not own git root"; exit 18 }
  J "SKIP_MOVED_ALREADY_CORRECT" 0 ("already at target; sha preserved "+$at+" run_id="+$RunId+" extract_sha="+$ExtractSha); exit 0 }
if(-not (Test-Path -LiteralPath 'C:\Bases1C\vitauto-standalone')){
  try { Move-Item -LiteralPath $srcFull -Destination $tgtFull -ErrorAction Stop; J "PASS" 0 ("moved source -> target; target dir NOT created before Move-Item; run_id="+$RunId+" extract_sha="+$ExtractSha+" target_dir_actual="+$tgtFull); exit 0 }
  catch { $m=$_.Exception.Message; J "BLOCKED_ENV" 31 ("target write blocked (sandbox/foreign). target never precreated; no path substitution. "+$m); exit 31 } }
J "FAIL" 32 "unresolved collision"; exit 32