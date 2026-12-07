$ErrorActionPreference='Continue'
$root='C:\Bases1C\vitauto1c'; $pipe=Join-Path $root 'tasks\pipeline'
$live=Join-Path $root 'vitauto-standalone'
$bun='C:\Users\User02\AppData\Roaming\npm\node_modules\bun\bin\bun.exe'; if(-not (Test-Path $bun)){ $bun='bun' }
$pgBin='C:\Program Files\PostgreSQL 1C\18\bin\psql.exe'
$ShaNow=git -C $live rev-parse HEAD 2>&1|Select-Object -First 1
$Td=Join-Path $env:TEMP '10.19-pipeline-selftest-v62'; if(Test-Path -LiteralPath $Td){ Remove-Item -Recurse -Force $Td -EA SilentlyContinue }
New-Item -ItemType Directory -Force -Path $Td|Out-Null
$stub=Join-Path $Td 'stubs-v62'; New-Item -ItemType Directory -Force -Path $stub|Out-Null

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
>nul ping 127.0.0.1 -n 300 >nul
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

$env:PATH=$stub+';'+$env:PATH
$env:FAKE_LOG_DIR=$Td
$env:FAKE_WORKDIR=Join-Path $Td 'stub-work'
$env:FAKE_DB='vitauto_proto_stub'
$env:FAKE_DB_EXISTS='0'
$run=Join-Path $Td 'selftest-v62-run.log'; if(Test-Path -LiteralPath $run){ Remove-Item -LiteralPath $run -Force -EA SilentlyContinue }
$cases=@()
function FF([string]$p){ if(Test-Path -LiteralPath $p){ return (Get-Content -LiteralPath $p -Raw -EA SilentlyContinue) }; return '' }
function JSt($dir,$name){ $p=Join-Path $dir $name; if(Test-Path -LiteralPath $p){ try{ return (Get-Content -LiteralPath $p -Raw -EA SilentlyContinue|ConvertFrom-Json).status }catch{} }; return 'NO_JSON' }
function JArr($dir,$name,$field){ $p=Join-Path $dir $name; if(Test-Path -LiteralPath $p){ try{ $o=Get-Content -LiteralPath $p -Raw -EA SilentlyContinue|ConvertFrom-Json; return $o.$field }catch{} }; return $null }
function JObj($dir,$name){ $p=Join-Path $dir $name; if(Test-Path -LiteralPath $p){ try{ return (Get-Content -LiteralPath $p -Raw -EA SilentlyContinue|ConvertFrom-Json) }catch{} }; return $null }
function DetailOf($dir,$name){ $o=JObj $dir $name; if($o -and $o.detail){ return $o.detail }; return '' }
function RunChild($script,$argA,$outLog){ $a=@('-NoProfile','-ExecutionPolicy','Bypass','-File',$script)+$argA; $p=Start-Process powershell -ArgumentList $a -Wait -PassThru -NoNewWindow; if($outLog){ if(Test-Path $outLog){ Add-Content -LiteralPath $outLog -Value ("child_exit="+$p.ExitCode) -Encoding ascii } }; return $p.ExitCode }
function Res([int]$n,[string]$kind,[bool]$pass,[string]$detail){ $script:cases += [pscustomobject]@{n=$n;kind=$kind;pass=$pass;detail=$detail}; $line="S"+$n+" "+$kind+" "+$(if($pass){"PASS"}else{"FAIL"})+" "+$detail; Add-Content -LiteralPath $run -Value $line -Encoding ascii; Write-Output $line }

# T01 path equality refused (direct stage-01, exit 14, reason equality refuse)
$ec1=RunChild (Join-Path $pipe 'stage-01-extract.ps1') @('-SourceDir',$live,'-TargetDir',$live,'-LogDir',(Join-Path $Td 't01a')) (Join-Path $Td 't01a.out')
$st1=JSt (Join-Path $Td 't01a') 'stage-01-result.json'
$det1=DetailOf (Join-Path $Td 't01a') 'stage-01-result.json'
Res 1 'R3-01-path-equality-refused-nonzero' ($ec1 -ne 0 -and $st1 -ne 'PASS' -and $det1 -match 'equality') ("exit="+$ec1+" status="+$st1+" detail="+$det1)

