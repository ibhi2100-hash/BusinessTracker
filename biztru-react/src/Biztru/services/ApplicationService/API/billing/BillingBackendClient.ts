
import { authSession } from "../../../refreshService";
import type { BillingBackendClient } from "./billingplanApi";

export type BillingSyncRequest = {
  businessId: string;
  branchId?: string;
  deviceId: string;
  cursor: null;
  mode: "initial";
};

interface BillingRequestOptions {
  signal?: AbortSignal;
  idempotencyKey?: string;
}

export class FetchBillingBackendClient
  implements BillingBackendClient {

  private readonly baseUrl: string;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl.replace(/\/$/, "");
  }

  async get<T>(
    path: string,
    options?: { signal?: AbortSignal }
  ): Promise<T> {
    return this.request<T>(path, {
      method: "GET",
      signal: options?.signal,
    });
  }

  async post<T>(
    path: string,
    body: unknown,
    options?: BillingRequestOptions
  ): Promise<T> {

    return this.request<T>(path, {
      method: "POST",
      body: JSON.stringify(body),
      signal: options?.signal,
      headers: options?.idempotencyKey
        ? {
            "Idempotency-Key": options.idempotencyKey,
          }
        : undefined,
    });
  }

  private async request<T>(
    path: string,
    options: RequestInit
  ): Promise<T> {

    const accessToken = authSession.getAccessToken();

    if (!accessToken || typeof accessToken !== "string") {
      throw new Error("Business access token is unavailable");
    }

    const headers = new Headers(options.headers);

    headers.set("Accept", "application/json");
    headers.set("Content-Type", "application/json");
    headers.set("Authorization", `Bearer ${accessToken}`);

    const requestId = crypto.randomUUID();

    headers.set("X-Client-Request-ID", requestId);

    console.log("[BILLING REQUEST DEBUG]", {
      requestId,
      url: `${this.baseUrl}${path}`,
      method: options.method,
      hasIdempotencyKey: headers.has("Idempotency-Key"),
      idempotencyKey: headers.get("Idempotency-Key"),
      hasAuthorizationHeader: headers.has("Authorization"),
    });

    const response = await fetch(`${this.baseUrl}${path}`, {
      ...options,
      credentials: "include",
      headers,
    });

    const result = response.status === 204
      ? undefined
      : await response.json();

    if (!response.ok) {
      console.error("[Billing Backend Error]", {
        status: response.status,
        result,
      });

      throw new Error(
        result?.message ||
        `Backend request failed: ${response.status} ${response.statusText}`
      );
    }

    return result as T;
  }
}
