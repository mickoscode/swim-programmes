// site.config.json is the one file a new owner edits: it must be complete and sensible.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const config = JSON.parse(readFileSync(new URL('../../site.config.json', import.meta.url), 'utf8'));

test('names are valid for AWS', () => {
  assert.match(config.app_name, /^[a-z][a-z0-9-]{1,36}[a-z0-9]$/);
  assert.doesNotMatch(config.app_name, /^(ci|tfstate)-/);
  assert.match(config.aws_region, /^[a-z]{2}-[a-z]+-\d$/);
});

test('GitHub settings and limits are filled in', () => {
  for (const key of ['github_owner', 'github_repo', 'github_admin_user', 'site_name', 'tagline']) assert.ok(config[key]?.length > 0, key);
  assert.ok(['public', 'private'].includes(config.github_repo_visibility));
  assert.equal(typeof config.create_github_oidc_provider, 'boolean');
  for (const key of ['api_throttle_rate_limit', 'api_throttle_burst_limit', 'lambda_reserved_concurrency', 'log_retention_days']) assert.ok(Number.isInteger(config[key]), key);
  new Intl.DateTimeFormat('en-AU', { timeZone: config.default_time_zone });
});

test('DynamoDB stays inside the always-free capacity (table plus the 5 unit index)', () => {
  assert.ok(config.dynamodb_read_capacity + 5 <= 25);
  assert.ok(config.dynamodb_write_capacity + 5 <= 25);
});
