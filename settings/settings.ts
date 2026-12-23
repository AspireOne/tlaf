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
    /** An upload that takes longer is tried again. */
    uploadTimeoutSeconds: 30,
    /** Wait between attempts while the server cannot be reached. */
    retrySeconds: 5,
    /** A recording whose browser went silent for this long is closed and processed. */
    abandonAfterMinutes: 5,
    /** Recording a call again this soon after it ended (the tab was reloaded) goes on with the
     * same meeting. */
    resumeWithinMinutes: 3,
    /** The largest accepted upload. One chunk of `uploadEverySeconds` is about 160 kB. */
    maxChunkBytes: 2_000_000,
  },

  extension: {
    /** Raise it with every change of the extension: the app tells people to update an older one. */
    version: "1.2.0",
    /** After a call, the server is asked this often whether the notes are ready, to tell the
     * person who recorded. Browsers allow no less than half a minute. */
    checkNotesEveryMinutes: 0.5,
    /** Then it gives up. The meeting stays in the app either way. */
    awaitNotesDays: 7,
  },

  /** Speech to text. The model choice is explained in docs/speech-model.md. */
  transcription: {
    /** A model name known to onnx-asr, with its Hugging Face repository and pinned revision. */
    model: "nemo-conformer-tdt",
    modelRepository: "rhasspy/fluid-speech-pro-onnx-int8",
    modelRevision: "b44d4b4a84034f9e65b2a34a8333ea1b518c201e",
    quantization: "int8",
    /** The present model ignores it and recognizes the language itself. */
    language: "cs",
    /** A worker that takes longer for one slice is stuck. Generous, because on a new machine it
     * first downloads the model. */
    timeoutSeconds: 1800,
    /** During a call, new audio is transcribed this often. */
    duringCallEverySeconds: 60,
    /** The most audio one step takes, so that calls at the same time share the model fairly. */
    maxSliceSeconds: 120,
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
    model: "deepseek-flash",
    /** "low", "high" or "max". */
    effort: "high",
    language: "Czech",
    /** An hour-long meeting takes one to three minutes. */
    timeoutSeconds: 600,
  },

  /** The mixed recording people play back. */
  playback: {
    bitrateKbps: 48,
  },

  /** Background work: how failures are retried. */
  jobs: {
    maxAttempts: 5,
    /** Doubles with every attempt. */
    retryAfterSeconds: 15,
    /** While DeepSeek or the speech worker does not answer. That uses up no attempts. */
    unavailableRetrySeconds: 60,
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
    invitationDays: 7,
    minPasswordLength: 8,
    /** Failed sign-ins allowed per email address and window. */
    maxFailedSignIns: 10,
    failedSignInWindowMinutes: 15,
  },
} as const;
