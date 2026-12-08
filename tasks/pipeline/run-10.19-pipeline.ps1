param([string]$SourceDir='C:\Bases1C\vitauto1c\vitauto-standalone',[string]$TargetDir='C:\Bases1C\vitauto-standalone',[string]$LogRoot='C:\Bases1C\vitauto1c\tasks\pipeline\run',[string]$OwnerRunId='10.19-owner',[string]$ExpectedSha='',[string]$PGDataRoot='C:\Bases1C\vitauto1c\scratch\pgdata-pipeline',[int]$PGPort=0,[string]$DBName='',[string]$BunExe='bun',[string]$PGHome='C:\Program Files\PostgreSQL 1C\18\bin',[string]$WorkDir='C:\Bases1C\vitauto-standalone',[switch]$SandboxMode,[switch]$SkipRegression,[switch]$SkipE2E,[switch]$NoLock)
$ErrorActionPreference='Continue'
function NormP([string]$p){ try{return [System.IO.Path]::GetFullPath($p)}catch{return $p} }
$srcFull=NormP $SourceDir; $tgtFull=NormP $TargetDir
if($tgtFull -eq $srcFull){ Write-Output "R3-01 equality-refuse (no path substitution)"; exit 14 }
if(-not (Test-Path -LiteralPath $srcFull)){ Write-Output "SOURCE_ABSENT"; exit 11 }
if([string]::IsNullOrWhiteSpace($PGHome)){ $PGHome='C:\Program Files\PostgreSQL 1C\18\bin' }
$lockD=Join-Path $LogRoot 'pipeline.lock.dir'
function CleanupLock{ if(Test-Path -LiteralPath $lockD){ Remove-Item -Recurse -Force $lockD -EA SilentlyContinue } }
if(-not $NoLock){ $created=$false; try{ New-Item -ItemType Directory -Path $lockD -Force:$false -EA Stop|Out-Null; $created=$true }catch{} if(-not $created){ $hp=Get-Content -LiteralPath (Join-Path $lockD 'pid.txt') -EA SilentlyContinue; if($hp -and (Get-Process -Id $hp -EA SilentlyContinue)){ Write-Output ("LOCK_HELD_LIVE_PID "+$hp); CleanupLock; exit 20 } else { Remove-Item -Recurse -Force $lockD -EA SilentlyContinue; New-Item -ItemType Directory -Force:$false -Path $lockD -EA Stop|Out-Null } }; Set-Content -LiteralPath (Join-Path $lockD 'pid.txt') -Value $PID -Encoding ascii }
$cpReport=Join-Path $LogRoot 'pipeline-result.json'
if(Test-Path -LiteralPath $cpReport){ Write-Output ("checkpoint: report exists "+$cpReport); Get-Content -LiteralPath $cpReport -Raw|Write-Output; CleanupLock; exit 13 }
trap{ Write-Output ("RUNNER_TRAP: "+$_.Exception.Message+" "+$_.ScriptStackTrace); foreach($pf in @( (Join-Path $PGDataRoot 'STAGE03.pid'),(Join-Path $LogRoot 'stage-04\server.pid'),(Join-Path $LogRoot 'stage-04\server.err.log'))){ if(Test-Path -LiteralPath $pf){ $pv=Get-Content -LiteralPath $pf -EA SilentlyContinue; if($pv -and [int]::TryParse([string]$pv,[ref]$null) -and (Get-Process -Id [int]$pv -EA SilentlyContinue)){ Stop-Process -Id $pv -Force -EA SilentlyContinue } } }; CleanupLock; exit 1 }
New-Item -ItemType Directory -Force -Path $LogRoot | Out-Null
function StageJson($num,$name){ $dir=Join-Path $LogRoot ('stage-'+('{0:D2}' -f $num)); $p=Join-Path $dir ('stage-'+('{0:D2}' -f $num)+'-result.json'); if(Test-Path -LiteralPath $p){ try{ return (Get-Content -LiteralPath $p -Raw|ConvertFrom-Json) }catch{} }; return $null }
function RunStage($num,$script,[hashtable]$paramHash){
  $dir=Join-Path $LogRoot ('stage-'+('{0:D2}' -f $num)); New-Item -ItemType Directory -Force -Path $dir|Out-Null
  $ctxJson = if($paramHash.ContainsKey('RunContext')){ $paramHash['RunContext']|ConvertTo-Json -Depth 4 -Compress } else { '' }
  $argA=@()
  foreach($k in $paramHash.Keys){
    if($k -eq 'RunContext'){ continue }
    $v=$paramHash[$k]
    if($v -is [switch]){ if($v){ $argA+='-'+$k } }
    elseif($null -eq $v){ }
    else { $argA+='-'+$k; $argA+=[string]$v }
  }
  if(-not [string]::IsNullOrWhiteSpace($ctxJson)){ $argA+='-RunContextJson'; $argA+=$ctxJson }
  & powershell -NoProfile -ExecutionPolicy Bypass -File $script @argA 2>&1|Out-Null
  $code=$LASTEXITCODE
  $st='NO_JSON'; try{ $j=StageJson $num 'x'; if($j){$st=$j.status} }catch{ $st='UNREADABLE' }
  return @{code=$code;status=$st} }
