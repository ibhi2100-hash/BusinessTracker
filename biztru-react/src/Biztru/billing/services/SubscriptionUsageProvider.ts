import type {
  SubscriptionUsageProvider,
  SubscriptionLimit,
} from "../contracts/SubscriptionAuthorization";

export interface SubscriptionUsageReader {
  countStaff(
    businessId: string
  ): Promise<number>;

  countBranches(
    businessId: string
  ): Promise<number>;

  countProducts(
    businessId: string
  ): Promise<number>;

  countDevices(
    businessId: string
  ): Promise<number>;
}

export class SQLiteSubscriptionUsageProvider
  implements SubscriptionUsageProvider {
  private readonly reader: SubscriptionUsageReader;

  constructor(reader: SubscriptionUsageReader) {
    this.reader = reader;
  }

  async getUsage(
    businessId: string,
    _branchId: string
  ): Promise<Record<SubscriptionLimit, number>> {
    const [
      staff,
      branches,
      products,
      devices,
    ] = await Promise.all([
      this.reader.countStaff(businessId),
      this.reader.countBranches(businessId),
      this.reader.countProducts(businessId),
      this.reader.countDevices(businessId),
    ]);

    return {
      max_staff: Math.max(0, staff),
      max_branches: Math.max(0, branches),
      max_products: Math.max(0, products),
      max_devices: Math.max(0, devices),
    };
  }
}