$ErrorActionPreference='Continue'
$root='C:\Bases1C\vitauto1c'; $pipe=Join-Path $root 'tasks\pipeline'
$Td=Join-Path $env:TEMP '10.19-through-test'
if(Test-Path -LiteralPath $Td){ Remove-Item -Recurse -Force $Td -EA SilentlyContinue }
New-Item -ItemType Directory -Force -Path $Td | Out-Null
$log=Join-Path $Td 'through-test.log'
if(Test-Path -LiteralPath $log){ Remove-Item -LiteralPath $log -Force -EA SilentlyContinue }
$stub=Join-Path $Td 'stubs'
New-Item -ItemType Directory -Force -Path $stub | Out-Null
function Say($m){ Add-Content -LiteralPath $log -Value $m -Encoding ascii; Write-Output $m }
function J3($d,$n){ $p=Join-Path $d $n; if(Test-Path -LiteralPath $p){ try{ return (Get-Content -LiteralPath $p -Raw -EA SilentlyContinue|ConvertFrom-Json) }catch{} }; return $null }
function JSt($d,$n){ $o=J3 $d $n; if($o){ return $o.status }; return 'NO_JSON' }
function DetailOf($d,$n){ $o=J3 $d $n; if($o -and $o.detail){ return $o.detail }; return '' }
$cases=@()
function Res([int]$n,[string]$k,[bool]$ok,[string]$d){ $script:cases += [pscustomobject]@{n=$n;kind=$k;pass=$ok;detail=$d}; $line="T"+$n+" "+$k+" "+$(if($ok){"PASS"}else{"FAIL"})+": "+$d; Add-Content -LiteralPath $log -Value $line -Encoding ascii; Write-Output $line }

@'
@echo off
echo STUB bun ARGS=%* DATABASE_URL=%DATABASE_URL% CWD=%CD% >> "%FAKE_LOG_DIR%\stub-evidence.txt" 2>nul
if "%FAKE_BUN_MODE%"=="installfail" ( exit /b 1 )
if "%FAKE_BUN_MODE%"=="testsfail" ( echo 90 pass > "%FAKE_LOG_DIR%\buntest.log" 2>nul & echo 10 fail >> "%FAKE_LOG_DIR%\buntest.log" 2>nul & echo Ran 100 tests across 1 files. >> "%FAKE_LOG_DIR%\buntest.log" 2>nul & exit /b 1 )
if "%~1"=="install" ( echo 48 packages installed [16.9s] > "%FAKE_LOG_DIR%\buninstall.log" 2>nul & if defined FAKE_WORKDIR ( mkdir "%FAKE_WORKDIR%\node_modules\drizzle-orm" 2>nul & echo {"name":"drizzle-orm"} > "%FAKE_WORKDIR%\node_modules\drizzle-orm\package.json" 2>nul & mkdir "%FAKE_WORKDIR%\node_modules\hono" 2>nul & echo {"name":"hono"} > "%FAKE_WORKDIR%\node_modules\hono\package.json" 2>nul ) & exit /b 0 )
if "%~1"=="run" ( if "%~2"=="db:migrate" ( echo APPLIED 37 rows lines 37. > "%FAKE_LOG_DIR%\migrate.log" 2>nul & exit /b 0 ) & if "%~2"=="db:verify" ( exit /b 0 ) & if "%~2"=="db:seed" ( exit /b 0 ) & echo 0 pass > "%FAKE_LOG_DIR%\typecheck.log" 2>nul & exit /b 0 )
if "%~1"=="test" ( if "%~2"=="tests" ( if "%FAKE_BUN_MODE%"=="testsfail" ( echo 90 pass > "%FAKE_LOG_DIR%\buntest.log" 2>nul & echo 10 fail >> "%FAKE_LOG_DIR%\buntest.log" 2>nul & echo Ran 100 tests across 1 files. >> "%FAKE_LOG_DIR%\buntest.log" 2>nul & exit /b 1 ) else ( echo 1507 pass > "%FAKE_LOG_DIR%\buntest.log" 2>nul & echo 1 skip >> "%FAKE_LOG_DIR%\buntest.log" 2>nul & echo 0 fail >> "%FAKE_LOG_DIR%\buntest.log" 2>nul & echo Ran 1507 tests across 87 files. >> "%FAKE_LOG_DIR%\buntest.log" 2>nul & exit /b 0 ) ) else ( echo 30 pass > "%FAKE_LOG_DIR%\%~2.log" 2>nul & echo 0 fail >> "%FAKE_LOG_DIR%\%~2.log" 2>nul & echo Ran 30 tests across 1 files. >> "%FAKE_LOG_DIR%\%~2.log" 2>nul & exit /b 0 ) )
exit /b 0
'@ | Set-Content -LiteralPath (Join-Path $stub 'bun.cmd') -Encoding ascii

