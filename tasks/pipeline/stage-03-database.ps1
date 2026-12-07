param([string]$PGDataRoot='C:\Bases1C\vitauto1c\scratch\pgdata-pipeline',[int]$Port=0,[string]$DBName='',[string]$PGHome='C:\Program Files\PostgreSQL 1C\18\bin',[string]$LogDir='C:\Bases1C\vitauto1c\tasks\pipeline\run\stage-03',[string]$OwnerRunId='10.19-owner',[string]$WorkDir='C:\Bases1C\vitauto-standalone',[string]$DBUrl='',[string]$RunId='',[string]$ExtractSha='',[switch]$NoMark)
$ErrorActionPreference='Continue'
New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
$r=Join-Path $LogDir 'stage-03-result.json'
function J($s,$c,$d){ $o=[pscustomobject]@{stage="03-database";run_id=$RunId;extract_sha=$ExtractSha;target_work_dir=$WorkDir;actual_port=$Port;db_name=$DBName;preflight_proven=$false;unit_after_seed=$false;status=$s;exit_code=$c;detail=$d;timestamp=(Get-Date -Format o)}; $o|ConvertTo-Json -Depth 4|Set-Content -LiteralPath $r -Encoding utf8 }
function ResolveExe($name){ foreach($ext in @('.cmd','.exe','.ps1')){ $c=Join-Path $PGHome ($name+$ext); if(Test-Path -LiteralPath $c){ return $c } }; return (Join-Path $PGHome ($name+'.exe')) }
$pg=ResolveExe 'postgres'; $psql=ResolveExe 'psql'; $initdb=ResolveExe 'initdb'
if(-not (Test-Path -LiteralPath $pg) -or -not (Test-Path -LiteralPath $psql)){ J "FAIL" 31 "postgres/psql binaries absent (looked for .cmd/.exe/.ps1 shims too)"; exit 31 }
function PgUp([int]$p){ $o=& $psql -h 127.0.0.1 -p $p -U postgres -d postgres -tAc "SELECT version();" 2>$null; return ($LASTEXITCODE -eq 0 -and $o) }
$marker=Join-Path $PGDataRoot 'RUN_MARKER.txt'; $pgver=Join-Path $PGDataRoot 'PG_VERSION'
trap{ $own=Get-Content -LiteralPath (Join-Path $PGDataRoot 'STAGE03.pid') -EA SilentlyContinue; if($own -and (Get-Process -Id $own -EA SilentlyContinue)){ Stop-Process -Id $own -Force -EA SilentlyContinue }; exit 1 }
if(Test-Path $PGDataRoot -PathType Container){
  if(-not (Test-Path $pgver)){ J "FAIL" 32 "unknown PGDATA without PG_VERSION refusing"; exit 32 }
  $mv=(Get-Content -LiteralPath $marker -Raw -EA SilentlyContinue).Trim()
  if(-not (Test-Path $marker) -and -not $NoMark){ J "FAIL" 33 "unmarked PGDATA refusing retroactive ownership marker"; exit 33 }
  if($mv -ne $OwnerRunId){ J "FAIL" 34 ("PGDATA marker not owned by this run (got='"+$mv+"')"); exit 34 }
} else { New-Item -ItemType Directory -Force -Path $PGDataRoot | Out-Null }
function PreflightProbe([int]$p){ $pidP=& $psql -h 127.0.0.1 -p $p -U postgres -d postgres -tAc 'SELECT pg_backend_pid();' 2>$null; $dd=& $psql -h 127.0.0.1 -p $p -U postgres -d postgres -tAc 'SHOW data_directory;' 2>$null; $cdb=& $psql -h 127.0.0.1 -p $p -U postgres -d postgres -tAc 'SELECT current_database();' 2>$null; return ("pid_probe="+$pidP+" data_directory="+$dd+" current_database="+$cdb+" port="+$p+" live="+[string](PgUp $p)) }
if($Port -lt 1){ $Port=5436..5446|Where-Object{-not (PgUp $_)}|Select-Object -First 1 }
if($Port -lt 1){ J "FAIL" 35 "no free port (foreign answering) refusing reuse"; exit 35 }
if(-not (Test-Path $pgver)){
  & (Join-Path $PGHome 'initdb.exe') -D $PGDataRoot -A trust -U postgres --encoding=UTF8 --no-locale 2>&1|Out-File (Join-Path $LogDir 'initdb.log') -Encoding utf8
  if($LASTEXITCODE -ne 0){ J "FAIL" 36 "initdb failed"; exit 36 }
  if(-not $NoMark){ Set-Content -LiteralPath $marker -Value $OwnerRunId -Encoding ascii }
}
Start-Process -FilePath $pg -ArgumentList @('-D',$PGDataRoot,'-p',$Port,'-c','listen_addresses=127.0.0.1') -WindowStyle Hidden -RedirectStandardOutput (Join-Path $PGDataRoot 'pg-stage03.log') -RedirectStandardError (Join-Path $PGDataRoot 'pg-stage03.err.log') -PassThru|Select-Object -ExpandProperty Id|Set-Content -LiteralPath (Join-Path $PGDataRoot 'STAGE03.pid') -Encoding ascii
Start-Sleep -Seconds 5
$spid=Get-Content -LiteralPath (Join-Path $PGDataRoot 'STAGE03.pid') -EA SilentlyContinue
if(-not (Get-Process -Id $spid -EA SilentlyContinue)){ J "FAIL" 37 ("pid not alive "+$spid); exit 37 }
if(-not (PgUp $Port)){ J "FAIL" 38 ("server not answering pid="+$spid+" port="+$Port); exit 38 }
$probe=PreflightProbe $Port
Set-Content -LiteralPath (Join-Path $LogDir 'stage-03-preflight.txt') -Value ("STAGE03_PREFLIGHT "+$probe+" marker="+$OwnerRunId+" dburl_set_before_migrate="+(if($DBUrl){"yes"}else{"will_build_on_port_"+$Port})) -Encoding ascii
if($probe -notmatch 'live=True' -or $probe -notmatch 'data_directory=' -or $probe -notmatch 'current_database='){ J "FAIL" 38 "preflight probes incomplete (pid/data_directory/current_database) before create"; exit 38 }
$dbFinal=$DBName; if([string]::IsNullOrWhiteSpace($dbFinal)){ $dbFinal='vitauto_proto_pipeline_'+(Get-Date -Format 'HHmmss') }
if($dbFinal -match 'vitauto_app|postgres|template'){ J "FAIL" 39 ("refusing protected/user db name "+$dbFinal); exit 39 }
$ex=& $psql -h 127.0.0.1 -p $Port -U postgres -d postgres -tAc ("SELECT 1 FROM pg_database WHERE datname='"+$dbFinal+"'") 2>$null
if($ex -notmatch '1'){ & $psql -h 127.0.0.1 -p $Port -U postgres -d postgres -tAc ("CREATE DATABASE "+$dbFinal) 2>&1|Out-Null; if($LASTEXITCODE -ne 0){ J "FAIL" 35 ("CREATE DATABASE failed exit="+$LASTEXITCODE+" name="+$dbFinal); exit 35 } }
if([string]::IsNullOrWhiteSpace($DBUrl)){ $DBUrl='postgres://postgres:postgres@127.0.0.1:'+$Port+'/'+$dbFinal }
$env:DATABASE_URL=$DBUrl
$dbCur=& $psql -h 127.0.0.1 -p $Port -U postgres -d $dbFinal -tAc 'SELECT current_database();' 2>$null
$unitAfterMig=& $psql -h 127.0.0.1 -p $Port -U postgres -d $dbFinal -tAc "SELECT to_regclass('public.unit');" 2>$null
Push-Location $WorkDir
& $bunExe run db:migrate 2>&1|Out-File (Join-Path $LogDir 'migrate.log') -Encoding utf8; $mig=$LASTEXITCODE
& $bunExe run db:verify 2>&1|Out-File (Join-Path $LogDir 'dbverify.log') -Encoding utf8; $ver=$LASTEXITCODE
& $bunExe run db:seed 2>&1|Out-File (Join-Path $LogDir 'dbseed.log') -Encoding utf8; $seed=$LASTEXITCODE
Pop-Location
$unitAfterSeed=& $psql -h 127.0.0.1 -p $Port -U postgres -d $dbFinal -tAc "SELECT to_regclass('public.unit');" 2>$null
Add-Content -LiteralPath (Join-Path $LogDir 'stage-03-preflight.txt') -Value ("post current_database="+$dbCur+" unit_after_migrate="+$unitAfterMig+" unit_after_seed="+$unitAfterSeed+" migrate_exit="+$mig+" verify_exit="+$ver+" seed_exit="+$seed+" dburl="+$DBUrl) -Encoding ascii
if($mig -ne 0){ J "FAIL" 41 ("migrate exit="+$mig+" (DATABASE_URL set BEFORE migrate)"); exit 41 }
if($ver -ne 0){ J "FAIL" 42 ("verify exit="+$ver); exit 42 }
if($seed -ne 0){ J "FAIL" 43 ("seed exit="+$seed); exit 43 }
$unitOk = -not [string]::IsNullOrWhiteSpace($unitAfterSeed)
J (if($unitOk){"PASS"}else{"FAIL"}) (if($unitOk){0}else{44}) ("preflight_proven=True port="+$Port+" db="+$dbFinal+" dburl_set_before_migrate=True unit_after_seed="+(if($unitOk){"present"}else{"ABSENT"}+" (fail-closed, dependent stages not launched as PASS)"))
if(-not $unitOk){ exit 44 }
exit 0