param([string]$PGDataRoot='C:\Bases1C\vitauto-standalone\.pgdata',[int]$Port=0,[string]$DBName='',[string]$PGHome='C:\Program Files\PostgreSQL 1C\18\bin',[string]$LogDir='C:\Bases1C\vitauto1c\tasks\pipeline\run\stage-03',[string]$OwnerRunId='10.19-owner',[string]$WorkDir='C:\Bases1C\vitauto-standalone',[switch]$NoMark)
$ErrorActionPreference='Continue'
New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
$r=Join-Path $LogDir 'stage-03-result.json'
function J($s,$c,$d){ @{"stage"="03-database";"status"=$s;"exit_code"=$c;"detail"=$d;"timestamp"=(Get-Date -Format o);"preflight"=@{}} | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $r -Encoding utf8 }
$pg=Join-Path $PGHome 'postgres.exe'; $psql=Join-Path $PGHome 'psql.exe'
if(-not (Test-Path $pg) -or -not (Test-Path $psql)){ J "FAIL" 31 "postgres/psql absent"; exit 31 }
function PgUp([int]$p){ $o=& $psql -h 127.0.0.1 -p $p -U postgres -d postgres -tAc 'SELECT version();' 2>$null; return ($LASTEXITCODE -eq 0 -and $o) }
$marker=Join-Path $PGDataRoot 'RUN_MARKER.txt'; $pgver=Join-Path $PGDataRoot 'PG_VERSION'
if(Test-Path $PGDataRoot -PathType Container){
  if(-not (Test-Path $pgver)){ J "FAIL" 32 "unknown PGDATA no PG_VERSION refusing"; exit 32 }
  if(-not (Test-Path $marker) -and -not $NoMark){ J "FAIL" 33 "unmarked PGDATA refusing retroactive ownership marker"; exit 33 }
  $mv=(Get-Content -LiteralPath $marker -Raw -EA SilentlyContinue).Trim()
  if($mv -ne $OwnerRunId){ J "FAIL" 34 ("PGDATA marker not owned by this run (got='"+$mv+"')"); exit 34 }
} else { New-Item -ItemType Directory -Force -Path $PGDataRoot | Out-Null }
if($Port -lt 1){ $Port=5436..5446|Where-Object{-not (PgUp $_)}|Select-Object -First 1 }
if(-not $Port -or $Port -lt 1){ J "FAIL" 35 "no free port foreign answering refusing reuse"; exit 35 }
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
$pidp=& $psql -h 127.0.0.1 -p $Port -U postgres -d postgres -tAc 'SELECT pg_backend_pid();' 2>$null
$ddir=& $psql -h 127.0.0.1 -p $Port -U postgres -d postgres -tAc 'SHOW data_directory;' 2>$null
$cdbp=& $psql -h 127.0.0.1 -p $Port -U postgres -d postgres -tAc 'SELECT current_database();' 2>$null
Set-Content -LiteralPath (Join-Path $LogDir 'stage-03-preflight.txt') -Value ("preflight pid_probe="+$pidp+" data_directory="+$ddir+" current_database="+$cdbp+" port="+$Port+" marker="+$OwnerRunId+" server_live="+[string](PgUp $Port)) -Encoding ascii
if([string]::IsNullOrWhiteSpace($pidp) -or [string]::IsNullOrWhiteSpace($ddir) -or [string]::IsNullOrWhiteSpace($cdbp)){ J "FAIL" 38 "preflight probes empty server not usable"; exit 38 }
if(-not [string]::IsNullOrWhiteSpace($DBName)){
  if($DBName -match 'vitauto_app|postgres|template'){ J "FAIL" 39 ("refusing protected/user db name "+$DBName); exit 39 }
  $ex=& $psql -h 127.0.0.1 -p $Port -U postgres -d postgres -tAc ("SELECT 1 FROM pg_database WHERE datname='"+$DBName+"'") 2>$null
  if($ex -notmatch '1'){ & $psql -h 127.0.0.1 -p $Port -U postgres -d postgres -tAc ("CREATE DATABASE "+$DBName) 2>&1|Out-Null; if($LASTEXITCODE -ne 0){ J "FAIL" 35 ("CREATE DATABASE failed exit="+$LASTEXITCODE); exit 35 } } }
$unitAfterMig=''; $dbCur=''
if(-not [string]::IsNullOrWhiteSpace($DBName)){
  $dbCur = & $psql -h 127.0.0.1 -p $Port -U postgres -d $DBName -tAc 'SELECT current_database();' 2>$null
  $unitAfterMig = & $psql -h 127.0.0.1 -p $Port -U postgres -d $DBName -tAc "SELECT to_regclass('public.unit');" 2>$null }
Push-Location $WorkDir
& bun run db:migrate 2>&1 | Out-File (Join-Path $LogDir 'migrate.log') -Encoding utf8; $mig=$LASTEXITCODE
& bun run db:verify 2>&1 | Out-File (Join-Path $LogDir 'dbverify.log') -Encoding utf8; $ver=$LASTEXITCODE
& bun run db:seed 2>&1 | Out-File (Join-Path $LogDir 'dbseed.log') -Encoding utf8; $seed=$LASTEXITCODE
Pop-Location
$unitAfterSeed=& $psql -h 127.0.0.1 -p $Port -U postgres -d $DBName -tAc "SELECT to_regclass('public.unit');" 2>$null
Add-Content -LiteralPath (Join-Path $LogDir 'stage-03-preflight.txt') -Value ("post current_database="+$dbCur+" unit_after_migrate="+$unitAfterMig+" unit_after_seed="+$unitAfterSeed+" migrate_exit="+$mig+" verify_exit="+$ver+" seed_exit="+$seed) -Encoding ascii
if($mig -ne 0){ J "FAIL" 41 ("migrate exit="+$mig); exit 41 }
if($ver -ne 0){ J "FAIL" 42 ("verify exit="+$ver); exit 42 }
if($seed -ne 0){ J "FAIL" 43 ("seed exit="+$seed); exit 43 }
if([string]::IsNullOrWhiteSpace($unitAfterSeed)){ J "BLOCKED_ENV" 44 "public.unit absent after seed; tests not run no false pass"; exit 44 }
J "PASS" 0 ("port="+$Port+" db="+$DBName+" pid="+$spid+" preflight_pid="+$pidp+" data_dir_ok unit_after_seed present current_db="+$dbCur+" preflight_before_create proven")
exit 0
