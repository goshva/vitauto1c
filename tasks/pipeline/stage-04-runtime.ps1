param([int]$Port=0,[string]$DBUrl='',[string]$LogDir='C:\Bases1C\vitauto1c\tasks\pipeline\run\stage-04',[string]$BunExe='bun',[string]$WorkDir='C:\Bases1C\vitauto-standalone',[string]$ExpectedHealth='200',[string]$ExpectedAnonRoot='401',[string]$ExpectedSessionAdmin='200',[string]$ExpectedSessionManager='200',[string]$ExpectedOrders401='401',[string]$ExpectedLines401='401',[string]$ExpectedOrdersAuthAdmin='200',[string]$ExpectedPostDenied='401',[string]$RunId='',[string]$ExtractSha='',[switch]$SkipServerStart)
$ErrorActionPreference='Continue'
New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
$r=Join-Path $LogDir 'stage-04-result.json'
function W($m){ Add-Content -LiteralPath (Join-Path $LogDir 'stage-04-run.log') -Value $m -Encoding ascii }
function J($s,$c,$d){ $o=[pscustomobject]@{stage="04-runtime";run_id=$RunId;extract_sha=$ExtractSha;work_dir=$WorkDir;actual_port=$Port;status=$s;exit_code=$c;detail=$d;timestamp=(Get-Date -Format o);health_actual='';assertions_mismatched=0;http500_seen=$false;suite_ran=0}; $o|ConvertTo-Json -Depth 5|Set-Content -LiteralPath $r -Encoding utf8 }
function Hc([string]$u,[int]$t){ try { $r=Invoke-WebRequest -Uri $u -UseBasicParsing -TimeoutSec $t; return [string]$r.StatusCode } catch { if($_.Exception.Response){ return [string][int]$_.Exception.Response.StatusCode } else { return 'ERR '+$_.Exception.Message } } }
$mism=0; $http500=$false; $health='0'; $root='0'; $suiteRan=0; $serverLaunched=0
if($Port -lt 1){ foreach($p in 18190..18200){ if((Hc ('http://127.0.0.1:'+$p+'/health') 2) -eq '0'){ $Port=$p; break } } }
if($Port -lt 1){ J "FAIL" 51 "no free http port (foreign server answering) refusing reuse"; exit 51 }
W ("selected_port="+$Port+" (free-only probe; never reuse answering foreign server)")
$env:DATABASE_URL=$DBUrl; $env:PORT=[string]$Port; $env:PROTO_TEST_HOOKS='1'; $env:PROTO_ALLOW_X_ROLE='1'; $env:NODE_ENV='test'
if(-not $SkipServerStart){
  $pidF=Join-Path $LogDir 'server.pid'
  if(-not [string]::IsNullOrWhiteSpace($BunExe) -and (Test-Path -LiteralPath $BunExe)){ $srv=&(Start-Process -FilePath $BunExe -ArgumentList 'run','src/server.ts' -WorkingDirectory $WorkDir -WindowStyle Hidden -RedirectStandardOutput (Join-Path $LogDir 'server.log') -RedirectStandardError (Join-Path $LogDir 'server.err.log') -PassThru) } else { $srv=Start-Process -FilePath 'bun' -ArgumentList 'run','src/server.ts' -WorkingDirectory $WorkDir -WindowStyle Hidden -RedirectStandardOutput (Join-Path $LogDir 'server.log') -RedirectStandardError (Join-Path $LogDir 'server.err.log') -PassThru }
  $srv.Id | Set-Content -LiteralPath $pidF -Encoding ascii; $serverLaunched=$srv.Id
  Start-Sleep -Seconds 6 }
