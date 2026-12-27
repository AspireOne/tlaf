# Deployment

`docker-compose.yaml` runs the whole app on one machine:

- **`app`**: the server, with the web app and the extension to download. The database and the audio are in the `data` volume.
- **`stt`**: the speech worker. It keeps nothing but the downloaded model, in the `models` volume. It must not be reachable from outside; only `app` calls it.

## On a server

1. Set `PUBLIC_URL` to the address people will use, such as `https://tlaf.example.com`, and `DEEPSEEK_API_KEY`. Both are only needed at run time, so in Coolify make them runtime-only.
2. Point a reverse proxy with HTTPS at port 3300 of `app`. Over HTTPS the session cookie is marked secure.
3. Start it, and open the link to the first account from `docker compose logs app`. Invite the others in the settings.

Everybody installs the extension from the app itself and connects it there. It is the same for every server, so after changing `PUBLIC_URL` nobody downloads it again: they open the app at its new address and click "Připojit rozšíření". Keep the old address working until everybody's last recordings have arrived, because they still go there. After an update of the extension, they replace the files in its folder and reload it in `chrome://extensions`; recordings made with the older one still work as long as the API does.

## Size

The worker needs 2 GB of memory and uses up to four threads while it transcribes; `STT_THREADS` changes that. Three calls at once are fine when the processor transcribes faster than all of them talk. Otherwise nothing is lost, the notes only come later.

Audio takes about 115 MB per hour of speech while a meeting is kept in full, and is deleted after the number of days set in the app (365 at first). Transcripts and notes stay.

## Data

The app copies its database into `backups/` in the `data` volume once a day and keeps seven copies. They survive a mistake, but not the loss of the machine: **copy the folder elsewhere** too. The audio is not in them. Copying the live `tlaf.sqlite` itself can give a broken file.

To go back to a copy:

```sh
docker compose stop app
docker compose run --rm --no-deps app sh -c 'rm -f /data/tlaf.sqlite-wal /data/tlaf.sqlite-shm && cp /data/backups/tlaf-2026-12-24.sqlite /data/tlaf.sqlite'
docker compose start app
```

An update migrates the database by itself. Going back to an older version of the app needs a copy from before the update.

Nobody can sign in anymore?

```sh
docker compose exec app node scripts/accounts.ts invite
docker compose exec app node scripts/accounts.ts reset-password somebody@example.com
```

## Logs

JSON lines on stdout. `warn` holds refused requests and recordings whose browser disappeared, `error` failed jobs with their reason. A meeting that failed can be started again from its menu. While DeepSeek or the speech worker does not answer, meetings wait and go on by themselves; administrators see in the settings which one it is.
