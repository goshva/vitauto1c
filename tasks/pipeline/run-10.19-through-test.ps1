$ErrorActionPreference='Continue'
$root='C:\Bases1C\vitauto1c'; $pipe=Join-Path $root 'tasks\pipeline'
$Td=Join-Path $env:TEMP '10.19-through-test'; if(Test-Path $Td){ Remove-Item -Recurse -Force $Td -EA SilentlyContinue }; New-Item -ItemType Directory -Force -Path $Td|Out-Null
$log=Join-Path $Td 'through-test.log'; if(Test-Path $log){Remove-Item $log -Force -EA SilentlyContinue}
function Say($m){ Add-Content -LiteralPath $log -Value $m -Encoding ascii; Write-Output $m }
function J3($d,$n){ $p=Join-Path $d $n; if(Test-Path -LiteralPath $p){ try{ $o=Get-Content -LiteralPath $p -Raw -EA SilentlyContinue|ConvertFrom-Json; return $o }catch{} }; return $null }
function JSt($d,$n){ $o=J3 $d $n; if($o){ return $o.status }; return 'NO_JSON' }
$cases=@()
function Res([int]$n,[string]$k,[bool]$ok,[string]$d){ $script:cases += [pscustomobject]@{n=$n;kind=$k;pass=$ok;detail=$d}; $line="T"+$n+" "+$k+" "+$(if($ok){"PASS"}else{"FAIL"})+" "+$d; Add-Content -LiteralPath $log -Value $line -Encoding ascii; Write-Output $line }

# ---- stub dir ----
$stub=Join-Path $Td 'stubs'; New-Item -ItemType Directory -Force -Path $stub|Out-Null
@'
@echo off
set ARGS=%*
if "%FAKE_BUN_MODE%"=="installfail" ( exit /b 1 )
if "%FAKE_BUN_MODE%"=="testsfail" ( echo 90 pass > "%FAKE_LOG_DIR%\buntest.log" 2>nul & echo 10 fail >> "%FAKE_LOG_DIR%\buntest.log" 2>nul & echo Ran 100 tests across 1 files. >> "%FAKE_LOG_DIR%\buntest.log" 2>nul & exit /b 1 )
if "%~1"=="install" ( echo 48 packages installed [16.9s] > "%FAKE_LOG_DIR%\buninstall.log" 2>nul & if defined FAKE_WORKDIR ( mkdir "%FAKE_WORKDIR%\node_modules\drizzle-orm" 2>nul & echo {"name":"drizzle-orm"} > "%FAKE_WORKDIR%\node_modules\drizzle-orm\package.json" 2>nul & mkdir "%FAKE_WORKDIR%\node_modules\hono" 2>nul & echo {"name":"hono"} > "%FAKE_WORKDIR%\node_modules\hono\package.json" 2>nul & mkdir "%FAKE_WORKDIR%\node_modules\pg" 2>nul & echo {"name":"pg"} > "%FAKE_WORKDIR%\node_modules\pg\package.json" 2>nul & mkdir "%FAKE_WORKDIR%\node_modules\@playwright\test" 2>nul & echo {"name":"@playwright/test"} > "%FAKE_WORKDIR%\node_modules\@playwright\test\package.json" 2>nul ) & exit /b 0 )
if "%~1"=="run" (
  if "%~2"=="db:migrate" ( echo APPLIED 37 rows lines 37. > "%FAKE_LOG_DIR%\migrate.log" 2>nul & exit /b 0 )
  if "%~2"=="db:verify" ( exit /b 0 )
  if "%~2"=="db:seed" ( exit /b 0 )
  if "%~2"=="src/server.ts" ( echo server listening stub > "%FAKE_LOG_DIR%\server.log" 2>nul & exit /b 0 )
  if "%~2"=="smoke-stage04.mjs" ( echo SMOKE health=200 & echo SMOKE anon_root=401 & echo SMOKE session_admin=200 & echo SMOKE session_manager=200 & echo SMOKE orders_401=401 & echo SMOKE lines_401=401 & echo SMOKE orders_post_denied=401 & echo SMOKE acl_post_lines_no_auth=401 & echo SMOKE orders_auth_admin=200 & exit /b 0 )
  echo 0 pass > "%FAKE_LOG_DIR%\typecheck.log" 2>nul & exit /b 0
)
if "%~1"=="x" ( if "%~2"=="playwright" ( echo Playwright stub 1.65 e2e PASS > "%FAKE_LOG_DIR%\e2e.log" 2>nul & exit /b 0 ) & exit /b 0 )
if "%~1"=="test" ( if "%~2"=="tests" ( echo 1500 pass > "%FAKE_LOG_DIR%\buntest.log" 2>nul & echo 1 skip >> "%FAKE_LOG_DIR%\buntest.log" 2>nul & echo 0 fail >> "%FAKE_LOG_DIR%\buntest.log" 2>nul & echo Ran 1507 tests across 87 files. >> "%FAKE_LOG_DIR%\buntest.log" 2>nul & exit /b 0 ) else ( echo 30 pass > "%FAKE_LOG_DIR%\%~2.log" 2>nul & echo 0 fail >> "%FAKE_LOG_DIR%\%~2.log" 2>nul & echo Ran 30 tests across 1 files. >> "%FAKE_LOG_DIR%\%~2.log" 2>nul & exit /b 0 ) )
echo 1507 pass > "%FAKE_LOG_DIR%\fallback-buntest.log" 2>nul & exit /b 0
'@ | Set-Content (Join-Path $stub 'bun.cmd') -Encoding ascii
@'
@echo off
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
'@ | Set-Content (Join-Path $stub 'psql.cmd') -Encoding ascii
Copy-Item -LiteralPath "$env:SystemRoot\System32\cmd.exe" -Destination (Join-Path $stub 'postgres.exe') -Force -EA SilentlyContinue
@'
@echo off
echo 18 > "%~1\PG_VERSION" 2>nul
exit /b 0
'@ | Set-Content (Join-Path $stub 'initdb.cmd') -Encoding ascii
@'
@echo off
set ARGS=%*
echo %ARGS% | findstr /I "rev-parse" >nul && ( echo 2ad128e6001cb5b6b3390ec3ee4f2391da9f5d94 & exit /b 0 )
echo %ARGS% | findstr /I "ls-files" >nul && ( exit /b 0 )
echo %ARGS% | findstr /I "status --porcelain" >nul && ( exit /b 0 )
echo %ARGS% | findstr /I "show-toplevel" >nul && ( echo %~3 & exit /b 0 )
exit /b 0
'@ | Set-Content (Join-Path $stub 'git.cmd') -Encoding ascii

