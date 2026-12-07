$sa = 'C:\Bases1C\vitauto-standalone'
if(-not (Test-Path $sa)){ $sa = Join-Path 'C:\Bases1C\vitauto1c' 'vitauto-standalone' }
$log = Join-Path $sa 'logs-10.19-sandbox\cleaninstall-cache.log'
New-Item -ItemType Directory -Force -Path (Split-Path $log) | Out-Null
$refCache = Join-Path $env:USERPROFILE '.bun\install\cache'
$wrCache = 'C:\Bases1C\vitauto1c\.bun-install-cache'
"ref_cache_readable=$(Test-Path "$refCache\*")" | Add-Content $log -Encoding utf8
if(Test-Path $wrCache){ Remove-Item -Recurse -Force $wrCache -EA SilentlyContinue }
New-Item -ItemType Directory -Force -Path $wrCache | Out-Null
if(Test-Path $refCache){ Copy-Item -Path "$refCache\*" -Destination $wrCache -Recurse -Force -EA SilentlyContinue }
"writable_cache_probe=" + (Test-Path (Join-Path $wrCache 'probe')) | Add-Content $log -Encoding utf8
try { New-Item -ItemType Directory -Force -Path (Join-Path $wrCache 'probe') -EA Stop | Out-Null; "writable_cache=OK"; Remove-Item (Join-Path $wrCache 'probe') -Force -EA SilentlyContinue } catch { "writable_cache=DENIED" }
$nm = Join-Path $sa 'node_modules'
$prev = Join-Path $sa 'node_modules.prev-isolated'
if(Test-Path $prev){ Remove-Item -Recurse -Force $prev -EA SilentlyContinue }
if(Test-Path $nm){ Move-Item -LiteralPath $nm -Destination $prev -Force }
"empty_before=$((Get-ChildItem $nm -Force -EA SilentlyContinue|Measure-Object).Count -eq 0)" | Add-Content $log -Encoding utf8
$env:BUN_INSTALL_CACHE = $wrCache
$env:BUN_INSTALL = 'C:\Bases1C\vitauto1c\.bun-install'
Push-Location $sa
bun install --frozen-lockfile 2>&1 | Add-Content $log -Encoding utf8
"clean_install_exit=BUN=$LASTEXITCODE" | Add-Content $log -Encoding utf8
Pop-Location
$nm = Join-Path $sa 'node_modules'
"node_modules_dirs=$((Get-ChildItem $nm -Directory -EA SilentlyContinue|Measure-Object).Count)" | Add-Content $log -Encoding utf8
"drizzle_resolves=$(Test-Path "$nm\drizzle-orm\package.json")" | Add-Content $log -Encoding utf8
"hono_resolves=$(Test-Path "$nm\hono\package.json")" | Add-Content $log -Encoding utf8
$lk = git -C $sa status --porcelain -- bun.lock
"lockfile_unchanged=$([string]::IsNullOrWhiteSpace($lk))" | Add-Content $log -Encoding utf8
git -C $sa rev-parse HEAD | Out-Null
"standalone_head_ok=$LASTEXITCODE" | Add-Content $log -Encoding utf8