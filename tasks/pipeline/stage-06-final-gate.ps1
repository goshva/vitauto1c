param([string]$RunDir='C:\Bases1C\vitauto1c\tasks\pipeline\run',[string[]]$RequiredStages=@('stage-01-result.json','stage-02-result.json','stage-03-result.json','stage-04-result.json','stage-05-result.json'),[string]$RunId='',[string]$ExpectedSha='',[int]$RequiredSuiteRan=100,[switch]$AllowNotAccepted)
$ErrorActionPreference='Continue'
New-Item -ItemType Directory -Force -Path $RunDir | Out-Null
$r=Join-Path $RunDir 'pipeline-result.json'
function J($s,$c,$d){ [pscustomobject]@{pipeline="10.19-R3";overall_status=$s;exit_code=$c;run_id=$RunId;expected_sha=$ExpectedSha;detail=$d;timestamp=(Get-Date -Format o);stages=@{}} | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath $r -Encoding utf8 }
if(-not $RunId -or -not $ExpectedSha){ if(Test-Path $r){ try{(Get-Content $r -Raw|ConvertFrom-Json).overall_status}catch{} }; J "FAIL" 86 "run_id and expected_sha mandatory (stale/foreign json rejected)"; exit 86 }
$stageStatus=@{}; $missing=@(); $stale=@(); $suiteEmpty=$false
foreach($f in $RequiredStages){
  $p=Join-Path $RunDir $f
  if(-not (Test-Path -LiteralPath $p)){ $missing += $f; continue }
  try { $j=(Get-Content -LiteralPath $p -Raw|ConvertFrom-Json); $stageStatus[$f]=$j.status; if($j.run_id -ne $RunId){ $stale += $f }; if($f -match 'stage-05' -and $j.suite_ran -is [int] -and $j.suite_ran -lt $RequiredSuiteRan){ $suiteEmpty=$true } }
  catch { $stageStatus[$f]='UNREADABLE'; $missing += $f+'(unreadable)' }
}
if($missing.Count -gt 0){ J "FAIL" 84 ("missing mandatory stage json: "+($missing -join ',')); exit 84 }
if($stale.Count -gt 0){ J "FAIL" 85 ("stale/foreign run json rejected: "+($stale -join ',')+" expected_run_id="+$RunId); exit 85 }
if($suiteEmpty){ J "FAIL" 87 ("empty test suite rejected (suite_ran<"+$RequiredSuiteRan+")"); exit 87 }
$allPass=$true
foreach($st in $stageStatus.Values){ if($st -ne 'PASS' -and $st -ne 'SKIP_MOVED_ALREADY_CORRECT'){ $allPass=$false } }
if($AllowNotAccepted -and (-not $allPass)){ J "NOT_ACCEPTED" 81 ("sandbox: non-PASS recorded not accepted as PASS: "+($stageStatus.GetEnumerator()|ForEach-Object{$_.Key+'='+$_.Value}) -join ' '); exit 81 }
if(-not $allPass){ J "FAIL" 85 ("stages not all PASS: "+($stageStatus.GetEnumerator()|ForEach-Object{$_.Key+'='+$_.Value}) -join ' '); exit 85 }
J "RUNNER_READY" 0 ("all 6 stages PASS run_id="+$RunId+" sha="+$ExpectedSha+" required suite_ran>="+$RequiredSuiteRan+" stale json rejected")
exit 0