# MyCrann

A free, private family tree app for Windows. *Crann* is the Irish word for tree.

![The interactive tree, with made-up people](docs/screenshot.png)

## What it does

- Interactive tree, plus hourglass, pedigree, descendant, fan and family charts
- Profiles with events, photos, stories and sources, and dates as rough as "about 1890"
- Search, undo, a relationship calculator, and a duplicate finder that can merge people
- Prints and saves charts and reports as PDF, PNG, JPEG or SVG, including posters over several pages
- Imports and exports GEDCOM, the format most family tree programs use
- Automatic saving and backups
- An optional read-only web copy of your tree for relatives, with living people's details hidden

## Your tree stays private

The app starts empty, and this project contains no one's family tree. Yours is saved only on your own computer, in `Documents\MyCrann`. There is no account, and nothing goes online unless you choose to share it.

If your Documents folder is backed up to OneDrive, your tree goes there too.

## Install it

You need 64-bit Windows 10 or 11.

1. Open the [latest release](https://github.com/CabbageLettuce26/MyCrann/releases/latest).
2. Under **Assets**, download one of these:
   - `MyCrann-Setup` installs the app, with a Start menu entry and a desktop icon.
   - `MyCrann-Portable` runs without installing. It takes longer to start.
3. Open the file. The app is not signed, so Windows may say "Windows protected your PC". Choose **More info**, then **Run anyway**.

Uninstalling the app does not delete your tree.

## Share your tree

Nothing goes online until you upload it yourself.

1. Open **Share Tree** and choose what to include. Living people's details are hidden unless you change that.
2. Press **Make the shared copy**, then **See what they will see** to check it.
3. Press **Open Netlify** and sign in or make a free account. Without an account the site is soon deleted.
4. Press **Show the folder** and drag the whole `Shared website` folder onto the Netlify page.
5. Paste the address Netlify gives you into MyCrann. Copy the full link and send that.

**To update it:** make the copy again, then drag the folder onto the **Deploys** page of the same site. The link stays the same.

**To stop sharing:** delete the whole site on Netlify. Netlify keeps earlier uploads at addresses of their own, so uploading a new version does not remove the old one.

### How private is it?

- The link has 32 random characters in it, so it cannot be guessed. Anyone who is given it can open it and pass it on.
- The site's front page says only "There is nothing to see here".
- Search engines are asked not to list it.
- With a password, the tree is encrypted before it leaves your computer. Netlify cannot read it either. There is no way to recover a lost password, but you can make a new copy with a new one.
- The page cannot contact any other site, and visitors cannot change anything.
- Photos are made smaller, and hidden details such as where they were taken are removed. Documents are not shared.

Other hosts that take a plain folder work too, such as Cloudflare Pages. Avoid GitHub Pages on a free account, because it needs a public project where anyone can find the files.

## Build the .exe yourself

You need [Node.js](https://nodejs.org) 22.12 or newer. In PowerShell, in this folder:

```powershell
npm install
```

```powershell
npm run dist
```

It takes about 10 minutes. The two `.exe` files appear in `dist`.

To publish a new version, raise `version` in `package.json`, then push a matching tag such as `v1.0.1`. GitHub builds the app and adds it to the Releases page.

If `electron.exe` is reported missing, run this once and try again:

```powershell
node node_modules/electron/install.js
```

## Work on the code

| Command | What it does |
| --- | --- |
| `npm start` | Runs the last build |
| `npm run dev` | Runs with live reload. Run `npm run build` once first, or sharing will not work. |
| `npm run typecheck` | Checks the types |
| `npm test` | Runs the unit tests |
| `npm run test:app` | Drives the built app in throwaway folders. Needs Microsoft Edge. |

To run the last one against a finished app, set `MYCRANN_EXE` to the path of `dist\win-unpacked\MyCrann.exe`.
