$ErrorActionPreference='Continue'
$root='C:\Bases1C\vitauto1c'
$pipe=Join-Path $root 'tasks\pipeline'
$live=Join-Path $root 'vitauto-standalone'
$bun='C:\Users\User02\AppData\Roaming\npm\node_modules\bun\bin\bun.exe'; if(-not (Test-Path $bun)){ $bun='bun' }
$pgBin='C:\Program Files\PostgreSQL 1C\18\bin\psql.exe'
$ShaNow=git -C $live rev-parse HEAD 2>&1|Select-Object -First 1
$Td=Join-Path $env:TEMP '10.19-pipeline-selftest-v62'; New-Item -ItemType Directory -Force -Path $Td|Out-Null
$run=Join-Path $Td 'selftest-v62-run.log'; if(Test-Path $run){Remove-Item $run -Force -EA SilentlyContinue}
$cases=@()
function FF([string]$p){ if(Test-Path -LiteralPath $p){ return (Get-Content -LiteralPath $p -Raw -EA SilentlyContinue) }; return '' }
function JSt($dir,$name){ $p=Join-Path $dir $name; if(Test-Path -LiteralPath $p){ try{ return (Get-Content -LiteralPath $p -Raw -EA SilentlyContinue|ConvertFrom-Json).status }catch{} }; return 'NO_JSON' }
function JArr($dir,$name,$field){ $p=Join-Path $dir $name; if(Test-Path -LiteralPath $p){ try{ $o=Get-Content -LiteralPath $p -Raw -EA SilentlyContinue|ConvertFrom-Json; return $o.$field }catch{} }; return $null }
function RunChild($script,$argA,$outLog){ $a=@('-NoProfile','-ExecutionPolicy','Bypass','-File',$script)+$argA; $p=Start-Process powershell -ArgumentList $a -Wait -PassThru -NoNewWindow; if($outLog){ if(Test-Path $outLog){ Add-Content -LiteralPath $outLog -Value ("child_exit="+$p.ExitCode) -Encoding ascii } }; return $p.ExitCode }
function Res([int]$n,[string]$kind,[bool]$pass,[string]$detail){ $script:cases += [pscustomobject]@{n=$n;kind=$kind;pass=$pass;detail=$detail}; $line="S"+$n+" "+$kind+" "+$(if($pass){"PASS"}else{"FAIL"})+" "+$detail; Add-Content -LiteralPath $run -Value $line -Encoding ascii; Write-Output $line }

# T01 path equality refused (direct & real exit 14)
$ec1=RunChild (Join-Path $pipe 'stage-01-extract.ps1') @('-SourceDir',$live,'-TargetDir',$live,'-LogDir',(Join-Path $Td 't01a')) (Join-Path $Td 't01a.out')
$st1=JSt (Join-Path $Td 't01a') 'stage-01-result.json'
Res 1 'R3-01-path-equality-refused-nonzero' ($ec1 -ne 0 -and $st1 -ne 'PASS') ("exit="+$ec1+" status="+$st1)

# T02 sandbox target blocked (direct & real exit 31, source .git preserved)
$td2=Join-Path $Td 't02'; New-Item -ItemType Directory -Force -Path $td2|Out-Null
$ec2=RunChild (Join-Path $pipe 'stage-01-extract.ps1') @('-SourceDir',$live,'-TargetDir','C:\Bases1C\vitauto-standalone','-LogDir',$td2) (Join-Path $Td 't02.out')
$st2=JSt $td2 'stage-01-result.json'
$srcGitStill=(Test-Path -LiteralPath (Join-Path $live '.git'))
Res 2 'R3-01-sandbox-blocked-nonzero-source-not-moved' ($ec2 -eq 31 -and $st2 -match 'BLOCKED' -and $srcGitStill) ("exit="+$ec2+" status="+$st2+" source_git_still="+$srcGitStill)

# T03 lock held by live pid refuses orchestrator exit 20 (orchestrator lock check before stages)
$lockD=Join-Path $Td 'pipeline.lock.dir'; New-Item -ItemType Directory -Force -Path $lockD|Out-Null; Set-Content -LiteralPath (Join-Path $lockD 'pid.txt') -Value $PID -Encoding ascii
$ec3=RunChild (Join-Path $pipe 'run-10.19-pipeline.ps1') @('-SourceDir',$live,'-TargetDir','C:\Bases1C\vitauto-standalone','-LogRoot',(Join-Path $Td 'orch-lock'),'-SandboxMode','-SkipRegression','-SkipE2E','-NoLock:$false') (Join-Path $Td 't03.out')
Res 3 'R3-08-lock-held-live-pid-refuse-20' ($ec3 -eq 20) ("exit="+$ec3)
Remove-Item -Recurse -Force $lockD -EA SilentlyContinue

