---
description: Put the current version online
---
1. Run `npm run check`. Stop if anything fails.
2. Make sure `git status` lists no `.env` or key files.
3. Show the owner what will change and ask before pushing: pushing to `main` updates the live site.
4. After their yes, commit, push, wait for Vercel, then open `/api/health` on the live site. It should say `{"ok":true}`.
