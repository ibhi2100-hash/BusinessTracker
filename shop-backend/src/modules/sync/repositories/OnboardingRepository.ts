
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
 * 1. Verify business ownership.
 * 2. Verify initial branch ownership.
 * 3. Persist the business projection.
 * 4. Persist the initial branch projection.
 * 5. Assign businessId to the owner.
 * 6. Keep owner branchId null.
 * 7. Complete user onboarding.
 * 8. Complete business onboarding.
 *
 * ALL OPERATIONS EXECUTE IN ONE TRANSACTION.
 *
 * NO TOKEN ISSUANCE HERE.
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
         * 1. VALIDATE INPUT
         * ------------------------------------------------------
         */

        if (!ownerUserId?.trim()) {
            throw new Error(
                "Business onboarding failed: ownerUserId is required."
            );
        }

        if (!business?.id?.trim()) {
            throw new Error(
                "Business onboarding failed: business ID is required."
            );
        }

        if (!initialBranch?.id?.trim()) {
            throw new Error(
                "Business onboarding failed: initial branch ID is required."
            );
        }

        if (business.userId !== ownerUserId) {
            throw new Error(
                "Business onboarding failed: business owner does not match the event creator."
            );
        }

        if (initialBranch.businessId !== business.id) {
            throw new Error(
                "Business onboarding failed: initial branch belongs to another business."
            );
        }

        if (initialBranch.isDefault !== true) {
            throw new Error(
                "Business onboarding failed: initial branch must be the default branch."
            );
        }


        /*
         * ------------------------------------------------------
         * 2. ATOMIC DATABASE TRANSACTION
         * ------------------------------------------------------
         */

        return prisma.$transaction(
            async (tx: Prisma.TransactionClient) => {


                /*
                 * --------------------------------------------------
                 * 2.1 VERIFY OWNER ACCOUNT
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
                        isActive: true,
                    },
                });


                if (!owner) {
                    throw new Error(
                        "Business onboarding failed: owner account does not exist."
                    );
                }

                if (!owner.isActive) {
                    throw new Error(
                        "Business onboarding failed: owner account is inactive."
                    );
                }


                /*
                 * --------------------------------------------------
                 * 2.2 PREVENT OWNERSHIP CONFLICTS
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
                 * An owner must not be assigned to an unrelated
                 * branch while completing initial onboarding.
                 *
                 * An existing assignment to this business is also
                 * rejected if it violates the business-wide owner
                 * authorization model.
                 */

                if (owner.branchId) {
                    throw new Error(
                        "Business onboarding failed: business owner must not have a branch assignment."
                    );
                }


                /*
                 * --------------------------------------------------
                 * 2.3 VERIFY BUSINESS OWNERSHIP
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
                        "Business onboarding failed: business belongs to another user."
                    );
                }


                /*
                 * --------------------------------------------------
                 * 2.4 VERIFY INITIAL BRANCH OWNERSHIP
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
                            isDefault: true,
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
                 * 2.5 WRITE BUSINESS PROJECTION
                 * --------------------------------------------------
                 */

                await tx.business.upsert(
                    BusinessMapper.toUpsertArgs(business)
                );
                // Explicitly complete business onboarding.
// The authentication middleware checks this field.
await tx.business.update({
    where: {
        id: business.id,
    },
    data: {
        onboardingCompleted: true,
    },
});


                /*
                 * --------------------------------------------------
                 * 2.6 WRITE INITIAL BRANCH PROJECTION
                 * --------------------------------------------------
                 */

                await tx.branch.upsert(
                    BranchMapper.toUpsertArgs(initialBranch)
                );


                /*
                 * --------------------------------------------------
                 * 2.7 ASSIGN BUSINESS TO OWNER
                 * --------------------------------------------------
                 *
                 * Owner authorization:
                 *
                 * businessId = business.id
                 * branchId   = null
                 *
                 * The initial branch is the default branch
                 * of the business, not the owner's assignment.
                 *
                 * updateMany provides a conditional write and
                 * protects against ownership changes.
                 * --------------------------------------------------
                 */

                const userUpdate =
                    await tx.user.updateMany({

                        where: {
                            id: ownerUserId,

                            OR: [
                                {
                                    businessId: null,
                                },
                                {
                                    businessId: business.id,
                                },
                            ],

                            branchId: null,
                            isActive: true,
                        },

                        data: {
                            businessId: business.id,
                            branchId: null,
                            onboardingCompleted: true,
                        },
                    });


                if (userUpdate.count !== 1) {
                    throw new Error(
                        "Business onboarding failed: user business assignment could not be completed."
                    );
                }


                /*
                 * --------------------------------------------------
                 * 2.8 VERIFY FINAL DATABASE STATE
                 * --------------------------------------------------
                 */

                const updatedUser =
                    await tx.user.findUnique({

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


                if (
                    !updatedUser ||
                    updatedUser.businessId !== business.id ||
                    updatedUser.branchId !== null ||
                    !updatedUser.onboardingCompleted
                ) {
                    throw new Error(
                        "Business onboarding failed: final user authorization state is invalid."
                    );
                }


                /*
                 * --------------------------------------------------
                 * 2.9 RETURN COMMITTED AUTHORIZATION CONTEXT
                 * --------------------------------------------------
                 */

                return {

                    userId: updatedUser.id,

                    businessId: updatedUser.businessId,

                    branchId: null,

                    onboardingCompleted: true as const,
                };

            },

            {
                isolationLevel:
                    Prisma.TransactionIsolationLevel.Serializable,
            }
        );
    }
}
