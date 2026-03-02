# Architecture Rules: API-Only, Entity-Centric Architecture (NestJS + Prisma)

## Project Context

This is a NestJS backend API designed to serve JSON responses only. It follows an entity-centric architecture where business logic lives inside plain entity classes.

This backend:

- Serves frontend applications
- Exposes REST-style JSON endpoints
- Contains no server-rendered views
- Enforces strict architectural boundaries
- Uses Prisma ORM with MySQL

---

## Critical: API-Only Architecture

All endpoints MUST return JSON. No other response format is permitted under any circumstance.

**Rules:**

- All endpoints MUST return JSON
- No HTML responses
- No server-rendered templates
- No plain-text responses
- OAuth callback routes are the sole exception -- they may redirect to the frontend URL to deliver tokens
- A global exception filter must intercept all unhandled exceptions and return JSON

---

## API Versioning

URL-based versioning is strictly forbidden. The API exposes a single, unversioned entrypoint.

**Rules:**

- API versioning in URLs is forbidden
- Do NOT use `/v1`, `/v2`, or similar prefixes
- Do NOT use `/api/v1`
- Use a single `/api` entrypoint only
- Routes must not embed version information

---

## Documentation Style (Mandatory)

All documentation must be written in plain ASCII. No visual decoration is permitted.

**Rules:**

- Do not use emojis or icon glyphs in any documentation or rules files
- Applies to all `*.md` and `.rules` files
- Do not use non-ASCII arrow glyphs
- Use plain ASCII alternatives instead
- Use `->` for right arrows
- Use `<-` for left arrows

---

## Standard JSON Response Format

All responses must conform to one of the following two structures.

A global response interceptor must wrap all successful responses automatically.

**Success**

```json
{
  "success": true,
  "message": "Operation successful",
  "data": {}
}
```

**Error**

```json
{
  "success": false,
  "message": "Error description",
  "errors": {
    "field": ["Error message"]
  }
}
```

---

## HTTP Status Codes

Every response must use the appropriate status code from this list:

| Code | Meaning          |
| ---- | ---------------- |
| 200  | OK               |
| 201  | Created          |
| 400  | Bad Request      |
| 401  | Unauthorized     |
| 403  | Forbidden        |
| 404  | Not Found        |
| 422  | Validation Error |
| 500  | Server Error     |

---

## Type Safety (Mandatory)

Strict TypeScript is required in every file. Implicit or ambiguous types are architectural defects.

**Rules:**

- `tsconfig` must have `strict: true`
- All parameters must be typed
- All return values must be typed
- Nullable values must be explicit
- Implicit typing is forbidden
- `any` is forbidden
- Use `unknown` instead of `any` where a type cannot be determined
- `readonly` must be used on properties that do not change after construction
- All entity properties must be explicitly typed

**TypeScript configuration requirements:**

```json
{
  "strict": true,
  "noImplicitAny": true,
  "strictNullChecks": true,
  "strictPropertyInitialization": true
}
```

---

## Business Logic Location: Single Source of Truth

Business logic belongs in entities. Controllers are entry points only.

**Rules:**

- Business logic MUST live in entity static methods
- Controllers must remain thin
- Service classes are forbidden
- Logic must not be duplicated

**Allowed in entities:**

- Calculations
- State transitions
- Aggregations
- Validations (domain-level, not input validation)
- Relationship logic
- Transaction boundaries (`prisma.$transaction()`)
- Factory methods (static create methods)
- Domain invariant enforcement

**Forbidden:**

- Service classes (`@Injectable()` services with business logic)
- Business logic in controllers
- Logic spread across layers
- Helper classes embedding domain rules

---

## Transaction Management

Transaction scope must be confined to entity static methods. Transactions must never leak into controllers or middleware.

**Rules:**

- Transactions must be managed within entity static methods using `prisma.$transaction()`
- Transactions must be scoped to business operations
- Nested or scattered transaction logic is forbidden
- Controllers must never open or manage transactions directly
- `PrismaService` must be passed as a parameter to entity static methods

**Allowed:**

- `prisma.$transaction(async (tx) => { ... })` inside entity static methods only

**Forbidden:**

- Transactions opened inside controllers
- Transactions passed as open handles between layers

---

## Controllers

Controllers are thin orchestrators. They receive input, delegate to entity static methods, and return responses.

