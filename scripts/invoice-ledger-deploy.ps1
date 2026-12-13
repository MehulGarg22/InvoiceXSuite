[CmdletBinding()]
param([Parameter(Mandatory)][string]$Profile,[Parameter(Mandatory)][string]$ReviewedPlan,[Parameter(Mandatory)][string]$ArtifactBucket,[switch]$ExecuteApprovedPlan)
& (Join-Path (Split-Path -Parent $PSScriptRoot) 'backend/deploy-stack.ps1') -Domain invoice -Profile $Profile -ReviewedPlan $ReviewedPlan -ArtifactBucket $ArtifactBucket -ExecuteApprovedPlan:$ExecuteApprovedPlan
