import { useState, type ReactNode } from 'react'
import { Tick } from '../components/print/ExportDialog'
import { embedPhotos } from '../components/share/photos'
import { showDate } from '../components/TransferDialogs'
import { Button, Card, TextField } from '../components/ui'
import { isLiving } from '../core/dates/living'
import { newToken, shareLink } from '../core/share/link'
import { MIN_PASSWORD, pack } from '../core/share/pack'
import { shareTree } from '../core/share/prepare'
import { messageOf, useTree } from '../store/tree'
import { NoPeople } from './NoPeople'

const DEFAULTS = {
  hideLiving: true,
  photos: true,
  stories: true,
  locked: false,
  /** The secret part of the link. Kept, so that updating the tree does not break the link. */
  token: '',
  address: '',
  /** When the copy was made. Empty if there is none. */
  made: ''
}

export function ShareView() {
  const tree = useTree((s) => s.history.tree)
  const saved = useTree((s) => s.settings.share) as Partial<typeof DEFAULTS> | undefined
  const setSetting = useTree((s) => s.setSetting)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState('')
  const share = { ...DEFAULTS, ...saved }
  const set = (change: Partial<typeof DEFAULTS>) =>
    setSetting('share', { ...DEFAULTS, ...(useTree.getState().settings.share as object | undefined), ...change })
  const people = Object.values(tree.persons)
  if (people.length === 0) return <NoPeople />

  const living = people.filter((p) => isLiving(p)).length
  const link = share.token && shareLink(share.address, share.token)
  const short = share.locked && password.trim().length < MIN_PASSWORD

  const run = async (message: string, job: () => Promise<string | void>) => {
    setBusy(message)
    useTree.getState().dismiss()
    try {
      const notice = await job()
      if (notice) useTree.setState({ notice })
    } catch (error) {
      useTree.setState({ error: messageOf(error) })
    } finally {
      setBusy('')
    }
  }
  const make = (token: string) =>
    run('Making the shared copy…', async () => {
      const { tree: copy, leftOut } = await embedPhotos(shareTree(tree, share))
      await window.desktop.saveShare(token, await pack(copy, share.locked ? password : ''))
      const wasMade = share.made !== ''
      set({ token, made: new Date().toISOString() })
      return [
        wasMade ? 'Shared copy updated. Upload it again to change what people see.' : 'Shared copy made. It is only on this computer until you upload it.',
        leftOut > 0 && `${leftOut} ${leftOut === 1 ? 'photo' : 'photos'} could not be included.`
      ]
        .filter(Boolean)
        .join(' ')
    })

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4 p-6">
      <div>
        <h1 className="text-2xl font-semibold">Share Tree</h1>
        <p className="text-muted mt-1">
          Your tree is private. This makes a separate web page that relatives can look at but not change. Nobody can see it until you put it online yourself.
        </p>
      </div>

      <Card title="1. Choose what to share">
        <div className="flex flex-col gap-3">
          <Tick label="Hide living people’s details" checked={share.hideLiving} onValue={(hideLiving) => set({ hideLiving })} />
          <p className={`-mt-1.5 pl-6.5 ${share.hideLiving ? 'text-muted' : 'text-danger'}`}>
            {share.hideLiving
              ? `${living.toLocaleString()} of ${people.length.toLocaleString()} people count as living. Only their names and family links are shown.`
              : `Dates, places and photos of ${living.toLocaleString()} living people will be on the page. Ask them first.`}
          </p>
          <Tick label="Photos" checked={share.photos} onValue={(photos) => set({ photos })} />
          <Tick label="Life stories, notes and sources" checked={share.stories} onValue={(stories) => set({ stories })} />
          {share.stories && <p className="text-muted -mt-1.5 pl-6.5">These are shared as written, so check they do not mention anyone living.</p>}
          <Tick label="Lock it with a password" checked={share.locked} onValue={(locked) => set({ locked })} />
          {share.locked && (
            <div className="pl-6.5">
              <TextField label="Password" autoComplete="off" spellCheck={false} value={password} onValue={setPassword} />
              <p className="text-muted mt-1.5">
                At least {MIN_PASSWORD} characters. Three or four unrelated words are best. It is not saved, so write it down. You will type it again each time you update the copy.
              </p>
            </div>
          )}
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <Button look="primary" disabled={!!busy || short} onClick={() => void make(share.token || newToken())}>
              {share.made ? 'Update the shared copy' : 'Make the shared copy'}
            </Button>
            {share.made && (
              <Button disabled={!!busy} onClick={() => void run('', () => window.desktop.openShare('page'))}>
                See what they will see
              </Button>
            )}
            <span role="status" className="text-muted">
              {busy || (share.made && `Made ${showDate(share.made)}`)}
            </span>
          </div>
        </div>
      </Card>

      {share.made && (
        <>
          <Card title="2. Put it online">
            <ol className="flex list-decimal flex-col gap-3 pl-5">
              <li>
                Open Netlify, a free web host, and sign in or make a free account.
                <Buttons>
                  <Button onClick={() => void run('', () => window.desktop.openLink('https://app.netlify.com/drop'))}>Open Netlify</Button>
                </Buttons>
              </li>
              <li>
                Drag the whole “Shared website” folder onto that page.
                <Buttons>
                  <Button onClick={() => void run('', () => window.desktop.openShare('folder'))}>Show the folder</Button>
                </Buttons>
              </li>
              <li>
                Copy the address Netlify gives you and paste it here.
                <div className="mt-2">
                  <TextField label="Website address" placeholder="your-site.netlify.app" value={share.address} onValue={(address) => set({ address })} />
                </div>
              </li>
            </ol>
            <p className="text-muted mt-3">To update it later, make the copy again and drag the folder onto the Deploys page of the same site. The link stays the same.</p>
          </Card>

          <Card title="3. Send the link">
            {link ? (
              <>
                <p className="bg-page rounded-lg p-3 break-all select-text" data-link>
                  {link}
                </p>
                <Buttons>
                  <Button
                    look="primary"
                    onClick={() =>
                      void run('', async () => {
                        await navigator.clipboard.writeText(link)
                        return 'Link copied.'
                      })
                    }
                  >
                    Copy link
                  </Button>
                  <Button onClick={() => void run('', () => window.desktop.openLink(link))}>Open it</Button>
                </Buttons>
              </>
            ) : (
              <p className="text-muted">{share.address.trim() ? 'That does not look like a website address.' : 'Your link appears here once you have pasted the website address.'}</p>
            )}
            <p className="text-muted mt-3">
              Anyone with the whole link can open the page, and could pass it on. It cannot be guessed, and search engines are asked to stay away.
              {!share.locked && ' For more safety, lock it with a password.'}
            </p>
          </Card>

          <Card title="Stop sharing">
            <p className="text-muted">
              Delete the site on Netlify. That is the only thing that takes the page offline. Uploading a new version does not remove the old one, which Netlify keeps at an address of its own. People may also have saved copies.
            </p>
            <Buttons>
              <Button disabled={!!busy || short} onClick={() => void make(newToken())}>
                Make a new link
              </Button>
              <Button
                look="danger"
                disabled={!!busy}
                onClick={() =>
                  void run('Deleting…', async () => {
                    await window.desktop.deleteShare()
                    set({ made: '', token: '', address: '' })
                    return 'The copy on this computer is deleted. If you uploaded it, delete the site on Netlify too.'
                  })
                }
              >
                Delete the copy on this computer
              </Button>
            </Buttons>
          </Card>
        </>
      )}
    </div>
  )
}

const Buttons = ({ children }: { children: ReactNode }) => <div className="mt-2 flex flex-wrap gap-2">{children}</div>
