// Manage service accounts: non-human MCP callers (e.g. the fcclaude Discord
// bot) that authenticate with a static bearer token instead of Google.
//
//   node service-user.js create <name>            create the account, print its token
//   node service-user.js rotate <name>            issue a new token (revokes the old one)
//   node service-user.js grant  <name> <group_id> let it act in a group
//   node service-user.js revoke <name> <group_id>
//   node service-user.js list
//
// The token is shown once and only its SHA-256 is stored. A service account is
// never a group member (it would take a share of equal splits); `grant` is what
// gives it reach.

import crypto from 'node:crypto';
import db, {
  getGroup,
  getServiceUserByName,
  createServiceUser,
  replaceServiceToken,
  grantServiceAccess,
  revokeServiceAccess,
  getServiceGroups,
} from './db.js';

const [cmd, name, groupArg] = process.argv.slice(2);

function die(msg) {
  console.error(msg);
  process.exit(1);
}

function issueToken(user) {
  const token = 'split_svc_' + crypto.randomBytes(32).toString('base64url');
  replaceServiceToken(user.id, crypto.createHash('sha256').update(token).digest('hex'));
  console.log(`Token for ${user.name} (shown once):\n${token}`);
}

function requireUser() {
  if (!name) die('Missing service account name.');
  const user = getServiceUserByName(name);
  if (!user) die(`No service account named "${name}".`);
  return user;
}

function requireGroup() {
  const group = getGroup(parseInt(groupArg, 10));
  if (!group) die(`No group with id "${groupArg}".`);
  return group;
}

if (cmd === 'create') {
  if (!name || !/^[a-z0-9_-]+$/i.test(name)) die('Usage: node service-user.js create <name>');
  if (getServiceUserByName(name)) die(`Service account "${name}" already exists. Use rotate for a new token.`);
  const user = createServiceUser(name, `${name.toLowerCase()}@service.split`);
  console.log(`Created service account ${user.name} (id ${user.id}).`);
  issueToken(user);
} else if (cmd === 'rotate') {
  issueToken(requireUser());
} else if (cmd === 'grant') {
  const user = requireUser();
  const group = requireGroup();
  grantServiceAccess(user.id, group.id);
  console.log(`${user.name} can now act in "${group.name}" (#${group.id}).`);
} else if (cmd === 'revoke') {
  const user = requireUser();
  const group = requireGroup();
  revokeServiceAccess(user.id, group.id);
  console.log(`${user.name} can no longer act in "${group.name}" (#${group.id}).`);
} else if (cmd === 'list') {
  const users = db.prepare('SELECT * FROM users WHERE is_service = 1 ORDER BY id').all();
  if (!users.length) console.log('No service accounts.');
  for (const u of users) {
    const groups = getServiceGroups(u.id).map(g => `#${g.id} ${g.name}`).join(', ') || 'no groups';
    console.log(`${u.name} (id ${u.id}): ${groups}`);
  }
} else {
  die('Usage: node service-user.js <create|rotate|grant|revoke|list> [name] [group_id]');
}
