// Sets the path the web app is served from, e.g. "/bothways" or "" for a domain root.
// Used by .github/workflows/web.yml. Usage: node scripts/set-web-base.js "/bothways"
const fs = require('fs');
const path = require('path');

const file = path.join(__dirname, '..', 'app.json');
const config = JSON.parse(fs.readFileSync(file, 'utf8'));
config.expo.experiments = { ...config.expo.experiments, baseUrl: (process.argv[2] || '').replace(/\/$/, '') };
fs.writeFileSync(file, JSON.stringify(config, null, 2) + '\n');
