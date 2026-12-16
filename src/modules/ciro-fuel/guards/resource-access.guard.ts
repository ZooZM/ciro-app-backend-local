import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  Type,
} from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { toIdString } from '../mapper.utils';

interface ResourceGuardOptions {
  /** The service that loads the record (resolved lazily, in any module). */
  service: Type<unknown>;
  /** Method on the service taking the id and returning the record. */
  method: string;
  /** Route param carrying the record id. */
  param?: string;
  /** Record fields that name a user allowed to use the record. */
  fields: string[];
}

/**
 * B-03: builds a guard that loads a record and allows the request only when the
 * signed-in user is named in one of its [fields] (an id, a populated user, or
 * a list of either). A missing record is left to the controller (404).
 */
export function createResourceGuard(options: ResourceGuardOptions) {
  @Injectable()
  class ResourceGuard implements CanActivate {
    constructor(readonly moduleRef: ModuleRef) {}

    async canActivate(context: ExecutionContext): Promise<boolean> {
      const request = context.switchToHttp().getRequest<{
        user?: { userId?: string };
        params?: Record<string, string>;
      }>();
      const actor = request.user?.userId;
      if (!actor) throw new ForbiddenException('Not allowed for this user');
      const id = request.params?.[options.param ?? 'id'];
      if (!id) return true;
      const service = this.moduleRef.get(options.service, {
        strict: false,
      }) as Record<string, (id: string) => Promise<Record<string, unknown>>>;
      const record = await service[options.method](id);
      const allowed = options.fields.some((field) => {
        const value = record?.[field];
        const values = Array.isArray(value) ? value : [value];
        return values.some(
          (v) => v != null && toIdString(v as never) === actor,
        );
      });
      if (!allowed) throw new ForbiddenException('Not allowed for this user');
      return true;
    }
  }
  return ResourceGuard;
}
