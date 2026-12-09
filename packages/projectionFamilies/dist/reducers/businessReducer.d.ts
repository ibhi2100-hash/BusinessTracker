import { Business, DomainEvent } from "@business/shared-types";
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
export declare class BusinessReducer implements ProjectionReducer<Business, DomainEvent<BusinessPayload>> {
    reduce(state: Business | null, event: DomainEvent<BusinessPayload>): Business;
    private created;
    private activate;
}