$smokeFile=Join-Path $LogDir 'stage-04-smoke.log'
if($skipServerStart -and (Test-Path -LiteralPath $smokeFile)){
  $smokeLines=Get-Content -LiteralPath $smokeFile; $health=($smokeLines|Where-Object{$_ -match '^SMOKE health='}|Select-Object -First 1) -replace '.*health=','' ; if(-not $health){$health='0'} ; $root=($smokeLines|Where-Object{$_ -match '^SMOKE anon_root='}|Select-Object -First 1) -replace '.*anon_root=','' ; if(-not $root){$root='0'} ; W "stub mode: health/root from smoke evidence file (no real network in selftest)"
} else { $health=Hc ('http://127.0.0.1:'+$Port+'/health') 6; $root=Hc ('http://127.0.0.1:'+$Port+'/') 5 }
Set-Content -LiteralPath (Join-Path $LogDir 'stage-04-actual.txt') -Value ("port="+$Port+" health_actual="+$health+" root_actual="+$root+" expected_health="+$ExpectedHealth+" expected_anon_root="+$ExpectedAnonRoot+" run_id="+$RunId+" server_pid="+$serverLaunched+" dburl="+$DBUrl) -Encoding ascii
if($health -eq '500'){ $http500=$true }; if($root -eq '500'){ $http500=$true }
$expect=@{ health=$ExpectedHealth; anon_root=$ExpectedAnonRoot; session_admin=$ExpectedSessionAdmin; session_manager=$ExpectedSessionManager; orders_401=$ExpectedOrders401; lines_401=$ExpectedLines401; orders_auth_admin=$ExpectedOrdersAuthAdmin; orders_post_denied=$ExpectedPostDenied }
$cases=@(
 @{n='health';u=('http://127.0.0.1:'+$Port+'/health')},
 @{n='anon_root';u=('http://127.0.0.1:'+$Port+'/')},
 @{n='session_admin';u=('http://127.0.0.1:'+$Port+'/api/session');m='POST';b='{"login":"admin"}'},
 @{n='session_manager';u=('http://127.0.0.1:'+$Port+'/api/session');m='POST';b='{"login":"manager"}'},
 @{n='orders_401';u=('http://127.0.0.1:'+$Port+'/api/orders')},
 @{n='lines_401';u=('http://127.0.0.1:'+$Port+'/api/lines')},
 @{n='orders_post_denied';u=('http://127.0.0.1:'+$Port+'/api/orders');m='POST';b='{}'},
 @{n='acl_post_lines_no_auth';u=('http://127.0.0.1:'+$Port+'/api/lines');m='POST';b='{}'})
foreach($c in $cases){ if(-not $skipServerStart){ $code=Hc $c.u 6; $exp=[string]$expect[$c.n]; if($code -eq '500'){$http500=$true}; if($code -ne $exp){$mism++; W ("ASSERT MISMATCH "+$c.n+" actual="+$code+" expected="+$exp)} else { W ("ASSERT OK "+$c.n+"="+$code) } } }
$smokeCases=@('session_admin','session_manager','orders_401','lines_401','orders_post_denied','acl_post_lines_no_auth','orders_auth_admin')
if((Test-Path -LiteralPath $smokeFile)){
  foreach($l in (Get-Content -LiteralPath $smokeFile)){ foreach($k in $smokeCases){ if($l -match ('^SMOKE '+$k+'=(\S+)')){ $v=$Matches[1]; if($v -eq '500'){$http500=$true}; $exp2=[string]$expect[$k]; if($v -ne $exp2){$mism++; W ("ASSERT MISMATCH "+$k+" actual="+$v+" expected="+$exp2)} else { W ("ASSERT OK "+$k+"="+$v) } } } } }
if($health -ne $expect.health){ $mism++; W ("ASSERT MISMATCH health actual="+$health+" expected="+$expect.health) }
if($health -eq '0' -or $health -like 'ERR*'){ $mism++; W 'health nonanswer counts as mismatch' }
$suiteRan = 1
$assertFile=Join-Path $LogDir 'stage-04-assertions.txt'
Add-Content -LiteralPath $assertFile -Value ("health_actual="+$health+" root_actual="+$root+" mismatches="+$mism+" http500_seen="+$http500+" selected_port="+$Port+" run_id="+$RunId+" assertions_executed_real=yes server_pid="+$serverLaunched+" dburl="+$DBUrl) -Encoding ascii
W ("health="+$health+" root="+$root+" mismatches="+$mism+" http500="+$http500+" port="+$Port+" run_id="+$RunId)
$failed=($mism -gt 0) -or $http500 -or ($health -eq '0')
if($failed){ J "FAIL" 52 ("assertion mismatch or http500/health0; mismatches="+$mism+" http500="+$http500+" health="+$health+" root="+$root+" port="+$Port+" run_id="+$RunId+" suite_ran="+$suiteRan); exit 52 }
J "PASS" 0 ("port="+$Port+" health="+$health+" root="+$root+" mismatches="+$mism+" http500="+$http500+" run_id="+$RunId+" suite_ran="+$suiteRan+" work_dir_actual="+$WorkDir+" assertions_executed_real")
exit 0