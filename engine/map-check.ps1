<#
  What today's map costs on a real Windows computer: whether an engine of our own could win anything a person notices.
  It starts the installed app twice with a folder of its own, looks at Settings, then for two minutes moves Radar's map and lets
  the loop play in turn, and writes a report. It sends nothing anywhere; the app itself loads its weather as always.

  THE BAR, set before anybody ran it. No engine is worth building if in both runs
    1. fewer than 1 in 100 frames are missed at the screen's own rate, and
    2. the page's and the graphics process hold less than 150 MB more on Radar than on Settings (private working set, as the
       Task Manager shows it). What's on the graphics card is told beside it and doesn't count: an engine needs its pictures there too.
#>
function Invoke-MapCheck {
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Threading.Thread]::CurrentThread.CurrentCulture = [Globalization.CultureInfo]::InvariantCulture
$seconds = 120
$own = Join-Path ([IO.Path]::GetTempPath()) ('storm-map-check-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
$report = Join-Path ([Environment]::GetFolderPath('Desktop')) 'storm-map-check.txt'
$lines = New-Object Collections.Generic.List[string]
$state = @{ app = $null; ws = $null; n = 0 }
function Say([string]$t) { $lines.Add($t); Write-Host $t }

if (-not ('StormCheck.Win' -as [type])) { Add-Type -Namespace StormCheck -Name Win -MemberDefinition @'
[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int n);
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint f);
[DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern bool EnumDisplaySettingsW(string d, int n, ref Mode m);
[StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] public struct Mode {
  [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string name; public ushort spec, driver, size, extra; public uint fields;
  public int x, y; public uint orientation, fixedOutput; public short color, duplex, yres, tt, collate;
  [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string form; public ushort logPixels; public uint bits, width, height, flags, rate;
  public uint a, b, c, d, e, f, g, h; }
'@ }

# The page's side. The map isn't offered by the page: it's found where React keeps it.
$inPage = @'
(() => {
  if (window.__check) return;
  const C = window.__check = { scan: null, first: null, map: null };
  const draw = CanvasRenderingContext2D.prototype.drawImage;
  CanvasRenderingContext2D.prototype.drawImage = function (...a) { if (C.scan === null && this.canvas.dataset && this.canvas.dataset.openingPicture === "scan") C.scan = performance.now(); return draw.apply(this, a); };
  C.find = () => {
    if (C.map && C.map.style && C.map._canvas.isConnected) return C.map;
    const seen = new Set();
    const look = (v, d) => { if (!v || typeof v !== "object" || seen.has(v) || d > 3) return null; seen.add(v); if (v.painter && v.style && v._canvas) return v; if (v instanceof Node || Array.isArray(v)) return null; for (const k of Object.keys(v).slice(0, 40)) { let x; try { x = v[k]; } catch { continue; } const r = look(x, d + 1); if (r) return r; } return null; };
    for (const c of document.querySelectorAll(".maplibregl-map")) for (let e = c, i = 0; e && i < 14; e = e.parentElement, i++) {
      const k = Object.keys(e).find((k) => k.startsWith("__reactFiber"));
      for (let f = k && e[k], d = 0; f && d < 40; f = f.return, d++) for (let h = f.memoizedState, n = 0; h && n < 60; h = h.next, n++) { const m = look(h.memoizedState, 0) || look(h.queue && h.queue.lastRenderedState, 1); if (m) return (C.map = m); }
    }
    return null;
  };
  const frames = (m) => m.style._order.filter((l) => l.startsWith("radar-lyr-"));
  const tiles = (m, l) => { const t = m.style.tileManagers["radar-src-" + l.slice(10)]; return t ? t.getIds().map((i) => t.getTileByID(i)) : []; };
  const whole = (m, l) => { const t = tiles(m, l); return t.length > 0 && t.every((x) => x.state === "loaded" || x.state === "errored"); };
  C.watch = () => { const at = setInterval(() => { const m = document.querySelector("canvas.maplibregl-canvas") && C.find(); if (!m || !m.style) return; const l = frames(m).find((l) => m.getPaintProperty(l, "raster-opacity") > 0.05); if (l && whole(m, l)) { clearInterval(at); requestAnimationFrame(() => (C.first = performance.now())); } }, 100); };
  C.ready = async (ms) => { const end = performance.now() + ms; for (;;) { const m = C.find(); if (m && m.style && frames(m).length > 3 && frames(m).every((l) => whole(m, l))) return true; if (performance.now() > end) return false; await new Promise((r) => setTimeout(r, 300)); } };
  C.play = () => { const b = [...document.querySelectorAll("button")].find((b) => /^Play radar loop/.test(b.getAttribute("aria-label") || "")); if (b) b.click(); return !![...document.querySelectorAll("button")].find((b) => /^Pause radar loop/.test(b.getAttribute("aria-label") || "")) || !!b; };
  C.beat = (ms) => new Promise((ok) => { const d = []; let last; const end = performance.now() + ms; const f = (t) => { if (last !== undefined) d.push(t - last); last = t; if (performance.now() < end) requestAnimationFrame(f); else ok(d.sort((a, b) => a - b)[d.length >> 1] || 0); }; requestAnimationFrame(f); });
  C.move = async (ms, rate) => {
    const m = C.find(); if (!m) return null;
    const spent = [], gaps = [], moving = [], playing = [], render = m._render; let on = true, moves = true, last, seen = new Set(), before = "";
    m._render = function (...a) { const t = performance.now(); try { return render.apply(this, a); } finally { spent.push(performance.now() - t); } };
    const f = (t) => { if (last !== undefined) { gaps.push(t - last); (moves ? moving : playing).push(t - last); } last = t; for (const l of frames(m)) if (m.getPaintProperty(l, "raster-opacity") > 0.05 && l !== before) { seen.add(l); before = l; } if (on) requestAnimationFrame(f); };
    requestAnimationFrame(f);
    const end = performance.now() + ms, way = [[600, 0], [0, 350], [-600, 0], [0, -350]];
    // Once around, then a rest of the same length: the app holds the loop while the map moves.
    for (let i = 0; performance.now() < end; i++) { moves = true; await new Promise((ok) => { const to = setTimeout(ok, 4000); m.once("moveend", () => { clearTimeout(to); ok(); }); m.panBy(way[i % 4], { duration: 2500, easing: (x) => x, essential: true }); });
      if (i % 4 === 3) { moves = false; await new Promise((ok) => setTimeout(ok, 10000)); } }
    on = false; delete m._render;
    const p = 1000 / rate, lost = (a) => a.reduce((n, g) => n + Math.max(0, Math.round(g / p) - 1), 0), dues = (a) => a.reduce((n, g) => n + g, 0) / p, share = (a) => 100 * lost(a) / (dues(a) || 1), missed = lost(gaps), due = dues(gaps);
    const at = (a, q) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * q))] || 0; };
    const all = frames(m).flatMap((l) => tiles(m, l)).filter((t) => t.texture);
    return { due: Math.round(due), missed, longest: Math.max(0, ...gaps), moving: share(moving), playing: share(playing), late: at(gaps, 0.99), drawn: spent.length, mean: spent.reduce((a, b) => a + b, 0) / (spent.length || 1), p95: at(spent, 0.95), most: Math.max(0, ...spent), shown: seen.size, loop: frames(m).length, tiles: all.length, rain: all.filter((t) => t.texture.size && t.texture.size[0] > 1).length, canvas: m._canvas.width + " x " + m._canvas.height };
  };
  C.card = () => { const g = document.createElement("canvas").getContext("webgl2"); if (!g) return "no WebGL"; const x = g.getExtension("WEBGL_debug_renderer_info"); const r = x ? g.getParameter(x.UNMASKED_RENDERER_WEBGL) : "not told"; const l = g.getExtension("WEBGL_lose_context"); if (l) l.loseContext(); return r; };
  if (location.pathname === "/") C.watch();
})();
'@

