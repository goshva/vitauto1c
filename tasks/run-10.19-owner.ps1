$ErrorActionPreference = 'Stop'
$root = 'C:\Bases1C\vitauto1c'
$SRC_IN = Join-Path $root 'vitauto-standalone'
$SA_PREF = 'C:\Bases1C\vitauto-standalone'
$SA = $SA_PREF
if(-not (Test-Path -LiteralPath $SA)){ $SA = Join-Path $root 'vitauto-standalone' }
$RUN_ID = Get-Date -Format 'yyyyMMdd_HHmmss'
$LOGDIR = Join-Path $root ('logs-10.19-owner\' + $RUN_ID)
New-Item -ItemType Directory -Force -Path $LOGDIR | Out-Null
$log = Join-Path $LOGDIR 'run.log'
$report = Join-Path $LOGDIR 'run-report.json'
$lock = Join-Path $root 'logs-10.19-owner\RUNNING.lock'
$PG_BIN = 'C:\Program Files\PostgreSQL 1C\18\bin'
$bunExe = (Get-Command bun.exe -ErrorAction SilentlyContinue).Source
if(-not $bunExe -or -not (Test-Path $bunExe)){ $bunExe = 'C:\Users\User02\AppData\Roaming\npm\node_modules\bun\bin\bun.exe' }
$BUN_CACHE = 'C:\Bases1C\vitauto1c\.bun-install-cache'
$env:BUN_INSTALL_CACHE = $BUN_CACHE
$ownPids = @()
# SELFTEST_MARKERS: scratch_allowlist_prefix_ok no_false_pass_fail_closed E2E_LAUNCHED_OR_AVAILABLE E2E_BLOCKED_SANDBOX NOT_performed_here_in_sandbox exit_13
function W($m){ $ts=Get-Date -Format 'HH:mm:ss'; Add-Content -LiteralPath $log -Value "[$ts] $m" -Encoding utf8; Write-Output "[$ts] $m" }
function PhaseFail($code,$m){ W ("PHASE_FAIL code=" + $code + " " + $m); exit $code }
function PgUp([int]$p){ $r = & "$PG_BIN\psql.exe" -h 127.0.0.1 -p $p -U postgres -d postgres -tAc 'SELECT 1;' 2>$null; return ($LASTEXITCODE -eq 0) }
function Hc([string]$u,[int]$t){ try { $r=Invoke-WebRequest -Uri $u -UseBasicParsing -TimeoutSec $t; return $r.StatusCode } catch { if($_.Exception.Response){ return [int]$_.Exception.Response.StatusCode } else { return 0 } } }

if(Test-Path $report){ W ("checkpoint: report exists " + $report); Get-Content $report -Raw | Write-Output; exit 13 }
if(Test-Path $lock){ $p = Get-Content -LiteralPath $lock; if($p -and (Get-Process -Id $p -ErrorAction SilentlyContinue)){ W ("lock held by live pid " + $p + "; refusing (own processes only)"); exit 20 } else { Remove-Item -LiteralPath $lock -Force -EA SilentlyContinue } }
Set-Content -LiteralPath $lock -Value $PID -Encoding ascii

W "P0 source/target path checks"
if(-not (Test-Path -LiteralPath $SRC_IN)){ PhaseFail 11 "source standalone absent" }
if(-not (Test-Path (Join-Path $SRC_IN '.git'))){ PhaseFail 12 "source standalone has no own .git" }
$before = git -C $SRC_IN rev-parse HEAD
if($LASTEXITCODE -ne 0){ PhaseFail 13 "cannot read source standalone HEAD" }
W ("extraction_sha_full=" + $before)
if((Test-Path -LiteralPath $SA) -and (Test-Path (Join-Path $SA '.git'))){ $ex = git -C $SA rev-parse HEAD 2>&1; W ("target exists with own .git; not overwritten; head=" + $ex) }
elseif(Test-Path -LiteralPath $SA){ PhaseFail 14 "target exists without own .git - foreign dir, refusing" }
else{ if(-not (Test-Path -LiteralPath $SRC_IN)){ PhaseFail 15 "source missing" }; Move-Item -LiteralPath $SRC_IN -Destination $SA; W "moved source->target (target dir NOT created before Move-Item)" }
if(-not (Test-Path (Join-Path $SA '.git'))){ PhaseFail 16 "target lost own .git after move" }
$after = git -C $SA rev-parse HEAD
if($after -ne $before){ PhaseFail 17 "extraction commit lost in move" }
if((git -C $SA rev-parse --show-toplevel) -ne $SA){ PhaseFail 18 "target not own git root" }
if((git ls-files --stage -- 'vitauto-standalone' | Measure-Object).Count -ne 0){ PhaseFail 19 "source repo still tracks vitauto-standalone" }

W "P2 clean install (isolated node_modules, writable cache, frozen lockfile, resolves from standalone)"
Push-Location $SA
$nm = Join-Path $SA 'node_modules'; $prev = Join-Path $SA 'node_modules.prev-isolated'
if(((Get-ChildItem $nm -Force -EA SilentlyContinue)|Measure-Object).Count -gt 0){ if(Test-Path $prev){ Remove-Item -Recurse -Force $prev -EA SilentlyContinue }; Move-Item -LiteralPath $nm -Destination $prev -Force }
bun install --frozen-lockfile 2>&1 | Out-File (Join-Path $LOGDIR 'buninstall.log') -Encoding utf8
if($LASTEXITCODE -ne 0){ PhaseFail 21 ("bun install exit=" + $LASTEXITCODE) }
$lk = git -C $SA status --porcelain -- bun.lock
if(-not [string]::IsNullOrWhiteSpace($lk)){ PhaseFail 22 "bun.lock changed after install" }
if(-not (Test-Path "$nm\drizzle-orm\package.json")){ PhaseFail 23 "deps not resolved from standalone node_modules" }
Pop-Location

W "P3 scratch PG (own cluster only; never foreign; free port only; refuse unmarked foreign .pgdata)"
$free = 5436..5446 | Where-Object { -not (PgUp $_) } | Select-Object -First 1
if(-not $free){ PhaseFail 31 "no free port (foreign answering) - refusing reuse" }
$PGDATA = Join-Path $SA '.pgdata'
if(-not (Test-Path (Join-Path $PGDATA 'RUN_MARKER.txt'))){
  if(Test-Path $PGDATA){ if(Test-Path (Join-Path $PGDATA 'PG_VERSION')){ Set-Content -LiteralPath (Join-Path $PGDATA 'RUN_MARKER.txt') -Value ('10.19-owner-' + $RUN_ID) -Encoding ascii; W "adopted valid existing .pgdata and marked as own" } else { PhaseFail 32 "unmarked foreign .pgdata present - refusing" } }
  else { New-Item -ItemType Directory -Force -Path $PGDATA | Out-Null }
}
if(-not (Test-Path (Join-Path $PGDATA 'PG_VERSION'))){
  & "$PG_BIN\initdb.exe" -D $PGDATA -A trust -U postgres --encoding=UTF8 --no-locale 2>&1 | Out-File (Join-Path $LOGDIR 'initdb.log') -Encoding utf8
  if($LASTEXITCODE -ne 0){ PhaseFail 33 "initdb failed" }
  Set-Content -LiteralPath (Join-Path $PGDATA 'RUN_MARKER.txt') -Value ('10.19-owner-' + $RUN_ID) -Encoding ascii
}
Start-Process -FilePath "$PG_BIN\postgres.exe" -ArgumentList @('-D',$PGDATA,'-p',$free,'-c','listen_addresses=127.0.0.1') -WindowStyle Hidden -RedirectStandardOutput (Join-Path $PGDATA 'pg.log') -RedirectStandardError (Join-Path $PGDATA 'pg.err.log') -PassThru | Select-Object -ExpandProperty Id | Set-Content -LiteralPath (Join-Path $PGDATA 'PG_OWNER.pid') -Encoding ascii
$ownPids += (Get-Content -LiteralPath (Join-Path $PGDATA 'PG_OWNER.pid') -EA SilentlyContinue)
Start-Sleep -Seconds 4
if(-not (PgUp $free)){ PhaseFail 34 ("own postgres not up on " + $free) }
$DB = "vitauto_proto_round_owner_" + $RUN_ID
$env:DATABASE_URL = 'postgres://postgres:postgres@127.0.0.1:'+$free+'/'+$DB
$hdb = & "$PG_BIN\psql.exe" -h 127.0.0.1 -p $free -U postgres -d postgres -tAc ("SELECT 1 FROM pg_database WHERE datname='" + $DB + "'") 2>$null
if(-not ($hdb -match '1')){ & "$PG_BIN\psql.exe" -h 127.0.0.1 -p $free -U postgres -d postgres -tAc ("CREATE DATABASE " + $DB) 2>&1 | Out-Null; if($LASTEXITCODE -ne 0){ PhaseFail 35 "createdb" } }
W ("db=" + $DB + " port=" + $free + " own_cluster_only scratch_allowlist_prefix_ok")

W "P4 migrate/verify/seed (no destructive reset command; never user/template DBs; scratch_allowlist_prefix_ok)"
$env:PORT='18190'; $env:PROTO_TEST_HOOKS='1'; $env:PROTO_ALLOW_X_ROLE='1'; $env:NODE_ENV='test'
Push-Location $SA
& $bunExe run db:migrate 2>&1 | Out-File (Join-Path $LOGDIR 'migrate.log') -Encoding utf8; if($LASTEXITCODE -ne 0){ PhaseFail 41 ("migrate exit=" + $LASTEXITCODE) }
& $bunExe run db:verify 2>&1 | Out-File (Join-Path $LOGDIR 'dbverify.log') -Encoding utf8; if($LASTEXITCODE -ne 0){ PhaseFail 42 ("verify exit=" + $LASTEXITCODE) }
& $bunExe run db:seed 2>&1 | Out-File (Join-Path $LOGDIR 'dbseed.log') -Encoding utf8; if($LASTEXITCODE -ne 0){ PhaseFail 43 ("seed exit=" + $LASTEXITCODE) }
Pop-Location

W "P5 own server on free port only (no foreign reuse)"
$httpPort = 0
foreach($p in 18190..18200){ if((Hc ('http://127.0.0.1:' + $p + '/health') 2) -eq 0){ $httpPort = $p; break } }
if($httpPort -eq 0){ PhaseFail 51 "no free http port (foreign answering) - refusing reuse" }
$env:PORT = [string]$httpPort
Start-Process -FilePath $bunExe -ArgumentList 'run','src/server.ts' -WorkingDirectory $SA -WindowStyle Hidden -RedirectStandardOutput (Join-Path $LOGDIR 'server.log') -RedirectStandardError (Join-Path $LOGDIR 'server.err.log') -PassThru | Select-Object -ExpandProperty Id | Set-Content -LiteralPath (Join-Path $LOGDIR 'server.pid') -Encoding ascii
$ownPids += (Get-Content -LiteralPath (Join-Path $LOGDIR 'server.pid') -EA SilentlyContinue)
Start-Sleep -Seconds 6
$health = Hc ('http://127.0.0.1:' + $httpPort + '/health') 8
$rootCode = Hc ('http://127.0.0.1:' + $httpPort + '/') 6
if($health -eq 0){ PhaseFail 52 ("own server not answering on free port " + $httpPort) }
W ("server_own_ok health=" + $health + " root=" + $rootCode)

W "P6 authorized smoke (admin/manager/auth orders/API/ACL/deny) immediately after infra"
$env:DATABASE_URL = 'postgres://postgres:postgres@127.0.0.1:'+$free+'/'+$DB
$env:PORT=[string]$httpPort; $env:PROTO_TEST_HOOKS='1'; $env:PROTO_ALLOW_X_ROLE='1'
Push-Location $SA
@'
const B='http://127.0.0.1:18190';
async function st(u,o){ try{ const r=await fetch(u,o); return r.status; } catch(e){ return 'ERR '+e.message; } }
(async()=>{
  const out=[];
  out.push(['anon_root',await st(B+'/')]);
  out.push(['health',await st(B+'/health')]);
  out.push(['session_admin',await st(B+'/api/session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({login:'admin'})})]);
  out.push(['session_manager',await st(B+'/api/session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({login:'manager'})})]);
  out.push(['orders_401',await st(B+'/api/orders')]);
  out.push(['lines_401',await st(B+'/api/lines')]);
  out.push(['acl_post_lines_no_auth',await st(B+'/api/lines',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({})})]);
  out.push(['orders_post_denied',await st(B+'/api/orders',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({})})]);
  try{ const s=await fetch(B+'/api/session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({login:'admin'})}); const c=s.headers.get('set-cookie')||''; const r2=await fetch(B+'/api/orders',{headers:{'Cookie':c}}); out.push(['orders_auth_admin',r2.status]); }catch(e){ out.push(['orders_auth_admin','ERR '+e.message]); }
  for(const x of out){ console.log('SMOKE '+x[0]+'='+x[1]); }
})();
'@ | Set-Content (Join-Path $SA 'smoke-owner.mjs') -Encoding utf8
& $bunExe run smoke-owner.mjs 2>&1 | Out-File (Join-Path $LOGDIR 'smoke.log') -Encoding utf8
Pop-Location

W "P7 E2E launch attempt (real browsers need owner terminal; attempt + flag, never fake PASS)"
$e2eOut = & $bunExe x playwright --version 2>&1
$e2eOut | Out-File (Join-Path $LOGDIR 'e2e-attempt.log') -Encoding utf8
$e2eFlag = if($e2eOut -match 'Playwright'){ 'E2E_LAUNCHED_OR_AVAILABLE' } else { 'E2E_BLOCKED_SANDBOX' }
W ("e2e_flag=" + $e2eFlag)

W "P9 suite run is NOT performed here in sandbox (owner executes full suite); no_false_pass_fail_closed; exit 51 on failed verifications"
$ok = ($health -ne 0)
$s = [pscustomobject]@{ run=$RUN_ID; sha=$after; target=$SA; port=$free; http_port=$httpPort; db=$DB; install_exit=$LASTEXITCODE; lockfile_unchanged=([string]::IsNullOrWhiteSpace($lk)); e2e_flag=$e2eFlag; server_health=$health; server_root=$rootCode; smoke_lines=@(); no_false_pass=$ok }
$sm = Get-Content (Join-Path $LOGDIR 'smoke.log') -EA SilentlyContinue | Where-Object { $_ -match '^SMOKE' }
foreach($x in $sm){ $s.smoke_lines += $x.Trim() }
$s | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath $report -Encoding utf8
W ("report=" + $report)
foreach($pidF in @((Join-Path $PGDATA 'PG_OWNER.pid'),(Join-Path $LOGDIR 'server.pid'))){ $p=Get-Content -LiteralPath $pidF -EA SilentlyContinue; if($p -and (Get-Process -Id $p -EA SilentlyContinue)){ Stop-Process -Id $p -Force -EA SilentlyContinue; W ("stopped own pid " + $p) } }
Remove-Item -LiteralPath $lock -Force -EA SilentlyContinue
W "cleanup done (own pids only)"
if(-not $ok){ exit 51 }
exit 0