import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  Station,
  StationDocument,
  StationLean,
} from './schemas/station.schema';
import { Model, Types } from 'mongoose';
import { BaseRepository } from '../../../common/repositories/base.repository';
import { CursorQuery, Page, paginate } from '../common/pagination';

export type StationUpdate = Partial<
  Pick<Station, 'name' | 'address' | 'isActive' | 'location' | 'fuelTypes'>
>;

// Writes (create, update, deactivate) are called only through StationsService,
// which invalidates the stations cache after each one.
@Injectable()
export class StationsRepository extends BaseRepository<StationDocument> {
  constructor(
    @InjectModel(Station.name)
    private readonly stationsModel: Model<StationDocument>,
  ) {
    super(stationsModel);
  }

  /** The nearest active station within `maxDistanceMeters`, or null. */
  findNearestActive(
    lng: number,
    lat: number,
    maxDistanceMeters: number,
  ): Promise<StationLean | null> {
    return this.stationsModel
      .findOne({
        isActive: true,
        // $nearSphere sorts by distance, so the closest station wins.
        location: {
          $nearSphere: {
            $geometry: { type: 'Point', coordinates: [lng, lat] },
            $maxDistance: maxDistanceMeters,
          },
        },
      })
      .lean<StationLean>()
      .exec();
  }

  /** Every station within [radius] radians (any active state), unordered. */
  async findWithin(
    lng: number,
    lat: number,
    radius: number,
  ): Promise<StationLean[]> {
    return this.stationsModel
      .find({
        location: { $geoWithin: { $centerSphere: [[lng, lat], radius] } },
      })
      .lean<StationLean[]>()
      .exec();
  }

  /** Any station (active or not) within the radius, except `excludeId`. */
  async existsNear(
    lng: number,
    lat: number,
    radiusRadians: number,
    excludeId?: string,
  ): Promise<{ _id: Types.ObjectId } | null> {
    return this.stationsModel.exists({
      location: {
        $geoWithin: { $centerSphere: [[lng, lat], radiusRadians] },
      },
      ...(excludeId ? { _id: { $ne: new Types.ObjectId(excludeId) } } : {}),
    });
  }

  findLeanById(id: string): Promise<StationLean | null> {
    return this.stationsModel.findById(id).lean<StationLean>().exec();
  }

  update(id: string, set: StationUpdate): Promise<StationLean | null> {
    return this.stationsModel
      .findByIdAndUpdate(
        id,
        { $set: set },
        { returnDocument: 'after', runValidators: true },
      )
      .lean<StationLean>()
      .exec();
  }

  /**
   * Soft delete: payment verifications reference stations, so the document
   * stays and only leaves the active list and nearby lookups.
   */
  deactivate(id: string): Promise<StationLean | null> {
    return this.update(id, { isActive: false });
  }

  /**
   * Newest first. Index: `{ isActive: 1, createdAt: -1, _id: -1 }` for the
   * active-only list; the admin list of every station is a bounded scan.
   */
  findPage(
    query: CursorQuery,
    includeInactive: boolean,
  ): Promise<Page<StationLean>> {
    return paginate<StationDocument, StationLean>(
      this.stationsModel,
      includeInactive ? {} : { isActive: true },
      query,
    );
  }
}
