/**
 * Every value worth tuning, in one place. The server, the extension and (through the server's
 * requests) the speech worker all read it. Secrets and what differs per machine, such as ports
 * and paths, are environment variables instead: see `.env.example`. What people and administrators
 * change while the app runs is in its own settings page.
 */
export const settings = {
  /** What the extension captures and how it sends it. */
  recording: {
    /** The speech model's native rate. Changing it means changing the model. */
    sampleRate: 16_000,
    /** Audio and speaking activity go to the server this often. Also the most a crash can lose. */
    uploadEverySeconds: 5,
    /** Silence is not sent. A channel opens when its peak passes the threshold (1 is full scale). */
    silencePeak: 0.004,
    /** Kept before the channel opened, so the first syllable survives. */
    preRollMs: 320,
    /** How long a channel stays open after its last sound. */
    hangoverMs: 800,
    /** How often the page is checked for who is speaking. */
    speakingPollMs: 100,
    /** The call counts as over once Meet has shown no participants for this long. It reconnects by
     * itself after a short network failure. */
    callEndGraceSeconds: 5,
    /** A browser that takes longer to start the audio is not going to. */
    startTimeoutSeconds: 10,
    /** Meet showing people speak for this long without any sound means that the recorder is deaf. */
    unheardSpeechSeconds: 15,
    /** Complete silence this long is pointed out, in case the recorder is deaf. */
    silenceMinutes: 5,
    /** Recording begins without a server that takes longer to answer the start. Short, because the
     * first words of the call are being lost meanwhile. */
    startAnswerSeconds: 3,
    /** An upload that takes longer is tried again. */
    uploadTimeoutSeconds: 30,
    /** Wait between attempts while the server cannot be reached. */
    retrySeconds: 5,
    /** A recording whose browser went silent for this long is closed and processed. */
    abandonAfterMinutes: 5,
    /** A shorter recording was a mistake or a try, so it is thrown away when it ends. */
    minSeconds: 15,
    /** Recording a call again this soon after it ended (the tab was reloaded) goes on with the
     * same meeting, unless that has been shared. */
    resumeWithinMinutes: 3,
    /** The largest accepted request. One chunk of `uploadEverySeconds` is about 160 kB. */
    maxChunkBytes: 2_000_000,
    /** The most devices and moments of speaking remembered for one meeting; more are ignored.
     * Matching them with the speech takes memory and time that everybody shares. */
    maxDevices: 500,
    maxSpeakingSpans: 100_000,
    /** The longest take, and how long after its beginning a meeting can still get another one. */
    maxHours: 24,
    /** With less free space, the server takes no audio, so that its database can still be written.
     * The audio waits in the browser. */
    minFreeDiskBytes: 2_000_000_000,
  },

  extension: {
    /** Raise it to release the extension: docs/releasing-the-extension.md. */
    version: "2.6.1",
    /** The app asks people to replace anything older. Raise it only when an older one stops working
     * and the new one is in both stores, or people are told to get what is not there yet. */
    minimumVersion: "2.6.0",
    /** The public key browsers derive the extension's id from, and that id. It must be the same in
     * every Chromium browser, because the web app finds the extension by it. The Chrome Web Store
     * chose both. */
    key: "MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAqe4XihPlGzi30S4XDlARrm+Uf7tUgx1Skae4ZUUw5hCf6rbVzPCdFRqaAgQy7trH3AzN7HMtRBwoGYt5HoTcdZPWCXkSYrqI9IV+JgqtHKSEee9/kOZqhr1oGookSZsagdlcjwMQXduZYveX0XFxELUF+JD22a7NRMK0vmyMvxnX9h/pZpzpAjfotRJhXVrPAgbHDsUb6rg9u1lSbf9YJIPgymkWYBbxnUec/CJw75XSNdGS1acDBaRMT/6fpzz4WIky6fjQy4xSZ2QPuGCkJmZbylfhqPEohx11vElsXMmsHFlDQ/txDqoseo5VK02LL/JiKBACzdTv6XUcaQvYHwIDAQAB",
    id: "pngipiobbanhokcafkjndppofebfhgmd",
    /** Its id in Firefox, which signs it under this name and keeps its data by it. Never change it:
     * people would get a second extension. */
    firefoxId: "recorder@tlaf",
    /** GitHub Pages, with what Firefox installs and asks for updates, and the extension's privacy
     * policy. Never change it: every Firefox keeps asking the address it was installed with. */
    site: "https://aspireone.github.io/tlaf",
    /** The extension's own page, which connects it to a server. The web app links to it. */
    connectionPage: "connection.html",
    /** People wait this long to hear whether an address leads to a Tl;Af server. */
    checkServerSeconds: 10,
    /** After a call, the server is asked this often whether the notes are ready, to tell the
     * person who recorded. Browsers allow no less than half a minute. */
    checkNotesEveryMinutes: 0.5,
    /** Then it gives up. The meeting stays in the app either way. */
    awaitNotesDays: 7,
  },

  /** Speech to text. */
  transcription: {
    /** What administrators choose from in the app; docs/speech-model.md compares them. The first
     * one stands in for a chosen one that is not here anymore. The id is stored, so keep it;
     * `name` is what people see, with the `memoryGb` it takes at most and how many times faster
     * than speech it is on a laptop and on a Raspberry Pi 5. The rest is a model type known to
     * onnx-asr and the Hugging Face files to run it with. */
    models: [
      {
        id: "fluid-speech-pro",
        name: "Fluid Speech Pro",
        memoryGb: 1.3,
        speed: { laptop: 9.3, raspberryPi: 5.6 },
        model: "nemo-conformer-tdt",
        repository: "rhasspy/fluid-speech-pro-onnx-int8",
        revision: "b44d4b4a84034f9e65b2a34a8333ea1b518c201e",
        quantization: "int8",
      },
      {
        id: "parakeet-ultra",
        name: "Parakeet Ultra",
        memoryGb: 1.7,
        speed: { laptop: 9.4, raspberryPi: 2.1 },
        model: "nemo-conformer-tdt",
        repository: "marcosremar2/parakeet-ultra-onnx",
        revision: "273a0a876ef9fe98434a246aaeaee8951f5e0025",
        quantization: "int8",
      },
      {
        id: "canary",
        name: "Canary",
        memoryGb: 2,
        speed: { laptop: 4.9, raspberryPi: 1.1 },
        model: "nemo-canary-1b-v2",
        repository: "istupakov/canary-1b-v2-onnx",
        revision: "7a5091cce4a32c051058999c6316c2376f81bd08",
        quantization: "int8",
      },
    ],
    /** Only Canary listens to it. The others recognize the language themselves. */
    language: "cs",
    /** A worker that takes longer for one slice is stuck. Generous, because on a new machine it
     * first downloads the model. */
    timeoutSeconds: 1800,
    /** During a call, new audio is transcribed this often. */
    duringCallEverySeconds: 60,
    /** The most audio one step takes, so that calls at the same time share the model fairly. */
    maxSliceSeconds: 120,
    /** A meeting with many channels must give the speech worker back to the others. */
    channelsPerTurn: 8,
    /** Speech closer together than this belongs to one segment. */
    joinGapMs: 600,
    /** Longer speech is cut at its quietest moment. Shorter pieces give the model less context. */
    maxSegmentSeconds: 25,
    /** Shorter sounds are clicks and coughs. */
    minSpeechMs: 250,
    /** Speech probability (0 to 1) at which the voice detector fires. */
    vadThreshold: 0.5,
  },

  /** Deciding who said what, from the moments Meet shows a participant as speaking. */
  attribution: {
    /** Meet lights a speaker up this long after their voice starts, and puts them out this long
     * after it ends. Measured on a real call with five people. */
    indicatorOnDelayMs: 400,
    indicatorOffDelayMs: 300,
    /** Shorter flickers of the indicator count as continuous speech. */
    indicatorGapMs: 700,
    /** How far before and after a stretch of speech the indicator is compared with it. */
    surroundingsMs: 2000,
    /** How well (0 to 1) speech and indicator must match to name the speaker. */
    minSimilarity: 0.2,
    /** The recorder's own tile must be lit for at least this part (0 to 1) of what their
     * microphone hears. */
    minOwnOverlap: 0.5,
  },

  /** How the transcript is divided into paragraphs. */
  transcript: {
    /** A pause this long starts a new paragraph even when the same person goes on. */
    maxPauseMs: 4000,
    /** Long monologues are split, so that a timestamp stays close to what it points at. */
    maxParagraphMs: 45_000,
  },

  summary: {
    baseUrl: "https://api.deepseek.com",
    /** What administrators choose from in the app. The first one stands in for a chosen one that is
     * not here anymore. The id is stored, so keep it; `name` is what people see. */
    models: [
      {
        id: "deepseek-flash-high",
        name: "DeepSeek Flash",
        model: "deepseek-flash",
        /** "low", "high" or "max". */
        effort: "high",
      },
    ],
    language: "Czech",
    /** The model learns when a meeting began in this time zone. */
    timeZone: "Europe/Prague",
    /** An hour-long meeting takes one to three minutes. */
    timeoutSeconds: 600,
  },

  /** The mixed recording people play back. */
  playback: {
    bitrateKbps: 48,
    /** Mixing takes less than a minute for each hour of the meeting. One that takes this long is
     * stuck, and others wait for it. */
    timeoutMinutes: 30,
  },

  /** Background work: how failures are retried. */
  jobs: {
    maxAttempts: 5,
    /** Doubles with every attempt. */
    retryAfterSeconds: 15,
    /** While DeepSeek or the speech worker does not answer. That uses up no attempts. */
    unavailableRetrySeconds: 60,
    /** How often a person can have notes or transcripts made again in 24 hours. Everybody shares
     * the speech worker and the credit at DeepSeek. */
    maxRedosPerDay: 20,
    /** Automatic notes and retries count too, except when the service is unavailable. */
    maxNotesPerDay: 100,
  },

  /** Daily copies of the database, next to it. They do not contain the audio. */
  backup: {
    keep: 7,
  },

  /** How often old audio, abandoned recordings and expired sessions are looked for. How long audio
   * is kept is set in the app. */
  sweeper: {
    everySeconds: 60,
  },

  accounts: {
    sessionDays: 60,
    /** How long somebody may take at Google before they have to start again. */
    signInMinutes: 15,
  },

  /** Apps that read meetings for people, such as Claude Code. */
  connectedApps: {
    /** How long somebody may take to decide about an app. Includes signing in. */
    requestMinutes: 15,
    /** An app gets a new access token by itself when the old one expires. */
    accessTokenMinutes: 60,
    /** An app that has not been used for this long has to be connected again. */
    unusedDays: 90,
  },
} as const;
