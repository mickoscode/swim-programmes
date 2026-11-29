// AWS Lambda entry point (placeholder until the API lands).
export async function handler() {
  return { statusCode: 503, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }, body: JSON.stringify({ error: 'not-deployed' }) };
}
