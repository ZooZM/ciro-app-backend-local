jest.mock('@nestjs/mapped-types', () => ({
  PartialType: (Base: new () => object) => class extends Base {},
  OmitType: (Base: new () => object) => class extends Base {},
  PickType: (Base: new () => object) => class extends Base {},
}));

import {
  ExecutionContext,
  ForbiddenException,
  RequestMethod,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Types } from 'mongoose';
import { AdminKeyGuard } from '../../../common/guards/admin-key.guard';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { CarsController } from '../cars/cars.controller';
import { CarOwnershipsController } from '../car-ownerships/car-ownerships.controller';
import { OwnerDriversController } from '../owner-drivers/owner-drivers.controller';
import { DriverInvitationsController } from '../driver-invitations/driver-invitations.controller';
import { CiroFuelTransactionsController } from '../ciro-fuel-transactions/ciro-fuel-transactions.controller';
import { StationsController } from '../stations/stations.controller';
import { FuelPricesController } from '../fuel-prices/fuel-prices.controller';
import { Self, SelfGuard } from './self.guard';
import { createResourceGuard } from './resource-access.guard';
import { CarMemberGuard, CarOwnerGuard } from './resource-guards';

type Req = {
  user?: { userId: string };
  params?: Record<string, string>;
  body?: Record<string, unknown>;
};

function ctx(req: Req, handler: () => void = () => undefined) {
  return {
    switchToHttp: () => ({ getRequest: () => req }),
    getHandler: () => handler,
    getClass: () => Object,
  } as unknown as ExecutionContext;
}

const me = '507f1f77bcf86cd799439011';
const other = '507f1f77bcf86cd799439099';

describe('B-03 routes are guarded', () => {
  type Ctor = { prototype: object; name: string };
  const member = (c: Ctor, name: string) =>
    (c.prototype as Record<string, unknown>)[name] as () => void;
  const controllers: Ctor[] = [
    CarsController,
    CarOwnershipsController,
    OwnerDriversController,
    DriverInvitationsController,
    CiroFuelTransactionsController,
    StationsController,
    FuelPricesController,
  ];
  const handlers = controllers.flatMap((controller) =>
    Object.getOwnPropertyNames(controller.prototype)
      .filter((name) => name !== 'constructor')
      .map((name) => ({
        controller,
        name,
        fn: member(controller, name),
      }))
      .filter(({ fn }) => Reflect.getMetadata('path', fn) !== undefined),
  );

  const guardsOf = (controller: Ctor, fn: () => void): unknown[] => [
    ...((Reflect.getMetadata('__guards__', controller) as unknown[]) ?? []),
    ...((Reflect.getMetadata('__guards__', fn) as unknown[]) ?? []),
  ];

  it('finds the routes', () => {
    expect(handlers.length).toBeGreaterThan(30);
  });

  it.each(handlers.map((h) => [`${h.controller.name}.${h.name}`, h]))(
    '%s needs a JWT or the admin key',
    (_label, h) => {
      const guards = guardsOf(h.controller, h.fn);
      expect(
        guards.includes(JwtAuthGuard) || guards.includes(AdminKeyGuard),
      ).toBe(true);
    },
  );

  it('admin writes need x-admin-key', () => {
    const adminRoutes: [Ctor, string][] = [
      [CarsController, 'adminUpdate'],
      [StationsController, 'create'],
      [StationsController, 'update'],
      [StationsController, 'remove'],
      [FuelPricesController, 'updateFuelPrices'],
    ];
    for (const [controller, name] of adminRoutes) {
      const fn = member(controller, name);
      expect(guardsOf(controller, fn)).toContain(AdminKeyGuard);
      expect(Reflect.getMetadata('method', fn)).not.toBe(RequestMethod.GET);
    }
  });
});

describe('SelfGuard', () => {
  const guard = new SelfGuard(new Reflector());
  class Probe {
    @Self('param', 'ownerId')
    byParam() {}
    @Self('body', 'owner')
    byBody() {}
    open() {}
  }
  const probe = new Probe();

  it('allows the signed-in user in the path', () => {
    const req = { user: { userId: me }, params: { ownerId: me } };
    expect(guard.canActivate(ctx(req, probe.byParam))).toBe(true);
  });

  it('rejects another user id in the path with 403', () => {
    const req = { user: { userId: me }, params: { ownerId: other } };
    expect(() => guard.canActivate(ctx(req, probe.byParam))).toThrow(
      ForbiddenException,
    );
  });

  it('rejects another user id in the body with 403', () => {
    const req = { user: { userId: me }, body: { owner: other } };
    expect(() => guard.canActivate(ctx(req, probe.byBody))).toThrow(
      ForbiddenException,
    );
  });

  it('rejects a missing body id', () => {
    const req = { user: { userId: me }, body: {} };
    expect(() => guard.canActivate(ctx(req, probe.byBody))).toThrow(
      ForbiddenException,
    );
  });

  it('allows a route with no @Self', () => {
    const req = { user: { userId: me } };
    expect(guard.canActivate(ctx(req, probe.open))).toBe(true);
  });
});

describe('resource guards', () => {
  const carId = new Types.ObjectId();
  function build(
    Guard: ReturnType<typeof createResourceGuard>,
    record: unknown,
  ) {
    const service = { findById: jest.fn().mockResolvedValue(record) };
    const moduleRef = { get: jest.fn().mockReturnValue(service) };
    return { guard: new Guard(moduleRef as never), service };
  }
  const car = {
    owner: new Types.ObjectId(me),
    drivers: [new Types.ObjectId(other)],
  };
  const req = (userId: string): Req => ({
    user: { userId },
    params: { id: carId.toHexString() },
  });

  it('a car can be read by its owner', async () => {
    const { guard } = build(CarMemberGuard, car);
    await expect(guard.canActivate(ctx(req(me)))).resolves.toBe(true);
  });

  it('a car can be read by its drivers', async () => {
    const { guard } = build(CarMemberGuard, car);
    await expect(guard.canActivate(ctx(req(other)))).resolves.toBe(true);
  });

  it('a stranger gets 403', async () => {
    const { guard } = build(CarMemberGuard, car);
    await expect(
      guard.canActivate(ctx(req(new Types.ObjectId().toHexString()))),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('only the owner may change a car', async () => {
    const { guard } = build(CarOwnerGuard, car);
    await expect(guard.canActivate(ctx(req(me)))).resolves.toBe(true);
    await expect(guard.canActivate(ctx(req(other)))).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('a populated owner is matched by its _id', async () => {
    const { guard } = build(CarOwnerGuard, {
      owner: { _id: new Types.ObjectId(me) },
    });
    await expect(guard.canActivate(ctx(req(me)))).resolves.toBe(true);
  });

  it('no signed-in user is refused', async () => {
    const { guard } = build(CarMemberGuard, car);
    await expect(
      guard.canActivate(ctx({ params: { id: carId.toHexString() } })),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('a record nobody is named on is refused', async () => {
    const { guard } = build(CarMemberGuard, null);
    await expect(guard.canActivate(ctx(req(me)))).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });
});
