# SchoolPro production migration preflight

This workflow is deliberately **read-only**. It links the configured Supabase project, reads the remote migration ledger, and runs `supabase db push --dry-run` to calculate the CLI's proposed migration plan. It contains no production apply, repair, schema, or ledger-write command.

## One-time GitHub configuration

1. In repository Settings → Environments, create `schoolpro-production-readonly`.
2. Restrict the environment to the `main` branch.
3. Add these environment secrets:
   - `SUPABASE_ACCESS_TOKEN`: a Supabase personal access token.
   - `SUPABASE_DB_PASSWORD`: the database password for project `lnqsroyiybutkfngbyge`.
4. If desired, add required reviewers to the environment. Keep the secrets scoped to this environment; do not add them as repository-wide secrets.

## Run

Open Actions → **SchoolPro production migration preflight (read-only)** → Run workflow. The job checks out `main`, reads the production migration ledger, calculates a dry-run plan, and uploads both outputs as a 14-day artifact.

## Safety boundaries

- This workflow never invokes `supabase db push` without `--dry-run`.
- It never uses `--include-all`, `migration repair`, `migration up`, `apply_migration`, or any SQL DDL.
- A failed dry run is a stop condition. Do not bypass it by replaying migrations or editing the production ledger.
- The artifact is evidence for manual migration-by-migration reconciliation. Same-name migrations with different versions must be compared by SQL effects before any separate deployment plan is considered.
- A successful dry run is not approval to deploy. Any future production-apply workflow must be a separately reviewed change with explicit approval and a verified migration plan.
