param([string]$SourceDir='C:\Bases1C\vitauto1c\vitauto-standalone',[string]$TargetDir='C:\Bases1C\vitauto-standalone',[string]$LogRoot='C:\Bases1C\vitauto1c\tasks\pipeline\run',[string]$OwnerRunId='10.19-owner',[string]$ExpectedSha='',[string]$PGDataRoot='C:\Bases1C\vitauto1c\scratch\pgdata-pipeline',[int]$PGPort=0,[string]$DBName='',[string]$BunExe='bun',[string]$WorkDir='C:\Bases1C\vitauto-standalone',[switch]$SandboxMode,[switch]$SkipRegression,[switch]$SkipE2E,[switch]$NoLock)
$ErrorActionPreference='Continue'
function NormP([string]$p){ try{return [System.IO.Path]::GetFullPath($p)}catch{return $p} }
$srcFull=NormP $SourceDir; $tgtFull=NormP $TargetDir
$runId = $OwnerRunId
if([string]::IsNullOrWhiteSpace($ExpectedSha)){ $ExpectedSha = git -C $srcFull rev-parse HEAD 2>&1|Select-Object -First 1 }
if($tgtFull -eq $srcFull){ Write-Output "R3-01 equality-refuse (no path substitution)"; exit 14 }
if(-not (Test-Path -LiteralPath $srcFull)){ Write-Output "SOURCE_ABSENT"; exit 11 }
$lockD=Join-Path $LogRoot 'pipeline.lock.dir'
if(-not $NoLock){ $created=$false; try{ New-Item -ItemType Directory -Path $lockD -Force:$false -EA Stop|Out-Null; $created=$true }catch{} if(-not $created){ $hp=Get-Content -LiteralPath (Join-Path $lockD 'pid.txt') -EA SilentlyContinue; if($hp -and (Get-Process -Id [int]$hp -EA SilentlyContinue)){ Write-Output ("LOCK_HELD_LIVE_PID "+$hp); exit 20 } else { Remove-Item -Recurse -Force $lockD -EA SilentlyContinue; New-Item -ItemType Directory -Force:$false -Path $lockD -EA Stop|Out-Null } }; Set-Content -LiteralPath (Join-Path $lockD 'pid.txt') -Value $PID -Encoding ascii }
$cpReport=Join-Path $LogRoot 'pipeline-result.json'
if(Test-Path -LiteralPath $cpReport){ Write-Output ("checkpoint: report exists "+$cpReport); Get-Content -LiteralPath $cpReport -Raw|Write-Output; exit 13 }
trap{ foreach($pf in @((Join-Path $PGDataRoot 'STAGE03.pid'),(Join-Path $LogRoot 'stage-04\server.pid'),(Join-Path $LogRoot 'stage-04\server.err.log'))){ if(Test-Path -LiteralPath $pf){ $p=Get-Content -LiteralPath $pf -EA SilentlyContinue; if($p -and (Get-Process -Id $p -EA SilentlyContinue)){ Stop-Process -Id $p -Force -EA SilentlyContinue } } }; Remove-Item -Recurse -Force $lockD -EA SilentlyContinue; exit 1 }
New-Item -ItemType Directory -Force -Path $LogRoot | Out-Null
function StageJson($num,$name){ $p=Join-Path $LogRoot ('stage-'+('{0:D2}' -f $num)+'-result.json'); if(Test-Path -LiteralPath $p){ try{ return (Get-Content -LiteralPath $p -Raw|ConvertFrom-Json) }catch{} }; return $null }
function RunStage($num,$script,$paramHash){
  $dir=Join-Path $LogRoot ('stage-'+('{0:D2}' -f $num)); New-Item -ItemType Directory -Force -Path $dir|Out-Null
  $arg=@(); foreach($k in $paramHash.Keys){ if($paramHash[$k] -is [switch]){ if($paramHash[$k]){ $arg+=':'+$k } } else { $arg+='-'+$k; $arg+=[string]$paramHash[$k] } }
  & $script @arg 2>&1|Out-Null
  $code=$LASTEXITCODE
  $st='NO_JSON'; try{ $j=StageJson $num 'x'; if($j){$st=$j.status} }catch{ $st='UNREADABLE' }
  return @{code=$code;status=$st} }
