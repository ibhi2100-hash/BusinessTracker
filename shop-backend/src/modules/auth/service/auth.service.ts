import bcrypt from "bcryptjs";
import { AuthRepository } from "../repository/auth.repository.js";
import { LoginDto } from "../dto/login.dto.js";
import { RegisterDto } from "../dto/register.dto.js";
import { User } from "../entity/user.js";
import { SessionService } from "./session.service.js";
import { TokenService } from "./token.service.js"

type AuthResult = {
  user: User;
  accessToken: string;
  accessExpiresIn: number;
  refreshToken: string;
};

export class AuthService {
    constructor(
    private authRepo: AuthRepository,
    private tokenService: TokenService,
    private sessionService: SessionService
  ) {}
async registerBusinessOwner(dto: RegisterDto) {

  if (!dto.email) {
    throw new Error("Email is required");
  }

  if (!dto.password) {
    throw new Error("Password is required");
  }

  const existing =
    await this.authRepo.findByEmail(dto.email);

  if (existing) {
    throw new Error("Email already in use");
  }

  const hashedPassword =
    await bcrypt.hash(dto.password, 12);

  const user =
    await this.authRepo.createOwner({
      ...dto,
      password: hashedPassword,
    });

  const access =
    this.tokenService.generateAccessToken({
      userId: user.id,
      email: user.email,
      role: user.role,
    });

  const refresh =
    await this.sessionService.createSession(user);

  return {
    user,
    accessToken: access.token,
    accessExpiresIn: access.expiresIn,
    refreshToken: refresh.token,
    refreshExpiresIn: refresh.expiresIn,
  };
}

  async loginUser(
  dto: LoginDto,
  metadata?: {
    ipAddress?: string;
    userAgent?: string;
  }
): Promise<AuthResult> {

  if (!dto.email) {
    throw new Error("Invalid credentials");
  }

  const user =
    await this.authRepo.findByEmail(dto.email);

    console.log("This is the user that is trying to login: ", user)

  if (!user) {
    throw new Error("Invalid credentials");
  }

  if (!user.password) {
    throw new Error("User Password does not exists");
  }

  if (!dto.password) {
    throw new Error("Invalid credentials");
  }

  const valid =
    await bcrypt.compare(
      dto.password,
      user.password
    );

  if (!valid) {
    throw new Error("Incorrect Password, try again");
  }

  const access =
    this.tokenService.generateAccessToken({
      userId: user.id,
      email: user.email,
      role: user.role,
      ...(user.businessId && { businessId: user.businessId }),
      ...(user.branchId && { branchId: user.branchId }),
    });

  const refresh =
    await this.sessionService.createSession(
      user,
      metadata?.ipAddress,
      metadata?.userAgent
    );


  return {
    user,

    accessToken:
      access.token,

    accessExpiresIn:
      access.expiresIn,

    refreshToken: refresh.token
  };
}
  async getCurrentUser(userId: string) {
  const user = await this.authRepo.findById(userId);

  if (!user) {
    throw new Error("User not found");
  }

  const business = await this.authRepo.findBusiness(user.id);

  // onboarding case
  if (!user.businessId || !user.onboardingCompleted) {
    return {
      user,
      activeBranch: null,
      branches: [],
      business,
    };
  }

  const branches = await this.authRepo.getBusinessBranches(user.businessId);

  const activeBranch =
    branches.find((b) => b.id === user.branchId) || branches[0];

  return {
    user,
    activeBranch,
    branches,
    business,
  };
}

async refreshSession(refreshToken: string) {
  // Validate and rotate the refresh token.
  const session = await this.sessionService.refresh(
    refreshToken
  );

  // Reload authoritative database state.
  const context = await this.getCurrentUser(
    session.user.id
  );

  // Issue a token using the latest business context.
  const access = await this.issueAccessToken(
    session.user.id
  );

  return {
    user: context.user,
    business: context.business,
    activeBranch: context.activeBranch,
    branches: context.branches,

    accessToken: access.token,
    accessExpiresIn: access.expiresIn,

    refreshToken: session.refreshToken,
    refreshExpiresIn: session.refreshExpiresIn,
  };
}
async logout(
  refreshToken: string
) {
  await this.sessionService.revoke(
    refreshToken
  );
}

  async activateBusinessContext(userId: string) {
    const context = await this.getCurrentUser(userId);

    const { user, business, activeBranch } = context;

    if (!user.businessId || !business) {
      throw new Error(
        "Business registration is still processing."
      );
    }

    if (!activeBranch) {
      throw new Error(
        "Initial business branch is not yet available."
      );
    }

    if (activeBranch.businessId !== user.businessId) {
      throw new Error(
        "Invalid business branch context."
      );
    }

    const access = this.tokenService.generateBusinessAccessToken({
      userId: user.id,
      email: user.email,
      role: user.role,
      businessId: user.businessId,
      branchId: activeBranch.id,
    });

    return {
      accessToken: access.token,
      accessExpiresIn: access.expiresIn,
      user,
      business,
      activeBranch,
    };
  }

  private async issueAccessToken(userId: string) {
    const context = await this.getCurrentUser(userId);

    const { user, business, activeBranch } = context;

    if (!user.businessId || !business || !activeBranch) {
      return this.tokenService.generateAccessToken({
        userId: user.id,
        email: user.email,
        role: user.role,
      });
    }

    return this.tokenService.generateAccessToken({
      userId: user.id,
      email: user.email,
      role: user.role,
      businessId: user.businessId,
      branchId: activeBranch.id,
    });
  }
}
