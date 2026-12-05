import {
  ArgumentMetadata,
  BadRequestException,
  Injectable,
  PipeTransform,
} from '@nestjs/common';

const OBJECT_ID_PATTERN = /^[a-f\d]{24}$/i;

/**
 * Rejects route params that are not 24-char hex ObjectIds with a 400,
 * instead of letting Mongoose throw a CastError (which becomes a 500).
 */
@Injectable()
export class ParseObjectIdPipe implements PipeTransform<string, string> {
  transform(value: string, metadata: ArgumentMetadata): string {
    if (typeof value !== 'string' || !OBJECT_ID_PATTERN.test(value)) {
      throw new BadRequestException(
        `${metadata.data ?? 'id'} must be a valid ObjectId`,
      );
    }
    return value.toLowerCase();
  }
}
