# Req Pipeline Tracker

Talent-acquisition requisition and candidate pipeline tracker, built as a Claude Artifact (single-page HTML app).

## Files
- `index.html` - the whole app (HTML, CSS, JS).
- `geo.json` - countries and cities used by the location dropdowns (US, Canada, India, UK, Poland, Belgium, Netherlands, Germany, Denmark, Switzerland).
- `artifact-config.json` - the runtime capabilities and database access rules the app declares when published.

## Running it
The app depends on Claude Artifact runtime capabilities (shared database, user identity, file storage, downloads), so it only works when published as a Claude Artifact with the capabilities in `artifact-config.json`. Opening `index.html` directly in a browser shows a sign-in message.

## Roles
Admin, Engineering / Hiring Manager, Talent Acquisition. The owner becomes the first Admin; other people request access and an Admin approves them.

## Data
Stored in the artifact's shared database (collections: users, requests, accounts, reqs, pipeline, audit). Candidate CVs and feedback PDFs are stored in the artifact's file storage. No data is kept in this repository.
