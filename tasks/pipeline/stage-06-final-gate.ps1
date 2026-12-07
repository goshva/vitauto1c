param([string]$RunDir='C:\Bases1C\vitauto1c\tasks\pipeline\run',[string[]]$RequiredStages=@('stage-01-result.json','stage-02-result.json','stage-03-result.json','stage-04-result.json','stage-05-result.json','pipeline-result.json'),[string]$RunId='',[string]$ExpectedSha='',[int]$RequiredSuiteRan=100,[switch]$AllowNotAccepted)
$ErrorActionPreference='Continue'
New-Item -ItemType Directory -Force -Path $RunDir | Out-Null
$r=Join-Path $RunDir 'pipeline-result.json'
function StMap($m){ $map=@{}; foreach($k in $m.Keys){ $map[$k]=$m[$k] }; return $map }
function J($s,$c,$d){ $o=[pscustomobject]@{pipeline="10.19-R3";overall_status=$s;exit_code=$c;run_id=$RunId;expected_sha=$ExpectedSha;actual_sha='';stages=@{};suite_ran=0;required_count=6;timestamp=(Get-Date -Format o)}; $o|ConvertTo-Json -Depth 6|Set-Content -LiteralPath $r -Encoding utf8 }
if([string]::IsNullOrWhiteSpace($RunId) -or [string]::IsNullOrWhiteSpace($ExpectedSha)){ J "FAIL" 86 "run_id and expected_sha mandatory (foreign/stale json rejected)"; exit 86 }
$stageStatus=@{}; $missing=@(); $stale=@(); $suiteRanOk=$false; $shaMatch=$false; $allPass=$true
foreach($f in $RequiredStages){
  $p=Join-Path $RunDir $f
  if(-not (Test-Path -LiteralPath $p)){ $missing+=$f; continue }
  try { $j=(Get-Content -LiteralPath $p -Raw|ConvertFrom-Json); $stageStatus[$f]=$j.status
    if($j.run_id -ne $RunId){ $stale += $f }
    if($f -match 'stage-05' -and $j.suite_ran -is [int]){ $suiteRanOk = ($j.suite_ran -ge $RequiredSuiteRan); if($j.extract_sha){$ExpectedSha=$j.extract_sha} }
    if($j.extract_sha -and $ExpectedSha -and $j.extract_sha -eq $ExpectedSha){ if($f -match 'stage-03'){$shaMatch=$true} }
  } catch { $stageStatus[$f]='UNREADABLE'; $missing += $f+'(unreadable)' }
}
$overall='RUNNER_READY'; $exit=0
if($missing.Count -gt 0){ $overall='FAIL'; $exit=84 }
elseif($stale.Count -gt 0){ $overall='FAIL'; $exit=85 }
elseif(-not $suiteRanOk){ $overall='FAIL'; $exit=87 }
elseif(-not $shaMatch){ $overall='FAIL'; $exit=86 }
else { foreach($kv in $stageStatus.GetEnumerator()){ if($kv.Value -ne 'PASS' -and $kv.Value -ne 'SKIP_MOVED_ALREADY_CORRECT'){ $allPass=$false; $exit=85 } }
  if(-not $allPass){ $overall='FAIL' }
  if($AllowNotAccepted){ $overall='NOT_ACCEPTED'; $exit=81 } }
$actualSha=''; try{$actualSha=git -C 'C:\Bases1C\vitauto1c' rev-parse HEAD 2>&1|Select-Object -First 1}catch{}
$o=[pscustomobject]@{pipeline="10.19-R3";overall_status=$overall;exit_code=$exit;run_id=$RunId;expected_sha=$ExpectedSha;actual_sha=$actualSha;stages=$stageStatus;suite_ran_ok=$suiteRanOk;sha_match=$shaMatch;required_count=$RequiredStages.Count;any_missing=$missing.Count;any_stale=$stale.Count;timestamp=(Get-Date -Format o)}
$o|ConvertTo-Json -Depth 6|Set-Content -LiteralPath $r -Encoding utf8
Write-Output ("PIPELINE_GATE run_id="+$RunId+" sha_expected="+$ExpectedSha+" sha_actual="+$actualSha+" suite_ran_ok="+$suiteRanOk+" all_six_pass="+$allPass+" missing="+($missing -join ',')+" stale="+($stale -join ',')+" overall="+$overall+" exit="+$exit)
if($exit -ne 0){ exit $exit }
exit 0