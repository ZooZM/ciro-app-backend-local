import { Logger, Provider } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  CIRO_FUEL_TRANSFER_PROVIDER,
  CiroFuelTransferProvider,
  CiroFuelTransferRequest,
  CiroFuelTransferResult,
} from './payment-transfer.provider';

/**
 * Stand-in until a real card transfer provider exists. Always succeeds and
 * moves nothing; a real provider maps the owner and station ids to cards.
 */
export class MockCardTransferProvider implements CiroFuelTransferProvider {
  transfer(request: CiroFuelTransferRequest): Promise<CiroFuelTransferResult> {
    return Promise.resolve({
      providerReference: `mock-${request.idempotencyKey}`,
    });
  }
}

/**
 * Binds the transfer provider. Only the mock exists today; in production it
 * logs an error at boot so the gap is visible, without changing behavior.
 */
export const ciroFuelTransferProvider: Provider = {
  provide: CIRO_FUEL_TRANSFER_PROVIDER,
  inject: [ConfigService],
  useFactory: (config: ConfigService): CiroFuelTransferProvider => {
    if (config.get<string>('NODE_ENV') === 'production') {
      new Logger('CiroFuelTransferProvider').error(
        'No real card transfer provider is configured: Ciro Fuel payments use the mock provider and move no money',
      );
    }
    return new MockCardTransferProvider();
  },
};
