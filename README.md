# OpenMusic — Audius demo

Minimal responsive web UI that uses the Audius public API to search, stream, and play tracks.

Quick start

1. Open [index.html](index.html) in a browser (no build step required).
2. Use the search box or press `Trending` / `Latest` to load tracks.
3. Click a track to start streaming.

Notes

- This is a lightweight demo using the public Audius API endpoints. For production, add error handling, caching, and an API proxy if you need to protect keys or handle CORS issues.
- If you want a React/Vite scaffold or native mobile apps (React Native / Expo), I can generate that next.

Server setup

Create `server/.env` from `server/.env.example` and set `MONGODB_URI` to the MongoDB connection string. The server stores guest users in the `vybe.tbl_user` collection. Start it with `cd server` and `npm start`, then run the React app with `cd web-react` and `npm run dev`.
