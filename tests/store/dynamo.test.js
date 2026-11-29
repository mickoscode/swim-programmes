// The store contract against the real DynamoDB API (DynamoDB Local). Needs DYNAMODB_ENDPOINT.
import { CreateTableCommand, DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { createDynamoStore } from '../../api/store/dynamo.js';
import { storeContract } from './contract.js';

const endpoint = process.env.DYNAMODB_ENDPOINT;
if (!endpoint) throw new Error('Set DYNAMODB_ENDPOINT (see README.md).');
const tableName = `test-${Date.now()}`;
const client = new DynamoDBClient({ endpoint, region: 'local', credentials: { accessKeyId: 'x', secretAccessKey: 'x' } });
const key = (name, type) => ({ AttributeName: name, KeyType: type });
await client.send(new CreateTableCommand({
  TableName: tableName,
  BillingMode: 'PAY_PER_REQUEST',
  AttributeDefinitions: ['PK', 'SK', 'gsi1pk', 'gsi1sk'].map((n) => ({ AttributeName: n, AttributeType: 'S' })),
  KeySchema: [key('PK', 'HASH'), key('SK', 'RANGE')],
  GlobalSecondaryIndexes: [{ IndexName: 'gsi1', KeySchema: [key('gsi1pk', 'HASH'), key('gsi1sk', 'RANGE')], Projection: { ProjectionType: 'ALL' } }],
}));

storeContract('dynamodb store', (now) => createDynamoStore({ tableName, endpoint, now }));
