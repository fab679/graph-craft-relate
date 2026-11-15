/**
 * Local account contract. Each craft's shell injects the implementation
 * (system DB + session); core renders AuthPage against this alone.
 */
export interface AuthUser {
  name: string;
}

export interface AuthApi {
  /** Sync cache (null until boot/login completes). */
  whoami(): AuthUser | null;
  createAccount(name: string, password: string): Promise<AuthUser>;
  login(name: string, password: string): Promise<AuthUser>;
  logout(): Promise<void>;
}
