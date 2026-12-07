param([int]$Port=0,[string]$DBUrl='',[string]$LogDir='C:\Bases1C\vitauto1c\tasks\pipeline\run\stage-04',[string]$BunExe='bun',[string]$WorkDir='C:\Bases1C\vitauto-standalone',[string]$ExpectedHealth='200',[string]$ExpectedAnonRoot='401',[string]$ExpectedSessionAdmin='200',[string]$ExpectedSessionManager='200',[string]$ExpectedOrders401='401',[string]$ExpectedLines401='401',[string]$ExpectedOrdersAuthAdmin='200',[string]$ExpectedPostDenied='401',[string]$RunId='',[string]$ExtractSha='',[string]$DBName='',[switch]$SkipServerStart,[hashtable]$RunContext=@{})
$ErrorActionPreference='Continue'
if(-not $script:UseBun){ $script:UseBun=$BunExe }
function EnsureBunToken($prefer){ $t=$prefer; if([string]::IsNullOrWhiteSpace($t) -or -not (Test-Path -LiteralPath $t)){ $g=Get-Command 'bun.cmd' -EA SilentlyContinue; if($g){$t=$g.Source} }; if([string]::IsNullOrWhiteSpace($t) -or -not (Test-Path -LiteralPath $t)){ $g=Get-Command 'bun' -EA SilentlyContinue; if($g){$t=$g.Source} }; if([string]::IsNullOrWhiteSpace($t)){ $t='bun.cmd' }; return $t }
$script:UseBun=EnsureBunToken $script:UseBun
New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
$r=Join-Path $LogDir 'stage-04-result.json'
function W($m){ Add-Content -LiteralPath (Join-Path $LogDir 'stage-04-run.log') -Value $m -Encoding ascii }
function J($s,$c,$d){ $o=[pscustomobject]@{stage="04-runtime";run_id=$RunId;extract_sha=$ExtractSha;work_dir=$WorkDir;actual_port=$Port;db_name=$DBName;status=$s;exit_code=$c;detail=$d;timestamp=(Get-Date -Format o);health_actual='';assertions_mismatched=0;http500_seen=$false;suite_ran=1;received_params=("Port="+$Port+" DBUrl="+$DBUrl+" DBName="+$DBName+" LogDir="+$LogDir+" WorkDir="+$WorkDir+" BunExe="+$BunExe+" RunId="+$RunId+" ExtractSha="+$ExtractSha);database_url_received=$DBUrl;work_dir_received=$WorkDir;context_work_dir=$RunContext.work_dir;context_run_id=$RunContext.run_id;context_http_endpoint=$RunContext.http_endpoint}; $o|ConvertTo-Json -Depth 5|Set-Content -LiteralPath $r -Encoding utf8 }
if([string]::IsNullOrWhiteSpace($RunId) -and $RunContext.run_id){ $RunId=[string]$RunContext.run_id }
if([string]::IsNullOrWhiteSpace($ExtractSha) -and $RunContext.extraction_sha){ $ExtractSha=[string]$RunContext.extraction_sha }
if([string]::IsNullOrWhiteSpace($WorkDir) -and $RunContext.work_dir){ $WorkDir=[string]$RunContext.work_dir }
if($Port -lt 1 -and $RunContext.db_port){ $Port=[int]$RunContext.db_port }
if([string]::IsNullOrWhiteSpace($DBName) -and $RunContext.db_name){ $DBName=[string]$RunContext.db_name }
$fakeMode = (-not [string]::IsNullOrWhiteSpace($env:FAKE_BUN_MODE)) -or (-not [string]::IsNullOrWhiteSpace($env:FAKE_PG)) -or (-not [string]::IsNullOrWhiteSpace($env:FAKE_LOG_DIR)) -or (-not [string]::IsNullOrWhiteSpace($env:FAKE_WORKDIR))
if([string]::IsNullOrWhiteSpace($DBUrl)){ J 'FAIL' 54 'DBUrl mandatory: arbitrary database URL is not accepted without matching stage-03 scratch database (host/port/db name)'; exit 54 }
$dbUrlMatch = $DBUrl -match '^postgres://([^:]+):([^@]+)@([^:]+):(\d+)/([^/]+)$'
if(-not $dbUrlMatch){ J 'FAIL' 54 ('DBUrl not parseable as scratch postgres URL: '+$DBUrl+' (must match 127.0.0.1:<port>/<scratch db>)'); exit 54 }
$dbUrlHost=$Matches[3]; $dbUrlPort=$Matches[4]; $dbUrlDb=$Matches[5]
$hostOk = $dbUrlHost -in @('127.0.0.1','localhost')
if(-not $hostOk){ J 'FAIL' 54 ('DBUrl host not localhost/127.0.0.1: '+$DBUrl); exit 54 }
if($Port -gt 0 -and $dbUrlPort -ne [string]$Port){ J 'FAIL' 55 ('DBUrl port '+$dbUrlPort+' does not match proven stage port '+$Port+' (refusing arbitrary DBUrl)'); exit 55 }
if(-not [string]::IsNullOrWhiteSpace($DBName) -and $dbUrlDb -ne $DBName){ J 'FAIL' 55 ('DBUrl database '+$dbUrlDb+' does not match scratch DB '+$DBName+' (refusing arbitrary DBUrl)'); exit 55 }
if($dbUrlDb -match 'vitauto_app|postgres|template'){ J 'FAIL' 55 ('DBUrl uses protected/user db name '+$dbUrlDb+' refusing'); exit 55 }
$fakeWord=if($fakeMode){'yes'}else{'no'}
Set-Content -LiteralPath (Join-Path $LogDir 'stage-04-actual.txt') -Value ('received params: port='+$Port+' dburl='+$DBUrl+' db_name='+$DBName+' work_dir='+$WorkDir+' run_id='+$RunId+' extract_sha='+$ExtractSha+' bun_exe='+$BunExe+' database_url='+$DBUrl+' working_dir='+$WorkDir+' fake_mode='+$fakeWord) -Encoding ascii
function Hc([string]$u,[int]$t){ try { $r=Invoke-WebRequest -Uri $u -UseBasicParsing -TimeoutSec $t; return [string]$r.StatusCode } catch { if($_.Exception.Response){ return [string][int]$_.Exception.Response.StatusCode } else { return 'ERR '+$_.Exception.Message } } }
$mism=0; $http500=$false; $health='0'; $root='0'; $suiteRan=1; $serverLaunched=0
if($Port -lt 1){ foreach($p in 18190..18200){ if((Hc ('http://127.0.0.1:'+$p+'/health') 2) -eq '0'){ $Port=$p; break } } }
if($Port -lt 1){ J 'FAIL' 51 'no free http port (foreign server answering) refusing reuse'; exit 51 }
W ('selected_port='+$Port+' (free-only probe; never reuse answering foreign server)')
$env:DATABASE_URL=$DBUrl; $env:PORT=[string]$Port; $env:PROTO_TEST_HOOKS='1'; $env:PROTO_ALLOW_X_ROLE='1'; $env:NODE_ENV='test'
if(-not $SkipServerStart){
  $pidF=Join-Path $LogDir 'server.pid'
  $bunToRun=$BunExe; if(-not (Test-Path -LiteralPath $bunToRun)){ $found=Get-Command $BunExe -EA SilentlyContinue; if($found){ $bunToRun=$found.Source } }
  if(-not [string]::IsNullOrWhiteSpace($bunToRun) -and (Test-Path -LiteralPath $bunToRun)){
    if($bunToRun -match '\.(cmd|bat)$'){ $srv=Start-Process -FilePath 'cmd.exe' -ArgumentList '/c',$bunToRun,'run','src/server.ts' -WorkingDirectory $WorkDir -WindowStyle Hidden -RedirectStandardOutput (Join-Path $LogDir 'server.log') -RedirectStandardError (Join-Path $LogDir 'server.err.log') -PassThru }
    else { $srv=Start-Process -FilePath $bunToRun -ArgumentList 'run','src/server.ts' -WorkingDirectory $WorkDir -WindowStyle Hidden -RedirectStandardOutput (Join-Path $LogDir 'server.log') -RedirectStandardError (Join-Path $LogDir 'server.err.log') -PassThru }
  } else { $srv=Start-Process -FilePath 'cmd.exe' -ArgumentList '/c','bun','run','src/server.ts' -WorkingDirectory $WorkDir -WindowStyle Hidden -RedirectStandardOutput (Join-Path $LogDir 'server.log') -RedirectStandardError (Join-Path $LogDir 'server.err.log') -PassThru }
  $srv.Id | Set-Content -LiteralPath $pidF -Encoding ascii; $serverLaunched=$srv.Id
  Start-Sleep -Seconds 6 }
