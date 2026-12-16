import { CallHandler, ExecutionContext, StreamableFile } from '@nestjs/common';
import { lastValueFrom, of } from 'rxjs';
import { Readable } from 'stream';
import { GlobalResponseInterceptor } from './global-response.interceptor';

describe('GlobalResponseInterceptor', () => {
  const interceptor = new GlobalResponseInterceptor();
  const context = {} as ExecutionContext;
  const run = (value: unknown) =>
    lastValueFrom(
      interceptor.intercept(context, {
        handle: () => of(value),
      } as CallHandler),
    );

  it('passes a StreamableFile through untouched (B-04)', async () => {
    const file = new StreamableFile(Readable.from(['x']));
    expect(await run(file)).toBe(file);
  });

  it('passes a Buffer through untouched', async () => {
    const buf = Buffer.from([1, 2, 3]);
    expect(await run(buf)).toBe(buf);
  });

  it('still wraps plain objects', async () => {
    expect(await run({ a: 1 })).toEqual({
      success: true,
      message: 'Request successful',
      data: { a: 1 },
    });
  });

  it('wraps null as data: null', async () => {
    expect(await run(null)).toEqual({
      success: true,
      message: 'Request successful',
      data: null,
    });
  });
});