@'
@echo off
echo STUB psql ARGS=%* DATABASE_URL=%DATABASE_URL% CWD=%CD% >> "%FAKE_LOG_DIR%\stub-evidence.txt" 2>nul
if "%FAKE_PG%"=="down" ( exit /b 2 )
set "Q=%*"
echo %Q% | findstr /I "version" >nul && ( echo PostgreSQL 18.4 fakepg & exit /b 0 )
echo %Q% | findstr /I "pg_backend_pid" >nul && ( echo 6789 & exit /b 0 )
echo %Q% | findstr /I "data_directory" >nul && ( echo C:\fake\pgdata & exit /b 0 )
echo %Q% | findstr /I "current_database" >nul && ( echo %FAKE_DB% & exit /b 0 )
echo %Q% | findstr /I "SELECT 1 FROM pg_database" >nul && ( if "%FAKE_DB_EXISTS%"=="1" (echo 1) else (echo 0) & exit /b 0 )
echo %Q% | findstr /I "CREATE DATABASE" >nul && ( exit /b 0 )
echo %Q% | findstr /I "to_regclass" >nul && ( echo unit & exit /b 0 )
echo %Q% | findstr /I "version(" >nul && ( echo PostgreSQL 18.4 fakepg & exit /b 0 )
exit /b 0
'@ | Set-Content -LiteralPath (Join-Path $stub 'psql.cmd') -Encoding ascii

@'
@echo off
echo STUB postgres ARGS=%* >> "%FAKE_LOG_DIR%\stub-evidence.txt" 2>nul
:loop
>nul ping 127.0.0.1 -n 20 >nul
goto loop
'@ | Set-Content -LiteralPath (Join-Path $stub 'postgres.cmd') -Encoding ascii
Copy-Item -LiteralPath "$env:SystemRoot\System32\cmd.exe" -Destination (Join-Path $stub 'postgres.exe') -Force -EA SilentlyContinue

@'
@echo off
echo 18 > "%~2\PG_VERSION" 2>nul & echo 18 > "%~1\PG_VERSION" 2>nul & if exist "%~2\PG_VERSION" exit /b 0
echo STUB initdb ARGS=%* >> "%FAKE_LOG_DIR%\stub-evidence.txt" 2>nul
exit /b 0
'@ | Set-Content -LiteralPath (Join-Path $stub 'initdb.cmd') -Encoding ascii

@'
@echo off
echo %* | findstr /I "rev-parse" >nul && ( echo 2ad128e6001cb5b6b3390ec3ee4f2391da9f5d94 & exit /b 0 )
echo %* | findstr /I "ls-files" >nul && ( exit /b 0 )
echo %* | findstr /I "status --porcelain" >nul && ( exit /b 0 )
echo %* | findstr /I "show-toplevel" >nul && ( echo %~2 & exit /b 0 )
exit /b 0
'@ | Set-Content -LiteralPath (Join-Path $stub 'git.cmd') -Encoding ascii

function PreseedStage04Smoke($logDir){
  $d=Join-Path $logDir 'stage-04'; New-Item -ItemType Directory -Force -Path $d | Out-Null
  Set-Content -LiteralPath (Join-Path $d 'stage-04-smoke.log') -Value @('SMOKE health=200','SMOKE anon_root=401','SMOKE session_admin=200','SMOKE session_manager=200','SMOKE orders_401=401','SMOKE lines_401=401','SMOKE orders_post_denied=401','SMOKE acl_post_lines_no_auth=401','SMOKE orders_auth_admin=200') -Encoding ascii }