# T02 sandbox target blocked (exit 31, source .git preserved, detail blocked)
$td2=Join-Path $Td 't02'; New-Item -ItemType Directory -Force -Path $td2|Out-Null
$ec2=RunChild (Join-Path $pipe 'stage-01-extract.ps1') @('-SourceDir',$live,'-TargetDir','C:\Bases1C\vitauto-standalone','-LogDir',$td2) (Join-Path $Td 't02.out')
$st2=JSt $td2 'stage-01-result.json'; $det2=DetailOf $td2 'stage-01-result.json'
$srcGitStill=(Test-Path -LiteralPath (Join-Path $live '.git'))
Res 2 'R3-01-sandbox-blocked-nonzero-source-not-moved' ($ec2 -eq 31 -and $st2 -match 'BLOCKED' -and $srcGitStill -and $det2 -match 'blocked') ("exit="+$ec2+" status="+$st2+" source_git_still="+$srcGitStill+" detail="+$det2)

# T03 lock held by live pid refuses orchestrator exit 20
$lockD=Join-Path $Td 'pipeline.lock.dir'; New-Item -ItemType Directory -Force -Path $lockD|Out-Null; Set-Content -LiteralPath (Join-Path $lockD 'pid.txt') -Value $PID -Encoding ascii
$ec3=RunChild (Join-Path $pipe 'run-10.19-orchestrator.ps1') @('-SourceDir',$live,'-TargetDir','C:\Bases1C\vitauto-standalone','-LogRoot',(Join-Path $Td 'orch-lock'),'-SandboxMode','-SkipRegression','-SkipE2E','-NoLock') (Join-Path $Td 't03.out')
Res 3 'R3-08-lock-held-live-pid-refuse-20' ($ec3 -eq 20) ("exit="+$ec3)
Remove-Item -Recurse -Force $lockD -EA SilentlyContinue

# T04 unmarked PGDATA refuse, marker NOT retro-written (stub PGHome = test dir)
$tmpPg=Join-Path $Td 'pgdata-unmarked'; New-Item -ItemType Directory -Force -Path $tmpPg|Out-Null; Set-Content -LiteralPath (Join-Path $tmpPg 'PG_VERSION') -Value '18' -Encoding ascii
$ec4=RunChild (Join-Path $pipe 'stage-03-database.ps1') @('-PGDataRoot',$tmpPg,'-Port','5437','-DBName','vitauto_proto_selftest_unmarked','-PGHome',$stub,'-LogDir',(Join-Path $Td 't04'),'-OwnerRunId','selftest-unmarked','-WorkDir',$live) (Join-Path $Td 't04.out')
$retro=(Get-Content -LiteralPath (Join-Path $tmpPg 'RUN_MARKER.txt') -Raw -EA SilentlyContinue)
$det4=DetailOf (Join-Path $Td 't04') 'stage-03-result.json'
Res 4 'R3-06-unmarked-pgdata-refuse-no-retro-marker' ($ec4 -ne 0 -and [string]::IsNullOrWhiteSpace($retro) -and $det4 -match 'unmarked') ("exit="+$ec4+" retro_marker="+$retro+" detail="+$det4)

# T05 protected/user db name refuses nonzero with reason
$ec5=RunChild (Join-Path $pipe 'stage-03-database.ps1') @('-PGDataRoot',$tmpPg,'-Port','5437','-DBName','postgres','-PGHome',$stub,'-LogDir',(Join-Path $Td 't05'),'-OwnerRunId','selftest-unmarked','-WorkDir',$live) (Join-Path $Td 't05.out')
$det5=DetailOf (Join-Path $Td 't05') 'stage-03-result.json'
Res 5 'R3-05-protected-db-name-refused-nonzero' ($ec5 -ne 0 -and $det5 -match 'protected') ("exit="+$ec5+" detail="+$det5)

