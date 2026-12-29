import { addMedia, attachMedia, fullName, updatePerson } from '../core/model/edits'
import type { Person } from '../core/model/types'
import { useTree } from './tree'

/** Lets the user pick files, then links them to the person, or just adds them to the gallery. */
export async function pickMedia(person?: Person, asProfile = false): Promise<void> {
  try {
    const files = await window.desktop.addMediaFiles()
    if (files.length === 0) return
    useTree.getState().edit(person ? `Add photos to ${fullName(person)}` : 'Add photos', (t) => {
      if (!person) {
        addMedia(t, files)
        return
      }
      attachMedia(t, person.id, files)
      const photo = files.find((f) => f.mimeType.startsWith('image/'))
      if (asProfile && photo) updatePerson(t, person.id, { profileMediaId: photo.id })
    })
  } catch (error) {
    useTree.setState({ error: `Could not add the files. ${(error as Error).message.replace(/^.*?Error: /, '')}` })
  }
}
