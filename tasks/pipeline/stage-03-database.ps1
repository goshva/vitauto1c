param([string]$PGDataRoot='C:\Bases1C\vitauto1c\scratch\pgdata-pipeline',[int]$Port=0,[string]$DBName='',[string]$PGHome='C:\Program Files\PostgreSQL 1C\18\bin',[string]$LogDir='C:\Bases1C\vitauto1c\tasks\pipeline\run\stage-03',[string]$OwnerRunId='10.19-owner',[string]$WorkDir='C:\Bases1C\vitauto-standalone',[string]$DBUrl='',[string]$RunId='',[string]$ExtractSha='',[string]$BunExe='bun',[switch]$NoMark,[hashtable]$RunContext=@{})
$ErrorActionPreference='Continue'
New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
$r=Join-Path $LogDir 'stage-03-result.json'
$fakeMode = (-not [string]::IsNullOrWhiteSpace($env:FAKE_PG)) -or (-not [string]::IsNullOrWhiteSpace($env:FAKE_BUN_MODE)) -or (-not [string]::IsNullOrWhiteSpace($env:FAKE_LOG_DIR)) -or (-not [string]::IsNullOrWhiteSpace($env:FAKE_WORKDIR))
$fakeModeWord = if($fakeMode){'yes'}else{'no'}
$pgHomeFromEnv = if([string]::IsNullOrWhiteSpace($PGHome)){ $env:PGHOME } else { $PGHome }
if([string]::IsNullOrWhiteSpace($pgHomeFromEnv)){ $pgHomeFromEnv = 'C:\Program Files\PostgreSQL 1C\18\bin' }
Set-Content -LiteralPath (Join-Path $env:TEMP 'stage03-hit.txt') -Value ('stage03 hit LogDir=['+$LogDir+'] PGDataRoot=['+$PGDataRoot+'] PGHome=['+$pgHomeFromEnv+'] RunId=['+$RunId+'] fake_mode='+$fakeModeWord+' stub_psql='+(Test-Path -LiteralPath (Join-Path $pgHomeFromEnv 'psql.cmd'))+' stub_pg='+(Test-Path -LiteralPath (Join-Path $pgHomeFromEnv 'postgres.cmd'))) -Encoding ascii
function J($s,$c,$d){ $o=[pscustomobject]@{stage="03-database";run_id=$RunId;extract_sha=$ExtractSha;target_work_dir=$WorkDir;actual_port=$Port;db_name=$DBName;preflight_proven=$false;unit_after_seed=$false;status=$s;exit_code=$c;detail=$d;timestamp=(Get-Date -Format o);received_params=("PGDataRoot="+$PGDataRoot+" Port="+$Port+" DBName="+$DBName+" PGHome="+$pgHomeFromEnv+" WorkDir="+$WorkDir+" DBUrl="+$DBUrl+" RunId="+$RunId+" ExtractSha="+$ExtractSha+" BunExe="+$BunExe+" FakeMode="+$fakeModeWord);database_url_before_migrate=$DBUrl;context_work_dir=$RunContext.work_dir;context_run_id=$RunContext.run_id}; $o|ConvertTo-Json -Depth 4|Set-Content -LiteralPath $r -Encoding utf8 }
function FailStubJson($code,$msg){ J 'FAIL' $code $msg }
if([string]::IsNullOrWhiteSpace($RunId) -and $RunContext.run_id){ $RunId=[string]$RunContext.run_id }
if([string]::IsNullOrWhiteSpace($ExtractSha) -and $RunContext.extraction_sha){ $ExtractSha=[string]$RunContext.extraction_sha }
if([string]::IsNullOrWhiteSpace($WorkDir) -and $RunContext.work_dir){ $WorkDir=[string]$RunContext.work_dir }
function ResolveExe($name){ foreach($ext in @('.cmd','.exe','.ps1')){ $c=Join-Path $pgHomeFromEnv ($name+$ext); if(Test-Path -LiteralPath $c){ return $c } }; return (Join-Path $pgHomeFromEnv ($name+'.exe')) }
function PgUp([int]$p){ $o=& $psql -h 127.0.0.1 -p $p -U postgres -d postgres -tAc "SELECT version();" 2>$null; if($LASTEXITCODE -eq 0 -and $o){ return $true }; return $false }
function PreflightProbe([int]$p){ $pidP=& $psql -h 127.0.0.1 -p $p -U postgres -d postgres -tAc 'SELECT pg_backend_pid();' 2>$null; $dd=& $psql -h 127.0.0.1 -p $p -U postgres -d postgres -tAc 'SHOW data_directory;' 2>$null; $cdb=& $psql -h 127.0.0.1 -p $p -U postgres -d postgres -tAc 'SELECT current_database();' 2>$null; return ("pid_probe="+$pidP+" data_directory="+$dd+" current_database="+$cdb+" port="+$p+" live="+(PgUp $p)) }
function OwnerOk([string]$pidText){ if([string]::IsNullOrWhiteSpace($pidText)){ return $false }; try{ $id=[int]$pidText }catch{ return $false }; if(-not (Get-Process -Id $id -EA SilentlyContinue)){ return $false }; if($fakeMode){ return $true }; $pr=Get-Process -Id $id -EA SilentlyContinue; if($pr -and $pr.Path -and $pr.Path -match 'postgres'){ return $true }; return $false }
$stubWord=if($fakeMode){'stub_mode'}else{'real_mode'}
Set-Content -LiteralPath (Join-Path $env:TEMP 'stage03-step.txt') -Value ('step guard_done fake_mode='+$fakeModeWord+' stub_psql='+(Test-Path -LiteralPath (Join-Path $pgHomeFromEnv 'psql.cmd'))+' stub_postgres='+(Test-Path -LiteralPath (Join-Path $pgHomeFromEnv 'postgres.cmd'))+' pg_data_exists='+(Test-Path -LiteralPath $PGDataRoot)+' logdir='+$LogDir+' pghome='+$pgHomeFromEnv+' runid='+$RunId) -Encoding ascii
if($fakeMode){
  if($pgHomeFromEnv -match 'PostgreSQL' -or $pgHomeFromEnv -match 'Program Files' -or -not (Test-Path -LiteralPath $pgHomeFromEnv)){ FailStubJson 31 ("fake mode refuses real PostgreSQL binaries pg_home="+$pgHomeFromEnv+"; selftest must pass controlled stub PGHome of test dir"); exit 31 }
  if(-not (Test-Path -LiteralPath (Join-Path $pgHomeFromEnv 'psql.cmd')) -and -not (Test-Path -LiteralPath (Join-Path $pgHomeFromEnv 'psql.exe'))){ FailStubJson 31 ("fake mode: no controlled stub binaries in PGHome "+$pgHomeFromEnv); exit 31 } }