function AssertLockClean($logDir,$label){
  $lk=Join-Path (Split-Path -Parent $logDir) 'pipeline.lock.dir'
  $clean=(-not (Test-Path -LiteralPath $lk))
  Remove-Item -Recurse -Force $lk -EA SilentlyContinue
  if(-not $clean){ Say ($label+": LOCK_DIR_LEFT cleaned by harness") } else { Say ($label+": LOCK_DIR_REMOVED") }
  return $clean }

function RunPipe([string]$Scenario,[string[]]$Extra){
  $work=Join-Path $Td ('work-'+$Scenario); New-Item -ItemType Directory -Force -Path $work | Out-Null
  $src=Join-Path $work 'src-repo'; New-Item -ItemType Directory -Force -Path (Join-Path $src '.git') | Out-Null
  Set-Content -LiteralPath (Join-Path $src '.git\config') -Value '[core]' -Encoding ascii
  $tgt=Join-Path $work 'target-repo'
  $logDir=Join-Path $work 'logs'; New-Item -ItemType Directory -Force -Path $logDir | Out-Null
  $env:PATH=$stub+';'+$env:PATH
  $env:FAKE_LOG_DIR=$Td
  $env:FAKE_WORKDIR=$tgt
  $env:FAKE_DB='vitauto_proto_thru'
  $env:FAKE_DB_EXISTS='0'
  if(-not [string]::IsNullOrEmpty($env:FAKE_PG)){ } else { $env:FAKE_PG='' }
  if(-not [string]::IsNullOrEmpty($env:FAKE_BUN_MODE)){ } else { $env:FAKE_BUN_MODE='' }
  if($Extra -contains '-SkipServerStart'){ PreseedStage04Smoke $logDir; if(-not [string]::IsNullOrWhiteSpace($env:FAKE_LOG_DIR) -and (Test-Path -LiteralPath (Join-Path $logDir 'stage-04\stage-04-smoke.log'))){ Copy-Item -LiteralPath (Join-Path $logDir 'stage-04\stage-04-smoke.log') -Destination (Join-Path $env:FAKE_LOG_DIR 'stage-04-smoke.log') -Force } }
  $tap=Join-Path $stub 'bun.cmd'
  $args=@('-SourceDir',$src,'-TargetDir',$tgt,'-LogRoot',$logDir,'-OwnerRunId','thru-run-01','-ExpectedSha','2ad128e6001cb5b6b3390ec3ee4f2391da9f5d94','-PGDataRoot',(Join-Path $work 'pgdata'),'-PGPort','5437','-DBName','vitauto_proto_thru','-BunExe',$tap,'-PGHome',$stub,'-WorkDir',$tgt,'-RunId','thru-run-01')
  if($Extra){ $args += $Extra }
  Push-Location $work
  & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $pipe 'run-10.19-pipeline.ps1') @args 2>&1 | Out-Null
  $ec=$LASTEXITCODE; Pop-Location
  return @{exit=$ec;log=$logDir;tgt=$tgt;work=$work} }

