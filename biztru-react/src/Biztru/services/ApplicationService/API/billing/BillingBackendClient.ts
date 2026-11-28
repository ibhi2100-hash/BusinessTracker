import type { BillingBackendClient } from "./billingplanApi"; 

export type BillingSyncRequest = {
  businessId: string;
  branchId?: string;
  deviceId: string;

  cursor: null;
  mode: "initial";
};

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
            signal: options?.signal
        });
    }

    async post<T>(
        path: string,
        body: unknown,
        options?: { signal?: AbortSignal }
    ): Promise<T> {
        return this.request<T>(path, {
            method: "POST",
            body: JSON.stringify(body),
            signal: options?.signal
        });
    }

    private async request<T>(
        path: string,
        options: RequestInit
    ): Promise<T> {
        console.log("[BillingBackendClient] Sending request:", {
            url: `${this.baseUrl}${path}`,
            method: options.method,
            signalAborted: options.signal?.aborted,
        });
        const response = await fetch(
            `${this.baseUrl}${path}`,
            {
                ...options,
                credentials: "include",
                headers: {
                    Accept: "application/json",
                    "Content-Type": "application/json",
                    ...options.headers
                }
            }
        );

        if (!response.ok) {
            throw new Error(
                `Backend request failed: ${response.status} ${response.statusText}`
            );
        }

        if (response.status === 204) {
            return undefined as T;
        }

        return response.json() as Promise<T>;
    }
}