function Ask([string]$method, $params = @{}, [int]$within = 30) {
  $state.n++; $id = $state.n
  $bytes = [Text.Encoding]::UTF8.GetBytes((@{ id = $id; method = $method; params = $params } | ConvertTo-Json -Depth 6 -Compress))
  $none = [Threading.CancellationToken]::None
  [void]$state.ws.SendAsync((New-Object ArraySegment[byte] (, $bytes)), 'Text', $true, $none).Wait(10000)
  $end = (Get-Date).AddSeconds($within)
  while ($true) {
    $text = New-Object IO.MemoryStream
    do {
      $buffer = New-Object byte[] 65536
      $got = $state.ws.ReceiveAsync((New-Object ArraySegment[byte] (, $buffer)), $none)
      $left = [int][Math]::Max(1, ($end - (Get-Date)).TotalMilliseconds)
      if (-not $got.Wait($left)) { throw "The app didn't answer in time ($method)" }
      $text.Write($buffer, 0, $got.Result.Count)
    } while (-not $got.Result.EndOfMessage)
    $m = [Text.Encoding]::UTF8.GetString($text.ToArray()) | ConvertFrom-Json
    if ($m.id -eq $id) { if ($m.error) { throw "$method : $($m.error.message)" }; return $m.result }
  }
}
function Js([string]$code, [int]$within = 30) {
  $r = Ask 'Runtime.evaluate' @{ expression = $code; awaitPromise = $true; returnByValue = $true } $within
  if ($r.exceptionDetails) { throw "In the page: $($r.exceptionDetails.exception.description)" }
  return $r.result.value
}
function Stop-App {
  $ErrorActionPreference = 'Continue'   # taskkill grumbles about what has ended already
  if ($state.ws) { try { $state.ws.Dispose() } catch {}; $state.ws = $null }
  if ($state.app) { & "$env:SystemRoot\System32\taskkill.exe" /F /T /PID $state.app.Id 2>&1 | Out-Null; $state.app = $null; Start-Sleep 2 }
}
function Start-App([string]$exe) {
  $l = New-Object Net.Sockets.TcpListener ([Net.IPAddress]::Loopback, 0); $l.Start(); $port = $l.LocalEndpoint.Port; $l.Stop()
  # The port is on this computer's own address only and ends with the app. Without GitHub the app can't look for an update meanwhile.
  $state.app = Start-Process -FilePath $exe -PassThru -ArgumentList @("--user-data-dir=`"$own`"", "--remote-debugging-port=$port", '--remote-debugging-address=127.0.0.1', '--host-resolver-rules="MAP github.com ~NOTFOUND , MAP api.github.com ~NOTFOUND"')
  $page = $null
  for ($i = 0; $i -lt 180 -and -not $page; $i++) {
    Start-Sleep -Milliseconds 500
    if ($state.app.HasExited) { $state.app = $null; throw 'The app ended by itself' }
    try { $page = @((Invoke-WebRequest -UseBasicParsing "http://127.0.0.1:$port/json/list" -TimeoutSec 3).Content | ConvertFrom-Json) | ForEach-Object { $_ } | Where-Object { $_.type -eq 'page' -and $_.url -like 'https://*stormcentralwx.com*' } | Select-Object -First 1 } catch {}
  }
  if (-not $page) { throw "The app's page didn't open" }
  $state.ws = New-Object Net.WebSockets.ClientWebSocket
  if (-not $state.ws.ConnectAsync([uri]$page.webSocketDebuggerUrl, [Threading.CancellationToken]::None).Wait(10000)) { throw "The app's page didn't answer" }
  [void](Ask 'Page.enable'); [void](Ask 'Page.addScriptToEvaluateOnNewDocument' @{ source = $inPage })
  Show-App
  return ([uri]$page.url).GetLeftPart('Authority')
}
function Show-App { $p = Get-Process -Id $state.app.Id; if ($p.MainWindowHandle -ne 0) { [void][StormCheck.Win]::ShowWindow($p.MainWindowHandle, 3); [void][StormCheck.Win]::SetForegroundWindow($p.MainWindowHandle) } }
function Get-Mine {
  $all = Get-CimInstance Win32_Process -Property ProcessId, ParentProcessId, CommandLine
  $ids = @([int]$state.app.Id)
  do { $more = @($all | Where-Object { $ids -contains [int]$_.ParentProcessId -and $ids -notcontains [int]$_.ProcessId } | ForEach-Object { [int]$_.ProcessId }); $ids += $more } while ($more.Count)
  return $all | Where-Object { $ids -contains [int]$_.ProcessId }
}
function On-Card { $by = @{}; try { Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUProcessMemory | ForEach-Object { if ($_.Name -match '^pid_(\d+)') { $by[[int]$Matches[1]] += $_.DedicatedUsage / 1MB } } } catch {}; return $by }
function Get-Memory {
  1..3 | ForEach-Object { [void](Ask 'HeapProfiler.collectGarbage'); Start-Sleep -Milliseconds 700 }
  $ws = @{}; Get-CimInstance Win32_PerfRawData_PerfProc_Process | ForEach-Object { $ws[[int]$_.IDProcess] = $_.WorkingSetPrivate / 1MB }
  $card = On-Card; $m = @{ page = 0; graphics = 0; all = 0; card = $null }
  foreach ($p in Get-Mine) {
    $id = [int]$p.ProcessId; $m.all += $ws[$id]
    if ($p.CommandLine -match '--type=renderer') { $m.page += $ws[$id] }
    if ($p.CommandLine -match '--type=gpu-process') { $m.graphics += $ws[$id] }
    if ($card.ContainsKey($id)) { $m.card += $card[$id] }
  }
  return $m
}
function Say-Memory([string]$what, $m) { $c = if ($null -eq $m.card) { 'not told by Windows' } else { '{0:0} MB' -f $m.card }; Say ('  Memory on {0}: page {1:0} MB, graphics process {2:0} MB, whole app {3:0} MB; on the graphics card {4}' -f $what, $m.page, $m.graphics, $m.all, $c) }

try {
  if ($env:OS -ne 'Windows_NT') { throw 'This is for Windows' }
  Write-Host "`nStorm Central, map check. About seven minutes. Its window opens twice: please leave the mouse and keyboard alone.`n" -ForegroundColor Cyan
  $exe = Join-Path $env:LOCALAPPDATA 'Programs\stormcentral-desktop\StormCentral.exe'
  if (-not (Test-Path $exe)) { throw "The app isn't where its installer puts it (from the Microsoft Store it can't be measured like this)" }
  [void][StormCheck.Win]::SetThreadExecutionState(2147483651L)   # the screen stays on while this runs
  $mode = New-Object StormCheck.Win+Mode; $mode.size = [Runtime.InteropServices.Marshal]::SizeOf($mode)
  [void][StormCheck.Win]::EnumDisplaySettingsW([NullString]::Value, -1, [ref]$mode); $rate = [double]$mode.rate

  Say "STORM CENTRAL MAP CHECK $((Get-Date).ToString('yyyy-MM-dd HH:mm'))"
  Say "App $((Get-Item $exe).VersionInfo.ProductVersion), Windows $([Environment]::OSVersion.Version)"
  Say "Processor: $((Get-CimInstance Win32_Processor | Select-Object -First 1).Name.Trim()), memory $([Math]::Round((Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory / 1GB)) GB"
  foreach ($g in Get-CimInstance Win32_VideoController) { Say "Graphics: $($g.Name), driver $($g.DriverVersion)" }
  Say "Main screen: $($mode.width) x $($mode.height) at $($mode.rate) Hz"

  # What else is busy: programs' names only.
  $names = @{}; Get-Process | ForEach-Object { $names[$_.Id] = $_.ProcessName }
  $busy = @{}; $cores = [Environment]::ProcessorCount
  Get-CimInstance Win32_PerfFormattedData_PerfProc_Process | Where-Object { $_.Name -notin '_Total', 'Idle' -and $_.IDProcess -ne $PID -and $_.PercentProcessorTime / $cores -ge 5 } | ForEach-Object { $busy[($_.Name -replace '#\d+$')] += @("$([Math]::Round($_.PercentProcessorTime / $cores))% of the processor") }
  $use = @{}; try { Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine | ForEach-Object { if ($_.Name -match '^pid_(\d+)') { $use[[int]$Matches[1]] += $_.UtilizationPercentage } } } catch {}
  foreach ($k in $use.Keys) { if ($use[$k] -ge 5 -and $names[$k]) { $busy[$names[$k]] += @("$($use[$k])% of the graphics card") } }
  $held = On-Card; foreach ($k in $held.Keys) { if ($held[$k] -ge 300 -and $names[$k]) { $busy[$names[$k]] += @(('{0:0} MB on the graphics card' -f $held[$k])) } }
  Say ('Also busy: ' + $(if ($busy.Count) { ($busy.Keys | Sort-Object | ForEach-Object { "$_ ($($busy[$_] -join ', '))" }) -join '; ' } else { 'nothing' }))

  # A place of the check's own, once: from then on both runs find the same.
  Write-Host "`nGetting ready..."
  $site = Start-App $exe
  for ($i = 0; $i -lt 60 -and -not (Js '!!localStorage.getItem("stormcentral:v1")'); $i++) { Start-Sleep -Milliseconds 500 }
  [void](Js '(() => { const s = JSON.parse(localStorage.getItem("stormcentral:v1") || "{\"state\":{},\"version\":1}"); Object.assign(s.state, { mode: "severe", placeAsked: true, location: { lat: 36.154, lon: -95.9928, name: "Tulsa, OK", source: "search", country: "US" } }); localStorage.setItem("stormcentral:v1", JSON.stringify(s)); return 1; })()')
  [void](Ask 'Page.navigate' @{ url = "$site/?mode=severe" }); Start-Sleep 12
  Say "The page draws with: $(Js '__check.card()')"
  Stop-App

  $runs = @()
  foreach ($run in 1, 2) {
    Say "`nRUN $run"
    [void](Start-App $exe)
    [void](Ask 'Page.navigate' @{ url = "$site/settings" }); Start-Sleep 15; Show-App
    $beat = [double](Js '__check.beat(3000)')
    $hz = $rate; if ($beat -gt 0 -and [Math]::Abs(1000 / $beat - $rate) / [Math]::Max(1, $rate) -gt 0.1) { $hz = 1000 / $beat }
    $calm = Get-Memory; Say-Memory 'Settings' $calm
    [void](Ask 'Page.navigate' @{ url = "$site/?mode=severe" }); Start-Sleep 1
    for ($i = 0; $i -lt 120 -and $null -eq (Js '__check.first'); $i++) { Start-Sleep -Milliseconds 500 }
    $scan = Js '__check.scan'; $first = Js '__check.first'
    $whole = Js '__check.ready(45000)' 60; $plays = Js '__check.play()'
    Start-Sleep 5; Show-App; Write-Host "  The map moves and the loop plays, for two minutes..."
    $r = Js "__check.move($($seconds * 1000), $hz).then((r) => JSON.stringify(r))" ($seconds + 60) | ConvertFrom-Json
    if (-not $r) { throw 'No map to measure' }
    Start-Sleep 5; $radar = Get-Memory; Say-Memory 'Radar' $radar
    $more = $radar.page + $radar.graphics - $calm.page - $calm.graphics; $share = 100 * $r.missed / [Math]::Max(1, $r.due)
    Say ('  Radar holds {0:0} MB more than Settings (page and graphics process)' -f $more)
    Say ('  First radar picture: {0} after the page was asked for; on the map itself: {1}' -f $(if ($null -eq $scan) { 'not seen before the map' } else { '{0:0.0} s' -f ($scan / 1000) }), $(if ($null -eq $first) { 'not within a minute' } else { '{0:0.0} s' -f ($first / 1000) }))
    Say ('  Frames at {0:0.0} Hz: {1} due, {2} missed ({3:0.00}%), 99 of 100 within {4:0.0} ms, longest {5:0} ms; missed while it moves {6:0.00}%, while the loop plays {7:0.00}%' -f $hz, $r.due, $r.missed, $share, $r.late, $r.longest, $r.moving, $r.playing)
    Say ('  MapLibre per frame: {0:0.0} ms on average, 95 of 100 within {1:0.0} ms, longest {2:0} ms ({3} drawn)' -f $r.mean, $r.p95, $r.most, $r.drawn)
    Say ('  Map {0} pixels; loop of {1} pictures, {2} of them shown, all there before it began: {3}, playing: {4}; {5} radar tiles, {6} with rain' -f $r.canvas, $r.loop, $r.shown, $whole, $plays, $r.tiles, $r.rain)
    if ([Math]::Abs($hz - $rate) -gt 0.5) { Say ('  (The screen says {0} Hz, but a page at rest gets {1:0.0}: counted by that.)' -f $rate, $hz) }
    $runs += [pscustomobject]@{ smooth = $share -lt 1; small = $more -lt 150 }
    Stop-App
  }
  $ok = @($runs | Where-Object { $_.smooth -and $_.small }).Count
  Say "`nThe bar set beforehand: under 1% of the frames missed, and under 150 MB more than on Settings."
  foreach ($i in 0, 1) { Say ('  Run {0}: frames {1}, memory {2}' -f ($i + 1), $(if ($runs[$i].smooth) { 'under it' } else { 'OVER IT' }), $(if ($runs[$i].small) { 'under it' } else { 'OVER IT' })) }
  Say $(if ($ok -eq 2) { "Both runs are under it: today's map leaves nothing worth an engine of our own here." } else { 'Not both runs are under it: an engine of our own stays open.' })
} catch {
  Say "`nIT DIDN'T FINISH: $($_.Exception.Message) (line $($_.InvocationInfo.ScriptLineNumber))"
} finally {
  Stop-App
  try { [void][StormCheck.Win]::SetThreadExecutionState(2147483648L) } catch {}
  for ($i = 0; $i -lt 10 -and (Test-Path $own); $i++) { try { Remove-Item -LiteralPath $own -Recurse -Force -ErrorAction Stop } catch { Start-Sleep 1 } }
  if (Test-Path $own) { $lines.Add("(A folder of this check couldn't be removed: storm-map-check-... in the temporary files.)") }
  $text = ($lines -join "`r`n").Replace($env:USERPROFILE, '~')
  [IO.File]::WriteAllText($report, $text + "`r`n")
  if (-not $env:GITHUB_ACTIONS) { Start-Process notepad.exe -ArgumentList "`"$report`"" }
  Write-Host "`nDone. The report is on your desktop: storm-map-check.txt" -ForegroundColor Cyan
}
}
Invoke-MapCheck
