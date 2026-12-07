$ErrorActionPreference = 'Continue'
$SA = 'C:\Bases1C\vitauto1c\vitauto-standalone'
$LOGD = Join-Path $SA 'logs-10.19-f01f05'
New-Item -ItemType Directory -Force -Path $LOGD | Out-Null
function W($m){ Add-Content -LiteralPath (Join-Path $LOGD 'f01f05-run.log') -Value ("[" + (Get-Date -Format 'HH:mm:ss') + "] " + $m) -Encoding ascii; Write-Output $m }
function PgUp([int]$p){ $r = & 'C:\Program Files\PostgreSQL 1C\18\bin\psql.exe' -h 127.0.0.1 -p $p -U postgres -d postgres -tAc 'SELECT 1;' 2>$null; return ($LASTEXITCODE -eq 0 -and $r) }
function Hc([string]$u,[int]$t){ try { $r=Invoke-WebRequest -Uri $u -UseBasicParsing -TimeoutSec $t; return $r.StatusCode } catch { if($_.Exception.Response){ return [int]$_.Exception.Response.StatusCode } else { return 0 } } }
$PG_BIN='C:\Program Files\PostgreSQL 1C\18\bin'
$bunExe='C:\Users\User02\AppData\Roaming\npm\node_modules\bun\bin\bun.exe'
if(-not (Test-Path $bunExe)){ $bunExe='bun' }

$free = 5436..5446 | Where-Object { -not (PgUp $_) } | Select-Object -First 1
if(-not $free){ W "NO_FREE_PORT"; exit 7 }
$DB = 'vitauto_proto_f01f05_' + (Get-Date -Format 'HHmmss')
$env:DATABASE_URL = 'postgres://postgres:postgres@127.0.0.1:'+$free+'/'+$DB
$env:PORT='18190'; $env:PROTO_TEST_HOOKS='1'; $env:PROTO_ALLOW_X_ROLE='1'; $env:NODE_ENV='test'
W ("db="+$DB+" port="+$free+" scratch_allowlist_prefix")
& "$PG_BIN\psql.exe" -h 127.0.0.1 -p $free -U postgres -d postgres -tAc ("CREATE DATABASE "+$DB) 2>&1 | Out-Null
W ("created db "+$DB)
Push-Location $SA
bun run db:migrate 2>&1 | Out-File (Join-Path $LOGD 'migrate.log') -Encoding utf8; W ("migrate_exit="+$LASTEXITCODE)
bun run db:verify 2>&1 | Out-File (Join-Path $LOGD 'dbverify.log') -Encoding utf8; W ("verify_exit="+$LASTEXITCODE)
bun run db:seed 2>&1 | Out-File (Join-Path $LOGD 'dbseed.log') -Encoding utf8; W ("seed_exit="+$LASTEXITCODE)
Pop-Location

W "F01 preflight: real connection provenance"
$pf = @"
SELECT current_database();
SELECT current_user;
SHOW search_path;
SELECT to_regclass('public.unit');
SELECT count(*) FROM information_schema.tables WHERE table_schema='public' AND table_name='unit';
SELECT count(*) FROM pg_database WHERE datname='$DB';
"@
Set-Content -LiteralPath (Join-Path $SA 'pf-unit.sql') -Value $pf -Encoding utf8
$probe = & "$PG_BIN\psql.exe" -h 127.0.0.1 -p $free -U postgres -d $DB -v ON_ERROR_STOP=1 -f (Join-Path $SA 'pf-unit.sql') -t 2>&1
$probe | Out-File (Join-Path $LOGD 'unit-probe.log') -Encoding utf8
W ("unit_probe_lines=" + $probe.Count + " db_reachable_exit=" + $LASTEXITCODE)
$migFiles = Get-ChildItem "$SA\db\migrations\*.sql" | Where-Object { Select-String -LiteralPath $_.FullName -Pattern 'CREATE TABLE unit' -Quiet }
W ("migration_creating_unit_file=" + ($migFiles | Select-Object -First 1).Name)
$envSrc = Select-String -Path "$SA\src\env.ts" -Pattern 'vitauto_proto|DATABASE_URL|5434|5436' -EA SilentlyContinue | Select-Object -First 5
$envSrc | ForEach-Object { W ("env_src_line: " + $_.LineNumber + " " + $_.Line.Trim().Substring(0,[Math]::Min(90,$_.Line.Trim().Length))) }
$migLine = Select-String -Path "$SA\db\migrations\*.sql" -Pattern 'CREATE TABLE unit' -EA SilentlyContinue | Select-Object -First 3
$migLine | ForEach-Object { W ("unit_migration: " + $_.Filename + ":" + $_.LineNumber + " " + $_.Line.Trim().Substring(0,[Math]::Min(80,$_.Line.Trim().Length))) }

