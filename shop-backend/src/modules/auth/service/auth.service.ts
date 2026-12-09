
import bcrypt from "bcryptjs";

import { AuthRepository } from "../repository/auth.repository.js";

import { LoginDto } from "../dto/login.dto.js";
import { RegisterDto } from "../dto/register.dto.js";

import { User } from "../entity/user.js";

import { SessionService } from "./session.service.js";
import { TokenService } from "./token.service.js";


/*
 * ============================================================
 * AUTHENTICATION TYPES
 * ============================================================
 */

type AuthResult = {
    user: User;

    accessToken: string;
    accessExpiresIn: number;

    refreshToken: string;
    refreshExpiresIn: number;
};


type LoginMetadata = {
    ipAddress?: string;
    userAgent?: string;
};


/*
 * ============================================================
 * AUTH SERVICE
 * ============================================================
 *
 * RESPONSIBILITIES
 *
 * 1. Registration.
 * 2. Login.
 * 3. Current user context.
 * 4. Access token issuance.
 * 5. Refresh-token rotation.
 * 6. Business authorization activation.
 *
 * AUTHORIZATION STATE ALWAYS COMES FROM DATABASE.
 *
 * ============================================================
 */

export class AuthService {

    constructor(
        private readonly authRepo: AuthRepository,

        private readonly tokenService: TokenService,

        private readonly sessionService: SessionService
    ) {}


    /*
     * ========================================================
     * 1. REGISTER BUSINESS OWNER
     * ========================================================
     *
     * Initial authorization:
     *
     * businessId = null
     * branchId   = null
     *
     * The user receives an onboarding token.
     *
     * ========================================================
     */

    async registerBusinessOwner(
        dto: RegisterDto,
        metadata?: LoginMetadata
    ) {

        if (!dto.email || !dto.password) {
            throw new Error(
                "Email and password are required."
            );
        }

        const existing = await this.authRepo.findByEmail(
            dto.email
        );

        if (existing) {
            throw new Error(
                "Email already in use."
            );
        }

        const hashedPassword = await bcrypt.hash(
            dto.password,
            12
        );

        const user = await this.authRepo.createOwner({
            ...dto,
            password: hashedPassword,
        });


        /*
         * Generate initial onboarding access token.
         */

        const access =
            this.tokenService.generateOnboardingAccessToken({

                userId: user.id,
                email: user.email,
                role: user.role,

                businessId: null,
                branchId: null,
            });


        /*
         * Create initial refresh-token session.
         */

        const refresh =
            await this.sessionService.createSession({

                id: user.id,
                email: user.email,
                role: user.role,

                businessId: null,
                branchId: null,

            }, metadata?.ipAddress, metadata?.userAgent);


        return {

            user,

            accessToken: access.token,
            accessExpiresIn: access.expiresIn,

            refreshToken: refresh.refreshToken,
            refreshExpiresIn: refresh.refreshExpiresIn,
        };
    }


    /*
     * ========================================================
     * 2. LOGIN USER
     * ========================================================
     *
     * The database determines authorization.
     *
     * ========================================================
     */

    async loginUser(
        dto: LoginDto,
        metadata?: LoginMetadata
    ): Promise<AuthResult> {

        if (!dto.email || !dto.password) {
            throw new Error(
                "Invalid credentials."
            );
        }

        const user = await this.authRepo.findByEmail(
            dto.email
        );

        if (!user || !user.password) {
            throw new Error(
                "Invalid credentials."
            );
        }

        if (!user.isActive) {
            throw new Error(
                "User account is inactive."
            );
        }

        const validPassword = await bcrypt.compare(
            dto.password,
            user.password
        );

        if (!validPassword) {
            throw new Error(
                "Invalid credentials."
            );
        }


        /*
         * Validate the current database authorization
         * and generate exactly one access token.
         */

        const issued = await this.issueAccessToken(
            user.id
        );

        const currentUser = issued.context.user;


        /*
         * Create refresh session from current DB state.
         */

        const refresh =
            await this.sessionService.createSession({

                id: currentUser.id,
                email: currentUser.email,
                role: currentUser.role,

                businessId: currentUser.businessId ?? null,
                branchId: currentUser.branchId ?? null,

            }, metadata?.ipAddress, metadata?.userAgent);


        return {

            user: currentUser,

            accessToken: issued.token,
            accessExpiresIn: issued.expiresIn,

            refreshToken: refresh.refreshToken,
            refreshExpiresIn: refresh.refreshExpiresIn,
        };
    }


