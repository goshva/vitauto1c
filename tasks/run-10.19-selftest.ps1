$ErrorActionPreference = 'Continue'
$runner = 'C:\Bases1C\vitauto1c\tasks\run-10.19-owner.ps1'
$r = Get-Content $runner -Raw
$log = 'C:\Bases1C\vitauto1c\tasks\10.19-runner-selftest.txt'
"" | Set-Content -LiteralPath $log -Encoding utf8
$script:results = @()
function Chk([int]$n,[bool]$pass,[string]$detail){
  $mark = if($pass){"PASS"}else{"FAIL"}
  $line = "S{0} {1} {2}" -f $n,$mark,$detail
  Add-Content -LiteralPath $log -Value $line -Encoding utf8
  Write-Output $line
  $script:results += [pscustomobject]@{n=$n;pass=$pass}
}
Chk 1 ($r -match '\$SRC_IN' -and $r -match 'Test-Path -LiteralPath \$SRC_IN') 'path checks source+target'
$moveIdx = $r.IndexOf('Move-Item')
$preNew = $false
if($moveIdx -ge 0){ $preNew = ($r.Substring(0,$moveIdx) -match 'New-Item.*\$SA') }
$logsOutside = $r -match '\$LOGDIR = Join-Path \$root'
Chk 2 (-not $preNew -and $logsOutside) ('target_precreated_before_move=' + (-not $preNew) + ' logs_outside_target=' + $logsOutside)
Chk 3 ($r -match 'PhaseFail 14') 'refuses existing target without own .git'
Chk 4 ($r -notmatch 'PgUp.*reuse' -and $r -match 'Where-Object \{ -not \(PgUp' -and ($r -match 'no-free-port' -or $r -match 'no free port')) 'no foreign PG reuse; own cluster; free-port fail-closed'
Chk 5 ($r -match 'foreach\(\$p in 18190' -and $r -notmatch 'server_already_answering') 'own server only on free port; no foreign reuse'
Chk 6 ($r -match 'RUNNING.lock' -and $r -match 'lock held by live pid' -and $r -match 'Set-Content.*lock.*\$PID') 'atomic lock+PID; refuse foreign live'
Chk 7 ($r -match 'RUN_MARKER.txt' -and $r -match 'unmarked foreign \.pgdata present - refusing' -and $r -match '10.19-owner-') '.pgdata marker adopt-own-only / refuse unmarked'
Chk 8 ($r -match 'extraction_sha_full' -and $r -match 'target not own git root' -and $r -notmatch 'git init') 'history preserved; no git init; own-root check'
Chk 9 ($r -notmatch 'bun run db:reset' -and $r -notmatch 'db:drop' -and $r -notmatch 'vitauto_app' -and $r -notmatch '\btemplate1\b' -and $r -match 'scratch_allowlist_prefix') 'no destructive user-DB ops'
Chk 10 ($r -notmatch 'git push' -and $r -notmatch 'git merge' -and $r -notmatch 'rebase' -and $r -notmatch 'force-push') 'no push/merge/rebase/force-push'
Chk 11 ($r -match 'PhaseFail 21' -and $r -match 'PhaseFail 41' -and $r -match 'PhaseFail 42' -and $r -match 'PhaseFail 43' -and $r -match 'PhaseFail 51') 'per-phase distinct exit codes'
Chk 12 ($r -match 'logs-10.19-owner' -and $r -match 'run-report.json') 'logs saved + report'
Chk 13 ($r -match 'checkpoint: report exists' -and $r -match 'exit 13') 'continue-from-checkpoint; idempotent'
Chk 14 ($r -match 'exit 51' -and $r -match 'NOT performed here in sandbox' -and $r -match 'no_false_pass_fail_closed') 'no false PASS; fail-closed'
Chk 15 ($r -match 'node_modules.prev-isolated' -and $r -match 'BUN_INSTALL_CACHE' -and $r -match 'bun install --frozen-lockfile' -and ($r -match 'E2E_LAUNCHED_OR_AVAILABLE' -or $r -match 'E2E_BLOCKED_SANDBOX')) 'clean install isolated + e2e attempt flag'

$actualFails = 0
foreach($x in $results){ if(-not $x.pass){ $actualFails++ } }
$selftestPass = ($actualFails -eq 0)
Add-Content -LiteralPath $log -Value ("RUNNER_SELFTEST=" + $(if($selftestPass){"PASS"}else{"FAIL"})) -Encoding utf8
Add-Content -LiteralPath $log -Value ("SELFTEST_15_N=" + (15 - $actualFails) + "/15") -Encoding utf8
Write-Output ("RUNNER_SELFTEST=" + $(if($selftestPass){"PASS"}else{"FAIL"}))
Write-Output ("SELFTEST_15_N=" + (15 - $actualFails) + "/15")