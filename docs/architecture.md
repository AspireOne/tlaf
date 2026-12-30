# Architecture

```text
Meet tab                     server                                 browser
 page script ─ audio, who ─▶ recording ─▶ SQLite + audio files ◀──── library, player
 speaks ─ (extension queue)      │ jobs
                                 ├─ transcribe ─▶ stt worker (CPU)
                                 ├─ mix ────────▶ ffmpeg, the playable recording
                                 └─ summarize ──▶ DeepSeek
                             /mcp ◀──────────────────────────────── Claude Code, Codex, …
```

## Recording

**From the participant's tab, not by a bot.** Meet turns away automated guests, and a bot that logs in needs an account and a browser per call. The person who records is in the call anyway. The price: only their browser can record, and closing the tab ends the recording.

**Each audio channel is recorded separately** and mixed only for playback. People who talk over each other mostly end up on different channels, so both stay readable. How Meet produces the channels: [Google Meet](google-meet.md).

**Silence is not uploaded.** Every piece of audio carries its position, so gaps cost nothing and pieces can arrive late.

**The extension queues uploads in IndexedDB** and sends them in order, one at a time. A take ends with a `finish` in the same queue, so it never overtakes the audio. When the browser disappears without one, the server ends the recording itself after `abandonAfterMinutes`; audio that turns up later is still added. Audio recorded under one account waits in the browser while another is signed in. So does the rest of a recording once the server refuses a part of it: the extension and a server are updated at different times, and an update of either may be all it needs. Neither holds up other recordings. A server short of disk space answers like one that is down, so there everything waits.

**Recording can start without the server.** A server that is there gets asked first, because it may refuse. When it does not answer within `startAnswerSeconds`, recording begins anyway and the start becomes the first upload in the queue. The browser chooses the take's number, so a start whose answer got lost can be sent again. It tells how long ago the recording began, not when, because its clock may be wrong. It also names the account that was last known to be signed in, so that nobody else receives the recording. The web app tells the extension whenever that may have changed. When nobody is known to be signed in, a recording cannot begin without the server.

**One recording per call** is a unique index on the call's code, not a check in the code. Recording the same call again within `resumeWithinMinutes` continues the meeting with another take, because reloading the Meet tab ends the first one. Once others can see the meeting, it becomes a new, private one instead: what is said after a customer has left is not for the customer. That holds only for a new take: whoever can see a meeting that is still being recorded also sees the rest of that take, and the share dialog says so. The bar does not say beforehand which of the two it will be, because only the server knows.

**A recording that arrives late is never refused because of a colleague's.** Its audio exists already, so it becomes a meeting of its own beside theirs. If its call is over, it does not take part in the rule at all: its meeting begins as `ready` and is processed like any other late audio. Otherwise yesterday's recording would block today's call under the same code, or be mixed into it.

**A recording shorter than `minSeconds` is deleted when it ends**: somebody started it by mistake or to try it. Only the recorder's own `finish` can do that. When a browser merely falls silent, the rest of a longer recording may still be waiting in it.

## Processing

Jobs live in SQLite and survive a restart. A meeting has at most one waiting job of each kind.

**An outage is not a failure.** While DeepSeek or the speech worker cannot be reached, is overloaded or out of credit, a job waits for as long as it takes. Only an attempt that the service took on and that went wrong counts towards `maxAttempts`, because the same audio or transcript would probably break it again. So does one during which the server died: the job itself may be what killed it. A server that stops in order hands its jobs back first.

**Transcription runs during the call.** Each job takes one slice per channel, of `channelsPerTurn` channels at most, finished speech first. It queues itself again while finished speech is left, so meetings recorded at the same time take turns. A slice ends at a pause; speech still going on at its end waits for the next one, so no sentence is cut in half.

**Speakers are named at the end**, when all the evidence is in, by matching when each channel had speech with when Meet showed each participant as speaking. `attribute-speakers.ts` explains the matching.

**The model that writes the notes refers to transcript lines by number**, and the server turns the numbers into timestamps. A number that does not exist fails the job, which asks again. The model never writes a time itself.

**One model transcribes a whole meeting**, so a change in the settings never leaves half a transcript from each. It is the one the server used when the recording began, until the owner has the meeting transcribed again. How the models compare: [Speech model](speech-model.md). The speech worker keeps one model in memory. When meetings need different ones, it swaps them, which takes a few seconds.

**The transcript is what the speech model heard.** Letting a language model correct it fixed many words but also replaced some with a confident wrong guess, which nobody would notice. The notes are written with the instruction to see through such errors, and follow the owner's glossary and own instructions.

## Access

A meeting belongs to whoever recorded it, and only they can change it. They can let others read it in two independent ways:

- **By adding people** who have an account. The meeting then appears among theirs. The app suggests people whose names were in the call but never adds them by itself, because a name can belong to somebody else.
- **By its share link**, for everybody with an account or for anybody. Its token is random and stays the same when access is switched off and on. It always works for the people who were added.

**Everybody sees who has an account, but not how much they record.** The list counts only the meetings that you and the other person share with each other. A total would tell colleagues about meetings they cannot open.