    /*
     * ========================================================
     * 3. GET CURRENT USER
     * ========================================================
     *
     * Retrieves the latest database identity and business
     * context.
     *
     * Owner:
     * branchId = null
     *
     * Branch employee:
     * branchId = assigned branch
     *
     * ========================================================
     */

    async getCurrentUser(userId: string) {

        const user = await this.authRepo.findById(
            userId
        );

        if (!user) {
            throw new Error(
                "User not found."
            );
        }

        if (!user.isActive) {
            throw new Error(
                "User account is inactive."
            );
        }


        /*
         * Find the business owned by or associated
         * with the user.
         */

        const business = await this.authRepo.findBusiness(
            user.id
        );


        /*
         * User has not completed business onboarding.
         */

        if (
            !user.businessId ||
            !user.onboardingCompleted
        ) {

            if (user.branchId) {
                throw new Error(
                    "Invalid user context: branch exists without completed business onboarding."
                );
            }

            return {
                user,
                business,
                activeBranch: null,
                branches: [],
            };
        }


        /*
         * Verify business ownership and onboarding.
         */

        if (
            !business ||
            business.id !== user.businessId
        ) {
            throw new Error(
                "User business membership is invalid."
            );
        }

        if (!business.onboardingCompleted) {
            throw new Error(
                "Business onboarding is incomplete."
            );
        }


        /*
         * Retrieve all business branches.
         */

        const branches =
            await this.authRepo.getBusinessBranches(
                user.businessId
            );


        /*
         * Business-wide user.
         *
         * Owner and business-wide administrators
         * are not automatically assigned to a branch.
         */

        if (!user.branchId) {

            return {
                user,
                business,
                activeBranch: null,
                branches,
            };
        }


        /*
         * Branch-specific user.
         */

        const activeBranch = branches.find(
            branch =>
                branch.id === user.branchId &&
                branch.businessId === user.businessId
        );


        if (!activeBranch) {
            throw new Error(
                "User's assigned branch is unavailable or invalid."
            );
        }

        if (!activeBranch.isActive) {
            throw new Error(
                "User's assigned branch is inactive."
            );
        }


        return {
            user,
            business,
            activeBranch,
            branches,
        };
    }


    /*
     * ========================================================
     * 4. REFRESH AUTHENTICATED SESSION
     * ========================================================
     *
     * The latest database authorization determines
     * the new access token.
     *
     * ========================================================
     */

    async refreshSession(refreshToken: string) {

        /*
         * Rotate the existing refresh session.
         *
         * SessionService reads the current user from
         * the database and generates a replacement token.
         */

        const session = await this.sessionService.refresh(
            refreshToken
        );


        /*
         * Issue a new access token using authoritative
         * database authorization.
         */

        const issued = await this.issueAccessToken(
            session.user.id
        );

        const context = issued.context;


        /*
         * Verify the session and authorization context.
         */

        if (
            context.user.id !== session.user.id ||
            context.user.businessId !==
                (session.user.businessId ?? null) ||
            context.user.branchId !==
                (session.user.branchId ?? null)
        ) {
            throw new Error(
                "Session authorization context changed during refresh."
            );
        }


        return {

            user: context.user,

            business: context.business,

            activeBranch: context.activeBranch,

            branches: context.branches,

            accessToken: issued.token,
            accessExpiresIn: issued.expiresIn,

            refreshToken: session.refreshToken,
            refreshExpiresIn: session.refreshExpiresIn,
        };
    }


    /*
     * ========================================================
     * 5. ACTIVATE BUSINESS CONTEXT
     * ========================================================
     *
     * Called after BusinessOnboardingConsumer commits
     * the business, branch and user projections.
     *
     * Existing onboarding session is rotated.
     *
     * No second session is created.
     *
     * ========================================================
     */

