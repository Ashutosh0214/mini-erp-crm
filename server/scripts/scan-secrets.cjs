// Reports file names only, never secret values or matching lines.
const fs = require('node:fs');
const cp = require('node:child_process');
const path = require('node:path');
const root = cp.execFileSync('git', ['rev-parse', '--show-toplevel']).toString().trim();
const git = args => cp.execFileSync('git', args, { cwd: root, maxBuffer: 20 * 1024 * 1024 }).toString();
const placeholder = value => /replace-with|USERNAME|PASSWORD@HOST|YOUR_|<[^>]+>/.test(value);
const secrets = [];
for (const name of ['server/.env', 'client/.env']) {
  const file = path.join(root, name);
  if (!fs.existsSync(file)) continue;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*(DATABASE_URL|DIRECT_URL|JWT_SECRET)\s*=\s*["']?(.*?)["']?\s*$/);
    if (!match || placeholder(match[2]) || match[2].length < 12) continue;
    secrets.push(match[2]);
    if (match[1].endsWith('URL')) { try { const u = new URL(match[2]); if (u.password.length > 6) secrets.push(decodeURIComponent(u.password)); } catch {} }
  }
}
const findings = [];
function scan(name, content) {
  if (/(^|\/)\.env($|\.(?!example$))/.test(name)) findings.push(name + ': environment file tracked');
  if (secrets.some(secret => content.includes(secret))) findings.push(name + ': matches a local secret');
  if (/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{60,}/.test(content)) findings.push(name + ': key/token signature');
  if (name.endsWith('.env.example')) for (const line of content.split(/\r?\n/)) {
    if (/^(DATABASE_URL|DIRECT_URL|JWT_SECRET)=/.test(line) && !placeholder(line.split('=').slice(1).join('='))) findings.push(name + ': non-placeholder example value');
  }
}
const files = [...new Set(git(['ls-files', '--cached', '--others', '--exclude-standard', '-z']).split('\0').filter(Boolean))];
for (const name of files) if (fs.existsSync(path.join(root, name))) scan(name, fs.readFileSync(path.join(root, name), 'utf8'));
// Check committed history as well as the current tracked/unignored working tree.
const objects = git(['rev-list', '--objects', '--all']).trim().split('\n');
let blobs = 0;
for (const entry of objects) {
  const [sha, ...name] = entry.split(' '); if (!name.length) continue;
  if (git(['cat-file', '-t', sha]).trim() !== 'blob') continue;
  blobs++; scan('history/' + name.join(' '), git(['cat-file', 'blob', sha]));
}
console.log(JSON.stringify({ workingFiles: files.length, historicalBlobs: blobs, findings: [...new Set(findings)] }, null, 2));
process.exitCode = findings.length ? 1 : 0;
