$ErrorActionPreference = 'Stop'
$out = "$env:TEMP\10.19-parity-proof.txt"
"" | Set-Content -LiteralPath $out -Encoding utf8
function Log([string]$t) { Add-Content -LiteralPath $out -Value $t -Encoding utf8; Write-Output $t }

$root = 'C:\Bases1C\vitauto1c'

function Get-TreeBlobs([string]$repo, [string]$ref, [string]$prefix, [bool]$StripPrefix) {
  $h = @{}
  $lines = @(git -C $repo ls-tree -r $ref -- $prefix)
  foreach ($l in $lines) {
    if ($l -match '^\d+\s+(blob|tree)\s+([0-9a-f]{40})\s+(.+)$') {
      $p = $matches[3]
      if ($StripPrefix -and $p -like 'proto/*') { $p = $p.Substring(6) }
      $h[$p] = $matches[2]
    }
  }
  return $h
}

$srcPaths = @(git ls-tree -r --name-only HEAD -- proto)
$srcSt = @($srcPaths | ForEach-Object { if ($_ -like 'proto/*') { $_.Substring(6) } else { $_ } })
$saPaths = @(git -C "$root\vitauto-standalone" ls-tree -r --name-only main)
Log "SRC_TRACKED_PROTO=$($srcSt.Count) STANDALONE_MAIN=$($saPaths.Count)"

function Strip-Proto([string]$p) { if ($p.StartsWith('proto/')) { return $p.Substring(6) } return $p }
function Is-Excluded([string]$p) {
  if ($p -eq 'dist/server.js') { return $true }
  if ($p -like '.tmp*' -or $p -like 'proto/.tmp*') { return $true }
  if ($p -eq 'reports/project-design/82-task-10-18-manifest.json') { return $true }
  return $false
}
$exclReasons = @{
  'dist/server.js' = 'generated build artifact (bun build output), reproducible, not source';
  '.tmp*' = 'ephemeral scratch artifacts (.tmp/), reproducible, excluded at extraction';
  'reports/project-design/82-task-10-18-manifest.json' = 'self-referential generated manifest; cannot hold valid SHA-256 of own final content; covered by external parity report tasks/10.19-*.ps1, excluded from content identity'
}
$prov = @('STANDALONE_PROVENANCE.md')
$req = @($srcSt | ForEach-Object { Strip-Proto $_ } | Where-Object { -not (Is-Excluded $_) })
$missing = @($req | Where-Object { $_ -notin $saPaths })
$extra = @($saPaths | Where-Object { ($_ -notin $srcSt) -and ($_ -notin $prov) })
Log "REQUIRED_MINUS_EXCL=$($req.Count) MISSING_REQUIRED=$($missing.Count)"
foreach ($m in $missing) { Log "MISS: $m" }
Log "UNEXPECTED_NONPROV=$($extra.Count)"
foreach ($e in $extra) { Log "UNEXP: $e" }

$srcBlob = Get-TreeBlobs $root HEAD 'proto' $true
$saBlob = Get-TreeBlobs "$root\vitauto-standalone" main '' $false
Log "SRC_BLOBS=$($srcBlob.Count) SA_BLOBS=$($saBlob.Count)"
$mism = @()
foreach ($k in $req) {
  if (-not $srcBlob.ContainsKey($k)) { Log "NOSRCBLOB: $k"; continue }
  if (-not $saBlob.ContainsKey($k)) { continue }
  if ($srcBlob[$k] -ne $saBlob[$k]) { $mism += $k }
}
Log "COUNT_ONLY_IN_SRC_NOT_IN_SA=$((@($req | Where-Object { $_ -notin $saBlob.Keys })).Count)"
Log "CONTENT_MISMATCH_REQUIRED=$($mism.Count)"
foreach ($m in $mism) { Log "MISMATCH: $m src=$($srcBlob[$m]) sa=$($saBlob[$m])" }

Log "---EXCLUSION_MANIFEST_TRACKED_NOT_COPIED---"
foreach ($k in $srcSt) {
  if ($k -notin $saPaths) { Log "EXCLUDED_TRACKED: $k" }
}
Log "---EXCLUSION_MANIFEST_GENERATED_DIRS---"
foreach ($d in @('node_modules','.tmp','backups','dist','e2e-report','e2e-shots','test-results','e2e/.auth','.env','logs')) {
  $present = Test-Path (Join-Path "$root\vitauto-standalone" $d)
  $tracked = @(git ls-files -- "proto/$d" 2>$null).Count
  Log "EXCL_DIR: $d standalone_present=$present src_tracked=$tracked"
}
Log "DONE"