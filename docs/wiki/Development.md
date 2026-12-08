# Development

## Library

```sh
cd packages/ui-next-meteor
npm install
npm test           # vitest
npm run typecheck
npm run build      # tsup -> dist/ (or `npm run dev` to rebuild on save)
```

## Demo app

Build the library first, then:

```sh
cd examples/demo
meteor npm install
meteor run         # http://localhost:3000
```

The demo seeds 5,000 contacts into MongoDB on first start.

### Refreshing the library in the demo

The demo's `.npmrc` sets `install-links=true`, so npm copies the built library into `node_modules` instead of symlinking the package folder. A symlink would pull in the library's own dev copy of React and break hooks ("Invalid hook call").

A plain `npm install` won't refresh that copy, so after changing the library run:

```sh
cd examples/demo
meteor npm run sync:lib   # rebuilds the library, deletes the old copy, installs the new one
```

## Running Meteor in Claude Code cloud sessions

Claude's built-in cloud environment blocks Meteor's download hosts. Select the personal **ui-next-meteor** environment in the project's settings (Cloud environment). It allows `install.meteor.com`, `static.meteor.com`, `static-meteor.netdna-ssl.com`, `packages.meteor.com` and `warehouse.meteor.com`, so `curl https://install.meteor.com/ | sh` works there. When running as root, Meteor needs `--allow-superuser`.

## Screenshots

The screenshots live in the main repository under `docs/screenshots/`, so they are versioned with the code. Replace a file there to update its picture here.

## Editing these docs

The wiki is published from `docs/wiki/` in the main repository by the **Publish wiki** workflow (`.github/workflows/wiki.yml`), which runs on every push to `main` that touches that folder. Edit the Markdown there, in a pull request like code. Changes made in the wiki's web editor are overwritten by the next publish.

Page names come from file names (`Form-View.md` is the "Form View" page), `_Sidebar.md` is the sidebar, and `[[Page Name]]` links between pages.
