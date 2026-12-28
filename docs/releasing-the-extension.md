# Releasing the extension

Servers and the extension are released separately. A server is updated in minutes, the extension only after a review, so **a server has to keep working with the extension that people have**.

## A new version

1. Raise `extension.version` in `settings/settings.ts` and merge it to `main`.
2. Tag that commit and push the tag:

   ```sh
   git tag extension-v2.6.0 && git push origin extension-v2.6.0
   ```

The workflow "Release the extension" tests it and hands it to both stores. A job that failed can be run again; it skips what is done.

|         | Where it is                                                   | Who looks at it                          | When people get it                                |
| ------- | ------------------------------------------------------------- | ---------------------------------------- | ------------------------------------------------- |
| Chrome  | Chrome Web Store, unlisted: only the link leads to it         | Google, usually for days                 | Some hours after the approval, which publishes it |
| Firefox | GitHub Pages, signed by Mozilla but not listed in its catalog | A program, sometimes a person afterwards | Within a day after the workflow ends              |

- **Google reviews one version at a time.** While it does, the `chrome` job of the next one fails. Wait, or cancel the review in the dashboard, and run the job again.
- **A new permission turns the extension off** in Chrome until people agree to it. It also needs a reason in the dashboard.
- **Raise `extension.minimumVersion` last**, once both stores have the version it names. The app sends people with an older one there.
- **When people cannot wait for Google**, they can load `tlaf-chrome-manual.zip` from the GitHub release by hand. It has the id of the one in the store, so the app finds it.

## What must not change

- **The address in `extension.site`.** Every Firefox asks it for updates, and one that was installed with another address never learns of the new one. Renaming the repository or its owner breaks it.
- **`firefoxId`, and `key` with `id`.** Browsers would take it for another extension, without the recordings that wait in the old one.

## Where the access is

The GitHub environment `extension-stores`, which only tags `extension-v*` may use, holds all of it:

- **Google:** no key. Google Cloud trusts that environment of this repository to act as the service account in `GOOGLE_SERVICE_ACCOUNT`, which the store's dashboard lists under Account.
- **Mozilla:** `AMO_ISSUER` and `AMO_SECRET`, from [the page with API keys](https://addons.mozilla.org/developers/addon/api/key/).

The texts and pictures in the Chrome Web Store are changed in its dashboard by hand. When the extension starts to collect something else, change `extension/site/privacy.html`, the page that connects it (`extension/src/connection/screens.ts`), the declaration in the dashboard, and `data_collection_permissions` in `extension/scripts/build.ts` together.

## A fork

People can use the published extension with the server of any fork. One that changes the extension needs its own `id`, `key`, `firefoxId` and `site`. The Chrome Web Store takes the first version only by hand, from `extension/dist-stores/tlaf-chrome-store.zip`, and shows its key afterwards.
