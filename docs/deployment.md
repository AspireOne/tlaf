# Deployment

`docker-compose.yaml` runs the whole app on one machine:

- **`app`**: the server, with the web app and the extension to download. The database and the audio are in the `data` volume.
- **`stt`**: the speech worker. It keeps nothing but the downloaded model, in the `models` volume. It must not be reachable from outside; only `app` calls it.

## On a server

1. Set `PUBLIC_URL` to the address people will use, such as `https://tlaf.example.com`, `DEEPSEEK_API_KEY`, and the two [Google keys](#google-keys). They are only needed at run time, so in Coolify make them runtime-only. For a company, also set `GOOGLE_OAUTH_ALLOWED_DOMAIN`. Fill in the [privacy policy](#privacy-policy).
2. Point a reverse proxy with HTTPS at port 3300 of `app`. Over HTTPS the session cookie is marked secure.
3. Start it and sign in before you tell anybody the address: the first person to do so becomes the administrator. With an allowed domain set, that has to be somebody from it. Add people from outside the allowed domain in the settings.

### Google keys

In the [Google Cloud Console](https://console.cloud.google.com), create a project and open Google Auth Platform:

1. **Branding:** any name and your address.
2. **Audience:** External. Internal would shut out everybody outside your company's domain.
3. **Clients:** a web application whose redirect URI is `PUBLIC_URL` followed by `/api/session/google/callback`. For development that is `http://localhost:5300/api/session/google/callback`, for Docker on your own computer the same with port 3300. Google accepts only `https` with a real domain name, or `localhost`.
4. Put the client's ID and secret into `GOOGLE_OAUTH_CLIENT_ID` and `GOOGLE_OAUTH_CLIENT_SECRET`.

There is no need to publish the app or to list test users: Tl;Af asks only for the name and the address, and [Google does not apply the limits of testing to that](https://support.google.com/cloud/answer/15549945). They are therefore no protection either. Who gets in is decided in Tl;Af.

### Privacy policy

The app has one at `/privacy`, open to everybody. Its text describes what the software does, so it is the same on every server. Whoever runs the server is responsible for the data on it, and the text names them: set `OPERATOR_NAME` (the company or person, with a postal address) and `OPERATOR_EMAIL` (who answers questions about personal data; the data protection officer, if you have one). Until then the page says that they are missing.

Before you let people in, check that the text is true for you. The software cannot know these things:

- **The legal basis.** The text relies on legitimate interest. Write down why yours outweighs the interests of the people recorded, or change the text.
- **DeepSeek.** The text says that transcripts go to China, and that the operator provides the safeguards for that on request. You have to have them.
- **What you add.** The logs of a reverse proxy, copies of backups elsewhere, a hosting company: tell people about them, and how long you keep them.

When a change of the app makes the text wrong, change it in `web/app/shell/privacy-page.tsx` together with its date.

### The extension

Everybody installs the extension from the app itself and connects it there. It is the same for every server, so after changing `PUBLIC_URL` nobody downloads it again: they open the app at its new address and click "Připojit rozšíření", or in Firefox the extension's toolbar button. Keep the old address working until everybody's last recordings have arrived, because they still go there. After an update of the extension, they replace the files in its folder and reload it in `chrome://extensions`. Firefox forgets the extension whenever it closes, until [Mozilla signs it](architecture.md#firefox), so there they load it again each time. In both, recordings made with the older one still work as long as the API does.

## Size

The worker needs 1 to 2 GB of memory, [depending on the model](speech-model.md), and uses up to four threads while it transcribes; `STT_THREADS` changes that. Next to other services, set `STT_MEMORY_LIMIT`, such as `2500m`: a worker that wants more is then restarted instead of taking memory from them. A Raspberry Pi 5 with 4 GB runs the default model, but keep to that one there. Three calls at once are fine when the processor transcribes faster than all of them talk. Otherwise nothing is lost, the notes only come later.

Audio takes about 115 MB per hour of speech while a meeting is kept in full, and is deleted after the number of days set in the app (365 at first). Transcripts and notes stay. With less than 2 GB free on the disk, the server takes no audio: it waits in the browsers, and people see that the server does not answer.

## Data

The app copies its database into `backups/` in the `data` volume once a day and keeps seven copies. They survive a mistake, but not the loss of the machine: **copy the folder elsewhere** too. The audio is not in them. Copying the live `tlaf.sqlite` itself can give a broken file.

To go back to a copy, first **close the app to others** at the reverse proxy. The copy brings back who could sign in and see what on that day.

Then put the present state aside and start the copy. Without the first part, everything newer is lost for good: the app deletes audio that its database does not know as soon as it starts. If a command fails, do not start the app until `tlaf.sqlite` is in its place again, or it begins with an empty database and deletes all audio.

```sh
docker compose stop app
docker compose run --rm --no-deps app sh -c 'set -e
  cd /data
  cp backups/tlaf-2026-12-24.sqlite restored.sqlite
  mkdir before-restore
  cp -al audio before-restore/audio
  mv tlaf.sqlite* before-restore/
  mv restored.sqlite tlaf.sqlite' &&
  docker compose start app
```

The audio is put aside as hard links, so that takes no time and no space. What the copy does not know is then missing from the app:

- **Meetings recorded since**, with their notes and audio. Their audio is only in `before-restore`, and the app cannot add it to the restored database.
- **Changes to people and sharing.** Somebody deactivated since can sign in again, so deactivate them before you open the app to others. Links closed and readers removed since are back too. Only the owner of a meeting can undo that, so tell them.

If the copy was the wrong choice, this returns to the state before it, without what was recorded in between:

```sh
docker compose stop app
docker compose run --rm --no-deps app sh -c 'set -e
  cd /data/before-restore
  rm -r ../audio ../tlaf.sqlite*
  mv ./* ..
  rmdir ../before-restore' &&
  docker compose start app
```

Otherwise delete `before-restore` once all is well. The app never does, so audio in it outlives the number of days it should be kept.

An update migrates the database by itself. Going back to an older version of the app needs a copy from before the update.

## Logs

JSON lines on stdout. `warn` holds refused requests and recordings whose browser disappeared, `error` failed jobs with their reason. A meeting that failed can be started again from its menu. While DeepSeek or the speech worker does not answer, meetings wait and go on by themselves; administrators see in the settings which one it is.
