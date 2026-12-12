
import type {
  BillingProviderAdapter,
  InitializeProviderPaymentInput,
  InitializeProviderPaymentResult,
  VerifyProviderPaymentInput,
  VerifyProviderPaymentResult,
} from "../billingProvider.types.js";

interface PaystackInitializeResponse {
  status: boolean;
  message: string;
  data?: {
    authorization_url: string;
    access_code: string;
    reference: string;
  };
}

interface PaystackVerifyResponse {
  status: boolean;
  message: string;
  data?: {
    status: string;
    reference: string;
    amount: number;
    currency: string;
    fees?: number | null;
    paid_at?: string | null;
    gateway_response?: string;
  };
}

export class PaystackAdapter implements BillingProviderAdapter {
  private readonly baseUrl = "https://api.paystack.co";

  constructor(
    private readonly secretKey: string
  ) {
    if (!secretKey?.trim()) {
      throw new Error("PAYSTACK_SECRET_KEY is required");
    }
  }

  private get headers(): HeadersInit {
    return {
      Authorization: `Bearer ${this.secretKey}`,
      "Content-Type": "application/json",
    };
  }

  private validateAmount(amountMinor: bigint): number {
    if (amountMinor <= 0n) {
      throw new Error("Payment amount must be greater than zero.");
    }

    if (amountMinor > BigInt(Number.MAX_SAFE_INTEGER)) {
      throw new Error("Payment amount exceeds the supported range.");
    }

    return Number(amountMinor);
  }

  async initializePayment(
    input: InitializeProviderPaymentInput
  ): Promise<InitializeProviderPaymentResult> {
    const amount = this.validateAmount(input.amountMinor);
    const reference = this.validateReference(input.reference);

    if (!input.email?.trim()) {
      throw new Error("A valid billing email is required.");
    }

    if (!input.reference?.trim()) {
      throw new Error("Payment reference is required.");
    }

    const response = await fetch(
      `${this.baseUrl}/transaction/initialize`,
      {
        method: "POST",
        headers: this.headers,
        body: JSON.stringify({
          email: input.email,
          amount,
          currency: input.currency.toUpperCase(),
          reference,
          callback_url: input.callbackUrl,
          metadata: input.metadata,
        }),
      }
    );

    const result =
      await response.json() as PaystackInitializeResponse;

    if (
      !response.ok ||
      !result.status ||
      !result.data?.authorization_url ||
      !result.data.reference
    ) {
      throw new Error(
        result.message || "Paystack initialization failed."
      );
    }

    if (result.data.reference !== input.reference) {
      throw new Error(
        "Paystack returned an unexpected transaction reference."
      );
    }

    return {
      reference: result.data.reference,
      authorizationUrl: result.data.authorization_url,
      accessCode: result.data.access_code,
      rawResponse: result,
    };
  }

  async verifyPayment(
    input: VerifyProviderPaymentInput
  ): Promise<VerifyProviderPaymentResult> {
    if (!input.reference?.trim()) {
      throw new Error("Payment reference is required.");
    }

    const response = await fetch(
      `${this.baseUrl}/transaction/verify/${encodeURIComponent(
        input.reference
      )}`,
      {
        method: "GET",
        headers: this.headers,
      }
    );

    const result =
      await response.json() as PaystackVerifyResponse;

    if (
      !response.ok ||
      !result.status ||
      !result.data
    ) {
      throw new Error(
        result.message || "Paystack verification failed."
      );
    }

    const data = result.data;

    if (data.reference !== input.reference) {
      throw new Error(
        "Verified transaction reference does not match."
      );
    }

    if (
      !Number.isSafeInteger(data.amount) ||
      data.amount < 0
    ) {
      throw new Error(
        "Paystack returned an invalid transaction amount."
      );
    }

    const amountMinor = BigInt(data.amount);

    const feeMinor =
      data.fees !== undefined && data.fees !== null
        ? BigInt(data.fees)
        : undefined;

    if (
      feeMinor !== undefined &&
      feeMinor > amountMinor
    ) {
      throw new Error("Invalid Paystack transaction fee.");
    }

    return {
      successful: data.status === "success",
      reference: data.reference,
      amountMinor,
      currency: data.currency.toUpperCase(),

      ...(feeMinor !== undefined
        ? { feeMinor }
        : {}),

      ...(feeMinor !== undefined
        ? { netAmountMinor: amountMinor - feeMinor }
        : {}),

      ...(data.paid_at
        ? { paidAt: new Date(data.paid_at) }
        : {}),

      providerStatus: data.status,
      rawResponse: result,
    };
  }
  private validateReference(reference: string): string {
  const normalized = reference.trim();

  // Paystack permits alphanumeric characters, hyphens,
  // periods and equals signs.
  if (!/^[a-zA-Z0-9\-.=]+$/.test(normalized)) {
    throw new Error(
      `Invalid Paystack reference: "${normalized}". ` +
      "Only alphanumeric characters, hyphens, periods and equals signs are allowed."
    );
  }

  if (normalized.length > 100) {
    throw new Error("Paystack reference exceeds the supported length.");
  }

  return normalized;
}

async verifyWebhook(
    input: {
      rawBody: string;
      signature: string;
      headers: Record<string, string>;
    }
  ): Promise<any> {
    const signatureHeader = input.headers["x-paystack-signature"];

    if (!signatureHeader) {
      throw new Error("Missing Paystack webhook signature header.");
    }

    const expectedSignature = await this.computeHmac(
      input.rawBody,
      this.secretKey
    );

    return signatureHeader === expectedSignature;
  }

  private async computeHmac(
    data: string,
    secret: string
  ): Promise<string> {
    const encoder = new TextEncoder();
    const keyData = encoder.encode(secret);
    const cryptoKey = await crypto.subtle.importKey(
      "raw",
      keyData,
      { name: "HMAC", hash: "SHA-512" },
      false,
      ["sign"]
    );

    const signatureBuffer = await crypto.subtle.sign(
      "HMAC",
      cryptoKey,
      encoder.encode(data)
    );
    
    const signatureArray = new Uint8Array(signatureBuffer);
    return Array.from(signatureArray)
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("");
  }
}
