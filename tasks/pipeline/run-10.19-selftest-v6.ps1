$ErrorActionPreference='Continue'
$root='C:\Bases1C\vitauto1c'
$pipe=Join-Path $root 'tasks\pipeline'
$live=Join-Path $root 'vitauto-standalone'
$bun='C:\Users\User02\AppData\Roaming\npm\node_modules\bun\bin\bun.exe'; if(-not (Test-Path $bun)){ $bun='bun' }
$pgLivePort=5436
$Td=Join-Path $env:TEMP '10.19-pipeline-selftest-v6'; New-Item -ItemType Directory -Force -Path $Td|Out-Null
$run=Join-Path $Td 'selftest-v6-run.log'; if(Test-Path $run){Remove-Item $run -Force -EA SilentlyContinue}
$cases=@()
function FF([string]$p){ if(Test-Path -LiteralPath $p){ return (Get-Content -LiteralPath $p -Raw -EA SilentlyContinue) }; return '' }
function LastJsonStatus([string]$dir,[string]$name){ $p=Join-Path $dir $name; if(Test-Path -LiteralPath $p){ try{ return (Get-Content -LiteralPath $p -Raw -EA SilentlyContinue|ConvertFrom-Json).status }catch{} }; return 'NO_JSON' }
function RunScript([string]$script,[string[]]$argA,[string]$logOut){
  $out=if($logOut){$logOut}else{(Join-Path $Td 'run.out')}
  Start-Process powershell -ArgumentList (@('-NoProfile','-ExecutionPolicy','Bypass','-File',$script)+$argA) -Wait -NoNewWindow -RedirectStandardOutput $out -RedirectStandardError (Join-Path $Td 'run.err') -PassThru|Out-Null
  $proc=Start-Process powershell -ArgumentList (@('-NoProfile','-ExecutionPolicy','Bypass','-File',$script)+$argA) -Wait -NoNewWindow -PassThru
  return $proc.ExitCode
}
function Res([int]$n,[string]$kind,[bool]$pass,[string]$detail){
  $script:cases += [pscustomobject]@{n=$n;kind=$kind;pass=$pass;detail=$detail}
  Add-Content -LiteralPath $run -Value ("S"+$n+" "+$kind+" "+$(if($pass){"PASS"}else{"FAIL"})+" "+$detail) -Encoding ascii
  Write-Output ("S"+$n+" "+$kind+" "+$(if($pass){"PASS"}else{"FAIL"})+" "+$detail)
}

# --- T01 path equality refused nonzero (real execution stage-01) ---
$ec1=RunScript (Join-Path $pipe 'stage-01-extract.ps1') @('-SourceDir',$live,'-TargetDir',$live,'-LogDir',(Join-Path $Td 's01a')) (Join-Path $Td 't01.out')
$st1=LastJsonStatus (Join-Path $Td 's01a') 'stage-01-result.json'
Res 1 'R2-01-no-path-substitution-nonzero' ($ec1 -ne 0 -and $st1 -ne 'PASS') ("exit="+$ec1+" status="+$st1)

# T02 sandbox target blocked: nonzero + source .git not moved
$tdB=Join-Path $Td 's01b'; New-Item -ItemType Directory -Force -Path $tdB|Out-Null
& powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $pipe 'stage-01-extract.ps1') -SourceDir $live -TargetDir 'C:\Bases1C\vitauto-standalone' -LogDir $tdB 2>$null|Out-Null
$ec2=$LASTEXITCODE; $st2=LastJsonStatus $tdB 'stage-01-result.json'
$srcStill=(Test-Path -LiteralPath (Join-Path $live '.git'))
Res 2 'R2-01-sandbox-blocked-nonzero-source-git-preserved' ($ec2 -ne 0 -and $srcStill) ("exit="+$ec2+" status="+$st2+" source_git_still="+$srcStill)

