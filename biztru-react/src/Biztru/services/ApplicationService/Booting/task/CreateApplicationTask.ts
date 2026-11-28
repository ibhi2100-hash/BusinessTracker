import { Application } from "../../Application";
import { SQLiteBillingLocalGateway } from "../../API/billing/adapter";

import type {
    BillingBackendClient
} from "../../API/billing/billingplanApi";

import type {
    BootContext,
    BootTask
} from "../BootStage";

export class CreateApplicationTask implements BootTask {
    readonly id = "application.create";
    readonly title = "Building Application";
    readonly weight = 10;

    private readonly backendClient: BillingBackendClient;

    constructor(backendClient: BillingBackendClient) {
        this.backendClient = backendClient;
    }

    async execute(context: BootContext): Promise<void> {
        const client = context.infrastructure.client;
        const manager = context.runtime.businessManager;

        if (!client || !manager) {
            throw new Error(
                "Application bootstrap dependencies are missing."
            );
        }

        const billingLocal = new SQLiteBillingLocalGateway(
            manager
        );

        context.output.application = new Application(
            client,
            manager,
            billingLocal,
            this.backendClient
        );
    }
}