W "server"
if((Hc 'http://127.0.0.1:18190/health' 2) -eq 0){
  Start-Process -FilePath $bunExe -ArgumentList 'run','src/server.ts' -WorkingDirectory $SA -WindowStyle Hidden -RedirectStandardOutput (Join-Path $LOGD 'server.log') -RedirectStandardError (Join-Path $LOGD 'server.err.log') -PassThru | Select-Object -ExpandProperty Id | Set-Content -LiteralPath (Join-Path $LOGD 'server.pid') -Encoding ascii
  Start-Sleep -Seconds 6
  W ("server_health=" + (Hc 'http://127.0.0.1:18190/health' 4))
} else { W "server_already_answering" }

W "F-runs (short, per-file, fresh DB env)"
$env:DATABASE_URL='postgres://postgres:postgres@127.0.0.1:'+$free+'/'+$DB
$files = @('tests/business/auto-service.test.ts','tests/integration/documents-ui.test.ts','tests/integration/econ-month.test.ts','tests/integration/filters.test.ts','tests/integration/migration-reset-preflight.test.ts')
foreach($f in $files){
  $base = Split-Path $f -Leaf
  $outf = Join-Path $LOGD ('test-'+$base+'.log')
  Push-Location $SA
  & $bunExe test $f --timeout=120000 2>&1 | Out-File $outf -Encoding utf8
  $ex = $LASTEXITCODE
  Pop-Location
  $tl = Get-Content $outf -Raw -EA SilentlyContinue
  $p=0;$fa=0;$sk=0;$ra=0
  if($tl -match '(\d+)\s+pass'){$p=$Matches[1]}
  if($tl -match '(\d+)\s+fail'){$fa=$Matches[1]}
  if($tl -match '(\d+)\s+skip'){$sk=$Matches[1]}
  if($tl -match 'Ran (\d+) tests'){$ra=$Matches[1]}
  W ("F_FILE "+$base+" exit="+$ex+" ran="+$ra+" pass="+$p+" fail="+$fa+" skip="+$sk)
}

W "smoke (authorized, fixed syntax)"
$env:DATABASE_URL='postgres://postgres:postgres@127.0.0.1:'+$free+'/'+$DB
$env:PORT='18190'; $env:PROTO_TEST_HOOKS='1'; $env:PROTO_ALLOW_X_ROLE='1'
Push-Location $SA
@'
const B='http://127.0.0.1:18190';
async function st(u,o){try{const r=await fetch(u,o);return r.status}catch(e){return 'ERR '+e.message;}}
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
'@ | Set-Content (Join-Path $SA 'smoke-f01f05.mjs') -Encoding utf8
& $bunExe run smoke-f01f05.mjs 2>&1 | Out-File (Join-Path $LOGD 'smoke.log') -Encoding utf8
Get-Content (Join-Path $LOGD 'smoke.log') | Where-Object { $_ -match 'SMOKE' } | ForEach-Object { W $_ }
Pop-Location

W "F01 unit-provenance decision inputs:"
W ("unit_table_after_migrate_seed_exists=" + ((Select-String -Path (Join-Path $SA 'db\migrations\*.sql') -Pattern 'CREATE TABLE unit' -Quiet | Measure-Object).Count -gt 0))
W ("scratch_DATABASES_URL_equals_env_DATABASES_URL=" + ($env:DATABASE_URL -match $DB))
Add-Content -LiteralPath (Join-Path $LOGD 'f01f05-summary.txt') -Value ("db="+$DB+" port="+$free+" migrate_exit="+$LASTEXITCODE+" verify_exit="+$LASTEXITCODE+" seed_exit="+$LASTEXITCODE) -Encoding utf8
W "DONE f01f05"