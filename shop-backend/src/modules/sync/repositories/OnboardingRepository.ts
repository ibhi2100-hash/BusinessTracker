import {
    Prisma,
} from "../../../infrastructure/postgresql/prisma/generated/client.js";

import {
    prisma,
} from "../../../infrastructure/postgresql/prismaClient.js";

import {
    Business,
    Branch,
} from "@business/shared-types";

import {
    BusinessMapper,
} from "./BusinessRepository.js";

import {
    BranchMapper,
} from "./BranchRepository.js";


/*
 * ============================================================
 * ONBOARDING TYPES
 * ============================================================
 */

export interface CompleteBusinessOnboardingInput {

    ownerUserId: string;

    business: Business;

    initialBranch: Branch;
}


export interface CompletedBusinessOnboarding {

    userId: string;

    businessId: string;

    // The owner is not assigned to a specific branch.
    branchId: null;

    onboardingCompleted: true;
}


/*
 * ============================================================
 * BUSINESS ONBOARDING REPOSITORY
 * ============================================================
 *
 * RESPONSIBILITIES
 *
 * 1. Persist the business projection.
 * 2. Persist the initial branch projection.
 * 3. Assign the business to its owner.
 * 4. Mark the owner's onboarding as completed.
 *
 * ALL FOUR OPERATIONS EXECUTE IN ONE DATABASE TRANSACTION.
 *
 * IMPORTANT:
 * This repository does not issue authentication tokens.
 * AuthService issues tokens after this method successfully
 * commits.
 *
 * ============================================================
 */

export class BusinessOnboardingRepository {

    async completeInitialOnboarding(
        input: CompleteBusinessOnboardingInput
    ): Promise<CompletedBusinessOnboarding> {

        const {
            ownerUserId,
            business,
            initialBranch,
        } = input;


        /*
         * ------------------------------------------------------
         * VALIDATE INPUT
         * ------------------------------------------------------
         */

        if (!ownerUserId) {
            throw new Error(
                "Business onboarding failed: ownerUserId is required."
            );
        }

        if (!business?.id) {
            throw new Error(
                "Business onboarding failed: business ID is required."
            );
        }

        if (!initialBranch?.id) {
            throw new Error(
                "Business onboarding failed: initial branch ID is required."
            );
        }

        if (business.userId !== ownerUserId) {
            throw new Error(
                "Business onboarding failed: business owner does not match the authenticated user."
            );
        }

        if (initialBranch.businessId !== business.id) {
            throw new Error(
                "Business onboarding failed: initial branch does not belong to the business."
            );
        }

        if (!initialBranch.isDefault) {
            throw new Error(
                "Business onboarding failed: initial branch must be the default branch."
            );
        }


        /*
         * ------------------------------------------------------
         * ATOMIC DATABASE TRANSACTION
         * ------------------------------------------------------
         */

        return prisma.$transaction(
            async (tx: Prisma.TransactionClient) => {

                /*
                 * --------------------------------------------------
                 * 1. VERIFY OWNER
                 * --------------------------------------------------
                 */

                const owner = await tx.user.findUnique({

                    where: {
                        id: ownerUserId,
                    },

                    select: {
                        id: true,
                        businessId: true,
                        branchId: true,
                        onboardingCompleted: true,
                    },
                });


                if (!owner) {
                    throw new Error(
                        "Business onboarding failed: owner account does not exist."
                    );
                }


                /*
                 * --------------------------------------------------
                 * 2. PREVENT BUSINESS OWNERSHIP CONFLICTS
                 * --------------------------------------------------
                 */

                if (
                    owner.businessId &&
                    owner.businessId !== business.id
                ) {
                    throw new Error(
                        "Business onboarding failed: user already belongs to another business."
                    );
                }


                /*
                 * --------------------------------------------------
                 * 3. VERIFY EXISTING BUSINESS OWNERSHIP
                 * --------------------------------------------------
                 */

                const existingBusiness =
                    await tx.business.findUnique({

                        where: {
                            id: business.id,
                        },

                        select: {
                            id: true,
                            userId: true,
                        },
                    });


                if (
                    existingBusiness &&
                    existingBusiness.userId !== ownerUserId
                ) {
                    throw new Error(
                        "Business onboarding failed: this business belongs to another user."
                    );
                }


                /*
                 * --------------------------------------------------
                 * 4. VERIFY INITIAL BRANCH OWNERSHIP
                 * --------------------------------------------------
                 */

                const existingBranch =
                    await tx.branch.findUnique({

                        where: {
                            id: initialBranch.id,
                        },

                        select: {
                            id: true,
                            businessId: true,
                        },
                    });


                if (
                    existingBranch &&
                    existingBranch.businessId !== business.id
                ) {
                    throw new Error(
                        "Business onboarding failed: initial branch belongs to another business."
                    );
                }


                /*
                 * --------------------------------------------------
                 * 5. WRITE BUSINESS PROJECTION
                 * --------------------------------------------------
                 */

                await tx.business.upsert(

                    BusinessMapper.toUpsertArgs(
                        business
                    )
                );


                /*
                 * --------------------------------------------------
                 * 6. WRITE INITIAL BRANCH PROJECTION
                 * --------------------------------------------------
                 */

                await tx.branch.upsert(

                    BranchMapper.toUpsertArgs(
                        initialBranch
                    )
                );


                /*
                 * --------------------------------------------------
                 * 7. ASSIGN BUSINESS TO OWNER
                 * --------------------------------------------------
                 *
                 * Owner is business-scoped, not branch-scoped.
                 *
                 * businessId = business.id
                 * branchId   = null
                 *
                 * The initial branch exists independently as
                 * the default branch of this business.
                 * --------------------------------------------------
                 */

                await tx.user.update({

                    where: {
                        id: ownerUserId,
                    },

                    data: {

                        businessId: business.id,

                        branchId: null,

                        onboardingCompleted: true,
                    },
                });


                /*
                 * --------------------------------------------------
                 * 8. RETURN COMMITTED AUTH CONTEXT
                 * --------------------------------------------------
                 */

                return {

                    userId: ownerUserId,

                    businessId: business.id,

                    branchId: null,

                    onboardingCompleted: true,
                };
            },

            {
                isolationLevel:
                    Prisma.TransactionIsolationLevel.Serializable,
            }
        );
    }
}