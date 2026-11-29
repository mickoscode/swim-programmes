// DynamoDB implementation of the key-value store described in ./memory.js. One table, keys PK/SK, one index (gsi1).
// Written against the AWS SDK v3 that the Lambda runtime provides.
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, PutCommand, UpdateCommand, DeleteCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';

export function createDynamoStore({ tableName, endpoint, region, now = Date.now }) {
  const local = endpoint ? { endpoint, region: 'local', credentials: { accessKeyId: 'x', secretAccessKey: 'x' } } : {};
  // A small provisioned table can throttle a bulk copy for a moment: retry patiently.
  const doc = DynamoDBDocumentClient.from(
    new DynamoDBClient({ maxAttempts: 10, retryMode: 'adaptive', ...(region ? { region } : {}), ...local }),
    { marshallOptions: { removeUndefinedValues: true } },
  );
  const T = tableName;
  const nowSec = () => Math.floor(now() / 1000);
  // DynamoDB removes expired items eventually, not at once.
  const live = (item) => (item && (item.ttl === undefined || item.ttl > now() / 1000) ? item : null);
  const conditionFailed = (e) => e?.name === 'ConditionalCheckFailedException';

  async function queryAll(params) {
    const items = [];
    let ExclusiveStartKey;
    do {
      const r = await doc.send(new QueryCommand({ TableName: T, ...params, ExclusiveStartKey }));
      items.push(...(r.Items ?? []));
      ExclusiveStartKey = r.LastEvaluatedKey;
    } while (ExclusiveStartKey);
    return items.filter(live);
  }

  async function put(pk, sk, data, { ifAbsent, ifMatch, ttl, index } = {}) {
    const Item = { PK: pk, SK: sk, data };
    if (ttl !== undefined) Item.ttl = nowSec() + ttl;
    if (index) Object.assign(Item, { gsi1pk: index.pk, gsi1sk: index.sk });
    const params = { TableName: T, Item };
    if (ifAbsent) {
      Object.assign(params, {
        ConditionExpression: 'attribute_not_exists(PK) OR #ttl <= :now',
        ExpressionAttributeNames: { '#ttl': 'ttl' }, ExpressionAttributeValues: { ':now': nowSec() },
      });
    } else if (ifMatch) {
      Object.assign(params, {
        ConditionExpression: '#d.#f = :v',
        ExpressionAttributeNames: { '#d': 'data', '#f': ifMatch.field }, ExpressionAttributeValues: { ':v': ifMatch.value },
      });
    }
    try {
      await doc.send(new PutCommand(params));
      return true;
    } catch (e) {
      if (conditionFailed(e)) return false;
      throw e;
    }
  }

  async function increment(pk, sk, ttl) {
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        const r = await doc.send(new UpdateCommand({
          TableName: T, Key: { PK: pk, SK: sk },
          UpdateExpression: 'ADD #d.#c :one', ConditionExpression: 'attribute_exists(PK)',
          ExpressionAttributeNames: { '#d': 'data', '#c': 'count' }, ExpressionAttributeValues: { ':one': 1 }, ReturnValues: 'ALL_NEW',
        }));
        return r.Attributes.data.count;
      } catch (e) {
        if (!conditionFailed(e)) throw e;
      }
      // First hit: create the counter. If someone else just did, count on theirs.
      if (await put(pk, sk, { count: 1 }, { ifAbsent: true, ttl })) return 1;
    }
    throw new Error('could not count');
  }

  return {
    async get(pk, sk) {
      const r = await doc.send(new GetCommand({ TableName: T, Key: { PK: pk, SK: sk }, ConsistentRead: true }));
      return live(r.Item)?.data ?? null;
    },
    put,
    async delete(pk, sk) { await doc.send(new DeleteCommand({ TableName: T, Key: { PK: pk, SK: sk } })); },
    // consistent: false halves the read cost, for public pages that are cached anyway.
    async query(pk, skPrefix = '', { consistent = true } = {}) {
      // DynamoDB rejects begins_with with an empty string.
      const items = await queryAll({
        ConsistentRead: consistent,
        KeyConditionExpression: skPrefix ? 'PK = :pk AND begins_with(SK, :p)' : 'PK = :pk',
        ExpressionAttributeValues: skPrefix ? { ':pk': pk, ':p': skPrefix } : { ':pk': pk },
      });
      return items.map((i) => ({ sk: i.SK, data: i.data }));
    },
    async queryIndex(indexPk) {
      const items = await queryAll({ IndexName: 'gsi1', KeyConditionExpression: 'gsi1pk = :pk', ExpressionAttributeValues: { ':pk': indexPk } });
      return items.map((i) => i.data);
    },
    increment,
  };
}
