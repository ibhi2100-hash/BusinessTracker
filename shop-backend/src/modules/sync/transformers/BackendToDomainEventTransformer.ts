
import type {
    BackendEvent,
    DomainEvent,
} from "@business/shared-types";

export function BackendToDomainEventTransformer(
    event: BackendEvent
): DomainEvent {

    const logicClock = Number(event.logicClock);

    if (!Number.isSafeInteger(logicClock) || logicClock < 0) {
        throw new Error(
            `Invalid logicClock for event ${event.id}.`
        );
    }

    const createdAt =
        event.createdAt instanceof Date
            ? event.createdAt.getTime()
            : new Date(event.createdAt).getTime();

    if (!Number.isFinite(createdAt)) {
        throw new Error(
            `Invalid createdAt for event ${event.id}.`
        );
    }

    if (!event.userId || !event.deviceId) {
        throw new Error(
            `Event ${event.id} has incomplete actor information.`
        );
    }

    if (event.causationId === null) {
        throw new Error(
            `Event ${event.id} has no causation ID.`
        );
    }

    if (event.correlationId === null) {
        throw new Error(
            `Event ${event.id} has no correlation ID.`
        );
    }

    if (event.checksum === null) {
        throw new Error(
            `Event ${event.id} has no checksum.`
        );
    }

    return {
        id: event.id,

        businessId: event.businessId,
        branchId: event.branchId,

        aggregateId: event.aggregateId,
        aggregateType: event.aggregateType,

        expectedAggregateVersion: event.aggregateVersion,

        type: event.type,

        payload: event.payload,

        mode: event.mode,

        actor: {
            userId: event.userId,
            deviceId: event.deviceId,
        },

        causationId: event.causationId,
        correlationId: event.correlationId,
        logicClock,

        checksum: event.checksum,

        createdAt,
    } satisfies DomainEvent;
}