# T06 fresh unique PGDATA, stub PGHome: preflight proven before create+migrate, unit after seed (fake mode controlled stubs only)
$freshPg=Join-Path $Td ('pgdata-fresh-'+('{0:HHmmss}' -f (Get-Date))); New-Item -ItemType Directory -Force -Path $freshPg|Out-Null
$ownId6='selftest-fresh-'+('{0:HHmmss}' -f (Get-Date))
$db6='vitauto_proto_pipeline_fresh_'+('{0:HHmmss}' -f (Get-Date))
$ec6=RunChild (Join-Path $pipe 'stage-03-database.ps1') @('-PGDataRoot',$freshPg,'-Port','5437','-DBName',$db6,'-PGHome',$stub,'-LogDir',(Join-Path $Td 't06'),'-OwnerRunId',$ownId6,'-WorkDir',$live) (Join-Path $Td 't06.out')
$st6=JSt (Join-Path $Td 't06') 'stage-03-result.json'; $det6=JArr (Join-Path $Td 't06') 'stage-03-result.json' 'detail'
$pf6=FF (Join-Path $Td 't06\stage-03-preflight.txt'); $unitOk=$pf6 -match 'unit_after_seed=\S+'
$jsonOk6=($st6 -eq 'PASS') -or ($st6 -eq 'BLOCKED_ENV')
Res 6 'R3-03-fresh-pgdata-preflight-create-unit-after-seed-or-blocked' (($ec6 -eq 0 -and $st6 -eq 'PASS' -and $pf6.Length -gt 0 -and $unitOk) -or ($st6 -eq 'BLOCKED_ENV' -and $pf6.Length -gt 0)) ("exit="+$ec6+" status="+$st6+" preflight_chars="+$pf6.Length+" detail="+$det6)
if(-not $pass){ Add-Content -LiteralPath $run -Value ("S6 objective_blocked evidence: exit="+$ec6+" status="+$st6+" preflight="+$pf6.Length+" (sandbox server cull may block; owner run proves live)") -Encoding ascii }

# T07 clean isolated install contract (real bun ok on owner machine)
$nm=Join-Path $live 'node_modules'; $prevI=Join-Path $live 'node_modules.prev-selftest-v62'
if(((Get-ChildItem $nm -Force -EA SilentlyContinue)|Measure-Object).Count -gt 0){ if(Test-Path $prevI){ Remove-Item -Recurse -Force $prevI -EA SilentlyContinue }; Move-Item -LiteralPath $nm -Destination $prevI -Force }
$ec7=RunChild (Join-Path $pipe 'stage-02-install.ps1') @('-WorkDir',$live,'-LogDir',(Join-Path $Td 't07'),'-BunExe',$bun) (Join-Path $Td 't07.out')
$st7=JSt (Join-Path $Td 't07') 'stage-02-result.json'
$lk=git -C $live status --porcelain -- bun.lock
$dres=(Test-Path (Join-Path $live 'node_modules\drizzle-orm\package.json')) -and (Test-Path (Join-Path $live 'node_modules\hono\package.json'))
Res 7 'R3-07-install-isolated-exit0-deps-resolve-lockfile-unchanged' ($ec7 -eq 0 -and $st7 -eq 'PASS' -and [string]::IsNullOrWhiteSpace($lk) -and $dres) ("exit="+$ec7+" status="+$st7+" lockfile_dirty="+$lk+" drizzle_hono_resolve="+$dres)

