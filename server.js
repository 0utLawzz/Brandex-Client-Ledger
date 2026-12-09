const express = require('express');
const path = require('path');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const ROOT = __dirname;

app.disable('x-powered-by');

app.use((req, res, next) => {
  if (req.path === '/server.js' || req.path === '/package.json' || req.path === '/package-lock.json') {
    return res.status(404).end();
  }
  next();
});

app.use(express.static(ROOT, { dotfiles: 'ignore' }));

app.get('*', (req, res) => {
  res.sendFile(path.join(ROOT, 'index.html'));
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Brandex Client Ledger server running at http://0.0.0.0:${PORT}`);
});
