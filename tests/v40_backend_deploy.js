// Deployment guide creates one version, applies it to all three existing deployments, checks each URL, and explains rollback.
const fs = require('fs'), path = require('path'), G = require('./lib_g6.js');
const NAME = 'v40_backend_deploy';
let ok = true, why = '';
const fail = s => { ok = false; why += s + '; '; };
try {
  const root = process.env.REPO || path.resolve(__dirname, '..');
  const doc = fs.readFileSync(path.join(root, 'backend/DEPLOY.md'), 'utf8');
  const gs = fs.readFileSync(path.join(root, 'backend/Code.gs'), 'utf8');
  if (!/first deployment[\s\S]*?New version/i.test(doc) || !/other two[\s\S]*?same version/i.test(doc)) fail('one shared version steps missing');
  if (!/three existing web app deployments/.test(doc) || !/all three existing `\/exec` addresses/.test(doc) || !/prior known-good version/.test(doc)) fail('project check, address verification, or rollback missing');
  if (/INTAKE_TOKEN\s*[:=]\s*\S+|ANTHROPIC_API_KEY\s*[:=]\s*\S+/.test(doc)) fail('document contains a secret-like value');
  if (!/all three deployments together/.test(gs) || !/same version/.test(gs) || !/three deployments/.test(gs)) fail('Code.gs update note does not match the guide');
} catch (e) { fail(e.stack || e.message); }
G.report(NAME, ok, why);
