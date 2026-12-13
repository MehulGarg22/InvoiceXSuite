[CmdletBinding()]
param(
  [Parameter(Mandatory)][string]$Profile,
  [Parameter(Mandatory)][string]$Stack,
  [Parameter(Mandatory)][string]$ReviewedPlan,
  [Parameter(Mandatory)][ValidateSet('invoice','msme')][string]$Domain,
  [switch]$ExecuteApprovedPlan
)
$ErrorActionPreference = 'Stop'
if (!$ExecuteApprovedPlan) { throw 'Explicit approval of the reviewed cloud plan is required.' }
& node (Join-Path $PSScriptRoot 'package-handlers.mjs')
if ($LASTEXITCODE) { throw 'Packaging failed.' }
$operations = @(Get-Content -Raw -LiteralPath (Join-Path $PSScriptRoot 'operations.json') | ConvertFrom-Json) | Where-Object stack -eq $Domain
foreach ($operation in $operations.folder) {
  & (Join-Path $PSScriptRoot 'deploy-lambda.ps1') -Profile $Profile -Stack $Stack -ReviewedPlan $ReviewedPlan -Operation $operation -ExecuteApprovedPlan
}