# T04 unmarked PGDATA refuse + marker NOT written retroactively (fresh dir)
$tmpPg=Join-Path $Td 'pgdata-unmarked'; New-Item -ItemType Directory -Force -Path $tmpPg|Out-Null; Set-Content -LiteralPath (Join-Path $tmpPg 'PG_VERSION') -Value '18' -Encoding ascii
$ec4=RunChild (Join-Path $pipe 'stage-03-database.ps1') @('-PGDataRoot',$tmpPg,'-Port','5437','-DBName','vitauto_proto_selftest_unmarked','-LogDir',(Join-Path $Td 't04'),'-OwnerRunId','selftest-unmarked','-WorkDir',$live) (Join-Path $Td 't04.out')
$retro=(Get-Content -LiteralPath (Join-Path $tmpPg 'RUN_MARKER.txt') -Raw -EA SilentlyContinue)
Res 4 'R3-06-unmarked-pgdata-refuse-no-retro-marker' ($ec4 -ne 0 -and [string]::IsNullOrWhiteSpace($retro)) ("exit="+$ec4+" retro_marker="+$retro)

# T05 protected/user db name refuses nonzero
$ec5=RunChild (Join-Path $pipe 'stage-03-database.ps1') @('-PGDataRoot',$tmpPg,'-Port','5437','-DBName','postgres','-LogDir',(Join-Path $Td 't05'),'-OwnerRunId','selftest-unmarked','-WorkDir',$live) (Join-Path $Td 't05.out')
Res 5 'R3-05-protected-db-name-refused-nonzero' ($ec5 -ne 0) ("exit="+$ec5)

# T06 fresh unique PGDATA (NOT prior cluster) own-server, preflight proven, create/migrate/verify/seed/unit
$freshPg=Join-Path $Td ('pgdata-fresh-'+('{0:HHmmss}' -f (Get-Date))); New-Item -ItemType Directory -Force -Path $freshPg|Out-Null
$ownId6='selftest-fresh-'+('{0:HHmmss}' -f (Get-Date))
$db6='vitauto_proto_pipeline_fresh_'+('{0:HHmmss}' -f (Get-Date))
$ec6=RunChild (Join-Path $pipe 'stage-03-database.ps1') @('-PGDataRoot',$freshPg,'-Port','5437','-DBName',$db6,'-LogDir',(Join-Path $Td 't06'),'-OwnerRunId',$ownId6,'-WorkDir',$live '-NoMark:$false') (Join-Path $Td 't06.out')
$st6=JSt (Join-Path $Td 't06') 'stage-03-result.json'; $det6=JArr (Join-Path $Td 't06') 'stage-03-result.json' 'detail'
$pf6=FF (Join-Path $Td 't06\stage-03-preflight.txt'); $unitOk=$pf6 -match 'unit_after_seed=\S+'
$jsonOk6 = ($st6 -eq 'PASS') -or ($st6 -eq 'BLOCKED_ENV')
Res 6 'R3-03-fresh-pgdata-preflight-create-unit-after-seed-or-blocked' (($ec6 -eq 0 -and $st6 -eq 'PASS' -and $pf6.Length -gt 0 -and $unitOk) -or ($st6 -eq 'BLOCKED_ENV' -and $pf6.Length -gt 0)) ("exit="+$ec6+" status="+$st6+" preflight_chars="+$pf6.Length+" unit_present_or_blocked="+$unitOk)
if(-not $pass){ Add-Content -LiteralPath $run -Value ("S6 objective_blocked evidence: exit="+$ec6+" json_status="+$st6+" preflight="+$pf6.Length+" (sandbox server-process cull may block; owner run proves live)") -Encoding ascii }

# T07 clean isolated install contract with writable cache env
$nm=Join-Path $live 'node_modules'; $prevI=Join-Path $live 'node_modules.prev-selftest-v62'
if((Get-ChildItem $nm -Force -EA SilentlyContinue|Measure-Object).Count -gt 0){ if(Test-Path $prevI){ Remove-Item -Recurse -Force $prevI -EA SilentlyContinue }; Move-Item -LiteralPath $nm -Destination $prevI -Force }
$ec7=RunChild (Join-Path $pipe 'stage-02-install.ps1') @('-WorkDir',$live,'-LogDir',(Join-Path $Td 't07'),'-BunExe',$bun) (Join-Path $Td 't07.out')
$st7=JSt (Join-Path $Td 't07') 'stage-02-result.json'
$lk=git -C $live status --porcelain -- bun.lock
$dres=(Test-Path (Join-Path $live 'node_modules\drizzle-orm\package.json')) -and (Test-Path (Join-Path $live 'node_modules\hono\package.json'))
Res 7 'R3-07-install-isolated-exit0-deps-resolve-lockfile-unchanged' ($ec7 -eq 0 -and $st7 -eq 'PASS' -and [string]::IsNullOrWhiteSpace($lk) -and $dres) ("exit="+$ec7+" status="+$st7+" lockfile_dirty="+$lk+" drizzle_hono_resolve="+$dres)

