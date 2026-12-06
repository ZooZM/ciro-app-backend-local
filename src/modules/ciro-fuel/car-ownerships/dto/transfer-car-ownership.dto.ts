import { IsMongoId, IsNotEmpty } from 'class-validator';

export class TransferCarOwnershipDto {
  @IsMongoId()
  @IsNotEmpty()
  newOwner: string;
}
