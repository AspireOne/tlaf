/** Experimental, in Chromium behind a flag only. Its methods may still be renamed. */
interface Navigator {
  preferences?: {
    reducedMotion?: {
      requestOverride?: (preference: "no-preference") => Promise<void>;
    };
  };
}
