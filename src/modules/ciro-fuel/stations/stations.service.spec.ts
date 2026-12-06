import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { StationsService } from './stations.service';
import { StationsRepository } from './stations.repository';

describe('StationsService', () => {
  let service: StationsService;
  let repository: { findWithin: jest.Mock };

  // 1 degree of latitude is about 111 km, so 0.0003 deg is about 33 m.
  const here = { lng: 46.6753, lat: 24.7136 };
  const station = (id: string, dLat: number, isActive: boolean) => ({
    _id: id,
    isActive,
    location: { type: 'Point', coordinates: [here.lng, here.lat + dLat] },
  });

  const codeOf = async (p: Promise<unknown>) => {
    try {
      await p;
    } catch (e) {
      return (e as { getResponse: () => { error?: string } }).getResponse()
        .error;
    }
  };

  beforeEach(async () => {
    delete process.env.CIRO_FUEL_STATION_RADIUS_M;
    repository = { findWithin: jest.fn() };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        StationsService,
        { provide: StationsRepository, useValue: repository },
      ],
    }).compile();
    service = module.get<StationsService>(StationsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('picks the nearest active station, even when an inactive one is nearer (B-10)', async () => {
    repository.findWithin.mockResolvedValue([
      station('inactive-near', 0.00005, false),
      station('active-far', 0.0003, true),
      station('active-nearer', 0.0001, true),
    ]);
    const found = await service.findNearbyStation(here.lng, here.lat);
    expect(found._id).toBe('active-nearer');
  });

  it('uses a 75 m radius by default and CIRO_FUEL_STATION_RADIUS_M when set', async () => {
    repository.findWithin.mockResolvedValue([]);
    await codeOf(service.findNearbyStation(here.lng, here.lat));
    const radiusRad = repository.findWithin.mock.calls[0][2] as number;
    expect(radiusRad * 6378100).toBeCloseTo(75, 3);

    process.env.CIRO_FUEL_STATION_RADIUS_M = '120';
    await codeOf(service.findNearbyStation(here.lng, here.lat));
    expect(
      (repository.findWithin.mock.calls[1][2] as number) * 6378100,
    ).toBeCloseTo(120, 3);
  });

  it('ignores stations the radius query returns beyond the radius', async () => {
    repository.findWithin.mockResolvedValue([station('far', 0.001, true)]);
    await expect(
      service.findNearbyStation(here.lng, here.lat),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('none within the radius is 404 FUEL_NO_STATION_NEARBY', async () => {
    repository.findWithin.mockResolvedValue([]);
    const p = service.findNearbyStation(here.lng, here.lat);
    await expect(p).rejects.toBeInstanceOf(NotFoundException);
    expect(await codeOf(service.findNearbyStation(here.lng, here.lat))).toBe(
      'FUEL_NO_STATION_NEARBY',
    );
  });

  it('only inactive stations within the radius is 409 FUEL_STATION_INACTIVE', async () => {
    repository.findWithin.mockResolvedValue([station('i', 0.0001, false)]);
    await expect(
      service.findNearbyStation(here.lng, here.lat),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(await codeOf(service.findNearbyStation(here.lng, here.lat))).toBe(
      'FUEL_STATION_INACTIVE',
    );
  });
});