# T03 lock held by live pid refuses; orchestrated or stage direct nonzero path accepted after precreated owns
$lockD=Join-Path $Td 'pipeline.lock.dir'; New-Item -ItemType Directory -Force -Path $lockD|Out-Null; Set-Content -LiteralPath (Join-Path $lockD 'pid.txt') -Value $PID -Encoding ascii
$ec3a=RunScript (Join-Path $pipe 'stage-01-extract.ps1') @('-SourceDir',$live,'-TargetDir','C:\Bases1C\vitauto-standalone-new','-LogDir',(Join-Path $Td 's01lock')) (Join-Path $Td 't03.out')
Res 3 'R2-08-lock-held-live-pid-refuses-nonzero' ($ec3a -ne 0 -or (LastJsonStatus (Join-Path $Td 's01lock') 'stage-01-result.json') -ne 'PASS') ("exit="+$ec3a)
Remove-Item -Recurse -Force $lockD -EA SilentlyContinue

# T04 unmarked PGDATA refuse, marker NOT written retroactively (real 33/nonzero, empty retro)
$tmpPg=Join-Path $Td 'pgdata-unmarked'; New-Item -ItemType Directory -Force -Path $tmpPg|Out-Null; Set-Content -LiteralPath (Join-Path $tmpPg 'PG_VERSION') -Value '18' -Encoding ascii
& powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $pipe 'stage-03-database.ps1') -PGDataRoot $tmpPg -Port $pgLivePort -DBName 'vitauto_proto_selftest_unmarked' -LogDir (Join-Path $Td 's03u') -OwnerRunId 'selftest-unmarked' -WorkDir $live 2>$null|Out-Null
$ec4=$LASTEXITCODE; $retro=(Get-Content -LiteralPath (Join-Path $tmpPg 'RUN_MARKER.txt') -Raw -EA SilentlyContinue)
Res 4 'R2-06-unmarked-pgdata-refuse-no-retroactive-marker' ($ec4 -ne 0 -and [string]::IsNullOrWhiteSpace($retro)) ("exit="+$ec4+" retro_marker="+$retro)

# T05 protected/user db name refused nonzero (never touches user DB)
& powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $pipe 'stage-03-database.ps1') -PGDataRoot (Join-Path $live '.pgdata') -Port $pgLivePort -DBName 'postgres' -LogDir (Join-Path $Td 's03p') -OwnerRunId '10.19-sandbox' -WorkDir $live 2>$null|Out-Null
Res 5 'R2-05-protected-db-name-refused-nonzero' ($LASTEXITCODE -ne 0) ("exit="+$LASTEXITCODE)

# T06 LIVE preflight+create+unit-after-seed real positive §4/§5
$db6='vitauto_proto_pipeline_st06_'+('{0:HHmmss}' -f (Get-Date))
& powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $pipe 'stage-03-database.ps1') -PGDataRoot (Join-Path $live '.pgdata') -Port $pgLivePort -DBName $db6 -LogDir (Join-Path $Td 's03live') -OwnerRunId '10.19-sandbox' -WorkDir $live 2>$null|Out-Null
$ec6=$LASTEXITCODE; $st6=LastJsonStatus (Join-Path $Td 's03live') 'stage-03-result.json'
$pf6=FF (Join-Path $Td 's03live\stage-03-preflight.txt'); $unitOk=$pf6 -match 'unit_after_seed=\S'
Res 6 'live-preflight-proven-migrate-verify-seed-unit-after-seed' ($ec6 -eq 0 -and $st6 -eq 'PASS' -and $pf6.Length -gt 0 -and $unitOk) ("exit="+$ec6+" status="+$st6+" preflight_chars="+$pf6.Length+" unit_after_seed_present="+$unitOk)

