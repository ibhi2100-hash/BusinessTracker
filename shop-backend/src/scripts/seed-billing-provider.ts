
import { prisma } from "../infrastructure/postgresql/prismaClient.js";
import { BillingProvider } from "../infrastructure/postgresql/prisma/generated/enums.js";

async function seedPaystackProvider() {
  const secretKey = process.env.PAYSTACK_SECRET_KEY;

  if (!secretKey) {
    throw new Error("PAYSTACK_SECRET_KEY is not configured");
  }

  const environment =
    process.env.PAYSTACK_ENVIRONMENT === "TEST" ? "TEST" : "LIVE";

  const account = await prisma.billingProviderAccount.upsert({
    where: {
      provider_name_environment: {
        provider: BillingProvider.PAYSTACK,
        name: "BizTru Paystack",
        environment,
      },
    },
    update: {
      isActive: true,
      credentialsRef: "PAYSTACK_SECRET_KEY",
    },
    create: {
      id: "biztru-paystack-primary",
      provider: BillingProvider.PAYSTACK,
      name: "BizTru Paystack",
      environment,
      isActive: true,
      credentialsRef: "PAYSTACK_SECRET_KEY",
    },
  });
}

seedPaystackProvider()
  .catch((error) => {
    console.error("Failed to seed Paystack provider:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
