# اتزان · Etzan

Etzan is an Arabic-first single-owner planner, habit tracker and study assistant. React, TypeScript and Vite serve the browser interface. A same-origin Hono Worker handles sessions, scheduling, private records, assistant proposals and a scheduled email outbox. D1 stores personal records in Cloudflare’s cloud.

## Development

Use Node 24 and npm. Install dependencies with `npm ci`, run `npm run build`, apply local migrations with `npx wrangler d1 migrations apply DB --local`, then run `npm run worker`. The local Worker serves the built frontend and API together. The Vite development server can run separately with `npm run dev`.

Run `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` and `npm run e2e`. The Playwright suite creates its own temporary D1 state. Install Chromium using `npx playwright install chromium` if needed.

## Owner setup and recovery

The administrator issues an expiring, single-use link. The password is set by the owner. For local testing use the Worker origin printed by Wrangler. Use a private file path outside the repository. A recovery link requires Cloudflare administrative access and the existing owner's login email.

```sh
node scripts/owner.mjs setup "$OWNER_EMAIL" --local http://localhost:8787 "$PRIVATE_DIR/setup-link"
node scripts/owner.mjs recover "$OWNER_EMAIL" --remote "$ETZAN_ORIGIN" "$PRIVATE_DIR/recovery-link" wrangler.production.json
```

Setup links expire in an hour. Issuing another valid setup or recovery link supersedes older links. Password changes and recovery revoke all sessions. A login cookie expires after 30 days or seven idle days.

## Production updates and restoration

Check the account with `npx wrangler whoami`. Use the dedicated production configuration on every remote command. Store database exports outside the repository with restrictive permissions. A SQL backup contains confidential records and authentication material.

```sh
umask 077
npx wrangler d1 export DB --remote --config wrangler.production.json --output "$PRIVATE_DIR/before-update.sql"
npm run build
npx wrangler deploy --dry-run --config wrangler.production.json
npx wrangler d1 migrations apply DB --remote --config wrangler.production.json
npx wrangler deploy --config wrangler.production.json
```

Restore an export into a fresh isolated local state directory using `npx wrangler d1 execute DB --local --persist-to "$NEW_STATE_DIR" --file "$PRIVATE_DIR/before-update.sql"`. Verify row counts, account access and application records there before planning a production recovery. Worker version rollback affects application code. D1 recovery is separate. [Cloudflare D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/)

## Integrations and data

Enter SMTP_HOST, SMTP_PORT, SMTP_USERNAME, SMTP_PASSWORD and MAIL_FROM_ADDRESS using Wrangler secret prompts against the production config. Set the reminder address in protected settings or REMINDER_RECIPIENT_EMAIL. Port 465 uses TLS immediately. Port 587 requires a successful STARTTLS negotiation before authentication. Delivery status reflects the SMTP server's acceptance. The five-minute cron runs independently of the browser. Quiet hours, retries, missed executions and provider latency affect timing. A lost SMTP acknowledgement can result in duplicate mail.

Assistant use is local by default. Configuring external requests requires a scoped professional use, explicit user opt-in, an eligible Gemini project, GEMINI_SCOPE=professional, GEMINI_MODEL and GEMINI_API_KEY. Only allowlisted context categories leave the application. Raw private messages, Quran details, health records and behavior logs stay in D1. The assistant API contract describes action confirmation and recovery. [Gemini terms](https://ai.google.dev/gemini-api/terms)

Personal records persist across deployments. The settings page exports personal records to JSON or CSV. Use in-app archive or confirmed deletion for individual records. Delivery history is pruned after 30 days. Exports and independent backups require their own retention and deletion. Do not place real credentials in source, preview data or screenshots.

The intended operating cost is zero within the existing free allocations. A five-minute cadence schedules 288 invocations per day. Workers Free has a 100,000-request daily allowance and a 10 ms CPU budget. D1 Free has daily read/write quotas. Existing account workloads also consume those allowances. SMTP quotas depend on your provider. [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) · [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/)

## Implementation records

Core API, domain API and AI API contracts are kept in CORE-API.md, DOMAIN-API.md and AI-API.md. Migrations 0001 through 0004 cover core records, domain records, assistant proposals and historical task/habit links. Future career integrations require separate authorization and development.

The production Worker is `etzan` and its database is `etzan-production`. The application is available at [Etzan](https://etzan.meridianfares.workers.dev). For an empty database, the administrator can use `node scripts/owner.mjs invite - --remote "$ETZAN_ORIGIN" "$PRIVATE_DIR/setup-link" wrangler.production.json` to allow the owner to choose their email during first setup. After account creation, use the owner-bound recovery command above.

Gemini handles the recognized professional requests explained in the assistant UI. The local assistant handles personal habits, Quran, fitness, personal planning and unmatched requests. To add a provider, implement the AIProvider interface and declare its supported request contexts before enabling it. [AI API and privacy contract](AI-API.md)