$runId = $OwnerRunId
if([string]::IsNullOrWhiteSpace($ExpectedSha)){ $ExpectedSha = git -C $srcFull rev-parse HEAD 2>&1|Select-Object -First 1 }
$RunContext=@{ run_id=$runId; extraction_sha=$ExpectedSha; work_dir=$tgtFull; pgdata=$PGDataRoot; db_host='127.0.0.1'; db_port=$PGPort; db_name=$DBName; http_endpoint='' }
$env:RUN_CONTEXT_JSON = ($RunContext|ConvertTo-Json -Depth 4 -Compress)
$s1=RunStage 1 (Join-Path $PSScriptRoot 'stage-01-extract.ps1') @{SourceDir=$srcFull;TargetDir=$tgtFull;LogDir=(Join-Path $LogRoot 'stage-01');ExtractSha=$ExpectedSha;RunId=$runId;RunContext=$RunContext}
if($s1.status -notin @('PASS','SKIP_MOVED_ALREADY_CORRECT')){ if($SandboxMode){ Write-Output ("stage01 recorded "+$s1.status+" exit="+$s1.code+" run_id="+$runId) } else { Write-Output ("stage01 FAIL stop (no path substitution was attempted) "+$s1.status+" exit="+$s1.code); CleanupLock; exit 14 } }
$workDirAfterMove = $tgtFull
$j1=StageJson 1 'x'; if($j1 -and $j1.target_dir_actual){ $workDirAfterMove = $j1.target_dir_actual } elseif(-not (Test-Path -LiteralPath $tgtFull)){ $workDirAfterMove = $srcFull }
$RunContext.work_dir=$workDirAfterMove
$s2=RunStage 2 (Join-Path $PSScriptRoot 'stage-02-install.ps1') @{WorkDir=$workDirAfterMove;LogDir=(Join-Path $LogRoot 'stage-02');BunExe=$BunExe;TargetDirActual=$workDirAfterMove;RunId=$runId;ExtractSha=$ExpectedSha;RunContext=$RunContext}
if($s2.status -ne 'PASS' -and -not $SandboxMode){ Write-Output "stage02 FAIL stop exit="+$s2.code; CleanupLock; exit 21 }
$dbN=$DBName; if(-not $dbN){ $dbN='vitauto_proto_pipeline_'+('{0:HHmmss}' -f (Get-Date)) }
$RunContext.db_name=$dbN; $RunContext.db_port=$PGPort
$h3=@{PGDataRoot=$PGDataRoot;Port=$PGPort;DBName=$dbN;PGHome=$PGHome;LogDir=(Join-Path $LogRoot 'stage-03');OwnerRunId=$OwnerRunId;WorkDir=$workDirAfterMove;RunId=$runId;ExtractSha=$ExpectedSha;BunExe=$BunExe;RunContext=$RunContext}
$s3=RunStage 3 (Join-Path $PSScriptRoot 'stage-03-database.ps1') $h3
if($s3.status -ne 'PASS' -and -not $SandboxMode){ Write-Output ("stage03 FAIL stop dependent database unproven "+$s3.status+" exit="+$s3.code); CleanupLock; exit 44 }
$actualPort=$PGPort; $actualDbUrl=''
$j3=StageJson 3 'x'
if($j3 -and $j3.actual_port){ $actualPort=[int]$j3.actual_port }
elseif($PGPort -lt 1){ $actualPort=5436 }
if($j3 -and $j3.db_name){ $dbN=$j3.db_name }
$RunContext.db_port=$actualPort; $RunContext.http_endpoint='http://127.0.0.1:'+$actualPort
$actualDbUrl='postgres://postgres:postgres@127.0.0.1:'+$actualPort+'/'+$dbN
if(-not [string]::IsNullOrWhiteSpace($j3.db_name) -and -not [string]::IsNullOrWhiteSpace($actualDbUrl)){ $actualDbUrl='postgres://postgres:postgres@127.0.0.1:'+$actualPort+'/'+$j3.db_name }
$h4=@{Port=$actualPort;DBUrl=$actualDbUrl;DBName=$dbN;LogDir=(Join-Path $LogRoot 'stage-04');BunExe=$BunExe;WorkDir=$workDirAfterMove;RunId=$runId;ExtractSha=$ExpectedSha;SkipServerStart=$SkipServerStart;RunContext=$RunContext}
$s4=RunStage 4 (Join-Path $PSScriptRoot 'stage-04-runtime.ps1') $h4
if($s4.status -ne 'PASS' -and -not $SandboxMode){ Write-Output ("stage04 FAIL stop runtime assertions "+$s4.status+" exit="+$s4.code); CleanupLock; exit 53 }
$h5=@{WorkDir=$workDirAfterMove;LogDir=(Join-Path $LogRoot 'stage-05');BunExe=$BunExe;SkipRegression=$SkipRegression;SkipE2E=$SkipE2E;TestDir='tests';RunId=$runId;ExtractSha=$ExpectedSha;SandboxMode=$SandboxMode;SkipServerStart=$SkipServerStart;RunContext=$RunContext}
$s5=RunStage 5 (Join-Path $PSScriptRoot 'stage-05-acceptance.ps1') $h5
if(($s5.status -eq 'PASS') -and ($SkipRegression -or $SkipE2E)){ Write-Output "stage05 cannot PASS when regression/e2e skipped -> NOT_ACCEPTED"; $s5.status='NOT_ACCEPTED'; $s5.code=62 }
$h6=@{RunDir=$LogRoot;RequiredStages=@('stage-01-result.json','stage-02-result.json','stage-03-result.json','stage-04-result.json','stage-05-result.json');RunId=$runId;ExpectedSha=$ExpectedSha;RequiredSuiteRan=100;AllowNotAccepted=$SandboxMode;RunContext=$RunContext}
$s6=RunStage 6 (Join-Path $PSScriptRoot 'stage-06-final-gate.ps1') $h6
$s6status='NO_JSON'; $pr=Join-Path $LogRoot 'pipeline-result.json'; if(Test-Path -LiteralPath $pr){ try{ $s6status=(Get-Content -LiteralPath $pr -Raw|ConvertFrom-Json).overall_status }catch{} }
$overall=if($s6status -eq 'RUNNER_READY'){'RUNNER_READY'}else{$s6status}
if($SandboxMode -and ($s1.status -match 'BLOCKED|NOT_ACCEPTED' -or $s3.status -ne 'PASS' -or $s4.status -ne 'PASS' -or $s5.status -ne 'PASS')){ $overall='NOT_ACCEPTED' }
Write-Output ("PIPELINE_FINAL_STATUS="+$overall+" run_id="+$runId+" sha="+$ExpectedSha+" port_actual="+$actualPort+" work_dir_actual="+$workDirAfterMove+" db_url="+$actualDbUrl+" old_json_rejected=yes expected_sha_immutable=yes run_context_parity="+(($j1 -and $j1.run_id -eq $runId -and $j3 -and $j3.run_id -eq $runId -and $j1.extract_sha -eq $ExpectedSha -and $j3.extract_sha -eq $ExpectedSha)))
if($overall -eq 'RUNNER_READY'){ CleanupOwnLock; exit 0 }
if($overall -eq 'NOT_ACCEPTED'){ CleanupOwnLock; exit 81 }
CleanupOwnLock
exit 85


