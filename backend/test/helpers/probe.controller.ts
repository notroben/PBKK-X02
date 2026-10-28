import { Body, Controller, Get, HttpStatus, Post } from '@nestjs/common';
import { Exclude, Type } from 'class-transformer';
import { IsEmail, IsInt, Min } from 'class-validator';
import { Public } from '../../src/auth/decorators/public.decorator';
import { AppException } from '../../src/common/exceptions/app.exception';

export class ProbeBody {
  @IsEmail()
  email: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  quantity: number;
}

class ProbeAccount {
  name = 'Tompel';

  @Exclude()
  passwordHash = 'argon2id$must-never-be-serialised';
}

/**
 * Routes that exist only so the tests can exercise the request pipeline (validation, the error
 * shape, serialisation, rate limiting) before the first real feature does. Tests register it
 * through `createTestApp({ controllers: [ProbeController] })`; the app itself never loads it.
 * Public, because it tests the pipeline around a route, not the authentication in front of it.
 */
@Public()
@Controller('probe')
export class ProbeController {
  @Post('validate')
  validate(@Body() body: ProbeBody): ProbeBody {
    return body;
  }

  @Get('conflict')
  conflict(): never {
    throw new AppException(
      'DATE_TAKEN',
      'That date is already taken',
      HttpStatus.CONFLICT,
      { date: '2026-12-01' },
    );
  }

  @Get('crash')
  crash(): never {
    throw new Error('postgres://user:hunter2@internal-host/db exploded');
  }

  @Get('account')
  account(): ProbeAccount {
    return new ProbeAccount();
  }

  @Get('ping')
  ping(): { ok: true } {
    return { ok: true };
  }
}
