MILE RUSH 2.0 — Render Web Service (Node)

Files (same style as RunningGame):
  package.json   -> start script
  server.js      -> launcher (restores/saves db.json to Turso, then runs app.js)
  app.js         -> game server: static files + online duels (WebSocket) + leaderboard
  index.html     -> redirects "/" to /mile-rush/
  mile-rush/     -> the game client
  assets/        -> NOT in this zip (you already have it in the repo: cars/*.glb, textures)

Render settings:  New + > Web Service > repo  |  Runtime: Node  |  Build Command: (empty)  |  Start Command: node server.js
Environment (optional but recommended, makes ratings/leaderboard survive restarts):
  TURSO_URL    libsql://your-db.turso.io      (use a NEW database, not RunningGame's)
  TURSO_TOKEN  database token
