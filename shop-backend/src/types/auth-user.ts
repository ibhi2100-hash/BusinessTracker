export interface AuthUser {
  id: string;
  email: string;
  businessId: string | null;
  branchId: string | null;   // active branch context
  role?: string 
  
}