# ============ POSITIVE: all five stage results + gate RUNNER_READY + exit 0 + RunContext parity + stub evidence values + cleanup ============
$env:FAKE_BUN_MODE=''; $env:FAKE_PG=''
$r=RunPipe 'positive' @('-SandboxMode','-SkipServerStart')
$pl=Join-Path $r.log 'pipeline-result.json'
$pj=$null; if(Test-Path -LiteralPath $pl){ try{ $pj=Get-Content -LiteralPath $pl -Raw|ConvertFrom-Json }catch{} }
$s1=JSt (Join-Path $r.log 'stage-01') 'stage-01-result.json'
$s2=JSt (Join-Path $r.log 'stage-02') 'stage-02-result.json'
$s3=JSt (Join-Path $r.log 'stage-03') 'stage-03-result.json'
$s4=JSt (Join-Path $r.log 'stage-04') 'stage-04-result.json'
$s5=JSt (Join-Path $r.log 'stage-05') 'stage-05-result.json'
$s6=if($pj){ [string]$pj.overall_status }else{ 'NO_JSON' }
$runIdOk=($pj.run_id -eq 'thru-run-01')
$shaOk=($pj.expected_sha -eq '2ad128e6001cb5b6b3390ec3ee4f2391da9f5d94') -and ($pj.sha_match -eq $true)
$allFive=((@($s1,$s2,$s3,$s4,$s5)|Where-Object{$_ -eq 'PASS'}).Count -ge 5)
$evidence=(Get-Content -LiteralPath (Join-Path $Td 'stub-evidence.txt') -Raw -EA SilentlyContinue)
$migrateLine=$null; foreach($l in ($evidence -split "`n")){ if($l -match 'STUB bun ARGS=run db:migrate'){ $migrateLine=$l; break } }
$dbUrlEvidenceOk=$false; $cwdEvidenceOk=$false; $psqlEvidenceOk=$false
if($migrateLine){ $dbUrlEvidenceOk = $migrateLine -match 'DATABASE_URL=postgres://postgres:postgres@127\.0\.0\.1:5437\vitauto_proto_thru'; $cwdEvidenceOk = $migrateLine -match ([regex]::Escape('CWD='+$r.tgt)) }
foreach($l in ($evidence -split "`n")){ if($l -match 'STUB psql' -and $l -match 'current_database' -and $l -match 'DATABASE_URL=postgres://postgres:postgres@127\.0\.0\.1:5437\vitauto_proto_thru'){ $psqlEvidenceOk=$true; break } }
$stubValuesOk=$dbUrlEvidenceOk -and $cwdEvidenceOk -and $psqlEvidenceOk
$j1=J3 (Join-Path $r.log 'stage-01') 'stage-01-result.json'
$j3=J3 (Join-Path $r.log 'stage-03') 'stage-03-result.json'
$j4=J3 (Join-Path $r.log 'stage-04') 'stage-04-result.json'
$j5=J3 (Join-Path $r.log 'stage-05') 'stage-05-result.json'
$ctxRunIds=@($j1.run_id,$j3.run_id,$j4.run_id,$j5.run_id)
$ctxShas=@($j1.extract_sha,$j3.extract_sha,$j4.extract_sha,$j5.extract_sha)
$ctxWorks=@($j1.target_dir_actual,$j3.target_work_dir,$j4.work_dir,$j5.work_dir_actual)
$ctxSameRunId=((($ctxRunIds|Where-Object{$_ -eq 'thru-run-01'}).Count) -eq 4)
$ctxSameSha=((($ctxShas|Where-Object{$_ -eq '2ad128e6001cb5b6b3390ec3ee4f2391da9f5d94'}).Count) -eq 4)
$ctxWorkMatch=((($ctxWorks|Where-Object{$_ -eq $r.tgt}).Count) -ge 3)
$parityOk=$ctxSameRunId -and $ctxSameSha -and $ctxWorkMatch
$lockClean=AssertLockClean $r.log 'positive'
$positiveOk=($r.exit -eq 0) -and ($s6 -eq 'RUNNER_READY') -and $runIdOk -and $shaOk -and $allFive -and $stubValuesOk -and $parityOk -and $lockClean
Res 1 'R3-positive-all-five-stages-runner-ready-exit0-context-parity-stub-values' $positiveOk ("exit="+$r.exit+" runner_ready="+$s6+" run_id="+$runIdOk+" sha="+$shaOk+" all_five_pass="+$allFive+" stub_dburl_value="+$dbUrlEvidenceOk+" stub_cwd_value="+$cwdEvidenceOk+" psql_dburl_value="+$psqlEvidenceOk+" parity="+$parityOk+" lock_clean="+$lockClean)
$posStageWord=if($allFive){'FIVE_PASS'}else{'MISSING'}
Say ("POSITIVE_EXIT="+$r.exit+" POSITIVE_ALL_STAGES="+$posStageWord+" POSITIVE_RUNNER_READY="+$s6+" POSITIVE_RUN_ID="+$runIdOk+" POSITIVE_SHA_MATCH="+$shaOk)
$parityWord=if($parityOk){'OK'}else{'BAD'}
Say ("CONTEXT_PARITY="+$parityWord+" run_ids=["+($ctxRunIds -join '|')+"] shas=["+($ctxShas -join '|')+"] works=["+($ctxWorks -join '|')+"]")
$cleanupWord=if($lockClean){"LOCK_DIR_REMOVED"}else{"LOCK_DIR_LEFT"}
Say ("CLEANUP="+$cleanupWord)
$positivePassOverall=$positiveOk

