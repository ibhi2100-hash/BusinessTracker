import type {
  SubscriptionAccess,
  SubscriptionFeature,
  SubscriptionLimit,
  AuthorizationOperation,
} from "../contracts/SubscriptionAuthorization";

export type SubscriptionAuthorizationErrorCode =
  | "SUBSCRIPTION_UNVERIFIED"
  | "SUBSCRIPTION_EXPIRED"
  | "FEATURE_NOT_INCLUDED"
  | "RESOURCE_LIMIT_REACHED"
  | "MUTATION_NOT_ALLOWED"
  | "READ_NOT_ALLOWED"
  | "DEVICE_NOT_AUTHORIZED";

export class SubscriptionAuthorizationError
  extends Error {
  public readonly code: SubscriptionAuthorizationErrorCode;

  public readonly feature?: SubscriptionFeature;

  public readonly limit?: SubscriptionLimit;

  constructor(
    message: string,
    code: SubscriptionAuthorizationErrorCode,
    details?: {
      feature?: SubscriptionFeature;
      limit?: SubscriptionLimit;
    }
  ) {
    super(message);

    this.name = "SubscriptionAuthorizationError";

    this.code = code;

    this.feature = details?.feature;

    this.limit = details?.limit;
  }
}

export class SubscriptionCommandGuard {
  assert(
    access: SubscriptionAccess,
    operation: AuthorizationOperation,
    options?: {
      feature?: SubscriptionFeature;
      limit?: SubscriptionLimit;
    }
  ): void {
    /*
     * ======================================================
     * AUTHORIZATION SNAPSHOT
     * ======================================================
     */

    if (access.isLoading || !access.isVerified) {
      throw new SubscriptionAuthorizationError(
        "Subscription authorization has not been verified.",
        "SUBSCRIPTION_UNVERIFIED"
      );
    }

    /*
     * ======================================================
     * RESTRICTED ACCESS
     * ======================================================
     */

    if (
      access.accessMode === "RESTRICTED" ||
      !access.canRead
    ) {
      throw new SubscriptionAuthorizationError(
        "This device or business is not authorized to perform this operation.",
        "DEVICE_NOT_AUTHORIZED"
      );
    }

    /*
     * ======================================================
     * FEATURE AUTHORIZATION
     * ======================================================
     */

    if (
      options?.feature &&
      !access.can(options.feature)
    ) {
      throw new SubscriptionAuthorizationError(
        `The ${options.feature} feature is not included in the current plan.`,
        "FEATURE_NOT_INCLUDED",
        {
          feature: options.feature,
        }
      );
    }

    /*
     * ======================================================
     * READ / EXPORT
     * ======================================================
     */

    if (
      operation === "READ" ||
      operation === "EXPORT"
    ) {
      if (!access.canRead) {
        throw new SubscriptionAuthorizationError(
          "Your current access does not permit this operation.",
          "READ_NOT_ALLOWED"
        );
      }

      return;
    }

    /*
     * ======================================================
     * SYNC
     * ======================================================
     *
     * Sync is not treated as a new business mutation here.
     * Individual incoming commands still need authorization
     * before they change local business data.
     */

    if (operation === "SYNC") {
      if (!access.canRead) {
        throw new SubscriptionAuthorizationError(
          "Your current access does not permit synchronization.",
          "READ_NOT_ALLOWED"
        );
      }

      return;
    }

    /*
     * ======================================================
     * MUTATION AUTHORIZATION
     * ======================================================
     */

    if (!access.canMutate) {
      throw new SubscriptionAuthorizationError(
        "Your current access does not permit this operation.",
        "MUTATION_NOT_ALLOWED"
      );
    }

    /*
     * ======================================================
     * RESOURCE LIMIT
     * ======================================================
     */

    if (
      operation === "CREATE" &&
      options?.limit
    ) {
      if (!access.canCreate(options.limit)) {
        throw new SubscriptionAuthorizationError(
          `Your ${options.limit} allowance has been reached.`,
          "RESOURCE_LIMIT_REACHED",
          {
            limit: options.limit,
          }
        );
      }
    }
  }
}