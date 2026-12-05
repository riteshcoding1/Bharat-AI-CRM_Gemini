# Merchant AI · Gemini edition

A separate extension of the Scaler/Wispr submission, based on bca2b4e. The submitted Hatchable app and data are unchanged. This prototype covers a multi-item credit-slip-to-reminder workflow using fictional records.

## Why this stack

- **React + TypeScript + Vite** matches the original repo's frontend stack. Components separate the voice, approval and evidence views; TypeScript checks browser events and draft data. The compiled UI ships with the backend.
- **FastAPI + Gemini Live** streams audio over one WebSocket. Google credentials stay on the server. Gemini interprets Hindi/Hinglish, corrections and follow-ups, but cannot approve or post transactions.
- **PostgreSQL locally and Cloud SQL on Google Cloud** use the same relational patterns as the original CRM. Currency is stored in integer paise. Customer-level transaction locking and a unique slip ID guard stale or duplicate approvals. Cloud Run instances do not own the ledger.

This custom voice app uses Google Cloud's Gemini Enterprise Agent Platform Live API. It is not an agent registered inside the separate Gemini Enterprise workspace app. Verify the organizer's exact requirement before claiming the latter. Reminder delivery is simulated; nothing leaves the app.

## Run and test locally

    cd merchant-ai
    python3 -m venv .venv
    .venv/bin/pip install -r requirements.txt
    npm --prefix frontend ci
    npm --prefix frontend run build
    node frontend/test-db.mjs
    node --test frontend/test-mic.mjs
    node frontend/test-db.mjs --demo

Open http://127.0.0.1:8080 for the demo. The runner starts a private, temporary local PostgreSQL instance. Records survive browser refresh while it is running and are discarded when you stop it. For persistence across process restarts, set MERCHANT_DATABASE_URL to a dedicated PostgreSQL database and run the FastAPI server directly.

For real voice calls, set GOOGLE_CLOUD_PROJECT and authenticate with Google Cloud Application Default Credentials (gcloud auth application-default login). An ordinary gcloud auth login is for deployment and does not by itself set local application credentials. Without this, the UI refuses to pretend Gemini is connected. The tests exercise seeded lookups, corrections, ambiguity, invalid quantities, concurrency, expiry, duplicate approvals, a mocked Gemini WebSocket, and HTTP assets. The microphone worklet also has synthetic pause-detection tests. Neither suite measures live speech accuracy or latency.

## Private Cloud Run deployment

First sign in with the account that redeemed the hackathon credit. Run `./cloud-preflight.sh your-project` for a read-only check of the project, billing linkage, and enabled APIs. Linked billing does not prove credits apply: compare the linked account with **Billing → Credits**, check remaining credit, expiry and eligible services/SKUs, then check the first small Vertex Live test in Billing Reports before a larger deployment. Do not buy an AI Studio prepaid balance for this backend.

An alerts-only budget doesn't stop charges. If available, use a separate project-scoped spend cap for each eligible service (Agent Platform and Cloud Run); caps use estimated gross spend and can overshoot. Cloud SQL and other persistent resources can still incur charges; confirm their costs and set a cleanup date before they exceed the credit or it expires. Don't deploy unless these checks are satisfactory.

Use the approved hackathon project and an existing Cloud SQL PostgreSQL instance. Enable Cloud Run, Cloud Build, Artifact Registry, Cloud SQL Admin, Secret Manager and Vertex AI. The service account needs Cloud SQL Client, Vertex AI User and access to the single DSN secret. The PostgreSQL DSN should point to the Cloud SQL Unix socket at /cloudsql/PROJECT:REGION:INSTANCE. Cloud SQL may incur charges even when Cloud Run is idle.

    export PATH="$PWD/../.local-tools/google-cloud-sdk/bin:$PATH"  # optional checkout-local CLI
    gcloud auth login
    export GOOGLE_CLOUD_PROJECT=your-project
    export MERCHANT_RUNTIME_SA=merchant-runtime@your-project.iam.gserviceaccount.com
    export MERCHANT_CLOUD_SQL_INSTANCE=your-project:us-central1:your-instance
    export MERCHANT_DB_SECRET=merchant-postgres-dsn
    ./deploy.sh

The script keeps Cloud Run private. The default model is Gemini 3.8 Live in us-central1. Test through an authenticated Cloud Run proxy. Don't grant access or make the service public without establishing reviewer access and cloud budget constraints.

## Demo script

1. Press the mic and say “Rahul Sharma ke naam do kilo cheeni aur do litre tel udhaar likho.” Pause or press again. The assistant should read back the draft, and the slip should show two lines totaling ₹396; nothing is saved.
2. Start another turn: “Nahi, cheeni teen kilo kar do.” Only the sugar row changes. Review ₹444 and the balance preview (₹1,250 → ₹1,694), then approve once. Ask for the balance or draft a reminder.
3. Try “do kilo tel” to see a unit clarification, or just “Rahul” to see a customer clarification. Show actual observed latency and the Cloud Run revision only if verified.
4. Keep the video between one and two minutes and test reviewer links in a signed-out browser.

See TEST-CASES.md for the manual live-voice matrix. Guide text, automated fixture results and real live-voice measurements are not interchangeable.

[Gemini Live](https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/live-api) · [Cloud Run and Cloud SQL](https://docs.cloud.google.com/sql/docs/postgres/connect-run)

## Dynamic records

Customers have stable PostgreSQL IDs; normalized phone/email are unique for this demo and names may repeat. The catalogue separates loose items from packed SKUs. A slip groups its lines; each line stores quantity, confirmed unit price and amount. A single transaction saves the slip, increases the balance and deducts all affected stock. An edit changes the approval token, and an unresolved edit disables approval. Customers and Stock are separate screens for adding records.