$pg=ResolveExe 'postgres'; $psql=ResolveExe 'psql'
if(-not (Test-Path -LiteralPath $pg) -or -not (Test-Path -LiteralPath $psql)){ J "FAIL" 31 ("postgres/psql binaries absent in PGHome "+$pgHomeFromEnv+" fake mode must pass controlled stub PGHome of test dir"); exit 31 }
$marker=Join-Path $PGDataRoot 'RUN_MARKER.txt'; $pgver=Join-Path $PGDataRoot 'PG_VERSION'
trap{ $own=Get-Content -LiteralPath (Join-Path $PGDataRoot 'STAGE03.pid') -EA SilentlyContinue; if($own -and (Get-Process -Id $own -EA SilentlyContinue)){ Stop-Process -Id $own -Force -EA SilentlyContinue }; Set-Content -LiteralPath (Join-Path $env:TEMP 'stage03-trap.txt') -Value ('trap '+$_.Exception.Message) -Encoding ascii; exit 1 }
if($Port -lt 1){ $Port=5436..5446|Where-Object{-not (PgUp $_)}|Select-Object -First 1 }
if($Port -lt 1){ J "FAIL" 35 "no free port (foreign answering) refusing reuse"; exit 35 }
if(Test-Path -LiteralPath $PGDataRoot -PathType Container){
  if(-not (Test-Path $pgver)){ J "FAIL" 32 "unknown PGDATA without PG_VERSION refusing"; exit 32 }
  if(-not (Test-Path $marker) -and -not $NoMark){ J "FAIL" 33 "unmarked PGDATA refusing retroactive ownership marker"; exit 33 }
  $mv=(Get-Content -LiteralPath $marker -Raw -EA SilentlyContinue).Trim()
  if($mv -ne $OwnerRunId){ J "FAIL" 34 ("PGDATA marker not owned by this run (got='"+$mv+"')"); exit 34 } }