# ============ NEGATIVE T2: source absent -> stage-01 FAIL 11 'source absent', runner owner stop exit 14 (legacy code after in-process fix), overall not RUNNER_READY, stage-02 NO_JSON, cleanup ============
$workX=Join-Path $Td 'work-neg01'; $srcX=Join-Path $workX 'nope'; $logX=Join-Path $workX 'logs'; New-Item -ItemType Directory -Force -Path $logX|Out-Null
$env:PATH=$stub+';'+$env:PATH; $env:FAKE_WORKDIR=''; $env:FAKE_BUN_MODE=''; $env:FAKE_PG=''
$argsX=@('-SourceDir',$srcX,'-TargetDir',(Join-Path $workX 'targetX'),'-LogRoot',$logX,'-OwnerRunId','neg-01','-ExpectedSha','2ad128e6001cb5b6b3390ec3ee4f2391da9f5d94','-PGDataRoot',(Join-Path $workX 'pgdata'),'-PGPort','5437','-DBName','vitauto_proto_neg01','-BunExe',$tap,'-PGHome',$stub,'-WorkDir',$workX,'-RunId','neg-run-01')
Push-Location $workX; & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $pipe 'run-10.19-pipeline.ps1') @argsX 2>&1 | Out-Null; $eX=$LASTEXITCODE; Pop-Location
$stX1=JSt (Join-Path $logX 'stage-01') 'stage-01-result.json'
$pX=Join-Path $logX 'pipeline-result.json'; $ovX='NO_JSON'; if(Test-Path -LiteralPath $pX){ try{ $ovX=(Get-Content -LiteralPath $pX -Raw|ConvertFrom-Json).overall_status }catch{} }
$detailX1=DetailOf (Join-Path $logX 'stage-01') 'stage-01-result.json'
$lockX=AssertLockClean $logX 'negative-T2'
Res 2 'R3-negative-stage01-source-absent-exit14-reason' ($eX -eq 14 -and $stX1 -eq 'FAIL' -and $detailX1 -match 'source absent' -and $ovX -ne 'RUNNER_READY' -and $lockX) ("exit="+$eX+" stage01="+$stX1+" detail="+$detailX1+" overall="+$ovX+" lock="+$lockX)

# ============ NEGATIVE T3: install fail persists through RunPipe (INT-12 no reset), stage-02 FAIL 21 'install exit=', stage-03 not launched ============
$env:FAKE_BUN_MODE='installfail'
$r2=RunPipe 'neg-install' @()
$st22=JSt (Join-Path $r2.log 'stage-02') 'stage-02-result.json'; $st23=JSt (Join-Path $r2.log 'stage-03') 'stage-03-result.json'
$p2=Join-Path $r2.log 'pipeline-result.json'; $ov2='NO_JSON'; if(Test-Path -LiteralPath $p2){ try{ $ov2=(Get-Content -LiteralPath $p2 -Raw|ConvertFrom-Json).overall_status }catch{} }
$detail22=DetailOf (Join-Path $r2.log 'stage-02') 'stage-02-result.json'
$lock2=AssertLockClean $r2.log 'negative-T3'
Res 3 'R3-negative-stage02-install-fail-stop-notready' ($r2.exit -eq 21 -and $st22 -eq 'FAIL' -and $detail22 -match 'install exit=' -and $st23 -eq 'NO_JSON' -and $ov2 -ne 'RUNNER_READY' -and $lock2) ("exit="+$r2.exit+" 02="+$st22+" detail="+$detail22+" 03="+$st23+" overall="+$ov2+" lock="+$lock2)
$env:FAKE_BUN_MODE=''