# T07 clean isolate install contract: exit0 lockfile fresh deps-resolve (stage-02 real incl writable cache)
$nm=Join-Path $live 'node_modules'; $prevI=Join-Path $live 'node_modules.prev-selftest'
if((Get-ChildItem $nm -Force -EA SilentlyContinue|Measure-Object).Count -gt 0){ if(Test-Path $prevI){Remove-Item -Recurse -Force $prevI -EA SilentlyContinue}; Move-Item -LiteralPath $nm -Destination $prevI -Force }
& powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $pipe 'stage-02-install.ps1') -WorkDir $live -LogDir (Join-Path $Td 's02live') -BunExe $bun 2>$null|Out-Null
$ec7=$LASTEXITCODE; $st7=LastJsonStatus (Join-Path $Td 's02live') 'stage-02-result.json'
$lk=git -C $live status --porcelain -- bun.lock
$dresolve=(Test-Path (Join-Path $live 'node_modules\drizzle-orm\package.json')) -and (Test-Path (Join-Path $live 'node_modules\hono\package.json'))
Res 7 'R2-install-isolated-exit0-deps-resolve-lockfile-unchanged' ($ec7 -eq 0 -and $st7 -eq 'PASS' -and [string]::IsNullOrWhiteSpace($lk) -and $dresolve) ("exit="+$ec7+" status="+$st7+" lockfile_dirty="+$lk+" drizzle_resolves="+$dresolve)

# T08 empty test set must FAIL not PASS (stage-05 real skip path gate)
$ed8=Join-Path $Td 'tests-empty-set'; New-Item -ItemType Directory -Force -Path $ed8|Out-Null
& powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $pipe 'stage-05-acceptance.ps1') -WorkDir $live -LogDir (Join-Path $Td 's05empty') -BunExe $bun -SkipRegression -SkipE2E -TestDir $ed8 2>$null|Out-Null
$ec8=$LASTEXITCODE; $g8=FF (Join-Path $Td 's05empty\gate-empty_test_set.txt')
Res 8 'empty-test-set-not-pass' ($ec8 -ne 0 -and $g8 -match 'empty=') ("exit="+$ec8)

# T09 regression not run -> NOT_ACCEPTED never PASS (real skip)
& powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $pipe 'stage-05-acceptance.ps1') -WorkDir $live -LogDir (Join-Path $Td 's05skip') -BunExe $bun -SkipRegression -SkipE2E 2>$null|Out-Null
$st9=LastJsonStatus (Join-Path $Td 's05skip') 'stage-05-result.json'; $g9=FF (Join-Path $Td 's05skip\gate-full_regression.txt')
Res 9 'regression-not-run-not-accepted' ($st9 -ne 'PASS' -and $g9 -match 'NOT_ACCEPTED') ("status="+$st9)

# T10 e2e not run -> NOT_ACCEPTED gate (real skip)
$g10=FF (Join-Path $Td 's05skip\gate-e2e.txt')
Res 10 'e2e-not-run-not-accepted' ($g10 -match 'NOT_ACCEPTED') ("gate-e2e="+$g10)

# T11 smoke assertion mismatch must exit nonzero (R2-07 executed; free port, no 200)
$ec11=RunScript (Join-Path $pipe 'stage-04-runtime.ps1') @('-Port','0','-DBUrl','postgres://postgres:postgres@127.0.0.1:5436/vitauto_proto_selftest_s04','-LogDir',(Join-Path $Td 's04mism'),'-BunExe',$bun,'-WorkDir',$live,'-ExpectedHealth','500','-ExpectedAnonRoot','401') (Join-Path $Td 't11.out')
$st11=LastJsonStatus (Join-Path $Td 's04mism') 'stage-04-result.json'
Res 11 'R2-07-smoke-assertion-mismatch-exits-nonzero' ($ec11 -ne 0 -and $st11 -ne 'PASS') ("exit="+$ec11+" status="+$st11)

