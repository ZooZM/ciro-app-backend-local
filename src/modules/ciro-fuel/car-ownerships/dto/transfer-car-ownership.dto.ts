import { IsBoolean, IsMongoId, IsNotEmpty, IsOptional } from 'class-validator';

/** Body of a transfer request, and of the admin's forced transfer. */
export class TransferCarOwnershipDto {
  @IsMongoId()
  @IsNotEmpty()
  newOwner: string;

  /**
   * true: the car's drivers stay on it and join the new owner's driver list.
   * false (default): the car's drivers are removed.
   */
  @IsOptional()
  @IsBoolean()
  keepDrivers?: boolean;
}