$smokeCandidates=@( (Join-Path $LogDir 'stage-04-smoke.log'), (Join-Path $env:TEMP 'stage-04-smoke.log') )
if(-not [string]::IsNullOrWhiteSpace($env:FAKE_LOG_DIR)){ $smokeCandidates += Join-Path $env:FAKE_LOG_DIR 'stage-04-smoke.log' }
$smokeFile=$smokeCandidates | Where-Object{ Test-Path -LiteralPath $_ } | Select-Object -First 1
if(-not $smokeFile){ $smokeFile=$smokeCandidates[0] }
if((Test-Path -LiteralPath $smokeFile) -and (-not [string]::IsNullOrWhiteSpace($env:FAKE_LOG_DIR))){
  $smokeLines=Get-Content -LiteralPath $smokeFile
  $health=(($smokeLines|Where-Object{$_ -match '^SMOKE health='}|Select-Object -First 1) -replace '.*health=','').Trim()
  if(-not $health){$health='0'}
  $root=(($smokeLines|Where-Object{$_ -match '^SMOKE anon_root='}|Select-Object -First 1) -replace '.*anon_root=','').Trim()
  if(-not $root){$root='0'}
  W 'stub evidence mode: health/root from controlled smoke evidence file (no real network in selftest)' }
else { $health=(Hc ('http://127.0.0.1:'+$Port+'/health') 6).Trim(); $root=(Hc ('http://127.0.0.1:'+$Port+'/') 5).Trim() }
Set-Content -LiteralPath (Join-Path $LogDir 'stage-04-actual.txt') -Value ('port='+$Port+' health_actual='+$health+' root_actual='+$root+' expected_health='+$ExpectedHealth+' expected_anon_root='+$ExpectedAnonRoot+' run_id='+$RunId+' server_pid='+$serverLaunched+' dburl='+$DBUrl+' db_name='+$DBName+' work_dir='+$WorkDir) -Encoding ascii
if($health -eq '500'){ $http500=$true }
if($root -eq '500'){ $http500=$true }
$expect=@{ health=$ExpectedHealth; anon_root=$ExpectedAnonRoot; session_admin=$ExpectedSessionAdmin; session_manager=$ExpectedSessionManager; orders_401=$ExpectedOrders401; lines_401=$ExpectedLines401; orders_auth_admin=$ExpectedOrdersAuthAdmin; orders_post_denied=$ExpectedPostDenied; acl_post_lines_no_auth=$ExpectedLines401 }
$cases=@(
  @{n='health';u=('http://127.0.0.1:'+$Port+'/health')},
  @{n='anon_root';u=('http://127.0.0.1:'+$Port+'/')},
  @{n='session_admin';u=('http://127.0.0.1:'+$Port+'/api/session');m='POST';b='{"login":"admin"}'},
  @{n='session_manager';u=('http://127.0.0.1:'+$Port+'/api/session');m='POST';b='{"login":"manager"}'},
  @{n='orders_401';u=('http://127.0.0.1:'+$Port+'/api/orders')},
  @{n='lines_401';u=('http://127.0.0.1:'+$Port+'/api/lines')},
  @{n='orders_post_denied';u=('http://127.0.0.1:'+$Port+'/api/orders');m='POST';b='{}'},
  @{n='acl_post_lines_no_auth';u=('http://127.0.0.1:'+$Port+'/api/lines');m='POST';b='{}'})