**Controllers MAY:**

- Validate input via DTOs with `class-validator`
- Authorize requests via guards
- Call entity static methods, passing `PrismaService` as an argument
- Return structured JSON responses
- Inject `PrismaService` directly via constructor

**Controllers MUST NOT:**

- Contain business rules
- Perform calculations
- Manage state
- Handle transactions directly
- Implement domain logic
- Call Prisma directly for any purpose other than passing it to an entity method
- Contain conditional logic beyond authorization and input validation

---

## Validation

Input validation is the controller's responsibility via DTOs. All validation errors must follow the standard error response format and return 422.

**Rules:**

- All DTOs must use `class-validator` decorators
- `ValidationPipe` must be applied globally with the following configuration:
  - `whitelist: true`
  - `forbidNonWhitelisted: true`
  - `transform: true`
  - `exceptionFactory` must map errors to `422 UnprocessableEntityException`
- Validation errors MUST return 422
- Validation responses MUST follow the standard JSON error structure
- Error messages must be human-readable
- Validation must not contain business logic
- DTOs are responsible for input validation, not entities or controllers

**Example DTO pattern:**

```ts
import { IsString, IsNotEmpty } from 'class-validator';

export class CreateUserDto {
  @IsString()
  @IsNotEmpty({ message: 'Name is required' })
  readonly name: string;
}
```

**Example `ValidationPipe` configuration in `main.ts`:**

```ts
app.useGlobalPipes(
  new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    exceptionFactory: (errors) => {
      const messages: Record<string, string[]> = {};
      for (const error of errors) {
        messages[error.property] = Object.values(error.constraints ?? {});
      }
      return new UnprocessableEntityException({
        success: false,
        message: 'Validation error',
        errors: messages,
      });
    },
  }),
);
```

---

## Database Access

All database interaction must go through Prisma. Raw SQL is forbidden.

**Rules:**

- Use Prisma exclusively
- Raw SQL via `$queryRaw` or `$executeRaw` is forbidden
- All Prisma calls must originate from within entity static methods
- `PrismaService` is passed as a parameter into entity static methods -- it must not be called directly in controllers
- `prisma.$transaction()` may only be called from within entity static methods

**Allowed:**

- `prisma.<model>.findMany()`, `findUnique()`, `create()`, `update()`, `delete()`, etc. inside entity static methods
- `prisma.$transaction()` called from within entity static methods

**Forbidden:**

- Raw SQL (`$queryRaw`, `$executeRaw`)
- Prisma calls inside controllers
- Business logic outside entity classes

---

## Entity Pattern

Entities are plain TypeScript classes with static methods. They do not extend any base class.

**Rules:**

- Entities are plain classes -- no base class extension
- Entities accept `PrismaService` as a parameter to their static methods (never stored as a property)
- Entities expose static methods for all business operations
- Entities define typed interfaces for their input and return shapes
- Entities must not import controller or DTO types

**Example entity pattern:**

```ts
import { ConflictException } from '@nestjs/common';
import type { PrismaService } from '../../../database/prisma.service.js';

export interface UserDetail {
  readonly id: bigint;
  readonly name: string;
  readonly email: string;
}

export class User {
  static async register(
    name: string,
    email: string,
    prisma: PrismaService,
  ): Promise<UserDetail> {
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) throw new ConflictException('Email already in use');

    return prisma.$transaction(async (tx) => {
      const saved = await tx.user.create({ data: { name, email } });
      return { id: saved.id, name: saved.name, email: saved.email };
    });
  }

  static async deactivate(id: bigint, prisma: PrismaService): Promise<void> {
    await prisma.user.update({ where: { id }, data: { isActive: false } });
  }
}
```

---

## Prisma Setup

The global `PrismaModule` and `PrismaService` live in `src/database/`.

**Rules:**

- `PrismaService` extends `PrismaClient` and implements `OnModuleInit`
- `PrismaModule` is decorated with `@Global()` and exports `PrismaService`
- `PrismaModule` is imported once in `AppModule`
- No other module needs to import `PrismaModule` -- it is global

**`PrismaService` pattern:**

```ts
import { Injectable, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit {
  async onModuleInit(): Promise<void> {
    await this.$connect();
  }
}
```

---

## Schema and Migrations

The Prisma schema is the single source of truth for the database.

