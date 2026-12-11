
import type {
  SubscriptionAccess,
  SubscriptionFeature,
  SubscriptionLimit,
  AuthorizationOperation,
} from "../contracts/SubscriptionAuthorization";

export class SubscriptionAuthorizationError
  extends Error {

  public readonly code:
    | "SUBSCRIPTION_UNVERIFIED"
    | "SUBSCRIPTION_EXPIRED"
    | "FEATURE_NOT_INCLUDED"
    | "RESOURCE_LIMIT_REACHED"
    | "MUTATION_NOT_ALLOWED"
    | "READ_NOT_ALLOWED";

  constructor(
    message: string,
    code:
      | "SUBSCRIPTION_UNVERIFIED"
      | "SUBSCRIPTION_EXPIRED"
      | "FEATURE_NOT_INCLUDED"
      | "RESOURCE_LIMIT_REACHED"
      | "MUTATION_NOT_ALLOWED"
      | "READ_NOT_ALLOWED"
  ) {
    super(message);
    this.code = code;
    this.name = "SubscriptionAuthorizationError";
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

    if (!access.isVerified) {
      throw new SubscriptionAuthorizationError(
        "Subscription authorization has not been verified.",
        "SUBSCRIPTION_UNVERIFIED"
      );
    }

    if (
      options?.feature &&
      !access.can(options.feature)
    ) {
      throw new SubscriptionAuthorizationError(
        `Feature ${options.feature} is not included in the current plan.`,
        "FEATURE_NOT_INCLUDED"
      );
    }

    if (
      operation === "READ" ||
      operation === "EXPORT"
    ) {
      if (!access.canRead) {
        throw new SubscriptionAuthorizationError(
          "Subscription does not permit reading this resource.",
          "READ_NOT_ALLOWED"
        );
      }

      return;
    }

    if (!access.canMutate) {
      throw new SubscriptionAuthorizationError(
        "Subscription does not permit mutations.",
        "MUTATION_NOT_ALLOWED"
      );
    }

    if (
      operation === "CREATE" &&
      options?.limit
    ) {
      if (!access.canCreate(options.limit)) {
        throw new SubscriptionAuthorizationError(
          `The ${options.limit} allowance has been exhausted.`,
          "RESOURCE_LIMIT_REACHED"
        );
      }
    }
  }
}