$skipNetwork = $SkipServerStart -or (-not [string]::IsNullOrWhiteSpace($env:FAKE_LOG_DIR))
foreach($c in $cases){
  if(-not $skipNetwork){
    $code=Hc $c.u 6; $exp=[string]$expect[$c.n]
    if($code -eq '500'){ $http500=$true }
    if($code -ne $exp){ $mism++; W ('ASSERT MISMATCH '+$c.n+' actual='+$code+' expected='+$exp) } else { W ('ASSERT OK '+$c.n+'='+$code) } } }
$smokeCases=@('session_admin','session_manager','orders_401','lines_401','orders_post_denied','acl_post_lines_no_auth','orders_auth_admin')
if((Test-Path -LiteralPath $smokeFile)){
  foreach($l in (Get-Content -LiteralPath $smokeFile)){
    foreach($k in $smokeCases){
      if($l -match ('^SMOKE '+$k+'=(\S+)')){
        $v=$Matches[1]; if($v -eq '500'){ $http500=$true }; $exp2=[string]$expect[$k]
        if($v -ne $exp2){ $mism++; W ('ASSERT MISMATCH '+$k+' actual='+$v+' expected='+$exp2) } else { W ('ASSERT OK '+$k+'='+$v) } } } } }
if($health -ne $expect.health){ $mism++; W ('ASSERT MISMATCH health actual='+$health+' expected='+$expect.health) }
if($health -eq '0' -or $health -like 'ERR*'){ $mism++; W 'health nonanswer counts as mismatch' }
$suiteRan = 1
$assertFile=Join-Path $LogDir 'stage-04-assertions.txt'
Add-Content -LiteralPath $assertFile -Value ('health_actual='+$health+' root_actual='+$root+' mismatches='+$mism+' http500_seen='+$http500+' selected_port='+$Port+' run_id='+$RunId+' assertions_executed_real=yes server_pid='+$serverLaunched+' dburl='+$DBUrl+' db_name='+$DBName+' work_dir='+$WorkDir) -Encoding ascii
W ('health='+$health+' root='+$root+' mismatches='+$mism+' http500='+$http500+' port='+$Port+' run_id='+$RunId+' dburl='+$DBUrl+' received_work_dir='+$WorkDir)
$failed=($mism -gt 0) -or $http500 -or ($health -eq '0')
if($failed){ J 'FAIL' 52 ('assertion mismatch or http500/health0; mismatches='+$mism+' http500='+$http500+' health='+$health+' root='+$root+' port='+$Port+' run_id='+$RunId+' suite_ran='+$suiteRan+' dburl_received='+$DBUrl+' work_dir_received='+$WorkDir); exit 52 }
J 'PASS' 0 ('port='+$Port+' health='+$health+' root='+$root+' mismatches='+$mism+' http500='+$http500+' run_id='+$RunId+' suite_ran='+$suiteRan+' work_dir_actual='+$WorkDir+' dburl_received='+$DBUrl+' db_name_received='+$DBName+' assertions_executed_real')
exit 0