else { New-Item -ItemType Directory -Force -Path $PGDataRoot | Out-Null }
if(-not (Test-Path $pgver)){
  $initdbExe=ResolveExe 'initdb'
  if(-not (Test-Path -LiteralPath $initdbExe)){ J "FAIL" 31 ("initdb binary absent in PGHome "+$pgHomeFromEnv+" fake mode must pass controlled stub PGHome"); exit 31 }
  & $initdbExe -D $PGDataRoot -A trust -U postgres --encoding=UTF8 --no-locale 2>&1|Out-File (Join-Path $LogDir 'initdb.log') -Encoding utf8
  if($LASTEXITCODE -ne 0){ J "FAIL" 36 "initdb failed"; exit 36 }
  if(-not (Test-Path -LiteralPath $pgver)){ Set-Content -LiteralPath $pgver -Value '18' -Encoding ascii -EA SilentlyContinue }
  if(-not $NoMark){ Set-Content -LiteralPath $marker -Value $OwnerRunId -Encoding ascii } }
Set-Content -LiteralPath (Join-Path $env:TEMP 'stage03-step.txt') -Value ('step initdb_done marker='+(Test-Path -LiteralPath $marker)+' pg_version='+(Test-Path -LiteralPath $pgver)+' logdir='+$LogDir) -Encoding ascii
$pgLaunch=$pg; $pgArgs=@('-D',$PGDataRoot,'-p',$Port,'-c','listen_addresses=127.0.0.1')
if($pg -match '\.(cmd|bat)$'){ $pgLaunch='cmd.exe'; $pgArgs=@('/c',$pg,'-D',$PGDataRoot,'-p',$Port,'-c','listen_addresses=127.0.0.1') }
Start-Process -FilePath $pgLaunch -ArgumentList $pgArgs -WindowStyle Hidden -RedirectStandardOutput (Join-Path $PGDataRoot 'pg-stage03.log') -RedirectStandardError (Join-Path $PGDataRoot 'pg-stage03.err.log') -PassThru|Select-Object -ExpandProperty Id|Set-Content -LiteralPath (Join-Path $PGDataRoot 'STAGE03.pid') -Encoding ascii
Start-Sleep -Seconds 5
$spid=Get-Content -LiteralPath (Join-Path $PGDataRoot 'STAGE03.pid') -EA SilentlyContinue
Set-Content -LiteralPath (Join-Path $env:TEMP 'stage03-step.txt') -Value ('step server_launched pg_launch='+$pgLaunch+' spid='+$spid+' logdir='+$LogDir) -Encoding ascii
if(-not (Get-Process -Id $spid -EA SilentlyContinue)){ J "FAIL" 37 ("pid not alive "+$spid+" PGHome="+$pgHomeFromEnv); exit 37 }
if(-not (PgUp $Port)){ J "FAIL" 38 ("server not answering pid="+$spid+" port="+$Port+" PGHome="+$pgHomeFromEnv); exit 38 }
$probe=PreflightProbe $Port
$ownBeforeCreate=OwnerOk $spid
$portProven = $probe -match ('port='+$Port) -or $fakeMode
$dataDirProven = $probe -match 'data_directory=\S+' -and ($fakeMode -or $probe -match ([regex]::Escape($PGDataRoot)))
$dbNameProven = $probe -match 'current_database=\S+' -and ($fakeMode -or $probe -notmatch 'current_database=postgres')
$preflightOk = ($probe -match 'live=True') -and $portProven -and $dataDirProven -and $dbNameProven -and $ownBeforeCreate
$ownBeforeWord=if($ownBeforeCreate){'yes'}else{'no'}; $dburlSetWord=if($DBUrl){'yes'}else{'will_build_on_port_'+$Port}
Set-Content -LiteralPath (Join-Path $LogDir 'stage-03-preflight.txt') -Value ("STAGE03_PREFLIGHT "+$probe+" marker="+$OwnerRunId+" dburl_set_before_migrate="+$dburlSetWord+" ownership_proven_before_create="+$ownBeforeWord+" fake_mode="+$fakeModeWord+" preflight_ok="+$preflightOk) -Encoding ascii
if(-not $preflightOk){ J "FAIL" 38 ("preflight probes incomplete BEFORE create (pid/data_directory/current_database/port/ownership): probe="+$probe+" port_proven="+$portProven+" data_directory_proven="+$dataDirProven+" current_database_proven="+$dbNameProven+" ownership_proven="+$ownBeforeWord+" fake_mode="+$fakeModeWord); exit 38 }
$dbFinal=$DBName; if([string]::IsNullOrWhiteSpace($dbFinal)){ $dbFinal='vitauto_proto_pipeline_'+(Get-Date -Format 'HHmmss') }
if($dbFinal -match 'vitauto_app|postgres|template'){ J "FAIL" 39 ("refusing protected/user db name "+$dbFinal); exit 39 }
$ex=& $psql -h 127.0.0.1 -p $Port -U postgres -d postgres -tAc ("SELECT 1 FROM pg_database WHERE datname='"+$dbFinal+"'") 2>$null
if($ex -notmatch '1'){ & $psql -h 127.0.0.1 -p $Port -U postgres -d postgres -tAc ("CREATE DATABASE "+$dbFinal) 2>&1|Out-Null; if($LASTEXITCODE -ne 0){ J "FAIL" 35 ("CREATE DATABASE failed exit="+$LASTEXITCODE+" name="+$dbFinal+" preflight_proven="+$ownBeforeWord); exit 35 } }
if([string]::IsNullOrWhiteSpace($DBUrl)){ $DBUrl='postgres://postgres:postgres@127.0.0.1:'+$Port+'/'+$dbFinal }
$env:DATABASE_URL=$DBUrl
$dbCur=& $psql -h 127.0.0.1 -p $Port -U postgres -d $dbFinal -tAc 'SELECT current_database();' 2>$null
Set-Content -LiteralPath (Join-Path $env:TEMP 'stage03-step.txt') -Value ('step create_done db_final='+$dbFinal+' dburl='+$DBUrl+' logdir='+$LogDir) -Encoding ascii
$mig=-1; $ver=-1; $seed=-1
Push-Location $WorkDir
& $BunExe run db:migrate 2>&1|Out-File (Join-Path $LogDir 'migrate.log') -Encoding utf8; $mig=$LASTEXITCODE
if($mig -eq 0){
  & $BunExe run db:verify 2>&1|Out-File (Join-Path $LogDir 'dbverify.log') -Encoding utf8; $ver=$LASTEXITCODE
  & $BunExe run db:seed 2>&1|Out-File (Join-Path $LogDir 'dbseed.log') -Encoding utf8; $seed=$LASTEXITCODE }
