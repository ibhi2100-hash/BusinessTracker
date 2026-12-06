
import bcrypt from "bcryptjs";

import { AuthRepository } from "../repository/auth.repository.js";
import { LoginDto } from "../dto/login.dto.js";
import { RegisterDto } from "../dto/register.dto.js";
import { User } from "../entity/user.js";

import { SessionService } from "./session.service.js";
import { TokenService } from "./token.service.js";

import {
    BusinessOnboardingRepository,
    CompleteBusinessOnboardingInput,
} from "../../sync/repositories/OnboardingRepository.js";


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

export class AuthService {
    constructor(
        private readonly authRepo: AuthRepository,
        private readonly businessOnboardingRepository: BusinessOnboardingRepository,
        private readonly tokenService: TokenService,
        private readonly sessionService: SessionService
    ) {}

    /**
     * Registers a new business owner.
     *
     * At this stage, the user has not completed business onboarding.
     *
     * JWT scope:
     * businessId = null
     * branchId = null
     */
    async registerBusinessOwner(
        dto: RegisterDto,
        metadata?: LoginMetadata
    ) {
        if (!dto.email || !dto.password) {
            throw new Error("Email and password are required.");
        }

        const existing = await this.authRepo.findByEmail(
            dto.email
        );

        if (existing) {
            throw new Error("Email already in use.");
        }

        const hashedPassword = await bcrypt.hash(
            dto.password,
            12
        );

        const user = await this.authRepo.createOwner({
            ...dto,
            password: hashedPassword,
        });

        const access = this.tokenService.generateAccessToken({
            userId: user.id,
            email: user.email,
            role: user.role,
            businessId: null,
            branchId: null,
        });

        const refresh = await this.sessionService.createSession(
            {
                id: user.id,
                email: user.email,
                role: user.role,
                businessId: user.businessId ?? null,
                branchId: user.branchId ?? null,
            },
            metadata?.ipAddress,
            metadata?.userAgent
        );

        return {
            user,
            accessToken: access.token,
            accessExpiresIn: access.expiresIn,
            refreshToken: refresh.refreshToken,
            refreshExpiresIn: refresh.refreshExpiresIn,
        };
    }

    /**
     * Authenticates an existing user.
     *
     * The user's current business and branch scope
     * comes from the database.
     */
    async loginUser(
        dto: LoginDto,
        metadata?: LoginMetadata
    ): Promise<AuthResult> {

        if (!dto.email || !dto.password) {
            throw new Error("Invalid credentials.");
        }

        const user = await this.authRepo.findByEmail(
            dto.email
        );

        if (!user || !user.password) {
            throw new Error("Invalid credentials.");
        }

        const validPassword = await bcrypt.compare(
            dto.password,
            user.password
        );

        if (!validPassword) {
            throw new Error("Invalid credentials.");
        }

        const businessId = user.businessId ?? null;
        const branchId = user.branchId ?? null;

        // A branch assignment without a business is invalid.
        if (!businessId && branchId) {
            throw new Error("Invalid user business context.");
        }

        // Validate an assigned branch before issuing a token.
        if (businessId && branchId) {
            const context = await this.getCurrentUser(user.id);

            if (
                !context.activeBranch ||
                context.activeBranch.id !== branchId ||
                context.activeBranch.businessId !== businessId
            ) {
                throw new Error("Invalid user branch assignment.");
            }
        }

        const access = this.tokenService.generateAccessToken({
            userId: user.id,
            email: user.email,
            role: user.role,
            businessId,
            branchId,
        });

        const refresh = await this.sessionService.createSession(
            {
                id: user.id,
                email: user.email,
                role: user.role,
                businessId,
                branchId,
            },
            metadata?.ipAddress,
            metadata?.userAgent
        );

        return {
            user,
            accessToken: access.token,
            accessExpiresIn: access.expiresIn,
            refreshToken: refresh.refreshToken,
            refreshExpiresIn: refresh.refreshExpiresIn,
        };
    }

