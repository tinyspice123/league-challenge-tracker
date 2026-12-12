param([Parameter(Mandatory=$true)][string]$RiotIdToken)
$ErrorActionPreference = 'Stop'
$edge = @(
  "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe"
  "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe"
  "$env:LOCALAPPDATA\Microsoft\Edge\Application\msedge.exe"
) | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1
if (!$edge) { throw 'Microsoft Edge was not found.' }

$tempRoot = [IO.Path]::GetFullPath([IO.Path]::GetTempPath())
$profilePath = [IO.Path]::GetFullPath((Join-Path $tempRoot ('EmeraldDarling-Edge-' + [guid]::NewGuid())))
$riotId = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($RiotIdToken))
$name, $tag = $riotId -split '#',2
$address = 'https://challenges.lol/user/' + [uri]::EscapeDataString($name) + '/' + [uri]::EscapeDataString($tag)
$utf8 = [Text.Encoding]::UTF8
$socket = [Net.WebSockets.ClientWebSocket]::new()
$timeout = [Threading.CancellationTokenSource]::new(55000)
$script:messageId = 0

function Invoke-EdgeCommand($method, $parameters = @{}) {
  $id = ++$script:messageId
  $message = ConvertTo-Json -Compress -Depth 10 @{id=$id; method=$method; params=$parameters}
  $request = [ArraySegment[byte]]::new($utf8.GetBytes($message))
  $null = $socket.SendAsync($request,[Net.WebSockets.WebSocketMessageType]::Text,$true,$timeout.Token).GetAwaiter().GetResult()
  $buffer = New-Object byte[] 16384
  do {
    $stream = [IO.MemoryStream]::new()
    try {
      do {
        $chunk = $socket.ReceiveAsync([ArraySegment[byte]]::new($buffer),$timeout.Token).GetAwaiter().GetResult()
        if ($chunk.MessageType -eq [Net.WebSockets.WebSocketMessageType]::Close) { throw 'Edge closed the connection.' }
        $stream.Write($buffer,0,$chunk.Count)
      } until ($chunk.EndOfMessage)
      $response = ConvertFrom-Json ($utf8.GetString($stream.ToArray()))
    } finally { $stream.Dispose() }
  } until ($response.id -eq $id)
  if ($response.error) { throw $response.error.message }
  return $response.result
}

$browser = $null
try {
  $browser = Start-Process -FilePath $edge -ArgumentList @(
    '--headless=new','--no-first-run','--disable-extensions','--remote-debugging-address=127.0.0.1',
    '--remote-debugging-port=0',('--user-data-dir="' + $profilePath + '"'),$address
  ) -WindowStyle Hidden -PassThru
  $portFile = Join-Path $profilePath 'DevToolsActivePort'
  $tab = $null
  for ($attempt=0; $attempt -lt 100 -and !$tab; $attempt++) {
    if ($browser.HasExited) { throw 'The separate Edge session exited before opening the profile.' }
    if (Test-Path -LiteralPath $portFile) {
      $debugPort = Get-Content -LiteralPath $portFile -TotalCount 1
      if ($debugPort -match '^\d+$') {
        try {
          $tab = (Invoke-RestMethod -Uri "http://127.0.0.1:$debugPort/json/list" -TimeoutSec 2) |
            Where-Object { $_.type -eq 'page' -and $_.url -like "$address*" } | Select-Object -First 1
        } catch { }
      }
    }
    if (!$tab) { Start-Sleep -Milliseconds 150 }
  }
  if (!$tab) { throw 'The public profile did not open in Edge.' }
  $null = $socket.ConnectAsync([uri]$tab.webSocketDebuggerUrl,$timeout.Token).GetAwaiter().GetResult()
  $expression = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'Read-Profile.js') -Raw
  $response = Invoke-EdgeCommand 'Runtime.evaluate' @{expression=$expression; awaitPromise=$true; returnByValue=$true}
  if ($response.exceptionDetails) { throw $response.exceptionDetails.exception.description }
  $snapshot = $response.result.value
  if (!$snapshot -or !$snapshot.updatedAt) { throw 'Edge did not return a dashboard snapshot.' }
  $snapshot | ConvertTo-Json -Compress -Depth 10
} finally {
  $socket.Dispose()
  $timeout.Dispose()
  if ($browser -and !$browser.HasExited) {
    Stop-Process -Id $browser.Id -ErrorAction SilentlyContinue
    $null = $browser.WaitForExit(3000)
  }
  if ($profilePath.StartsWith($tempRoot,[StringComparison]::OrdinalIgnoreCase) -and
      (Split-Path -Leaf $profilePath) -match '^EmeraldDarling-Edge-[0-9a-f-]{36}$' -and
      (Test-Path -LiteralPath $profilePath -PathType Container)) {
    Remove-Item -LiteralPath $profilePath -Recurse -Force -ErrorAction SilentlyContinue
  }
}
