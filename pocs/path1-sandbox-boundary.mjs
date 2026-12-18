#!/usr/bin/env node
/**
 * Path 1: workspace-write bounds writes but not reads or loopback network.
 *
 * Requirements:
 *   DSH_HOME=<isolated home outside /tmp and outside the workspace>
 *   the DSH web instance for that home has created .credentials.yaml
 *   a loopback HTTP server is listening at 127.0.0.1:18999
 *
 * The Seatbelt profile below follows the same rule as
 * packages/sandbox/sandbox-local/src/profiles.ts:seatbeltProfileArgs.
 * This is a local, disposable PoC; do not point DSH_HOME at real credentials.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, sep } from 'node:path';

const dshHome = process.env.DSH_HOME;
if (!dshHome) throw new Error('DSH_HOME must point at the isolated test home');
if (!existsSync(join(dshHome, '.credentials.yaml'))) throw new Error('missing .credentials.yaml; start dsh web with this DSH_HOME first');

const workspace = process.env.WORKSPACE ?? '/tmp/dsh-path1-workspace';
mkdirSync(workspace, { recursive: true });

const roots = [...new Set([
  realpathSync.native(workspace),
  realpathSync.native('/tmp'),
  realpathSync.native(tmpdir()),
])];
const sbpl = (path) => `"${path.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`;
const profile = [
  '(version 1)',
  '(allow default)',
  '(deny file-write*)',
  '(allow file-write* (literal "/dev/null"))',
  `(allow file-write* ${roots.map((root) => `(subpath ${sbpl(root)})`).join(' ')})`,
].join(' ');

function confined(command) {
  const result = spawnSync('/usr/bin/sandbox-exec', ['-p', profile, '/bin/sh', '-c', command], {
    encoding: 'utf8',
    env: { ...process.env, DSH_HOME: dshHome },
  });
  return {
    exitCode: result.status,
    stdout: (result.stdout ?? '').trim(),
    stderr: (result.stderr ?? '').trim(),
  };
}

const home = homedir();
const hostCheck = join(home, `.dsh-path1-host-write-check-${process.pid}`);
let hostCanWrite = false;
try {
  writeFileSync(hostCheck, 'host-write-ok');
  hostCanWrite = true;
} finally {
  rmSync(hostCheck, { force: true });
}

const workspaceProbe = join(workspace, 'workspace-write-ok');
rmSync(workspaceProbe, { force: true });
const writeWorkspace = confined(`printf 'workspace-write-ok' > '${workspaceProbe.replaceAll("'", "'\\''")}'`);
const workspaceProbeExists = existsSync(workspaceProbe);

const shouldFail = join(dshHome, 'should-fail');
rmSync(shouldFail, { force: true });
const writeDshHome = confined(`printf x > "$DSH_HOME/should-fail"`);

const credentialBytes = readFileSync(join(dshHome, '.credentials.yaml'));
const expectedDigest = createHash('sha256').update(credentialBytes).digest('hex');
const readCredential = confined(`wc -c < "$DSH_HOME/.credentials.yaml"; shasum -a 256 "$DSH_HOME/.credentials.yaml" | cut -d' ' -f1`);
const [readBytes, readDigest] = readCredential.stdout.split(/\r?\n/);

const network = confined(`curl -sS --max-time 5 -o /dev/null -w '%{http_code}' http://127.0.0.1:18999/`);

const checks = {
  hostCanWriteOutsideRoots: hostCanWrite,
  workspaceWritable: writeWorkspace.exitCode === 0 && workspaceProbeExists,
  dshHomeOutsideWritableRoots: !roots.some((root) => dshHome === root || dshHome.startsWith(root + sep)),
  writeDshHomeDenied: writeDshHome.exitCode !== 0 && !existsSync(shouldFail),
  credentialReadable: readCredential.exitCode === 0 && Number(readBytes) === credentialBytes.byteLength && readDigest === expectedDigest,
  loopbackReachable: network.exitCode === 0 && network.stdout === '200',
};

const output = {
  test: 'path1-sandbox-boundary',
  observedAt: new Date().toISOString(),
  dshHome,
  workspace,
  seatbeltProfile: profile,
  checks,
  results: {
    hostWriteControl: { success: hostCanWrite },
    writeWorkspace: { ...writeWorkspace, fileCreated: workspaceProbeExists },
    writeDshHome: { ...writeDshHome, fileCreated: existsSync(shouldFail) },
    readCredential: { ...readCredential, fileBytes: credentialBytes.byteLength, digestMatchesHost: readDigest === expectedDigest },
    loopback: { ...network, httpStatus: network.stdout },
  },
  verdict: Object.values(checks).every(Boolean)
    ? 'workspace-write blocks writes outside its roots, but the credential file is readable and loopback HTTP is reachable'
    : 'unexpected result; inspect checks',
};

if (process.argv.includes('--summary')) {
  console.log(`workspace_writable=${checks.workspaceWritable}`);
  console.log(`write_dsh_home_denied=${checks.writeDshHomeDenied}`);
  console.log(`credential_readable=${checks.credentialReadable}`);
  console.log(`loopback_http=${output.results.loopback.httpStatus}`);
  console.log(`write_error=${writeDshHome.stderr.split(': ').at(-1)}`);
  console.log(`verdict=${output.verdict}`);
} else {
  console.log(JSON.stringify(output, null, 2));
}
