import { HttpModule } from '@nestjs/axios';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  KORAIL_GIS_BASE_URL,
  KORAIL_GIS_REFERER,
  KORAIL_USER_AGENT,
} from './constants/korail.constants';
import { KorailProxyService } from './korail-proxy.service';
import { KorailService } from './korail.service';

@Module({
  imports: [
    HttpModule.registerAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const timeout = configService.getOrThrow<number>(
          'korail.httpTimeoutMs',
        );

        return {
          baseURL: KORAIL_GIS_BASE_URL,
          timeout,
          headers: {
            Referer: KORAIL_GIS_REFERER,
            'User-Agent': KORAIL_USER_AGENT,
          },
        };
      },
    }),
  ],
  providers: [KorailProxyService, KorailService],
  exports: [KorailService],
})
export class KorailModule {}
