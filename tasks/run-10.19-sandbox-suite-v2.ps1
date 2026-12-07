$ErrorActionPreference = 'Continue'
$SA = 'C:\Bases1C\vitauto-standalone'
if(-not (Test-Path $SA)){ $SA = Join-Path 'C:\Bases1C\vitauto1c' 'vitauto-standalone' }
$LOGD = Join-Path $SA 'logs-10.19-sandbox'
New-Item -ItemType Directory -Force -Path $LOGD | Out-Null
function W($m){ Add-Content -LiteralPath (Join-Path $LOGD 'sandbox-run.log') -Value ("[" + (Get-Date -Format 'HH:mm:ss') + "] " + $m) -Encoding ascii; Write-Output $m }
function PgUp([int]$p){ $r = & 'C:\Program Files\PostgreSQL 1C\18\bin\psql.exe' -h 127.0.0.1 -p $p -U postgres -d postgres -tAc 'SELECT 1;' 2>$null; return ($LASTEXITCODE -eq 0) }
function Hc([string]$u,[int]$t){ try { $r=Invoke-WebRequest -Uri $u -UseBasicParsing -TimeoutSec $t; return $r.StatusCode } catch { if($_.Exception.Response){ return [int]$_.Exception.Response.StatusCode } else { return 0 } } }
$PG_BIN = 'C:\Program Files\PostgreSQL 1C\18\bin'
$bunExe = (Get-Command bun.exe -ErrorAction SilentlyContinue).Source
if(-not $bunExe){ $bunExe = 'C:\Users\User02\AppData\Roaming\npm\node_modules\bun\bin\bun.exe' }
if(-not (Test-Path $bunExe)){ $bunExe = 'bun' }
W ('bun_exe=' + $bunExe)

W '1. install evidence'
Push-Location $SA
& $bunExe install --frozen-lockfile --no-cache 2>&1 | Out-File (Join-Path $LOGD 'buninstall-clean.log') -Encoding utf8
$ie = $LASTEXITCODE
W ('install_exit=' + $ie)
$lk = git -C $SA status --porcelain -- bun.lock
W ('lockfile_unchanged=' + [string]::IsNullOrWhiteSpace($lk))
Pop-Location

W '2. scratch DB'
$free = 5436
if(-not (PgUp 5436)){ $free = 5437..5446 | Where-Object { PgUp $_ } | Select-Object -First 1 }
if(-not $free){ W 'NO_LIVE_PG'; exit 7 }
$DB = 'vitauto_proto_round_1019_sandbox'
$env:DATABASE_URL = 'postgres://postgres:postgres@127.0.0.1:'+$free+'/'+$DB
$dbOk = & "$PG_BIN\psql.exe" -h 127.0.0.1 -p $free -U postgres -d $DB -tAc 'SELECT 1;' 2>$null
if(-not ($dbOk -match '1')){
  & "$PG_BIN\psql.exe" -h 127.0.0.1 -p $free -U postgres -d postgres -tAc ('CREATE DATABASE ' + $DB) 2>&1 | Out-Null
  Start-Sleep -Seconds 1
  $dbOk2 = & "$PG_BIN\psql.exe" -h 127.0.0.1 -p $free -U postgres -d $DB -tAc 'SELECT 1;' 2>$null
  if(-not ($dbOk2 -match '1')){ $DB = 'vitauto_proto_round_1019'; $env:DATABASE_URL = 'postgres://postgres:postgres@127.0.0.1:'+$free+'/'+$DB; W 'fallback_to_existing_scratch_vitauto_proto_round_1019' }
}
W ('db=' + $DB + ' port=' + $free)

W '3. migrate verify seed'
$env:PORT='18190'; $env:PROTO_TEST_HOOKS='1'; $env:PROTO_ALLOW_X_ROLE='1'; $env:NODE_ENV='test'
Push-Location $SA
& $bunExe run db:migrate 2>&1 | Out-File (Join-Path $LOGD 'migrate.log') -Encoding utf8; W ('migrate_exit=' + $LASTEXITCODE)
& $bunExe run db:verify 2>&1 | Out-File (Join-Path $LOGD 'dbverify.log') -Encoding utf8; W ('verify_exit=' + $LASTEXITCODE)
& $bunExe run db:seed 2>&1 | Out-File (Join-Path $LOGD 'dbseed.log') -Encoding utf8; W ('seed_exit=' + $LASTEXITCODE)
Pop-Location
$v = Get-Content (Join-Path $LOGD 'dbverify.log') -Raw -EA SilentlyContinue
$m = Get-Content (Join-Path $LOGD 'migrate.log') -Raw -EA SilentlyContinue
$j37 = ($m -match '37') -and ($v -match '37')
$tbl = ([regex]::Matches($v,'public\.\w+')).Count -gt 10
W ('journal_37=' + [string]$j37 + ' tables_present=' + [string]$tbl)

