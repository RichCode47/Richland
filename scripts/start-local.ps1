param([switch]$SeedDevelopmentCatalogue, [switch]$SkipInstall, [ValidateRange(1024,65525)][int]$Port = 3000)
$ErrorActionPreference = 'Stop'
$projectRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
Set-Location -LiteralPath $projectRoot
if (-not (Test-Path -LiteralPath '.env')) { throw 'Create .env from .env.example and enter your local PostgreSQL credentials first.' }
& node -e "require('dotenv').config();const u=new URL(process.env.DATABASE_URL);if(!['localhost','127.0.0.1','[::1]'].includes(u.hostname)||u.pathname!='/kpou_dev')process.exit(1);console.log('Local database target:',u.hostname,u.port||'5432',u.pathname.slice(1));"
if ($LASTEXITCODE -ne 0) { throw 'This launcher is restricted to the dedicated local kpou_dev database.' }
function Invoke-KpouNpm {
  param([string[]]$NpmArguments)
  & npm @NpmArguments
  if ($LASTEXITCODE -ne 0) { throw ('Failed: npm ' + ($NpmArguments -join ' ')) }
}
if (-not $SkipInstall) { Invoke-KpouNpm -NpmArguments @('ci') }
Invoke-KpouNpm -NpmArguments @('run', 'test:db')
Invoke-KpouNpm -NpmArguments @('run', 'db:validate')
Invoke-KpouNpm -NpmArguments @('run', 'db:migrate')
if ($SeedDevelopmentCatalogue) { Invoke-KpouNpm -NpmArguments @('run', 'seed:dev') }
Invoke-KpouNpm -NpmArguments @('test')
Invoke-KpouNpm -NpmArguments @('run', 'build')
$selectedPort = $null
foreach ($candidatePort in $Port..($Port + 9)) {
  $probe = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, $candidatePort)
  try { $probe.Start(); $selectedPort = $candidatePort; break }
  catch [Net.Sockets.SocketException] { if ($_.Exception.NativeErrorCode -ne 10048) { throw } }
  finally { $probe.Stop() }
}
if ($null -eq $selectedPort) { throw 'No free local application port in the selected range.' }
$env:PORT = [string]$selectedPort
$env:APP_ORIGIN = 'http://127.0.0.1:' + $selectedPort
$nodePath = (Get-Command node).Source
$logRoot = Join-Path $env:TEMP ('kpou-host-' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $logRoot | Out-Null
$applicationProcess = Start-Process -FilePath $nodePath -ArgumentList 'server.js' -WorkingDirectory $projectRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $logRoot 'app.log') -RedirectStandardError (Join-Path $logRoot 'error.log') -PassThru
try {
  $ready = $false
  foreach ($attempt in 1..10) {
    try { $result = Invoke-WebRequest -Uri ($env:APP_ORIGIN + '/api/health/ready') -TimeoutSec 2; if ($result.StatusCode -eq 200) { $ready = $true; break } } catch {}
    Start-Sleep -Milliseconds 500
  }
  if (-not $ready) { throw ('Application readiness failed. See ' + $logRoot) }
  Invoke-KpouNpm -NpmArguments @('run', 'verify:live')
  Write-Host ('KPOU verified and running at ' + $env:APP_ORIGIN)
  Write-Host ('To stop this application: Stop-Process -Id ' + $applicationProcess.Id)
  Write-Host ('Logs: ' + $logRoot)
} catch {
  if (-not $applicationProcess.HasExited) { Stop-Process -Id $applicationProcess.Id }
  throw
}
