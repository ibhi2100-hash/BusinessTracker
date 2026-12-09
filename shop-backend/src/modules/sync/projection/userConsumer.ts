
import {
    EventConsumer,
} from "@business/event-bus";

import {
    BusinessEventTypes,
    DomainEvent,
} from "@business/shared-types";

import {
    AuthRepository,
} from "../../auth/repository/auth.repository.js";

export class UserConsumer
    implements EventConsumer<DomainEvent> {

    readonly name = "users";

    constructor(
        private readonly repository: AuthRepository
    ) {}

    async handle(
        events: readonly DomainEvent<any>[]
    ): Promise<void> {

        for (const event of events) {

            switch (event.type) {

                /*
                 * Initial BUSINESS_CREATED is handled exclusively
                 * by BusinessOnboardingConsumer.
                 *
                 * Do not assign the owner here.
                 */

                case BusinessEventTypes.BUSINESS_CREATED:
                    break;

                /*
                 * Initial BRANCH_CREATED is handled exclusively
                 * by BusinessOnboardingConsumer.
                 *
                 * Do not automatically assign the creator
                 * to the initial branch.
                 */

                case BusinessEventTypes.BRANCH_CREATED:
                    break;

                /*
                 * Initial onboarding completion is handled
                 * by BusinessOnboardingConsumer.
                 */

                case BusinessEventTypes.BUSINESS_ACTIVATION:
                    break;

                default:
                    break;
            }
        }
    }
}
