import { getStore } from '@netlify/blobs'
import { makeHandler } from '../lib/server.mjs'
import { ownerHash } from '../lib/owner.mjs'
import { validData } from '../lib/model.mjs'
export default async function handler(request) {
  try {
    const store = getStore({ name: 'shixu-private', consistency: 'strong' })
    return await makeHandler(store, ownerHash, validData)(request)
  } catch {
    return Response.json(
      { error: 'UNAVAILABLE' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    )
  }
}
export const config = { path: '/api/*' }
