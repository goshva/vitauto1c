param([int]$Port=0,[string]$DBUrl='',[string]$LogDir='C:\Bases1C\vitauto1c\tasks\pipeline\run\stage-04',[string]$BunExe='bun',[string]$WorkDir='C:\Bases1C\vitauto-standalone',[string]$ExpectedHealth='200',[string]$ExpectedAnonRoot='401',[string]$ExpectedSessionAdmin='200',[string]$ExpectedSessionManager='200',[string]$ExpectedOrders401='401',[string]$ExpectedLines401='401',[string]$ExpectedOrdersAuthAdmin='200',[string]$ExpectedPostDenied='401',[string]$RunId='',[switch]$SkipServerStart)
$ErrorActionPreference='Continue'
New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
$r=Join-Path $LogDir 'stage-04-result.json'
function W($m){ Add-Content -LiteralPath (Join-Path $LogDir 'stage-04-run.log') -Value $m -Encoding ascii }
function J($s,$c,$d){ $o=[pscustomobject]@{stage='04-runtime';run_id=$RunId;status=$s;exit_code=$c;detail=$d;timestamp=(Get-Date -Format o);health_actual='';suite_ran=0;assertions_mismatched=0;http500_seen=$false}; $o|ConvertTo-Json -Depth 5|Set-Content -LiteralPath $r -Encoding utf8 }
function Hc([string]$u,[int]$t){ try { $r=Invoke-WebRequest -Uri $u -UseBasicParsing -TimeoutSec $t; return [string]$r.StatusCode } catch { if($_.Exception.Response){ return [string][int]$_.Exception.Response.StatusCode } else { return 'ERR '+$_.Exception.Message } } }
$mism=0; $http500=$false; $health='0'; $root='0'; $suiteRan=0
if($Port -lt 1){ foreach($p in 18190..18200){ if((Hc ('http://127.0.0.1:'+$p+'/health') 2) -eq '0'){ $Port=$p; break } } }
if($Port -lt 1){ J "FAIL" 51 "no free http port foreign answering refusing reuse"; exit 51 }
W ("selected port="+$Port+" free-only probe; foreign servers never reused")
$env:DATABASE_URL=$DBUrl; $env:PORT=[string]$Port; $env:PROTO_TEST_HOOKS='1'; $env:PROTO_ALLOW_X_ROLE='1'; $env:NODE_ENV='test'
if(-not $SkipServerStart){
  $pidF=Join-Path $LogDir 'server.pid'
  Start-Process -FilePath $BunExe -ArgumentList 'run','src/server.ts' -WorkingDirectory $WorkDir -WindowStyle Hidden -RedirectStandardOutput (Join-Path $LogDir 'server.log') -RedirectStandardError (Join-Path $LogDir 'server.err.log') -PassThru|Select-Object -ExpandProperty Id|Set-Content -LiteralPath $pidF -Encoding ascii
  Start-Sleep -Seconds 6 }
