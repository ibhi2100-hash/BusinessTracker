import {
    EventConsumer,
} from "@business/event-bus";

import {
    BusinessEventTypes,
    DomainEvent,
} from "@business/shared-types";

import {
    BusinessRepository,
} from "../repositories/BusinessRepository.js";

import {
    BusinessReducer,
} from "@business/projection-families";

export class BusinessConsumer
    implements EventConsumer<DomainEvent>
{
    readonly name = "businesses";

    constructor(
        private readonly repository: BusinessRepository
    ) {}

    async handle(
        events: readonly DomainEvent<any>[]
    ): Promise<void> {

        for (const event of events) {

            switch (event.type) {

                case BusinessEventTypes.BUSINESS_CREATED: {

                    const business =
                        new BusinessReducer().reduce(
                            null,
                            event
                        );

                    if (!business) {
                        throw new Error(
                            "Business reducer returned an empty projection."
                        );
                    }

                    await this.repository.upsert(business);

                    break;
                }

                case BusinessEventTypes.BUSINESS_ACTIVATION: {

                    const current =
                        await this.repository.findById(
                            event.businessId!
                        );

                    if (!current) {
                        throw new Error(
                            `Business ${event.businessId} does not exist.`
                        );
                    }

                    const updated =
                        new BusinessReducer().reduce(
                            current,
                            event
                        );

                    if (!updated) {
                        throw new Error(
                            "Business activation reducer returned an empty projection."
                        );
                    }

                    await this.repository.activateBusiness(updated);

                    break;
                }
            }
        }
    }
}