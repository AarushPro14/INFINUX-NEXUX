# Google Drive storage setup

NEXUX uses Google OAuth to save profile photos, work attachments, continuously updated session transcript JSON files, and exported chat ZIP files in the active Boss's Drive for the organization. There is no Google Drive API key to create. The app uses the OAuth client ID and client secret already configured for Google sign-in, plus the `drive.file` permission granted when the Boss connects Drive.

## Configure Google Cloud

1. Open [Google Cloud Console](https://console.cloud.google.com/) and create or select the project used by this NEXUX deployment.
2. In **APIs & Services → Library**, enable **Google Drive API**.
3. Open **Google Auth Platform** and configure the app name, support email, audience, and contact details. Under **Data Access**, add `https://www.googleapis.com/auth/drive.file`.
4. Under **Clients**, create an OAuth client with application type **Web application**.
5. Add the app origin to **Authorized JavaScript origins** (for local development, `http://localhost:3000`). Add these **Authorized redirect URIs**:
   - Local: `http://localhost:3000/api/auth/callback/google`
   - Production: `https://YOUR-DOMAIN/api/auth/callback/google`
6. Copy the OAuth **Client ID** and **Client secret** into the server environment as `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET`. Set `NEXTAUTH_URL` to the matching base URL and configure a strong `AUTH_SECRET` as usual. For local development, use `frontend/.env`; for deployment, add them to the hosting provider's server environment settings. Do not add the client secret to a `NEXT_PUBLIC_` variable.
7. Sign in to the Boss account, then use **Profile → Connect organization Google Drive** and approve the requested Drive access. Existing Google sign-ins need to reconnect once to grant this scope. Staff do not need their own Drive connection; the Boss's connected account is the central storage owner.
8. Before deploying the app, apply the added database migration from the `frontend` directory with `npx prisma migrate deploy`.

Google's current Drive API quickstart covers enabling the API and OAuth consent setup: [Drive API quickstart](https://developers.google.com/workspace/drive/api/quickstart/js). The `drive.file` scope limits the app to files it creates or files explicitly opened/shared with it: [Drive API scopes](https://developers.google.com/workspace/drive/api/guides/api-specific-auth).

## Get 5 TB of storage

API access does not grant storage quota. Google Drive uses the signed-in account's available quota. In India, Google's current consumer plan listing includes **Google AI Pro with 5 TB**, shared across Drive, Gmail, and Photos. Choose the plan for the same Google account connected to NEXUX at [Google One India plans](https://one.google.com/intl/en_in/about/). Availability and plan details can change; work or school Google accounts may have administrator-managed quotas instead.

The app does not provision storage or purchase a subscription. Organization uploads consume quota on the Boss account's connected Drive. Work attachments, live JSON chat archives, and exported chat ZIP files are shared with session participants' email addresses; profile photos use a Drive view link. Exported chat ZIP files are also downloaded to the exporting user's device.
