# NyayDesk AWS commands

Run from the inner checkout. Local source is ready; the Node cutover has not been executed. Use only the existing approved account/profile and us-east-1.

## Local verification

```powershell
Set-Location backend
node package-handlers.mjs
npm.cmd test
sam validate --lint --region us-east-1 -t template.yaml
sam validate --lint --region us-east-1 -t msmepetitions-template.yaml
```

The owner performs the production frontend build. Legacy Python test and packaging commands are archived.

## Read-only preflight

```powershell
aws sts get-caller-identity --profile YOUR_PROFILE --region us-east-1
aws freetier get-account-plan-state --profile YOUR_PROFILE --region us-east-1
```

Require a non-root identity, ACTIVE FREE plan, positive credits and an unexpired plan. Review exact existing stack parameters, templates, operation hashes and rollback archives before requesting approval.

## After explicit plan approval

Create on-demand backups of all three retained tables, then verify each BackupArn is AVAILABLE. Record their ARNs in the private reviewed plan.

```powershell
aws dynamodb create-backup --profile YOUR_PROFILE --region us-east-1 --table-name EXISTING_TABLE --backup-name nyaydesk-before-upgrade
aws dynamodb describe-backup --profile YOUR_PROFILE --region us-east-1 --backup-arn RETURNED_ARN
```

Prepare one change set per existing stack using the reviewed existing artifact bucket:

```powershell
./backend/deploy-stack.ps1 -Profile YOUR_PROFILE -Domain invoice -ReviewedPlan PRIVATE_PLAN_JSON -ArtifactBucket REVIEWED_BUCKET -ExecuteApprovedPlan
./backend/deploy-stack.ps1 -Profile YOUR_PROFILE -Domain msme -ReviewedPlan PRIVATE_PLAN_JSON -ArtifactBucket REVIEWED_BUCKET -ExecuteApprovedPlan
```

The helper creates change sets with --no-execute-changeset. Inspect every change before execution. Stop on replacement/deletion of retained tables, buckets or Cognito resources, changed ownership keys or unexpected IAM expansion.

After authenticated synthetic verification, enable the Trash, profile and column-label frontend flags. Update hosting variables, then let the owner build and publish. Keep rollback ZIPs and templates until acceptance. See MIGRATION_SOP.md and ../docs/invoice-ledger-deployment.md.
