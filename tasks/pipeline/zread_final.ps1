$t=Join-Path $env:TEMP '10.19-through-test'
Write-Output ('Td='+(Test-Path $t))
if(-not (Test-Path $t)){ exit 0 }
$d=Join-Path (Join-Path $t 'work-positive') 'logs'
if(Test-Path $d){
  $names=@('stage-01\stage-01-result.json','stage-02\stage-02-result.json','stage-03\stage-03-result.json','stage-04\stage-04-result.json','stage-05\stage-05-result.json')
  foreach($f in $names){ $p=Join-Path $d $f; $o=$null; $st=''; $sr=''; $run=''
    if(Test-Path -LiteralPath $p){ try{ $o=Get-Content -LiteralPath $p -Raw|ConvertFrom-Json; $st=$o.status; $sr=$o.suite_ran; $run=$o.run_id }catch{} }
    Write-Output ('POS '+$f+' status='+$st+' suite_ran='+$sr+' run_id='+$run) }
  $pr=Join-Path $d 'pipeline-result.json'
  if(Test-Path -LiteralPath $pr){ $pj=Get-Content -LiteralPath $pr -Raw|ConvertFrom-Json; Write-Output ('GATE overall='+$pj.overall_status+' exit='+$pj.exit_code+' nested='+$pj.nested_stage_results+' flat='+$pj.flat_stage_results+' refusal='+$pj.refusal_reason+' requirement='+$pj.required_count) } else { Write-Output 'GATE MISSING' }
  $lk=Join-Path (Split-Path -Parent $d) 'pipeline.lock.dir'; Write-Output ('lock_present='+(Test-Path -LiteralPath $lk)) }
else { Write-Output 'no positive logs' }
$ev=Join-Path $t 'stub-evidence.txt'
if(Test-Path -LiteralPath $ev){
  $m=Get-Content -LiteralPath $ev -Raw
  $mig=($m -split "`n")|Where-Object{$_ -match 'STUB bun ARGS=run db:migrate'}|Select-Object -First 1
  $psql=($m -split "`n")|Where-Object{$_ -match 'STUB psql' -and $_ -match 'current_database'}|Select-Object -First 1
  $cwdExpected='CWD='+(Join-Path (Split-Path (Split-Path $ev -Parent) -Parent) 'work-positive\target-repo')
  Write-Output ('evidence_migrate_dburl='+(if($mig){$mig -match 'DATABASE_URL=postgres://postgres:postgres@127\.0\.0\.1:5437\vitauto_proto_thru'}else{'no-migrate-line'})+' evidence_cwd='+(if($mig){$mig -match [regex]::Escape($cwdExpected)}else{'no-line'})+' evidence_psql_value='+(if($psql){$psql -match 'DATABASE_URL=postgres://postgres:postgres@127\.0\.0\.1:5437\vitauto_proto_thru'}else{'no-psql-line'})) }
$neg=@('work-neg01','work-neg-install','work-neg-pg','work-neg-owner-fake','work-neg-regression')
foreach($n in $neg){ $nd=Join-Path $t $n; if(Test-Path $nd){ $np=Join-Path (Join-Path $nd 'logs') 'pipeline-result.json'; $ov='-'; if(Test-Path -LiteralPath $np){ try{ $ov=(Get-Content -LiteralPath $np -Raw|ConvertFrom-Json).overall_status }catch{} }; Write-Output ($n+' overall='+$ov) } else { Write-Output ($n+' MISSING') } }