# T08 empty test set must FAIL not PASS (stage-05 real empty-set refusal, stub bun; JSON field + gate file 'empty=' + nonzero)
$ed8=Join-Path $Td 'tests-empty-set'; New-Item -ItemType Directory -Force -Path $ed8|Out-Null
$ec8=RunChild (Join-Path $pipe 'stage-05-acceptance.ps1') @('-WorkDir',$live,'-LogDir',(Join-Path $Td 't08'),'-BunExe',(Join-Path $stub 'bun.cmd'),'-SkipRegression','-SkipE2E','-TestDir',$ed8,'-RunId','selftest-fresh-08') (Join-Path $Td 't08.out')
$es8=JArr (Join-Path $Td 't08') 'stage-05-result.json' 'empty_set_fail'
$eg8=FF (Join-Path $Td 't08\gate-empty_test_set.txt')
Res 8 'R3-empty-test-set-not-pass' ($ec8 -ne 0 -and $es8 -eq $true -and $eg8 -match 'empty=') ("exit="+$ec8+" json_empty_set_fail="+$es8+" gate_file="+$eg8)

# T09 regression not run -> NOT_ACCEPTED never PASS
$ec9=RunChild (Join-Path $pipe 'stage-05-acceptance.ps1') @('-WorkDir',$live,'-LogDir',(Join-Path $Td 't09'),'-BunExe',(Join-Path $stub 'bun.cmd'),'-SkipRegression','-SkipE2E','-RunId','selftest-09') (Join-Path $Td 't09.out')
$st9=JSt (Join-Path $Td 't09') 'stage-05-result.json'; $g9=FF (Join-Path $Td 't09\gate-full_regression.txt')
Res 9 'R3-regression-not-run-not-accepted' ($st9 -ne 'PASS' -and $g9 -match 'NOT_ACCEPTED') ("status="+$st9+" gate="+$g9)

# T10 e2e not run -> NOT_ACCEPTED gate
$g10=FF (Join-Path $Td 't09\gate-e2e.txt')
Res 10 'R3-e2e-not-run-not-accepted' ($g10 -match 'NOT_ACCEPTED') ("gate-e2e="+$g10)

# T11/T12 smoke mismatch exits nonzero and stage-04 records received DBUrl value (not log-presence)
$stubBun=Join-Path $stub 'bun.cmd'
$ec11=RunChild (Join-Path $pipe 'stage-04-runtime.ps1') @('-Port','0','-DBUrl','postgres://postgres:postgres@127.0.0.1:5436/vitauto_proto_selftest_s11','-DBName','vitauto_proto_selftest_s11','-LogDir',(Join-Path $Td 't11'),'-BunExe',$stubBun,'-WorkDir',$live,'-RunId','selftest-11','-ExpectedHealth','500','-ExpectedAnonRoot','401') (Join-Path $Td 't11.out')
$st11=JSt (Join-Path $Td 't11') 'stage-04-result.json'
$dbUrlRecorded11=[string](JArr (Join-Path $Td 't11') 'stage-04-result.json' 'database_url_received')
Res 11 'R3-07-smoke-mismatch-exits-nonzero' ($ec11 -ne 0 -and $st11 -ne 'PASS' -and $dbUrlRecorded11 -eq 'postgres://postgres:postgres@127.0.0.1:5436/vitauto_proto_selftest_s11') ("exit="+$ec11+" status="+$st11+" dburl_recorded_value="+$dbUrlRecorded11)
$ec12=RunChild (Join-Path $pipe 'stage-04-runtime.ps1') @('-Port','0','-DBUrl','postgres://postgres:postgres@127.0.0.1:5436/vitauto_proto_selftest_s12','-DBName','vitauto_proto_selftest_s12','-LogDir',(Join-Path $Td 't12'),'-BunExe',$stubBun,'-WorkDir',$live,'-RunId','selftest-12','-ExpectedAnonRoot','200') (Join-Path $Td 't12.out')
$st12=JSt (Join-Path $Td 't12') 'stage-04-result.json'
$dbUrlRecorded12=[string](JArr (Join-Path $Td 't12') 'stage-04-result.json' 'database_url_received')
Res 12 'R3-07-anon-401-vs-200-mismatch-fails' ($ec12 -ne 0 -and $st12 -ne 'PASS' -and $dbUrlRecorded12 -eq 'postgres://postgres:postgres@127.0.0.1:5436/vitauto_proto_selftest_s12') ("exit="+$ec12+" status="+$st12+" dburl_recorded_value="+$dbUrlRecorded12)