**People sign in only with Google.** Whoever records a Google Meet call has a Google account, and Google checks the address and guards the password for us. The one exception is [the link for the stores' reviewers](releasing-the-extension.md#the-reviewers-access), which is off unless its token is set.

**Nobody can register by themselves.** Three kinds of people get an account when they first sign in: the first person on an empty server, who becomes the administrator and, when a domain is set, has to be from it; people whose address an administrator has added; and everybody from `GOOGLE_OAUTH_ALLOWED_DOMAIN`, when it is set. That domain is the Google Workspace that manages the account, not the text after `@`, because a personal Google account can have a company's address, and keep it after its owner has left. That is also why adding an address of that domain by hand lets in only the company's own account.

**An account is tied to Google's permanent ID**, not to the address. An address that a company gives to somebody new therefore does not open its former owner's meetings.

**Somebody who leaves is deactivated, not deleted.** Deleting an account deletes its meetings, and somebody from the allowed domain could simply sign in again and get a new account. Deactivating keeps them out and everything else in place. Administrators manage accounts but cannot open other people's meetings. They cannot change their own account, so one always remains.

The extension uses the session cookie of the web app. Browsers attach it to the requests of an extension that people allowed to talk to the server.

## Connected apps

AI apps read meetings at `/mcp`, the address with which people connect them. An app may read what its person may read, and change nothing: a transcript is what other people said, and it could talk an AI app into something.

**We are the OAuth server, and Google only signs people in.** Google cannot let in apps it does not know, and its tokens are meant for its own services. A token pasted by hand would work in fewer apps and stay valid until somebody remembers it.

**Apps introduce themselves by an address** (a Client ID Metadata Document), under which they say their name and where they take answers. MCP has deprecated the older way, registration, which would let strangers write into our database. The server fetches that address only for somebody who is signed in, and never from its own network. The name is only what the app claims; the host is what people can trust, so both are shown.

**A request waits in the browser that began it**, in a cookie. Nobody can be led to approve one that somebody else began.

**A connection belongs to a person.** Deactivating the account deletes it, and it does not come back with the account. A refresh token works once. Used again later, somebody else may have it, so the app is disconnected. Within half a minute it gets the same answer again, because an app may ask twice at once; new tokens would let two parties go on side by side.

**No answer is longer than about 36 kB**, and one that leaves something out says so. Codex cuts the middle out of longer ones, and its model would not know what it has missed.

**The tools do not know how meetings are stored.** `mcp/meeting-library.ts` says what they need, and `app.ts` supplies it.

## Connecting the extension

**One build per browser family works with every server.** People choose theirs once, and the browser asks them for access to that address only. The extension is connected to one server at a time.

**Every recording keeps the address of the server it was started on.** Its uploads carry it in the browser's storage, and nothing looks at the connected server when sending them. After a change of server, the rest of an older recording still goes where it began, and access to that server is given back once nothing waits for it. Each server has its own upload queue, so one that is down does not hold up another.

**The web app finds the extension by its id**, which is the same in every Chromium browser because the build contains a fixed key. That lets the app tell "not installed" from "not connected", and link to the extension's own page, so nobody has to type an address. The price: any website can find out that somebody has the extension, although not which server it uses.

**In Firefox, the web app cannot find the extension**, because every installation gets a random address. The app only knows when the extension is connected to it. People connect it by clicking its toolbar button on the app's page, which works in Chromium too.

**Only the extension's own page changes the server**, after a click there. A website can propose itself by a link, but the page shows the full address first, cannot be put into a frame, and checks that Tl;Af answers. Uploads never follow a redirect, because it could lead to an address nobody confirmed. Plain http to another computer needs an extra yes, because others on the network could listen in.

**An update from a store waits until no tab shows Meet or the extension's own page.** It would end a recording, make every open call ask for a reload, and close that page. Firefox leaves the moment to us, or installs it when it restarts. Chromium may also install it whenever the extension is idle, which it is not while recording.

## Firefox

The extension's code is the same; only the manifests differ. What Firefox does its own way:

- **It keeps only signed extensions.** Mozilla signs ours without listing it, and we host the file: [releasing the extension](releasing-the-extension.md). One loaded by hand is gone when Firefox closes.
- **A page cannot read what a content script made**, so commands to Meet's page are cloned into it (`sendAcross`).
- **It runs our scripts in pages that were open before the extension**, too late for the one that has to be there before Meet. That copy stays silent, and the bar asks for a reload.
- **An update cuts the old content script off without a goodbye.** The new one clears up after it, but what the page had not handed over yet, up to `uploadEverySeconds`, is lost.
- **It cancels the script that is running when a tab closes**, which is just when the end of a recording is sent. The page therefore ends the recording twice, and a piece handed over twice keeps its number.

## Where a setting lives

- **Environment variables:** secrets, and what differs per machine.
- **`settings/settings.ts`:** technical tuning. A wrong value there ruins transcripts or loses audio quietly, so a change belongs in a commit.
- **The app:** what people decide about their own notes, and what an administrator decides for everybody. Only what is safe to change while the app runs. The models offered for transcribing and for writing notes are listed in `settings/settings.ts`; keys are environment variables.
- **The browser:** the theme and the playback speed.

## Deleting audio

The database decides which meetings have audio: deleting a meeting, or its audio's age, only changes the database at first. The age counts from when the last of the audio arrived, not from the call, or a recording that waited in a browser for weeks would be deleted before it is transcribed. The sweeper then removes every audio folder that no meeting claims. A failed deletion or an upload that arrives at the wrong moment therefore never leaves a recording behind.