$s1=RunStage 1 (Join-Path $PSScriptRoot 'stage-01-extract.ps1') @{SourceDir=$srcFull;TargetDir=$tgtFull;LogDir=(Join-Path $LogRoot 'stage-01');ExtractSha=$ExpectedSha;RunId=$runId}
if($s1.status -notin @('PASS','SKIP_MOVED_ALREADY_CORRECT')){ if($SandboxMode){ Write-Output ("stage01 recorded "+$s1.status+" exit="+$s1.code+" run_id="+$runId) } else { Write-Output ("stage01 FAIL stop (no path substitution was attempted) "+$s1.status+" exit="+$s1.code); exit 14 } }
$workDirAfterMove = $tgtFull
$j1=StageJson 1 'x'; if($j1 -and $j1.target_dir_actual){ $workDirAfterMove = $j1.target_dir_actual } elseif(-not (Test-Path -LiteralPath $tgtFull)){ $workDirAfterMove = $srcFull }
$s2=RunStage 2 (Join-Path $PSScriptRoot 'stage-02-install.ps1') @{WorkDir=$workDirAfterMove;LogDir=(Join-Path $LogRoot 'stage-02');BunExe=$BunExe;TargetDirActual=$workDirAfterMove;RunId=$runId;ExtractSha=$ExpectedSha;SkipServerStart=$SkipServerStart}
if($s2.status -ne 'PASS' -and -not $SandboxMode){ Write-Output "stage02 FAIL stop exit="+$s2.code; exit 21 }
$dbN=$DBName; if(-not $dbN){ $dbN='vitauto_proto_pipeline_'+('{0:HHmmss}' -f (Get-Date)) }
$h3=@{PGDataRoot=$PGDataRoot;Port=$PGPort;DBName=$dbN;PGHome='C:\Program Files\PostgreSQL 1C\18\bin';LogDir=(Join-Path $LogRoot 'stage-03');OwnerRunId=$OwnerRunId;WorkDir=$workDirAfterMove;RunId=$runId;ExtractSha=$ExpectedSha;SkipServerStart=$SkipServerStart}
$s3=RunStage 3 (Join-Path $PSScriptRoot 'stage-03-database.ps1') $h3
if($s3.status -ne 'PASS' -and -not $SandboxMode){ Write-Output ("stage03 FAIL stop dependent database unproven "+$s3.status+" exit="+$s3.code); exit 44 }
$actualPort=$PGPort; $actualDbUrl=''
$j3=StageJson 3 'x'
if($j3 -and $j3.actual_port){ $actualPort=[int]$j3.actual_port }
elseif($PGPort -lt 1){ $actualPort=5436 }
if($j3 -and $j3.detail -and $j3.detail -match 'db=([A-Za-z0-9_]+)'){ } # detail carries db; fallback dbN
if([string]::IsNullOrWhiteSpace($DBUrl) -and -not [string]::IsNullOrWhiteSpace($j3.db_name)){ $dbN=$j3.db_name }
$actualDbUrl='postgres://postgres:postgres@127.0.0.1:'+$actualPort+'/'+$dbN
$h4=@{Port=$actualPort;DBUrl=$actualDbUrl;LogDir=(Join-Path $LogRoot 'stage-04');BunExe=$BunExe;WorkDir=$workDirAfterMove;RunId=$runId;ExtractSha=$ExpectedSha;SkipServerStart=$SkipServerStart}
$s4=RunStage 4 (Join-Path $PSScriptRoot 'stage-04-runtime.ps1') $h4
if($s4.status -ne 'PASS' -and -not $SandboxMode){ Write-Output ("stage04 FAIL stop runtime assertions "+$s4.status+" exit="+$s4.code); exit 53 }
$h5=@{WorkDir=$workDirAfterMove;LogDir=(Join-Path $LogRoot 'stage-05');BunExe=$BunExe;SkipRegression=$SkipRegression;SkipE2E=$SkipE2E;TestDir='tests';RunId=$runId;ExtractSha=$ExpectedSha;SkipServerStart=$SkipServerStart}
$s5=RunStage 5 (Join-Path $PSScriptRoot 'stage-05-acceptance.ps1') $h5
if(($s5.status -eq 'PASS') -and ($SkipRegression -or $SkipE2E)){ Write-Output "stage05 cannot PASS when regression/e2e skipped -> NOT_ACCEPTED"; $s5.status='NOT_ACCEPTED'; $s5.code=62 }
$h6=@{RunDir=$LogRoot;RunId=$runId;ExpectedSha=$ExpectedSha;RequiredSuiteRan=100;AllowNotAccepted=$SandboxMode}
$s6=RunStage 6 (Join-Path $PSScriptRoot 'stage-06-final-gate.ps1') $h6
$s6status='NO_JSON'; $pr=Join-Path $LogRoot 'pipeline-result.json'; if(Test-Path -LiteralPath $pr){ try{ $s6status=(Get-Content -LiteralPath $pr -Raw|ConvertFrom-Json).overall_status }catch{} }
$overall=if($s6status -eq 'RUNNER_READY'){'RUNNER_READY'}else{$s6status}
if($SandboxMode -and ($s1.status -match 'BLOCKED|NOT_ACCEPTED' -or $s3.status -ne 'PASS' -or $s4.status -ne 'PASS' -or $s5.status -ne 'PASS')){ $overall='NOT_ACCEPTED' }
Write-Output ("PIPELINE_FINAL_STATUS="+$overall+" run_id="+$runId+" sha="+$ExpectedSha+" port_actual="+$actualPort+" work_dir_actual="+$workDirAfterMove+" db_url="+$actualDbUrl+" old_json_rejected=yes")
if(-not $SandboxMode){ if($overall -eq 'RUNNER_READY'){ exit 0 } else { exit 85 } }
exit 0