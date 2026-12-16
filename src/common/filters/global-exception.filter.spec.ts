import { ArgumentsHost, ConflictException } from '@nestjs/common';
import { GlobalExceptionFilter } from './global-exception.filter';

describe('GlobalExceptionFilter', () => {
  const run = (exception: unknown) => {
    const json = jest.fn();
    const status = jest.fn().mockReturnValue({ json });
    const host = {
      switchToHttp: () => ({
        getResponse: () => ({ status }),
        getRequest: () => ({ url: '/x' }),
      }),
    } as unknown as ArgumentsHost;
    new GlobalExceptionFilter().catch(exception, host);
    return { status, body: json.mock.calls[0][0] as Record<string, unknown> };
  };

  it('keeps a FUEL_* error code from the exception body (B-09)', () => {
    const { status, body } = run(
      new ConflictException({
        error: 'FUEL_CAR_SESSION_ACTIVE',
        message: 'This car already has an active verification session',
      }),
    );
    expect(status).toHaveBeenCalledWith(409);
    expect(body).toMatchObject({
      success: false,
      error: 'FUEL_CAR_SESSION_ACTIVE',
      message: 'This car already has an active verification session',
      statusCode: 409,
    });
  });

  it('falls back to the generic Nest name for plain exceptions', () => {
    const { body } = run(new ConflictException('x'));
    expect(body.error).toBe('Conflict');
  });
});