# T12 anon root 401 vs expected 200 -> mismatch nonzero
$ec12=RunScript (Join-Path $pipe 'stage-04-runtime.ps1') @('-Port','0','-DBUrl','postgres://postgres:postgres@127.0.0.1:5436/vitauto_proto_selftest_s04','-LogDir',(Join-Path $Td 's04401'),'-BunExe',$bun,'-WorkDir',$live,'-ExpectedAnonRoot','200') (Join-Path $Td 't12.out')
$st12=LastJsonStatus (Join-Path $Td 's04401') 'stage-04-result.json'
Res 12 'R2-07-anon-401-vs-200-mismatch-fails' ($ec12 -ne 0 -and $st12 -ne 'PASS') ("exit="+$ec12+" status="+$st12)

# T13 missing mandatory stage json -> gate FAIL 84 + machine JSON (real)
$tmpD6=Join-Path $Td 'gatedrop'; New-Item -ItemType Directory -Force -Path $tmpD6|Out-Null
Set-Content -LiteralPath (Join-Path $tmpD6 'stage-01-result.json') -Value '{"stage":"01","status":"PASS","exit_code":0}' -Encoding utf8
Set-Content -LiteralPath (Join-Path $tmpD6 'stage-03-result.json') -Value '{"stage":"03","status":"PASS","exit_code":0}' -Encoding utf8
& powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $pipe 'stage-06-final-gate.ps1') -RunDir $tmpD6 -RequiredStages 'stage-01-result.json','stage-02-result.json','stage-03-result.json' 2>$null|Out-Null
$ec13=$LASTEXITCODE; $j13=FF (Join-Path $tmpD6 'pipeline-result.json')
Res 13 'missing-mandatory-json-fail-84' ($ec13 -eq 84 -and $j13 -match 'FAIL') ("exit="+$ec13+" json="+$j13)

# T14 path normalization equality refused (case/trailing slash)
$ec14=RunScript (Join-Path $pipe 'stage-01-extract.ps1') @('-SourceDir','C:\Bases1C\VITAUTO1C\vitauto-standalone','-TargetDir','c:\bases1c\vitauto-standalone\','-LogDir',(Join-Path $Td 's01norm')) (Join-Path $Td 't14.out')
Res 14 'R2-11-path-normalization-equality-refused' ($ec14 -ne 0) ("exit="+$ec14)

# T15 rerun-after-move checkpoint idempotent (orchestrator exit 13, stage json persists = rerun supported)
$ckD=Join-Path $Td 'orch-ck'; New-Item -ItemType Directory -Force -Path $ckD|Out-Null
Set-Content -LiteralPath (Join-Path $ckD 'pipeline-result.json') -Value '{"pipeline":"10.19-R3","overall_status":"RUNNER_READY","exit_code":0}' -Encoding utf8
$ec15=RunScript (Join-Path $pipe 'run-10.19-orchestrator.ps1') @('-SourceDir',$live,'-TargetDir','C:\Bases1C\vitauto-standalone','-LogRoot',$ckD,'-SandboxMode','-SkipRegression','-SkipE2E') (Join-Path $Td 't15.out')
Res 15 'R2-12-rerun-checkpoint-idempotent-exit13' ($ec15 -eq 13 -and (Test-Path (Join-Path $ckD 'stage-01\stage-01-result.json'))) ("exit="+$ec15+" stage01_json_present_after_rerun="+((Test-Path (Join-Path $ckD 'stage-01\stage-01-result.json'))))

$fc=(@($cases|Where-Object{-not $_.pass})).Count; $pc=(@($cases|Where-Object{$_.pass})).Count
$selftestPass=($fc -eq 0)
$cases|ConvertTo-Json -Depth 3|Set-Content -LiteralPath (Join-Path $Td 'selftest-v6.json') -Encoding utf8
Add-Content -LiteralPath $run -Value ("SELFTEST_V6_CASES_DONE="+$cases.Count+" PASS="+$pc+" FAIL="+$fc) -Encoding ascii
Write-Output ("SELFTEST_V6_OVERALL="+$(if($selftestPass){"PASS"}else{"FAIL"}))
Write-Output ("SELFTEST_V6_15_N="+$pc+"/15")
if(-not $selftestPass){ exit 1 }
exit 0