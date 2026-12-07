$ErrorActionPreference = 'Stop'
$root = 'C:\Bases1C\vitauto1c'
$SA_PREF = 'C:\Bases1C\vitauto-standalone'
$SA = $SA_PREF
if(-not (Test-Path -LiteralPath $SA)){ $SA = Join-Path $root 'vitauto-standalone' }
$out = Join-Path $root 'tasks\10.19-parity-gate.txt'
"" | Set-Content -LiteralPath $out -Encoding utf8
function G($m){ Add-Content -LiteralPath $out -Value $m -Encoding utf8; Write-Output $m }
G ("PARITY_GATE location_actual=" + $SA)
if(-not (Test-Path -LiteralPath $SA)){ G "FATAL standalone dir absent"; exit 2 }
$saHead = git -C $SA rev-parse main 2>&1
G ("standalone_main_sha=" + $saHead)
$srcHead = git rev-parse HEAD 2>&1
G ("source_head_sha=" + $srcHead)

function Strip-Proto([string]$p){ if($p.StartsWith('proto/')){ return $p.Substring(6) } return $p }
$srcSt = @(git ls-tree -r --name-only HEAD -- proto | ForEach-Object { Strip-Proto $_ })
$saPaths = @(git -C $SA ls-tree -r --name-only main)

$mustNotCopy = @('dist/server.js')
$exclPats = @('^dist/server\.js$', '^\.tmp')
$selfRef = 'reports/project-design/82-task-10-18-manifest.json'
$provOwn = 'STANDALONE_PROVENANCE.md'
function IsExcluded([string]$p){
  $t = $p
  if($t.StartsWith('proto/')){ $t = $t.Substring(6) }
  if($mustNotCopy -contains $t){ return $true }
  foreach($pat in $exclPats){ if($t -match $pat){ return $true } }
  if($t -like '.tmp*' -or $p -like '*/.tmp*' -or $t -like '*.tmp*'){ return $true }
  if($t -eq $selfRef -or $p -eq ('proto/' + $selfRef)){ return $true }
  return $false
}

$req = @($srcSt | Where-Object { -not (IsExcluded $_) })
$missing = @($req | Where-Object { $_ -notin $saPaths })
$extra = @($saPaths | Where-Object { ($_ -notin $srcSt) -and ($_ -ne $provOwn) })

$srcBlob = @{}
git ls-tree -r HEAD -- proto | ForEach-Object { if($_ -match '^\d+\s+blob\s+([0-9a-f]{40})\s+(.+)$'){ $k = Strip-Proto $Matches[2]; $srcBlob[$k] = $Matches[1] } }
$saBlob = @{}
git -C $SA ls-tree -r main | ForEach-Object { if($_ -match '^\d+\s+blob\s+([0-9a-f]{40})\s+(.+)$'){ $saBlob[$Matches[2]] = $Matches[1] } }

$contentMismatchCount = 0
foreach($k in $req){
  if($srcBlob.ContainsKey($k) -and $saBlob.ContainsKey($k) -and $srcBlob[$k] -ne $saBlob[$k]){ $contentMismatchCount++ }
}
$missingReal = $missing.Count
$unexpected = $extra.Count
$contentMismatch = $contentMismatchCount

G ("SRC_TRACKED_PROTO=" + $srcSt.Count)
G ("STANDALONE_MAIN=" + $saPaths.Count)
G ("REQUIRED_MINUS_EXCL=" + $req.Count)
G ("MISSING_REQUIRED=" + $missingReal)
foreach($m in $missing){ G ("MISS: " + $m) }
G ("UNEXPECTED_NONPROV=" + $unexpected)
foreach($e in $extra){ G ("UNEXPECTED: " + $e) }
G ("CONTENT_MISMATCH_REQUIRED=" + $contentMismatch)

$excludedTracked = @($srcSt | Where-Object { $_ -notin $saPaths })
G ("EXCLUDED_TRACKED_COUNT=" + $excludedTracked.Count)
foreach($x in $excludedTracked){ G ("EXCLUDED_TRACKED: " + $x) }

$genDirs = @('node_modules','.tmp','backups','dist','e2e-report','e2e-shots','test-results','e2e/.auth','.env','logs')
foreach($d in $genDirs){
  $present = Test-Path -LiteralPath (Join-Path $SA $d)
  $tracked = @(git ls-files -- "proto/$d" 2>$null).Count
  G ("EXCL_DIR: " + $d + " standalone_present=" + $present + " src_tracked=" + $tracked)
}
G ("SELFREF_MANIFEST_EXCLUDED_FROM_CONTENT_IDENTITY=" + $selfRef)
G ("PROVENANCE_OWN_FILE=" + $provOwn)

$gateOk = ($missingReal -eq 0) -and ($unexpected -eq 0) -and ($contentMismatch -eq 0)
G ("PARITY_GATE MISSING_REQUIRED=" + $missingReal + " UNEXPECTED_NONPROV=" + $unexpected + " CONTENT_MISMATCH_REQUIRED=" + $contentMismatch)
if($gateOk){ G "PARITY_GATE EXIT=0"; exit 0 } else { G "PARITY_GATE EXIT=1"; exit 1 }