# ============ NEGATIVE T4: pg down preflight -> stage-03 FAIL 38 'server not answering', stage-04 not launched, runner exit 44 ============
$env:FAKE_PG='down'
$r3=RunPipe 'neg-pg' @('-SkipServerStart')
$st33=JSt (Join-Path $r3.log 'stage-03') 'stage-03-result.json'; $st34=JSt (Join-Path $r3.log 'stage-04') 'stage-04-result.json'
$p3=Join-Path $r3.log 'pipeline-result.json'; $ov3='NO_JSON'; if(Test-Path -LiteralPath $p3){ try{ $ov3=(Get-Content -LiteralPath $p3 -Raw|ConvertFrom-Json).overall_status }catch{} }
$detail33=DetailOf (Join-Path $r3.log 'stage-03') 'stage-03-result.json'
$lock3=AssertLockClean $r3.log 'negative-T4'
Res 4 'R3-negative-stage03-pg-down-refuse-dependent-not-pass' ($r3.exit -eq 44 -and $st33 -eq 'FAIL' -and $detail33 -match 'server not answering' -and $st34 -eq 'NO_JSON' -and $ov3 -ne 'RUNNER_READY' -and $lock3) ("exit="+$r3.exit+" 03="+$st33+" detail="+$detail33+" 04="+$st34+" overall="+$ov3+" lock="+$lock3)
$env:FAKE_PG=''

# ============ NEGATIVE T5: owner acceptance + fake -> stage-05 refuses 91 'fake mode forbidden in owner acceptance', stage-04 keeps its own result, overall not RUNNER_READY, cleanup ============
$env:FAKE_BUN_MODE='stub'
$r4=RunPipe 'neg-fake-owner' @('-SkipServerStart','-SkipE2E')
$st44=JSt (Join-Path $r4.log 'stage-04') 'stage-04-result.json'; $st45=JSt (Join-Path $r4.log 'stage-05') 'stage-05-result.json'
$p4=Join-Path $r4.log 'pipeline-result.json'; $ov4='NO_JSON'; if(Test-Path -LiteralPath $p4){ try{ $ov4=(Get-Content -LiteralPath $p4 -Raw|ConvertFrom-Json).overall_status }catch{} }
$detail45=DetailOf (Join-Path $r4.log 'stage-05') 'stage-05-result.json'
$lock4=AssertLockClean $r4.log 'negative-T5'
Res 5 'R3-negative-stage05-fake-forbidden-in-owner-acceptance' ($r4.exit -eq 85 -and $st45 -eq 'FAIL' -and $detail45 -match 'fake mode forbidden' -and $ov4 -ne 'RUNNER_READY' -and $lock4) ("exit="+$r4.exit+" 04="+$st44+" 05="+$st45+" detail="+$detail45+" overall="+$ov4+" lock="+$lock4)
$env:FAKE_BUN_MODE=''

# ============ NEGATIVE T6: regression fail in sandbox (fake allowed in sandbox) -> stage-05 FAIL 63 'gates nonzero', gate FAIL, runner exit 85, cleanup ============
$env:FAKE_BUN_MODE='testsfail'
$r5=RunPipe 'neg-regression' @('-SandboxMode','-SkipServerStart','-SkipE2E')
$st55=JSt (Join-Path $r5.log 'stage-05') 'stage-05-result.json'
$p5=Join-Path $r5.log 'pipeline-result.json'; $ov5='NO_JSON'; if(Test-Path -LiteralPath $p5){ try{ $ov5=(Get-Content -LiteralPath $p5 -Raw|ConvertFrom-Json).overall_status }catch{} }
$detail55=DetailOf (Join-Path $r5.log 'stage-05') 'stage-05-result.json'
$lock5=AssertLockClean $r5.log 'negative-T6'
Res 6 'R3-negative-stage05-regression-fail-not-ready' ($r5.exit -eq 85 -and $st55 -eq 'FAIL' -and $detail55 -match 'gates nonzero' -and $ov5 -ne 'RUNNER_READY' -and $lock5) ("exit="+$r5.exit+" 05="+$st55+" detail="+$detail55+" overall="+$ov5+" lock="+$lock5)
$env:FAKE_BUN_MODE=''

