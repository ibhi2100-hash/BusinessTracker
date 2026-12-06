
import jwt from "jsonwebtoken";
import dotenv from "dotenv";
import crypto from "crypto";

dotenv.config();


/*
 * ============================================================
 * CONFIGURATION
 * ============================================================
 */

function getJwtSecrets(): {
    accessSecret: string;
    refreshSecret: string;
} {
    const accessSecret = process.env.JWT_ACCESS_SECRET;
    const refreshSecret = process.env.JWT_REFRESH_SECRET;

    if (!accessSecret || !refreshSecret) {
        throw new Error(
            "JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be configured."
        );
    }

    return {
        accessSecret,
        refreshSecret,
    };
}

const {
    accessSecret: ACCESS_SECRET,
    refreshSecret: REFRESH_SECRET,
} = getJwtSecrets();

const ACCESS_EXPIRES_IN = 30 * 60;
const REFRESH_EXPIRES_IN = 360 * 24 * 60 * 60;


/*
 * ============================================================
 * TOKEN PAYLOADS
 * ============================================================
 */

export interface OnboardingJwtPayload {
    userId: string;
    email: string;
    role: string;
    businessId: null;
    branchId: null;
}

export interface JwtPayload {
    userId: string;
    email: string;
    role: string;
    businessId: string | null;
    branchId: string | null;
}

export interface BusinessJwtPayload {
    userId: string;
    email: string;
    role: string;
    businessId: string;
    branchId: string | null;
}

export interface RefreshJwtPayload extends JwtPayload {
    jti: string;
}


/*
 * ============================================================
 * TOKEN SERVICE
 * ============================================================
 */

export class TokenService {

    /*
     * --------------------------------------------------------
     * GENERATE ONBOARDING ACCESS TOKEN
     * --------------------------------------------------------
     */

    generateOnboardingAccessToken(
        payload: OnboardingJwtPayload
    ) {
        return this.generateAccessToken(payload);
    }


    /*
     * --------------------------------------------------------
     * GENERATE BUSINESS ACCESS TOKEN
     * --------------------------------------------------------
     */

    generateBusinessAccessToken(
        payload: BusinessJwtPayload
    ) {
        return this.generateAccessToken(payload);
    }


    /*
     * --------------------------------------------------------
     * GENERATE ACCESS TOKEN
     * --------------------------------------------------------
     */

    generateAccessToken(
        payload: JwtPayload
    ) {
        const token = jwt.sign(
            payload,
            ACCESS_SECRET,
            {
                expiresIn: ACCESS_EXPIRES_IN,
            }
        );

        return {
            token,
            expiresIn: ACCESS_EXPIRES_IN,
        };
    }


    /*
     * --------------------------------------------------------
     * GENERATE REFRESH TOKEN
     * --------------------------------------------------------
     */

    generateRefreshToken(
        payload: JwtPayload
    ) {
        const jti = crypto.randomUUID();

        const token = jwt.sign(
            {
                ...payload,
                jti,
            },
            REFRESH_SECRET,
            {
                expiresIn: REFRESH_EXPIRES_IN,
            }
        );

        return {
            token,
            expiresIn: REFRESH_EXPIRES_IN,
            jti,
        };
    }


    /*
     * --------------------------------------------------------
     * VERIFY ACCESS TOKEN
     * --------------------------------------------------------
     */

    verifyAccessToken(
        token: string
    ): JwtPayload {

        const decoded = jwt.verify(
            token,
            ACCESS_SECRET
        );

        if (
            typeof decoded === "string" ||
            !decoded ||
            typeof decoded !== "object"
        ) {
            throw new Error(
                "Invalid access token payload."
            );
        }

        const payload = decoded as jwt.JwtPayload & {
            userId?: unknown;
            email?: unknown;
            role?: unknown;
            businessId?: unknown;
            branchId?: unknown;
        };

        if (
            typeof payload.userId !== "string" ||
            typeof payload.email !== "string" ||
            typeof payload.role !== "string" ||
            !(
                payload.businessId === null ||
                typeof payload.businessId === "string"
            ) ||
            !(
                payload.branchId === null ||
                typeof payload.branchId === "string"
            )
        ) {
            throw new Error(
                "Invalid access token claims."
            );
        }

        return {
            userId: payload.userId,
            email: payload.email,
            role: payload.role,
            businessId: payload.businessId,
            branchId: payload.branchId,
        };
    }


    /*
     * --------------------------------------------------------
     * VERIFY REFRESH TOKEN
     * --------------------------------------------------------
     */

    verifyRefreshToken(
        token: string
    ): RefreshJwtPayload {

        const decoded = jwt.verify(
            token,
            REFRESH_SECRET
        );

        if (
            typeof decoded === "string" ||
            !decoded ||
            typeof decoded !== "object"
        ) {
            throw new Error(
                "Invalid refresh token payload."
            );
        }

        const payload = decoded as jwt.JwtPayload & {
            userId?: unknown;
            email?: unknown;
            role?: unknown;
            businessId?: unknown;
            branchId?: unknown;
            jti?: unknown;
        };

        if (
            typeof payload.userId !== "string" ||
            typeof payload.email !== "string" ||
            typeof payload.role !== "string" ||
            !(
                payload.businessId === null ||
                typeof payload.businessId === "string"
            ) ||
            !(
                payload.branchId === null ||
                typeof payload.branchId === "string"
            ) ||
            typeof payload.jti !== "string"
        ) {
            throw new Error(
                "Invalid refresh token claims."
            );
        }

        return {
            userId: payload.userId,
            email: payload.email,
            role: payload.role,
            businessId: payload.businessId,
            branchId: payload.branchId,
            jti: payload.jti,
        };
    }
}
