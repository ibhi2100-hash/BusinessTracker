
type RefreshResponse = {
  accessToken: string;
  accessExpiresIn: number;
  user?: unknown;
};

export class AuthSession {
  private accessToken: string | null = null;
  private refreshPromise: Promise<string | null> | null = null;
  private initialized = false;

  setAccessToken(token: string) {
    this.accessToken = token;
    this.initialized = true;
  }

  getAccessToken(): string | null {
    return this.accessToken;
  }

  clear() {
    this.accessToken = null;
    this.initialized = true;
  }

  async initialize(): Promise<string | null> {
    if (this.initialized) {
      return this.accessToken;
    }

    return this.refresh();
  }

  async refresh(): Promise<string | null> {
    if (this.refreshPromise) {
      return this.refreshPromise;
    }

    this.refreshPromise = this.performRefresh();

    try {
      return await this.refreshPromise;
    } finally {
      this.refreshPromise = null;
    }
  }

  private async performRefresh(): Promise<string | null> {
    try {
      const response = await fetch(
        `${import.meta.env.VITE_API_URL}/auth/refresh`,
        {
          method: "POST",
          credentials: "include",
        }
      );

      if (!response.ok) {
        this.clear();
        return null;
      }

      const result: RefreshResponse = await response.json();

      if (!result.accessToken) {
        this.clear();
        return null;
      }

      this.setAccessToken(result.accessToken);

      return result.accessToken;

    } catch (error) {
      console.error("[AuthSession] Refresh failed:", error);
      return null;
    }
  }
}

export const authSession = new AuthSession();
