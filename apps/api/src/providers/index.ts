import type { Config } from "../env.js";
import {
  MockPayments,
  RazorpayPayments,
  type PaymentProvider,
} from "./payments.js";
import { ConsoleSms, Msg91Sms, type SmsSender } from "./sms.js";

/** Builds the payment gateway and SMS sender from validated configuration. Shared by every runtime. */
export function buildProviders(config: Config): {
  payments: PaymentProvider;
  sms: SmsSender;
} {
  const p = config.payments;
  const s = config.sms;
  return {
    payments:
      p.provider === "razorpay"
        ? new RazorpayPayments(p.keyId, p.keySecret, p.webhookSecret)
        : new MockPayments(),
    sms:
      s.provider === "msg91"
        ? new Msg91Sms(s.authKey, s.templateId)
        : new ConsoleSms(),
  };
}
