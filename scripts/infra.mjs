#!/usr/bin/env node
// Brings the whole Peekaboo cloud set-up up or down with Terraform.
//
//   node scripts/infra.mjs up              create or update everything (asks before changing anything)
//   node scripts/infra.mjs plan            show what `up` would change
//   node scripts/infra.mjs down            delete everything the stack made (asks first)
//   node scripts/infra.mjs down --state    ...and also the S3 bucket that holds Terraform's state
//   node scripts/infra.mjs output          print the stack's URL, IP and so on
//
// Add --module songs to work on the song bucket instead of the server (infra/songs).
//
// Options: --stack <name> (default "peekaboo"; settings in infra/stacks/<name>.tfvars),
// --yes (don't ask), --deploy (after `up`, run the GitHub deploy workflow).
// Anything after `--` goes straight to terraform.
//
// Needs: terraform 1.10+, AWS credentials (for example `aws login`), and for a stack that
// manages GitHub, the GitHub CLI signed in (`gh auth login`) or GITHUB_TOKEN set.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bootstrapDir = path.join(root, 'infra', 'bootstrap');
const argvForModule = process.argv.slice(2);
const moduleIndex = argvForModule.indexOf('--module');
const moduleName = moduleIndex >= 0 ? argvForModule[moduleIndex + 1] : 'stack';
if (!['stack', 'songs'].includes(moduleName)) { console.error('--module is stack or songs.'); process.exit(1); }
const stackDir = path.join(root, 'infra', moduleName);

const argv = process.argv.slice(2);
const dashdash = argv.indexOf('--');
const passthrough = dashdash >= 0 ? argv.slice(dashdash + 1) : [];
const args = dashdash >= 0 ? argv.slice(0, dashdash) : argv;
const command = args[0];
const flag = (f) => args.includes(f);
const option = (o, d) => { const i = args.indexOf(o); return i >= 0 ? args[i + 1] : d; };

const stack = option('--stack', 'peekaboo');
const yes = flag('--yes');
const varFile = path.join(root, 'infra', 'stacks', `${stack}.tfvars`);

function die(msg) { console.error(`\n${msg}`); process.exit(1); }

function tf(dir, tfArgs, { capture = false, allowFail = false } = {}) {
  const r = spawnSync('terraform', [`-chdir=${dir}`, ...tfArgs], {
    stdio: capture ? ['inherit', 'pipe', 'pipe'] : 'inherit',
    encoding: 'utf8',
  });
  if (r.error) die(r.error.code === 'ENOENT' ? 'Terraform is not installed: https://developer.hashicorp.com/terraform/install' : String(r.error));
  if (capture) { process.stdout.write(r.stdout ?? ''); process.stderr.write(r.stderr ?? ''); }
  if (r.status !== 0 && !allowFail) die(`terraform ${tfArgs[0]} failed.`);
  return { ok: r.status === 0, out: `${r.stdout ?? ''}${r.stderr ?? ''}` };
}

/** Creates (or adopts) the S3 bucket for Terraform state, and returns its name and region. */
function bootstrap() {
  console.log('== State bucket');
  tf(bootstrapDir, ['init', '-input=false', '-upgrade=false'], { capture: true });
  const first = tf(bootstrapDir, ['apply', '-input=false', '-auto-approve'], { capture: true, allowFail: true });
  if (!first.ok) {
    // The bucket exists but this machine has no local record of it: adopt it, then apply again.
    const m = first.out.match(/S3 Bucket \(([^)]+)\)[^\n]*BucketAlreadyOwnedByYou/) ?? first.out.match(/BucketAlreadyOwnedByYou[\s\S]*?(peekaboo-tfstate-\d+)/);
    if (!m) die('Could not set up the state bucket (see above).');
    tf(bootstrapDir, ['import', '-input=false', 'aws_s3_bucket.state', m[1]]);
    tf(bootstrapDir, ['apply', '-input=false', '-auto-approve']);
  }
  const out = outputs(bootstrapDir);
  if (!out.bucket) die('The state bucket has no outputs (see above).');
  return { bucket: out.bucket.value, region: out.region.value };
}

function stackInit({ bucket, region }) {
  console.log(`\n== Stack "${stack}"`);
  tf(stackDir, [
    'init', '-input=false', '-reconfigure',
    `-backend-config=bucket=${bucket}`,
    `-backend-config=key=stacks/${stack}${moduleName === 'stack' ? '' : `-${moduleName}`}.tfstate`,
    `-backend-config=region=${region}`,
  ]);
}

function githubToken() {
  if (process.env.GITHUB_TOKEN) return;
  const r = spawnSync('gh', ['auth', 'token'], { encoding: 'utf8' });
  if (r.status === 0 && r.stdout.trim()) process.env.GITHUB_TOKEN = r.stdout.trim();
}

function stackVars() {
  const v = [`-var=name=${stack}`];
  if (moduleName === 'stack' && fs.existsSync(varFile)) v.push(`-var-file=${varFile}`);
  return v;
}

function outputs(dir = stackDir) {
  const r = spawnSync('terraform', [`-chdir=${dir}`, 'output', '-json'], { encoding: 'utf8' });
  try { return JSON.parse(r.stdout); } catch { return {}; }
}

switch (command) {
  case 'plan':
  case 'up': {
    const state = bootstrap();
    githubToken();
    stackInit(state);
    if (command === 'plan') { tf(stackDir, ['plan', '-input=false', ...stackVars(), ...passthrough]); break; }
    tf(stackDir, ['apply', '-input=false', ...(yes ? ['-auto-approve'] : []), ...stackVars(), ...passthrough]);
    const o = outputs();
    if (moduleName === 'songs') { console.log(`\nSong bucket "${o.bucket?.value}" is ready. The next deploy hands it to the server.`); break; }
    console.log(`\nPeekaboo "${stack}" is up: ${o.url?.value ?? '(no url)'}  (${o.ip?.value ?? ''})`);
    console.log('A new server needs a minute or two to finish installing Docker before its first deploy.');
    if (flag('--deploy')) {
      const r = spawnSync('gh', ['workflow', 'run', 'ci-deploy.yml', '--ref', 'main'], { stdio: 'inherit', cwd: root });
      if (r.status === 0) console.log('Deploy started: gh run watch');
    } else {
      console.log('To put the app on it: gh workflow run ci-deploy.yml --ref main   (or merge to main)');
    }
    break;
  }
  case 'down': {
    const state = bootstrap();
    githubToken();
    stackInit(state);
    console.log(moduleName === 'songs'
      ? '\nThis deletes the song bucket. It refuses while songs are in it (unless force_destroy is set).'
      : `\nThis deletes the "${stack}" server and everything on it, including every family's pairing.`);
    tf(stackDir, ['destroy', '-input=false', ...(yes ? ['-auto-approve'] : []), ...stackVars(), ...passthrough]);
    if (flag('--state')) {
      console.log('\n== Removing the state bucket');
      tf(bootstrapDir, ['apply', '-input=false', '-auto-approve', '-var=force_destroy=true']);
      tf(bootstrapDir, ['destroy', '-input=false', ...(yes ? ['-auto-approve'] : []), '-var=force_destroy=true']);
    }
    break;
  }
  case 'output': {
    const state = bootstrap();
    stackInit(state);
    tf(stackDir, ['output', ...passthrough]);
    break;
  }
  default:
    console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 15).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
    process.exit(command ? 1 : 0);
}