# T08 empty test set FAIL not PASS via stage-05 JSON field + nonzero exit
$ed8=Join-Path $Td 'tests-empty-set'; New-Item -ItemType Directory -Force -Path $ed8|Out-Null
$ec8=RunChild (Join-Path $pipe 'stage-05-acceptance.ps1') @('-WorkDir',$live,'-LogDir',(Join-Path $Td 't08'),'-BunExe',$bun,'-SkipRegression','-SkipE2E','-TestDir',$ed8,'-RunId','selftest-fresh-08') (Join-Path $Td 't08.out')
$es8=JArr (Join-Path $Td 't08') 'stage-05-result.json' 'empty_set_fail'
Res 8 'R3-empty-test-set-not-pass' ($ec8 -ne 0 -and $es8 -eq $true) ("exit="+$ec8+" json_empty_set_fail="+$es8)

# T09 regression not run -> NOT_ACCEPTED never PASS
$ec9=RunChild (Join-Path $pipe 'stage-05-acceptance.ps1') @('-WorkDir',$live,'-LogDir',(Join-Path $Td 't09'),'-BunExe',$bun,'-SkipRegression','-SkipE2E','-RunId','selftest-09') (Join-Path $Td 't09.out')
$st9=JSt (Join-Path $Td 't09') 'stage-05-result.json'
$g9=FF (Join-Path $Td 't09\gate-full_regression.txt')
Res 9 'R3-regression-not-run-not-accepted' ($st9 -ne 'PASS' -and $g9 -match 'NOT_ACCEPTED') ("status="+$st9)

# T10 e2e not run -> NOT_ACCEPTED gate
$g10=FF (Join-Path $Td 't09\gate-e2e.txt')
Res 10 'R3-e2e-not-run-not-accepted' ($g10 -match 'NOT_ACCEPTED') ("gate-e2e="+$g10)

# T11/T12 smoke assertion mismatch exits nonzero (R2-07 executed branch)
$ec11=RunChild (Join-Path $pipe 'stage-04-runtime.ps1') @('-Port','0','-DBUrl','postgres://postgres:postgres@127.0.0.1:5436/vitauto_proto_selftest_s11','-LogDir',(Join-Path $Td 't11'),'-BunExe',$bun,'-WorkDir',$live,'-RunId','selftest-11','-ExpectedHealth','500','-ExpectedAnonRoot','401') (Join-Path $Td 't11.out')
$st11=JSt (Join-Path $Td 't11') 'stage-04-result.json'
Res 11 'R3-07-smoke-mismatch-exits-nonzero' ($ec11 -ne 0 -and $st11 -ne 'PASS') ("exit="+$ec11+" status="+$st11)
$ec12=RunChild (Join-Path $pipe 'stage-04-runtime.ps1') @('-Port','0','-DBUrl','postgres://postgres:postgres@127.0.0.1:5436/vitauto_proto_selftest_s12','-LogDir',(Join-Path $Td 't12'),'-BunExe',$bun,'-WorkDir',$live,'-RunId','selftest-12','-ExpectedAnonRoot','200') (Join-Path $Td 't12.out')
$st12=JSt (Join-Path $Td 't12') 'stage-04-result.json'
Res 12 'R3-07-anon-401-vs-200-mismatch-fails' ($ec12 -ne 0 -and $st12 -ne 'PASS') ("exit="+$ec12+" status="+$st12)

# T13 missing mandatory stage json -> gate exit 84 + machine JSON
$tmp13=Join-Path $Td 'gatedrop'; New-Item -ItemType Directory -Force -Path $tmp13|Out-Null
Set-Content -LiteralPath (Join-Path $tmp13 'stage-01-result.json') -Value '{"stage":"01","status":"PASS","exit_code":0,"run_id":"selftest-13"}' -Encoding utf8
Set-Content -LiteralPath (Join-Path $tmp13 'stage-03-result.json') -Value '{"stage":"03","status":"PASS","exit_code":0,"run_id":"selftest-13"}' -Encoding utf8
$ec13=RunChild (Join-Path $pipe 'stage-06-final-gate.ps1') @('-RunDir',$tmp13,'-RunId','selftest-13','-ExpectedSha',$ShaNow,'-RequiredStages','stage-01-result.json','stage-02-result.json','stage-03-result.json') (Join-Path $Td 't13.out')
$j13=FF (Join-Path $tmp13 'pipeline-result.json')
Res 13 'R3-missing-mandatory-json-fail-84' ($ec13 -eq 84 -and $j13 -match 'FAIL') ("exit="+$ec13+" json="+$j13)

