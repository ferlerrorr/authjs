declare module 'passport-apple' {
  import { Request } from 'express';

  class Strategy {
    readonly name: string;
    // Use a generic object for options so PassportStrategy mixin can extend it
    // without referencing a private interface
    constructor(options: Record<string, unknown>, verify: (...args: unknown[]) => void);
    authenticate(req: Request, options?: unknown): void;
  }

  export = Strategy;
}