# ============ NEGATIVE T7: gate input must not be pipeline-result.json (output-only) -> exit 82 refusal reason ============
$gdir=Join-Path $Td 'gate-output-only'; New-Item -ItemType Directory -Force -Path $gdir | Out-Null
$ec6a=& powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $pipe 'stage-06-final-gate.ps1') -RunDir $gdir -RunId 'thru-run-01' -ExpectedSha '2ad128e6001cb5b6b3390ec3ee4f2391da9f5d94' -RequiredStages 'stage-01-result.json','stage-02-result.json','stage-03-result.json','stage-04-result.json','stage-05-result.json','pipeline-result.json' 2>&1 | Out-Null
$eg6a=$LASTEXITCODE; $j6a=$null; if(Test-Path -LiteralPath (Join-Path $gdir 'pipeline-result.json')){ try{ $j6a=Get-Content -LiteralPath (Join-Path $gdir 'pipeline-result.json') -Raw|ConvertFrom-Json }catch{} }
$refusalA=if($j6a){$j6a.refusal_reason}else{''}
Res 7 'R3-negative-gate-pipeline-result-output-only-82' ($eg6a -eq 82 -and $refusalA -match 'output') ("exit="+$eg6a+" refusal="+$refusalA)

# ============ NEGATIVE T8: gate reads from actual nested catalogs; missing nested stage-03 -> exit 84 concrete reason ============
$tmp8=Join-Path $Td 'gate-missing-nested'; New-Item -ItemType Directory -Force -Path $tmp8 | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $tmp8 'stage-01') | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $tmp8 'stage-02') | Out-Null
Set-Content -LiteralPath (Join-Path $tmp8 'stage-01\stage-01-result.json') -Value '{"stage":"01","status":"PASS","exit_code":0,"run_id":"thru-run-01","extract_sha":"2ad128e6001cb5b6b3390ec3ee4f2391da9f5d94","target_dir_actual":"x"}' -Encoding utf8
Set-Content -LiteralPath (Join-Path $tmp8 'stage-02\stage-02-result.json') -Value '{"stage":"02","status":"PASS","exit_code":0,"run_id":"thru-run-01","extract_sha":"2ad128e6001cb5b6b3390ec3ee4f2391da9f5d94","target_dir_actual":"x"}' -Encoding utf8
$ec8=& powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $pipe 'stage-06-final-gate.ps1') -RunDir $tmp8 -RunId 'thru-run-01' -ExpectedSha '2ad128e6001cb5b6b3390ec3ee4f2391da9f5d94' -RequiredStages 'stage-01-result.json','stage-02-result.json','stage-03-result.json' 2>&1 | Out-Null
$eg8=$LASTEXITCODE; $j8=$null; if(Test-Path -LiteralPath (Join-Path $tmp8 'pipeline-result.json')){ try{ $j8=Get-Content -LiteralPath (Join-Path $tmp8 'pipeline-result.json') -Raw|ConvertFrom-Json }catch{} }
$refusal8=if($j8){$j8.refusal_reason}else{''}
Res 8 'R3-negative-gate-missing-nested-stage-json-84' ($eg8 -eq 84 -and $refusal8 -match 'missing') ("exit="+$eg8+" refusal="+$refusal8)

