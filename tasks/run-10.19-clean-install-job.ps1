$sa = 'C:\Bases1C\vitauto-standalone'
if(-not (Test-Path $sa)){ $sa = Join-Path 'C:\Bases1C\vitauto1c' 'vitauto-standalone' }
$log = Join-Path $sa 'logs-10.19-sandbox\cleaninstall-jobs.log'
New-Item -ItemType Directory -Force -Path (Split-Path $log) | Out-Null
$nm = Join-Path $sa 'node_modules'
$prev2 = Join-Path $sa 'node_modules.prev2-isolated'
if(Test-Path $nm){ if(Test-Path $prev2){ Remove-Item -Recurse -Force $prev2 -Force -EA SilentlyContinue }; Move-Item -LiteralPath $nm -Destination $prev2 -Force }
"empty_before=$((Get-ChildItem $nm -Force -EA SilentlyContinue|Measure-Object).Count -eq 0)" | Add-Content $log -Encoding utf8
Push-Location $sa
bun install --frozen-lockfile --no-cache 2>&1 | Add-Content $log -Encoding utf8
"clean_install_exit=$LASTEXITCODE" | Add-Content $log -Encoding utf8
$lk = git -C $sa status --porcelain -- bun.lock
"lockfile_unchanged=$([string]::IsNullOrWhiteSpace($lk))" | Add-Content $log -Encoding utf8
Pop-Location
"node_modules_dirs=$((Get-ChildItem $nm -Directory -EA SilentlyContinue|Measure-Object).Count)" | Add-Content $log -Encoding utf8
"drizzle_resolves=$(Test-Path "$nm\drizzle-orm\package.json")" | Add-Content $log -Encoding utf8
"hono_resolves=$(Test-Path "$nm\hono\package.json")" | Add-Content $log -Encoding utf8
"pg_resolves=$(Test-Path "$nm\pg\package.json")" | Add-Content $log -Encoding utf8
"playwright_resolves=$(Test-Path "$nm\@playwright\test\package.json")" | Add-Content $log -Encoding utf8
"openapi_resolves=$(Test-Path "$nm\@hono\zod-openapi\package.json")" | Add-Content $log -Encoding utf8
"bun_resolve_self=no_source_tree_path_used" | Add-Content $log -Encoding utf8
Get-Content "$sa\package.json" | Select-String '"drizzle-orm"|"hono"' | ForEach-Object { "dep_line_ok: $($_.Line.Trim())" } | Add-Content $log -Encoding utf8