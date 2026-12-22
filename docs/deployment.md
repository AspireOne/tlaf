# Deployment

`docker-compose.yaml` runs the whole app on one machine:

- **`app`**: the server, with the web app and the extension it was built for. The database and the audio are in the `data` volume.
- **`stt`**: the speech worker. It keeps nothing but the downloaded model, in the `models` volume. It must not be reachable from outside; only `app` calls it.

## On a server

1. Set `PUBLIC_URL` to the address people will use, such as `https://tlaf.example.com`, and `DEEPSEEK_API_KEY`. `PUBLIC_URL` is also needed while the image is built, because the extension only talks to that address. In Coolify, keep it available at build time, and make the key runtime-only.
2. Point a reverse proxy with HTTPS at port 3300 of `app`. Over HTTPS the session cookie is marked secure.
3. Start it, and open the link to the first account from `docker compose logs app`. Invite the others in the settings.

Everybody installs the extension from the app itself. **After changing `PUBLIC_URL`, they need to download it again.** After an update of the extension, they replace the files in its folder and reload it in `chrome://extensions`; recordings made with the older one still work as long as the API does.

## Size

The worker needs 3 GB of memory and uses up to four threads while it transcribes; `STT_THREADS` changes that. Three calls at once are fine when the processor transcribes faster than all of them talk. Otherwise nothing is lost, the notes only come later.

Audio takes about 115 MB per hour of speech while a meeting is kept in full, and is deleted after `retention.audioDays`. Transcripts and notes stay.

## Data

Back up the `data` volume. A copy taken while the app runs needs SQLite's own backup (`sqlite3 tlaf.sqlite ".backup copy.sqlite"`).

Nobody can sign in anymore?

```sh
docker compose exec app node scripts/accounts.ts invite
docker compose exec app node scripts/accounts.ts reset-password somebody@example.com
```

## Logs

JSON lines on stdout. `warn` holds refused requests and recordings whose browser disappeared, `error` failed jobs with their reason. A meeting that failed can be started again from its menu.
