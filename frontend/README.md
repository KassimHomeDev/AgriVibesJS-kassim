# AgriVibe Next.js frontend

AgriVibe's frontend uses the Next.js App Router, React, TypeScript, and Tailwind CSS. Its interface follows the style of the existing Gradio frontend: a sidebar, centered chat, suggestions, message bubbles, a loading indicator, and collapsible agent details. The sidebar also lets users view, edit, and forget their saved field.

## Start the frontend

```bash
npm install
npm run dev
```

Open <http://localhost:3000>. The page displays the two accounts configured on the server in `../.env`: choose a name, then click **Sign in** to open that profile. This is a passwordless demo login: anyone who can access the site can select either profile and view its conversations. The proxy forwards the ID associated with the selected profile to the backend.

```dotenv
AGRIVIBE_API=http://127.0.0.1:8000
AUTH_SESSION_SECRET=a-random-secret-with-at-least-32-characters
AUTH_USER_1_ID=farmer-001
AUTH_USER_1_NAME=Nimal Perera
AUTH_USER_1_EMAIL=nimal.perera@example.test
AUTH_USER_2_ID=farmer-002
AUTH_USER_2_NAME=Amara Silva
AUTH_USER_2_EMAIL=amara.silva@example.test
```

Never use the `NEXT_PUBLIC_` prefix for profile settings, the session key, or the internal Next.js/Express secret. The session cookie is signed and marked `HttpOnly`; it expires after eight hours and is marked `Secure` in production by default. `AUTH_COOKIE_SECURE=false` can disable this flag for demo access over HTTP only. The proxy also signs every request sent to Express with `AGRIVIBE_INTERNAL_API_SECRET`.

## Structure

- `src/app/page.tsx`: chat interface and client state.
- `src/app/api/auth/`: sign-in, session, and sign-out routes.
- `src/app/api/memory/route.ts`: proxy for managing memory through Express, using the server-side session identity.
- `src/lib/auth.ts`: validation of `.env` accounts and session-cookie management.
- `src/app/globals.css`: neutral palette, system-theme support, and small Tailwind/CSS rules.
- `src/app/api/chat/route.ts`: server-side proxy to the Express backend.
- `public/agrivibe.svg`: avatar reused from the Gradio frontend.

The Express backend returns `/chat` responses, findings, and the tools that were called. The sidebar conversation history, feedback, and `/threads` endpoints are not yet connected in this initial Next.js version.
