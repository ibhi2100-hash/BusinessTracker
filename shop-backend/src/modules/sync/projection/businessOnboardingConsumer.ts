
import {
    EventConsumer,
} from "@business/event-bus";

import {
    BusinessEventTypes,
    DomainEvent,
    Branch,
} from "@business/shared-types";

import {
    BusinessReducer,
    BranchReducer,
    BusinessPayload,
    BranchPayload,
} from "@business/projection-families";

import {
    BusinessOnboardingRepository,
} from "../repositories/OnboardingRepository.js";

import {
    EventRepository,
} from "../repositories/eventRepository.js";

import {
    BackendToDomainEventTransformer,
} from "../transformers/BackendToDomainEventTransformer.js";


export class BusinessOnboardingConsumer
    implements EventConsumer<DomainEvent>
{
    readonly name = "business-onboarding";

    private readonly businessEventTypes = [
        BusinessEventTypes.BUSINESS_CREATED,
        BusinessEventTypes.BRANCH_CREATED,
    ];

    constructor(
        private readonly repository:
            BusinessOnboardingRepository,

        private readonly eventRepository:
            EventRepository
    ) {}


    async handle(
        events: readonly DomainEvent<any>[]
    ): Promise<void> {

        /*
         * ------------------------------------------------------
         * 1. IDENTIFY BUSINESSES REQUIRING ONBOARDING CHECKS
         * ------------------------------------------------------
         *
         * The outbox worker delivers individual events.
         * We therefore use businessId to retrieve the complete
         * persisted onboarding history.
         */

        const businessIds = new Set<string>();

        for (const event of events) {

            if (
                event.type !== BusinessEventTypes.BUSINESS_CREATED &&
                event.type !== BusinessEventTypes.BRANCH_CREATED
            ) {
                continue;
            }

            if (!event.businessId?.trim()) {
                throw new Error(
                    `Onboarding event ${event.id} has no businessId.`
                );
            }

            businessIds.add(event.businessId);
        }

        if (businessIds.size === 0) {
            return;
        }


        /*
         * ------------------------------------------------------
         * 2. PROCESS EACH BUSINESS
         * ------------------------------------------------------
         */

        for (const businessId of businessIds) {
            await this.completeOnboardingIfReady(businessId);
        }
    }


    private async completeOnboardingIfReady(
        businessId: string
    ): Promise<void> {

        /*
         * ------------------------------------------------------
         * 3. LOAD PERSISTED ONBOARDING EVENTS
         * ------------------------------------------------------
         *
         * Retrieve the events from PostgreSQL rather than relying
         * on the current worker delivery batch.
         *
         * This supports independently delivered events.
         */

        const persistedEvents =
            await this.eventRepository.findByBusinessAndTypes(
                businessId,
                this.businessEventTypes
            );


        /*
         * ------------------------------------------------------
         * 4. TRANSFORM BACKEND EVENTS INTO DOMAIN EVENTS
         * ------------------------------------------------------
         */

        const domainEvents: DomainEvent[] =
            persistedEvents.map(event =>
                BackendToDomainEventTransformer(event)
            );


        /*
         * ------------------------------------------------------
         * 5. IDENTIFY BUSINESS CREATION EVENTS
         * ------------------------------------------------------
         */

        const businessEvents = domainEvents.filter(
            event =>
                event.type === BusinessEventTypes.BUSINESS_CREATED
        );

        if (businessEvents.length === 0) {
            // Business creation has not been persisted yet.
            return;
        }

        if (businessEvents.length !== 1) {
            throw new Error(
                `Business ${businessId} has multiple BUSINESS_CREATED events.`
            );
        }

        const businessEvent = businessEvents[0]!;


        /*
         * ------------------------------------------------------
         * 6. REDUCE BUSINESS PROJECTION
         * ------------------------------------------------------
         */

        const business =
            new BusinessReducer().reduce(
                null,
                businessEvent as DomainEvent<BusinessPayload>
            );

        if (!business) {
            throw new Error(
                `Business reducer returned an empty projection for ${businessId}.`
            );
        }

        if (business.id !== businessId) {
            throw new Error(
                `Business reducer returned an unexpected ID for ${businessId}.`
            );
        }


        /*
         * ------------------------------------------------------
         * 7. IDENTIFY THE INITIAL BRANCH
         * ------------------------------------------------------
         *
         * A business may have several branches.
         * Only a branch explicitly marked as default qualifies
         * as the initial onboarding branch.
         */

        const branchEvents = domainEvents.filter(
            event =>
                event.type === BusinessEventTypes.BRANCH_CREATED
        );

        const defaultBranches: Array<{
            event: DomainEvent;
            branch: Branch;
        }> = [];

        const branchReducer = new BranchReducer();

        for (const branchEvent of branchEvents) {

            const branch =
                branchReducer.reduce(
                    null,
                    branchEvent as DomainEvent<BranchPayload>
                );

            if (!branch) {
                throw new Error(
                    `Branch reducer returned an empty projection for event ${branchEvent.id}.`
                );
            }

            if (branch.businessId !== businessId) {
                throw new Error(
                    `Branch ${branch.id} belongs to an unexpected business.`
                );
            }

            if (branch.isDefault === true) {
                defaultBranches.push({
                    event: branchEvent,
                    branch,
                });
            }
        }


        /*
         * Initial branch has not arrived yet.
         *
         * This is not an error. The next event delivery will
         * trigger another onboarding check.
         */

        if (defaultBranches.length === 0) {
            return;
        }

        if (defaultBranches.length !== 1) {
            throw new Error(
                `Business ${businessId} has multiple default branches.`
            );
        }

        const {
            event: initialBranchEvent,
            branch: initialBranch,
        } = defaultBranches[0]!;


        /*
         * ------------------------------------------------------
         * 8. VALIDATE CREATOR IDENTITY
         * ------------------------------------------------------
         */

        const businessCreatorId =
            businessEvent.actor?.userId;

        const branchCreatorId =
            initialBranchEvent.actor?.userId;

        if (
            !businessCreatorId ||
            !branchCreatorId ||
            businessCreatorId !== branchCreatorId
        ) {
            throw new Error(
                `Business ${businessId} and its initial branch were not created by the same valid user.`
            );
        }


        /*
         * ------------------------------------------------------
         * 9. VALIDATE BUSINESS OWNERSHIP
         * ------------------------------------------------------
         */

        if (business.userId !== businessCreatorId) {
            throw new Error(
                `Business ${businessId} owner does not match its creation event actor.`
            );
        }

        if (initialBranch.businessId !== business.id) {
            throw new Error(
                `Initial branch ${initialBranch.id} does not belong to business ${business.id}.`
            );
        }

        if (initialBranch.isDefault !== true) {
            throw new Error(
                `Initial branch ${initialBranch.id} is not marked as the default branch.`
            );
        }


        /*
         * ------------------------------------------------------
         * 10. COMPLETE ATOMIC ONBOARDING
         * ------------------------------------------------------
         *
         * The repository transaction persists:
         *
         * - Business projection
         * - Initial branch projection
         * - User.businessId
         * - User.branchId = null
         * - User.onboardingCompleted = true
         *
         * The operation must remain safe under outbox retries.
         */

        await this.repository.completeInitialOnboarding({
            ownerUserId: businessCreatorId,
            business,
            initialBranch,
        });


        console.log(
            `[BusinessOnboardingConsumer] Onboarding completed: ${businessId}`
        );
    }
}
