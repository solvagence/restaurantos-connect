import { hmacHex, safeEqual } from "@ros/db/crypto";

export interface ProviderOrder {
  providerOrderId: string;
  keyId: string | null;
}
export interface PaymentProvider {
  readonly name: "razorpay" | "mock";
  createOrder(amountRupees: number, receipt: string): Promise<ProviderOrder>;
  getPayment(providerPaymentId: string): Promise<{
    orderId: string;
    amount: number;
    currency: string;
    status: string;
  } | null>;
  /** Verifies the signature the checkout returns after a successful payment. */
  verifyPayment(
    providerOrderId: string,
    providerPaymentId: string,
    signature: string,
  ): Promise<boolean>;
  verifyWebhook(rawBody: string, signature: string): Promise<boolean>;
  refund(
    providerPaymentId: string,
    amountRupees: number,
    note: string,
  ): Promise<{ id: string; status: string }>;
}

/** Development provider: payments succeed when the client sends signature "mock_ok". */
export class MockPayments implements PaymentProvider {
  readonly name = "mock" as const;
  async getPayment(paymentId: string) {
    if (!paymentId.startsWith("pay_mock_")) return null;
    return { orderId: "", amount: 0, currency: "INR", status: "captured" };
  }
  async createOrder(_amount: number, receipt: string) {
    return { providerOrderId: `mock_${receipt}`, keyId: null };
  }
  async verifyPayment(_o: string, _p: string, signature: string) {
    return signature === "mock_ok";
  }
  async verifyWebhook() {
    return false;
  }
  async refund(paymentId: string) {
    return { id: `rfnd_mock_${paymentId}`, status: "processed" };
  }
}

/** Razorpay Orders API. Amounts go to Razorpay in paise. */
export class RazorpayPayments implements PaymentProvider {
  readonly name = "razorpay" as const;
  constructor(
    private keyId: string,
    private keySecret: string,
    private webhookSecret: string,
    private base = "https://api.razorpay.com/v1",
  ) {}
  private async call<T>(path: string, body: unknown): Promise<T> {
    const r = await fetch(this.base + path, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: "Basic " + btoa(`${this.keyId}:${this.keySecret}`),
      },
      body: JSON.stringify(body),
    });
    if (!r.ok) throw new Error(`Razorpay ${path} failed with ${r.status}`);
    return (await r.json()) as T;
  }
  private async get<T>(path: string): Promise<T> {
    const r = await fetch(`${this.base}${path}`, {
      headers: {
        authorization: "Basic " + btoa(`${this.keyId}:${this.keySecret}`),
      },
    });
    if (!r.ok) throw new Error(`Razorpay ${path} failed with ${r.status}`);
    return (await r.json()) as T;
  }
  async getPayment(providerPaymentId: string) {
    try {
      const p = await this.get<{
        order_id: string;
        amount: number;
        currency: string;
        status: string;
      }>(`/payments/${providerPaymentId}`);
      return {
        orderId: p.order_id,
        amount: p.amount,
        currency: p.currency,
        status: p.status,
      };
    } catch {
      return null;
    }
  }
  async createOrder(amount: number, receipt: string) {
    const o = await this.call<{ id: string }>("/orders", {
      amount: amount * 100,
      currency: "INR",
      receipt,
    });
    return { providerOrderId: o.id, keyId: this.keyId };
  }
  async verifyPayment(orderId: string, paymentId: string, signature: string) {
    return safeEqual(
      await hmacHex(this.keySecret, `${orderId}|${paymentId}`),
      signature,
    );
  }
  async verifyWebhook(raw: string, signature: string) {
    return (
      !!this.webhookSecret &&
      safeEqual(await hmacHex(this.webhookSecret, raw), signature)
    );
  }
  async refund(paymentId: string, amount: number, note: string) {
    const r = await this.call<{ id: string; status: string }>(
      `/payments/${paymentId}/refund`,
      {
        amount: amount * 100,
        notes: { reason: note.slice(0, 200) },
      },
    );
    return { id: r.id, status: r.status };
  }
}
