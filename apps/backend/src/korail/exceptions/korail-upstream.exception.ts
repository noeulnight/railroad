import { HttpException, HttpStatus } from '@nestjs/common';

export class KorailUpstreamException extends HttpException {
  constructor(message = 'Korail upstream service is temporarily unavailable.') {
    super(
      {
        code: 'KORAIL_UPSTREAM_ERROR',
        message,
      },
      HttpStatus.BAD_GATEWAY,
    );
  }
}
