param(
  [ValidateSet('Status', 'Stop')]
  [string]$Action = 'Status'
)

$ErrorActionPreference = 'Stop'
$nearMeMobileRoot = Split-Path -Parent $PSScriptRoot
$nearMeStateFile = Join-Path $nearMeMobileRoot 'android\.gradle\browserstack-https\session.json'
if (-not (Test-Path -LiteralPath $nearMeStateFile)) {
  Write-Output 'No managed HTTPS testing session was found.'
  exit 0
}
$nearMeState = Get-Content -LiteralPath $nearMeStateFile -Raw | ConvertFrom-Json

function Get-ManagedProcess([int]$ProcessId, [string]$StartedUtc, [string]$Executable) {
  $nearMeProcess = Get-Process -Id $ProcessId -ErrorAction SilentlyContinue
  if ($null -eq $nearMeProcess -or -not $StartedUtc -or -not $Executable) { return $null }
  # Match both start time and executable, so an old state file cannot stop an
  # unrelated process after Windows reuses a PID.
  if ($nearMeProcess.StartTime.ToUniversalTime().ToString('o') -ne $StartedUtc) { return $null }
  if (-not [string]::Equals($nearMeProcess.Path, $Executable, [StringComparison]::OrdinalIgnoreCase)) { return $null }
  return $nearMeProcess
}

$nearMeTunnel = Get-ManagedProcess $nearMeState.tunnelPid $nearMeState.tunnelStartedUtc $nearMeState.tunnelExecutable
$nearMeBackend = $null
if ($nearMeState.backendManaged) {
  $nearMeBackend = Get-ManagedProcess $nearMeState.backendPid $nearMeState.backendStartedUtc $nearMeState.backendExecutable
}

if ($Action -eq 'Stop') {
  # Close public access first, then stop only the backend started for this setup.
  if ($nearMeTunnel) { Stop-Process -Id $nearMeTunnel.Id }
  if ($nearMeBackend) { Stop-Process -Id $nearMeBackend.Id }
  Write-Output 'The managed HTTPS test connection has been stopped.'
  Write-Output 'For normal development, start the backend again with npm start.'
  exit 0
}

[pscustomobject]@{
  ApiAddress = $nearMeState.apiBaseUrl
  TunnelRunning = [bool]$nearMeTunnel
  ManagedBackendRunning = [bool]$nearMeBackend
  PublicConnectivityVerified = [bool]$nearMeState.verified
  Apk = $nearMeState.apkPath
  BackendLog = $nearMeState.backendLog
  Note = 'The saved verification result is a snapshot. Keep both processes running while testing.'
} | Format-List
