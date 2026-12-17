# LearnPath MongoDB / Vercel setup

## Environment variables

Set these as **server-side Vercel environment variables** (Secret visibility):

- `MONGODB_URI`: the MongoDB Atlas Node.js driver connection string. Replace the password placeholder locally in Vercel; URL-encode special characters in the password.
- `MONGODB_DB`: optional database name (defaults to `learnpath`).
- `JWT_SECRET`: a long, random signing secret. Do not use the development fallback in production.

Do not prefix these variables with `VITE_`. Do not commit real credentials or an actual `.env` file.

## Vercel

Use the repository root as the Vercel project root. The root build script builds the Vite client into `client/dist`; `api/index.js` exposes the Express API as a Vercel Function. The frontend calls the same-origin `/api` path, so remove any old `VITE_API_URL` variable that points to a temporary Cloudflare tunnel.

## Local development

Install dependencies from the repository root with `npm install`, then run:

- `npm start` to start the Express API on port 4000.
- `npm run dev --prefix client` in another terminal for Vite (the Vite config proxies `/api` to port 4000).

The demo seed account (`hassan@aiu.edu.eg` / `123456`) is created only in local development. Production deployments do not seed demo credentials.
