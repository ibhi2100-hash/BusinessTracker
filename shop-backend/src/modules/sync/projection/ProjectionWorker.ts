import { ProjectionEventBus } from "../../../buses/ProjectionEventBus.js";
import { RepositoryRegistry } from "../repositories/RepositoryRegistry.js";
import { BackendToDomainEventTransformer } from "../../../lib/BackendEventTransformer.js";

export class ProjectionWorker {

    private readonly MAX_ATTEMPTS = 5;

    constructor(
        private readonly repositories: RepositoryRegistry,
        private readonly projectionBus: ProjectionEventBus
    ) {}

    async processPending(): Promise<void> {

        const pending =
            await this.repositories.outbox.getPending(100);

        console.log(
            "Pending events:",
            pending.length
        );

        for (const item of pending) {

            try {

                const event =
                    await this.repositories.events.getById(
                        item.eventId
                    );

                if (!event) {
                    throw new Error(
                        `Event ${item.eventId} does not exist`
                    );
                }

                const domainEvent =
                    BackendToDomainEventTransformer(event);

                await this.projectionBus.publish(domainEvent);

                await this.repositories.outbox.markProcessed(
                    item.eventId
                );

                console.log(
                    `Projection succeeded: ${item.eventId}`
                );

            } catch (error) {

                const message =
                    error instanceof Error
                        ? error.message
                        : String(error);

                console.error(
                    `Projection failed: ${item.eventId}`,
                    message
                );

                await this.repositories.outbox.markFailed(
                    item.eventId,
                    message,
                    this.MAX_ATTEMPTS
                );
            }
        }
    }
}