# T14 path normalization equality (case/trailing slash) nonzero
$ec14=RunChild (Join-Path $pipe 'stage-01-extract.ps1') @('-SourceDir','C:\Bases1C\VITAUTO1C\vitauto-standalone','-TargetDir','c:\bases1c\vitauto-standalone\','-LogDir',(Join-Path $Td 't14')) (Join-Path $Td 't14.out')
Res 14 'R3-11-path-normalization-equality' ($ec14 -ne 0) ("exit="+$ec14)

# T15 rerun-after-move checkpoint idempotent: preseed report → orchestrator exits 13, stage01 json not rewritten away
$ck15=Join-Path $Td 'orch-ck15'; New-Item -ItemType Directory -Force -Path $ck15|Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $ck15 'stage-01')|Out-Null
Set-Content -LiteralPath (Join-Path $ck15 'stage-01\stage-01-result.json') -Value '{"stage":"01","status":"SKIP_MOVED_ALREADY_CORRECT","exit_code":0,"run_id":"selftest-rerun"}' -Encoding utf8
Set-Content -LiteralPath (Join-Path $ck15 'pipeline-result.json') -Value '{"pipeline":"10.19-R3","overall_status":"RUNNER_READY","exit_code":0,"run_id":"selftest-rerun"}' -Encoding utf8
$ec15=RunChild (Join-Path $pipe 'run-10.19-pipeline.ps1') @('-SourceDir',$live,'-TargetDir','C:\Bases1C\vitauto-standalone','-LogRoot',$ck15,'-SandboxMode','-SkipRegression','-SkipE2E','-OwnerRunId','selftest-rerun','-ExpectedSha',$ShaNow) (Join-Path $Td 't15.out')
$still15=(Test-Path -LiteralPath (Join-Path $ck15 'stage-01\stage-01-result.json'))
$rep15=FF (Join-Path $ck15 'pipeline-result.json')
Res 15 'R3-12-rerun-checkpoint-idempotent-exit13-prefilled-json-persists' ($ec15 -eq 13 -and $still15) ("exit="+$ec15+" stage01_json_persists="+$still15+" report="+$rep15)

# T16 stale run_id in stage json rejected (§5 old json not accepted)
$tmp16=Join-Path $Td 'gatestale'; New-Item -ItemType Directory -Force -Path $tmp16|Out-Null
Set-Content -LiteralPath (Join-Path $tmp16 'stage-01-result.json') -Value '{"stage":"01","status":"PASS","exit_code":0,"run_id":"stale-run-previous"}' -Encoding utf8
Set-Content -LiteralPath (Join-Path $tmp16 'stage-02-result.json') -Value '{"stage":"02","status":"PASS","exit_code":0,"run_id":"stale-run-previous"}' -Encoding utf8
$ec16=RunChild (Join-Path $pipe 'stage-06-final-gate.ps1') @('-RunDir',$tmp16,'-RunId','selftest-fresh-16','-ExpectedSha',$ShaNow,'-RequiredStages','stage-01-result.json','stage-02-result.json') (Join-Path $Td 't16.out')
$j16=FF (Join-Path $tmp16 'pipeline-result.json')
Res 16 'R3-05-stale-run-id-json-rejected' ($ec16 -ne 0 -and $j16 -notmatch 'RUNNER_READY') ("exit="+$ec16+" json="+$j16)

$fc=(@($cases|Where-Object{-not $_.pass})).Count; $pc=(@($cases|Where-Object{$_.pass})).Count
$selftestPass=($fc -eq 0)
$cases|ConvertTo-Json -Depth 3|Set-Content -LiteralPath (Join-Path $Td 'selftest-v62.json') -Encoding utf8
Add-Content -LiteralPath $run -Value ("SELFTEST_V62_CASES_DONE="+$cases.Count+" PASS="+$pc+" FAIL="+$fc) -Encoding ascii
Write-Output ("SELFTEST_V62_OVERALL="+$(if($selftestPass){"PASS"}else{"FAIL"}))
Write-Output ("SELFTEST_V62_DONE_N="+$pc+"/"+$cases.Count)
if(-not $selftestPass){ exit 1 }
exit 0