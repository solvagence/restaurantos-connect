export interface SmsSender {
  readonly name: string;
  sendOtp(phone: string, code: string): Promise<void>;
}
/** Development: logs instead of sending. Pair with AUTH_DEV_CODES to show the code in the UI. */
export class ConsoleSms implements SmsSender {
  readonly name = "console";
  async sendOtp(phone: string) {
    console.log(
      `[sms] OTP issued for +91${phone.slice(0, 2)}******${phone.slice(-2)}`,
    );
  }
}
/** MSG91 OTP flow (template approved under India DLT rules). */
export class Msg91Sms implements SmsSender {
  readonly name = "msg91";
  constructor(
    private authKey: string,
    private templateId: string,
  ) {}
  async sendOtp(phone: string, code: string) {
    const r = await fetch("https://control.msg91.com/api/v5/otp", {
      method: "POST",
      headers: { "content-type": "application/json", authkey: this.authKey },
      body: JSON.stringify({
        template_id: this.templateId,
        mobile: `91${phone}`,
        otp: code,
      }),
    });
    if (!r.ok) throw new Error(`SMS provider returned ${r.status}`);
  }
}
