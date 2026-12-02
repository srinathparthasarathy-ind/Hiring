# Req Pipeline Tracker

Talent-acquisition requisition and candidate pipeline tracker. Static single-page app (`index.html`) plus a small Vercel backend (`api/`).

## Sign-in
- Username + password. There is no self sign-up.
- Admins create users (Users tab > Add user: name, username, password, role) and can reset anyone's password (Reset password). No change-password or forgot-password screens.
- Passwords are hashed with scrypt. Sessions are signed HttpOnly cookies (7 days). Resetting a password signs that user out everywhere. Login is limited to 10 attempts per 15 minutes per username and IP.

## Roles
Admin, Engineering / Hiring Manager, Talent Acquisition.

## Files
- `index.html` - the app. `shim.js` - connects it to `/api`. `geo.json` - location dropdown data.
- `api/` - serverless functions: `login`, `logout`, `me`, `admin-users`, `db` (data), `files` (PDF attachments).
- `artifact-config.json` - only used by the old Claude Artifact version; ignored on Vercel.

## Deploy on Vercel
1. Import this repo at vercel.com/new (Framework: Other).
2. Project > Storage > add **Upstash Redis** (Marketplace). This sets `KV_REST_API_URL` and `KV_REST_API_TOKEN`.
3. Project > Settings > Environment Variables, add:
   - `SESSION_SECRET` - a long random string (for example `openssl rand -hex 32`).
   - `ADMIN_USERNAME` and `ADMIN_PASSWORD` - the first admin. It is created on the first sign-in while no users exist. After that you can remove `ADMIN_PASSWORD`.
4. Redeploy, then sign in with the admin username and password and add the rest of the team.

## Data
Stored in Redis (users, accounts, reqs, pipeline, audit). PDF attachments are stored in Redis too, so they are limited to 4 MB each.