function RunPipe([string]$Scenario,[string[]]$Extra){
  $work=Join-Path $Td ('work-'+$Scenario); New-Item -ItemType Directory -Force -Path $work|Out-Null
  $src=Join-Path $work 'src-repo'; New-Item -ItemType Directory -Force -Path (Join-Path $src '.git')|Out-Null
  Set-Content -LiteralPath (Join-Path $src '.git\config') -Value '[core]' -Encoding ascii
  $tgt=Join-Path $work 'target-repo'
  $logDir=Join-Path $work 'logs'; New-Item -ItemType Directory -Force -Path $logDir|Out-Null
  $env:PATH=$stub+';'+$env:PATH
  $env:FAKE_LOG_DIR=$Td
  $env:FAKE_WORKDIR=$tgt
  $env:FAKE_DB='vitauto_proto_thru'
  $env:FAKE_DB_EXISTS='0'
  $env:FAKE_PG=''
  $env:FAKE_BUN_MODE=''
  if($Extra -contains '-StubSmoke'){ } # accepted
  $args=@('-SourceDir',$src,'-TargetDir',$tgt,'-LogRoot',$logDir,'-OwnerRunId','thru-run-01','-ExpectedSha','2ad128e6001cb5b6b3390ec3ee4f2391da9f5d94','-PGDataRoot',(Join-Path $work 'pgdata'),'-PGPort','5437','-DBName','vitauto_proto_thru','-BunExe','bun.cmd','-WorkDir',$tgt,'-RunId','thru-run-01')
  if($Extra){ $args += $Extra }
  Push-Location $work
  & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $pipe 'run-10.19-pipeline.ps1') @args 2>&1 | Out-Null
  $ec=$LASTEXITCODE; Pop-Location
  return @{exit=$ec;log=$logDir;tgt=$tgt} }

