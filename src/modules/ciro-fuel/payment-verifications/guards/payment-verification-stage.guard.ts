import {
  CanActivate,
  ExecutionContext,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PaymentVerificationStatus } from '../enum/payment-verification-status.enum';
import { PaymentVerificationsService } from '../payment-verifications.service';
import { ParseObjectIdPipe } from '../../pipes/parse-object-id.pipe';

const REQUIRED_STATUS_KEY = 'paymentVerificationRequiredStatus';

export const RequiresStatus = (status: PaymentVerificationStatus) =>
  SetMetadata(REQUIRED_STATUS_KEY, status);

const parseObjectId = new ParseObjectIdPipe();

@Injectable()
export class PaymentVerificationStageGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly paymentVerificationsService: PaymentVerificationsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const expected = this.reflector.get<PaymentVerificationStatus>(
      REQUIRED_STATUS_KEY,
      context.getHandler(),
    );
    if (!expected) return true;

    const req = context.switchToHttp().getRequest<{
      user: { userId: string };
      params: { id: string };
    }>();
    // Guards run before pipes, so the route's ParseObjectIdPipe has not
    // validated the id yet.
    const id = parseObjectId.transform(req.params.id, {
      type: 'param',
      data: 'id',
    });
    await this.paymentVerificationsService.assertStage(
      id,
      req.user.userId,
      expected,
    );
    return true;
  }
}
