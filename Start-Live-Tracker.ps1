param([switch]$NoBrowser)
$ErrorActionPreference = 'Stop'
$port = 8765
$origin = "http://127.0.0.1:$port"
$listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback,$port)
$utf8 = [Text.UTF8Encoding]::new($false)
$page = [IO.File]::ReadAllBytes((Join-Path $PSScriptRoot 'index.html'))
$readerPath = Join-Path $PSScriptRoot 'Read-Profile.ps1'
$resultPath = [IO.Path]::GetTempFileName()
$errorPath = [IO.Path]::GetTempFileName()
$snapshot = $null
$issue = $null
$job = $null
$account = $null
$cached = @{}
$lastAttempt = [DateTimeOffset]::MinValue

function Send-Response($stream, $code, $contentType, [byte[]]$body) {
  $labels = @{200='OK'; 400='Bad Request'; 403='Forbidden'; 404='Not Found'}
  $headers = "HTTP/1.1 $code $($labels[$code])`r`nContent-Type: $contentType`r`nContent-Length: $($body.Length)`r`nCache-Control: no-store`r`nConnection: close`r`n`r`n"
  $encoded = $utf8.GetBytes($headers)
  $stream.Write($encoded,0,$encoded.Length)
  if ($body.Length) { $stream.Write($body,0,$body.Length) }
}

try {
  try { $listener.Start() }
  catch { throw "Could not start on $origin. Close any older tracker window and try again." }
  Write-Host "Dashboard: $origin"
  Write-Host 'Keep this window open while the dashboard is syncing.'
  if (!$NoBrowser) {
    try { Start-Process $origin -ErrorAction Stop } catch { }
  }
  while ($true) {
    if ($job -and $job.HasExited) {
      try {
        $workerOutput = Get-Content -LiteralPath $resultPath -Raw
        if (!$workerOutput) {
          $workerError = Get-Content -LiteralPath $errorPath -Raw
          if (!$workerError) { $workerError = 'The refresh helper exited without a result.' }
          throw $workerError
        }
        $result = $workerOutput | ConvertFrom-Json
        if (!$result.updatedAt -or !$result.records) { throw 'No snapshot was returned.' }
        $snapshot = $result
        Write-Host ("Updated: {0:N0} points at {1}" -f $snapshot.points,(Get-Date -Format 'HH:mm:ss'))
      } catch {
        Write-Warning $_.Exception.Message
        $issue = 'Challenges.lol could not be refreshed. Showing the last available progress.'
      } finally {
        $job.Dispose()
        $job = $null
      }
    }
    if (!$listener.Pending()) {
      Start-Sleep -Milliseconds 100
      continue
    }
    $connection = $listener.AcceptTcpClient()
    try {
      $connection.ReceiveTimeout = 1500
      $connection.SendTimeout = 1500
      $stream = $connection.GetStream()
      $buffer = [IO.MemoryStream]::new()
      try {
        $ending = 0
        while ($buffer.Length -lt 8192) {
          $byte = $stream.ReadByte()
          if ($byte -lt 0) { break }
          $buffer.WriteByte($byte)
          if (($ending -in 0,2 -and $byte -eq 13) -or ($ending -in 1,3 -and $byte -eq 10)) { $ending++ }
          elseif ($byte -eq 13) { $ending = 1 }
          else { $ending = 0 }
          if ($ending -eq 4) { break }
        }
        $lines = $utf8.GetString($buffer.ToArray()) -split "`r`n"
      } finally { $buffer.Dispose() }
      if ($ending -ne 4 -or $lines[0] -notmatch '^(GET|POST) (/[^ ]*) HTTP/1\.[01]$') {
        Send-Response $stream 400 'text/plain' @()
        continue
      }
      $method, $route = $Matches[1], $Matches[2]
      $headers = @{}
      foreach ($line in ($lines | Select-Object -Skip 1)) {
        if ($line -match '^([^:]+):\s*(.*?)\s*$') { $headers[$Matches[1]] = $Matches[2] }
      }
      if ($headers['Host'] -ne "127.0.0.1:$port") {
        Send-Response $stream 403 'text/plain' @()
      } elseif ($route -eq '/' -and $method -eq 'GET') {
        Send-Response $stream 200 'text/html; charset=utf-8' $page
      } elseif ($route.StartsWith('/live?riotId=',[StringComparison]::Ordinal)) {
        if ($headers['X-Dashboard'] -ne '1' -or ($headers['Origin'] -and $headers['Origin'] -ne $origin)) {
          Send-Response $stream 403 'text/plain' @()
          continue
        }
        $requested = [uri]::UnescapeDataString($route.Substring('/live?riotId='.Length)).Trim()
        if ($requested -notmatch '^[^#\p{C}]{1,32}#[\p{L}\p{N}]{2,8}$') {
          Send-Response $stream 400 'text/plain' @()
          continue
        }
        if ($job -and $account -ne $requested) {
          $queued = $utf8.GetBytes((ConvertTo-Json -Compress -Depth 10 @{
            snapshot=$cached[$requested].snapshot; refreshing=$true; nextManualAt=0
          }))
          Send-Response $stream 200 'application/json; charset=utf-8' $queued
          continue
        }
        if ($account -ne $requested) {
          if ($account) { $cached[$account] = @{snapshot=$snapshot; issue=$issue; lastAttempt=$lastAttempt} }
          $account = $requested
          $snapshot = $cached[$requested].snapshot
          $issue = $cached[$requested].issue
          $lastAttempt = if ($cached.ContainsKey($requested)) { $cached[$requested].lastAttempt } else { [DateTimeOffset]::MinValue }
        }
        $cadence = if ($method -eq 'POST') { 1 } else { 10 }
        $now = [DateTimeOffset]::UtcNow
        if (!$job -and ($now - $lastAttempt).TotalMinutes -ge $cadence) {
          $lastAttempt = $now
          $issue = $null
          try {
            $token = [Convert]::ToBase64String($utf8.GetBytes($account))
            $job = Start-Process -FilePath (Join-Path $PSHOME 'powershell.exe') -ArgumentList @(
              '-NoLogo','-NoProfile','-ExecutionPolicy','RemoteSigned','-File',('"' + $readerPath + '"'),'-RiotIdToken',$token
            ) -WindowStyle Hidden -PassThru -RedirectStandardOutput $resultPath -RedirectStandardError $errorPath
          } catch {
            Write-Warning $_.Exception.Message
            $issue = 'The Windows refresh helper could not start. Showing the last available progress.'
          }
        }
        $json = ConvertTo-Json -Compress -Depth 10 @{
          snapshot=$snapshot; error=$issue; refreshing=[bool]$job
          nextManualAt=$lastAttempt.AddMinutes(1).ToUnixTimeMilliseconds()
        }
        Send-Response $stream 200 'application/json; charset=utf-8' ($utf8.GetBytes($json))
      } else {
        Send-Response $stream 404 'text/plain' @()
      }
    } catch [IO.IOException] {
      # The browser can close a request while the dashboard tab is being closed.
    } finally { $connection.Dispose() }
  }
} finally {
  $listener.Stop()
  if ($job) {
    if (!$job.HasExited) { $null = $job.WaitForExit(60000) }
    $job.Dispose()
  }
  Remove-Item -LiteralPath $resultPath,$errorPath -ErrorAction SilentlyContinue
}