**Rules:**

- All models are defined in `prisma/schema.prisma`
- Schema changes are applied with `prisma migrate dev` (development) or `prisma migrate deploy` (production)
- Migrations are generated by Prisma -- do not hand-edit generated migration SQL
- The schema file is the authoritative definition; never modify migration files directly

---

## Seeds

Seeds must reflect real data relationships and respect the order of entity dependencies.

**Rules:**

- Seeds live in `prisma/seed.ts`
- Seeds MUST follow existing model relationships
- Seeds MUST respect foreign keys and relationship constraints
- Seeds MUST seed parent records before dependent records
- Seeds MUST use Prisma client calls only
- Seeds MUST NOT contain business logic

---

## Error Handling

All errors must be returned as JSON. No exception may produce an HTML page or redirect. A global exception filter must catch all exceptions and format them using the standard error response.

**Rules:**

- All errors must return JSON
- No HTML error pages
- No redirect-based error handling
- Errors must follow standard response format
- Global exception filter is mandatory
- `HttpException` subclasses must be used for all thrown exceptions

**Example exception filter:**

```ts
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    const message =
      exception instanceof HttpException
        ? exception.message
        : 'Internal server error';

    response.status(status).json({
      success: false,
      message,
      errors: {},
    });
  }
}
```

---

## Security

### CORS

**Rules:**

- Credentials must be explicitly allowed when required
- Preflight requests must succeed
- CORS must be configured before authentication guards
- CORS configuration must be explicit -- do not use wildcard origin in production

### Authorization (RBAC)

Access control is enforced at the route level using NestJS guards.

**Rules:**

- Permissions use dot-notation: `module.action`
- Authorization enforced via guards applied to controller routes or globally
- Super-admin roles may bypass checks
- Authorization failures must return 403
- Guards must not contain business logic
- Role metadata must be declared using custom decorators

**Example pattern:**

```ts
@UseGuards(JwtAuthGuard, RolesGuard)
@RequirePermission('users.delete')
@Delete(':id')
async remove(@Param('id') id: string): Promise<ApiResponse> { ... }
```

---

## Health Check

A health check endpoint must exist at `GET /health` and return the following response:

```json
{
  "status": "ok"
}
```

---

## Project Structure (Fixed)

The directory structure below is fixed. No additions or reorganization are permitted without architectural review.

```
prisma/
+-- schema.prisma                         <- single source of truth for DB schema
+-- seed.ts                               <- seeds using Prisma client
+-- tsconfig.json                         <- CommonJS tsconfig for seed runner
src/
+-- modules/                              <- one folder per feature
|   +-- {feature}/
|   |   +-- {feature}.controller.ts      <- thin, delegates to entity static methods
|   |   +-- {feature}.module.ts          <- registers controller
|   |   +-- entities/
|   |   |   +-- {entity}.entity.ts       <- business logic lives here (static methods)
|   |   +-- dto/
|   |   |   +-- create-{entity}.dto.ts   <- input validation via class-validator
|   |   |   +-- update-{entity}.dto.ts
+-- common/
|   +-- filters/
|   |   +-- all-exceptions.filter.ts     <- catches all errors, returns JSON
|   +-- interceptors/
|   |   +-- response.interceptor.ts      <- wraps all responses in standard shape
|   +-- decorators/                      <- custom param and metadata decorators
|   +-- guards/                          <- auth and RBAC guards
+-- database/
|   +-- prisma.service.ts                <- PrismaService (extends PrismaClient)
|   +-- prisma.module.ts                 <- global PrismaModule
+-- app.module.ts                        <- root module, imports feature modules
+-- main.ts                              <- bootstrap: global prefix, pipes, filter, interceptor
```

This structure is frozen. Changes require architectural review.

---

## Global Prohibitions

The following are unconditionally forbidden throughout the entire backend:

- No API versioning in URLs
- No service classes (`@Injectable()` classes containing business logic)
- No raw SQL (`$queryRaw`, `$executeRaw`)
- No direct Prisma calls in controllers
- No HTML responses
- No business logic outside entity static methods
- No duplicated logic
- No `any` types
- No implicit typing

---

## Final Statement

This backend architecture is intentionally strict.

It prioritizes:

- Clarity
- Predictability
- Type safety
- Long-term maintainability

Violations are architectural defects, not shortcuts.
