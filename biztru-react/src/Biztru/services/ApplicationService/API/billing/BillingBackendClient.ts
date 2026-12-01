import { authSession } from "../../../refreshService";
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
        console.error("[BILLING CLIENT] GET CALLED", {
            path,
            stack: new Error().stack,
        });

        return this.request<T>(path, {
            method: "GET",
            signal: options?.signal,
        });
        }

    async post<T>(
        path: string,
        body: unknown,
        options?: { signal?: AbortSignal }
    ): Promise<T> {
        console.error("[BILLING CLIENT] POST CALLED", {
            path,
            body,
            stack: new Error().stack,
        });

        return this.request<T>(path, {
            method: "POST",
            body: JSON.stringify(body),
            signal: options?.signal,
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
            hasAccessToken: typeof accessToken === "string" && accessToken.length > 0,
            tokenLength: accessToken?.length,
            hasAuthorizationHeader: headers.has("Authorization"),
            authorizationPrefix: headers.get("Authorization")?.slice(0, 15),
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