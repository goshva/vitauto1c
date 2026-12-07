param([string]$SourceDir='C:\Bases1C\vitauto1c\vitauto-standalone',[string]$TargetDir='C:\Bases1C\vitauto-standalone',[string]$LogRoot='C:\Bases1C\vitauto1c\tasks\pipeline\run',[string]$OwnerRunId='10.19-owner',[string]$ExtractSha='',[string]$PGDataRoot='C:\Bases1C\vitauto-standalone\.pgdata',[int]$PGPort=0,[string]$DBName='',[string]$BunExe='bun',[string]$WorkDir='C:\Bases1C\vitauto-standalone',[switch]$SandboxMode,[switch]$SkipRegression,[switch]$SkipE2E,[switch]$SkipServerStart,[switch]$NoLock
$ErrorActionPreference='Continue'
function NormP([string]$p){ try{return [System.IO.Path]::GetFullPath($p)}catch{return $p} }
$srcFull=NormP $SourceDir; $tgtFull=NormP $TargetDir
if($tgtFull -eq $srcFull){ Write-Output "R2-01 equality-refuse"; exit 14 }
if(-not (Test-Path -LiteralPath $srcFull)){ Write-Output "SOURCE_ABSENT"; exit 11 }
$lockD=Join-Path $LogRoot 'pipeline.lock.dir'
if(-not $NoLock){ $created=$false; try{New-Item -ItemType Directory -Path $lockD -Force:$false -EA Stop|Out-Null;$created=$true}catch{} if(-not $created){$hp=Get-Content -LiteralPath (Join-Path $lockD 'pid.txt') -EA SilentlyContinue; if($hp -and (Get-Process -Id $hp -EA SilentlyContinue)){Write-Output ("LOCK_HELD_LIVE_PID "+$hp);exit 20}else{Remove-Item -Recurse -Force $lockD -EA SilentlyContinue;New-Item -ItemType Directory -Path $lockD -Force:$false -EA Stop|Out-Null}} Set-Content -LiteralPath (Join-Path $lockD 'pid.txt') -Value $PID -Encoding ascii }
trap{ foreach($pf in @( (Join-Path $PGDataRoot 'STAGE03.pid'), (Join-Path $LogRoot 'stage-04\server.pid'), (Join-Path $LogRoot 'stage-04\server-a.pid'), (Join-Path $LogRoot 'server.pid') )){ if(Test-Path -LiteralPath $pf){ $pp=Get-Content -LiteralPath $pf -EA SilentlyContinue; if($pp -and (Get-Process -Id $pp -EA SilentlyContinue)){Stop-Process -Id $pp -Force -EA SilentlyContinue} } }; Remove-Item -Recurse -Force $lockD -EA SilentlyContinue; exit 1 }
function RunStage($num,$script,$paramHash){ $dir=Join-Path $LogRoot ('stage-'+('{0:D2}' -f $num)); New-Item -ItemType Directory -Force -Path $dir|Out-Null; $keys=$paramHash.Keys; $arg=@(); foreach($k in $keys){ if($paramHash[$k] -is [switch]){ if($paramHash[$k]){ $arg += '-'+$k } } else { $arg += '-'+$k; $arg += [string]$paramHash[$k] } }; & $script @arg 2>$null | Out-Null; $code=$LASTEXITCODE; $jf=Join-Path $dir ('stage-'+('{0:D2}' -f $num)+'-result.json'); $st='NO_JSON'; try{ if(Test-Path $jf){ $st=(Get-Content $jf -Raw|ConvertFrom-Json).status } }catch{ $st='UNREADABLE' }; return @{code=$code;status=$st;json=$jf} }
if(-not $ExtractSha){$ExtractSha=git -C $srcFull rev-parse HEAD 2>&1|Select-Object -First 1}
$s1=RunStage 1 (Join-Path $PSScriptRoot 'stage-01-extract.ps1') @{SourceDir=$srcFull;TargetDir=$tgtFull;LogDir=(Join-Path $LogRoot 'stage-01');ExtractSha=$ExtractSha}
if($s1.status -notin @('PASS','SKIP_MOVED_ALREADY_CORRECT')){ if($SandboxMode){ Write-Output ("stage01 BLOCKED recorded "+$s1.status+" exit="+$s1.code) } else { Write-Output ("stage01 FAIL stop "+$s1.status+" exit="+$s1.code); exit 14 } }
$s2=RunStage 2 (Join-Path $PSScriptRoot 'stage-02-install.ps1') @{WorkDir=$WorkDir;LogDir=(Join-Path $LogRoot 'stage-02');BunExe=$BunExe}
if($s2.status -ne 'PASS' -and -not $SandboxMode){ Write-Output "stage02 FAIL stop"; exit 21 }
$dbN=$DBName; if(-not $dbN){$dbN='vitauto_proto_pipeline_'+('{0:HHmmss}' -f (Get-Date))}
$h3=@{PGDataRoot=$PGDataRoot;Port=$PGPort;DBName=$dbN;PGHome='C:\Program Files\PostgreSQL 1C\18\bin';LogDir=(Join-Path $LogRoot 'stage-03');OwnerRunId=$OwnerRunId;WorkDir=$WorkDir}
$s3=RunStage 3 (Join-Path $PSScriptRoot 'stage-03-database.ps1') $h3
if($s3.status -ne 'PASS' -and -not $SandboxMode){ Write-Output ("stage03 FAIL stop dependent database unproven "+$s3.status+" exit="+$s3.code); exit 44 }
$dbUrl='postgres://postgres:postgres@127.0.0.1:5436/'+$dbN
$s4=RunStage 4 (Join-Path $PSScriptRoot 'stage-04-runtime.ps1') @{Port=$PGPort;DBUrl=$dbUrl;LogDir=(Join-Path $LogRoot 'stage-04');BunExe=$BunExe;WorkDir=$WorkDir}
if($s4.status -ne 'PASS' -and -not $SandboxMode){ Write-Output ("stage04 FAIL stop runtime assertions "+$s4.status+" exit="+$s4.code); exit 53 }
$s5=RunStage 5 (Join-Path $PSScriptRoot 'stage-05-acceptance.ps1') @{WorkDir=$WorkDir;LogDir=(Join-Path $LogRoot 'stage-05');BunExe=$BunExe;SkipRegression=$SkipRegression;SkipE2E=$SkipE2E;TestDir='tests'}
if($s5.status -eq 'PASS' -and ($SkipRegression -or $SkipE2E)){ Write-Output "stage05 cannot PASS regression/e2e skipped -> NOT_ACCEPTED"; $s5.status='NOT_ACCEPTED' }
$h6=@{RunDir=$LogRoot;RequiredStages=@('stage-01-result.json','stage-02-result.json','stage-03-result.json','stage-04-result.json','stage-05-result.json');AllowNotAccepted=$SandboxMode}
$s6=RunStage 6 (Join-Path $PSScriptRoot 'stage-06-final-gate.ps1') $h6
$overall=if($s6.status -eq 'PASS'){'RUNNER_READY'}else{$s6.status}
if($SandboxMode -and ($s1.status -match 'BLOCKED|NOT_ACCEPTED' -or $s3.status -ne 'PASS' -or $s4.status -ne 'PASS' -or $s5.status -ne 'PASS')){$overall='NOT_ACCEPTED'}
Write-Output ("PIPELINE_FINAL_STATUS="+$overall)
if(-not $SandboxMode){ if($overall -eq 'RUNNER_READY'){exit 0}else{exit 85} }
exit 0