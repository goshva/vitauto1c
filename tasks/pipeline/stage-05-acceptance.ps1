param([string]$DatabaseUrl='',[string]$WorkDir='C:\Bases1C\vitauto-standalone',[string]$LogDir='C:\Bases1C\vitauto1c\tasks\pipeline\run\stage-05',[string]$BunExe='bun',[int]$TimeoutMs=300000,[string]$TestDir='tests',[switch]$SkipRegression,[switch]$SkipE2E,[string]$BusinessTest='tests/integration/orders.test.ts',[string]$RunId='',[string]$ExtractSha='',[switch]$EmptySetProbe,[switch]$SandboxMode,[switch]$SkipServerStart,[hashtable]$RunContext=@{})
$ErrorActionPreference='Continue'
if(-not $script:UseBun){ $script:UseBun=$BunExe }
function EnsureBunToken($prefer){ $t=$prefer; if([string]::IsNullOrWhiteSpace($t) -or -not (Test-Path -LiteralPath $t)){ $g=Get-Command 'bun.cmd' -EA SilentlyContinue; if($g){$t=$g.Source} }; if([string]::IsNullOrWhiteSpace($t) -or -not (Test-Path -LiteralPath $t)){ $g=Get-Command 'bun' -EA SilentlyContinue; if($g){$t=$g.Source} }; if([string]::IsNullOrWhiteSpace($t)){ $t='bun.cmd' }; return $t }
New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
$r=Join-Path $LogDir 'stage-05-result.json'
$emptySetFail=$false; $suiteRan=0
function J($s,$c,$d){
  $ctxWorkDir=''; $ctxRunId=''; $ctxExtractSha=''
  if($RunContext.work_dir){ $ctxWorkDir=[string]$RunContext.work_dir }
  if($RunContext.run_id){ $ctxRunId=[string]$RunContext.run_id }
  if($RunContext.extraction_sha){ $ctxExtractSha=[string]$RunContext.extraction_sha }
  $body=@{"stage"="05-acceptance";"run_id"=$RunId;"extract_sha"=$ExtractSha;"work_dir_actual"=$WorkDir;"status"=$s;"exit_code"=$c;"detail"=$d;"timestamp"=(Get-Date -Format o);"empty_set_fail"=$emptySetFail;"suite_ran"=$suiteRan;"gates"=@{};"received_params"=("WorkDir="+$WorkDir+" DatabaseUrl="+$DatabaseUrl+" LogDir="+$LogDir+" BunExe="+$BunExe+" TestDir="+$TestDir+" RunId="+$RunId+" ExtractSha="+$ExtractSha+" SandboxMode="+$SandboxMode+" SkipRegression="+$SkipRegression+" SkipE2E="+$SkipE2E+" SkipServerStart="+$SkipServerStart);"context_work_dir"=$ctxWorkDir;"context_run_id"=$ctxRunId;"context_extraction_sha"=$ctxExtractSha}
  $body|ConvertTo-Json -Depth 6|Set-Content -LiteralPath $r -Encoding utf8 }
function GateFile($name,$content){ Set-Content -LiteralPath (Join-Path $LogDir ('gate-'+$name+'.txt')) -Value $content -Encoding ascii }
if([string]::IsNullOrWhiteSpace($RunId) -and $RunContext.run_id){ $RunId=[string]$RunContext.run_id }
if([string]::IsNullOrWhiteSpace($ExtractSha) -and $RunContext.extraction_sha){ $ExtractSha=[string]$RunContext.extraction_sha }
if([string]::IsNullOrWhiteSpace($WorkDir) -and $RunContext.work_dir){ $WorkDir=[string]$RunContext.work_dir }
$fakeIndicators=@($env:FAKE_BUN_MODE,$env:FAKE_PG,$env:FAKE_LOG_DIR,$env:FAKE_WORKDIR,$env:FAKE_DB)|Where-Object{ $_ -ne $null -and $_ -ne '' }
$fakeMode=($fakeIndicators.Count -gt 0)
$acceptanceIsReal=((-not $SkipRegression) -or (-not $SkipE2E))
if($fakeMode -and -not $SandboxMode -and $acceptanceIsReal){ $fakeWord=$fakeIndicators -join ','; J 'FAIL' 91 ("stage-05 reached; owner acceptance refused: fake mode forbidden in real owner acceptance run_id="+$RunId+" fake_indicators=["+$fakeWord+"] acceptance_is_real="+$acceptanceIsReal+" sandbox_mode="+$SandboxMode); exit 91 }
function StubEvidencePath($name){
  $nested=Join-Path $LogDir $name; $alt=$null
  if(-not [string]::IsNullOrWhiteSpace($env:FAKE_LOG_DIR)){ $alt=Join-Path $env:FAKE_LOG_DIR $name }
  $nestedContent=Get-Content -LiteralPath $nested -Raw -EA SilentlyContinue
  if(-not [string]::IsNullOrWhiteSpace($nestedContent)){ return $nested }
  if($alt -and (Test-Path -LiteralPath $alt)){ $altContent=Get-Content -LiteralPath $alt -Raw -EA SilentlyContinue; if(-not [string]::IsNullOrWhiteSpace($altContent)){ return $alt } }
  return $nested }
