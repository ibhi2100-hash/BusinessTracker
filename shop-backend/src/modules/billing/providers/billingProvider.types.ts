export interface InitializeProviderPaymentInput {
  reference: string;
  amountMinor: bigint;
  currency: string;
  email: string;
  callbackUrl: string;
  metadata: Record<string, string>;
}

export interface InitializeProviderPaymentResult {
  reference: string;
  authorizationUrl: string;
  accessCode?: string;
  rawResponse: unknown;
}

export interface VerifyProviderPaymentInput {
  reference: string;
}

export interface VerifyProviderPaymentResult {
  successful: boolean;
  reference: string;
  amountMinor: bigint;
  currency: string;
  feeMinor?: bigint;
  netAmountMinor?: bigint;
  paidAt?: Date;
  providerStatus: string;
  rawResponse: unknown;
}

export interface BillingProviderAdapter {
  initializePayment(
    input: InitializeProviderPaymentInput
  ): Promise<InitializeProviderPaymentResult>;

  verifyPayment(
    input: VerifyProviderPaymentInput
  ): Promise<VerifyProviderPaymentResult>;

  verifyWebhook(input: {
    rawBody: string;
    signature: string;
    headers: Record<string, string>;
  }): Promise<any>;
}