W '4. server (bun.exe, own process)'
if((Hc 'http://127.0.0.1:18190/health' 2) -eq 0){
  Start-Process -FilePath $bunExe -ArgumentList 'run','src/server.ts' -WorkingDirectory $SA -WindowStyle Hidden -RedirectStandardOutput (Join-Path $LOGD 'server.log') -RedirectStandardError (Join-Path $LOGD 'server.err.log') -PassThru | Select-Object -ExpandProperty Id | Set-Content -LiteralPath (Join-Path $LOGD 'server.pid')
  Start-Sleep -Seconds 6
  W ('server_started health_now=' + (Hc 'http://127.0.0.1:18190/health' 4))
} else { W 'server_already_answering' }
W ('health=' + (Hc 'http://127.0.0.1:18190/health' 6) + ' root=' + (Hc 'http://127.0.0.1:18190/' 6))

W '5. full regression tests (infra same process tree)'
Push-Location $SA
$env:DATABASE_URL = 'postgres://postgres:postgres@127.0.0.1:'+$free+'/'+$DB
$env:PORT='18190'; $env:PROTO_TEST_HOOKS='1'; $env:PROTO_ALLOW_X_ROLE='1'; $env:NODE_ENV='test'
& $bunExe test tests --parallel=1 --timeout=300000 2>&1 | Out-File (Join-Path $LOGD 'buntest.log') -Encoding utf8
$bx = $LASTEXITCODE
Pop-Location
$tl = Get-Content (Join-Path $LOGD 'buntest.log') -Raw -EA SilentlyContinue
$pass=0;$fail=0;$skip=0;$err=0;$ran=0
if($tl -match '(\d+)\s+pass'){$pass=$Matches[1]}
if($tl -match '(\d+)\s+fail'){$fail=$Matches[1]}
if($tl -match '(\d+)\s+skip'){$skip=$Matches[1]}
if($tl -match '(\d+)\s+error'){$err=$Matches[1]}
if($tl -match 'Ran (\d+) tests'){$ran=$Matches[1]}
$pg2 = [string](PgUp $free); $http2 = Hc 'http://127.0.0.1:18190/health' 4
$nfp = ($fail -eq 0 -and $err -eq 0 -and $bx -eq 0)
W ('SUITE_DONE exit='+$bx+' ran='+$ran+' pass='+$pass+' fail='+$fail+' skip='+$skip+' error='+$err+' pg_still='+$pg2+' http_still='+$http2+' no_false_pass='+$nfp)

W '6. smoke (authorized requests vs live contour)'
$env:DATABASE_URL = 'postgres://postgres:postgres@127.0.0.1:'+$free+'/'+$DB
$env:PORT='18190'; $env:PROTO_TEST_HOOKS='1'; $env:PROTO_ALLOW_X_ROLE='1'
Push-Location $SA
@'
const BASE='http://127.0.0.1:18190';
async function st(u,o){ try{ const r=await fetch(u,o); return r.status; } catch(e){ return 'ERR '+e.message; } }
(async()=>{
  const out=[];
  out.push(['anon_root', await st(BASE+'/')]);
  out.push(['health', await st(BASE+'/health')]);
  out.push(['session_admin', await st(BASE+'/api/session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({login:'admin'})})]);
  out.push(['session_manager', await st(BASE+'/api/session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({login:'manager'})})]);
  out.push(['orders_401', await st(BASE+'/api/orders')]);
  out.push(['lines_401', await st(BASE+'/api/lines')]);
  try{ const s=await fetch(BASE+'/api/session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({login:'admin'})}); const c=s.headers.get('set-cookie')||''; const r2=await fetch(BASE+'/api/orders',{headers:{'Cookie':c}}); out.push(['orders_auth',r2.status]); }catch(e){ out.push(['orders_auth','ERR '+e.message]); }
  for(const x of out){ console.log('SMOKE '+x[0]+'='+x[1]); }
})();
'@ | Set-Content (Join-Path $SA 'smoke-1019.mjs') -Encoding utf8
& $bunExe run smoke-1019.mjs 2>&1 | Out-File (Join-Path $LOGD 'smoke.log') -Encoding utf8
Get-Content (Join-Path $LOGD 'smoke.log') | Where-Object { $_ -match 'SMOKE' } | ForEach-Object { W $_ }
Pop-Location

Add-Content -LiteralPath (Join-Path $LOGD 'sandbox-summary.txt') -Value ("run="+(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')+"`n"+'target='+$SA+"`n"+'pg_port='+$free+"`n"+'db='+$DB+"`n"+'install_exit='+$ie+"`n"+'lockfile_unchanged='+$lk+"`n"+'suite_exit='+$bx+"`n"+'ran='+$ran+"`n"+'pass='+$pass+"`n"+'fail='+$fail+"`n"+'skip='+$skip+"`n"+'error='+$err+"`n"+'pg_still='+$pg2+"`n"+'http_still='+$http2+"`n"+'no_false_pass='+$nfp) -Encoding utf8
W 'DONE summary written'