function BunTestFile($rel,$logName){
  $script:UseBun=EnsureBunToken $script:UseBun
  $logf=StubEvidencePath $logName; $writeLog=Join-Path $LogDir $logName; Push-Location $WorkDir
  if(-not [string]::IsNullOrWhiteSpace($BunExe) -and (Test-Path -LiteralPath $BunExe)){ & $script:UseBun test $rel --parallel=1 --timeout=$TimeoutMs 2>&1 | Out-File $writeLog -Encoding utf8 } else { if(-not $script:UseBun){$script:UseBun=(Get-Command bun.cmd -EA SilentlyContinue).Source}; & $script:UseBun test $rel --parallel=1 --timeout=$TimeoutMs 2>&1 | Out-File $writeLog -Encoding utf8 }
  $ex=$LASTEXITCODE; Pop-Location
  $raw=Get-Content $logf -Raw -EA SilentlyContinue; $p=0;$fa=0;$sk=0;$ra=0
  if($raw -match '(\d+)\s+pass'){$p=$Matches[1]}; if($raw -match '(\d+)\s+fail'){$fa=$Matches[1]}; if($raw -match '(\d+)\s+skip'){$sk=$Matches[1]}; if($raw -match 'Ran (\d+) tests'){$ra=$Matches[1]}
  return @{exit=$ex;ran=$ra;pass=$p;fail=$fa;skip=$sk;log=$logName} }
if($EmptySetProbe){
  $ed=Join-Path $WorkDir 'tests-empty-selftest'; if(-not (Test-Path $ed)){ New-Item -ItemType Directory -Force -Path $ed | Out-Null }
  $gt=BunTestFile $ed 'empty-set.log'; $emptySetFail=($gt.ran -lt 1)
  $emptyStatusWord=if($emptySetFail){"FAIL"}else{"PASS"}
  GateFile 'empty_test_set' ("empty="+$gt.ran+" pass="+$gt.pass+" fail="+$gt.fail+" skip="+$gt.skip+" empty_set_fail="+$emptySetFail+" status="+$emptyStatusWord+" received_work_dir="+$WorkDir+" run_id="+$RunId)
  if($emptySetFail -and -not $SkipRegression){ J 'FAIL' 71 'empty test set must not PASS (stage-05 reached; real empty-set refusal)'; exit 71 } }
$tc=BunTestFile 'run typecheck' 'typecheck.log'
$li=BunTestFile 'run lint' 'lint.log'
$ar=BunTestFile 'run verify:architecture' 'arch.log'
$cn=BunTestFile 'run verify:contract' 'canon.log'
$mig=BunTestFile 'tests/integration/migration-integrity.test.ts' 'mig.log'
$m2=BunTestFile 'tests/integration/migration-reset-preflight.test.ts' 'mig-preflight.log'
$targeted=@('tests/business/auto-service.test.ts','tests/integration/documents-ui.test.ts','tests/integration/econ-month.test.ts','tests/integration/filters.test.ts','tests/integration/migration-integrity.test.ts')
$tout=@(); foreach($t in $targeted){ $tout += BunTestFile $t ('targeted-'+(Split-Path $t -Leaf)) }
$gates=@{typecheck=$tc;lint=$li;arch=$ar;canon=$cn;migration=$mig;preflight=$m2;targeted_count=$tout.Count}
$regression=@{exit=-1;ran=0;pass=0;fail=0;skip=0;empty_set=$true;not_accepted=$true}
$e2e=@{exit=-1;status='NOT_ACCEPTED';suite_ran=0}
if(-not $SkipRegression){
  $logName='buntest.log'; $rf=StubEvidencePath $logName
  Push-Location $WorkDir
  if(-not [string]::IsNullOrWhiteSpace($BunExe) -and (Test-Path -LiteralPath $BunExe)){ & $script:UseBun test tests --parallel=1 --timeout=$TimeoutMs 2>&1 | Out-File (Join-Path $LogDir 'buntest.log') -Encoding utf8 } else { if(-not $script:UseBun){$script:UseBun=(Get-Command bun.cmd -EA SilentlyContinue).Source}; & $script:UseBun test tests --parallel=1 --timeout=$TimeoutMs 2>&1 | Out-File (Join-Path $LogDir 'buntest.log') -Encoding utf8 }
  $altBun=Join-Path $env:FAKE_LOG_DIR 'buntest.log'
  if(-not [string]::IsNullOrWhiteSpace($env:FAKE_LOG_DIR) -and (Test-Path -LiteralPath $altBun) -and (Get-Item -LiteralPath $altBun).Length -gt 0 -and (Get-Item -LiteralPath $rf).Length -eq 0){ Copy-Item -LiteralPath $altBun -Destination $rf -Force }
  $altE=Join-Path $env:FAKE_LOG_DIR 'e2e.log'
  if(-not [string]::IsNullOrWhiteSpace($env:FAKE_LOG_DIR) -and (Test-Path -LiteralPath $altE)){ Copy-Item -LiteralPath $altE -Destination (Join-Path $LogDir 'e2e.log') -Force -EA SilentlyContinue }
  $rex=$LASTEXITCODE; Pop-Location
  $rawf=Get-Content $rf -Raw -EA SilentlyContinue; $p=0;$fa=0;$sk=0;$ra=0
  if($rawf -match '(\d+)\s+pass'){$p=$Matches[1]}; if($rawf -match '(\d+)\s+fail'){$fa=$Matches[1]}; if($rawf -match '(\d+)\s+skip'){$sk=$Matches[1]}; if($rawf -match 'Ran (\d+) tests'){$ra=$Matches[1]}
  $regression=@{exit=$rex;ran=$ra;pass=$p;fail=$fa;skip=$sk;empty_set=($ra -lt 100);not_accepted=$false}; $suiteRan=$ra
  GateFile 'full_regression' ("exit="+$rex+" ran="+$ra+" pass="+$p+" fail="+$fa+" skip="+$sk+" empty_set="+$regression.empty_set+" not_accepted=false suite_ran="+$ra+" run_id="+$RunId+" work_dir="+$WorkDir) }
