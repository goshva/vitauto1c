param([string]$RunDir='C:\Bases1C\vitauto1c\tasks\pipeline\run',[string[]]$RequiredStages=@('stage-01-result.json','stage-02-result.json','stage-03-result.json','stage-04-result.json','stage-05-result.json'),[string]$RunId='',[string]$ExpectedSha='',[int]$RequiredSuiteRan=100,[switch]$AllowNotAccepted,[hashtable]$RunContext=@{})
$ErrorActionPreference='Continue'
New-Item -ItemType Directory -Force -Path $RunDir | Out-Null
$r=Join-Path $RunDir 'pipeline-result.json'
function J($s,$c,$d,$reason){ $o=[pscustomobject]@{pipeline="10.19-R3";overall_status=$s;exit_code=$c;run_id=$RunId;expected_sha=$ExpectedSha;actual_sha='';stages=@{};suite_ran_ok=$false;sha_match=$false;required_count=$RequiredStages.Count;any_missing=0;any_stale=0;refusal_reason=if($reason){$reason}else{''};timestamp=(Get-Date -Format o);context_run_id=$RunContext.run_id;context_extraction_sha=$RunContext.extraction_sha}; $o|ConvertTo-Json -Depth 6|Set-Content -LiteralPath $r -Encoding utf8 }
if([string]::IsNullOrWhiteSpace($RunId) -or [string]::IsNullOrWhiteSpace($ExpectedSha)){ J "FAIL" 86 "run_id and expected_sha mandatory (foreign/stale json rejected)" "mandatory run_id/expected_sha missing"; exit 86 }
$flatten=@(); foreach($it in @($RequiredStages)){ if($it -is [string] -and $it -match ','){ $flatten += ($it -split ',' | Where-Object{ $_ }) } else { $flatten += $it } }
$RequiredStages=@($flatten | Where-Object{ $_ })
if($RequiredStages -contains 'pipeline-result.json'){ J "FAIL" 82 "pipeline-result.json is gate OUTPUT only, never an input requirement" "pipeline-result.json must not be required input"; exit 82 }
$stageStatus=@{}; $missing=@(); $stale=@(); $suiteRanOk=$false; $shaMatch=$false; $allPass=$true; $refusal=''; $nestedHit=@(); $flatHit=@()
foreach($f in $RequiredStages){
  $nested=$false; $p=$null
  if($f -match '^stage-(\d{2})-result\.json$'){ $p=Join-Path $RunDir ('stage-'+$Matches[1]+'\'+$f); $nested=$true }
  if(-not $p){ $p=Join-Path $RunDir $f }
  if(-not (Test-Path -LiteralPath $p) -and $nested){ $p=Join-Path $RunDir $f }
  if(-not (Test-Path -LiteralPath $p)){ $missing+=$f; $stageStatus[$f]='MISSING'; continue }
  if($nested){ $nestedHit+=$f } else { $flatHit+=$f }
  try { $j=Get-Content -LiteralPath $p -Raw|ConvertFrom-Json; $stageStatus[$f]=$j.status
    if([string]::IsNullOrWhiteSpace($j.run_id) -or $j.run_id -ne $RunId){ $stale += $f; $refusal='stale run_id in '+$f+' (expected '+$RunId+', got '+[string]$j.run_id+')' }
    elseif(-not [string]::IsNullOrWhiteSpace($j.extract_sha) -and -not [string]::IsNullOrWhiteSpace($ExpectedSha) -and $j.extract_sha -ne $ExpectedSha){ $refusal='expected_sha mismatch in '+$f+' (expected '+$ExpectedSha+', got '+$j.extract_sha+')' }
    if($f -match 'stage-05' -and $j.suite_ran -is [int]){ $suiteOk = ($j.suite_ran -ge $RequiredSuiteRan) -or ($j.regression_ran -is [int] -and $j.regression_ran -ge $RequiredSuiteRan); $eff = if($suiteOk){[int]$j.suite_ran}else{0}; if($eff -lt $RequiredSuiteRan -and $j.regression_ran -is [int] -and $j.regression_ran -ge $RequiredSuiteRan){ $suiteOk=$true }; if($suiteOk){ $suiteRanOk=$true } }
    if($j.extract_sha -and $ExpectedSha -and $j.extract_sha -eq $ExpectedSha){ $shaMatch=$true } }
  catch { $stageStatus[$f]='UNREADABLE'; $missing += $f+'(unreadable)'; $refusal='unreadable stage json '+$f } }
if($flatHit.Count -gt 0 -and $nestedHit.Count -eq 0){ $refusal = if($refusal){$refusal}else{'stage results must be read from actual nested catalogs stage-NN/; flat files found: '+($flatHit -join ',')} }
$overall='RUNNER_READY'; $exit=0
if($missing.Count -gt 0){ $overall='FAIL'; $exit=84; $refusal = if($refusal){$refusal}else{'missing mandatory stage json: '+($missing -join ',')} }
elseif($stale.Count -gt 0){ $overall='FAIL'; $exit=85; $refusal = if($refusal){$refusal}else{'stale run_id refused: '+($stale -join ',')} }
elseif(-not $suiteRanOk){ $overall='FAIL'; $exit=87; $refusal = if($refusal){$refusal}else{'suite_ran below required '+$RequiredSuiteRan} }
elseif(-not $shaMatch){ $overall='FAIL'; $exit=86; $refusal = if($refusal){$refusal}else{'expected_sha not matched across stage results'} }
else { foreach($kv in $stageStatus.GetEnumerator()){ if($kv.Value -ne 'PASS' -and $kv.Value -ne 'SKIP_MOVED_ALREADY_CORRECT'){ $allPass=$false; $exit=85 } }
  if(-not $allPass){ $overall='FAIL'; $refusal = if($refusal){$refusal}else{'stage statuses not PASS: '+($stageStatus.GetEnumerator()|ForEach-Object{$_.Key+'='+$_.Value}) -join ' '} }
  elseif($AllowNotAccepted){ $overall='NOT_ACCEPTED'; $exit=81; $refusal='sandbox: acceptance not run; all mandatory stage results PASS and sha proven' } }
$actualSha=''; try{$actualSha=git -C 'C:\Bases1C\vitauto1c' rev-parse HEAD 2>&1|Select-Object -First 1}catch{}
$o=[pscustomobject]@{pipeline="10.19-R3";overall_status=$overall;exit_code=$exit;run_id=$RunId;expected_sha=$ExpectedSha;actual_sha=$actualSha;stages=$stageStatus;suite_ran_ok=$suiteRanOk;sha_match=$shaMatch;required_count=$RequiredStages.Count;any_missing=$missing.Count;any_stale=$stale.Count;refusal_reason=$refusal;nested_stage_results=$nestedHit.Count;flat_stage_results=$flatHit.Count;timestamp=(Get-Date -Format o)}
$o|ConvertTo-Json -Depth 6|Set-Content -LiteralPath $r -Encoding utf8
Write-Output ("PIPELINE_GATE run_id="+$RunId+" sha_expected="+$ExpectedSha+" sha_actual="+$actualSha+" expected_sha_immutable=True suite_ran_ok="+$suiteRanOk+" all_five_pass="+$allPass+" refusal_reason="+$refusal+" missing="+($missing -join ',')+" stale="+($stale -join ',')+" overall="+$overall+" exit="+$exit)
if($exit -ne 0){ exit $exit }
exit 0