    async activateBusinessContext(
        userId: string,
        currentRefreshToken: string
    ) {

        if (!userId) {
            throw new Error(
                "Authenticated user ID is required."
            );
        }

        if (!currentRefreshToken) {
            throw new Error(
                "Current refresh token is required."
            );
        }


        /*
         * 1. Verify refresh token ownership BEFORE
         * rotating the session.
         *
         * This prevents a user from supplying another
         * user's refresh token and rotating their session.
         */

        const refreshPayload =
            this.tokenService.verifyRefreshToken(
                currentRefreshToken
            );

        if (refreshPayload.userId !== userId) {
            throw new Error(
                "Refresh token does not belong to the authenticated user."
            );
        }


        /*
         * 2. Read the latest database authorization.
         */

        const issued = await this.issueAccessToken(
            userId
        );

        const context = issued.context;


        /*
         * 3. Ensure onboarding has actually completed.
         */

        if (
            !context.user.businessId ||
            !context.user.onboardingCompleted ||
            !context.business ||
            context.business.id !== context.user.businessId ||
            !context.business.onboardingCompleted
        ) {
            throw new Error(
                "Business registration is still processing."
            );
        }


        /*
         * 4. Rotate the existing registration session.
         *
         * Old refresh token becomes invalid.
         * New refresh token contains current business claims.
         */

        const session = await this.sessionService.refresh(
            currentRefreshToken
        );


        /*
         * 5. Verify session ownership.
         */

        if (session.user.id !== userId) {
            throw new Error(
                "Session user mismatch."
            );
        }


        /*
         * 6. Verify the refreshed session contains
         * the expected authorization state.
         */

        if (
            session.user.businessId !== context.user.businessId ||
            (session.user.branchId ?? null) !==
                (context.user.branchId ?? null)
        ) {
            throw new Error(
                "Business authorization changed during session activation."
            );
        }


        /*
         * 7. Return the new authentication context.
         */

        return {

            accessToken: issued.token,
            accessExpiresIn: issued.expiresIn,

            refreshToken: session.refreshToken,
            refreshExpiresIn: session.refreshExpiresIn,

            user: context.user,

            business: context.business,

            activeBranch: context.activeBranch,

            branches: context.branches,
        };
    }


    /*
     * ========================================================
     * 6. LOGOUT
     * ========================================================
     */

    async logout(refreshToken: string) {

        await this.sessionService.revoke(
            refreshToken
        );
    }


    /*
     * ========================================================
     * 7. CENTRALIZED ACCESS TOKEN ISSUANCE
     * ========================================================
     *
     * Authorization is derived exclusively from
     * the latest database state.
     *
     * STATES:
     *
     * 1. No business:
     *    Onboarding token.
     *
     * 2. Business + null branch:
     *    Business-wide token.
     *
     * 3. Business + assigned branch:
     *    Branch-specific token.
     *
     * ========================================================
     */

    private async issueAccessToken(
        userId: string
    ) {

        const context = await this.getCurrentUser(
            userId
        );

        const {
            user,
            business,
            branches,
        } = context;


        const businessId = user.businessId ?? null;
        const branchId = user.branchId ?? null;


        /*
         * STAGE 1:
         * User has not completed business onboarding.
         */

        if (!businessId) {

            if (branchId) {
                throw new Error(
                    "Invalid authorization context: branch exists without business."
                );
            }

            return {

                ...this.tokenService.generateOnboardingAccessToken({

                    userId: user.id,
                    email: user.email,
                    role: user.role,

                    businessId: null,
                    branchId: null,
                }),

                context,
            };
        }


        /*
         * STAGE 2:
         * Business must exist and onboarding must
         * be complete.
         */

        if (
            !user.onboardingCompleted ||
            !business ||
            business.id !== businessId ||
            !business.onboardingCompleted
        ) {
            throw new Error(
                "Business authorization context is incomplete or invalid."
            );
        }


        /*
         * STAGE 3:
         * Validate assigned branch when one exists.
         *
         * Null branchId means business-wide access.
         */

        if (branchId) {

            const assignedBranch = branches.find(
                branch =>
                    branch.id === branchId &&
                    branch.businessId === businessId
            );

            if (!assignedBranch) {
                throw new Error(
                    "Assigned branch does not belong to this business."
                );
            }

            if (!assignedBranch.isActive) {
                throw new Error(
                    "Assigned branch is unavailable or inactive."
                );
            }
        }


        /*
         * STAGE 4:
         * Generate business-scoped access token.
         */

        return {

            ...this.tokenService.generateBusinessAccessToken({

                userId: user.id,
                email: user.email,
                role: user.role,

                businessId,
                branchId,
            }),

            context,
        };
    }
}
