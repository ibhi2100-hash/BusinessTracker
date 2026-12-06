
import {
  EventConsumer,
} from "@business/event-bus";

import {
    BusinessEventTypes,
    DomainEvent,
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
export class BusinessOnboardingConsumer
  implements EventConsumer<DomainEvent>
{
  readonly name = "business-onboarding";

  constructor(
    private readonly repository:
      BusinessOnboardingRepository
  ) {}

  async handle(
    events: readonly DomainEvent<any>[]
  ): Promise<void> {
    const businessEvents = events.filter(
      event =>
        event.type === BusinessEventTypes.BUSINESS_CREATED
    );

    const branchEvents = events.filter(
      event =>
        event.type === BusinessEventTypes.BRANCH_CREATED
    );

    // No onboarding work in this batch.
    if (
      businessEvents.length === 0 &&
      branchEvents.length === 0
    ) {
      return;
    }

    /*
     * The initial onboarding operation must contain exactly
     * one business creation and one initial branch creation.
     *
     * Do not silently commit a partial onboarding operation.
     */
    if (
      businessEvents.length !== 1 ||
      branchEvents.length !== 1
    ) {
      throw new Error(
        "Incomplete or ambiguous business onboarding batch. " +
        "Expected one BUSINESS_CREATED and one BRANCH_CREATED event."
      );
    }

    const businessEvent = businessEvents[0]!;
    const branchEvent = branchEvents[0]!;

    // Derive both projections through your existing reducers.
    const business =
      new BusinessReducer().reduce(
        null,
        businessEvent as DomainEvent<BusinessPayload>
      );

    const branch =
      new BranchReducer().reduce(
        null,
        branchEvent as DomainEvent<BranchPayload>
      );

    if (!business || !branch) {
      throw new Error(
        "Business onboarding reducers returned an empty projection."
      );
    }

    /*
     * The event actor is the identity that created the business.
     * Both events must originate from the same creator.
     */
    const businessCreatorId =
      businessEvent.actor?.userId;

    const branchCreatorId =
      branchEvent.actor?.userId;

    if (
      !businessCreatorId ||
      !branchCreatorId ||
      businessCreatorId !== branchCreatorId
    ) {
      throw new Error(
        "Business and initial branch events do not have the same valid creator."
      );
    }

    /*
     * This single repository operation must commit:
     * - Business projection
     * - Initial Branch projection
     * - User.businessId
     * - User.branchId
     * - User.onboardingCompleted
     *
     * All inside one Prisma transaction.
     */
    await this.repository.completeInitialOnboarding({
      ownerUserId: businessCreatorId,
      business,
      initialBranch: branch,
    });
  }
}
