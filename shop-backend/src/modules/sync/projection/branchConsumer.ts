import {
    EventConsumer,
} from "@business/event-bus";

import {
    BusinessEventTypes,
    DomainEvent,
} from "@business/shared-types";

import {
    BranchReducer,
} from "@business/projection-families";

import {
    BranchRepository,
} from "../repositories/BranchRepository.js";

export class BranchConsumer
    implements EventConsumer<DomainEvent>
{
    readonly name = "branches";

    constructor(
        private readonly repository: BranchRepository
    ) {}

    async handle(
        events: readonly DomainEvent<any>[]
    ): Promise<void> {

        for (const event of events) {

            if (
                event.type !== BusinessEventTypes.BRANCH_CREATED
            ) {
                continue;
            }

            const branch =
                new BranchReducer().reduce(
                    null,
                    event
                );

            if (!branch) {
                throw new Error(
                    "Branch reducer returned an empty projection."
                );
            }

            await this.repository.upsert(branch);
        }
    }
}