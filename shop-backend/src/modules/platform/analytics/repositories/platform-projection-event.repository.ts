
import { Prisma } from "../../../../infrastructure/postgresql/prisma/generated/client.js";
import { prisma } from "../../../../infrastructure/postgresql/prismaClient.js";

type DbClient = Prisma.TransactionClient;

export class PlatformProjectionEventRepository {
  /**
   * Fetch tenant events after the supplied global event position.
   *
   * Uses globalPosition for deterministic sequential processing.
   */
  async getTenantEvents(afterPosition: bigint, take = 100) {
    return prisma.event.findMany({
      where: {
        globalPosition: {
          gt: afterPosition,
        },
      },
      orderBy: {
        globalPosition: "asc",
      },
      take,
      select: {
        id: true,
        businessId: true,
        globalPosition: true,
        type: true,
        payload: true,
        createdAt: true,
      },
    });
  }

  /**
   * Fetch billing events using a compound cursor:
   * occurredAt + id.
   *
   * The ID acts as a deterministic tie-breaker when
   * multiple events have the same occurredAt timestamp.
   */
  async getBillingEvents(
    after: { occurredAt: Date; id: string } | null,
    take = 100,
  ) {
    return prisma.billingEvent.findMany({
      ...(after
        ? {
            where: {
              OR: [
                {
                  occurredAt: {
                    gt: after.occurredAt,
                  },
                },
                {
                  occurredAt: after.occurredAt,
                  id: {
                    gt: after.id,
                  },
                },
              ],
            },
          }
        : {}),
      orderBy: [
        { occurredAt: "asc" },
        { id: "asc" },
      ],
      take,
      select: {
        id: true,
        businessId: true,
        eventType: true,
        payload: true,
        occurredAt: true,
      },
    });
  }

  /**
   * Retrieve the checkpoint for a projection consumer.
   */
  async getCheckpoint(consumerName: string) {
    return prisma.platformProjectionCheckpoint.findUnique({
      where: {
        consumerName,
      },
    });
  }

  /**
   * Check whether an event has already been processed.
   */
  async isProcessed(
    consumerName: string,
    eventId: string,
    tx: DbClient,
  ) {
    const record = await tx.platformProcessedEvent.findUnique({
      where: {
        consumerName_eventId: {
          consumerName,
          eventId,
        },
      },
      select: {
        id: true,
      },
    });

    return Boolean(record);
  }

  /**
   * Mark an event as processed.
   */
  async markProcessed(
    consumerName: string,
    eventId: string,
    tx: DbClient,
  ) {
    return tx.platformProcessedEvent.create({
      data: {
        consumerName,
        eventId,
      },
    });
  }

  /**
   * Advance the tenant projection checkpoint.
   *
   * Tenant events use globalPosition as their checkpoint.
   */
  async advanceTenantCheckpoint(
    consumerName: string,
    position: bigint,
    eventId: string,
    tx: DbClient,
  ) {
    return tx.platformProjectionCheckpoint.upsert({
      where: {
        consumerName,
      },
      create: {
        consumerName,
        lastProcessedPosition: position,
        lastProcessedEventId: eventId,
        lastProcessedAt: new Date(),
      },
      update: {
        lastProcessedPosition: position,
        lastProcessedEventId: eventId,
        lastProcessedAt: new Date(),
      },
    });
  }

  /**
   * Advance the billing projection checkpoint.
   *
   * The billing cursor is represented by:
   * - lastProcessedAt: occurredAt
   * - lastProcessedEventId: event ID
   *
   * This matches the existing Prisma schema without
   * requiring an additional JSON cursor field.
   */
  async advanceBillingCheckpoint(
    consumerName: string,
    occurredAt: Date,
    eventId: string,
    tx: DbClient,
  ) {
    return tx.platformProjectionCheckpoint.upsert({
      where: {
        consumerName,
      },
      create: {
        consumerName,
        lastProcessedEventId: eventId,
        lastProcessedAt: occurredAt,
      },
      update: {
        lastProcessedEventId: eventId,
        lastProcessedAt: occurredAt,
      },
    });
  }
}
