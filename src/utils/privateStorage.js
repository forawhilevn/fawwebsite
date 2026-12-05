// Payment-proof photos sent by customers are private: they are NOT inside public/ or the public
// upload folder, and only a logged-in admin can open them (see complaintAdminController.serveProof).
const fs = require('fs');
const os = require('os');
const path = require('path');
const storage = require('./storage');

function pickDir() {
  if (process.env.PRIVATE_ROOT) return path.resolve(process.env.PRIVATE_ROOT);
  if (storage.SEPARATE) return path.join(os.homedir(), 'faw-private', 'complaints');
  return path.join(__dirname, '..', '..', 'private-uploads', 'complaints');
}

let DIR = pickDir();
try { fs.mkdirSync(DIR, { recursive: true }); } catch (err) {
  DIR = path.join(os.tmpdir(), 'faw-private-complaints');
  try { fs.mkdirSync(DIR, { recursive: true }); } catch (e) { /* ignore */ }
}

const SAFE_NAME = /^[A-Za-z0-9._-]{8,80}$/;
function filePath(name) { return SAFE_NAME.test(String(name || '')) && !String(name).includes('..') ? path.join(DIR, name) : null; }
function remove(names) { (names || []).forEach((n) => { const p = filePath(n); if (p) fs.unlink(p, () => {}); }); }

module.exports = { DIR, filePath, remove };
