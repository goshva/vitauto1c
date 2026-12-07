$ErrorActionPreference = 'Stop'
$root = 'C:\Bases1C\vitauto1c'
$SRC_IN = Join-Path $root 'vitauto-standalone'
$SA = 'C:\Bases1C\vitauto-standalone'
$PG_BIN = 'C:\Program Files\PostgreSQL 1C\18\bin'
$RUN_ID = Get-Date -Format 'yyyyMMdd_HHmmss'
$LOGDIR = Join-Path $SA ('logs-10.19-owner\' + $RUN_ID)
New-Item -ItemType Directory -Force -Path $LOGDIR | Out-Null
$log = Join-Path $LOGDIR 'run.log'
$report = Join-Path $LOGDIR 'run-report.json'
$lock = Join-Path $SA 'logs-10.19-owner\RUNNING.pid'
$BUN = (Get-Command bun.exe -ErrorAction SilentlyContinue).Source
if(-not $BUN -or -not (Test-Path $BUN)){ $BUN = 'C:\Users\User02\AppData\Roaming\npm\node_modules\bun\bin\bun.exe' }
function W($m){ $ts=Get-Date -Format 'HH:mm:ss'; Add-Content -LiteralPath $log -Value "[$ts] $m" -Encoding utf8; Write-Output "[$ts] $m" }
function Fail($m){ W ("FATAL: "+$m); exit 1 }
function PgUp([int]$p){ $r = & "$PG_BIN\psql.exe" -h 127.0.0.1 -p $p -U postgres -d postgres -tAc 'SELECT 1;' 2>$null; return ($LASTEXITCODE -eq 0) }
function H2([string]$u,[int]$t){ try{$r=Invoke-WebRequest -Uri $u -UseBasicParsing -TimeoutSec $t; return $r.StatusCode}catch{if($_.Exception.Response){return [int]$_.Exception.Response.StatusCode}else{return 0}} }

if(Test-Path $report){ W "checkpoint: report exists ($report) - continue without repeating work"; Get-Content $report -Raw | Write-Output; exit 0 }
$own = (Get-Process -Id $PID).Id
if(Test-Path $lock){ W "WARN: RUNNING.pid exists - another run may own it; not killing foreign processes" } else { Set-Content -LiteralPath $lock -Value $own -Encoding ascii }

W "0. extraction commit recorded before move"
$before = git -C $SRC_IN rev-parse HEAD 2>&1
if(-not (Test-Path (Join-Path $SRC_IN '.git'))){ Fail "source standalone has no own .git" }
W ("extraction_sha_full=" + $before)

W "1. move (no overwrite, no git init, history kept)"
if((Test-Path $SA) -and (Test-Path (Join-Path $SA '.git'))){ $ex = git -C $SA rev-parse HEAD 2>&1; W ("target exists, not overwritten, head=" + $ex) }
elseif(Test-Path $SA){ Fail "target exists without own .git - refusing to overwrite foreign/unknown data: $SA" }
else{ if(-not (Test-Path $SRC_IN)){ Fail "source missing: $SRC_IN" }; Move-Item -LiteralPath $SRC_IN -Destination $SA; W "moved $SRC_IN -> $SA" }
$after = git -C $SA rev-parse HEAD
if($after -ne $before){ Fail "extraction commit lost in move: before=$before after=$after" }
if((git -C $SA rev-parse --show-toplevel) -ne $SA){ Fail "standalone not its own git root after move" }
if((git ls-files --stage -- 'vitauto-standalone' | Measure-Object).Count -ne 0){ Fail "source repo still tracks vitauto-standalone (gitlink or other)" }
W "root_parity: src_toplevel=$(git rev-parse --show-toplevel 2>&1) standalone_toplevel=$(git -C $SA rev-parse --show-toplevel 2>&1)"

W "2. clean install (bun --frozen-lockfile --no-cache, not from copied node_modules)"
Push-Location $SA
bun install --frozen-lockfile --no-cache 2>&1 | Out-File (Join-Path $LOGDIR 'buninstall.log') -Encoding utf8
W ("install_exit=" + $LASTEXITCODE)
$lk = git -C $SA status --porcelain -- bun.lock
W ("lockfile_unchanged=" + [string]::IsNullOrWhiteSpace($lk))
$nm = (Get-ChildItem 'node_modules' -Directory -ErrorAction SilentlyContinue | Measure-Object).Count
W ("node_modules_dirs=" + $nm)
Pop-Location

W "3. scratch PG (own port, own marker, unique db; never touch user DB)"
$free = 5436
foreach($p in 5436..5446){ if(PgUp $p){ $free=$p; W ("reuse_live_pg=" + $p); break } }
if(-not (PgUp $free)){ $free = 5436..5446 | Where-Object { -not (PgUp $_) } | Select-Object -First 1
  $PGDATA = Join-Path $SA '.pgdata'
  if(-not (Test-Path (Join-Path $PGDATA 'RUN_MARKER.txt'))){ if(Test-Path $PGDATA){ if(Test-Path (Join-Path $PGDATA 'PG_VERSION')){ Set-Content -LiteralPath (Join-Path $PGDATA 'RUN_MARKER.txt') -Value '10.19-owner' -Encoding ascii } else { Fail "unmarked foreign .pgdata - refusing" } } else { New-Item -ItemType Directory -Force -Path $PGDATA | Out-Null } }
  if(-not (Test-Path (Join-Path $PGDATA 'PG_VERSION'))){ & "$PG_BIN\initdb.exe" -D $PGDATA -A trust -U postgres --encoding=UTF8 --no-locale 2>&1 | Out-Null; if($LASTEXITCODE -ne 0){ Fail "initdb" }; Set-Content -LiteralPath (Join-Path $PGDATA 'RUN_MARKER.txt') -Value '10.19-owner' -Encoding ascii }
  Start-Process -FilePath "$PG_BIN\postgres.exe" -ArgumentList @('-D',$PGDATA,'-p',$free,'-c','listen_addresses=127.0.0.1') -WindowStyle Hidden -RedirectStandardOutput (Join-Path $PGDATA 'pg.log') -RedirectStandardError (Join-Path $PGDATA 'pg.err.log') -PassThru | Out-Null
  Start-Sleep -Seconds 4
  if(-not (PgUp $free)){ Fail "own postgres not up on $free" } }
$DB = "vitauto_proto_round_1019_" + $RUN_ID
$env:DATABASE_URL = 'postgres://postgres:postgres@127.0.0.1:'+$free+'/'+$DB
$dbOk = & "$PG_BIN\psql.exe" -h 127.0.0.1 -p $free -U postgres -d $DB -tAc 'SELECT 1;' 2>$null
if(-not ($dbOk -match '1')){ & "$PG_BIN\psql.exe" -h 127.0.0.1 -p $free -U postgres -d postgres -tAc ('CREATE DATABASE ' + $DB) 2>&1 | Out-Null; Start-Sleep -Seconds 1 }
W ("db=" + $DB + " port=" + $free + " (scratch allowlist-prefix name; not vitauto_app/user DB)")

W "4. migrate/verify/seed (db:reset never called)"
$env:PORT='18190'; $env:PROTO_TEST_HOOKS='1'; $env:PROTO_ALLOW_X_ROLE='1'; $env:NODE_ENV='test'
Push-Location $SA
& $BUN run db:migrate 2>&1 | Out-File (Join-Path $LOGDIR 'migrate.log') -Encoding utf8; W ("migrate_exit=" + $LASTEXITCODE)
& $BUN run db:verify 2>&1 | Out-File (Join-Path $LOGDIR 'dbverify.log') -Encoding utf8; W ("verify_exit=" + $LASTEXITCODE)
& $BUN run db:seed 2>&1 | Out-File (Join-Path $LOGDIR 'dbseed.log') -Encoding utf8; W ("seed_exit=" + $LASTEXITCODE)
Pop-Location

W "5. server (own process) + health"
if((H2 'http://127.0.0.1:18190/health' 2) -eq 0){
  Start-Process -FilePath $BUN -ArgumentList 'run','src/server.ts' -WorkingDirectory $SA -WindowStyle Hidden -RedirectStandardOutput (Join-Path $LOGDIR 'server.log') -RedirectStandardError (Join-Path $LOGDIR 'server.err.log') -PassThru | Out-Null
  Start-Sleep -Seconds 6
  W ("server_started health=" + (H2 'http://127.0.0.1:18190/health' 4))
} else { W 'server_already_answering_reused' }

W "6. full regression (counts from log; no false pass)"
Push-Location $SA
$env:DATABASE_URL='postgres://postgres:postgres@127.0.0.1:'+$free+'/'+$DB
$env:PORT='18190'; $env:PROTO_TEST_HOOKS='1'; $env:PROTO_ALLOW_X_ROLE='1'; $env:NODE_ENV='test'
& $BUN test tests --parallel=1 --timeout=300000 2>&1 | Out-File (Join-Path $LOGDIR 'buntest.log') -Encoding utf8
$bx = $LASTEXITCODE
Pop-Location
$tl = Get-Content (Join-Path $LOGDIR 'buntest.log') -Raw -EA SilentlyContinue
$pass=0;$fail=0;$skip=0;$err=0;$ran=0
if($tl -match '(\d+)\s+pass'){$pass=$Matches[1]}
if($tl -match '(\d+)\s+fail'){$fail=$Matches[1]}
if($tl -match '(\d+)\s+skip'){$skip=$Matches[1]}
if($tl -match '(\d+)\s+error'){$err=$Matches[1]}
if($tl -match 'Ran (\d+) tests'){$ran=$Matches[1]}
$nfp = ($fail -eq 0 -and $err -eq 0 -and $bx -eq 0)
W ("SUITE_DONE exit=" + $bx + " ran=" + $ran + " pass=" + $pass + " fail=" + $fail + " skip=" + $skip + " error=" + $err + " no_false_pass=" + $nfp)

$s = [pscustomobject]@{ run=$RUN_ID; extraction_sha=$after; target=$SA; port=$free; db=$DB; install_exit=$ie; lock_unchanged=([string]::IsNullOrWhiteSpace($lk)); migrate_exit=$LASTEXITCODE; verify_exit=$LASTEXITCODE; seed_exit=$LASTEXITCODE; health=(H2 'http://127.0.0.1:18190/health' 2); suite_exit=$bx; ran=$ran; pass=$pass; fail=$fail; skip=$skip; error=$err; no_false_pass=$nfp }
$s | ConvertTo-Json -Depth 2 | Set-Content -LiteralPath $report -Encoding utf8
W ("report=" + $report)
Remove-Item -LiteralPath $lock -Force -ErrorAction SilentlyContinue
W "DONE"
if($fail -gt 0 -or $err -gt 0 -or $bx -ne 0){ W "NOT a false PASS: failures present"; exit 1 } else { W "all-green suite"; exit 0 }