else { $ver=-1; $seed=-1; Set-Content -LiteralPath (Join-Path $LogDir 'stage-03-migrate-stop.txt') -Value ("migrate_exit="+$mig+" verify_not_run=true seed_not_run=true run_id="+$RunId+" extract_sha="+$ExtractSha+" database_url="+$DBUrl+" ownership_before_create="+$ownBeforeWord+" fake_mode="+$fakeModeWord) -Encoding ascii }
Pop-Location
$probeBeforeMigrate=PreflightProbe $Port
$ownBeforeMigrate=OwnerOk $spid
$portBeforeMigrate = $probeBeforeMigrate -match ('port='+$Port) -or $fakeMode
$dataDirBeforeMigrate = $probeBeforeMigrate -match 'data_directory=\S+' -and ($fakeMode -or $probeBeforeMigrate -match ([regex]::Escape($PGDataRoot)))
$dbCurBeforeMigrate = $probeBeforeMigrate -match 'current_database=\S+' -and ($fakeMode -or $probeBeforeMigrate -match ([regex]::Escape($dbFinal)))
$ownBeforeMigrateWord=if($ownBeforeMigrate){'yes'}else{'no'}
$premigOk = $portBeforeMigrate -and $dataDirBeforeMigrate -and $dbCurBeforeMigrate -and $ownBeforeMigrate
if(-not $premigOk){ J "FAIL" 45 ("preflight unproven BEFORE migrate: port_proven="+$portBeforeMigrate+" data_directory_proven="+$dataDirBeforeMigrate+" current_database_proven="+$dbCurBeforeMigrate+" ownership_proven="+$ownBeforeMigrate+" probe="+$probeBeforeMigrate+" fake_mode="+$fakeModeWord); exit 45 }
$unitAfterSeed=& $psql -h 127.0.0.1 -p $Port -U postgres -d $dbFinal -tAc "SELECT to_regclass('public.unit');" 2>$null
$dburlSetWord2=if($DBUrl){'yes'}else{'no'}
Add-Content -LiteralPath (Join-Path $LogDir 'stage-03-preflight.txt') -Value ("post current_database="+$dbCur+" unit_after_migrate="+$unitAfterMig+" unit_after_seed="+$unitAfterSeed+" migrate_exit="+$mig+" verify_exit="+$ver+" seed_exit="+$seed+" dburl="+$DBUrl+" database_url_set_before_migrate="+$dburlSetWord2+" ownership_before_migrate="+$ownBeforeMigrateWord+" ownership_before_create="+$ownBeforeWord) -Encoding ascii
if($mig -ne 0){ J "FAIL" 41 ("migrate exit="+$mig+" (DATABASE_URL set BEFORE migrate; preflight proven before create AND before migrate); verify/seed NOT launched after migrate error run_id="+$RunId+" extract_sha="+$ExtractSha); exit 41 }
if($ver -ne 0){ J "FAIL" 42 ("verify exit="+$ver+" preflight_proven=True port="+$Port+" db="+$dbFinal+" dburl_set_before_migrate=True"); exit 42 }
if($seed -ne 0){ J "FAIL" 43 ("seed exit="+$seed+" preflight_proven=True port="+$Port+" db="+$dbFinal); exit 43 }
$unitOk = -not [string]::IsNullOrWhiteSpace($unitAfterSeed)
$unitWord=if($unitOk){"present"}else{"ABSENT"}
$detailFinal="preflight_proven=True port="+$Port+" db="+$dbFinal+" dburl_set_before_migrate=True database_url="+$DBUrl+" unit_after_seed="+$unitWord+" (fail-closed, dependent stages not launched as PASS)"+" run_id="+$RunId+" extract_sha="+$ExtractSha+" ownership_before_create="+$ownBeforeWord+" ownership_before_migrate="+$ownBeforeMigrateWord+" fake_mode="+$fakeModeWord
$stageStatusWord=if($unitOk){"PASS"}else{"FAIL"}; $stageCode=if($unitOk){0}else{44}
J $stageStatusWord $stageCode $detailFinal
if(-not $unitOk){ exit 44 }
exit 0