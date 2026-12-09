
import { SessionRepository } from "../repository/session.repository.js";
import { TokenService } from "./token.service.js";
import { hashToken } from "../../../utils/crypto.util.js";

export interface SessionUser {
    id: string;
    email: string;
    role: string;
    businessId: string | null;
    branchId: string | null;
}

export class SessionService {
    constructor(
        private readonly sessionRepo: SessionRepository,
        private readonly tokenService: TokenService
    ) {}

    /**
     * Creates a new authenticated session.
     */
    async createSession(
        user: SessionUser,
        ipAddress?: string,
        userAgent?: string
    ) {
        if (!user.id || !user.email || !user.role) {
            throw new Error("Invalid session user.");
        }

        const refresh = this.tokenService.generateRefreshToken({
            userId: user.id,
            email: user.email,
            role: user.role,
            businessId: user.businessId,
            branchId: user.branchId,
        });

        await this.sessionRepo.create({
            userId: user.id,
            refreshToken: hashToken(refresh.token),
            ...(ipAddress ? { ipAddress } : {}),
            ...(userAgent ? { userAgent } : {}),
            expiresAt: new Date(
                Date.now() + refresh.expiresIn * 1000
            ),
        });

        return {
            refreshToken: refresh.token,
            refreshExpiresIn: refresh.expiresIn,
        };
    }

    /**
     * Revokes a session using its refresh token.
     */
    async revoke(refreshToken: string): Promise<void> {
        if (!refreshToken) {
            return;
        }

        const tokenHash = hashToken(refreshToken);

        const session = await this.sessionRepo.findByHash(
            tokenHash
        );

        if (!session || session.revokedAt) {
            return;
        }

        await this.sessionRepo.revoke(session.id);
    }

    /**
     * Verifies and rotates a refresh token.
     *
     * The old refresh token becomes invalid after successful rotation.
     */
    async refresh(refreshToken: string) {
        if (!refreshToken) {
            throw new Error("Refresh token is required.");
        }

        // 1. Verify JWT signature, expiration and claims.
        const payload =
            this.tokenService.verifyRefreshToken(refreshToken);

        // 2. Hash the presented token.
        const tokenHash = hashToken(refreshToken);

        console.log("[SESSION REFRESH DIAGNOSTIC]", {
            tokenReceived: Boolean(refreshToken),
            tokenLength: refreshToken.length,
            tokenLooksLikeJwt: refreshToken.split(".").length === 3,
            tokenHashPrefix: tokenHash.slice(0, 12),
        });

        const session = await this.sessionRepo.findByHash(tokenHash);

        console.log("[SESSION LOOKUP]", {
            found: Boolean(session),
            userId: session?.userId ?? null,
            revoked: session?.revokedAt ?? null,
            expired: session
                ? session.expiresAt <= new Date()
                : null,
        });

        if (!session) {
            throw new Error("Invalid session.");
        }
        // 4. Validate session ownership.
        if (session.userId !== payload.userId) {
            throw new Error("Session user mismatch.");
        }

        // 5. Reject revoked sessions.
        if (session.revokedAt) {
            throw new Error("Session revoked.");
        }

        // 6. Reject expired database sessions.
        if (session.expiresAt <= new Date()) {
            throw new Error("Session expired.");
        }

        // 7. Ensure the associated user still exists and is active.
        const user = session.user;

        if (!user || !user.isActive) {
            throw new Error("User account is inactive.");
        }

        // 8. Generate a replacement refresh token.
        // Use current database authorization state, not stale claims.
        const newRefresh =
            this.tokenService.generateRefreshToken({
                userId: user.id,
                email: user.email,
                role: user.role,
                businessId: user.businessId ?? null,
                branchId: user.branchId ?? null,
            });

        // 9. Atomically rotate the stored token hash.
        await this.sessionRepo.rotate(
            session.id,
            tokenHash,
            hashToken(newRefresh.token),
            new Date(
                Date.now() + newRefresh.expiresIn * 1000
            )
        );

        return {
            user,
            refreshToken: newRefresh.token,
            refreshExpiresIn: newRefresh.expiresIn,
        };
    }
}
