import { settings } from "@tlaf/settings";
import { z } from "zod";

import { logger } from "#/shared/logger.ts";

const log = logger.child({ module: "administration" });

const TIMEOUT_MS = 5000;

/** DeepSeek's reply about the account behind the key. */
const BalanceSchema = z.object({
  is_available: z.boolean(),
  balance_infos: z.array(z.object({ currency: z.string(), total_balance: z.string() })),
});

export type ServiceChecks = {
  isSpeechWorkerReady: () => Promise<boolean>;
  /** `balance` is what is left to spend, such as "4.20 USD". */
  checkLanguageModel: () => Promise<{ isReady: boolean; balance: string | null }>;
};

/** Asks the services that processing depends on whether they would take work now. */
export function createServiceChecks(sttUrl: string, deepseekApiKey: string): ServiceChecks {
  return {
    async isSpeechWorkerReady() {
      try {
        return (await get(new URL("/health", sttUrl))).ok;
      } catch (error) {
        log.warn({ err: error }, "The speech worker does not answer");
        return false;
      }
    },
    async checkLanguageModel() {
      try {
        const response = await get(new URL("/user/balance", settings.summary.baseUrl), {
          authorization: `Bearer ${deepseekApiKey}`,
        });
        if (!response.ok) throw new Error(`DeepSeek answered ${response.status}`);
        const { is_available: isReady, balance_infos: balances } = BalanceSchema.parse(
          await response.json(),
        );
        const [first] = balances;
        const balance = first == null ? null : `${first.total_balance} ${first.currency}`;
        return { isReady, balance };
      } catch (error) {
        log.warn({ err: error }, "DeepSeek is not ready");
        return { isReady: false, balance: null };
      }
    },
  };
}

const get = (url: URL, headers: Record<string, string> = {}) =>
  fetch(url, { headers, signal: AbortSignal.timeout(TIMEOUT_MS) });
