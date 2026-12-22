import { getStore } from '@netlify/blobs'
import { dispatchReminders } from '../lib/push.mjs'
export default async function reminders() {
  try {
    const store = getStore({ name: 'shixu-private', consistency: 'strong' })
    const stats = await dispatchReminders(store)
    const minute = new Date().getUTCMinutes()
    if (stats.failed || stats.sent || stats.expired || minute % 5 === 0)
      console.log('reminder-tick', JSON.stringify(stats))
  } catch {
    console.error('Unable to read reminder registry')
    throw Error('Reminder scheduler unavailable')
  }
}
export const config = { schedule: '* * * * *' }
