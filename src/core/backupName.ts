/** When a backup was made, from its name. */
export function backupTime(name: string): string {
  const [, day, hour, minute, second] = /^mycrann-(\d{4}-\d{2}-\d{2})_(\d{2})-(\d{2})-(\d{2})/.exec(name)!
  return new Date(`${day}T${hour}:${minute}:${second}`).toISOString()
}