    /**
     * Retrieves the latest user, business and branch information.
     *
     * A business owner has no assigned branch.
     * Employees receive only their assigned active branch.
     */
    async getCurrentUser(userId: string) {
        const user = await this.authRepo.findById(userId);

        if (!user) {
            throw new Error("User not found.");
        }

        const business = await this.authRepo.findBusiness(
            user.id
        );

        // User has not completed onboarding.
        if (!user.businessId || !user.onboardingCompleted) {
            return {
                user,
                business,
                activeBranch: null,
                branches: [],
            };
        }

        const branches = await this.authRepo.getBusinessBranches(
            user.businessId
        );

        // Business-wide users are not automatically assigned
        // to the first branch.
        if (!user.branchId) {
            return {
                user,
                business,
                activeBranch: null,
                branches,
            };
        }

        // Branch-specific users must have a valid assigned branch.
        const activeBranch = branches.find(
            (branch) =>
                branch.id === user.branchId &&
                branch.businessId === user.businessId
        );

        if (!activeBranch) {
            throw new Error(
                "User's assigned branch is unavailable or invalid."
            );
        }

        return {
            user,
            business,
            activeBranch,
            branches,
        };
    }

    /**
     * Refreshes an authenticated session.
     *
     * The latest database state determines the new access token.
     */
    async refreshSession(refreshToken: string) {
        const session = await this.sessionService.refresh(
            refreshToken
        );

        const userId = session.user.id;

        // Reload current authoritative user and business state.
        const context = await this.getCurrentUser(userId);

        const access = await this.issueAccessToken(userId);

        return {
            user: context.user,
            business: context.business,
            activeBranch: context.activeBranch,
            branches: context.branches,

            accessToken: access.token,
            accessExpiresIn: access.expiresIn,

            refreshToken: session.refreshToken,
            refreshExpiresIn: session.refreshExpiresIn,
        };
    }

    /**
     * Revokes the current refresh-token session.
     */
    async logout(refreshToken: string) {
        await this.sessionService.revoke(refreshToken);
    }

    /**
     * Activates the authenticated business context after onboarding.
     *
     * IMPORTANT:
     * A business owner remains business-wide.
     * The existence of an initial branch does not assign
     * the owner to that branch.
     */
    async activateBusinessContext(userId: string) {
        const context = await this.getCurrentUser(userId);

        const { user, business } = context;

        if (
            !user.businessId ||
            !user.onboardingCompleted ||
            !business
        ) {
            throw new Error(
                "Business registration is still processing."
            );
        }

        const access = this.tokenService.generateBusinessAccessToken({
            userId: user.id,
            email: user.email,
            role: user.role,
            businessId: user.businessId,
            branchId: null,
        });

        return {
            accessToken: access.token,
            accessExpiresIn: access.expiresIn,
            user,
            business,
            activeBranch: null,
            branches: context.branches,
        };
    }

    /**
     * Completes initial business onboarding.
     *
     * The onboarding repository commits the business,
     * initial branch and owner membership in one transaction.
     *
     * JWT issuance happens only after that transaction succeeds.
     */
    async completeBusinessOnboarding(
        input: CompleteBusinessOnboardingInput
    ) {
        const result =
            await this.businessOnboardingRepository
                .completeInitialOnboarding(input);

        // Reload the committed user from the database.
        const context = await this.getCurrentUser(
            result.userId
        );

        const { user, business } = context;

        if (
            !business ||
            user.businessId !== result.businessId ||
            !user.onboardingCompleted
        ) {
            throw new Error(
                "Business onboarding could not be verified."
            );
        }

        // Owner receives business-wide authorization.
        const access = this.tokenService.generateBusinessAccessToken({
            userId: user.id,
            email: user.email,
            role: user.role,
            businessId: user.businessId,
            branchId: null,
        });

        return {
            accessToken: access.token,
            accessExpiresIn: access.expiresIn,

            user,
            business,

            activeBranch: null,
            branches: context.branches,
        };
    }

    /**
     * Issues an access token using current database authorization.
     */
    private async issueAccessToken(userId: string) {
        const context = await this.getCurrentUser(userId);

        const { user } = context;

        const businessId = user.businessId ?? null;
        const branchId = user.branchId ?? null;

        if (!businessId && branchId) {
            throw new Error("Invalid user business context.");
        }

        return this.tokenService.generateAccessToken({
            userId: user.id,
            email: user.email,
            role: user.role,
            businessId,
            branchId,
        });
    }
}