# ============ NEGATIVE T9: stale run_id refused 85, expected_sha immutable (not overwritten by stage-03 json) ============
$tmp9=Join-Path $Td 'gate-stale-run-id'; New-Item -ItemType Directory -Force -Path $tmp9 | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $tmp9 'stage-01') | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $tmp9 'stage-02') | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $tmp9 'stage-03') | Out-Null
Set-Content -LiteralPath (Join-Path $tmp9 'stage-01\stage-01-result.json') -Value '{"stage":"01","run_id":"stale-old-run","status":"PASS","exit_code":0,"extract_sha":"2ad128e6001cb5b6b3390ec3ee4f2391da9f5d94","target_dir_actual":"x"}' -Encoding utf8
Set-Content -LiteralPath (Join-Path $tmp9 'stage-02\stage-02-result.json') -Value '{"stage":"02","run_id":"stale-old-run","status":"PASS","exit_code":0,"extract_sha":"2ad128e6001cb5b6b3390ec3ee4f2391da9f5d94","target_dir_actual":"x"}' -Encoding utf8
Set-Content -LiteralPath (Join-Path $tmp9 'stage-03\stage-03-result.json') -Value '{"stage":"03","run_id":"selftest-fresh-16","status":"PASS","exit_code":0,"actual_port":5437,"extract_sha":"2ad128e6001cb5b6b3390ec3ee4f2391da9f5d94","db_name":"vitauto_proto_thru","preflight_proven":true,"unit_after_seed":true}' -Encoding utf8
$ec9=& powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $pipe 'stage-06-final-gate.ps1') -RunDir $tmp9 -RunId 'thru-run-01' -ExpectedSha '2ad128e6001cb5b6b3390ec3ee4f2391da9f5d94' -RequiredStages 'stage-01-result.json','stage-02-result.json','stage-03-result.json' 2>&1 | Out-Null
$eg9=$LASTEXITCODE; $j9=$null; if(Test-Path -LiteralPath (Join-Path $tmp9 'pipeline-result.json')){ try{ $j9=Get-Content -LiteralPath (Join-Path $tmp9 'pipeline-result.json') -Raw|ConvertFrom-Json }catch{} }
$ov9=if($j9){$j9.overall_status}else{'NO_JSON'}; $refusal9=if($j9){$j9.refusal_reason}else{''}
Res 9 'R3-negative-gate-stale-run-id-immutable-sha-refused' ($eg9 -ne 0 -and $ov9 -ne 'RUNNER_READY' -and $refusal9 -match 'stale run_id' -and $j9.expected_sha -eq '2ad128e6001cb5b6b3390ec3ee4f2391da9f5d94') ("exit="+$eg9+" overall="+$ov9+" refusal="+$refusal9+" expected_sha="+$j9.expected_sha)

# ============ NEGATIVE T10: direct stage-05 owner acceptance with fake indicators refuses 91 (proves stage reached + reason) ============
$env:FAKE_BUN_MODE='stub'
$ecF=& powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $pipe 'stage-05-acceptance.ps1') -WorkDir $r.tgt -LogDir (Join-Path $Td 't-owner-fake') -BunExe $tap -RunId 'thru-run-01' -ExtractSha '2ad128e6001cb5b6b3390ec3ee4f2391da9f5d94' 2>&1 | Out-Null
$ecF=$LASTEXITCODE; $stF=JSt (Join-Path $Td 't-owner-fake') 'stage-05-result.json'
$detailF=DetailOf (Join-Path $Td 't-owner-fake') 'stage-05-result.json'
Res 10 'R3-negative-stage05-owner-fake-refused-91' ($ecF -eq 91 -and $stF -eq 'FAIL' -and $detailF -match 'fake mode forbidden') ("exit="+$ecF+" status="+$stF+" detail="+$detailF)
$env:FAKE_BUN_MODE=''

$fc=(@($cases|Where-Object{-not $_.pass})).Count; $pc=(@($cases|Where-Object{$_.pass})).Count
$cases|ConvertTo-Json -Depth 3|Set-Content -LiteralPath (Join-Path $Td 'through-test-results.json') -Encoding utf8
Add-Content -LiteralPath $log -Value ("THROUGH_CASES_DONE="+$cases.Count+" PASS="+$pc+" FAIL="+$fc) -Encoding ascii
$overallWord=if($fc -eq 0){"PASS"}else{"FAIL"}
$posPassWord=if($positivePassOverall){"1/1"}else{"0/1"}
$negPassWord=$pc+"/"+$cases.Count
Say ("PIPELINE_THROUGH_TEST_OVERALL="+$overallWord)
Write-Output ("POSITIVE_PASS="+$posPassWord)
Write-Output ("NEGATIVE_PASS="+$negPassWord)
$parityWord2=if($parityOk){"PASS"}else{"FAIL"}
Write-Output ("CONTEXT_PARITY="+$parityWord2)
$cleanupWord2=if($lockClean){"PASS"}else{"FAIL"}
Write-Output ("CLEANUP="+$cleanupWord2)
$integrationWord=if($positivePassOverall -and $fc -eq 0){"PASS"}else{"FAIL"}
Write-Output ("PIPELINE_INTEGRATION_STATUS="+$integrationWord)
$nowSha=git -C $root rev-parse HEAD 2>&1|Select-Object -First 1
Write-Output ("NEW_SHA="+$nowSha)
if($fc -ne 0){ exit 1 }
exit 0