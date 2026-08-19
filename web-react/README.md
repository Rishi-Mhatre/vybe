# OpenMusic React

Minimal React + Vite scaffold for the OpenMusic Audius demo.

Install and run (React dev):

```bash
cd web-react
npm install
npm run dev
```

Dev proxy (optional, avoids CORS for streaming):

```bash
cd ../server
npm install
npm start

# In the React app, prefix Audius requests with /api (e.g. /api/tracks/trending)
```
