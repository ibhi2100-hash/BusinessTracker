
// session.repository.ts

import { prisma } from "../../../infrastructure/postgresql/prismaClient.js";

export class SessionRepository {

    /**
     * Creates a persisted refresh-token session.
     *
     * refreshToken must already be hashed by SessionService.
     */
    async create(data: {
        userId: string;
        refreshToken: string;
        ipAddress?: string;
        userAgent?: string;
        expiresAt: Date;
    }) {
        return prisma.session.create({
            data,
        });
    }

    /**
     * Finds a session by its stored refresh-token hash.
     */
    async findByHash(refreshTokenHash: string) {
        return prisma.session.findUnique({
            where: {
                refreshToken: refreshTokenHash,
            },
            include: {
                user: true,
            },
        });
    }

    /**
     * Revokes an active session.
     *
     * updateMany makes repeated revocation safe.
     */
    async revoke(sessionId: string) {
        const result = await prisma.session.updateMany({
            where: {
                id: sessionId,
                revokedAt: null,
            },
            data: {
                revokedAt: new Date(),
            },
        });

        return result.count === 1;
    }

    /**
     * Deletes a session.
     */
    async delete(sessionId: string) {
        return prisma.session.delete({
            where: {
                id: sessionId,
            },
        });
    }

    /**
     * Atomically rotates a refresh token.
     *
     * The update succeeds only when:
     * - The session still exists.
     * - The old token hash is still stored.
     * - The session has not been revoked.
     * - The session has not expired.
     *
     * This prevents two concurrent requests from successfully
     * rotating the same refresh token.
     */
    async rotate(
        sessionId: string,
        currentRefreshTokenHash: string,
        newRefreshTokenHash: string,
        expiresAt: Date
    ) {
        const result = await prisma.session.updateMany({
            where: {
                id: sessionId,
                refreshToken: currentRefreshTokenHash,
                revokedAt: null,
                expiresAt: {
                    gt: new Date(),
                },
            },
            data: {
                refreshToken: newRefreshTokenHash,
                expiresAt,
                lastUsedAt: new Date(),
            },
        });

        if (result.count !== 1) {
            throw new Error(
                "Session rotation failed. The refresh token is no longer valid."
            );
        }

        return true;
    }
}