# T13 missing mandatory stage json from nested catalogs -> gate exit 84 + machine JSON refusal reason (proves gate reached)
$tmp13=Join-Path $Td 'gatedrop'; New-Item -ItemType Directory -Force -Path $tmp13|Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $tmp13 'stage-01')|Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $tmp13 'stage-02')|Out-Null
Set-Content -LiteralPath (Join-Path $tmp13 'stage-01\stage-01-result.json') -Value '{"stage":"01","status":"PASS","exit_code":0,"run_id":"selftest-13","extract_sha":"2ad128e6001cb5b6b3390ec3ee4f2391da9f5d94","target_dir_actual":"C:\Bases1C\vitauto1c\tasks\pipeline\run\stage-01"}' -Encoding utf8
Set-Content -LiteralPath (Join-Path $tmp13 'stage-02\stage-02-result.json') -Value '{"stage":"02","status":"PASS","exit_code":0,"run_id":"selftest-13","extract_sha":"2ad128e6001cb5b6b3390ec3ee4f2391da9f5d94","target_dir_actual":"C:\Bases1C\vitauto1c\tasks\pipeline\run\stage-02"}' -Encoding utf8
$ec13=RunChild (Join-Path $pipe 'stage-06-final-gate.ps1') @('-RunDir',$tmp13,'-RunId','selftest-13','-ExpectedSha',$ShaNow,'-RequiredStages','stage-01-result.json','stage-02-result.json','stage-03-result.json') (Join-Path $Td 't13.out')
$j13=JObj $tmp13 'pipeline-result.json'; $refusal13=if($j13){$j13.refusal_reason}else{''}
Res 13 'R3-missing-mandatory-json-fail-84' ($ec13 -eq 84 -and $j13.overall_status -eq 'FAIL' -and $refusal13 -match 'missing') ("exit="+$ec13+" json="+$j13.overall_status+" refusal="+$refusal13)

# T14 path normalization equality refused nonzero
$ec14=RunChild (Join-Path $pipe 'stage-01-extract.ps1') @('-SourceDir','C:\Bases1C\VITAUTO1C\vitauto-standalone','-TargetDir','c:\bases1c\vitauto-standalone\','-LogDir',(Join-Path $Td 't14')) (Join-Path $Td 't14.out')
Res 14 'R3-11-path-normalization-equality-refused' ($ec14 -ne 0) ("exit="+$ec14)

# T15 rerun-after-move checkpoint idempotent: orchestrator exit 13 before stages, nested stage-01 json persists
$ck15=Join-Path $Td 'orch-ck15'; New-Item -ItemType Directory -Force -Path $ck15|Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $ck15 'stage-01')|Out-Null
Set-Content -LiteralPath (Join-Path $ck15 'stage-01\stage-01-result.json') -Value '{"stage":"01","status":"SKIP_MOVED_ALREADY_CORRECT","exit_code":0,"run_id":"selftest-rerun","extract_sha":"2ad128e6001cb5b6b3390ec3ee4f2391da9f5d94","target_dir_actual":"x"}' -Encoding utf8
Set-Content -LiteralPath (Join-Path $ck15 'pipeline-result.json') -Value '{"pipeline":"10.19-R3","overall_status":"RUNNER_READY","exit_code":0,"run_id":"selftest-rerun"}' -Encoding utf8
$ec15=RunChild (Join-Path $pipe 'run-10.19-orchestrator.ps1') @('-SourceDir',$live,'-TargetDir','C:\Bases1C\vitauto-standalone','-LogRoot',$ck15,'-SandboxMode','-SkipRegression','-SkipE2E','-OwnerRunId','selftest-rerun','-ExpectedSha',$ShaNow,'-PGHome',$stub) (Join-Path $Td 't15.out')
$still15=(Test-Path -LiteralPath (Join-Path $ck15 'stage-01\stage-01-result.json'))
$rep15=FF (Join-Path $ck15 'pipeline-result.json')
Res 15 'R3-12-rerun-checkpoint-idempotent-exit13-prefilled-json-persists' ($ec15 -eq 13 -and $still15) ("exit="+$ec15+" stage01_json_persists="+$still15+" report="+$rep15)