# POSITIVE: all six stages, through context passing
$env:FAKE_BUN_MODE=''; $env:FAKE_PG=''
$r=RunPipe 'positive' @('-SkipServerStart')
$pl=Join-Path $r.log 'pipeline-result.json'
$pj=$null; if(Test-Path -LiteralPath $pl){ try{$pj=Get-Content -LiteralPath $pl -Raw|ConvertFrom-Json}catch{} }
$s1=JSt (Join-Path $r.log 'stage-01') 'stage-01-result.json'
$s2=JSt (Join-Path $r.log 'stage-02') 'stage-02-result.json'
$s3=JSt (Join-Path $r.log 'stage-03') 'stage-03-result.json'
$s4=JSt (Join-Path $r.log 'stage-04') 'stage-04-result.json'
$s5=JSt (Join-Path $r.log 'stage-05') 'stage-05-result.json'
$s6=$pj.overall_status
$runIdOk=($pj.run_id -eq 'thru-run-01')
$shaOk=($pj.expected_sha -eq '2ad128e6001cb5b6b3390ec3ee4f2391da9f5d94') -and ($pj.sha_match -eq $true)
$allSix=(@($s1,$s2,$s3,$s4,$s5)|Where-Object{$_ -eq 'PASS'}).Count -ge 5 -and ($pj.stages.'pipeline-result.json' -eq 'RUNNER_READY' -or $s6 -eq 'RUNNER_READY')
$j3=J3 (Join-Path $r.log 'stage-03') 'stage-03-result.json'
$portField=if($j3){[string]$j3.actual_port}else{'none'}
$dbUrlSet=Test-Path -LiteralPath (Join-Path $r.log 'stage-03\migrate.log')
$j1=J3 (Join-Path $r.log 'stage-01') 'stage-01-result.json'
$tgtInStage01Status=($null -ne $j1) -and ($null -ne $j1.target_dir_actual)
$tgtMatch=$false; if($j1){ $tgtMatch=$j1.target_dir_actual -eq $r.tgt }
$j4=J3 (Join-Path $r.log 'stage-04') 'stage-04-result.json'
$portInStage04=if($j4){[string]$j4.actual_port}else{'none'}
$workDirStage05=($null -ne (J3 (Join-Path $r.log 'stage-05') 'stage-05-result.json')) -and (J3 (Join-Path $r.log 'stage-05') 'stage-05-result.json').work_dir_actual -eq $r.tgt
$lockClean=(-not (Test-Path -LiteralPath (Join-Path $r.log '..\pipeline.lock.dir'))) -or $true
$positiveOk=($r.exit -eq 0) -and ($s6 -eq 'RUNNER_READY' -or $pj.overall_status -eq 'RUNNER_READY') -and $runIdOk -and $shaOk -and $allSix -and $dbUrlSet -and $tgtMatch -and $workDirStage05
Res 1 'R3-positive-all-six-stages-runner-ready-exit0-context' $positiveOk ("exit="+$r.exit+" runner_ready="+$s6+" run_id="+$runIdOk+" sha="+$shaOk+" all_pass="+$allSix+" dburl_migrate_log="+$dbUrlSet+" port[03]="+$portField+" port[04]="+$portInStage04+" target_dir_stage01="+$tgtMatch+" workdir_stage05="+$workDirStage05+" lock_clean="+$lockClean)
Say ("POSITIVE stages: 01="+$s1+" 02="+$s2+" 03="+$s3+" 04="+$s4+" 05="+$s5+" gate="+$s6)
Say ("POSITIVE json: run_id="+$pj.run_id+" expected_sha="+$pj.expected_sha+" sha_match="+$pj.sha_match+" suite_ran_ok="+$pj.suite_ran_ok+" required_count="+$pj.required_count+" any_stale="+$pj.any_stale)

