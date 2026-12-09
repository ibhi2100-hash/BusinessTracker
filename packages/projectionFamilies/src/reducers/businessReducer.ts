import { Business, BusinessEventTypes, DomainEvent } from "@business/shared-types";
import { ProjectionReducer } from "../contracts/ProjectionReducer.js";
export interface BusinessPayload {
  id: string;

  name: string;
  legalName?: string | null;

  businessType?: string | null;
  industry?: string | null;
  legalStructure?: string | null;

  countryCode: string;
  countryName: string;

  currencyCode: string;
  currencyName: string;
  currencySymbol: string;

  timezone: string;

  address?: string | null;

  email?: string | null;
  phone?: string | null;
  website?: string | null;

  registrationNumber?: string | null;
  taxId?: string | null;
}

export class BusinessReducer 
implements ProjectionReducer<Business, DomainEvent<BusinessPayload>>{

  reduce(state: Business | null, event: DomainEvent<BusinessPayload>): Business {
    switch (event.type) {

            case BusinessEventTypes.BUSINESS_CREATED:

                return this.created(event);

            case BusinessEventTypes.BUSINESS_ACTIVATION:

                return this.activate(
                    state,
                    event
                );

            default:

                return state!;

        }

  }

  private created(
    event: DomainEvent<BusinessPayload>
): Business {

    return {

        id:
            event.aggregateId,

        name:
            event.payload.name,

        address:
            event.payload.address ?? null,

        userId:
            event.actor.userId,

        status:
            "ONBOARDING",

        isOnboarding:
            true,

        onboardingCompleted:
            false,

        createdAt:
            event.createdAt,

        activatedAt: 
            event.createdAt,

    };

}

private activate(

    current: Business | null,

    event: DomainEvent

): Business {

    if (!current) {

        console.log("This is the current businessState: ", current)

        throw new Error(

            "Business projection not found."

        );

    }

    return {

        ...current,

        activatedAt:
            event.createdAt,

        status:
            "ACTIVE",

        isOnboarding:
            false,

        onboardingCompleted:
            true

    };

  }
}