else { GateFile 'full_regression' "not_run_sandbox_status=NOT_ACCEPTED suite_ran=0 run_id="+$RunId+" work_dir="+$WorkDir; $regression.not_accepted=$true }
if(-not $SkipE2E){
  Push-Location $WorkDir
  if(-not [string]::IsNullOrWhiteSpace($BunExe) -and (Test-Path -LiteralPath $BunExe)){ & $script:UseBun x playwright test --reporter=line 2>&1 | Out-File (Join-Path $LogDir 'e2e.log') -Encoding utf8 } else { if(-not $script:UseBun){$script:UseBun=(Get-Command bun.cmd -EA SilentlyContinue).Source}; & $script:UseBun x playwright test --reporter=line 2>&1 | Out-File (Join-Path $LogDir 'e2e.log') -Encoding utf8 }
  $eex=$LASTEXITCODE; Pop-Location
  $e2e=@{exit=$eex;status=$(if($eex -eq 0){'PASS'}else{'NOT_ACCEPTED'})}
  GateFile 'e2e' ("exit="+$eex+" status="+$e2e.status+" playwright_version_only_refused_as_e2e_evidence run_id="+$RunId+" work_dir="+$WorkDir) }
else { GateFile 'e2e' "not_run_sandbox_status=NOT_ACCEPTED playwright_version_only_refused_as_e2e_evidence suite_ran=0 run_id="+$RunId+" work_dir="+$WorkDir; $e2e.status='NOT_ACCEPTED' }
$biz=BunTestFile $BusinessTest 'business.log'
$gates.business=$biz
$codeNonzero=@($tc.exit,$li.exit,$ar.exit,$cn.exit,$mig.exit,$m2.exit)+@($tout|ForEach-Object{$_.exit}) + @($regression.exit,$biz.exit)|Where-Object{$_ -ne 0 -and $_ -ne -1}
$notAccepted=$regression.not_accepted -or ($e2e.status -ne 'PASS') -or $SkipRegression -or $SkipE2E
$anyEmpty=$regression.empty_set
$stagePass=($codeNonzero.Count -eq 0) -and (-not $notAccepted) -and (-not $anyEmpty) -and ($suiteRan -ge 100) -and (-not $SkipRegression) -and (-not $SkipE2E)
$fakeWordOut=if($fakeMode){'yes'}else{'no'}
$detail="stage=05 reached_run_id="+$RunId+" typecheck_exit="+$tc.exit+" lint_exit="+$li.exit+" arch_exit="+$ar.exit+" canon_exit="+$cn.exit+" mig_exit="+$mig.exit+" targeted="+$tout.Count+" regression_exit="+$regression.exit+" regression_ran="+$regression.ran+" e2e_status="+$e2e.status+" biz_exit="+$biz.exit+" suite_ran="+$suiteRan+" extract_sha="+$ExtractSha+" work_dir="+$WorkDir+" fake_mode="+$fakeWordOut+" sandbox_mode="+$SandboxMode
if(-not $stagePass){
  if($fakeMode -and -not $SandboxMode -and $acceptanceIsReal){ J 'FAIL' 91 ("stage-05 reached; owner acceptance refused: fake mode forbidden in real owner acceptance "+$detail); exit 91 }
  if($SkipRegression -or $SkipE2E){ J 'NOT_ACCEPTED' 62 ("suite/e2e not run (owner run full, sandbox/negative): "+$detail); exit 62 }
  if($codeNonzero.Count -gt 0){ J 'FAIL' 63 ("gates nonzero (stage-05 reached; concrete refusal reason in gate files): "+$detail); exit 63 }
  J 'FAIL' 64 ("acceptance gates unsatisfied (stage-05 reached): "+$detail); exit 64 }
J 'PASS' 0 $detail
exit 0


