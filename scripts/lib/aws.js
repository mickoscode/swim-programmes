// For the admin scripts: the deployed site's store and settings, from site.config.json. Uses your AWS credentials.
import { readFile } from 'node:fs/promises';
import { createRepo } from '../../api/repo.js';
import { createDynamoStore } from '../../api/store/dynamo.js';

export const config = JSON.parse(await readFile(new URL('../../site.config.json', import.meta.url), 'utf8'));

export function deployedRepo() {
  const store = createDynamoStore({ tableName: `${config.app_name}-main`, region: config.aws_region });
  return createRepo(store, Date.now);
}