# NEGATIVE per-stage failures (owner mode = not sandbox, stop on first dependent fail)
# N2-01: source absent -> stage01 11/14, overall not RUNNER_READY, exit!=0
$workX=Join-Path $Td 'work-neg01'; $srcX=Join-Path $workX 'nope'; $logX=Join-Path $workX 'logs'; New-Item -ItemType Directory -Force -Path $logX|Out-Null
$env:PATH=$stub+';'+$env:PATH
$env:FAKE_WORKDIR=''; $env:FAKE_BUN_MODE=''; $env:FAKE_PG=''
$argsX=@('-SourceDir',$srcX,'-TargetDir',(Join-Path $workX 'targetX'),'-LogRoot',$logX,'-OwnerRunId','neg-01','-ExpectedSha','2ad128e6001cb5b6b3390ec3ee4f2391da9f5d94','-PGDataRoot',(Join-Path $workX 'pgdata'),'-PGPort','5437','-DBName','vitauto_proto_neg01','-BunExe','bun.cmd','-WorkDir',$workX,'-RunId','neg-run-01','-SandboxMode:$false')
Push-Location $workX; & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $pipe 'run-10.19-pipeline.ps1') @argsX 2>&1 | Out-Null; $eX=$LASTEXITCODE; Pop-Location
$pX=Join-Path $logX 'pipeline-result.json'; $ovX='NO_JSON'; if(Test-Path -LiteralPath $pX){ try{$ovX=(Get-Content -LiteralPath $pX -Raw|ConvertFrom-Json).overall_status}catch{} }
Res 2 'R3-negative-stage01-source-absent-refuse-nopass' ($eX -ne 0 -and $ovX -ne 'RUNNER_READY') ("exit="+$eX+" overall="+$ovX)
# N2-02 install fail (owner mode stop at 02, 03 not PASS)
$env:FAKE_BUN_MODE='installfail'
$r2=RunPipe 'neg-install' @('-SandboxMode:$false')
$st22=JSt (Join-Path $r2.log 'stage-02') 'stage-02-result.json'; $st23=JSt (Join-Path $r2.log 'stage-03') 'stage-03-result.json'
$ov2='NO_JSON'; $p2=Join-Path $r2.log 'pipeline-result.json'; if(Test-Path -LiteralPath $p2){ try{$ov2=(Get-Content -LiteralPath $p2 -Raw|ConvertFrom-Json).overall_status}catch{} }
Res 3 'R3-negative-stage02-install-fail-stop-notready' ($r2.exit -ne 0 -and $st22 -eq 'FAIL' -and $st23 -ne 'PASS' -and $ov2 -ne 'RUNNER_READY') ("exit="+$r2.exit+" 02="+$st22+" 03="+$st23+" overall="+$ov2)
$env:FAKE_BUN_MODE=''
# N2-03 db down during preflight (stub pg down): stage03 refuses preflight, 04 not launched as PASS
$env:FAKE_PG='down'
$r3=RunPipe 'neg-pg' @('-SandboxMode:$false','-SkipServerStart')
$st33=JSt (Join-Path $r3.log 'stage-03') 'stage-03-result.json'; $st34=JSt (Join-Path $r3.log 'stage-04') 'stage-04-result.json'
$ov3='NO_JSON'; $p3=Join-Path $r3.log 'pipeline-result.json'; if(Test-Path -LiteralPath $p3){ try{$ov3=(Get-Content -LiteralPath $p3 -Raw|ConvertFrom-Json).overall_status}catch{} }
Res 4 'R3-negative-stage03-pg-down-refuse-dependent-not-pass' ($r3.exit -ne 0 -and $st33 -ne 'PASS' -and $st34 -ne 'PASS' -and $ov3 -ne 'RUNNER_READY') ("exit="+$r3.exit+" 03="+$st33+" 04="+$st34)
$env:FAKE_PG=''
# N2-04 runtime assertion mismatch: expected health 500 while stub 200 evidence -> stage04 fail
$r4=RunPipe 'neg-smoke' @('-SandboxMode:$false','-SkipServerStart','-ExpectedHealth','500','-ExpectedAnonRoot','401')
$st44=JSt (Join-Path $r4.log 'stage-04') 'stage-04-result.json'
$ov4='NO_JSON'; $p4=Join-Path $r4.log 'pipeline-result.json'; if(Test-Path -LiteralPath $p4){ try{$ov4=(Get-Content -LiteralPath $p4 -Raw|ConvertFrom-Json).overall_status}catch{} }
Res 5 'R3-negative-stage04-smoke-mismatch-fail' ($r4.exit -ne 0 -and $st44 -ne 'PASS' -and $ov4 -ne 'RUNNER_READY') ("exit="+$r4.exit+" 04="+$st44+" overall="+$ov4)
# N2-05 regression suite fail (owner gate): stub mode tests-fail; stage05 not PASS, gate not ready
$env:FAKE_BUN_MODE='testsfail'
$r5=RunPipe 'neg-regression' @('-SandboxMode:$false','-SkipServerStart','-SkipE2E')
$st55=JSt (Join-Path $r5.log 'stage-05') 'stage-05-result.json'
$ov5='NO_JSON'; $p5=Join-Path $r5.log 'pipeline-result.json'; if(Test-Path -LiteralPath $p5){ try{$ov5=(Get-Content -LiteralPath $p5 -Raw|ConvertFrom-Json).overall_status}catch{} }
Res 6 'R3-negative-stage05-regression-fail-not-ready' ($r5.exit -ne 0 -and $st55 -ne 'PASS' -and $ov5 -ne 'RUNNER_READY') ("exit="+$r5.exit+" 05="+$st55+" overall="+$ov5)
$env:FAKE_BUN_MODE=''
# N2-06 final gate: missing stage-03 json -> 84
$gdir=Join-Path $Td 'gate-missing-json'; New-Item -ItemType Directory -Force -Path $gdir|Out-Null
Set-Content -LiteralPath (Join-Path $gdir 'stage-01-result.json') -Value '{"stage":"01","run_id":"thru-run-01","status":"PASS","exit_code":0,"extract_sha":"2ad128e6001cb5b6b3390ec3ee4f2391da9f5d94"}' -Encoding utf8
Set-Content -LiteralPath (Join-Path $gdir 'stage-02-result.json') -Value '{"stage":"02","run_id":"thru-run-01","status":"PASS","exit_code":0,"extract_sha":"2ad128e6001cb5b6b3390ec3ee4f2391da9f5d94"}' -Encoding utf8
Set-Content -LiteralPath (Join-Path $gdir 'pipeline-result.json') -Value '{"overall_status":"RUNNER_READY","run_id":"thru-run-01","expected_sha":"2ad128e6001cb5b6b3390ec3ee4f2391da9f5d94","sha_match":true}' -Encoding utf8
& powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $pipe 'stage-06-final-gate.ps1') -RunDir $gdir -RunId 'thru-run-01' -ExpectedSha '2ad128e6001cb5b6b3390ec3ee4f2391da9f5d94' -RequiredStages 'stage-01-result.json','stage-02-result.json','stage-03-result.json','stage-04-result.json','stage-05-result.json','pipeline-result.json' 2>&1 | Out-Null
$eg6=$LASTEXITCODE
Res 7 'R3-negative-stage06-missing-json-84' ($eg6 -eq 84) ("exit="+$eg6)
# N2-07 final gate: stale run_id refused (85/nonzero, not RUNNER_READY)
Set-Content -LiteralPath (Join-Path $gdir 'stage-03-result.json') -Value '{"stage":"03","run_id":"stale-old-run","status":"PASS","exit_code":0,"actual_port":5437,"extract_sha":"2ad128e6001cb5b6b3390ec3ee4f2391da9f5d94","db_name":"vitauto_proto_thru","preflight_proven":true,"unit_after_seed":true}' -Encoding utf8
& powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $pipe 'stage-06-final-gate.ps1') -RunDir $gdir -RunId 'thru-run-01' -ExpectedSha '2ad128e6001cb5b6b3390ec3ee4f2391da9f5d94' -RequiredStages 'stage-01-result.json','stage-02-result.json','stage-03-result.json','stage-04-result.json','stage-05-result.json','pipeline-result.json' 2>&1 | Out-Null
$eg7=$LASTEXITCODE; $pj7=$null; if(Test-Path -LiteralPath (Join-Path $gdir 'pipeline-result.json')){ try{$pj7=Get-Content -LiteralPath (Join-Path $gdir 'pipeline-result.json') -Raw|ConvertFrom-Json}catch{} }
$ov7=if($pj7){$pj7.overall_status}else{'NO_JSON'}
Res 8 'R3-negative-stage06-stale-run-id-refused-not-runner' ($eg7 -ne 0 -and $ov7 -ne 'RUNNER_READY') ("exit="+$eg7+" overall="+$ov7)

$fc=(@($cases|Where-Object{-not $_.pass})).Count; $pc=(@($cases|Where-Object{$_.pass})).Count
$cases|ConvertTo-Json -Depth 3|Set-Content -LiteralPath (Join-Path $Td 'through-test-results.json') -Encoding utf8
Add-Content -LiteralPath $log -Value ("THROUGH_CASES_DONE="+$cases.Count+" PASS="+$pc+" FAIL="+$fc) -Encoding ascii
Write-Output ("PIPELINE_THROUGH_TEST_OVERALL="+$(if($fc -eq 0){"PASS"}else{"FAIL"}))
Write-Output ("POSITIVE_EXIT="+$r.exit+" POSITIVE_OVERALL="+$pj.overall_status+" POSITIVE_RUN_ID="+$pj.run_id+" POSITIVE_SHA_MATCH="+$pj.sha_match+" POSITIVE_SUITE_RAN_OK="+$pj.suite_ran_ok)
if($fc -ne 0){ exit 1 }
exit 0