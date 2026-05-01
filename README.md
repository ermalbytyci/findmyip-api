# FindMyIP Port Checker API

Real-time TCP port scanning backend for findmyip.xyz.
Deployed on Railway — scans from outside your network so results are accurate.

## Endpoints

### GET /health
Returns `{"ok":true}` — used by the frontend to check if backend is available.

### GET /check?ip=X.X.X.X&port=80
Attempts a TCP connection to the given public IP and port.
Returns `{"ip":"X.X.X.X","port":80,"open":true}` or `{"open":false}`.

## Deploy to Railway (free tier, takes 5 minutes)

1. Go to https://railway.app and sign up with GitHub
2. Click **New Project** → **Deploy from GitHub repo**
3. Push this folder to a GitHub repo first:
   ```
   git init
   git add .
   git commit -m "FindMyIP API"
   gh repo create findmyip-api --public --push
   ```
4. Select the repo in Railway → it auto-detects Node.js and deploys
5. In Railway → your project → **Settings** → **Domains** → **Generate Domain**
   You'll get a URL like `findmyip-api.up.railway.app`
6. In findmyip.xyz `index.html`, update this line:
   ```js
   const API_BASE = 'https://findmyip-api.up.railway.app';
   ```
7. Then point your custom subdomain:
   - In Porkbun: add a CNAME record → `api` → `findmyip-api.up.railway.app`
   - In Railway Settings → Custom Domain → `api.findmyip.xyz`
   - Now it's live at `https://api.findmyip.xyz`

## Local testing

```bash
npm install
node server.js
# Test: curl "http://localhost:3000/check?ip=8.8.8.8&port=53"
# Expected: {"ip":"8.8.8.8","port":53,"open":true}
```
