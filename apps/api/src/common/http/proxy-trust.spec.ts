import { Controller, Get, Req } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import type { Request } from 'express';
import request from 'supertest';
import { trustReverseProxy } from './proxy-trust';

@Controller('probe')
class ProbeController {
  @Get()
  ip(@Req() req: Request) {
    return { ip: req.ip };
  }
}

/** The real throttler through the real HTTP pipeline, as `app.module.ts` registers it. */
describe('trustReverseProxy', () => {
  let app: NestExpressApplication;

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [ThrottlerModule.forRoot([{ ttl: 60_000, limit: 2 }])],
      controllers: [ProbeController],
      providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
    }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    trustReverseProxy(app);
    await app.init();
  });

  afterEach(() => app.close());

  const get = (forwardedFor: string) =>
    request(app.getHttpServer()).get('/probe').set('X-Forwarded-For', forwardedFor);

  it('sees the address the proxy appended', async () => {
    const res = await get('203.0.113.7').expect(200);
    expect(res.body.ip).toBe('203.0.113.7');
  });

  it('counts two visitors separately', async () => {
    await get('203.0.113.7').expect(200);
    await get('203.0.113.7').expect(200);
    await get('203.0.113.7').expect(429);
    await get('203.0.113.8').expect(200);
  });

  it('ignores entries the visitor wrote before the proxy appended the real one', async () => {
    await get('10.0.0.1, 203.0.113.7').expect(200);
    await get('10.0.0.2, 203.0.113.7').expect(200);
    await get('10.0.0.3, 203.0.113.7').expect(429);
  });
});
