<<<<<<< HEAD
# Prime Tech Solution

## Run locally

Install dependencies and start the website and API from this folder:

```powershell
npm install
npm start
```

Open `http://localhost:3000`. Use this Node server rather than a static-file preview server so sign-up, sign-in, project inquiries, and the admin dashboard can reach the backend.

The SQLite database is stored outside the website folder at `%USERPROFILE%\.prime-tech-solution\prime-tech-solution.sqlite` on Windows. Set `DATA_DIR` before starting the server if you want to store it elsewhere; keep it outside the website folder.

## Create the first administrator

Run this in a terminal in the project folder. The password prompt is hidden:

```powershell
npm run create-admin -- admin@example.com "Prime Tech Admin"
```

Then open `http://localhost:3000/admin-login.html` and sign in with that admin account. The customer login at `/signin.html` is separate and does not accept administrator accounts. Never create admin accounts through public signup.

Administrator passwords require at least 8 characters with an uppercase letter, a lowercase letter, a number, and a symbol. To change the password for an existing administrator, stop the server with `Ctrl+C` and run:

```powershell
npm run set-admin-password -- admin@example.com
```

Enter the new password at the hidden prompt. Do not reuse a password that has been shared in chat or messages.

For automation only, `ADMIN_PASSWORD` can be set for the single setup command. Avoid saving it in shell profiles or committing it:

```powershell
$env:ADMIN_PASSWORD = "use-a-unique-long-password"
npm run create-admin -- admin@example.com "Prime Tech Admin"
Remove-Item Env:ADMIN_PASSWORD
```

## Features and security notes

- Customer passwords are hashed with bcrypt; sessions are stored in SQLite and use HTTP-only, same-site cookies.
- Customer and administrator passwords require at least 8 characters with an uppercase letter, a lowercase letter, a number, and a symbol.
- Signup currently does not require email verification, as requested.
- The private admin dashboard lists project inquiries and registered accounts. Admins can update inquiry status, delete inquiries, disable or enable accounts, and delete accounts. Passwords are never displayed.
- Administrators use the separate `admin-login.html` portal and `/api/admin/login` endpoint; customer sign-in cannot authenticate administrator accounts.
- The first administrator is provisioned with the private setup command. Public signup creates customer accounts only.
- Local mode uses a temporary session secret if `SESSION_SECRET` is not set, so existing sessions expire when the server restarts. Before production, configure a persistent random `SESSION_SECRET` of at least 32 characters, enable HTTPS, set `NODE_ENV=production`, and use a durable backup plan for the SQLite database.
- This setup is intended for one local/single-server instance. Production hosting, email verification, password recovery, and a production email service are not configured.
=======
# Prime-tech-solution
my website
>>>>>>> 8c056858734a167f17846badaae83ce8363e8051
