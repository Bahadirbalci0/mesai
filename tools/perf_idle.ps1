param([string]$PathLike = "*rtarget\release*", [int]$Settle = 45, [int]$Dur = 60)
Start-Sleep -Seconds $Settle
$app = Get-Process mesai | Where-Object { $_.Path -like $PathLike }
$wv = Get-CimInstance Win32_Process -Filter "Name='msedgewebview2.exe'" | Where-Object { $_.CommandLine -like "*bahadirbalci0.mesai*" }
$ids = @($app.Id) + @($wv | ForEach-Object { $_.ProcessId })
$t0 = @{}; foreach ($i in $ids) { $t0[$i] = (Get-Process -Id $i).TotalProcessorTime.TotalMilliseconds }
Start-Sleep -Seconds $Dur
$tot = 0; $ws = 0; $pv = 0
foreach ($i in $ids) { $p = Get-Process -Id $i -ErrorAction SilentlyContinue; if (-not $p) { continue }
  $c = ($wv | Where-Object ProcessId -eq $i).CommandLine
  $type = if ($i -eq $app.Id) { "app" } elseif ($c -match "--type=([a-z-]+)") { $Matches[1] } else { "browser" }
  $cpu = ($p.TotalProcessorTime.TotalMilliseconds - $t0[$i]) / ($Dur * 10); $tot += $cpu; $ws += $p.WorkingSet64; $pv += $p.PrivateMemorySize64
  "{0,-16} cpu {1,5:N2}% core  ws {2,4:N0} MB  private {3,4:N0} MB" -f $type, $cpu, ($p.WorkingSet64 / 1MB), ($p.PrivateMemorySize64 / 1MB) }
$cores = (Get-CimInstance Win32_Processor | Measure-Object NumberOfLogicalProcessors -Sum).Sum
"TOTAL cpu {0:N2}% of one core = {1:N3}% of machine ({4} threads); ws {2:N0} MB, private {3:N0} MB" -f $tot, ($tot / $cores), ($ws / 1MB), ($pv / 1MB), $cores