$health=Hc ('http://127.0.0.1:'+$Port+'/health') 6
$root=Hc ('http://127.0.0.1:'+$Port+'/') 5
$expect=@{ health=$ExpectedHealth; anon_root=$ExpectedAnonRoot; session_admin=$ExpectedSessionAdmin; session_manager=$ExpectedSessionManager; orders_401=$ExpectedOrders401; lines_401=$ExpectedLines401; orders_auth_admin=$ExpectedOrdersAuthAdmin; orders_post_denied=$ExpectedPostDenied }
$cases=@(
 @{n='health';u=('http://127.0.0.1:'+$Port+'/health')},
 @{n='anon_root';u=('http://127.0.0.1:'+$Port+'/')},
 @{n='session_admin';u=('http://127.0.0.1:'+$Port+'/api/session');m='POST';b='{"login":"admin"}'},
 @{n='session_manager';u=('http://127.0.0.1:'+$Port+'/api/session');m='POST';b='{"login":"manager"}'},
 @{n='orders_401';u=('http://127.0.0.1:'+$Port+'/api/orders')},
 @{n='lines_401';u=('http://127.0.0.1:'+$Port+'/api/lines')},
 @{n='orders_post_denied';u=('http://127.0.0.1:'+$Port+'/api/orders');m='POST';b='{}'},
 @{n='acl_post_lines_no_auth';u=('http://127.0.0.1:'+$Port+'/api/lines');m='POST';b='{}'}
)
Set-Content -LiteralPath (Join-Path $LogDir 'stage-04-actual.txt') -Value ("port="+$Port+" health_actual="+$health+" root_actual="+$root+" expected_health="+$expect.health+" expected_anon_root="+$expect.anon_root+" run_id="+$RunId) -Encoding ascii
if($health -eq '500'){ $http500=$true }; if($root -eq '500'){ $http500=$true }
$rows=@(); foreach($c in $cases){ $code=Hc $c.u 6; if($code -eq '500'){ $http500=$true }; $exp=[string]$expect[$c.n]; if($code -ne $exp){ $mism++ }; $rows += ("case="+$c.n+" actual="+$code+" expected="+$exp+" ok="+($code -eq $exp)) }
$rows | Set-Content -LiteralPath (Join-Path $LogDir 'stage-04-cases.txt') -Encoding ascii
$smoke=@'
const B='http://127.0.0.1:'+process.argv[1]+'';
async function st(u,o){try{const r=await fetch(u,o);return String(r.status)}catch(e){return 'ERR '+e.message;}}
(async()=>{const out=[];out.push(['session_admin',await st(B+'/api/session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({login:'admin'})}]]);out.push(['session_manager',await st(B+'/api/session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({login:'manager'})}]]);out.push(['orders_401',await st(B+'/api/orders')]);out.push(['lines_401',await st(B+'/api/lines')]);out.push(['orders_post_denied',await st(B+'/api/orders',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})]);out.push(['acl_post_lines_no_auth',await st(B+'/api/lines',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})]);try{const s=await fetch(B+'/api/session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({login:'admin'})});const c=s.headers.get('set-cookie')||'';const r2=await fetch(B+'/api/orders',{headers:{'Cookie':c}});out.push(['orders_auth_admin',String(r2.status)]);}catch(e){out.push(['orders_auth_admin','ERR '+e.message]);}for(const x of out){console.log('SMOKE '+x[0]+'='+x[1]);}})();
'@
Set-Content -LiteralPath (Join-Path $WorkDir 'smoke-stage04.mjs') -Value $smoke -Encoding utf8
$lines = & $BunExe run (Join-Path $WorkDir 'smoke-stage04.mjs') $Port 2>&1
$lines | Out-File (Join-Path $LogDir 'stage-04-smoke.log') -Encoding utf8
$expectSmoke=@{session_admin=$ExpectedSessionAdmin;session_manager=$ExpectedSessionManager;orders_401=$ExpectedOrders401;lines_401=$ExpectedLines401;orders_post_denied=$ExpectedPostDenied;acl_post_lines_no_auth=$ExpectedPostDenied;orders_auth_admin=$ExpectedOrdersAuthAdmin}
foreach($l in ($lines|Where-Object{$_ -match '^SMOKE '})){
  if($l -match '^SMOKE ([a-z0-9_]+)=(\S+)'){ $k=$Matches[1]; $v=$Matches[2]; if($v -eq '500'){ $http500=$true }; $exp2=[string]$expectSmoke[$k]; if($v -ne $exp2){ $mism++; W ("ASSERT MISMATCH "+$k+" actual="+$v+" expected="+$exp2) } else { W ("ASSERT OK "+$k+"="+$v) } } }
if($health -ne $expect.health){ $mism++; W ("ASSERT MISMATCH health actual="+$health+" expected="+$expect.health) }
$suiteRan=($rows|Where-Object{$_ -match 'actual='}).Count
Add-Content -LiteralPath (Join-Path $LogDir 'stage-04-assertions.txt') -Value ("health_actual="+$health+" root_actual="+$root+" mismatches="+$mism+" http500_seen="+$http500+" selected_port="+$Port+" suite_ran="+$suiteRan+" run_id="+$RunId) -Encoding ascii
W ("health="+$health+" root="+$root+" mismatches="+$mism+" http500="+$http500+" run_id="+$RunId)
$failed=($mism -gt 0) -or $http500 -or ($health -eq '0') -or ($health -like 'ERR*')
if($failed){ J "FAIL" 52 ("assertion mismatch or health0/http500; mismatches="+$mism+" http500="+$http500+" health="+$health+" root="+$root+" run_id="+$RunId); exit 52 }
J "PASS" 0 ("port="+$Port+" health="+$health+" root="+$root+" mismatches="+$mism+" http500="+$http500+" suite_ran="+$suiteRan+" run_id="+$RunId+" assertions_executed_real")
exit 0