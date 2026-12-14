require('dotenv').config();
const path = require('path');
app.use(express.static(path.join(__dirname, '../frontend/dist')));
const crypto = require('crypto');
const express = require('express');
const cors = require('cors');
const session = require('express-session');
const jsforce = require('@jsforce/jsforce-node');

const app = express();

app.use(cors({
  origin: process.env.FRONTEND_URL,
  credentials: true
}));
app.use(express.json());
app.use(express.static(path.join(__dirname, '../frontend/dist')));
app.use(session({
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  proxy: true,
  cookie: {
    secure: true,
    sameSite: 'none',
    httpOnly: true
  }
}));

const oauth2 = new jsforce.OAuth2({
  loginUrl: 'https://login.salesforce.com',
  clientId: process.env.SF_CLIENT_ID,
  clientSecret: process.env.SF_CLIENT_SECRET,
  redirectUri: process.env.SF_REDIRECT_URI
});

// 1. Login route (with PKCE)
app.get('/oauth/login', (req, res) => {
  const codeVerifier = crypto.randomBytes(32).toString('base64url');
  const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');
  req.session.codeVerifier = codeVerifier;

  const url = oauth2.getAuthorizationUrl({
    scope: 'api refresh_token',
    code_challenge: codeChallenge,
    code_challenge_method: 'S256'
  });
  res.redirect(url);
});

// 2. Callback route (with PKCE)
app.get('/oauth/callback', async (req, res) => {
  try {
    const conn = new jsforce.Connection({ oauth2 });
    await conn.authorize(req.query.code, {
      code_verifier: req.session.codeVerifier
    });
    req.session.accessToken = conn.accessToken;
    req.session.instanceUrl = conn.instanceUrl;
    req.session.refreshToken = conn.refreshToken;
    res.redirect(`${process.env.FRONTEND_URL}?login=success`);
  } catch (err) {
    console.error(err);
    res.status(500).send('OAuth failed: ' + err.message);
  }
});

// Helper to get connection
function getConnection(req) {
  return new jsforce.Connection({
    instanceUrl: req.session.instanceUrl,
    accessToken: req.session.accessToken
  });
}

// Check auth status
app.get('/api/status', (req, res) => {
  res.json({ loggedIn: !!req.session.accessToken });
});

// Field map for objects (5-10 fields each)
const FIELD_MAP = {
  Account: ['Name', 'Industry', 'Phone', 'Website', 'BillingCity'],
  Opportunity: ['Name', 'StageName', 'Amount', 'CloseDate', 'Probability'],
  Lead: ['FirstName', 'LastName', 'Company', 'Status', 'Email'],
  Contact: ['FirstName', 'LastName', 'Email', 'Phone', 'Title'],
  Case: ['CaseNumber', 'Subject', 'Status', 'Priority', 'Origin']
};

// Fetch records with pagination (20 at a time)
app.get('/api/records/:object', async (req, res) => {
  if (!req.session.accessToken) return res.status(401).json({ error: 'Not logged in' });
  const obj = req.params.object;
  if (!FIELD_MAP[obj]) return res.status(400).json({ error: 'Invalid object' });
  const fields = FIELD_MAP[obj];
  const limit = 20;
  const offset = parseInt(req.query.offset || '0');

  try {
    const conn = getConnection(req);
    const soql = `SELECT Id, ${fields.join(', ')} FROM ${obj} LIMIT ${limit} OFFSET ${offset}`;
    const result = await conn.query(soql);
    res.json({ records: result.records, totalSize: result.totalSize, done: result.done });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Create
app.post('/api/records/:object', async (req, res) => {
  if (!req.session.accessToken) return res.status(401).json({ error: 'Not logged in' });
  try {
    const conn = getConnection(req);
    const result = await conn.sobject(req.params.object).create(req.body);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Update
app.put('/api/records/:object/:id', async (req, res) => {
  if (!req.session.accessToken) return res.status(401).json({ error: 'Not logged in' });
  try {
    const conn = getConnection(req);
    const result = await conn.sobject(req.params.object).update({ Id: req.params.id, ...req.body });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Delete
app.delete('/api/records/:object/:id', async (req, res) => {
  if (!req.session.accessTo
    ken) return res.status(401).json({ error: 'Not logged in' });
  try {
    const conn = getConnection(req);
    const result = await conn.sobject(req.params.object).destroy(req.params.id);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.use((req, res, next) => {
  if (req.path.startsWith('/api') || req.path.startsWith('/oauth')) {
    return next();
  }
  res.sendFile(path.join(__dirname, '../frontend/dist/index.html'));
});

app.listen(process.env.PORT, () => {
  console.log(`Backend running on http://localhost:${process.env.PORT}`);
});