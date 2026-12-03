# INFINUX NEXUX

Business workspace by Aarushi Infotech. The app uses Next.js App Router, NextAuth, Prisma, PostgreSQL, and server-side role checks.

## Local setup

1. Keep OAuth and database secrets in `frontend/.env.local`. The required variable names and sample formats are in `.env.example`.
2. Add the Google OAuth redirect URI `http://localhost:3000/api/auth/callback/google` to the Google OAuth client. Production must use the matching deployed callback URL.
3. `OWNER_EMAILS` is the comma-separated list of authorized owners. The local setup has `info.myid@gmail.com` configured; change it if you use another owner account.
4. Set `NEXUX_COMPANY_ID` to the exact ID the owner will enter (`@aarushiinfotech` is the current local value). Set a strong private `NEXUX_COMPANY_PASSWORD` before owner setup.
5. For join request email, connect an email service in EmailJS and create the matching template. Set `NEXT_PUBLIC_EMAILJS_SERVICE_ID`, `NEXT_PUBLIC_EMAILJS_TEMPLATE_ID`, and `NEXT_PUBLIC_EMAILJS_PUBLIC_KEY` in `.env.local`. The template's **To Email** should be the owner inbox, **Reply To** should be `{{requester_email}}`, and its content should use `requester_name`, `requester_email`, `contact_number`, `whatsapp_number`, `company_name`, `company_code`, `message`, `request_id`, and `review_url`. If EmailJS private-key authorization is enabled, also set `EMAILJS_PRIVATE_KEY`. Requests are stored in the owner dashboard even if notification delivery fails.
6. Apply the additive database migrations and regenerate the Prisma client:

   ```powershell
   cd frontend
   npx prisma migrate deploy
   npx prisma generate
   ```

7. Start the app:

   ```powershell
   npm run dev
   ```

The entry key is generated and stored locally as `NEXUX_ENTRY_SECRET`. It is not sent to the browser. Replace it with a new random value before production deployment.

Set `APP_URL` to the deployed application origin so owner notification links point to the correct workspace.

### App push notifications

The APK is a Trusted Web Activity, so Android push is delivered through the website's service worker and Web Push. Generate a VAPID key pair from `frontend` with `npx web-push generate-vapid-keys`. Set the public key as `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, the private key as `VAPID_PRIVATE_KEY`, and an owner contact such as `mailto:admin@example.com` as `VAPID_SUBJECT` in local and production server environments. Keep the private key server-only. Deploy the site and the latest database migrations, open NEXUX in the APK, then choose **Notifications → Enable** and allow Android notifications.

Push alerts cover work messages, access and role approvals, work-session invitations, and attendance or holiday updates. Notification settings let each account control message, approval, and update alerts, plus lock-screen previews. Message notifications have a **Reply** action that opens the matching conversation with the original message quoted and the composer ready. Android Trusted Web Activity notifications do not support inline text entry, so the reply is sent from the opened conversation.

For browser push in Safari, Chrome, Firefox, and Edge, enable the Web platform for the exact deployed origin in OneSignal (Settings > Push & in-app setup > Web). The app loads the OneSignal Web SDK and its worker from `/onesignal/`; OneSignal manages browser VAPID keys for that channel. iPhone and iPad require iOS 16.4+ and the site added to the Home Screen. The independent direct Web Push option still uses the VAPID variables above.

For native APK pushes built with FreeWebToAPK/OneSignal, set `ONESIGNAL_APP_ID` and the private `ONESIGNAL_REST_API_KEY` in the production server environment. Copy the REST key from OneSignal **Settings → API keys and IDs**; never expose it in browser code or chat. The APK bridge associates the signed-in NEXUX account ID with OneSignal, and the server targets that ID for message and workflow alerts. Rebuild and install the APK after enabling OneSignal in its build settings, then open it and allow notifications. OneSignal buttons include **Reply** for messages; tapping it opens the associated conversation's reply composer.

## Mobile, desktop, and browser use

The responsive web app works in modern mobile and desktop browsers. It includes a web app manifest and Android app icons so supported browsers can install it as a standalone app (for example, Android's **Add to Home screen** or Chrome's **Install app** on desktop). Install prompts and menu wording depend on the browser. Deploy over HTTPS for production installation.

### Android APK

This app uses Next.js server routes and PostgreSQL, so its Android package opens the deployed web app; it cannot bundle the backend as a self-contained APK. The recommended wrapper is a Trusted Web Activity. See [`android/README.md`](android/README.md) for the APK build steps. The site serves Digital Asset Links at `/.well-known/assetlinks.json` after `ANDROID_SHA256_CERT_FINGERPRINTS` is configured in the production environment.

## Access model

- Google OAuth and email/password create accounts with an unselected role.
- Join requests include the applicant name, signed-in email, contact and WhatsApp numbers, and an optional message. The Boss reviews requests in the admin panel.
- Bosses create staff credentials in the admin panel. Staff sign in with Google, pass the workspace entry key, and verify their INFX name, staff ID, password, and private code before reaching the workspace.
- Owner setup requires an address in `OWNER_EMAILS`, the configured company ID, and the company password. Selecting Owner alone never grants administration.
- The entry gate uses an HTTP-only signed cookie and database-backed failed-attempt limits. Login throttling is also stored in PostgreSQL.
- Owner and staff routes load current role and status from the database. Authorization is checked again on write APIs.

The migrations only add NextAuth account/session tables, security-attempt tables, company IDs, and staff request details. They do not reset existing users, companies, requests, or migration history.