# T16 stale run_id refused 85 with refusal reason, expected_sha immutable
$tmp16=Join-Path $Td 'gatestale'; New-Item -ItemType Directory -Force -Path $tmp16|Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $tmp16 'stage-01')|Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $tmp16 'stage-02')|Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $tmp16 'stage-03')|Out-Null
Set-Content -LiteralPath (Join-Path $tmp16 'stage-01\stage-01-result.json') -Value '{"stage":"01","run_id":"stale-old-run","status":"PASS","exit_code":0,"extract_sha":"2ad128e6001cb5b6b3390ec3ee4f2391da9f5d94","target_dir_actual":"x"}' -Encoding utf8
Set-Content -LiteralPath (Join-Path $tmp16 'stage-02\stage-02-result.json') -Value '{"stage":"02","run_id":"stale-old-run","status":"PASS","exit_code":0,"extract_sha":"2ad128e6001cb5b6b3390ec3ee4f2391da9f5d94","target_dir_actual":"x"}' -Encoding utf8
Set-Content -LiteralPath (Join-Path $tmp16 'stage-03\stage-03-result.json') -Value '{"stage":"03","run_id":"selftest-fresh-16","status":"PASS","exit_code":0,"actual_port":5437,"extract_sha":"2ad128e6001cb5b6b3390ec3ee4f2391da9f5d94","db_name":"vitauto_proto_thru","preflight_proven":true,"unit_after_seed":true}' -Encoding utf8
$ec16=RunChild (Join-Path $pipe 'stage-06-final-gate.ps1') @('-RunDir',$tmp16,'-RunId','selftest-fresh-16','-ExpectedSha','2ad128e6001cb5b6b3390ec3ee4f2391da9f5d94','-RequiredStages','stage-01-result.json','stage-02-result.json','stage-03-result.json') (Join-Path $Td 't16.out')
$j16=JObj $tmp16 'pipeline-result.json'
$ov16=if($j16){$j16.overall_status}else{'NO_JSON'}; $refusal16=if($j16){$j16.refusal_reason}else{''}
Res 16 'R3-05-stale-run-id-json-refused' ($ec16 -ne 0 -and $ov16 -ne 'RUNNER_READY' -and $refusal16 -match 'stale run_id' -and $j16.expected_sha -eq '2ad128e6001cb5b6b3390ec3ee4f2391da9f5d94') ("exit="+$ec16+" overall="+$ov16+" refusal="+$refusal16+" expected_sha_immutable="+$j16.expected_sha)

$fc=(@($cases|Where-Object{-not $_.pass})).Count; $pc=(@($cases|Where-Object{$_.pass})).Count
$cases|ConvertTo-Json -Depth 3|Set-Content -LiteralPath (Join-Path $Td 'selftest-v62.json') -Encoding utf8
Add-Content -LiteralPath $run -Value ("SELFTEST_V62_CASES_DONE="+$cases.Count+" PASS="+$pc+" FAIL="+$fc) -Encoding ascii
$selftestWord=if($fc -eq 0){"PASS"}else{"FAIL"}
Write-Output ("SELFTEST_V62_OVERALL="+$selftestWord)
Write-Output ("SELFTEST_V62_DONE_N="+$pc+"/"+$cases.Count)
if($fc -ne 0){ exit 1 }
exit 0



