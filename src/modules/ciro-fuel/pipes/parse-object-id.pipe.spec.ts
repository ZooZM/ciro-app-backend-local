import { ArgumentMetadata, BadRequestException } from '@nestjs/common';
import { ParseObjectIdPipe } from './parse-object-id.pipe';

describe('ParseObjectIdPipe', () => {
  const pipe = new ParseObjectIdPipe();
  const metadata: ArgumentMetadata = { type: 'param', data: 'ownerId' };

  it('returns a valid id lower-cased', () => {
    expect(pipe.transform('507F1F77BCF86CD799439011', metadata)).toBe(
      '507f1f77bcf86cd799439011',
    );
  });

  it.each(['abc', '507f1f77bcf86cd79943901', 'zzzzzzzzzzzzzzzzzzzzzzzz', ''])(
    'rejects %p',
    (value) => {
      expect(() => pipe.transform(value, metadata)).toThrow(
        new BadRequestException('ownerId must be a valid ObjectId'),
      );
    },
  );

  // Types.ObjectId.isValid accepts any 12-char string; the pipe must not.
  it('rejects a 12-character string', () => {
    expect(() => pipe.transform('aaaaaaaaaaaa', metadata)).toThrow(
      BadRequestException,
    );
  });
});
