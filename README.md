# Prime Tech Solution

Responsive company website with an Express API and PostgreSQL-backed accounts, inquiries, and sessions.

## Requirements

- Node.js 22 or newer
- A PostgreSQL database and its connection URL

The database URL can be provided as `DATABASE_URL` (recommended) or `POSTGRES_URL`. SQLite is no longer used. Existing SQLite data is not imported automatically; export or migrate it before switching databases if you need to keep existing accounts or inquiries.

## Run locally

In PowerShell, set the connection URL and a stable session secret, then install and start the app:

```powershell
$env:DATABASE_URL = "postgresql://USER:PASSWORD@HOST:5432/DATABASE?sslmode=require"
$env:SESSION_SECRET = (node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")
npm install
npm start
```

Open `http://localhost:3000`. Keep the same `SESSION_SECRET` between restarts so users' sessions remain valid. Do not commit credentials or secrets.

## Create an administrator

Create the schema and first admin account using the same database URL:

```powershell
npm run create-admin -- admin@example.com "Prime Tech Admin"
```

Enter the password at the hidden prompt. Admin and customer passwords require at least eight characters with uppercase and lowercase letters, a number, and a symbol. To change an existing administrator's password:

```powershell
npm run set-admin-password -- admin@example.com
```

The admin portal is `/admin-login.html`; customer accounts use `/signin.html`. Public signup only creates customer accounts.

For automation, `ADMIN_PASSWORD` may be set for the single admin setup command. Avoid storing it in shell profiles or source control, and remove it after use:

```powershell
$env:ADMIN_PASSWORD = "Use-a-unique-strong-password8!"
npm run create-admin -- admin@example.com "Prime Tech Admin"
Remove-Item Env:ADMIN_PASSWORD
```

## Deploy to Vercel

1. Import this project into Vercel and deploy it from the project root. The Express application is exported from `server.js`; static site files are in `public/`.
2. Configure `DATABASE_URL` with a persistent PostgreSQL connection string and `SESSION_SECRET` with a stable, randomly generated value of at least 32 characters. Keep both values private.
3. Ensure the database accepts connections from the deployed application and supports TLS if required by its provider.
4. Deploy, then provision an administrator by running `npm run create-admin -- ...` from a trusted environment configured with the same `DATABASE_URL`, or use your provider's secure administrative access.

The app also runs as a regular Node.js server on other hosts using the same environment variables. Do not use a serverless filesystem for database or session persistence. Rate limiting uses an in-memory store, so its counts are per running instance; use a shared store if production-wide rate limits are required.

## Tests

Run the authentication and admin integration tests with an in-memory PostgreSQL-compatible test database:

```powershell
npm test
```
