[CmdletBinding()]
param([Parameter(Mandatory)][string]$Profile, [Parameter(Mandatory)][string]$Stack)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$destination = Join-Path $root ('.invoice-ledger-artifacts/lambda-downloads/' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Force -Path $destination | Out-Null
$resourcesText = & aws cloudformation describe-stack-resources --profile $Profile --region us-east-1 --stack-name $Stack --output json
if ($LASTEXITCODE) { throw 'Stack lookup failed.' }
$resources = $resourcesText | ConvertFrom-Json
foreach ($resource in $resources.StackResources) {
  if ($resource.ResourceType -ne 'AWS::Lambda::Function') { continue }
  if ($resource.LogicalResourceId -notmatch '^[A-Za-z0-9]+$') { throw 'Unexpected logical ID.' }
  $detailsText = & aws lambda get-function --profile $Profile --region us-east-1 --function-name $resource.PhysicalResourceId --output json
  if ($LASTEXITCODE) { throw 'Lambda download lookup failed.' }
  $details = $detailsText | ConvertFrom-Json
  Invoke-WebRequest -Uri $details.Code.Location -OutFile (Join-Path $destination ($resource.LogicalResourceId + '.zip'))
}
Write-Output ('Saved private deployment archives to ' + $destination)
